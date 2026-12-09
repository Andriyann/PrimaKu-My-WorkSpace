import {createECDH,createHmac,createPrivateKey,sign,timingSafeEqual} from 'node:crypto';
import {cfg,TZ} from './config.js';
import {append,values,writeCells} from './google.js';
import {workspaceStorage} from './workspace-storage.js';
import {tasksForDay} from './calendar-tasks.js';
import {fail} from './security.js';

const tab='_Task Push Devices';
const headers=['Endpoint','Status','Slot terakhir'];
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:TZ,dateStyle:'short',timeStyle:'short'});

export function taskPushSlot(now=new Date()){
 const [day,time]=clock.format(now).split(' ');
 const hour=time.slice(0,2);
 return ['09','17'].includes(hour)?{day,tag:day+'-'+hour}:null;
}

function keys(){
 const secret=cfg().session;
 if(secret.length<32||!process.env.CRON_SECRET)return null;
 const privateKey=createHmac('sha256',secret).update('primaku-task-push-v1').digest();
 privateKey[0]&=127;
 privateKey[31]|=1;
 const ecdh=createECDH('prime256v1');
 ecdh.setPrivateKey(privateKey);
 const publicKey=ecdh.getPublicKey();
 const encode=bytes=>bytes.toString('base64url');
 return {publicKey:encode(publicKey),key:createPrivateKey({format:'jwk',key:{
  kty:'EC',crv:'P-256',d:encode(privateKey),x:encode(publicKey.subarray(1,33)),y:encode(publicKey.subarray(33))
 }})};
}

export const taskPushPublicKey=()=>keys()?.publicKey||'';

export function pushEndpoint(value){
 try{
  const url=new URL(value);
  const host=url.hostname;
  const known=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(host)||
   host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com');
  if(url.protocol==='https:'&&known&&!url.port&&!url.username&&!url.password&&!url.hash&&url.pathname!=='/'&&url.href.length<=2048)return url.href;
 }catch{}
 throw fail('Layanan push browser ini belum didukung.',400);
}

export async function saveTaskPush(endpoint,enabled){
 endpoint=pushEndpoint(endpoint);
 if(enabled&&!taskPushPublicKey())throw fail('Pengingat terjadwal belum dikonfigurasi.',503);
 const id=await workspaceStorage(tab,headers,{readOnly:!enabled});
 if(!id)return;
 const rows=await values(id,tab,'A2:C');
 const changes=rows.flatMap((row,index)=>row[0]===endpoint?[[`B${index+2}`,enabled?'Aktif':'Nonaktif']]:[]);
 if(changes.length)await writeCells(id,tab,changes);
 else if(enabled)await append(id,tab,'A:C',[[endpoint,'Aktif','']]);
}

async function sendPush(endpoint,credentials,tag){
 endpoint=pushEndpoint(endpoint);
 const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
 const jwt=encode({typ:'JWT',alg:'ES256'})+'.'+encode({
  aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:cfg().url
 });
 const signature=sign('sha256',Buffer.from(jwt),{key:credentials.key,dsaEncoding:'ieee-p1363'}).toString('base64url');
 const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{
  Authorization:`vapid t=${jwt}.${signature}, k=${credentials.publicKey}`,
  TTL:'900',Urgency:'high',Topic:tag
 }});
 return response.status;
}

export async function runTaskPush(auth){
 const expected=Buffer.from('Bearer '+(process.env.CRON_SECRET||''));
 const supplied=Buffer.from(typeof auth==='string'?auth:'');
 if(!process.env.CRON_SECRET||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw fail('Akses ditolak.',401);
 const slot=taskPushSlot();
 if(!slot)return {sent:0};
 const id=await workspaceStorage(tab,headers,{readOnly:true});
 if(!id)return {sent:0};
 const rows=await values(id,tab,'A2:C');
 const devices=new Map();
 rows.forEach(([endpoint,status,last],index)=>{
  if(!endpoint||status!=='Aktif')return;
  const device=devices.get(endpoint)||{indexes:[],delivered:false};
  device.indexes.push(index+2);
  device.delivered ||= last===slot.tag;
  devices.set(endpoint,device);
 });
 const pending=[...devices].filter(([,device])=>!device.delivered);
 if(!pending.length||!(await tasksForDay(slot.day,slot.day,false,true)).rows.length)return {sent:0};
 const credentials=keys();
 if(!credentials)throw fail('Pengingat terjadwal belum dikonfigurasi.',503);
 const results=await Promise.allSettled(pending.map(async ([endpoint,{indexes}])=>({status:await sendPush(endpoint,credentials,slot.tag),indexes})));
 const succeeded=result=>result.status==='fulfilled'&&result.value.status>=200&&result.value.status<300;
 await writeCells(id,tab,results.flatMap((result,index)=>{
  const rows=pending[index][1].indexes;
  if(succeeded(result))return rows.map(row=>['C'+row,slot.tag]);
  if(result.status==='fulfilled'&&[404,410].includes(result.value.status))return rows.map(row=>['B'+row,'Nonaktif']);
  return [];
 }));
 return {sent:results.filter(succeeded).length,failed:results.filter(result=>!succeeded(result)).length};
}
