import {norm} from './domain.js';
import {fail} from './security.js';

const operators=new Set(['contains','equals','not-equals','blank','not-blank']);

export function parseFilters(raw,width){
  if(raw===undefined)return [];
  let filters;
  try{filters=JSON.parse(raw);}catch{throw fail('Filter kolom tidak valid');}
  if(!Array.isArray(filters)||filters.length>32)throw fail('Filter kolom tidak valid');
  return filters.map(filter=>{
    const {column,operator,value=''}=filter||{};
    if(!Number.isInteger(column)||column<0||column>=width||!operators.has(operator)||
       typeof value!=='string'||value.length>250)throw fail('Filter kolom tidak valid');
    return {column,operator,value:norm(value)};
  });
}

export function matchesFilters(cells,filters){
  return filters.every(({column,operator,value})=>{
    const cell=norm(cells[column]);
    switch(operator){
      case 'contains':return cell.includes(value);
      case 'equals':return cell===value;
      case 'not-equals':return cell!==value;
      case 'blank':return cell==='';
      case 'not-blank':return cell!=='';
    }
  });
}

export function filterChoices(rows){
  const unique=new Map();
  for(const [cell] of rows){
    const value=String(cell??'').trim();
    if(value&&value.length<=250&&!unique.has(norm(value)))unique.set(norm(value),value);
  }
  const options=[...unique.values()].sort((a,b)=>a.localeCompare(b,'id',{numeric:true,sensitivity:'base'}));
  return {options:options.slice(0,250),more:options.length>250};
}

export function parseFilterColumn(raw,width){
  const column=Number(raw);
  if(typeof raw!=='string'||!/^\d+$/.test(raw)||!Number.isSafeInteger(column)||column>=width){
    throw fail('Kolom filter tidak valid');
  }
  return column;
}
