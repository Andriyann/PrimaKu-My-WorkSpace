import test from 'node:test';
import assert from 'node:assert/strict';
import workspace from '../api/workspace.js';
import {ADMIN_EMAIL} from '../lib/config.js';
import {sign} from '../lib/security.js';

test('guest links grant read-only access to sanitized team meeting data',async t=>{
  const origin='https://workspace.example.com';
  Object.assign(process.env,{APP_URL:origin,SESSION_SECRET:'m'.repeat(64),
    GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh',
    TEAM_SHEET_ID:'team-fixture'});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    const address=new URL(url);
    const header=['Group','Nama Faskes','Alamat','Domisili','Area','','','','Progress Akuisisi BV'];
    header[35]='Primacare';
    const clinic=['','Nama dokter rahasia','','','Area rahasia','','','','Sign PKS'];
    if(address.pathname==='/v4/spreadsheets/team-fixture'){
      return Response.json({sheets:[{properties:{
        title:'Data Akuisisi Klinik',sheetId:9,gridProperties:{rowCount:20,columnCount:40}
      }}]});
    }
    if(decodeURIComponent(address.pathname).endsWith("'Data Akuisisi Klinik'!A1:AN")){
      return Response.json({values:[header,clinic]});
    }
    assert.equal(address.pathname,'/v4/spreadsheets/team-fixture/values:batchGet');
    assert.deepEqual(address.searchParams.getAll('ranges'),["'Data Akuisisi Klinik'!A1:AN","'Dashboard Data Klinik'!A7:20"]);
    return Response.json({valueRanges:[{values:[header,clinic]},{values:[]}]});
  });
  async function call(action,{method='GET',cookie='',body}={}){
    const headers=new Map();
    const res={setHeader(name,value){headers.set(name,value);},
      status(code){this.code=code;return this;},json(data){this.data=data;}};
    await workspace({method,query:{action},headers:{origin,cookie},body},res);
    return {code:res.code,data:res.data,headers};
  }
  assert.equal((await call('presentation')).code,403);
  const admin='mw_admin='+sign({kind:'admin',email:ADMIN_EMAIL},3600);
  const link=await call('guest-link',{method:'POST',cookie:admin});
  assert.equal(link.code,200);
  const token=new URLSearchParams(new URL(link.data.url).hash.slice(1)).get('guest');
  const redeem=await call('guest-redeem',{method:'POST',body:{token}});
  assert.equal(redeem.code,200);
  const cookie=redeem.headers.get('Set-Cookie').split(';')[0];
  const meeting=await call('presentation',{cookie});
  assert.equal(meeting.code,200);
  assert.equal(meeting.data.signed,1);
  assert.deepEqual(meeting.data.byArea,[['Area lainnya',1]]);
  assert.doesNotMatch(JSON.stringify(meeting.data),/rahasia/);
  assert.equal((await call('clinics',{cookie})).code,403);
  assert.equal((await call('guest-link',{method:'POST',cookie})).code,403);

  const expanded=await call('guest-link',{method:'POST',cookie:admin,body:{scope:'workspace'}});
  assert.equal(expanded.code,200);
  const workspaceToken=new URLSearchParams(new URL(expanded.data.url).hash.slice(1)).get('guest');
  const workspaceSession=await call('guest-redeem',{method:'POST',body:{token:workspaceToken}});
  const workspaceCookie=workspaceSession.headers.get('Set-Cookie').split(';')[0];
  assert.deepEqual((await call('session',{cookie:workspaceCookie})).data,{role:'guest',scope:'workspace'});
  assert.equal((await call('overview',{cookie:workspaceCookie})).code,200);
  const clinics=await call('clinics',{cookie:workspaceCookie});
  assert.equal(clinics.code,200);
  assert.equal(clinics.data.columns[35],'Primacare');
  assert.equal(clinics.data.clinicNameColumn,1);
  assert.equal(clinics.data.progressColumn,8);
  assert.equal(clinics.data.rows[0].name,'Nama dokter rahasia');
  assert.equal(clinics.data.rows[0].status,'Sign PKS');
  for(const action of [
    'guest-link','profile','folder-add','folder-move','folder-remove','file-upload','sheet-add-row','sheet-edit-cell',
    'sheet-comment','clinic-update','pks-update','note-edit','note-create','calendar-create',
    'calendar-task-create','calendar-task-complete','one-pp-review','refund-history','refund-send','pks-create','spk-one-pp-create'
  ]){
    assert.equal((await call(action,{method:'POST',cookie:workspaceCookie,body:{}})).code,403,action);
  }
  for(const action of ['refund-history','refund-gmail','profile','spotify-connect','calendar-guests']){
    assert.equal((await call(action,{cookie:workspaceCookie})).code,403,action);
  }
});
