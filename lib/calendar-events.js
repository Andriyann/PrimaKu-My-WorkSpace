import {createHash} from 'node:crypto';
import {TZ} from './config.js';
import {calendarUrl,google} from './google.js';
import {dateSerial} from './domain.js';
import {clean,fail} from './security.js';

const emailPattern=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const meetLink=url=>typeof url==='string'&&/^https:\/\/meet\.google\.com\/[a-z0-9-]+(?:[/?#]|$)/i.test(url)?url:'';
const googleFile=url=>typeof url==='string'&&/^https:\/\/(drive|docs)\.google\.com\//.test(url)?url:'';

export function eventDetails(event){
  return {
    id:event.id,title:event.summary||'(Tanpa judul)',
    start:event.start?.dateTime||event.start?.date,end:event.end?.dateTime||event.end?.date,
    location:event.location||'',description:event.description||'',
    url:typeof event.htmlLink==='string'&&/^https:\/\/calendar\.google\.com\//.test(event.htmlLink)?event.htmlLink:'',
    meet:meetLink(event.hangoutLink)||meetLink(event.conferenceData?.entryPoints?.find(e=>e.entryPointType==='video')?.uri),
    meetStatus:event.conferenceData?.createRequest?.status?.statusCode||'',
    attendees:(event.attendees||[]).map(({email,displayName,responseStatus})=>({email,name:displayName||email,responseStatus})),
    attachments:(event.attachments||[]).map(({fileUrl,title})=>({url:googleFile(fileUrl),title})).filter(file=>file.url)
  };
}

export async function directoryGuests(raw){
  const query=clean(raw,100);
  if(!query)return {rows:[]};
  const params=new URLSearchParams({query,readMask:'names,emailAddresses',pageSize:'12'});
  params.append('sources','DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE');
  params.append('sources','DIRECTORY_SOURCE_TYPE_DOMAIN_CONTACT');
  const result=await google('https://people.googleapis.com/v1/people:searchDirectoryPeople?'+params);
  const rows=new Map();
  for(const person of result.people||[]){
    for(const address of person.emailAddresses||[]){
      const email=address.value?.toLowerCase();
      if(emailPattern.test(email||''))rows.set(email,{email,name:person.names?.[0]?.displayName||email});
    }
  }
  return {rows:[...rows.values()].slice(0,12)};
}

export async function createCalendarEvent(entry,email){
  const title=clean(entry.title,250);
  for(const value of [entry.start,entry.end]){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))throw fail('Tanggal atau jam tidak valid');
    dateSerial(value.slice(0,10));
  }
  if(!title||entry.start>=entry.end)throw fail('Isi judul dan pilih waktu selesai setelah waktu mulai');
  const guests=entry.guests??[];
  if(!Array.isArray(guests)||guests.length>50||guests.some(e=>typeof e!=='string'||e.length>254||!emailPattern.test(e))){
    throw fail('Alamat email tamu tidak valid');
  }
  // Guests are added only when the user explicitly chooses to send invitations.
  if(guests.length&&entry.invite!==true)throw fail('Centang Kirim undangan untuk menambahkan tamu.');
  const links=entry.attachments??[];
  if(!Array.isArray(links)||links.length>10||links.some(url=>!googleFile(url)))throw fail('Gunakan tautan lampiran Docs atau Drive yang valid');
  const query=new URLSearchParams({conferenceDataVersion:'1',supportsAttachments:'true',sendUpdates:guests.length?'all':'none'});
  const requestId=entry.requestId;
  if(typeof requestId!=='string'||!/^[-\w]{8,80}$/.test(requestId))throw fail('ID jadwal tidak valid');
  // A stable event ID makes retries safe even if the original response is lost.
  const id=createHash('sha256').update(email+'\n'+requestId).digest('hex');
  const event={
    id,summary:title,start:{dateTime:entry.start+':00+07:00',timeZone:TZ},
    end:{dateTime:entry.end+':00+07:00',timeZone:TZ},location:clean(entry.location,250),
    description:clean(entry.note,4000),transparency:entry.availability==='free'?'transparent':'opaque',
    visibility:entry.visibility==='private'?'private':'default',
    ...(guests.length?{attendees:[...new Set(guests.map(e=>e.toLowerCase()))].map(email=>({email}))}:{}),
    ...(links.length?{attachments:links.map(fileUrl=>({fileUrl}))}:{}),
    ...(entry.meet===false?{}:{conferenceData:{createRequest:{requestId:id,conferenceSolutionKey:{type:'hangoutsMeet'}}}})
  };
  try{return eventDetails(await google(calendarUrl('?'+query),'POST',event));}
  catch(error){
    if(error.upstreamStatus!==409)throw error;
    return eventDetails(await google(calendarUrl('/'+id)));
  }
}
