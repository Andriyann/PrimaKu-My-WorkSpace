import {TZ} from './config.js';
import {google} from './google.js';
import {fail} from './security.js';

const name='Personal Notes PrimaKu';
const docs='https://docs.googleapis.com/v1/documents/';
const drive='https://www.googleapis.com/drive/v3/files';
const fileType='application/vnd.google-apps.document';
const appProperty='primakuPersonalNotes';
const dayFormat=new Intl.DateTimeFormat('id-ID',{timeZone:TZ,day:'numeric',month:'long',year:'numeric'});
const monthFormat=new Intl.DateTimeFormat('id-ID',{timeZone:TZ,month:'long',year:'numeric'});
const headings=['HEADING_1','HEADING_2','HEADING_3'];
const sanitized=value=>value.replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0B-\x1F\uE000-\uF8FF]/g,'').trim();
const timeFormat=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
const months=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('id-ID',{timeZone:TZ,month:'long'})
  .format(new Date(Date.UTC(2026,i,15))).toLowerCase());
let creating;

async function findDocument(){
  const query=new URLSearchParams({
    q:`trashed=false and mimeType='${fileType}' and 'me' in owners and appProperties has { key='${appProperty}' and value='v1' }`,
    fields:'files(id,name)',orderBy:'createdTime',pageSize:'1'
  });
  return (await google(drive+'?'+query)).files?.[0];
}

async function getOrCreateDocument(){
  if(!creating){
    creating=(async()=>await findDocument()||await google(drive+'?fields=id,name','POST',{
      name,mimeType:fileType,appProperties:{[appProperty]:'v1'}
    }))().finally(()=>{creating=null;});
  }
  return creating;
}

function paragraphs(document){
  return (document.body?.content||[]).flatMap(item=>item.paragraph?[{
    start:item.startIndex??1,end:item.endIndex,
    style:item.paragraph.paragraphStyle?.namedStyleType,
    plain:(item.paragraph.elements||[]).every(element=>element.textRun),
    text:(item.paragraph.elements||[]).map(element=>element.textRun?.content||'').join('').replace(/\n$/,'')
  }]:[]);
}

function dateForHeading(text){
  const [,day,month,year]=/^(\d{1,2})\s+([^\d]+)\s+(\d{4})$/.exec(text.trim())||[];
  const number=month?months.indexOf(month.trim().toLowerCase())+1:0;
  return number?`${year}-${String(number).padStart(2,'0')}-${day.padStart(2,'0')}`:'';
}

export function readDocNotes(document,includeIndex=false){
  const rows=[];
  let day='',note=null;
  for(const {style,text,start} of paragraphs(document)){
    if(headings.includes(style))note=null;
    if(style==='HEADING_1')day='';
    if(style==='HEADING_2')day=dateForHeading(text);
    if(style==='HEADING_3'&&day){
      const [,time,title]=/^(\d{2}:\d{2}) WIB · (.+)$/.exec(text)||[];
      if(title){note=[day+'T'+time+':00+07:00',title,[],start];rows.push(note);}
    }else if(style!=='HEADING_1'&&style!=='HEADING_2'&&note)note[2].push(text);
  }
  return rows.reverse().sort((a,b)=>Date.parse(b[0])-Date.parse(a[0]))
    .map(([date,title,lines,start])=>[date,title,lines.join('\n').trimEnd(),...(includeIndex?[start]:[])]);
}

export function noteRequests(document,title,body,now=new Date()){
  const rows=paragraphs(document);
  const month=monthFormat.format(now),day=dayFormat.format(now);
  const monthAt=rows.findLastIndex(row=>row.style==='HEADING_1'&&row.text.trim()===month);
  const nextMonth=monthAt<0?-1:rows.findIndex((row,i)=>i>monthAt&&row.style==='HEADING_1');
  const dayAt=monthAt<0?-1:rows.findIndex((row,i)=>i>monthAt&&(nextMonth<0||i<nextMonth)&&
    row.style==='HEADING_2'&&row.text.trim()===day);
  const nextDay=dayAt<0?-1:rows.findIndex((row,i)=>i>dayAt&&['HEADING_1','HEADING_2'].includes(row.style));
  const next=rows[dayAt>=0?nextDay:nextMonth];
  const last=document.body?.content?.at(-1);
  const index=next?.start??Math.max(1,(last?.endIndex??2)-1);
  let text=!next&&rows.at(-1)?.text?'\n':'';
  const styles=[];
  function paragraph(content,namedStyleType){
    const startIndex=index+text.length;
    text+=content+'\n';
    styles.push({updateParagraphStyle:{
      range:{startIndex,endIndex:index+text.length-1},
      paragraphStyle:{namedStyleType},fields:'namedStyleType'
    }});
  }

  // End the existing paragraph without inheriting a heading for note text.
  if(monthAt<0)paragraph(month,'HEADING_1');
  if(dayAt<0)paragraph(day,'HEADING_2');
  paragraph(timeFormat.format(now)+' WIB · '+title,'HEADING_3');
  paragraph(body,'NORMAL_TEXT');
  return [{insertText:{location:{index},text}},...styles];
}

const docUrl=id=>docs+encodeURIComponent(id);
const readDocument=id=>google(docUrl(id)+'?fields=revisionId,body(content(startIndex,endIndex,paragraph(paragraphStyle(namedStyleType),elements(textRun(content)))))');
const openUrl=id=>'https://docs.google.com/document/d/'+encodeURIComponent(id)+'/edit';

export async function listNotes(){
  const file=await findDocument();
  if(!file)return {rows:[],url:''};
  const document=await readDocument(file.id);
  return {rows:readDocNotes(document,true),revision:document.revisionId,url:openUrl(file.id)};
}

export async function createNote(title,text){
  title=sanitized(title).replace(/\s+/g,' ');
  text=sanitized(text);
  if(!title||!text)throw fail('Topik dan catatan wajib');
  const file=await getOrCreateDocument();
  const now=new Date();
  for(let attempt=0;attempt<3;attempt++){
    const document=await readDocument(file.id);
    if(!document.revisionId)throw fail('Revisi dokumen tidak tersedia. Periksa izin edit Google Docs.',502);
    try{
      await google(docUrl(file.id)+':batchUpdate','POST',{
        writeControl:{requiredRevisionId:document.revisionId},requests:noteRequests(document,title,text,now)
      });
      return {url:openUrl(file.id)};
    }catch(error){
      if(error.upstreamStatus!==400||attempt===2)throw error;
    }
  }
}

export function editNoteRequests(document,start,title,body){
  const rows=paragraphs(document);
  const index=rows.findIndex(row=>row.start===start);
  const note=readDocNotes(document,true).find(row=>row[3]===start);
  if(!note)throw fail('Catatan sudah berubah. Muat ulang Personal Notes.',409);
  const heading=rows[index];
  const end=rows.findIndex((row,i)=>i>index&&headings.includes(row.style));
  const bodyRows=rows.slice(index+1,end<0?rows.length:end);
  const last=bodyRows.findLastIndex(row=>row.text.trim());
  const requests=[];
  if(body!==note[2]){
    const changed=bodyRows.slice(0,last+1);
    const plain=changed.every((row,i)=>row.plain&&(!row.style||row.style==='NORMAL_TEXT')&&
      row.start===(i?changed[i-1].end:heading.end)&&row.end-row.start===row.text.length+1);
    if(!plain)throw fail('Catatan ini memiliki format khusus. Edit isinya di Google Docs.',409);
    const position=changed.length?heading.end:heading.end-1;
    if(changed.length)requests.push({deleteContentRange:{range:{startIndex:position,endIndex:changed.at(-1).end-1}}});
    const text=changed.length?body:'\n'+body;
    requests.push({insertText:{location:{index:position},text}});
    if(!changed.length)requests.push({updateParagraphStyle:{
      range:{startIndex:position+1,endIndex:position+text.length},
      paragraphStyle:{namedStyleType:'NORMAL_TEXT'},fields:'namedStyleType'
    }});
  }
  if(title!==note[1]){
    if(!heading.plain||heading.end-heading.start!==heading.text.length+1)throw fail('Edit judul catatan ini di Google Docs.',409);
    const position=heading.start+heading.text.length-note[1].length;
    requests.push({insertText:{location:{index:position},text:title}},
      {deleteContentRange:{range:{startIndex:position+title.length,endIndex:heading.end-1+title.length}}});
  }
  return requests;
}

export async function updateNote({start,revision,topic,note}){
  const title=sanitized(topic).replace(/\s+/g,' '),text=sanitized(note);
  if(!title||!text||!Number.isSafeInteger(start)||!revision)throw fail('Topik dan catatan wajib.');
  const file=await findDocument();
  if(!file)throw fail('Dokumen Personal Notes tidak ditemukan.',404);
  const document=await readDocument(file.id);
  if(document.revisionId!==revision)throw fail('Google Docs sudah berubah. Muat ulang Personal Notes sebelum menyimpan.',409);
  const requests=editNoteRequests(document,start,title,text);
  if(requests.length){
    try{
      await google(docUrl(file.id)+':batchUpdate','POST',{writeControl:{requiredRevisionId:revision},requests});
    }catch(error){
      if(error.upstreamStatus===400)throw fail('Catatan gagal disimpan. Muat ulang Personal Notes untuk mengambil versi terbaru.',409);
      throw error;
    }
  }
  return {url:openUrl(file.id)};
}
