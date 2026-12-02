import {sourceId,linkedTab} from './linked-sheet.js';
import {col} from './domain.js';
import {randomInt,randomUUID} from 'node:crypto';
import {cfg} from './config.js';
import {append,google,values} from './google.js';
import {fail} from './security.js';

const tab='Workspace Folders';
async function customItems(id) {
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
  const metadata=()=>google(base+'?fields=sheets.properties.title');
  const exists=data=>data.sheets.some(sheet=>sheet.properties.title===tab);
  if(!exists(await metadata())){
    try {
      await google(base+':batchUpdate','POST',{requests:[{addSheet:{properties:{title:tab}}}]});
    } catch(error) {
      if(!exists(await metadata()))throw error;
    }
  }
  return (await values(id,tab,'A:E')).map(([id,parent,kind,name,url])=>({id,parent,kind,name,url}));
}

export async function workspaceFolders(entry) {
  const c=cfg();
  const items=[
    {id:'acquisition',parent:'root',kind:'folder',name:'AKUISISI'},
    {id:'support',parent:'root',kind:'folder',name:'Customer Support'},
    {id:'cases',parent:'support',kind:'folder',name:'Tiket pelanggan'},
    {id:'guides',parent:'support',kind:'folder',name:'Panduan CS'},
    {id:'personal',parent:'acquisition',kind:'link',name:'Spreadsheet personal',url:'https://docs.google.com/spreadsheets/d/'+c.personal+'/edit'},
    {id:'team',parent:'acquisition',kind:'link',name:'Spreadsheet tim',url:'https://docs.google.com/spreadsheets/d/'+c.team+'/edit'},
    {id:'archive',parent:'acquisition',kind:'link',name:'Arsip PDF PKS',url:'https://drive.google.com/drive/folders/'+c.folder},
    ...await customItems(c.personal)
  ];
  if(!entry)return {items};
  const {parent,kind}=entry;
  const name=String(entry.name??'').trim();
  if(!name||name.length>160||!['folder','link'].includes(kind))throw fail('Nama atau jenis item tidak valid');
  if(parent!=='root'&&!items.some(i=>i.id===parent&&i.kind==='folder'))throw fail('Folder tujuan tidak ditemukan');
  let url='';
  if(kind==='link'){
    let parsed;
    try {parsed=new URL(entry.url);}catch{throw fail('Masukkan URL HTTPS lengkap');}
    if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw fail('Gunakan URL HTTPS tanpa kredensial');
    url=parsed.href;
  }
  const id=randomUUID();
  const row=[id,parent,kind,name,url];
  if(sourceId(url)&&sourceId(url)!==c.personal){
    const source=await linkedTab(url);
    const sheetId=randomInt(1,2147483647);
    const title='Sumber '+id.slice(0,8);
    const range="'"+source.title.replaceAll("'","''")+"'!A:"+col(source.gridProperties.columnCount-1);
    const formula='=IMPORTRANGE("'+source.id+'";"'+range.replaceAll('"','""')+'")';
    const base='https://sheets.googleapis.com/v4/spreadsheets/'+c.personal;
    const metadata=await google(base+'?fields=sheets.properties(sheetId,title)');
    const folders=metadata.sheets.find(s=>s.properties.title===tab).properties.sheetId;
    await google(base+':batchUpdate','POST',{requests:[
      {addSheet:{properties:{sheetId,title,gridProperties:source.gridProperties&&{rowCount:source.gridProperties.rowCount,columnCount:source.gridProperties.columnCount}}}},
      {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:[{userEnteredValue:{formulaValue:formula}}]}],fields:'userEnteredValue'}},
      {appendCells:{sheetId:folders,rows:[{values:row.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}
    ]});
  }else await append(c.personal,tab,'A:E',[row]);
  return {ok:true,id};
}
