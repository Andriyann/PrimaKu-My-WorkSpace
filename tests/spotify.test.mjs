import test from 'node:test';
import assert from 'node:assert/strict';
import {finishSpotify,spotifyStatus,startSpotify,searchSpotify} from '../lib/spotify.js';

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
      if(options.body.get('grant_type')==='refresh_token'){
        assert.equal(options.body.get('refresh_token'),'private-refresh-token');
        return Response.json({access_token:'private-access-token'});
      }
      assert.equal(options.body.get('code'),'code');
      assert.ok(options.body.get('code_verifier'));
      return Response.json({access_token:'private-access-token',refresh_token:'private-refresh-token'});
    }
    assert.equal(options.headers.Authorization,'Bearer private-access-token');
    if(url.includes('/search?')){
      assert.equal(new URL(url).searchParams.get('q'),'jazz piano');
      return Response.json({tracks:{items:[null,{id:'abcdefghijklmnopqrstuv',name:'Jazz',artists:[{name:'Artist'}]}]}});
    }
    return Response.json({id:'spotify-user',display_name:'My Spotify'});
  });
  assert.equal(await finishSpotify(req,res,email),'/?spotify=connected');
  const profileCookie=res['Set-Cookie'][1].split(';')[0];
  const encoded=profileCookie.split('=')[1].split('.')[0];
  const saved=JSON.parse(Buffer.from(encoded,'base64url').toString());
  assert.deepEqual(Object.keys(saved).sort(),['clientId','email','exp','id','kind','name']);
  const request={headers:{cookie:profileCookie}};
  assert.deepEqual(spotifyStatus(request,email).profile,{id:'spotify-user',name:'My Spotify'});
  assert.equal(spotifyStatus(request,'other@example.com').profile,null);
  const searchRequest={query:{q:'jazz piano'},headers:{cookie:profileCookie+'; '+res['Set-Cookie'][2].split(';')[0]}};
  assert.ok(!searchRequest.headers.cookie.includes('private-refresh-token'));
  await assert.rejects(searchSpotify(searchRequest,res,'other@example.com'),/Hubungkan ulang/);
  assert.deepEqual(await searchSpotify(searchRequest,res,email),{
    items:[{uri:'spotify:track:abcdefghijklmnopqrstuv',name:'Jazz',detail:'Artist'}]
  });
  process.env.SPOTIFY_CLIENT_ID='replacement-client';
  assert.equal(spotifyStatus(request,email).profile,null);
  await assert.rejects(searchSpotify(searchRequest,res,email),/Hubungkan ulang/);
  delete process.env.SPOTIFY_CLIENT_ID;
  assert.deepEqual(spotifyStatus(request,email),{configured:false,profile:null});
});
