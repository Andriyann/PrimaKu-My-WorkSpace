import {dateRange,inDateRange} from './date-range.js';
import {parseFilters,matchesFilters,filterChoices,parseFilterColumn,sheetCellText,sheetPageSize} from './table-filters.js';
import {google,values} from './google.js';
import {col,norm} from './domain.js';
import {fail} from './security.js';
import {findSheetDuplicates} from './sheet-duplicates.js';

export function sourceId(url) {
  return /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(url)?.[1];
}
export async function linkedTab(url,selectedGid,preferredTab) {
  const id=sourceId(url);
  if(!id)throw fail('Tautan bukan Google Sheets');
  const address=new URL(url);
  const gid=selectedGid??(new URLSearchParams(address.hash.slice(1)).get('gid')||address.searchParams.get('gid'));
  const metadata=await google('https://sheets.googleapis.com/v4/spreadsheets/'+id+'?fields=sheets.properties(sheetId,title,hidden,gridProperties)');
  const props=metadata.sheets.map(s=>s.properties).filter(tab=>!tab.hidden&&tab.gridProperties);
  const normalizeTitle=title=>title.trim().replace(/\s+/g,' ').toLowerCase();
  const tab=gid!==null?props.find(s=>String(s.sheetId)===gid):
    preferredTab?props.find(s=>normalizeTitle(s.title)===normalizeTitle(preferredTab)):props[0];
  if(!tab?.gridProperties)throw fail('Tab sumber tidak ditemukan');
  return {id,...tab,tabs:props.map(({sheetId,title})=>({sheetId,title}))};
}
function onePPStatus(value){
  const status=norm(value);
  if(['yes','ya','ikut','true'].includes(status))return 'joined';
  if(['no','tidak','tidak ikut','false'].includes(status))return 'notJoined';
  return 'unspecified';
}
export async function linkedHeader(tab){
  const {rowCount,columnCount,frozenRowCount=0}=tab.gridProperties;
  const end=col(columnCount-1);
  const top=await values(tab.id,tab.title,'A1:'+end+Math.min(rowCount,Math.max(10,frozenRowCount)),'FORMATTED_VALUE');
  const filled=row=>row.filter(value=>sheetCellText(value)).length;
  const frozen=top.slice(0,frozenRowCount);
  const lastFrozen=frozen.findLastIndex(row=>filled(row)>0);
  const firstHeader=top.findIndex(row=>filled(row)>1);
  const headerIndex=lastFrozen>=0?lastFrozen:firstHeader>=0?firstHeader:top.findIndex(row=>filled(row)>0);
  return {header:top[headerIndex]||[],dataStart:Math.max(headerIndex+2,frozenRowCount+1),end,filled};
}
export async function previewLinked(url,page,gid,rawFilters,choiceColumn,query={},preferredTab) {
  const tab=await linkedTab(url,gid,preferredTab);
  const {rowCount,columnCount}=tab.gridProperties;
  const {header,dataStart,end,filled}=await linkedHeader(tab);
  const size=sheetPageSize;
  if(choiceColumn!==undefined){
    const column=col(parseFilterColumn(choiceColumn,columnCount));
    const cells=dataStart>rowCount?[]:await values(tab.id,tab.title,column+dataStart+':'+column+rowCount,'FORMATTED_VALUE');
    return filterChoices(cells,query);
  }
  const filters=parseFilters(rawFilters,columnCount);
  const range=dateRange(query);
  const dateColumn=range.from||range.to?parseFilterColumn(query.dateColumn,columnCount):0;
  const search=typeof query.q==='string'?norm(query.q.slice(0,150)):'';
  const participationColumn=preferredTab&&norm(tab.title)===norm(preferredTab)
    ?header.findIndex(value=>norm(value)==='join one price'):-1;
  const preferredChartColumn=header.findIndex(label=>/^(status|progress|ae|source|kategori|category|wilayah|join one price)\b/i.test(norm(label)));
  const chartColumn=query.chartColumn==='auto'?Math.max(0,preferredChartColumn):
    query.chartColumn===undefined?null:parseFilterColumn(query.chartColumn,columnCount);
  const pivotColumn=query.pivotColumn===undefined?null:parseFilterColumn(query.pivotColumn,columnCount);
  const operation=query.pivotOperation??'count';
  if(pivotColumn!==null&&!['count','sum','average'].includes(operation))throw fail('Perhitungan pivot tidak valid');
  const first=dataStart;
  const last=rowCount;
  const cells=first>last?[]:await values(tab.id,tab.title,'A'+first+':'+end+last,'FORMATTED_VALUE');
  const width=cells.reduce((max,row)=>Math.max(max,row.length),header.length);
  const columns=Array.from({length:width},(_,i)=>sheetCellText(header[i])||col(i));
  let matching=cells.map((row,i)=>({row:first+i,cells:row})).filter(({cells})=>filled(cells)>0&&(!search||cells.some(value=>norm(sheetCellText(value)).includes(search)))&&
    matchesFilters(cells,filters)&&inDateRange(cells[dateColumn],range));
  let participation;
  if(participationColumn>=0){
    const identityColumns=header.flatMap((label,index)=>
      ['cliniccode','storename'].includes(norm(label).replace(/\s+/g,''))?[index]:[]);
    const clinics=matching.filter(({cells})=>!identityColumns.length||identityColumns.some(index=>norm(cells[index])));
    participation={joined:0,notJoined:0,unspecified:0};
    for(const {cells} of clinics)participation[onePPStatus(cells[participationColumn])]++;
    if(['joined','notJoined'].includes(query.participation)){
      matching=clinics.filter(({cells})=>onePPStatus(cells[participationColumn])===query.participation);
    }
  }
  if(query.pivotSource==='1'){
    const raw=matching.length?await values(tab.id,tab.title,'A'+first+':'+end+last,'UNFORMATTED_VALUE'):[];
    return {columns,rows:matching.map(({row,cells})=>({cells,raw:raw[row-first]||[]}))};
  }
  if(pivotColumn!==null){
    const valueColumn=operation==='count'?null:col(parseFilterColumn(query.pivotValue,columnCount));
    const numericValues=valueColumn&&matching.length
      ?await values(tab.id,tab.title,valueColumn+first+':'+valueColumn+last,'UNFORMATTED_VALUE')
      :[];
    const groups=new Map();
    for(const {row,cells} of matching){
      const label=sheetCellText(cells[pivotColumn]);
      const key=norm(label);
      const group=groups.get(key)||{label:label||'(Kosong)',count:0,sum:0,numericCount:0};
      group.count++;
      const value=numericValues[row-first]?.[0];
      if(typeof value==='number'&&Number.isFinite(value)){
        group.sum+=value;
        group.numericCount++;
      }
      groups.set(key,group);
    }
    return {rows:matching.length,groups:[...groups.values()].map(group=>({
      label:group.label,value:operation==='count'?group.count:
        group.numericCount?(operation==='sum'?group.sum:group.sum/group.numericCount):null
    }))};
  }
  let chart;
  if(chartColumn!==null){
    const groups=new Map();
    for(const {cells} of matching){
      const label=sheetCellText(cells[chartColumn])||'Belum diisi';
      const key=norm(label);
      const group=groups.get(key);
      if(group)group.count++;
      else groups.set(key,{label,count:1});
    }
    const ranked=[...groups.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'id'));
    chart={column:chartColumn,rows:matching.length,groups:ranked.slice(0,12),other:ranked.slice(12).reduce((sum,item)=>sum+item.count,0)};
  }
  page=Math.min(page,Math.max(1,Math.ceil(matching.length/size)));
  const offset=(page-1)*size;
  return {
    title:tab.title,columns,duplicateCount:findSheetDuplicates(cells,first,columns).total,tabs:tab.tabs,gid:tab.sheetId,
    source:'https://docs.google.com/spreadsheets/d/'+tab.id+'/edit#gid='+tab.sheetId,
    rows:matching.slice(offset,offset+size),
    more:offset+size<matching.length,
    page,size,total:matching.length,participation,chart
  };
}
