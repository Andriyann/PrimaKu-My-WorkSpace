import {norm} from './domain.js';
import {sheetCellText} from './table-filters.js';
import {fail} from './security.js';

export function duplicateKey(columns,selection='auto'){
  if(selection==='exact')return [];
  if(selection!=='auto'){
    const index=Number(selection);
    if(!/^\d+$/.test(String(selection))||!Number.isSafeInteger(index)||index>=columns.length){
      throw fail('Pilih kolom pembanding yang tersedia.');
    }
    return [index];
  }
  const single=pattern=>{
    const matches=columns.flatMap((name,i)=>pattern.test(norm(name))?[i]:[]);
    return matches.length===1?matches[0]:-1;
  };
  const id=single(/^(id|id klinik|kode klinik|clinic code|cliniccode|kode faskes|id faskes)$/);
  if(id>=0)return [id];
  const name=single(/^nama (klinik|faskes)$/);
  const city=single(/^(domisili|kota|kabupaten)$/);
  return name>=0&&city>=0?[name,city]:[];
}

export function duplicateSignature(cells,key){
  const labels=key.length?key.map(i=>sheetCellText(cells[i])):Array.from(cells,sheetCellText);
  if(key.length&&labels.some(label=>!label))return null;
  const parts=labels.map(norm);
  while(parts.at(-1)==='')parts.pop();
  return parts.length?{id:JSON.stringify(parts),label:key.length?labels.join(' / '):labels.filter(Boolean).slice(0,3).join(' / ')}:null;
}

export function findSheetDuplicates(rows,start,columns,selection='auto',page=1){
  const key=duplicateKey(columns,selection);
  const byKey=new Map();
  rows.forEach((cells,i)=>{
    const signature=duplicateSignature(cells,key);
    if(!signature)return;
    let group=byKey.get(signature.id);
    if(!group)byKey.set(signature.id,group={label:signature.label.slice(0,160),rows:[]});
    group.rows.push(start+i);
  });
  const groups=[...byKey.values()].filter(group=>group.rows.length>1);
  const size=20;
  page=Math.min(Math.max(1,page),Math.max(1,Math.ceil(groups.length/size)));
  return {key,total:groups.length,page,size,groups:groups.slice((page-1)*size,page*size)};
}
