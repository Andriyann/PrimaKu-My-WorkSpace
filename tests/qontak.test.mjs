import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/workspace.js';
import {ADMIN_EMAIL} from '../lib/config.js';
import {sign} from '../lib/security.js';

test('only authenticated admins can authorize Qontak and read conversations',async t=>{
  const origin='https://workspace.example';
  const admin='mw_admin='+signForAdmin();
  function signForAdmin(){
    process.env.SESSION_SECRET='q'.repeat(64);
    return sign({kind:'admin',email:ADMIN_EMAIL},3600);
  }
  Object.assign(process.env,{APP_URL:origin,QONTAK_OAUTH_CLIENT_ID:'client',QONTAK_OAUTH_CLIENT_SECRET:'secret',
    QONTAK_OAUTH_SCOPE:'example-scope',QONTAK_ROOMS_PATH:'fixture/rooms',QONTAK_MESSAGES_PATH:'fixture/rooms/{roomId}/messages'});
  let exchanges=0;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(String(url)==='https://account.mekari.com/auth/oauth2/token'){
      exchanges++;
      assert.equal(JSON.parse(options.body).code,'grant');
      return Response.json({access_token:'private-token',expires_in:3600});
    }
    assert.equal(options.headers.Authorization,'Bearer private-token');
    assert.equal(new URL(url).origin,'https://api.mekari.com');
    const row=new URL(url).pathname.endsWith('/messages')?{id:'message',text:'Halo'}:{id:'room',name:'Klinik'};
    return Response.json({data:[row]});
  });
  async function call(action,{method='GET',cookie=admin,query={}}={}){
    const res={headers:{},setHeader(name,value){this.headers[name]=value;},status(n){this.statusCode=n;return this;},
      json(data){this.data=data;},end(){}};
    await handler({method,query:{action,...query},headers:{origin,cookie},body:{}},res);
    return res;
  }
  assert.equal((await call('qontak-inbox',{cookie:''})).statusCode,403);
  const start=await call('qontak-connect',{method:'POST'});
  const state=new URL(start.data.url).searchParams.get('state');
  const session=admin+'; '+start.headers['Set-Cookie'].split(';')[0];
  const failed=await call('qontak-callback',{cookie:session,query:{state:'incorrect',code:'grant'}});
  assert.match(failed.headers.Location,/qontak=failed/);
  assert.equal(exchanges,0);
  const callback=await call('qontak-callback',{cookie:session,query:{state,code:'grant'}});
  assert.match(callback.headers.Location,/qontak=connected/);
  const token=callback.headers['Set-Cookie'][1].split(';')[0];
  assert.doesNotMatch(token,/private-token/);
  const cookie=admin+'; '+token;
  const listing=await call('qontak-inbox',{cookie});
  assert.equal(listing.data.rows[0].name,'Klinik');
  const messages=await call('qontak-inbox',{cookie,query:{room:'room'}});
  assert.equal(messages.data.rows[0].text,'Halo');
});
