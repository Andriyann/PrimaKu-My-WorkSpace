import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto';
import {cfg} from './config.js';
import {append,values,write} from './google.js';
import {fail} from './security.js';
import {workspaceStorage} from './workspace-storage.js';

const tab='Workspace Refund Drafts';
const headers=['Draf terenkripsi','Riwayat terenkripsi'];
const fields=['clinic','bookingCode','name','email','account','bank','holder','amount','nik','npwp','reference','reason','salutation','subject','message','submitterName'];
const key=()=>createHmac('sha256',cfg().session).update('workspace-refund-history-v1').digest();

function seal(data){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(),iv);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
}
function open(value){
  const bytes=Buffer.from(value,'base64');
  const decipher=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]));
}
export async function guestRefundHistory(){
  const personal=await workspaceStorage(tab,headers,{readOnly:true});
  if(!personal)return [];
  const rows=await values(personal,tab,'B2:B');
  return rows.map(row=>row[0]).filter(Boolean).slice(-30).reverse().map(encoded=>{
    const {fields,savedAt,sentId}=open(encoded);
    return {clinic:fields.clinic,savedAt,sent:Boolean(sentId)};
  });
}
export async function refundHistory(entry){
  if(!entry){
    const personal=await workspaceStorage(tab,headers);
    const rows=await values(personal,tab,'A1:B');
    return {draft:rows[0]?.[0]&&rows[0][0]!==headers[0]?open(rows[0][0]):null,
      history:rows.slice(1).map(row=>row[1]).filter(Boolean).slice(-30).reverse().map(open)};
  }
  const sentId=typeof entry.sentId==='string'&&/^[0-9a-f-]{36}$/.test(entry.sentId)?entry.sentId:'';
  const draft={...(sentId?{sentId}:{}),fields:Object.fromEntries(fields.map(field=>[field,String(entry.fields?.[field]??'')])),
    edited:Boolean(entry.edited),savedAt:new Date().toISOString()};
  for(const field of ['to','cc']){
    const people=entry[field];
    if(!Array.isArray(people)||people.length>(field==='to'?1:30))throw fail('Penerima draf tidak valid.');
    draft[field]=people.map(({email,name})=>({email:String(email).slice(0,250),name:String(name).slice(0,250)}));
  }
  if(Buffer.byteLength(JSON.stringify(draft))>35000)throw fail('Isian draf terlalu panjang.');
  const personal=await workspaceStorage(tab,headers);
  const encoded=seal(draft);
  if(sentId){
    const history=await values(personal,tab,'B2:B');
    const previous=history.slice(-30).findLast(row=>row[0]&&open(row[0]).sentId===sentId);
    if(!previous)await append(personal,tab,'B:B',[[encoded]]);
    if(entry.clearDraft===true){
      const [[current]=[]]=await values(personal,tab,'A1');
      if(current&&current!==headers[0]){
        const saved=open(current);
        const content=record=>JSON.stringify([record.fields,record.to,record.cc,record.edited]);
        if(content(saved)===content(draft))await write(personal,tab,'A1',[[headers[0]]]);
      }
    }
    return {draft:previous?open(previous[0]):draft};
  }
  await write(personal,tab,'A1',[[encoded]]);
  return {draft};
}
