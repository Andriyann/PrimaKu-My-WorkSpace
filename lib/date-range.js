import {dateSerial,displayDate} from './domain.js';
import {fail} from './security.js';

export function dateRange(query){
  const from=query.from||'',to=query.to||'';
  if(from)dateSerial(from);
  if(to)dateSerial(to);
  if(from&&to&&from>to)throw fail('Tanggal awal harus sebelum tanggal akhir');
  return {from,to};
}

export function inDateRange(value,{from,to}){
  if(!from&&!to)return true;
  const date=displayDate(value);
  return Boolean(date&&(!from||date>=from)&&(!to||date<=to));
}

// The team's weekly dashboard formulas use > start and < end + 1.
export function matchesTeamWeek(value,{from,to}){
  return typeof value==='number'&&value>dateSerial(from)&&value<dateSerial(to)+1;
}
