import {previewLinked} from '../lib/linked-sheet.js';
import {tasksForDay} from '../lib/calendar-tasks.js';
import {workspaceFolders} from '../lib/folders.js';
import {cfg,isAdminEmail,tabs,today,TZ} from '../lib/config.js';
import {sign,verify,random,challenge,cookies,cookie,session,requireOrigin,requireAdmin,body,clean,fail} from '../lib/security.js';
import {exchange,identity,values,batchValues,write,writeCells,append,cellInfo,calendarUrl,google} from '../lib/google.js';
import {keyOf,col,fields,normalizeField,allowedValidation,equal,uniqueRow,aggregate,guestAggregate,dateSerial,displayDate} from '../lib/domain.js';
const respond=(res,status,data)=>{res.status(status).json(data);};
const redirect=(res,url)=>{res.statusCode=302;res.setHeader('Location',url);res.end();};
const cleanError=e=>e.status&&e.status<500?e.message:(e.message||'Terjadi kendala').slice(0,220);
const textLink=(v)=>typeof v==='string'&&/^https:\/\/(drive\.google\.com|docs\.google\.com|mail\.google\.com|calendar\.google\.com)\//.test(v)?v:'';
async function summary(){const c=cfg();const [clinics,pks]=await batchValues(c.personal,[[tabs.clinic,'A1:AH'],[tabs.pks,'A1:K']]);return aggregate(clinics,pks);}
async function tabRows(tab,range){return values(cfg().personal,tab,range);}
const taskStatuses=['Todo','In Progress','Done','Blocked'];
export default async function handler(req,res){res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');const action=String(req.query?.action||'session');try{
 const method=req.method;
 if(action==='session'&&method==='GET')return respond(res,200,session(req));
 if(action==='login'&&method==='GET'){
  const c=cfg();
  if(!c.client||!c.secret||c.session.length<32)throw fail('Konfigurasi OAuth belum lengkap',503);
  const state=random(),verifier=random();
  res.setHeader('Set-Cookie',cookie('mw_oauth',sign({kind:'oauth',state,verifier},600),600));
  const q=new URLSearchParams({client_id:c.client,redirect_uri:c.url+'/api/auth/callback',response_type:'code',scope:'openid email profile',state,code_challenge:challenge(verifier),code_challenge_method:'S256',prompt:'select_account'});
  return redirect(res,'https://accounts.google.com/o/oauth2/v2/auth?'+q);
 }
 if(action==='callback'&&method==='GET'){
  const c=cfg();
  const ctx=verify(cookies(req).mw_oauth,'oauth');
  if(!ctx||ctx.state!==req.query.state||typeof req.query.code!=='string')return redirect(res,'/?auth=denied');
  const t=await exchange({grant_type:'authorization_code',code:req.query.code,redirect_uri:c.url+'/api/auth/callback',code_verifier:ctx.verifier});
  const u=await identity(t.access_token);
  if(u.email_verified!==true||!isAdminEmail(u.email)){
   res.setHeader('Set-Cookie',cookie('mw_oauth','',0));
   return redirect(res,'/?auth=denied');
  }
  const email=u.email.toLowerCase();
  res.setHeader('Set-Cookie',[cookie('mw_admin',sign({kind:'admin',email},28800),28800),cookie('mw_oauth','',0),cookie('mw_guest','',0)]);
  return redirect(res,'/');
 }
 if(action==='guest-redeem'&&method==='POST'){requireOrigin(req);const t=verify(body(req).token,'guest-link');if(!t)throw fail('Link guest sudah tidak berlaku',403);const ttl=Math.max(1,Math.min(7200,t.exp-Math.floor(Date.now()/1000)));res.setHeader('Set-Cookie',cookie('mw_guest',sign({kind:'guest-session'},ttl),ttl));return respond(res,200,{ok:true});}
 if(action==='logout'&&method==='POST'){requireOrigin(req);res.setHeader('Set-Cookie',[cookie('mw_admin','',0),cookie('mw_guest','',0)]);return respond(res,200,{ok:true});}
 if(action==='presentation'&&method==='GET'){if(!['admin','guest'].includes(session(req).role))throw fail('Akses guest/admin diperlukan',403);return respond(res,200,guestAggregate(await summary()));}
 requireAdmin(req);if(method==='POST')requireOrigin(req);
 if(action==='calendar-tasks'&&method==='GET')return respond(res,200,await tasksForDay(today()));
 if(action==='linked-sheet'&&method==='GET'){
  const {items}=await workspaceFolders();
  const item=items.find(i=>i.id===req.query.id&&i.kind==='link');
  if(!item)throw fail('Sumber tidak ditemukan',404);
  const page=Number(req.query.page||1);
  if(!Number.isSafeInteger(page)||page<1)throw fail('Halaman tidak valid');
  return respond(res,200,await previewLinked(item.url,page));
 }
 if(action==='folders'&&method==='GET')return respond(res,200,await workspaceFolders());
 if(action==='folder-add'&&method==='POST')return respond(res,200,await workspaceFolders(body(req)));
 if(action==='guest-link'&&method==='POST'){return respond(res,200,{url:cfg().url+'/#guest='+sign({kind:'guest-link',nonce:random()},7200),expiresIn:7200});}
 if(action==='overview'&&method==='GET'){const c=cfg();const [cl,pks,tasks,logs]=await batchValues(c.personal,[[tabs.clinic,'A1:AH'],[tabs.pks,'A1:K'],[tabs.task,'A1:G'],[tabs.log,'A1:D']]);const day=today();const monday=new Date(day+'T00:00:00Z');monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);const start=monday.toISOString().slice(0,10);const sentThisWeek=cl.slice(1).filter(r=>r[0]&&displayDate(r[20])>=start&&displayDate(r[20])<=day).length;return respond(res,200,{sentThisWeek,summary:aggregate(cl,pks),tasks:tasks.slice(1).map((r,i)=>({row:i+2,date:displayDate(r[0])||String(r[0]||''),task:r[1]||'',clinic:r[2]||'',priority:r[3]||'',status:r[4]||'',deadline:displayDate(r[5])||String(r[5]||''),note:r[6]||''})).filter(r=>r.task),logs:logs.slice(1).filter(r=>r[0]).slice(-8).reverse(),links:{personal:`https://docs.google.com/spreadsheets/d/${c.personal}/edit`,team:`https://docs.google.com/spreadsheets/d/${c.team}/edit`,folder:`https://drive.google.com/drive/folders/${c.folder}`}});}
 if(action==='clinics'&&method==='GET'){const rows=await tabRows(tabs.clinic,'A1:AH');const q=clean(req.query.q,150).toLowerCase(),status=clean(req.query.status,100);const page=Math.max(1,Math.min(500,Number.parseInt(req.query.page)||1)),counts={};for(const r of rows.slice(1)){if(r[0]){const k=keyOf(r);counts[k]=(counts[k]||0)+1;}}const found=rows.slice(1).filter(r=>r[0]&&(!q||[r[0],r[2],r[3],r[6]].join(' ').toLowerCase().includes(q))&&(!status||r[7]===status));return respond(res,200,{total:found.length,page,size:40,fields,rows:found.slice((page-1)*40,page*40).map(r=>({key:keyOf(r),ambiguous:counts[keyOf(r)]!==1,name:r[0],address:r[1]||'',city:r[2]||'',area:r[3]||'',ae:r[6]||'',status:r[7]||'',values:Object.fromEntries(Object.keys(fields).map(i=>[i,r[i]??'']))}))});}
 if(action==='clinic-update'&&method==='POST'){const b=body(req),key=clean(b.key,1500),i=Number(b.field);if(!Number.isInteger(i)||!fields[i])throw fail('Kolom tidak valid');const c=cfg(),rows=await values(c.personal,tabs.clinic,'A1:AH'),idx=uniqueRow(rows,key),old=rows[idx][i]??'';if(!equal(old,b.expected))throw fail('Data telah berubah. Muat ulang sebelum menyimpan.',409);const range=`${col(i)}${idx+1}`;const info=await cellInfo(c.personal,tabs.clinic,range);if(info.userEnteredValue?.formulaValue)throw fail('Formula tidak boleh ditimpa',409);const next=normalizeField(i,b.value);if(!allowedValidation(info.dataValidation,next))throw fail('Nilai tidak memenuhi validasi spreadsheet',409);const check=await values(c.personal,tabs.clinic,`A${idx+1}:AH${idx+1}`);if(keyOf(check[0])!==key||!equal(check[0]?.[i],old))throw fail('Baris berubah sebelum penyimpanan',409);await write(c.personal,tabs.clinic,range,[[next]]);return respond(res,200,{ok:true,message:'Disimpan di workspace. Sinkronisasi tim mengikuti jadwal Apps Script.'});}
 if(action==='pks'&&method==='GET'){const rows=await tabRows(tabs.pks,'A1:K');return respond(res,200,{rows:rows.slice(1).map((r,i)=>({row:i+2,name:r[0]||'',submitted:displayDate(r[1])||r[1]||'',returned:displayDate(r[2])||r[2]||'',status:r[3]||'',age:r[4]??'',pdf:textLink(r[5]),submission:textLink(r[6]),reply:textLink(r[7]),verification:r[8]||'',note:r[9]||'',filename:r[10]||''})).filter(r=>r.name)});}
 if(action==='pks-update'&&method==='POST'){const b=body(req),n=Number(b.row);if(!Number.isInteger(n)||n<2||n>50000)throw fail('Baris tidak valid');const r=(await tabRows(tabs.pks,`A${n}:K${n}`))[0]||[];if(r[0]!==b.name||!equal(r[8],b.expectedVerification)||!equal(r[9],b.expectedNote))throw fail('Data berubah. Muat ulang.',409);const status=clean(b.verification,100);if(!['Belum diverifikasi','Terverifikasi','Perlu review'].includes(status))throw fail('Status verifikasi tidak valid');if(status==='Terverifikasi'&&!r[5])throw fail('Dokumen belum tersedia');const updates=[[`I${n}`,status],[`J${n}`,clean(b.note,2000)]];if(status==='Terverifikasi'&&['RETURNED','SIGNED VERIFIED'].includes(r[3]))updates.push([`D${n}`,'SIGNED VERIFIED']);else if(r[3]==='SIGNED VERIFIED'&&status!=='Terverifikasi')updates.push([`D${n}`,'RETURNED']);await writeCells(cfg().personal,tabs.pks,updates);return respond(res,200,{ok:true});}
 if(action==='task-create'&&method==='POST'){const b=body(req),name=clean(b.task,200);if(!name)throw fail('Task wajib diisi');const date=b.date?dateSerial(b.date):dateSerial(today()),due=b.deadline?dateSerial(b.deadline):'';if(!['Low','Normal','High','Urgent'].includes(b.priority))throw fail('Prioritas tidak valid');await append(cfg().personal,tabs.task,'A:G',[[date,name,clean(b.clinic,200),b.priority,'Todo',due,clean(b.note,2000)]]);return respond(res,200,{ok:true});}
 if(action==='task-status'&&method==='POST'){const b=body(req),n=Number(b.row);if(!Number.isInteger(n)||n<2||n>50000||!taskStatuses.includes(b.status))throw fail('Task tidak valid');const r=(await tabRows(tabs.task,`A${n}:G${n}`))[0]||[];if(r[1]!==b.task||!equal(r[4],b.expected))throw fail('Task berubah. Muat ulang.',409);await write(cfg().personal,tabs.task,`E${n}`,[[b.status]]);return respond(res,200,{ok:true});}
 if(action==='notes'&&method==='GET'){const r=await tabRows(tabs.note,'A1:C');return respond(res,200,{rows:r.slice(1).filter(x=>x[1]||x[2]).map(x=>[displayDate(x[0])||x[0],x[1]||'',x[2]||'']).reverse()});}
 if(action==='note-create'&&method==='POST'){const b=body(req);if(!clean(b.topic,200)||!clean(b.note,4000))throw fail('Topik dan catatan wajib');await append(cfg().personal,tabs.note,'A:C',[[dateSerial(today()),clean(b.topic,200),clean(b.note,4000)]]);return respond(res,200,{ok:true});}
 if(action==='calendar'&&method==='GET'){const day=clean(req.query.day,10)||today();dateSerial(day);const begin=new Date(day+'T00:00:00+07:00'),end=new Date(+begin+7*86400000);const q=new URLSearchParams({timeMin:begin.toISOString(),timeMax:end.toISOString(),singleEvents:'true',orderBy:'startTime',timeZone:TZ,maxResults:'250'});let all=[],page;do{if(page)q.set('pageToken',page);const r=await google(calendarUrl('?'+q));all.push(...(r.items||[]));page=r.nextPageToken;}while(page&&all.length<1000);return respond(res,200,{rows:all.map(e=>({id:e.id,title:e.summary||'(Tanpa judul)',start:e.start?.dateTime||e.start?.date,end:e.end?.dateTime||e.end?.date,location:e.location||'',url:textLink(e.htmlLink)}))});}
 if(action==='calendar-create'&&method==='POST'){const b=body(req),title=clean(b.title,250);if(!title||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.start)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.end)||!(new Date(b.end+'+07:00')>new Date(b.start+'+07:00')))throw fail('Judul atau jadwal tidak valid');const r=await google(calendarUrl(),'POST',{summary:title,start:{dateTime:b.start+':00+07:00',timeZone:TZ},end:{dateTime:b.end+':00+07:00',timeZone:TZ},location:clean(b.location,250),description:clean(b.note,2000)});return respond(res,200,{ok:true,id:r.id});}
 if(action==='rekap'&&method==='GET'){const r=await tabRows(tabs.rekap,'A1:E');return respond(res,200,{rows:r.slice(1).filter(x=>x[0]).map(x=>({name:x[0],date:x[2],size:x[3],url:textLink(x[4])}))});}
 if(action==='logs'&&method==='GET'){const [logs,conflicts]=await batchValues(cfg().personal,[[tabs.log,'A1:D'],[tabs.conflict,'A1:G']]);return respond(res,200,{logs:logs.slice(1).filter(r=>r[0]).slice(-100).reverse(),conflicts:conflicts.slice(1).filter(r=>r[0]).slice(-200).reverse()});}
 return respond(res,404,{error:'Endpoint tidak ditemukan'});
 }catch(e){console.error('Workspace:',action,e.status||500,e.message?.slice(0,160));return respond(res,e.status||500,{error:cleanError(e)});}}
