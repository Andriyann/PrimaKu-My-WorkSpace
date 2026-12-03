import {displayDate,norm} from './domain.js';
import {fail} from './security.js';

const labelKey=value=>norm(value).replace(/[^a-z0-9]/g,'');
const aliases=new Map(Object.entries({
  initialcontact:'Initial Contact',responded:'Responded',respond:'Responded',followup:'Follow-up',
  followup1:'Follow-up 1',fu1:'Follow-up 1',followup2:'Follow-up 2',fu2:'Follow-up 2',
  followup3:'Follow-up 3',fu3:'Follow-up 3',rejected:'Rejected',rejectedafterdemo:'Rejected after demo',
  agreetodemo:'Agree to Demo',demo:'Demo',sentpks:'Sent PKS',pksent:'Sent PKS',
  signpks:'Sign PKS',signedpks:'Sign PKS',pksigned:'Sign PKS'
}));
function count(value){
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  const text=typeof value==='string'?value.trim():'';
  if(/^\d+$/.test(text))return Number(text);
  if(/^\d{1,3}(?:[., ]\d{3})+$/.test(text))return Number(text.replace(/[., ]/g,''));
  return null;
}
const totalHeader=value=>/^(total|jumlah)( keseluruhan| akuisisi| all)?$/.test(norm(value));
function periodDate(value){
  const day=displayDate(typeof value==='string'?value.trim():value);
  const time=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===day?day:'';
}

export function readAcquisitionPeriods(rows,includeCoordinates=false){
  let best;
  for(let first=0;first<rows.length-1;first++){
    const starts=rows[first].map(periodDate);
    if(!starts.some(Boolean))continue;
    for(let last=first+1;last<=Math.min(first+4,rows.length-1);last++){
      const seen=new Set();
      const periods=starts.flatMap((start,column)=>{
        const end=periodDate(rows[last][column]);
        const key=start+'|'+end;
        if(!start||!end||start>end||seen.has(key))return [];
        seen.add(key);
        return [{start,end,column}];
      });
      if(!periods.length)continue;
      const periodColumns=new Set(periods.map(period=>period.column));
      const metricColumns=new Map();
      for(const [index,row] of rows.slice(last+1).entries()){
        if(!periods.some(({column})=>count(row[column])!==null))continue;
        row.forEach((value,column)=>{
          const label=aliases.get(labelKey(value));
          if(!label||periodColumns.has(column))return;
          if(!metricColumns.has(column))metricColumns.set(column,new Map());
          const metrics=metricColumns.get(column);
          if(!metrics.has(label))metrics.set(label,{index:index+last+1,row});
        });
      }
      for(const [column,known] of metricColumns){
        if(known.size<2)continue;
        const score=known.size*10000+periods.length;
        if(best&&best.score>=score)continue;
        best={score,first,last,column,known,periods,periodColumns};
      }
    }
  }
  if(!best)throw fail('Belum menemukan pasangan tanggal dan baris metrik di Dashboard Data Klinik.',502);
  const {first,last,column,known,periods,periodColumns}=best;
  const width=Math.max(...rows.map(row=>row.length));
  const otherColumns=Array.from({length:width},(_,i)=>i)
    .filter(i=>i!==column&&!periodColumns.has(i));
  const headerRows=rows.slice(Math.max(0,first-3),last+1);
  const explicit=otherColumns.filter(i=>headerRows.some(row=>totalHeader(row[i])))
    .sort((a,b)=>Math.abs(a-column)-Math.abs(b-column));
  const nearby=otherColumns.filter(i=>i>column&&i<periods[0].column&&
    [...known.values()].filter(({row})=>count(row[i])!==null).length>=2);
  const total=explicit[0]??(nearby.length===1?nearby[0]:undefined);
  const locations=[...known.values()].map(({index})=>index);
  const startRow=Math.min(...locations);
  const metrics=rows.slice(startRow,Math.max(...locations)+1).flatMap((row,index)=>{
    const value=typeof row[column]==='string'?row[column].trim():'';
    if(!value||(!periods.some(({column:i})=>count(row[i])!==null)&&count(row[total])===null))return [];
    return [{label:aliases.get(labelKey(value))||value,total:count(row[total]),
      ...(includeCoordinates?{row:startRow+index+1}:{}),
      values:periods.map(({column:i})=>count(row[i]))}];
  });
  return {periods:periods.map(({start,end,column})=>({start,end,...(includeCoordinates?{column}:{})})),metrics,...(includeCoordinates?{totalColumn:total}:{})};
}
