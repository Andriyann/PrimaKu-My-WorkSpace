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
  await assert.rejects(sheetDuplicates(entry,'preview'),/mengandung formula/);
});
