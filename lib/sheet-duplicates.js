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
  const original=JSON.stringify(parts);
  if(key.length===2){
    parts[0]=parts[0].replace(/^pmb (?=bidan )/,'');
    parts[1]=parts[1].replace(/^kota (?:adm\.?|administrasi) /,'');
    if(parts.some(part=>!part))return null;
  }
  while(parts.at(-1)==='')parts.pop();
  return parts.length?{id:JSON.stringify(parts),original,label:key.length?labels.join(' / '):labels.filter(Boolean).slice(0,3).join(' / ')}:null;
}

export function findSheetDuplicates(rows,start,columns,selection='auto',page=1,query=''){
  const key=duplicateKey(columns,selection);
  const byKey=new Map();
  const search=typeof query==='string'?norm(query.slice(0,150)):'';
  const rowQuery=/^(?:baris )?(\d+)$/.exec(search);
  rows.forEach((cells,i)=>{
    const signature=duplicateSignature(cells,key);
    if(!signature)return;
    let group=byKey.get(signature.id);
    if(!group)byKey.set(signature.id,group={
      label:signature.label.slice(0,160),rows:[],original:signature.original,possible:false,matched:!search
    });
    group.possible||=group.original!==signature.original&&key.length===2;
    group.rows.push(start+i);
    group.matched||=Number(rowQuery?.[1])===start+i||cells.some(cell=>norm(cell).includes(search));

  });
  const groups=[...byKey.values()].filter(group=>group.rows.length>1&&group.matched)
    .map(({label,rows,possible})=>({label,rows,...(possible?{possible}: {})}));
  const size=20;
  page=Math.min(Math.max(1,page),Math.max(1,Math.ceil(groups.length/size)));
  return {key,total:groups.length,page,size,groups:groups.slice((page-1)*size,page*size)};
}
