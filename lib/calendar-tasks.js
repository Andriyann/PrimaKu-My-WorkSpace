import {google} from './google.js';

async function pages(path,params={}) {
  const items=[];
  const query=new URLSearchParams({...params,maxResults:'100'});
  let response;
  do {
    response=await google('https://tasks.googleapis.com/tasks/v1/'+path+'?'+query);
    items.push(...(response.items||[]));
    if(response.nextPageToken)query.set('pageToken',response.nextPageToken);
  }while(response.nextPageToken);
  return items;
}

export async function tasksForDay(day,end=day) {
  const lists=await pages('users/@me/lists');
  const rows=await Promise.all(lists.map(async list=>{
    const items=await pages('lists/'+encodeURIComponent(list.id)+'/tasks',{
      dueMin:day+'T00:00:00Z',dueMax:end+'T23:59:59Z',showCompleted:'false',showHidden:'false',showAssigned:'true'
    });
    return items.filter(task=>task.due&&task.due.slice(0,10)>=day&&task.due.slice(0,10)<=end&&task.status!=='completed')
      .map(task=>({title:task.title,list:list.title,due:task.due.slice(0,10)}));
  }));
  return {rows:rows.flat()};
}
