import test from 'node:test';
import assert from 'node:assert/strict';
import {findSheetDuplicates} from '../lib/sheet-duplicates.js';
import {sheetDuplicates} from '../lib/sheet-actions.js';
import {ADMIN_EMAIL} from '../lib/config.js';

test('duplicate groups follow column order, skip empty keys and can compare any column',()=>{
  const columns=['Status','ID Klinik','Nama'];
  const rows=[['Aktif',' ABC ','Klinik A'],['Baru','abc','Klinik A'],['Baru','','Klinik B'],['Baru','','Klinik C']];
  const auto=findSheetDuplicates(rows,5,columns);
  assert.deepEqual(auto.key,[1]);
  assert.deepEqual(auto.groups,[{label:'ABC',rows:[5,6]}]);
  assert.deepEqual(findSheetDuplicates(rows,5,columns,'0').groups,[{label:'Baru',rows:[6,7,8]}]);
  assert.equal(findSheetDuplicates(rows,5,columns,'exact').total,0);
  assert.equal(findSheetDuplicates([['Baru'],[' baru ','']],2,['Status']).total,1);
});

test('clinic merge checks a fresh preview and saves typed values and clears the source in one batch',async t=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',
    TEAM_SHEET_ID:'team'});
  const cell=(value,type='stringValue')=>({formattedValue:String(value),userEnteredValue:{[type]:value}});
  const header=['ID Klinik','Nama Faskes','PROGRESS AKUISISI BV','Jumlah'];
  const pair=[[cell('A001'),cell('Klinik Lama')],[cell('A001'),cell('Klinik Baru'),{},cell(7,'numberValue')]];
  const writes=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    const address=new URL(url);
    if(address.pathname.endsWith(':batchUpdate')){
      writes.push(JSON.parse(options.body));
      return Response.json({});
    }
    if(address.pathname.includes('/values/'))return Response.json({values:[header]});
    if(address.searchParams.has('ranges')){
      assert.deepEqual(address.searchParams.getAll('ranges'),[
        "'Data Akuisisi Klinik'!A2:D2","'Data Akuisisi Klinik'!A3:D3"
      ]);
      assert.match(address.searchParams.get('fields'),/^sheets\(merges,data\(startRow,rowData\(values\([a-zA-Z,]+\)\)\)\)$/);
      return Response.json({sheets:[{data:pair.map((values,i)=>({startRow:i+1,rowData:[{values}]}))}]});
    }
    return Response.json({sheets:[{properties:{sheetId:9,title:'Data Akuisisi Klinik',gridProperties:{rowCount:20,columnCount:4}}}]});
  });
  const entry={source:'clinics',gid:'9',keep:2,merge:3};
  const first=await sheetDuplicates(entry,'preview');
  assert.deepEqual(first.changes.map(({column,conflict})=>[column,conflict]),[[1,true],[3,false]]);
  await assert.rejects(sheetDuplicates({...entry,stamp:first.stamp},'merge'),/Pilih nilai/);
  pair[1][1]=cell('Klinik Terbaru');
  await assert.rejects(sheetDuplicates({...entry,stamp:first.stamp,choices:{1:'merge'}},'merge'),/struktur baris berubah/);
  assert.equal(writes.length,0);
  const preview=await sheetDuplicates(entry,'preview');
  await sheetDuplicates({...entry,stamp:preview.stamp,choices:{1:'merge'}},'merge');
  const requests=writes[0].requests.map(request=>request.updateCells);
  assert.deepEqual(requests.map(request=>request.start.rowIndex),[1,1,2]);
  assert.deepEqual(requests.map(request=>request.rows[0].values),[
    [{userEnteredValue:{stringValue:'Klinik Terbaru'}}],[{userEnteredValue:{numberValue:7}}],[{},{},{},{}]
  ]);
  pair[1][2]={userEnteredValue:{formulaValue:'=1'}};
  const protectedPreview=await sheetDuplicates(entry,'preview');
  assert.deepEqual(protectedPreview.skipped,['PROGRESS AKUISISI BV']);
  const partial=await sheetDuplicates({...entry,stamp:protectedPreview.stamp,choices:{1:'merge'}},'merge');
  assert.equal(partial.sourcePreserved,true);
  assert.deepEqual(writes[1].requests.map(request=>request.updateCells.start.rowIndex),[1,1]);
  await assert.rejects(sheetDuplicates({...entry,stamp:first.stamp,confirmRow:3},'delete'),/struktur baris berubah/);
  await assert.rejects(sheetDuplicates({...entry,stamp:protectedPreview.stamp,confirmRow:2},'delete'),/Konfirmasi nomor baris/);
  assert.equal(writes.length,2);
  await sheetDuplicates({...entry,stamp:protectedPreview.stamp,confirmRow:3},'delete');
  assert.deepEqual(writes[2].requests,[{deleteDimension:{range:{sheetId:9,dimension:'ROWS',startIndex:2,endIndex:3}}}]);
});

test('new linked tabs use the selected tab, frozen headers and escaped row ranges for preview',async t=>{
  process.env.PERSONAL_SHEET_ID='personal-fixture';
  t.after(()=>{delete process.env.PERSONAL_SHEET_ID;});
  const title="Klinik O'Neil & Mitra";
  const header=['Area','','ClinicCode','Status'];
  const data=Array.from({length:21},()=>[]);
  data[1]=['Bogor','','ABC',''];
  data[20]=['Bogor','','ABC','Aktif'];
  const cell=value=>value?{formattedValue:value,userEnteredValue:{stringValue:value}}:{};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options?.method??'GET','GET','preview is read-only');
    const addr=new URL(url);
    const path=decodeURIComponent(addr.pathname);
    if(path.endsWith('/personal-fixture'))return Response.json({sheets:[{properties:{title:'Workspace Folders'}}]});
    if(path.includes('/personal-fixture/values/')){
      return Response.json({values:[['new-link','root','link','File baru','https://docs.google.com/spreadsheets/d/new-sheet/edit']]});
    }
    if(path.endsWith('!A1:D10'))return Response.json({values:[['Laporan'],[],header]});
    if(path.endsWith('!A4:D50'))return Response.json({values:data});
    if(addr.searchParams.has('ranges')){
      assert.deepEqual(addr.searchParams.getAll('ranges'),["'Klinik O''Neil & Mitra'!A24:D24","'Klinik O''Neil & Mitra'!A5:D5"]);
      return Response.json({sheets:[{data:[{startRow:4,rowData:[{values:data[1].map(cell)}]},
        {startRow:23,rowData:[{values:data[20].map(cell)}]}]}]});
    }
    return Response.json({sheets:[{properties:{title:'Tab lain',sheetId:1,gridProperties:{rowCount:50,columnCount:4}}},
      {properties:{title,sheetId:23,gridProperties:{rowCount:50,columnCount:4,frozenRowCount:3}}}]});
  });
  const target={source:'new-link',gid:'23'};
  const list=await sheetDuplicates(target,'list');
  assert.deepEqual(list.groups,[{label:'ABC',rows:[5,24]}]);
  const preview=await sheetDuplicates({...target,keep:24,merge:5},'preview');
  assert.equal(preview.keep,24);
  assert.deepEqual(preview.changes,[]);
});

test('duplicate search finds normalized Bidan names and Jakarta domisili before paging',()=>{
  const cols=['Nama Faskes','Domisili','No Telpon'];
  const rows=[
    ...Array.from({length:42},(_,i)=>['Klinik '+Math.floor(i/2),'Bogor','']),
    ['Bidan Nadya Fandini Gaos','Kota Adm. Jakarta Barat','0811'],
    ['PMB Bidan Nadya Fandini Gaos','Jakarta Barat','0822'],
    ['Bidan Nadya Fandini Gaos','Jakarta Timur','0833']
  ];
  const expected=[{label:'Bidan Nadya Fandini Gaos / Kota Adm. Jakarta Barat',rows:[44,45],possible:true}];
  for(const query of ['gaos','Baris 45','0822']){
    assert.deepEqual(findSheetDuplicates(rows,2,cols,'auto',1,query).groups,expected);
  }
  assert.equal(findSheetDuplicates(rows,2,cols,'exact',1,'gaos').total,0);
});
