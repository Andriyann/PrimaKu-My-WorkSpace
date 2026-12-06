import test from 'node:test';
import assert from 'node:assert/strict';
import {appendSheetRow,sheetCellAction} from '../lib/sheet-actions.js';

test('clinic cell actions preserve formulas, check stale rows and write to the team tab',async t=>{
  Object.assign(process.env,{
    GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',
    TEAM_SHEET_ID:'team'
  });
  const header=['Group','Nama Faskes','Alamat','PROGRESS AKUISISI BV','SV','Tgl Respond'];
  const calls=[];
  t.mock.method(globalThis,'fetch',async (resource,options)=>{
    const url=new URL(resource);
    if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'token',expires_in:3600});
    if(url.pathname.endsWith('/userinfo'))return Response.json({email:'andrian.wicaksono@primaku.com',email_verified:true});
    if(options.method==='PUT'||options.method==='POST'){
      calls.push({url,body:JSON.parse(options.body)});
      return Response.json({commentUpdateState:'ALL_SAVED'});
    }
    if(url.searchParams.has('ranges')){
      assert.equal(url.searchParams.get('ranges'),"'Data Akuisisi Klinik'!A5:C5");
      return Response.json({sheets:[{data:[{rowData:[{values:[
        {formattedValue:'Klinik A',userEnteredValue:{stringValue:'Klinik A'}},
        {formattedValue:'8',userEnteredValue:{formulaValue:'=4+4'}},
        {formattedValue:'Lama',userEnteredValue:{stringValue:'Lama'}}
      ]}]}]}]});
    }
    if(url.pathname.includes('/values/'))return Response.json({values:[header]});
    assert.equal(url.pathname,'/v4/spreadsheets/team');
    return Response.json({sheets:[{properties:{
      title:'Data Akuisisi Klinik',sheetId:885807298,gridProperties:{rowCount:20,columnCount:31}
    }}]});
  });
  const entry={source:'clinics',row:5,column:2,expected:['Klinik A','8','Lama']};
  const state=await sheetCellAction(entry,'inspect');
  assert.equal(state.value,'Lama');
  await assert.rejects(sheetCellAction({...entry,column:1},'edit'),/formula/);
  await assert.rejects(sheetCellAction({...entry,expected:['Klinik B','8','Lama']},'comment'),/berubah/);
  assert.equal(calls.length,0);
  await sheetCellAction({...entry,before:'Lama',value:'=teks'},'edit');
  assert.equal(calls[0].url.searchParams.get('valueInputOption'),'RAW');
  assert.deepEqual(calls[0].body.values,[['=teks']]);
  await sheetCellAction({...entry,comment:'Periksa data ini'},'comment');
  assert.deepEqual(calls[1].body.requests,[{insertComment:{
    content:'Periksa data ini',coordinate:{sheetId:885807298,rowIndex:4,columnIndex:2}
  }}]);
  const input={source:'clinics',columns:header,values:['Group A','Klinik Baru','Alamat','','true','2026-12-02']};
  await assert.rejects(appendSheetRow({...input,values:['Group A','']}),/Nama Faskes/);
  await assert.rejects(appendSheetRow({...input,columns:[...header].reverse()}),/Kolom spreadsheet berubah/);
  await appendSheetRow(input);
  assert.match(decodeURIComponent(calls[2].url.pathname),/'Data Akuisisi Klinik'!A:AE:append$/);
  assert.equal(calls[2].url.searchParams.get('insertDataOption'),'INSERT_ROWS');
  assert.equal(calls[2].body.values[0][1],'Klinik Baru');
  assert.equal(calls[2].body.values[0][4],true);
  assert.equal(typeof calls[2].body.values[0][5],'number');
});
