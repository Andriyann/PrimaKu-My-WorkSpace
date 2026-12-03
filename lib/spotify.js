import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {cfg} from './config.js';
import {challenge,cookie,cookies,fail,random,sign,verify} from './security.js';

const client=()=>process.env.SPOTIFY_CLIENT_ID||'';
const callback=()=>cfg().url+'/api/workspace?action=spotify-callback';
const statusCookie='mw_spotify';
const flowCookie='mw_spotify_flow';
const searchCookie='mw_spotify_search';
const credentialKey=()=>createHash('sha256').update('spotify-search:'+client()+':'+cfg().session).digest();
function sealSearchToken(email,token){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',credentialKey(),iv);
  cipher.setAAD(Buffer.from(email));
  return Buffer.concat([iv,cipher.update(token,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}
function searchToken(req,email){
  try{
    const encoded=cookies(req)[searchCookie];
    if(!encoded||encoded.length>3500)return null;
    const bytes=Buffer.from(encoded,'base64url');
    const cipher=createDecipheriv('aes-256-gcm',credentialKey(),bytes.subarray(0,12));
    cipher.setAAD(Buffer.from(email));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');
  }catch{return null;}
}

export function spotifyStatus(req,email){
  const profile=verify(cookies(req)[statusCookie],'spotify-profile');
  return {configured:Boolean(client()),profile:client()&&profile?.clientId===client()&&profile.email===email?{name:profile.name,id:profile.id}:null};
}

export function startSpotify(res,email){
  if(!client())throw fail('Spotify Client ID belum dikonfigurasi.',503);
  const state=random(),verifier=random();
  res.setHeader('Set-Cookie',cookie(flowCookie,sign({kind:'spotify-flow',state,verifier,email,clientId:client()},600),600));
  const query=new URLSearchParams({client_id:client(),response_type:'code',state,
    redirect_uri:callback(),code_challenge_method:'S256',code_challenge:challenge(verifier),
    scope:'user-read-private'});
  return 'https://accounts.spotify.com/authorize?'+query;
}

export async function finishSpotify(req,res,email){
  const flow=verify(cookies(req)[flowCookie],'spotify-flow');
  const clear=cookie(flowCookie,'',0);
  res.setHeader('Set-Cookie',clear);
  if(!client()||!flow||flow.clientId!==client()||flow.email!==email||flow.state!==req.query.state||typeof req.query.code!=='string'){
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
    const connection=[clear,cookie(statusCookie,sign({kind:'spotify-profile',email,id:profile.id,name,clientId:client()},ttl),ttl)];
    if(token.refresh_token)connection.push(cookie(searchCookie,sealSearchToken(email,token.refresh_token),ttl));
    res.setHeader('Set-Cookie',connection);
    return '/?spotify=connected';
  }catch{return '/?spotify=failed';}
}

export function disconnectSpotify(res){
  res.setHeader('Set-Cookie',[cookie(statusCookie,'',0),cookie(searchCookie,'',0),cookie(flowCookie,'',0)]);
}

export async function searchSpotify(req,res,email){
  const q=typeof req.query.q==='string'?req.query.q.trim():'';
  const type=typeof req.query.type==='string'?req.query.type:'track';
  if(q.length<2||q.length>150||!['track','album','playlist'].includes(type)){
    throw fail('Masukkan 2–150 karakter untuk mencari di Spotify.');
  }
  const refresh=searchToken(req,email);
  if(!refresh||!spotifyStatus(req,email).profile)throw fail('Hubungkan ulang Spotify untuk mengaktifkan pencarian.',401);
  const tokenResponse=await fetch('https://accounts.spotify.com/api/token',{
    method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh,client_id:client()}),
    signal:AbortSignal.timeout(8000)
  });
  if(tokenResponse.status===400||tokenResponse.status===401)throw fail('Hubungkan ulang Spotify untuk mengaktifkan pencarian.',401);
  if(!tokenResponse.ok)throw fail('Spotify sedang gagal merespons. Coba lagi sebentar.',502);
  const token=await tokenResponse.json();
  if(token.refresh_token){
    res.setHeader('Set-Cookie',cookie(searchCookie,sealSearchToken(email,token.refresh_token),86400*30));
  }
  const result=await fetch('https://api.spotify.com/v1/search?'+new URLSearchParams({q,type,limit:'10'}),{
    headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(8000)
  });
  if(result.status===429)throw fail('Batas pencarian Spotify tercapai. Coba lagi sebentar.',429);
  if(result.status===403)throw fail('Spotify menolak pencarian untuk akun ini. Periksa akses akun di Spotify Developer.',403);
  if(!result.ok)throw fail('Pencarian Spotify gagal. Coba lagi sebentar.',502);
  const data=await result.json();
  return {items:(data[type+'s']?.items||[]).filter(item=>item&&/^[a-zA-Z0-9]{22}$/.test(item.id)).map(item=>({
    uri:'spotify:'+type+':'+item.id,
    name:item.name,
    detail:item.artists?.map(artist=>artist.name).join(', ')||item.owner?.display_name||''
  }))};
}
