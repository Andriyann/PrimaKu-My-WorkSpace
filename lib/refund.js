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

function imageDimensions(file){
  const bytes=file.data;
  if(file.mime==='image/png'&&bytes.length>=24)return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
  if(file.mime!=='image/jpeg')return [];
  for(let i=2;i+8<bytes.length&&bytes[i]===255;){
    const marker=bytes[i+1],length=bytes.readUInt16BE(i+2);
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
      return [bytes.readUInt16BE(i+7),bytes.readUInt16BE(i+5)];
    }
    if(length<2||marker===0xda)break;
    i+=length+2;
  }
  return [];
}

function insertImage(parts,file,role,maxWidth,maxHeight){
  if(!file)return '';
  const [width,height]=imageDimensions(file);
  if(!width||!height)return '';
  const scale=Math.min(maxWidth/width,maxHeight/height);
  const cx=Math.round(width*scale*9525),cy=Math.round(height*scale*9525);
  const extension=file.mime==='image/png'?'png':'jpeg';
  const path='media/refund-'+role+'.'+extension;
  const id=role==='signature'?101:102;
  const relationship='rIdRefund'+id;
  parts['word/'+path]=file.data;
  const rels='word/_rels/document.xml.rels';
  parts[rels]=parts[rels].replace('</ns0:Relationships>',
    '<ns0:Relationship Id="'+relationship+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="'+path+'" /></ns0:Relationships>');
  const types='[Content_Types].xml';
  if(extension==='jpeg'&&!parts[types].includes('Extension="jpeg"')){
    parts[types]=parts[types].replace('</ns0:Types>','<ns0:Default Extension="jpeg" ContentType="image/jpeg" /></ns0:Types>');
  }
  return '<w:r><w:drawing><wp:inline><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="'+role+
    '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+
    '" name="'+role+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+relationship+
    '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+
    '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

export function refundDocument(fields,hasProof=false,now=new Date(),proof,signature){
  const parts={...template};
  const signatureRun=insertImage(parts,signature,'signature',80,54);
  const proofRun=insertImage(parts,proof,'proof',570,480);
  const reason=xml(fields.reason.replace(/\s+/g,' '));
  const booking=fields.bookingCode?'<w:t xml:space="preserve">Kode Booking: '+xml(fields.bookingCode)+'</w:t><w:br/>':'';
  const evidence='<w:r><w:br w:type="page"/>'+booking+'<w:t xml:space="preserve">Alasan Cancel: '+reason+
    '</w:t></w:r>'+(proofRun?'<w:r><w:br/></w:r>'+proofRun:
      proof?'<w:r><w:br/><w:t>Bukti pembayaran terlampir bersama email.</w:t></w:r>':'');
  const vars={...fields,reference:fields.reference||'………………………',activity:'Refund '+(fields.clinic||fields.name),
    date:longDate.format(now),attachmentCount:hasProof?1:0,nik:fields.nik||'-',npwp:fields.npwp||'-',
    amount:'Rp '+rupiah.format(Number(fields.amount))};
  parts['word/document.xml']=parts['word/document.xml']
    .replace(/\{\{(\w+)\}\}/g,(_,key)=>key==='refundEvidence'?evidence:
      key==='refundSignature'?signatureRun:xml(vars[key]??''));
  return zip(parts);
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
  const [width,height]=imageDimensions(file);
  if(!width||!height||width>1200||height>1200||file.data.length>250000)throw fail('Gambar tanda tangan tidak valid.');
  return file;
}

const lines=data=>Buffer.from(data).toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
const formName='Form Refund PrimaKu.docx';

export function refundMessage(entry){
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
  const attachments=[{mime:docxType,name:formName,data:refundDocument(fields,Boolean(proof),new Date(),proof,signature)},...(proof?[proof]:[])];
  // Keep all customer data in the MIME body/attachments. Header values cannot contain newlines.
  const subject=[...fields.subject.matchAll(/.{1,15}/gu)].map(([part])=>'=?UTF-8?B?'+Buffer.from(part).toString('base64')+'?=').join('\r\n ');
  return Buffer.from([
    'To: '+fields.to,...(cc.length?['Cc: '+cc.join(',\r\n ')]:[]),'Subject: '+subject,'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"','',
    '--'+boundary,'Content-Type: multipart/alternative; boundary="'+alternative+'"','',
    '--'+alternative,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',lines(fields.message),
    '--'+alternative,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',lines(html),
    '--'+alternative+'--','',
    ...attachments.flatMap(file=>['--'+boundary,'Content-Type: '+file.mime,'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="'+file.name+'"','',lines(file.data)]),'--'+boundary+'--',''
  ].join('\r\n')).toString('base64url');
}

export async function deliverRefund(req,entry,send=false){
  const token=accessToken(req);
  if(!token)throw fail('Hubungkan Gmail akun kerja terlebih dahulu.',401);
  const raw=refundMessage(entry);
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

export function refundDownload(entry){
  const proof=proofFile(entry.proof);
  return {name:formName,mime:docxType,data:refundDocument(refundFields(entry),Boolean(proof),new Date(),proof,signatureFile(entry.signature)).toString('base64')};
}
