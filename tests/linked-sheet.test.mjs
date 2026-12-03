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
