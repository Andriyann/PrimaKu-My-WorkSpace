import {cfg,onePPSource,tabs} from './config.js';
import {col,keyOf,norm} from './domain.js';
import {append,values} from './google.js';
import {linkedTab} from './linked-sheet.js';
import {fail} from './security.js';

const headerKey=value=>norm(value).replace(/[^a-z0-9]/g,'');
const nameKey=value=>norm(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const destinationKeys=['no','cliniccode','storename','giveaway','joinoneprice','ae','nohp','catatan'];
async function readLists(){
  const tab=await linkedTab(onePPSource.url,undefined,onePPSource.preferredTab);
  const [team,sheet]=await Promise.all([
    values(cfg().team,tabs.clinic,'A:AE','FORMATTED_VALUE'),
    values(tab.id,tab.title,'A:'+col(tab.gridProperties.columnCount-1),'FORMATTED_VALUE')
  ]);
  const heading=team[0]?.map(headerKey)||[];
  const positions=['namafaskes','alamat','ae','notelpon','1pp'].map(label=>heading.indexOf(headerKey(label)));
  if(positions.some(index=>index<0))throw fail('Kolom Data Akuisisi Klinik untuk One PP tidak lengkap.',502);
  const [nameIndex,addressIndex,aeIndex,phoneIndex,checkedIndex]=positions;
  const header=sheet.findIndex(row=>destinationKeys.every(key=>row.some(value=>headerKey(value)===key)));
  if(header<0)throw fail('Kolom Konfirmasi List One Price tidak lengkap.',502);
  const columns=Object.fromEntries(destinationKeys.map(key=>[key,sheet[header].findIndex(value=>headerKey(value)===key)]));
  const targets=sheet.slice(header+1);
  const names=new Set(targets.map(row=>nameKey(row[columns.storename])).filter(Boolean));
  const counts=new Map();
  for(const row of team.slice(1)){
    const name=nameKey(row[nameIndex]);
    if(name)counts.set(name,(counts.get(name)||0)+1);
  }
  const candidates=team.slice(1).flatMap((row,index)=>{
    const name=nameKey(row[nameIndex]);
    if(!name||norm(row[checkedIndex])!=='true'||names.has(name))return [];
    const phone=row[phoneIndex]||'';
    return [{row:index+2,key:keyOf(row),name:row[nameIndex],address:row[addressIndex]||'',
      ae:row[aeIndex]||'',phone:/^#/.test(phone)?'':phone,ambiguous:counts.get(name)>1}];
  });
  return {candidates,tab,columns,header,targets};
}

export async function onePPReview(){
  const {candidates}=await readLists();
  return {candidates};
}

export async function saveOnePPClinic(entry){
  const {row,key}=entry;
  const {candidates,tab,columns,header,targets}=await readLists();
  const clinic=candidates.find(candidate=>candidate.row===row&&candidate.key===key);
  if(!clinic)throw fail('Status 1PP berubah atau klinik sudah terdaftar. Muat ulang daftar validasi.',409);
  if(clinic.ambiguous)throw fail('Ada beberapa klinik dengan nama yang sama. Cocokkan identitasnya di sheet sumber.',409);
  const code=String(entry.code??'').trim();
  const ae=String(entry.ae??'').trim(),phone=String(entry.phone??'').trim(),note=String(entry.note??'').trim();
  if(!/^[a-z0-9][a-z0-9_-]{1,79}$/i.test(code)||ae.length>160||phone.length>80||note.length>2000||
    !['','Yes','No'].includes(entry.giveaway)){
    throw fail('Periksa ClinicCode, Giveaway, dan data klinik sebelum menyimpan.');
  }
  if(targets.some(target=>norm(target[columns.cliniccode])===norm(code)))throw fail('ClinicCode sudah ada di daftar One PP.',409);
  const valuesToSave=Array(Math.max(...Object.values(columns))+1).fill('');
  const lastNo=targets.reduce((max,target)=>Math.max(max,Number(target[columns.no])||0),0);
  for(const [field,value] of Object.entries({
    no:lastNo+1,cliniccode:code,storename:clinic.name,giveaway:entry.giveaway,
    joinoneprice:'Yes',ae,nohp:phone,catatan:note
  }))valuesToSave[columns[field]]=value;
  const result=await append(tab.id,tab.title,'A'+(header+1)+':'+col(valuesToSave.length-1),[valuesToSave]);
  return {ok:true,range:result.updates?.updatedRange};
}
