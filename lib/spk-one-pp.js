import template from './spk-one-pp-template.json' with {type:'json'};
import {privateDocxTemplate,xml,zip} from './docx.js';
import {fail} from './security.js';

const loadTemplate=privateDocxTemplate(template,'SPK_ONE_PP_TEMPLATE_KEY','Template SPK One PP belum dikonfigurasi.');
const documentPart='word/document.xml';
const dateLabel=new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'UTC'});

export function createSpkOnePP(entry){
  const fields={};
  for(const key of ['name','title','clinic','address']){
    const value=typeof entry[key]==='string'?entry[key].trim():'';
    if(!value||value.length>400||/[\x00-\x1f\ufffe\uffff]/.test(value))throw fail('Isi nama, jabatan, nama klinik, dan alamat klinik dengan lengkap.');
    fields[key]=value;
  }
  const day=String(entry.date??'');
  const date=new Date(day+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==day)throw fail('Tanggal surat tidak valid.');
  fields.date=dateLabel.format(date);
  const source=loadTemplate();
  const document=source[documentPart].toString().replace(/\{\{([a-z]+)\}\}/g,(_,key)=>xml(fields[key]));
  const name=fields.clinic.replace(/[<>:"/\\|?*]/g,'-').slice(0,110);
  return {name:'SPK One PP - '+name+'.docx',
    mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data:zip({...source,[documentPart]:document}).toString('base64')};
}
