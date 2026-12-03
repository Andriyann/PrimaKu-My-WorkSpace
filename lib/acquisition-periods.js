import {displayDate,norm} from './domain.js';
import {fail} from './security.js';

const labels=[
  'Initial Contact','Responded','Follow-up','Follow-up 1','Follow-up 2','Follow-up 3',
  'Rejected','Rejected after demo','Agree to Demo','Demo','Sent PKS','Sign PKS'
];
const labelKey=value=>norm(value).replace(/[^a-z0-9]/g,'');
const count=value=>Number.isFinite(value)?value:null;

export function readAcquisitionPeriods(rows){
  const matches=[];
  for(let i=0;i<rows.length-1;i++){
    const heading=rows[i],endDates=rows[i+1];
    const periods=heading.flatMap((value,column)=>{
      const start=displayDate(value),end=displayDate(endDates[column]);
      return start&&end&&start<=end?[{start,end,column}]:[];
    });
    if(!periods.length)continue;
    const firstPeriod=periods[0].column;
    const total=heading.findLastIndex((value,column)=>column<firstPeriod&&norm(value)==='total');
    const period=heading.findLastIndex((value,column)=>column<(total<0?firstPeriod:total)&&norm(value)==='periode');
    if(total<0||period<0)continue;
    const metricRows=new Map(rows.slice(i+2).map(row=>[labelKey(row[period]),row]));
    const metrics=labels.flatMap(label=>{
      const row=metricRows.get(labelKey(label));
      return row?[{label,total:count(row[total]),values:periods.map(({column})=>count(row[column]))}]:[];
    });
    if(metrics.length===labels.length)matches.push({periods,metrics});
  }
  const result=matches.sort((a,b)=>b.periods.length-a.periods.length)[0];
  if(!result)throw fail('Tabel periode di Dashboard Data Klinik tidak ditemukan atau kolomnya berubah.',502);
  return {periods:result.periods.map(({start,end})=>({start,end})),metrics:result.metrics};
}
