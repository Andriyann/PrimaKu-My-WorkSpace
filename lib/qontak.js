import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {cfg} from './config.js';
import {cookies,fail} from './security.js';

const gateway='https://api.mekari.com/qontak/chat/';
const accounts='https://account.mekari.com';
const settings=()=>({
  client:process.env.QONTAK_OAUTH_CLIENT_ID,
  secret:process.env.QONTAK_OAUTH_CLIENT_SECRET,
  scope:process.env.QONTAK_OAUTH_SCOPE,
  rooms:process.env.QONTAK_ROOMS_PATH,
  messages:process.env.QONTAK_MESSAGES_PATH
});
const pathPattern=/^[\w/-]+$/;
export function qontakConfigured(){
  const {client,secret,scope,rooms,messages}=settings();
  return Boolean(client&&secret&&scope&&rooms&&messages&&pathPattern.test(rooms)&&
    messages.includes('{roomId}')&&pathPattern.test(messages.replace('{roomId}','room')));
}

export function qontakAuthorize(state){
  const {client,scope}=settings();
  return accounts+'/auth?'+new URLSearchParams({client_id:client,response_type:'code',scope,state});
}

function key(){
  return createHash('sha256').update('mw-qontak:'+cfg().session).digest();
}

export function qontakSession(req,email){
  try{
    const [iv,tag,data]=cookies(req).mw_qontak.split('.').map(value=>Buffer.from(value,'base64url'));
    const cipher=createDecipheriv('aes-256-gcm',key(),iv);
    cipher.setAAD(Buffer.from(email));
    cipher.setAuthTag(tag);
    const grant=JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]));
    return grant.exp>Date.now()?grant.token:null;
  }catch{return null;}
}

export async function qontakExchange(code,email){
  const {client,secret,scope}=settings();
  const res=await fetch(accounts+'/auth/oauth2/token',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({client_id:client,client_secret:secret,scope,grant_type:'authorization_code',code}),
    signal:AbortSignal.timeout(10000)
  });
  if(!res.ok)throw fail('Otorisasi Mekari gagal.',502);
  const grant=await res.json();
  const seconds=Math.min(3600,Math.floor(Number(grant.expires_in)));
  if(typeof grant.access_token!=='string'||grant.access_token.length>1800||!(seconds>0)){
    throw fail('Mekari mengembalikan otorisasi yang tidak valid.',502);
  }
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(),iv);
  cipher.setAAD(Buffer.from(email));
  const data=Buffer.concat([cipher.update(JSON.stringify({token:grant.access_token,exp:Date.now()+seconds*1000})),cipher.final()]);
  return {seconds,value:[iv,cipher.getAuthTag(),data].map(part=>part.toString('base64url')).join('.')};
}

export async function qontakRead(token,room,page){
  if(room!==undefined&&(typeof room!=='string'||!/^[-\w]{1,128}$/.test(room)))throw fail('Room Qontak tidak valid.');
  const {rooms,messages}=settings();
  const path=room===undefined?rooms:messages.replace('{roomId}',room);
  const url=new URL(gateway+path.replace(/^\/+/, ''));
  url.searchParams.set('page',String(Math.max(1,Math.min(1000,Number.parseInt(page)||1))));
  const res=await fetch(url,{
    headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if(res.status===401)return {configured:true,connected:false};
  if(res.status===403)throw fail('Izin OAuth untuk membaca inbox Qontak belum tersedia.',403);
  if(!res.ok)throw fail('Inbox Qontak gagal dimuat ('+res.status+').',502);
  const result=await res.json();
  const rows=Array.isArray(result)?result:result.data;
  if(!Array.isArray(rows)||rows.some(row=>!row||typeof row.id!=='string'))throw fail('Format data Qontak tidak dikenali.',502);
  const text=value=>typeof value==='string'?value:'';
  return {configured:true,connected:true,rows:room===undefined?rows.map(row=>({
    id:row.id,name:text(row.name),text:text(row.last_message?.text),at:text(row.last_message_at)
  })):rows.map(row=>({
    id:row.id,text:text(row.text),at:text(row.created_at),type:text(row.participant_type||row.sender_type)
  }))};
}
