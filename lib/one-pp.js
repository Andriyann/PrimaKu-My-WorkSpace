import {createHash} from 'node:crypto';
import {cfg,onePPSource,tabs} from './config.js';
import {col,keyOf,norm} from './domain.js';
import {append,google,values} from './google.js';
import {linkedTab} from './linked-sheet.js';
import {fail} from './security.js';
import {sheetCellText} from './table-filters.js';

const headerKey=value=>norm(value).replace(/[^a-z0-9]/g,'');
const nameKey=value=>norm(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const associationKey='workspace.onepp.reviewed';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sheetsUrl=id=>'https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
const onePPValue=value=>sheetCellText(value).replace(/^[-–—]+$/,'');
const validClinicCode=value=>/^[a-z0-9][a-z0-9_-]{1,79}$/i.test(value);
const destinationAliases={cliniccode:['clinicid','idklinik','idclinic'],storename:['namaklinik','namafaskes'],
  joinoneprice:['konfirmasioneprice'],wilayah:['domisili','area']};
const destinationIndex=(row,key)=>row.findIndex(label=>[key,...(destinationAliases[key]||[])].includes(headerKey(label)));
const destinationKeys=['no','cliniccode','storename','giveaway','joinoneprice','ae','nohp','catatan'];
async function readLists(){
  const tab=await linkedTab(onePPSource.url,undefined,onePPSource.preferredTab);
  const [team,sheet,associations]=await Promise.all([
    values(cfg().team,tabs.clinic,'A:AE','FORMATTED_VALUE'),
    values(tab.id,tab.title,'A:'+col(tab.gridProperties.columnCount-1),'FORMATTED_VALUE'),
    google(sheetsUrl(tab.id)+'/developerMetadata:search','POST',{
      dataFilters:[{developerMetadataLookup:{metadataKey:associationKey}}]
    })
  ]);
  const heading=team[0]?.map(headerKey)||[];
  const positions=['namafaskes','alamat','ae','notelpon','1pp'].map(label=>heading.indexOf(headerKey(label)));
  if(positions.some(index=>index<0))throw fail('Kolom Data Akuisisi Klinik untuk One PP tidak lengkap.',502);
  const [nameIndex,addressIndex,aeIndex,phoneIndex,checkedIndex]=positions;
  const header=sheet.findIndex(row=>destinationKeys.every(key=>destinationIndex(row,key)>=0));
  if(header<0)throw fail('Kolom Konfirmasi List One Price tidak lengkap.',502);
  const columns=Object.fromEntries(destinationKeys.map(key=>[key,destinationIndex(sheet[header],key)]));
  const inject=sheet[header].findIndex(label=>['sudahdiinject','sudahinject','statusinject','inject'].includes(headerKey(label)));
  const wilayah=destinationIndex(sheet[header],'wilayah');
  if(inject>=0)columns.inject=inject;
  if(wilayah>=0)columns.wilayah=wilayah;
  const regionIndex=heading.indexOf('domisili');
  const targets=sheet.slice(header+1);
  const names=new Set(targets.map(row=>nameKey(row[columns.storename])).filter(Boolean));
  const reviewed=new Set((associations.matchedDeveloperMetadata||[]).flatMap(({developerMetadata:m})=>{
    const location=m.location?.dimensionRange;
    const target=location?.sheetId===tab.sheetId?sheet[location.startIndex]:null;
    return target&&m.metadataValue?.endsWith(':'+digest(norm(target[columns.cliniccode])))?[m.metadataValue.split(':')[0]]:[];
  }));
  const counts=new Map();
  for(const row of team.slice(1)){
    const name=nameKey(row[nameIndex]);
    if(name)counts.set(name,(counts.get(name)||0)+1);
  }
  const candidates=team.slice(1).flatMap((row,index)=>{
    const name=nameKey(row[nameIndex]);
    if(!name||norm(row[checkedIndex])!=='true'||names.has(name)||reviewed.has(digest(keyOf(row))))return [];
    const phone=row[phoneIndex]||'';
    return [{row:index+2,key:keyOf(row),name:row[nameIndex],address:row[addressIndex]||'',
      ae:row[aeIndex]||'',region:row[regionIndex]||'',phone:/^#/.test(phone)?'':phone,ambiguous:counts.get(name)>1}];
  });
  return {candidates,tab,columns,header,targets,inject};
}

export async function onePPReview(){
  const {candidates,targets,columns,header,tab,inject}=await readLists();
  const followUp={missingCode:[],missingAe:[],pendingInjection:[],injected:[]};
  targets.forEach((cells,index)=>{
    const name=onePPValue(cells[columns.storename]);
    const code=onePPValue(cells[columns.cliniccode]);
    if((!name&&!code)||!['yes','ya','ikut','true'].includes(norm(cells[columns.joinoneprice])))return;
    const row={row:header+index+2,name:name||code,code};
    const hasCode=validClinicCode(code);
    if(!hasCode)followUp.missingCode.push(row);
    if(!onePPValue(cells[columns.ae]))followUp.missingAe.push(row);
    if(inject<0)return;
    const injected=['sudah','yes','ya','true','sudah diinject','sudah di inject','injected'].includes(norm(cells[inject]));
    if(injected&&hasCode)followUp.injected.push(row);
    else if(hasCode)followUp.pendingInjection.push(row);
  });
  return {candidates,followUp,injectionAvailable:inject>=0,
    source:'https://docs.google.com/spreadsheets/d/'+tab.id+'/edit#gid='+tab.sheetId};
}

export async function saveOnePPClinic(entry){
  const {row,key}=entry;
  const {candidates,tab,columns,header,targets}=await readLists();
  const clinic=candidates.find(candidate=>candidate.row===row&&candidate.key===key);
  if(!clinic)throw fail('Status 1PP berubah atau klinik sudah terdaftar. Muat ulang daftar validasi.',409);
  if(clinic.ambiguous)throw fail('Ada beberapa klinik dengan nama yang sama. Cocokkan identitasnya di sheet sumber.',409);
  const code=onePPValue(entry.code);
  const name=onePPValue(clinic.name);
  const {join,injection}=entry;
  if(!name||!['Yes','No'].includes(join)||!['Sudah','Belum'].includes(injection)){
    throw fail('Nama klinik, Join One Price, dan status inject wajib diisi.');
  }
  if(columns.inject===undefined)throw fail('Kolom status inject belum ditemukan di tab One PP.',409);
  if(injection==='Sudah'&&(!code||join!=='Yes'))throw fail('Status Sudah di-inject memerlukan ClinicCode dan Join One Price = Yes.');
  const region=onePPValue(entry.region);
  if(region&&columns.wilayah===undefined)throw fail('Kolom Wilayah belum ditemukan di tab One PP.',409);
  const ae=onePPValue(entry.ae),phone=String(entry.phone??'').trim(),note=String(entry.note??'').trim();
  if((code&&!validClinicCode(code))||ae.length>160||region.length>160||phone.length>80||note.length>2000||
    !['','Yes','No'].includes(entry.giveaway)){
    throw fail('Periksa ClinicCode, Giveaway, dan data klinik sebelum menyimpan.');
  }
  const matches=targets.flatMap((cells,index)=>code&&norm(cells[columns.cliniccode])===norm(code)?[{cells,index:header+1+index}]:[]);
  if(matches.length>1)throw fail('Ada beberapa baris One PP dengan ClinicCode yang sama. Periksa baris tujuan di sheet.',409);
  if(matches.length){
    if(!['preview','merge'].includes(entry.mode))throw fail('ClinicCode sudah ada di daftar One PP.',409);
    return mergeOnePPClinic({tab,columns,target:matches[0],clinic,entry,proposed:{
      ae,nohp:phone,giveaway:entry.giveaway,catatan:note,joinoneprice:join,inject:injection,...(region?{wilayah:region}:{})
    }});
  }
  if(entry.mode==='merge')throw fail('Baris tujuan sudah berubah. Periksa kembali ClinicCode.',409);
  if(entry.mode==='preview')return {duplicate:false};
  const valuesToSave=Array(Math.max(...Object.values(columns))+1).fill('');
  const lastNo=targets.reduce((max,target)=>Math.max(max,Number(target[columns.no])||0),0);
  for(const [field,value] of Object.entries({
    no:lastNo+1,cliniccode:code,storename:name,giveaway:entry.giveaway,
    joinoneprice:join,inject:injection,ae,nohp:phone,catatan:note,...(region?{wilayah:region}:{})
  }))valuesToSave[columns[field]]=value;
  const result=await append(tab.id,tab.title,'A'+(header+1)+':'+col(valuesToSave.length-1),[valuesToSave]);
  return {ok:true,range:result.updates?.updatedRange};
}

async function mergeOnePPClinic({tab,columns,target,clinic,entry,proposed}){
  const {cells,index}=target;
  const [formulas=[]]=await values(tab.id,tab.title,'A'+(index+1)+':'+col(Math.max(...Object.values(columns)))+(index+1),'FORMULA');
  const codeCell=formulas[columns.cliniccode];
  if(norm(codeCell)!==norm(cells[columns.cliniccode])&&!String(codeCell??'').startsWith('=')){
    throw fail('ClinicCode pada baris tujuan berubah. Periksa kembali datanya.',409);
  }
  const labels={ae:'AE',nohp:'No HP',giveaway:'Giveaway',catatan:'Catatan',joinoneprice:'Join One Price',inject:'Sudah di-inject?',wilayah:'Wilayah'};
  const fields=Object.entries(proposed).map(([field,incoming])=>{
    const column=columns[field];
    const existing=String(cells[column]??'');
    return {field,label:labels[field],existing,incoming,
      fill:Boolean(incoming&&!existing.trim()&&(formulas[column]==null||formulas[column]===''))};
  });
  const join=fields.find(field=>field.field==='joinoneprice');
  const injection=fields.find(field=>field.field==='inject');
  if(injection.fill&&injection.incoming==='Sudah'&&norm(join.fill?join.incoming:join.existing)!=='yes'){
    injection.fill=false;
  }
  const snapshot=digest([index,cells,formulas,clinic.key,proposed]);
  if(entry.mode==='preview')return {duplicate:true,snapshot,fields,name:cells[columns.storename],code:cells[columns.cliniccode]};
  if(entry.snapshot!==snapshot)throw fail('Data berubah sejak ditinjau. Periksa kembali pasangan klinik.',409);
  const requests=fields.filter(field=>field.fill).map(({field,incoming})=>({updateCells:{
    start:{sheetId:tab.sheetId,rowIndex:index,columnIndex:columns[field]},
    fields:'userEnteredValue',rows:[{values:[{userEnteredValue:{stringValue:incoming}}]}]
  }}));
  const sourceHash=digest(clinic.key);
  const targetHash=digest(norm(cells[columns.cliniccode]));
  requests.push({createDeveloperMetadata:{developerMetadata:{
    metadataId:(parseInt(digest([sourceHash,targetHash]).slice(0,8),16)>>>1)||1,
    metadataKey:associationKey,metadataValue:sourceHash+':'+targetHash,visibility:'DOCUMENT',
    location:{dimensionRange:{sheetId:tab.sheetId,dimension:'ROWS',startIndex:index,endIndex:index+1}}
  }}});
  await google(sheetsUrl(tab.id)+':batchUpdate','POST',{requests});
  return {ok:true,merged:true};
}
