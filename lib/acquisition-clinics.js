import {dateSerial,norm} from './domain.js';
import {inDateRange} from './date-range.js';

const datesByMetric=new Map([
  ['initial contact',[24]],['responded',[30]],['follow-up',[25,26,27]],
  ['follow-up 1',[25]],['follow-up 2',[26]],['follow-up 3',[27]],
  ['sent pks',[20]],['sign pks',[21]]
]);
const dateColumns=new Set([14,20,21,24,25,26,27,29,30]);
const columnIndex=label=>[...label].reduce((index,char)=>index*26+char.charCodeAt(0)-64,0)-1;

export function acquisitionClinicMatcher(label,range,formula=''){
  const key=norm(label);
  const statusDates=datesByMetric.get(key);
  const refs=[...String(formula).matchAll(/'Data Akuisisi Klinik'!\s*\$?([A-Z]+)\$?\d*\s*:\s*\$?\1(?:\$?\d+)?/gi)]
    .map(match=>columnIndex(match[1].toUpperCase()));
  const fromFormula=[...new Set(refs.filter(index=>dateColumns.has(index)))];
  const pksTotal=!range.from&&['sent pks','sign pks'].includes(key);
  const columns=fromFormula.length?fromFormula:pksTotal?[]:statusDates||(range.from?[29]:[]);
  const statusRequired=refs.includes(7)||!statusDates||pksTotal;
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
    if(statusRequired&&norm(row[7])!==key)return 0;
    if(!columns.length)return 1;
    const hits=columns.filter(column=>dateMatches(row[column])).length;
    return key==='follow-up'?hits:Number(hits>0);
  };
}
