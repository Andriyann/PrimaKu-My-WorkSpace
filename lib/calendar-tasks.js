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

export async function tasksForDay(day,end=day,includeCompleted=false,includePending=false) {
  const lists=await pages('users/@me/lists');
  const rows=await Promise.all(lists.map(async list=>{
    const items=await pages('lists/'+encodeURIComponent(list.id)+'/tasks',{
      showCompleted:'false',showHidden:'true',showAssigned:'true'
    });
    return items.filter(task=>{
      if(task.status!=='needsAction'||task.deleted)return false;
      const due=task.due?.slice(0,10);
      return includePending?!due||due<=day:Boolean(due&&due>=day&&due<=end);
    }).map(task=>({id:task.id,listId:list.id,title:task.title,list:list.title,notes:task.notes||'',due:task.due?.slice(0,10)||''}));

  }));
  const result={rows:rows.flat(),lists:lists.map(({id,title})=>({id,title}))};
  if(includeCompleted){
    const completedMin=new Date(day+'T00:00:00+07:00').toISOString();
    const completedMax=new Date(Date.parse(end+'T00:00:00+07:00')+86400000).toISOString();
    const completed=await Promise.all(lists.map(list=>pages('lists/'+encodeURIComponent(list.id)+'/tasks',{
      showCompleted:'true',showHidden:'true',showAssigned:'true',completedMin,completedMax
    })));
    result.completed=completed.flat().filter(task=>task.status==='completed'&&task.completed&&
      Date.parse(task.completed)>=Date.parse(completedMin)&&Date.parse(task.completed)<Date.parse(completedMax)).length;
  }
  return result;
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

export async function completeGoogleTask({list,id}){
  if([list,id].some(value=>typeof value!=='string'||!value||value.length>256))throw fail('Task atau daftar tidak valid');
  const path='lists/'+encodeURIComponent(list)+'/tasks/'+encodeURIComponent(id);
  await google(base+path,'PATCH',{status:'completed'});
  return {ok:true};
}
