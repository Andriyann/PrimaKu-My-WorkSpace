import test from 'node:test';
import assert from 'node:assert/strict';
import {finishSpotify,spotifyStatus,startSpotify} from '../lib/spotify.js';

test('Spotify OAuth binds the callback to the workspace user and stores only profile details',async t=>{
  Object.assign(process.env,{SPOTIFY_CLIENT_ID:'client',SESSION_SECRET:'a'.repeat(32)});
  const email='admin@example.com';
  const res={setHeader(name,value){this[name]=value;}};
  const url=new URL(startSpotify(res,email));
  const state=url.searchParams.get('state');
  const req={query:{state,code:'code'},headers:{cookie:res['Set-Cookie'].split(';')[0]}};
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(await finishSpotify(req,res,'other@example.com'),'/?spotify=failed');

  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.endsWith('/token')){
      assert.equal(options.body.get('code'),'code');
      assert.ok(options.body.get('code_verifier'));
      return Response.json({access_token:'private-access-token'});
    }
    assert.equal(options.headers.Authorization,'Bearer private-access-token');
    return Response.json({id:'spotify-user',display_name:'My Spotify'});
  });
  assert.equal(await finishSpotify(req,res,email),'/?spotify=connected');
  const profileCookie=res['Set-Cookie'][1].split(';')[0];
  const encoded=profileCookie.split('=')[1].split('.')[0];
  const saved=JSON.parse(Buffer.from(encoded,'base64url').toString());
  assert.deepEqual(Object.keys(saved).sort(),['email','exp','id','kind','name']);
  const request={headers:{cookie:profileCookie}};
  assert.deepEqual(spotifyStatus(request,email).profile,{id:'spotify-user',name:'My Spotify'});
  assert.equal(spotifyStatus(request,'other@example.com').profile,null);
});
