import {google} from './google.js';

const endpoint='https://keep.googleapis.com/v1/notes';
export async function listNotes(){
  const notes=[];
  const query=new URLSearchParams({filter:'trashed = false',pageSize:'100'});
  let page;
  do{
    page=await google(endpoint+'?'+query);
    for(const note of page.notes||[]){
      const items=note.body?.list?.listItems||[];
      const content=note.body?.text?.text??items.map(i=>(i.checked?'☑ ':'☐ ')+(i.text?.text||'')).join('\n');
      notes.push([note.createTime,note.title||'Tanpa judul',content]);
    }
    if(page.nextPageToken)query.set('pageToken',page.nextPageToken);
  }while(page.nextPageToken);
  return {rows:notes.sort((a,b)=>Date.parse(b[0])-Date.parse(a[0]))};
}
export const createNote=(title,text)=>google(endpoint,'POST',{title,body:{text:{text}}});
