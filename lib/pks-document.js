import {createDecipheriv} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import template from './pks-template.json' with {type:'json'};
import {append} from './google.js';
import {today} from './config.js';
import {fail} from './security.js';
import {workspaceStorage} from './workspace-storage.js';
import {xml,zip} from './docx.js';

const tab='PKS Workspace Number Log';
const documentPart='word/document.xml';
const dateLabel=new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'UTC'});
let parts;
function loadTemplate(){
  if(parts)return parts;
  const key=Buffer.from(process.env.PKS_TEMPLATE_KEY||'','base64');
  if(key.length!==32)throw fail('Template PKS belum dikonfigurasi.',503);
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(template.iv,'base64'));
  decipher.setAuthTag(Buffer.from(template.tag,'base64'));
  const data=Buffer.concat([decipher.update(Buffer.from(template.data,'base64')),decipher.final()]);
  parts=Object.fromEntries(Object.entries(JSON.parse(gunzipSync(data))).map(([name,content])=>[name,Buffer.from(content,'base64')]));
  return parts;
}

export function pksFields(entry){
  const fields={};
  for(const key of ['clinic','address','contact','phone','email','bank','account','holder','signer','title']){
    const value=String(entry[key]??'').trim();
    if((!value&&!['signer','title'].includes(key))||value.length>400||/[\x00-\x1f]/.test(value))throw fail('Periksa semua isian PKS.');
    fields[key]=value;
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email))throw fail('Email korespondensi tidak valid.');
  fields.signer ||=fields.contact;
  fields.title ||='Penanggung Jawab';
  const day=String(entry.effective??'');
  const start=new Date(day+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(+start)||start.toISOString().slice(0,10)!==day||
    start.getUTCFullYear()<1900||start.getUTCFullYear()>9998)throw fail('Tanggal efektif tidak valid.');
  const end=new Date(start);
  end.setUTCFullYear(start.getUTCFullYear()+1);
  if(end.getUTCMonth()!==start.getUTCMonth())end.setUTCDate(0);
  return {...fields,effective:dateLabel.format(start),expires:dateLabel.format(end)};
}

export async function createPks(entry){
  const fields=pksFields(entry), source=loadTemplate();
  const personal=await workspaceStorage(tab,['Waktu nomor dibuat']);
  const creationDay=today();
  const result=await append(personal,tab,'A:A',[[new Date().toISOString()]]);
  const row=Number(result?.updates?.updatedRange?.match(/!A(\d+)(?::A\d+)?$/)?.[1]);
  if(!Number.isSafeInteger(row)||row<2)throw fail('Nomor PKS gagal dibaca dari log.',502);
  const number='PKS-PVD/'+creationDay.slice(0,7).replace('-','/')+'/'+(510+row);
  const document=source[documentPart].toString().replace(/\{\{([a-z]+)\}\}/g,(_,key)=>xml(key==='number'?number:fields[key]));
  const name=fields.clinic.replace(/[<>:"/\\|?*]/g,'-').slice(0,110);
  return {number,name:number.replaceAll('/','-')+' - '+name+'.docx',
    mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data:zip({...source,[documentPart]:document}).toString('base64')};
}
