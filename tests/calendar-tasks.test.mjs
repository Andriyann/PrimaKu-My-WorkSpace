import test from 'node:test';
import assert from 'node:assert/strict';
import {tasksForDay} from '../lib/calendar-tasks.js';
import {ADMIN_EMAIL} from '../lib/config.js';

test('active dated tasks from a workspace list are shown on their calendar date',async t=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh'});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    const address=new URL(url);
    if(address.pathname.endsWith('/users/@me/lists'))return Response.json({items:[{id:'list',title:'Tugas Saya'}]});
    assert.equal(address.searchParams.get('showHidden'),'true');
    assert.equal(address.searchParams.has('dueMin'),false);
    return Response.json({items:[
      {title:'Ngopi',due:'2026-12-03T00:00:00.000Z',status:'needsAction'},
      {title:'Update Sheet DataWorking',due:'2026-12-03T00:00:00.000Z',status:'needsAction'},
      {title:'Terlambat',due:'2026-12-02T00:00:00.000Z',status:'needsAction'},
      {title:'Tanpa tanggal',status:'needsAction'},
      {title:'Besok',due:'2026-12-04T00:00:00.000Z',status:'needsAction'},
      {title:'Selesai',due:'2026-12-03T00:00:00.000Z',status:'completed'}
    ]});
  });
  const {rows}=await tasksForDay('2026-12-03');
  assert.deepEqual(rows.map(row=>row.title),['Ngopi','Update Sheet DataWorking']);
  const pending=await tasksForDay('2026-12-03','2026-12-03',false,true);
  assert.deepEqual(pending.rows.map(row=>row.title),['Ngopi','Update Sheet DataWorking','Terlambat','Tanpa tanggal']);

});

test('creating a task writes the selected list, date, and notes to Google Tasks',async t=>{
  const {createGoogleTask}=await import('../lib/calendar-tasks.js');
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    assert.equal(url,'https://tasks.googleapis.com/tasks/v1/lists/team%2Flist/tasks');
    assert.equal(init.method,'POST');
    assert.deepEqual(JSON.parse(init.body),{title:'Follow-up',due:'2026-12-03T00:00:00.000Z',notes:'Catatan task'});
    return Response.json({id:'created',due:'2026-12-03T00:00:00.000Z'});
  });
  await assert.rejects(createGoogleTask({list:'list',title:'Test',due:'2026-02-30'}),/Tanggal tidak valid/);
  assert.deepEqual(await createGoogleTask({list:'team/list',title:'Follow-up',due:'2026-12-03',notes:'Catatan task'}),
    {id:'created',due:'2026-12-03'});
});

test('marking a task done patches the exact Google task and list',async t=>{
  const {completeGoogleTask}=await import('../lib/calendar-tasks.js');
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    assert.equal(url,'https://tasks.googleapis.com/tasks/v1/lists/team%2Flist/tasks/test%2Ftask');
    assert.equal(init.method,'PATCH');
    assert.deepEqual(JSON.parse(init.body),{status:'completed'});
    return Response.json({id:'test/task',status:'completed'});
  });
  await assert.rejects(completeGoogleTask({list:'list'}),/tidak valid/);
  assert.deepEqual(await completeGoogleTask({list:'team/list',id:'test/task'}),{ok:true});
});
