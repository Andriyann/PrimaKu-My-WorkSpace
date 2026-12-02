import {randomUUID} from 'node:crypto';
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
  await append(c.personal,tab,'A:E',[[id,parent,kind,name,url]]);
  return {ok:true,id};
}
