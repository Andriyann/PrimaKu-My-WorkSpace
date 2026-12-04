import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {cfg,isAdminEmail} from './config.js';
export function sign(data,seconds){const secret=cfg().session;if(secret.length<32)throw new Error('SESSION_SECRET minimal 32 karakter');const body=Buffer.from(JSON.stringify({...data,exp:Math.floor(Date.now()/1000)+seconds})).toString('base64url');return body+'.'+createHmac('sha256',secret).update(body).digest('base64url');}
export function verify(token,kind){try{if(typeof token!=='string'||token.length>4096||cfg().session.length<32)return null;const [body,mac,extra]=token.split('.');if(extra!==undefined||!body||!mac)return null;const expected=createHmac('sha256',cfg().session).update(body).digest();const got=Buffer.from(mac,'base64url');if(got.length!==expected.length||!timingSafeEqual(got,expected))return null;const data=JSON.parse(Buffer.from(body,'base64url').toString());return data.kind===kind&&data.exp>Math.floor(Date.now()/1000)?data:null;}catch{return null;}}
export const random=()=>randomBytes(32).toString('base64url');
export const challenge=v=>createHash('sha256').update(v).digest('base64url');
export function cookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(x=>x.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x.length===2));}
export function cookie(name,value,maxAge){return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg().url.startsWith('https:')?'; Secure':''}`;}
export function session(req){const c=cookies(req);const a=verify(c.mw_admin,'admin');if(isAdminEmail(a?.email))return {role:'admin',email:a.email};const guest=verify(c.mw_guest,'guest-session');if(guest)return {role:'guest',scope:guest.scope==='workspace'?'workspace':'presentation'};return {role:'anonymous'};}
export function requireOrigin(req){if(req.headers.origin!==cfg().url)throw Object.assign(new Error('Origin tidak diizinkan'),{status:403});}
export function requireAdmin(req){if(session(req).role!=='admin')throw Object.assign(new Error('Admin diperlukan'),{status:403});}
export function body(req){const b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||typeof b!=='object'||Array.isArray(b))throw Object.assign(new Error('JSON tidak valid'),{status:400});return b;}
export const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
export const fail=(msg,status=400)=>Object.assign(new Error(msg),{status});
