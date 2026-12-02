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
