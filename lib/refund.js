import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {crc32} from 'node:zlib';
import template from './refund-template.json' with {type:'json'};
import {ADMIN_EMAIL,cfg,TZ} from './config.js';
import {exchange,identity} from './google.js';
import {challenge,cookie,cookies,fail,random,session,sign,verify} from './security.js';

const docxType='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const scope='https://www.googleapis.com/auth/gmail.compose';
const flowCookie='mw_refund_oauth';
const tokenCookie='mw_refund_gmail';
const callback=()=>cfg().url+'/api/auth/callback';
const tokenKey=()=>createHash('sha256').update('refund-gmail:'+cfg().session).digest();

function sealToken(value){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',tokenKey(),iv);
  return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}

function accessToken(req){
  try{
    const raw=cookies(req)[tokenCookie];
    if(!raw||raw.length>3500)return '';
    const packed=Buffer.from(raw,'base64url');
    const decrypt=createDecipheriv('aes-256-gcm',tokenKey(),packed.subarray(0,12));
    decrypt.setAuthTag(packed.subarray(-16));
    const checked=verify(Buffer.concat([decrypt.update(packed.subarray(12,-16)),decrypt.final()]).toString(),'refund-token');
    return checked?.email===session(req).email?checked.token:'';
  }catch{return '';}
}

export const refundGmailConnected=req=>Boolean(accessToken(req));
export const refundGmailLogout=()=>[cookie(flowCookie,'',0),cookie(tokenCookie,'',0)];

export function startRefundGmail(res){
  const state='refund_'+random(),verifier=random();
  res.setHeader('Set-Cookie',cookie(flowCookie,sign({kind:'refund-oauth',state,verifier},600),600));
  const query=new URLSearchParams({client_id:cfg().client,redirect_uri:callback(),response_type:'code',
    scope:'openid email '+scope,state,code_challenge:challenge(verifier),code_challenge_method:'S256',
    login_hint:ADMIN_EMAIL,prompt:'consent select_account'});
  return 'https://accounts.google.com/o/oauth2/v2/auth?'+query;
}

export async function finishRefundGmail(req,res){
  const flow=verify(cookies(req)[flowCookie],'refund-oauth');
  const clear=cookie(flowCookie,'',0);
  res.setHeader('Set-Cookie',clear);
  if(session(req).email!==ADMIN_EMAIL||!flow||flow.state!==req.query.state||typeof req.query.code!=='string')return '/?refund=denied';
  try{
    const token=await exchange({grant_type:'authorization_code',code:req.query.code,redirect_uri:callback(),code_verifier:flow.verifier});
    const user=await identity(token.access_token);
    if(user.email_verified!==true||user.email?.toLowerCase()!==ADMIN_EMAIL||!token.scope?.split(' ').includes(scope))return '/?refund=denied';
    const ttl=Math.max(1,Math.min(Number(token.expires_in)||3600,3600)-30);
    const connection=sealToken(sign({kind:'refund-token',email:ADMIN_EMAIL,token:token.access_token},ttl));
    res.setHeader('Set-Cookie',[clear,cookie(tokenCookie,connection,ttl)]);
    return '/?refund=connected';
  }catch{return '/?refund=denied';}
}

const safeValue=(raw,max)=>{
  if(typeof raw!=='string')return '';
  const value=raw.trim();
  if(value.length>max||/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(value))throw fail('Panjang atau karakter isian refund tidak valid.');
  return value;
};
const emailPattern=/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i;

export function refundFields(entry){
  const input=Object.fromEntries(Object.entries({
    name:200,email:200,account:70,bank:100,holder:200,reason:1200,amount:20,nik:40,npwp:40,reference:100,to:200,subject:180,message:6000
  }).map(([key,length])=>[key,safeValue(entry[key],length)]));
  if(['name','email','account','bank','holder','reason','amount'].some(key=>!input[key])||
    !emailPattern.test(input.email)||!/^\d{1,15}$/.test(input.amount)){
    throw fail('Lengkapi data refund, email pelanggan, dan nominal rupiah.');
  }
  if(['name','email','account','bank','holder','nik','npwp','reference','to','subject'].some(key=>/[\r\n]/.test(input[key])))throw fail('Isian satu baris mengandung baris baru.');
  return input;
}

const xml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[char]);
const longDate=new Intl.DateTimeFormat('id-ID',{timeZone:TZ,dateStyle:'long'});
const rupiah=new Intl.NumberFormat('id-ID');

// DOCX stores its XML parts in a ZIP archive. Store entries uncompressed to preserve the template.
function zip(parts){
  const files=[],directory=[];
  let offset=0,directorySize=0;
  for(const [name,content] of Object.entries(parts)){
    const path=Buffer.from(name),data=Buffer.from(content),checksum=crc32(data);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt32LE(checksum,14);
    local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(path.length,26);
    files.push(local,path,data);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20,4);
    central.writeUInt16LE(20,6);
    central.writeUInt32LE(checksum,16);
    central.writeUInt32LE(data.length,20);
    central.writeUInt32LE(data.length,24);
    central.writeUInt16LE(path.length,28);
    central.writeUInt32LE(offset,42);
    directory.push(central,path);
    offset+=local.length+path.length+data.length;
    directorySize+=central.length+path.length;
  }
  const end=Buffer.alloc(22),entries=directory.length/2;
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries,8);
  end.writeUInt16LE(entries,10);
  end.writeUInt32LE(directorySize,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...files,...directory,end]);
}

export function refundDocument(fields,hasProof=false,now=new Date()){
  const vars={...fields,reference:fields.reference||'………………………',activity:'Refund '+fields.name+' — '+fields.reason.replace(/\s+/g,' '),
    date:longDate.format(now),attachmentCount:hasProof?1:0,nik:fields.nik||'-',npwp:fields.npwp||'-',
    amount:'Rp '+rupiah.format(Number(fields.amount))};
  const document=template['word/document.xml'].replace(/\{\{(\w+)\}\}/g,(_,key)=>xml(vars[key]??''));
  return zip({...template,'word/document.xml':document});
}

function proofFile(proof){
  if(!proof)return null;
  const mime=proof.type;
  if(!['image/png','image/jpeg','application/pdf'].includes(mime)||typeof proof.data!=='string'||
    proof.data.length>2800000||!/^[a-z0-9+/]+={0,2}$/i.test(proof.data))throw fail('Bukti pembayaran harus PNG, JPG, atau PDF maksimal 2 MB.');
  const data=Buffer.from(proof.data,'base64');
  const prefix={'image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff','application/pdf':'255044462d'}[mime];
  if(data.length>2000000||!data.subarray(0,prefix.length/2).equals(Buffer.from(prefix,'hex')))throw fail('Isi bukti pembayaran tidak valid.');
  return {mime,name:'Bukti Pembayaran.'+{'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'}[mime],data};
}

const lines=data=>Buffer.from(data).toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
const formName='Form Refund PrimaKu.docx';

export function refundMessage(entry){
  const fields=refundFields(entry);
  if(!emailPattern.test(fields.to)||!fields.subject||!fields.message)throw fail('Isi email tujuan, subjek, dan isi draft.');
  const proof=proofFile(entry.proof);
  const boundary='refund_'+randomBytes(18).toString('hex');
  const attachments=[{mime:docxType,name:formName,data:refundDocument(fields,Boolean(proof))},...(proof?[proof]:[])];
  // Keep all customer data in the MIME body/attachments. Header values cannot contain newlines.
  const subject=[...fields.subject.matchAll(/.{1,15}/gu)].map(([part])=>'=?UTF-8?B?'+Buffer.from(part).toString('base64')+'?=').join('\r\n ');
  return Buffer.from([
    'To: '+fields.to,'Subject: '+subject,'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','',
    '--'+boundary,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',lines(fields.message),
    ...attachments.flatMap(file=>['--'+boundary,'Content-Type: '+file.mime,'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="'+file.name+'"','',lines(file.data)]),'--'+boundary+'--',''
  ].join('\r\n')).toString('base64url');
}

export async function createRefundDraft(req,entry){
  const token=accessToken(req);
  if(!token)throw fail('Hubungkan Gmail akun kerja sebelum membuat draft.',401);
  const raw=refundMessage(entry);
  const result=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({message:{raw}}),signal:AbortSignal.timeout(20000)
  });
  if(!result.ok){
    const details=await result.json().catch(()=>null);
    const reasons=details?.error?.details||[];
    if(result.status===401)throw fail('Izin Gmail kedaluwarsa. Hubungkan ulang Gmail.',401);
    if(reasons.some(item=>item.reason==='SERVICE_DISABLED'))throw fail('Gmail API belum aktif di proyek Google Cloud.',503);
    throw fail('Gmail gagal menyimpan draft ('+result.status+'). Periksa izin Gmail akun kerja.',502);
  }
  return {ok:true,url:'https://mail.google.com/mail/u/?authuser='+encodeURIComponent(ADMIN_EMAIL)+'#drafts'};
}

export function refundDownload(entry){
  return {name:formName,mime:docxType,data:refundDocument(refundFields(entry),Boolean(proofFile(entry.proof))).toString('base64')};
}
