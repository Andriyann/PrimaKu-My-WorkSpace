import test from 'node:test';
import assert from 'node:assert/strict';
import {createCalendarEvent,eventDetails} from '../lib/calendar-events.js';
import {ADMIN_EMAIL} from '../lib/config.js';

test('calendar insert requests a new Meet and only sends invitations when selected',async t=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',GOOGLE_REFRESH_TOKEN:'refresh'});
  const fixture={requestId:'meeting-fixture',title:'Rapat test',start:'2026-12-03T14:00',end:'2026-12-03T15:00',
    guests:['guest@example.com','GUEST@example.com'],location:'Klinik',note:'Agenda',attachments:['https://drive.google.com/open?id=abc']};
  await assert.rejects(createCalendarEvent(fixture,ADMIN_EMAIL),/Centang Kirim undangan/);
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'token',expires_in:3600});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:ADMIN_EMAIL,email_verified:true});
    const address=new URL(url),body=JSON.parse(init.body);
    assert.equal(init.method,'POST');
    assert.equal(address.searchParams.get('conferenceDataVersion'),'1');
    assert.equal(address.searchParams.get('sendUpdates'),'all');
    assert.deepEqual(body.attendees,[{email:'guest@example.com'}]);
    assert.equal(body.conferenceData.createRequest.conferenceSolutionKey.type,'hangoutsMeet');
    assert.equal(body.start.dateTime,'2026-12-03T14:00:00+07:00');
    assert.equal(body.attachments[0].fileUrl,fixture.attachments[0]);
    return Response.json({...body,hangoutLink:'https://meet.google.com/abc-defg-hij'});
  });
  const event=await createCalendarEvent({...fixture,invite:true},ADMIN_EMAIL);
  assert.equal(event.meet,'https://meet.google.com/abc-defg-hij');
  assert.equal(event.description,'Agenda');
  assert.equal(eventDetails({hangoutLink:'https://meet.google.com.evil.example/abc'}).meet,'');
});
