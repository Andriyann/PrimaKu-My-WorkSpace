import {google,values} from './google.js';
import {col} from './domain.js';
import {fail} from './security.js';

export function sourceId(url) {
  return /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(url)?.[1];
}
export async function linkedTab(url) {
  const id=sourceId(url);
  if(!id)throw fail('Tautan bukan Google Sheets');
  const address=new URL(url);
  const gid=new URLSearchParams(address.hash.slice(1)).get('gid')||address.searchParams.get('gid');
  const metadata=await google('https://sheets.googleapis.com/v4/spreadsheets/'+id+'?fields=sheets.properties(sheetId,title,gridProperties)');
  const props=metadata.sheets.map(s=>s.properties);
  const tab=gid===null?props[0]:props.find(s=>String(s.sheetId)===gid);
  if(!tab?.gridProperties)throw fail('Tab sumber tidak ditemukan');
  return {id,...tab};
}
export async function previewLinked(url,page) {
  const tab=await linkedTab(url);
  const first=1+50*(page-1);
  const last=Math.min(first+49,tab.gridProperties.rowCount);
  const rows=first>last?[]:await values(tab.id,tab.title,'A'+first+':'+col(tab.gridProperties.columnCount-1)+last,'FORMATTED_VALUE');
  return {title:tab.title,rows,more:last<tab.gridProperties.rowCount};
}
