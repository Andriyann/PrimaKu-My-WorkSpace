import {cfg} from './config.js';
import {append,google,values,write} from './google.js';
import {fail} from './security.js';

const tab='Workspace Profiles';
const segments=new Intl.Segmenter(undefined,{granularity:'grapheme'});

export async function workspaceProfile(email,entry){
  const {personal}=cfg();
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(personal);
  const exists=async()=>(await google(base+'?fields=sheets.properties.title')).sheets.some(s=>s.properties.title===tab);
  if(!await exists()){
    if(!entry)return {name:'',photo:'',icons:{}};
    try{
      await google(base+':batchUpdate','POST',{requests:[{addSheet:{properties:{title:tab,hidden:true}}}]});
    }catch(error){
      if(!await exists())throw error;
    }
  }
  const rows=await values(personal,tab,'A:D');
  const index=rows.findLastIndex(row=>row[0]===email);
  if(!entry){
    const [,name='',photo='',icons='{}']=rows[index]||[];
    return {name,photo,icons:JSON.parse(icons)};
  }
  const name=String(entry.name??'').trim();
  const photo=entry.photo??'';
  if(name.length>80||typeof photo!=='string'||photo.length>45000||
     (photo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))throw fail('Nama atau foto profil tidak valid');
  if(!entry.icons||typeof entry.icons!=='object'||Array.isArray(entry.icons))throw fail('Emoji menu tidak valid');
  const entries=Object.entries(entry.icons);
  if(entries.length>250||entries.some(([id,emoji])=>!/^[-\w]{1,80}$/.test(id)||typeof emoji!=='string'||
     emoji.length>32||(!/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(emoji))||
     [...segments.segment(emoji)].length!==1))throw fail('Gunakan satu emoji untuk setiap ikon menu');
  const icons=Object.fromEntries(entries);
  const row=[email,name,photo,JSON.stringify(icons)];
  if(index<0)await append(personal,tab,'A:D',[row]);
  else await write(personal,tab,`A${index+1}:D${index+1}`,[row]);
  return {name,photo,icons};
}
