import test from 'node:test';
import assert from 'node:assert/strict';
import {google} from '../lib/google.js';
import {ADMIN_EMAIL} from '../lib/config.js';

test('concurrent Sheets reads share a retry and a throttled write is attempted once',async t=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh'});
  const url='https://sheets.googleapis.com/v4/spreadsheets/sheet';
  let reads=0,writes=0;
  t.mock.method(globalThis,'fetch',async (target,options)=>{
    if(target==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(target==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    if(options.method==='POST'){
      writes++;
      return Response.json({}, {status:429});
    }
    return ++reads===1?Response.json({}, {status:429}):Response.json({sheetId:1});
  });
  assert.deepEqual(await Promise.all([google(url),google(url)]),[{sheetId:1},{sheetId:1}]);
  assert.equal(reads,2);
  await assert.rejects(google(url+':batchUpdate','POST',{requests:[]}),/batas permintaan/);
  assert.equal(writes,1);
});
