import {norm} from './domain.js';
import {fail} from './security.js';

export const sheetPageSize=100;

export function sheetCellText(value){
  const text=String(value??'').trim();
  return /^(?:(?:null\s*)+|undefined)$/i.test(text)?'':text;
}
const operators=new Set(['contains','equals','not-equals','blank','not-blank']);

export function parseFilters(raw,width){
  if(raw===undefined)return [];
  let filters;
  try{filters=typeof raw==='string'?JSON.parse(raw):raw;}catch{throw fail('Filter kolom tidak valid');}
  if(!Array.isArray(filters)||filters.length>width)throw fail('Filter kolom tidak valid');
  return filters.map(filter=>{
    const {column,operator,value='',values=[value]}=filter||{};
    const takesValue=!['blank','not-blank'].includes(operator);
    if(!Number.isInteger(column)||column<0||column>=width||!operators.has(operator)||
       !Array.isArray(values)||(takesValue&&!values.length)||
       values.some(value=>typeof value!=='string'||value.length>250)){
      throw fail('Filter kolom tidak valid');
    }
    return {column,operator,values:takesValue?new Set(values.map(norm)):new Set()};
  });
}

export function matchesFilters(cells,filters){
  return filters.every(({column,operator,values})=>{
    const cell=norm(sheetCellText(cells[column]));
    switch(operator){
      case 'contains':return [...values].some(value=>cell.includes(value));
      case 'equals':return values.has(cell);
      case 'not-equals':return !values.has(cell);
      case 'blank':return cell==='';
      case 'not-blank':return cell!=='';
    }
  });
}

export function filterChoices(rows,{choiceQ='',choiceOffset='0'}={}){
  const query=typeof choiceQ==='string'?norm(choiceQ.slice(0,250)):'';
  const offset=Math.max(0,Number.parseInt(choiceOffset,10)||0);
  const unique=new Map();
  for(const [cell] of rows){
    const value=sheetCellText(cell);
    if(value&&value.length<=250&&norm(value).includes(query)&&!unique.has(norm(value)))unique.set(norm(value),value);
  }
  const options=[...unique.values()].sort((a,b)=>a.localeCompare(b,'id',{numeric:true,sensitivity:'base'}));
  return {options:options.slice(offset,offset+250),more:options.length>offset+250};
}

export function parseFilterColumn(raw,width){
  const column=Number(raw);
  if(typeof raw!=='string'||!/^\d+$/.test(raw)||!Number.isSafeInteger(column)||column>=width){
    throw fail('Kolom filter tidak valid');
  }
  return column;
}
