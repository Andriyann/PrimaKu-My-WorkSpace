import {setTimeout as delay} from 'node:timers/promises';
import {cfg,ADMIN_EMAIL,a1} from './config.js';
let cached;
export async function exchange(params){const c=cfg();if(!c.client||!c.secret)throw new Error('Google OAuth belum dikonfigurasi');const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.client,client_secret:c.secret,...params}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('Otorisasi Google gagal. Periksa kredensial dan refresh token.');return r.json();}
export async function identity(token){const r=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('Identitas Google tidak tersedia');return r.json();}
export async function access(){if(cached&&cached.exp>Date.now()+60000)return cached.token;const c=cfg();if(!c.refresh)throw new Error('GOOGLE_REFRESH_TOKEN belum dipasang');const result=await exchange({grant_type:'refresh_token',refresh_token:c.refresh});const user=await identity(result.access_token);if(user.email?.toLowerCase()!==ADMIN_EMAIL||user.email_verified!==true)throw new Error('Refresh token bukan akun admin yang diizinkan');cached={token:result.access_token,exp:Date.now()+result.expires_in*1000};return cached.token;}
const sheetReads=new Map();
export async function google(url,method='GET',body){
  const address=new URL(url);
  const read=address.hostname==='sheets.googleapis.com'&&
    (method==='GET'||(method==='POST'&&address.pathname.endsWith('/developerMetadata:search')));
  if(!read){
    const result=await requestGoogle(address,url,method,body,false);
    if(address.hostname==='sheets.googleapis.com')sheetReads.clear();
    return result;
  }
  const key=JSON.stringify([cfg().refresh,method,url,body]);
  if(sheetReads.has(key))return sheetReads.get(key);
  const pending=requestGoogle(address,url,method,body,true);
  sheetReads.set(key,pending);
  try{return await pending;}
  finally{if(sheetReads.get(key)===pending)sheetReads.delete(key);}
}
async function requestGoogle(address,url,method,body,retryRead){
  const token=await access();
  const send=()=>fetch(url,{
    method,
    headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),
    signal:AbortSignal.timeout(20000)
  });
  let r=await send();
  for(let attempt=0;retryRead&&r.status===429&&attempt<2;attempt++){
    const retryAfter=r.headers.get('Retry-After');
    const seconds=Number(retryAfter);
    const requested=!retryAfter?0:Number.isFinite(seconds)?seconds*1000:Date.parse(retryAfter)-Date.now();
    if(requested>4000)break;
    await r.body?.cancel();
    await delay(Math.max(requested||0,1000*2**attempt+Math.random()*400));
    r=await send();
  }
  if(!r.ok){
    const host=address.hostname;
    const name={
      'sheets.googleapis.com':'Google Sheets API',
      'calendar.googleapis.com':'Google Calendar API',
      'www.googleapis.com':'Google Calendar API',
      'people.googleapis.com':'Google People API',
      'keep.googleapis.com':'Google Keep API',
      'docs.googleapis.com':'Google Docs API',
      'www.googleapis.com:drive':'Google Drive API',
      'tasks.googleapis.com':'Google Tasks API'
    }[host==='www.googleapis.com'&&address.pathname.startsWith('/drive/')?host+':drive':host]||'Google API';
    const details=await r.json().catch(()=>null);
    const reasons=(details?.error?.details||[]).map(item=>item.reason);
    console.error('Google API:',host,r.status,reasons);
    const message=r.status===429?`${name} sedang mencapai batas permintaan. Coba lagi dalam sekitar satu menit.`:
      reasons.includes('SERVICE_DISABLED')?`${name} belum aktif di proyek Google Cloud.`:
      reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')?`Izin untuk ${name} belum diberikan.`:
      `${name} gagal (${r.status}). Periksa akses akun kerja dan konfigurasi.`;
    throw Object.assign(new Error(message),{status:r.status===429?503:502,upstreamStatus:r.status});
  }
  if(r.status===204)return null;
  return r.json();
}
const base=id=>`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
export async function values(id,tab,range,mode='UNFORMATTED_VALUE'){const r=await google(`${base(id)}/values/${encodeURIComponent(a1(tab,range))}?valueRenderOption=${mode}&dateTimeRenderOption=SERIAL_NUMBER`);return r.values||[];}
export async function batchValues(id,tabRanges,mode='UNFORMATTED_VALUE'){const q=new URLSearchParams({valueRenderOption:mode,dateTimeRenderOption:'SERIAL_NUMBER'});for(const [tab,range] of tabRanges)q.append('ranges',a1(tab,range));const r=await google(`${base(id)}/values:batchGet?${q}`);return (r.valueRanges||[]).map(x=>x.values||[]);}
export async function write(id,tab,range,rows){return google(`${base(id)}/values/${encodeURIComponent(a1(tab,range))}?valueInputOption=RAW`,'PUT',{range:a1(tab,range),majorDimension:'ROWS',values:rows});}
export async function writeCells(id,tab,changes){if(!changes.length)return;return google(`${base(id)}/values:batchUpdate`,'POST',{valueInputOption:'RAW',data:changes.map(([range,value])=>({range:a1(tab,range),values:[[value]]}))});}
export async function append(id,tab,range,rows){return google(`${base(id)}/values/${encodeURIComponent(a1(tab,range))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,'POST',{range:a1(tab,range),values:rows});}
export async function cellInfo(id,tab,range){const q=new URLSearchParams({ranges:a1(tab,range),fields:'sheets(data(rowData(values(userEnteredValue,dataValidation))))'});const r=await google(`${base(id)}?${q}`);return r.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values?.[0]||{};}
export const calendarUrl=(suffix='')=>`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg().calendar)}/events${suffix}`;
