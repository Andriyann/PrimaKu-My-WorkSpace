import {google} from './google.js';
import {dateSerial} from './domain.js';
import {fail} from './security.js';

const base='https://tasks.googleapis.com/tasks/v1/';

async function pages(path,params={}) {
  const items=[];
  const query=new URLSearchParams({...params,maxResults:'100'});
  let response;
  do {
    response=await google(base+path+'?'+query);
    items.push(...(response.items||[]));
    if(response.nextPageToken)query.set('pageToken',response.nextPageToken);
  }while(response.nextPageToken);
  return items;
}

export async function tasksForDay(day,end=day) {
  const lists=await pages('users/@me/lists');
  const rows=await Promise.all(lists.map(async list=>{
    const items=await pages('lists/'+encodeURIComponent(list.id)+'/tasks',{
      showCompleted:'false',showHidden:'true',showAssigned:'true'
    });
    return items.filter(task=>task.due&&task.due.slice(0,10)>=day&&task.due.slice(0,10)<=end&&task.status==='needsAction'&&!task.deleted)
      .map(task=>({title:task.title,list:list.title,notes:task.notes||'',due:task.due.slice(0,10)}));
  }));
  return {rows:rows.flat(),lists:lists.map(({id,title})=>({id,title}))};
}

export async function createGoogleTask(entry){
  const {list,due}=entry;
  const title=typeof entry.title==='string'?entry.title.trim():'';
  const notes=typeof entry.notes==='string'?entry.notes.trim():'';
  if(!title||title.length>1024||notes.length>8192)throw fail('Judul atau deskripsi task tidak valid');
  if(typeof list!=='string'||!list||list.length>256)throw fail('Pilih daftar Google Tasks');
  if(typeof due!=='string')throw fail('Tanggal task wajib diisi');
  dateSerial(due);
  const task=await google(base+'lists/'+encodeURIComponent(list)+'/tasks','POST',{
    title,due:due+'T00:00:00.000Z',...(notes?{notes}:{})
  });
  return {id:task.id,due:task.due?.slice(0,10)||due};
}
