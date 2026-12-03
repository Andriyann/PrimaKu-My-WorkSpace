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
      {title:'Besok',due:'2026-12-04T00:00:00.000Z',status:'needsAction'},
      {title:'Selesai',due:'2026-12-03T00:00:00.000Z',status:'completed'}
    ]});
  });
  const {rows}=await tasksForDay('2026-12-03');
  assert.deepEqual(rows.map(row=>row.title),['Ngopi','Update Sheet DataWorking']);
});
