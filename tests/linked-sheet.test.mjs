import test from 'node:test';
import assert from 'node:assert/strict';
import {previewLinked} from '../lib/linked-sheet.js';
import {ADMIN_EMAIL} from '../lib/config.js';

test('linked sheet searches the entire tab before paginating and preserves source row numbers',async t=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh'});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    const path=decodeURIComponent(new URL(url).pathname);
    if(path.endsWith('A1:B10'))return Response.json({values:[['StoreName','ClinicCode']]});
    if(path.endsWith('A2:B60'))return Response.json({values:[
      ...Array.from({length:43},(_,i)=>['Klinik '+i,'CLIN-'+i]),['Klinik Sasaran','CLIN-ABC']
    ]});
    assert.ok(!path.includes('/values/'));
    return Response.json({sheets:[{properties:{title:'Konfirmasi List One Price',sheetId:1,gridProperties:{rowCount:60,columnCount:2}}}]});
  });
  const result=await previewLinked('https://docs.google.com/spreadsheets/d/source/edit',1,'1',undefined,undefined,{q:' clin-abc '});
  assert.deepEqual(result.rows,[{row:45,cells:['Klinik Sasaran','CLIN-ABC']}]);
  assert.equal(result.total,1);
  assert.equal(result.more,false);
});

test('linked sheets discover new tabs and read current column order',async t=>{
  let added=false;
  t.mock.method(globalThis,'fetch',async url=>{
    const path=decodeURIComponent(new URL(url).pathname);
    if(path.endsWith('A1:B10'))return Response.json({values:[['Nama','Status']]});
    if(path.endsWith('A2:B20'))return Response.json({values:[['Klinik A','Aktif']]});
    if(path.endsWith('A1:C10'))return Response.json({values:[['Status','Nama','Catatan']]});
    if(path.endsWith('A2:C20'))return Response.json({values:[['Aktif','Klinik A','Baru']]});
    const tabs=[{sheetId:1,title:'Data lama',gridProperties:{rowCount:20,columnCount:2}}];
    if(added)tabs.push({sheetId:2,title:'Data baru',gridProperties:{rowCount:20,columnCount:3}});
    return Response.json({sheets:tabs.map(properties=>({properties}))});
  });
  const url='https://docs.google.com/spreadsheets/d/source/edit';
  assert.deepEqual((await previewLinked(url,1,'1')).columns,['Nama','Status']);
  added=true;
  const result=await previewLinked(url,1,'2');
  assert.deepEqual(result.tabs.map(tab=>tab.sheetId),[1,2]);
  assert.deepEqual(result.columns,['Status','Nama','Catatan']);
  assert.deepEqual(result.rows,[{row:2,cells:['Aktif','Klinik A','Baru']}]);
});

test('One PP participation counts both groups before filtering and includes rows beyond the first page',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const path=decodeURIComponent(new URL(url).pathname);
    if(path.endsWith('A1:C10'))return Response.json({values:[['StoreName','ClinicCode','Join One Price']]});
    if(path.endsWith('A2:C60'))return Response.json({values:[
      ...Array.from({length:43},(_,i)=>['Klinik '+i,'CLIN-'+i,'Yes']),
      ['Klinik Tidak Ikut','CLIN-ABC','No'],
      ['Klinik Menunggu','CLIN-XYZ','']
    ]});
    assert.ok(!path.includes('/values/'));
    return Response.json({sheets:[{properties:{title:'Konfirmasi List One Price',sheetId:1,gridProperties:{rowCount:60,columnCount:3}}}]});
  });
  const result=await previewLinked('https://docs.google.com/spreadsheets/d/source/edit',1,'1',undefined,undefined,
    {participation:'notJoined',chartColumn:'auto'},'Konfirmasi List One Price');
  assert.deepEqual(result.participation,{joined:43,notJoined:1,unspecified:1});
  assert.deepEqual(result.rows,[{row:45,cells:['Klinik Tidak Ikut','CLIN-ABC','No']}]);
  assert.deepEqual(result.chart,{column:2,rows:1,groups:[{label:'No',count:1}],other:0});
  assert.equal(result.total,1);
});

test('pivot aggregates filtered rows across pages using native numeric values',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const address=new URL(url);
    const path=decodeURIComponent(address.pathname);
    if(path.endsWith('A1:C10'))return Response.json({values:[['Wilayah','Nominal','Status']]});
    if(path.endsWith('A2:C60'))return Response.json({values:[
      ...Array.from({length:41},()=>['Barat','Rp 1.000','Aktif']),
      ['Barat','-Rp 500','Aktif'],['Timur','—','Aktif'],['Barat','Rp 900','Arsip']
    ]});
    if(path.endsWith('B2:B60')){
      assert.equal(address.searchParams.get('valueRenderOption'),'UNFORMATTED_VALUE');
      return Response.json({values:[...Array.from({length:41},()=>[1000]),[-500],[],[900]]});
    }
    return Response.json({sheets:[{properties:{title:'Data',sheetId:1,gridProperties:{rowCount:60,columnCount:3}}}]});
  });
  const result=await previewLinked('https://docs.google.com/spreadsheets/d/source/edit',1,'1',
    [{column:2,operator:'equals',value:'Aktif'}],undefined,{pivotColumn:'0',pivotValue:'1',pivotOperation:'sum'});
  assert.deepEqual(result,{rows:43,groups:[{label:'Barat',value:40500},{label:'Timur',value:null}]});
});

test('pivot source preserves filtered rows and raw numeric alignment beyond page one',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const address=new URL(url);
    const path=decodeURIComponent(address.pathname);
    if(path.endsWith('A1:B10'))return Response.json({values:[['Wilayah','Nominal']]});
    if(path.endsWith('A2:B60')){
      const raw=address.searchParams.get('valueRenderOption')==='UNFORMATTED_VALUE';
      const rows=Array.from({length:43},()=>['Barat',raw?1000:'Rp 1.000']);
      return Response.json({values:[...rows,['Timur',raw?-500:'-Rp 500']]});
    }
    return Response.json({sheets:[{properties:{title:'Data',sheetId:1,gridProperties:{rowCount:60,columnCount:2}}}]});
  });
  const result=await previewLinked('https://docs.google.com/spreadsheets/d/source/edit',1,'1',
    undefined,undefined,{pivotSource:'1',q:'timur'});
  assert.deepEqual(result,{columns:['Wilayah','Nominal'],rows:[{cells:['Timur','-Rp 500'],raw:['Timur',-500]}]});
});

test('unfiltered linked tabs paginate 100 populated rows and report the exact total',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const path=decodeURIComponent(new URL(url).pathname);
    if(path.endsWith('A1:B10'))return Response.json({values:[['Klinik','Status']]});
    if(path.endsWith('A2:B150'))return Response.json({values:[
      [],...Array.from({length:101},(_,i)=>['Klinik '+(i+1),'Aktif']),['null','']
    ]});
    return Response.json({sheets:[{properties:{title:'Tab baru',sheetId:2,gridProperties:{rowCount:150,columnCount:2}}}]});
  });
  const url='https://docs.google.com/spreadsheets/d/source/edit';
  const first=await previewLinked(url,1,'2');
  const last=await previewLinked(url,2,'2');
  assert.equal(first.total,101);
  assert.equal(first.rows.length,100);
  assert.equal(first.more,true);
  assert.equal(last.page,2);
  assert.equal(last.total,101);
  assert.equal(last.more,false);
  assert.deepEqual(last.rows,[{row:103,cells:['Klinik 101','Aktif']}]);
});
