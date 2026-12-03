import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {xml} from './docx.js';
import {refundPdf} from './refund-pdf.js';
import {ADMIN_EMAIL,cfg} from './config.js';
import {exchange,identity} from './google.js';
import {challenge,cookie,cookies,fail,random,session,sign,verify} from './security.js';

const pdfType='application/pdf';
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
    name:200,clinic:200,bookingCode:100,submitterName:120,email:200,account:70,bank:100,holder:200,reason:1200,amount:30,nik:40,npwp:40,reference:100,to:200,cc:1500,subject:180,message:7200
  }).map(([key,length])=>[key,safeValue(entry[key],length)]));
  input.amount=input.amount.replace(/^Rp\.?\s*/i,'').replace(/\./g,'').trim();
  if(['name','email','account','bank','holder','reason','amount'].some(key=>!input[key])||
    !emailPattern.test(input.email)||!/^\d{1,15}$/.test(input.amount)){
    throw fail('Lengkapi data refund, email pelanggan, dan nominal rupiah.');
  }
  if(['name','clinic','bookingCode','submitterName','email','account','bank','holder','nik','npwp','reference','to','cc','subject'].some(key=>/[\r\n]/.test(input[key])))throw fail('Isian satu baris mengandung baris baru.');
  return input;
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

function signatureFile(raw){
  if(!raw)return null;
  if(raw.type!=='image/png'||typeof raw.data!=='string'||raw.data.length>350000)throw fail('Tanda tangan harus PNG maksimal 250 KB.');
  const file=proofFile(raw);
  const width=file.data.length>=24?file.data.readUInt32BE(16):0;
  const height=file.data.length>=24?file.data.readUInt32BE(20):0;
  if(!width||!height||width>1200||height>1200||file.data.length>250000)throw fail('Gambar tanda tangan tidak valid.');
  return file;
}

const lines=data=>Buffer.from(data).toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
const formName='Form Refund PrimaKu.pdf';

export async function refundMessage(entry){
  const fields=refundFields(entry);
  if(!emailPattern.test(fields.to)||!fields.subject||!fields.message)throw fail('Isi email tujuan, subjek, dan isi email.');
  const cc=[...new Set(fields.cc.split(/[,;]/).map(value=>value.trim().toLowerCase()).filter(Boolean))];
  if(cc.length>20||cc.some(address=>!emailPattern.test(address)))throw fail('Periksa alamat email CC.');
  const proof=proofFile(entry.proof);
  const signature=signatureFile(entry.signature);
  const boundary='refund_'+randomBytes(18).toString('hex');
  const alternative=boundary+'_body';
  const html='<html><body>'+fields.message.split(/\r?\n/).map(line=>
    fields.clinic&&line.trim()===fields.clinic?'<strong>'+xml(line)+'</strong>':xml(line)).join('<br>')+'</body></html>';
  const attachment=await refundPdf(fields,new Date(),proof,signature);
  // Keep all customer data in the MIME body/attachments. Header values cannot contain newlines.
  const subject=[...fields.subject.matchAll(/.{1,15}/gu)].map(([part])=>'=?UTF-8?B?'+Buffer.from(part).toString('base64')+'?=').join('\r\n ');
  return Buffer.from([
    'To: '+fields.to,...(cc.length?['Cc: '+cc.join(',\r\n ')]:[]),'Subject: '+subject,'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','',
    '--'+boundary,'Content-Type: multipart/alternative; boundary="'+alternative+'"','',
    '--'+alternative,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',lines(fields.message),
    '--'+alternative,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',lines(html),
    '--'+alternative+'--','',
    '--'+boundary,'Content-Type: '+pdfType,'Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="'+formName+'"','',lines(attachment),'--'+boundary+'--',''
  ].join('\r\n')).toString('base64url');
}

export async function deliverRefund(req,entry,send=false){
  const token=accessToken(req);
  if(!token)throw fail('Hubungkan Gmail akun kerja terlebih dahulu.',401);
  const raw=await refundMessage(entry);
  const result=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+(send?'messages/send':'drafts'),{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(send?{raw}:{message:{raw}}),signal:AbortSignal.timeout(20000)
  });
  if(!result.ok){
    const details=await result.json().catch(()=>null);
    const reasons=details?.error?.details||[];
    if(result.status===401)throw fail('Izin Gmail kedaluwarsa. Hubungkan ulang Gmail.',401);
    if(reasons.some(item=>item.reason==='SERVICE_DISABLED'))throw fail('Gmail API belum aktif di proyek Google Cloud.',503);
    throw fail('Gmail gagal '+(send?'mengirim email':'menyimpan draft')+' ('+result.status+'). Periksa izin Gmail akun kerja.',502);
  }
  return {ok:true,url:'https://mail.google.com/mail/u/?authuser='+encodeURIComponent(ADMIN_EMAIL)+(send?'#sent':'#drafts')};
}

export async function refundDownload(entry){
  const proof=proofFile(entry.proof);
  const document=await refundPdf(refundFields(entry),new Date(),proof,signatureFile(entry.signature));
  return {name:formName,mime:pdfType,data:document.toString('base64')};
}
