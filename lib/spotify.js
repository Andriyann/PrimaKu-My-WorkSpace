import {cfg} from './config.js';
import {challenge,cookie,cookies,fail,random,sign,verify} from './security.js';

const client=()=>process.env.SPOTIFY_CLIENT_ID||'';
const callback=()=>cfg().url+'/api/workspace?action=spotify-callback';
const statusCookie='mw_spotify';
const flowCookie='mw_spotify_flow';

export function spotifyStatus(req,email){
  const profile=verify(cookies(req)[statusCookie],'spotify-profile');
  return {configured:Boolean(client()),profile:profile?.email===email?{name:profile.name,id:profile.id}:null};
}

export function startSpotify(res,email){
  if(!client())throw fail('Spotify Client ID belum dikonfigurasi.',503);
  const state=random(),verifier=random();
  res.setHeader('Set-Cookie',cookie(flowCookie,sign({kind:'spotify-flow',state,verifier,email},600),600));
  const query=new URLSearchParams({client_id:client(),response_type:'code',state,
    redirect_uri:callback(),code_challenge_method:'S256',code_challenge:challenge(verifier),
    scope:'user-read-private'});
  return 'https://accounts.spotify.com/authorize?'+query;
}

export async function finishSpotify(req,res,email){
  const flow=verify(cookies(req)[flowCookie],'spotify-flow');
  const clear=cookie(flowCookie,'',0);
  res.setHeader('Set-Cookie',clear);
  if(!client()||!flow||flow.email!==email||flow.state!==req.query.state||typeof req.query.code!=='string'){
    return '/?spotify=failed';
  }
  try{
    const tokenResponse=await fetch('https://accounts.spotify.com/api/token',{
      method:'POST',body:new URLSearchParams({grant_type:'authorization_code',code:req.query.code,
        client_id:client(),redirect_uri:callback(),code_verifier:flow.verifier}),signal:AbortSignal.timeout(8000)
    });
    if(!tokenResponse.ok)return '/?spotify=failed';
    const token=await tokenResponse.json();
    const profileResponse=await fetch('https://api.spotify.com/v1/me',{
      headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(8000)
    });
    if(!profileResponse.ok)return '/?spotify=failed';
    const profile=await profileResponse.json();
    if(typeof profile.id!=='string'||!/^[\w-]{1,150}$/.test(profile.id))return '/?spotify=failed';
    const ttl=86400*30;
    const name=String(profile.display_name||profile.id).slice(0,120);
    res.setHeader('Set-Cookie',[clear,cookie(statusCookie,sign({kind:'spotify-profile',email,id:profile.id,name},ttl),ttl)]);
    return '/?spotify=connected';
  }catch{return '/?spotify=failed';}
}

export function disconnectSpotify(res){
  res.setHeader('Set-Cookie',cookie(statusCookie,'',0));
}
