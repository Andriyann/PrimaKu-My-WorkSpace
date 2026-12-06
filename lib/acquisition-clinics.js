import {cfg,tabs} from './config.js';
import {google} from './google.js';
import {fail} from './security.js';
import {col,dateSerial,norm} from './domain.js';
import {inDateRange} from './date-range.js';

const datesByMetric=new Map([
  ['initial contact',[24]],['responded',[30]],['follow-up',[25,26,27]],
  ['follow-up 1',[25]],['follow-up 2',[26]],['follow-up 3',[27]],
  ['sent pks',[20]],['sign pks',[21]]
]);
const dateHeaders=['Tanggal Training','Tgl Sent PKS','Tanggal TTD PKS','Initial Contact','FU 1','FU 2','FU 3','FU Terakhir','Tgl Respond'];
const metricHeaders=new Map([
  ['initial contact',['Initial Contact']],['responded',['Tgl Respond']],['follow-up',['FU 1','FU 2','FU 3']],
  ['follow-up 1',['FU 1']],['follow-up 2',['FU 2']],['follow-up 3',['FU 3']],
  ['sent pks',['Tgl Sent PKS']],['sign pks',['Tanggal TTD PKS']]
]);

export async function teamClinicTab(){
  const id=cfg().team;
  const metadata=await google('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'?fields=sheets.properties(sheetId,title,gridProperties)');
  const sheets=metadata.sheets.map(({properties})=>properties);
  const configured=process.env.TEAM_CLINIC_GID;
  const sheet=configured?sheets.find(s=>String(s.sheetId)===configured):
    sheets.find(s=>norm(s.title)===norm(tabs.clinic))||sheets.find(s=>s.sheetId===885807298);
  if(!sheet?.gridProperties)throw fail('Tab Data Akuisisi Klinik tidak ditemukan.',404);
  const width=sheet.gridProperties.columnCount;
  return {...sheet,id,width,end:col(width-1)};
}

export function clinicSchema(header=[]){
  const required=['Nama Faskes','PROGRESS AKUISISI BV'];
  const indexes=required.map(label=>{
    const matches=header.flatMap((value,index)=>norm(value)===norm(label)?[index]:[]);
    if(matches.length!==1)throw fail('Header Data Akuisisi Klinik: '+label+
      (matches.length?' muncul lebih dari sekali.':' tidak ditemukan.'),502);
    return matches[0];
  });
  return {name:indexes[0],progress:indexes[1]};
}
export const clinicColumn=(header,label)=>header.findIndex(value=>norm(value)===norm(label));
export const clinicCheckboxColumns=header=>['BV/BL','SV','RME','1PP','Group WA','Akun registered','Training','Live BV/BL','Live RME']
  .map(label=>clinicColumn(header,label)).filter(index=>index>=0);
export const clinicDateColumns=header=>dateHeaders.map(label=>clinicColumn(header,label)).filter(index=>index>=0);
export const pksDateHeading=status=>new Map([['sent pks','Tgl Sent PKS'],['sign pks','Tanggal TTD PKS']]).get(norm(status));
const columnIndex=label=>[...label].reduce((index,char)=>index*26+char.charCodeAt(0)-64,0)-1;

export function acquisitionClinicMatcher(label,range,formula='',header,tabTitle=tabs.clinic){
  const key=norm(label);
  const progress=header?clinicColumn(header,'PROGRESS AKUISISI BV'):7;
  const statusDates=header?metricHeaders.get(key)?.map(label=>clinicColumn(header,label)).filter(i=>i>=0):datesByMetric.get(key);
  const dateColumns=new Set(header?clinicDateColumns(header):[14,20,21,24,25,26,27,29,30,31]);
  const refs=[...String(formula).matchAll(/(?:'((?:[^']|'')+)'|([\w]+))!\s*\$?([A-Z]+)\$?\d*\s*:\s*\$?\3(?:\$?\d+)?/gi)]
    .filter(match=>norm((match[1]||match[2]).replaceAll("''","'"))===norm(tabTitle))
    .map(match=>columnIndex(match[3].toUpperCase()));
  const fromFormula=[...new Set(refs.filter(index=>dateColumns.has(index)))];
  const pksTotal=!range.from&&['sent pks','sign pks'].includes(key);
  const columns=fromFormula.length?fromFormula:pksTotal||(!range.from&&!range.to&&refs.includes(progress))?[]:statusDates||(range.from?[header?clinicColumn(header,'FU Terakhir'):29]:[]);
  const statusRequired=refs.includes(progress)||!statusDates||pksTotal;
  const needsDate=!pksTotal&&Boolean((range.from||range.to)||statusDates)&&!refs.includes(progress);
  const strictStart=String(formula).includes('">"')||(!fromFormula.length&&['sent pks','sign pks'].includes(key));
  const strictEnd=String(formula).includes('"<"')&&!/\+\s*1\b/.test(formula);
  const lower=range.from?dateSerial(range.from):null;
  const upper=range.to?dateSerial(range.to):null;
  const dateMatches=value=>{
    if(!range.from&&!range.to)return typeof value==='number'||inDateRange(value,{from:'1900-01-01',to:''});
    if(typeof value!=='number')return inDateRange(value,range);
    return (lower===null||(strictStart?value>lower:value>=lower))&&
      (upper===null||(strictEnd?value<upper:value<upper+1));
  };
  return row=>{
    if(statusRequired&&norm(row[progress])!==key)return 0;
    if(!columns.length)return needsDate?0:1;
    const hits=columns.filter(column=>dateMatches(row[column])).length;
    return key==='follow-up'?hits:Number(hits>0);
  };
}
