import {runTaskPush,saveTaskPush,taskPushPublicKey} from '../lib/task-push.js';
import {createSpkOnePP} from '../lib/spk-one-pp.js';
import {createPks} from '../lib/pks-document.js';
import {guestRefundHistory,refundHistory} from '../lib/refund-history.js';
import {deliverRefund,refundDownload,refundMessage,finishRefundGmail,refundGmailConnected,refundGmailLogout,startRefundGmail} from '../lib/refund.js';
import {acquisitionClinicMatcher,clinicCheckboxColumns,clinicColumn,clinicDateColumns,clinicSchema,pksDateHeading,teamClinicTab} from '../lib/acquisition-clinics.js';
import {readAcquisitionPeriods} from '../lib/acquisition-periods.js';
import {onePPReview,saveOnePPClinic} from '../lib/one-pp.js';
import {qontakAuthorize,qontakConfigured,qontakExchange,qontakRead,qontakSession} from '../lib/qontak.js';
import {spotifyStatus,startSpotify,finishSpotify,disconnectSpotify,searchSpotify} from '../lib/spotify.js';
import {findSheetDuplicates} from '../lib/sheet-duplicates.js';
import {appendSheetRow,sheetCellAction,sheetDuplicates} from '../lib/sheet-actions.js';
import {eventDetails,directoryGuests,createCalendarEvent} from '../lib/calendar-events.js';
import {dateRange,inDateRange,matchesTeamWeek} from '../lib/date-range.js';
import {workspaceProfile} from '../lib/profile.js';
import {parseFilters,matchesFilters,filterChoices,parseFilterColumn,sheetCellText,sheetPageSize} from '../lib/table-filters.js';
import {uploadDocument} from '../lib/upload.js';
import {listNotes,createNote,updateNote} from '../lib/notes-doc.js';
import {previewLinked} from '../lib/linked-sheet.js';
import {createGoogleTask,completeGoogleTask,tasksForDay} from '../lib/calendar-tasks.js';
import {workspaceFolders,removeWorkspaceItem,moveWorkspaceItem} from '../lib/folders.js';
import {cfg,ADMIN_EMAIL,isAdminEmail,tabs,today,TZ} from '../lib/config.js';
import {sign,verify,random,challenge,cookies,cookie,session,requireOrigin,requireAdmin,body,clean,fail} from '../lib/security.js';
import {exchange,identity,values,batchValues,write,writeCells,append,cellInfo,calendarUrl,google} from '../lib/google.js';
import {norm,teamOverview,keyOf,col,fields,normalizeField,allowedValidation,equal,uniqueRow,guestAggregate,dateSerial,displayDate} from '../lib/domain.js';
const guestReads=new Set([
 'overview','calendar','calendar-tasks','acquisition-periods','one-pp-review','linked-sheet',
 'folders','clinics','pks','notes','rekap','logs','guest-refund-history'
]);
const guestQueryPosts=new Set(['linked-sheet','clinics']);
const respond=(res,status,data)=>{res.status(status).json(data);};
const redirect=(res,url)=>{res.statusCode=302;res.setHeader('Location',url);res.end();};
const cleanError=e=>e.status&&e.status<500?e.message:(e.message||'Terjadi kendala').slice(0,220);
const textLink=(v)=>typeof v==='string'&&/^https:\/\/(drive\.google\.com|docs\.google\.com|mail\.google\.com|calendar\.google\.com)\//.test(v)?v:'';
async function readTeamOverview(day=today()){
 const sheet=await teamClinicTab();
 const [clinics,dashboard]=await batchValues(sheet.id,[[sheet.title,'A1:'+sheet.end],[tabs.dashboard,'A7:20']]);
 const {name,progress}=clinicSchema(clinics[0]);
 const header=clinics[0];
 const indexes={0:name,3:clinicColumn(header,'Area'),7:progress,16:clinicColumn(header,'Live BV/BL'),
   17:clinicColumn(header,'Live RME'),24:clinicColumn(header,'Initial Contact')};
 const rows=clinics.slice(1).map(cells=>{
   const row=[];
   for(const [target,source] of Object.entries(indexes))row[target]=cells[source];
   return row;
 });
 return teamOverview([header,...rows],day,dashboard);
}
async function tabRows(tab,range){return values(cfg().personal,tab,range);}
const sheetUrl=(id,gid)=>'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(id)+'/edit#gid='+gid;


export default async function handler(req,res){res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');const action=String(req.query?.action||'session');try{
 const method=req.method;
 if(action==='task-push-cron'&&method==='GET')return respond(res,200,await runTaskPush(req.headers.authorization));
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
  if(typeof req.query.state==='string'&&req.query.state.startsWith('refund_'))return redirect(res,await finishRefundGmail(req,res));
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
 if(action==='guest-redeem'&&method==='POST'){requireOrigin(req);const t=verify(body(req).token,'guest-link');if(!t)throw fail('Link guest sudah tidak berlaku',403);const ttl=Math.max(1,Math.min(7200,t.exp-Math.floor(Date.now()/1000)));res.setHeader('Set-Cookie',cookie('mw_guest',sign({kind:'guest-session',scope:t.scope==='workspace'?'workspace':'presentation'},ttl),ttl));return respond(res,200,{ok:true});}
 if(action==='logout'&&method==='POST'){requireOrigin(req);res.setHeader('Set-Cookie',[cookie('mw_admin','',0),cookie('mw_guest','',0),cookie('mw_qontak','',0),cookie('mw_qontak_state','',0),...refundGmailLogout()]);return respond(res,200,{ok:true});}
 if(action==='presentation'&&method==='GET'){
  if(!['admin','guest'].includes(session(req).role))throw fail('Akses guest/admin diperlukan',403);
  const {summary,weekly,sentTotal,signedTotal}=await readTeamOverview();
  return respond(res,200,{...guestAggregate(summary),weekly,sentTotal,signedTotal});
 }
 const access=session(req);
 const guest=access.role==='guest'&&access.scope==='workspace';
 if(guest){
  if(!(method==='GET'&&guestReads.has(action))&&!(method==='POST'&&guestQueryPosts.has(action))){
   throw fail('Akses tamu hanya untuk melihat data.',403);
  }
 }else requireAdmin(req);
 if(method==='POST')requireOrigin(req);
 const {email}=access;
 if(action==='task-push'&&email===ADMIN_EMAIL){
  if(method==='GET')return respond(res,200,{publicKey:taskPushPublicKey()});
  if(method==='POST'){
   const {endpoint,enabled}=body(req);
   if(typeof enabled!=='boolean')throw fail('Status pengingat tidak valid.');
   await saveTaskPush(endpoint,enabled);
   return respond(res,200,{ok:true});
  }
 }
 if(action==='qontak-connect'&&method==='POST'){
  if(!qontakConfigured())throw fail('Konfigurasi OAuth Qontak belum tersedia.',503);
  const state=random();
  res.setHeader('Set-Cookie',cookie('mw_qontak_state',sign({kind:'qontak-state',state,email},600),600));
  return respond(res,200,{url:qontakAuthorize(state)});
 }
 if(action==='qontak-callback'&&method==='GET'){
  const state=verify(cookies(req).mw_qontak_state,'qontak-state');
  const clear=cookie('mw_qontak_state','',0);
  res.setHeader('Set-Cookie',clear);
  const {code}=req.query;
  if(qontakConfigured()&&state?.email===email&&state.state===req.query.state&&typeof code==='string'&&code.length>0&&code.length<=2048){
   try{
    const grant=await qontakExchange(code,email);
    res.setHeader('Set-Cookie',[clear,cookie('mw_qontak',grant.value,grant.seconds)]);
    return redirect(res,cfg().url+'/?qontak=connected');
   }catch{}
  }
  return redirect(res,cfg().url+'/?qontak=failed');
 }
 if(action==='qontak-disconnect'&&method==='POST'){
  res.setHeader('Set-Cookie',cookie('mw_qontak','',0));
  return respond(res,200,{ok:true});
 }
 if(action==='qontak-inbox'&&method==='GET'){
  const configured=qontakConfigured();
  const token=configured&&qontakSession(req,email);
  return respond(res,200,token?await qontakRead(token,req.query.room,req.query.page):{configured,connected:false});
 }
 if(action==='guest-refund-history'&&method==='GET')return respond(res,200,{rows:await guestRefundHistory()});
 if(action==='spk-one-pp-create'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk membuat SPK One PP.',403);
  return respond(res,201,createSpkOnePP(body(req)));
 }
 if(action==='pks-create'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk membuat PKS.',403);
  return respond(res,201,await createPks(body(req)));
 }
 if(['refund-history','refund-gmail','refund-status','refund-document','refund-draft','refund-email','refund-send'].includes(action)){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk menyiapkan refund.',403);
  if(action==='refund-gmail'&&method==='GET')return redirect(res,startRefundGmail(res));
  if(action==='refund-history'&&(method==='GET'||method==='POST'))return respond(res,200,await refundHistory(method==='POST'?body(req):null));
  if(action==='refund-status'&&method==='GET')return respond(res,200,{connected:refundGmailConnected(req)});
  if(action==='refund-document'&&method==='POST')return respond(res,200,await refundDownload(body(req)));
  if(action==='refund-email'&&method==='POST')return respond(res,200,{name:'Draft Refund PrimaKu.eml',mime:'message/rfc822',data:Buffer.from(await refundMessage(body(req)),'base64url').toString('base64')});
  if(['refund-draft','refund-send'].includes(action)&&method==='POST')return respond(res,201,await deliverRefund(req,body(req),action==='refund-send'));
 }
 if(action==='spotify-search'&&method==='GET')return respond(res,200,await searchSpotify(req,res,email));
 if(action==='spotify-status'&&method==='GET'){
  const status=spotifyStatus(req,email);
  const jar=cookies(req);
  if(!status.profile&&(jar.mw_spotify||jar.mw_spotify_search))disconnectSpotify(res);
  return respond(res,200,status);
 }
 if(action==='spotify-connect'&&method==='GET')return redirect(res,startSpotify(res,email));
 if(action==='spotify-callback'&&method==='GET')return redirect(res,await finishSpotify(req,res,email));
 if(action==='spotify-disconnect'&&method==='POST'){
  disconnectSpotify(res);
  return respond(res,200,{ok:true});
 }
 const duplicateActions={'sheet-duplicates':'list','sheet-merge-preview':'preview','sheet-merge':'merge','sheet-duplicate-delete':'delete'};
 if(method==='POST'&&Object.hasOwn(duplicateActions,action)){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk meninjau duplikat.',403);
  return respond(res,200,await sheetDuplicates(body(req),duplicateActions[action]));
 }
 if(action==='sheet-add-row'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk menambah baris.',403);
  return respond(res,201,await appendSheetRow(body(req)));
 }
 const cellActions={'sheet-cell':'inspect','sheet-edit-cell':'edit','sheet-comment':'comment'};
 if(method==='POST'&&Object.hasOwn(cellActions,action)){
  if(session(req).email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk mengedit atau berkomentar.',403);
  return respond(res,200,await sheetCellAction(body(req),cellActions[action]));
 }
 if(action==='profile'&&(method==='GET'||method==='POST')){
  return respond(res,200,await workspaceProfile(session(req).email,method==='POST'?body(req):undefined));
 }
 if(action==='calendar-task-complete'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk menyelesaikan task.',403);
  return respond(res,200,await completeGoogleTask(body(req)));
 }
 if(action==='calendar-task-create'&&method==='POST')return respond(res,201,await createGoogleTask(body(req)));
 if(action==='calendar-tasks'&&method==='GET'){
  const {from,to}=dateRange({from:req.query.from||today(),to:req.query.to||req.query.from||today()});
  if(dateSerial(to)-dateSerial(from)>90)throw fail('Pilih rentang maksimal 91 hari');
  return respond(res,200,await tasksForDay(from,to,req.query.completed==='1',req.query.pending==='1'));
 }
 if(action==='acquisition-periods'&&method==='GET'){
  const {team}=cfg();
  return respond(res,200,{...readAcquisitionPeriods(await values(team,tabs.dashboard,'A1:60')),source:sheetUrl(team,1494855048)});
 }
 if(action==='one-pp-review'&&method==='GET')return respond(res,200,await onePPReview());
 if(action==='one-pp-review'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk menyimpan klinik.',403);
  return respond(res,201,await saveOnePPClinic(body(req)));
 }
 if(action==='linked-sheet'&&['GET','POST'].includes(method)){
  const params=method==='POST'?body(req):req.query;
  const {items}=await workspaceFolders(undefined,{readOnly:guest});
  const item=items.find(i=>i.id===params.id&&i.kind==='link');
  if(!item)throw fail('Sumber tidak ditemukan',404);
  const page=Number(params.page||1);
  if(!Number.isSafeInteger(page)||page<1)throw fail('Halaman tidak valid');
  return respond(res,200,await previewLinked(item.url,page,typeof params.gid==='string'?params.gid:undefined,params.filters,params.choiceColumn,params,item.preferredTab));
 }
 if(action==='folders'&&method==='GET')return respond(res,200,await workspaceFolders(undefined,{readOnly:guest}));
 if(action==='file-upload'&&method==='POST')return respond(res,200,await uploadDocument(body(req)));
 if(action==='folder-move'&&method==='POST'){
  const {id,parent}=body(req);
  return respond(res,200,await moveWorkspaceItem(id,parent));
 }
 if(action==='folder-remove'&&method==='POST')return respond(res,200,await removeWorkspaceItem(body(req).id));
 if(action==='folder-add'&&method==='POST')return respond(res,200,await workspaceFolders(body(req)));
 if(action==='guest-link'&&method==='POST'){
  const scope=req.body&&body(req).scope==='workspace'?'workspace':'presentation';
  if(scope==='workspace'&&email!==ADMIN_EMAIL)throw fail('Gunakan akun kerja PrimaKu untuk membagikan Workspace.',403);
  return respond(res,200,{url:cfg().url+'/#guest='+sign({kind:'guest-link',scope,nonce:random()},7200),expiresIn:7200});
 }
 if(action==='overview'&&method==='GET'){
  const day=req.query.periodDay||today();
  dateSerial(day);
  return respond(res,200,await readTeamOverview(day));
 }
 if(action==='clinics'&&['GET','POST'].includes(method)){
  const params=method==='POST'?body(req):req.query;
  const {id:team,title:clinicTitle,width,end:lastColumn,sheetId}=await teamClinicTab();
  if(params.choiceColumn!==undefined){
   const column=col(parseFilterColumn(params.choiceColumn,width));
   return respond(res,200,filterChoices(await values(team,clinicTitle,column+'2:'+column,'FORMATTED_VALUE'),params));
  }
  const range=dateRange(params);
  const metric=clean(params.metric,100);
  const status=norm(clean(params.status,100));
  const pksHeading=pksDateHeading(status);
  const exactWeek=params.weekly==='1'&&range.from&&range.to&&pksHeading;
  const [[header,...rows],rawDates,metricData]=await Promise.all([
   values(team,clinicTitle,'A1:'+lastColumn,'FORMATTED_VALUE'),
   metric||exactWeek||params.pivotSource==='1'?values(team,clinicTitle,'A2:'+lastColumn):[],
   metric?(async()=>{
     const dashboard=readAcquisitionPeriods(await values(team,tabs.dashboard,'A1:60'),true);
     const selected=dashboard.metrics.find(item=>item.label===metric);
     const index=dashboard.periods.findIndex(period=>period.start===range.from&&period.end===range.to);
     if(!selected||((range.from||range.to)&&index<0))throw fail('Metrik atau periode sudah berubah. Buka ulang Dashboard Akuisisi.',409);
     const column=index>=0?dashboard.periods[index].column:dashboard.totalColumn;
     let formula='';
     if(column!==undefined){
       const letter=col(column);
       const rows=await values(team,tabs.dashboard,letter+selected.row+':'+letter+(selected.row+(norm(metric)==='follow-up'?3:0)),'FORMULA');
       formula=rows[0]?.[0];
       if(norm(metric)==='follow-up'&&!String(formula).includes(clinicTitle)){
         formula=rows.slice(1).map(row=>row[0]).filter(value=>String(value).includes(clinicTitle)).join(' ');
       }
     }
     const expected=index>=0?selected.values[index]:selected.total;
     return {expected,formula,options:dashboard.metrics.map(item=>item.label)};
   })():null
  ]);
  const {name,progress}=clinicSchema(header);
  const dateColumns=clinicDateColumns(header);
  const pksDateColumn=pksHeading?clinicColumn(header,pksHeading):-1;
  const dateColumn=exactWeek?pksDateColumn:params.dateColumn===undefined?dateColumns[0]:parseFilterColumn(params.dateColumn,width);
  const matchMetric=metricData&&acquisitionClinicMatcher(metric,range,metricData.formula,header,clinicTitle);
  const q=norm(clean(params.q,150));
  const size=sheetPageSize;
  const filters=parseFilters(params.filters,width);
  const matching=rows.map((cells,index)=>({cells,row:index+2,hits:matchMetric?.(rawDates[index]||[])||0})).filter(({cells,row,hits})=>
   (metricData?hits>0:exactWeek?matchesTeamWeek(rawDates[row-2]?.[dateColumn],range):inDateRange(cells[dateColumn],range))&&norm(cells[name])&&(!q||cells.slice(0,width).some(cell=>norm(cell).includes(q)))&&matchesFilters(cells,filters));
  const columns=Array.from({length:Math.min(header.length,width)},(_,i)=>String(header[i]??'').trim()||col(i));
  const progressKey=cells=>norm(sheetCellText(cells[progress]))||'__blank__';
  const progressLabels=new Map(rows.filter(cells=>norm(cells[name])).map(cells=>[
    progressKey(cells),sheetCellText(cells[progress])||'Belum diisi'
  ]));
  const progressCounts=new Map();
  for(const {cells} of matching){
    const key=progressKey(cells);
    progressCounts.set(key,(progressCounts.get(key)||0)+1);
  }
  const found=status?matching.filter(({cells})=>progressKey(cells)===status):matching;
  if(params.pivotSource==='1')return respond(res,200,{columns,rows:found.map(({row,cells})=>({cells,raw:rawDates[row-2]||[]}))});
  const page=Math.min(Math.max(1,Number.parseInt(params.page)||1),Math.max(1,Math.ceil(found.length/size)));
  const missingPksDate=pksDateColumn<0?null:{
   column:pksDateColumn,letter:col(pksDateColumn),status,
   clinics:rows.flatMap((cells,index)=>norm(cells[name])&&progressKey(cells)===status&&!sheetCellText(cells[pksDateColumn])
    ?[{name:cells[name],row:index+2}]:[])
  };
  const progressOptions=[...progressLabels].map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label,'id'));
  const progressChart=progressOptions.filter(({value})=>progressCounts.has(value)||value===status)
    .map(({value,label})=>({value,label,count:progressCounts.get(value)||0}))
    .sort((a,b)=>b.count-a.count);
  const statuses=[...new Set(rows.filter(r=>norm(r[name])&&norm(r[progress])).map(r=>String(r[progress]).trim()))].sort();
  return respond(res,200,{columns,gid:sheetId,duplicateCount:findSheetDuplicates(rows,2,columns).total,statuses,progressOptions,progressChart,dateColumns,clinicNameColumn:name,clinicNameLetter:col(name),progressColumn:progress,checkboxColumns:clinicCheckboxColumns(header),missingPksDate,total:found.length,page,size,
   ...(metricData?{metricDetail:{expected:metricData.expected,options:metricData.options,matches:found.reduce((sum,item)=>sum+item.hits,0)}}:{}),
   source:sheetUrl(team,sheetId),
   rows:found.slice((page-1)*size,page*size).map(({cells,row})=>({
    cells,row,
    // Keep an older open dashboard readable while it reloads the current UI.
    name:cells[name],address:cells[clinicColumn(header,'Alamat')],city:cells[clinicColumn(header,'Domisili')],area:cells[clinicColumn(header,'Area')],ae:cells[clinicColumn(header,'AE')],status:cells[progress],
    ambiguous:true
   }))
  });
 }
 if(action==='clinic-update'&&method==='POST'){const b=body(req),key=clean(b.key,1500),i=Number(b.field);if(!Number.isInteger(i)||!fields[i])throw fail('Kolom tidak valid');const c=cfg(),rows=await values(c.personal,tabs.clinic,'A1:AH'),idx=uniqueRow(rows,key),old=rows[idx][i]??'';if(!equal(old,b.expected))throw fail('Data telah berubah. Muat ulang sebelum menyimpan.',409);const range=`${col(i)}${idx+1}`;const info=await cellInfo(c.personal,tabs.clinic,range);if(info.userEnteredValue?.formulaValue)throw fail('Formula tidak boleh ditimpa',409);const next=normalizeField(i,b.value);if(!allowedValidation(info.dataValidation,next))throw fail('Nilai tidak memenuhi validasi spreadsheet',409);const check=await values(c.personal,tabs.clinic,`A${idx+1}:AH${idx+1}`);if(keyOf(check[0])!==key||!equal(check[0]?.[i],old))throw fail('Baris berubah sebelum penyimpanan',409);await write(c.personal,tabs.clinic,range,[[next]]);return respond(res,200,{ok:true,message:'Disimpan di workspace. Sinkronisasi tim mengikuti jadwal Apps Script.'});}
 if(action==='pks'&&method==='GET'){
  const {personal}=cfg();
  const [rows,logs]=await batchValues(personal,[[tabs.pks,'A1:K'],[tabs.log,'A1:D']]);
  const syncRuns=logs.slice(1).filter(row=>row[0]&&['Gmail → PKS Monitoring','Gmail & arsip PKS'].includes(row[1]));
  const runInfo=row=>row?{at:String(row[0]),status:row[2]}:null;
  return respond(res,200,{source:sheetUrl(personal,100),logSource:sheetUrl(personal,103),
   sync:{latest:runInfo(syncRuns.at(-1)),success:runInfo(syncRuns.findLast(row=>row[2]==='Selesai')),day:today()},
   rows:rows.slice(1).map((r,i)=>({row:i+2,name:r[0]||'',submitted:displayDate(r[1])||r[1]||'',
    returned:displayDate(r[2])||r[2]||'',status:r[3]||'',age:r[4]??'',pdf:textLink(r[5]),submission:textLink(r[6]),
    reply:textLink(r[7]),verification:r[8]||'',note:r[9]||'',filename:r[10]||''})).filter(r=>r.name)});
 }
 if(action==='pks-update'&&method==='POST'){const b=body(req),n=Number(b.row);if(!Number.isInteger(n)||n<2||n>50000)throw fail('Baris tidak valid');const r=(await tabRows(tabs.pks,`A${n}:K${n}`))[0]||[];if(r[0]!==b.name||!equal(r[8],b.expectedVerification)||!equal(r[9],b.expectedNote))throw fail('Data berubah. Muat ulang.',409);const status=clean(b.verification,100);if(!['Belum diverifikasi','Terverifikasi','Perlu review'].includes(status))throw fail('Status verifikasi tidak valid');if(status==='Terverifikasi'&&!r[5])throw fail('Dokumen belum tersedia');const updates=[[`I${n}`,status],[`J${n}`,clean(b.note,2000)]];if(status==='Terverifikasi'&&['RETURNED','SIGNED VERIFIED'].includes(r[3]))updates.push([`D${n}`,'SIGNED VERIFIED']);else if(r[3]==='SIGNED VERIFIED'&&status!=='Terverifikasi')updates.push([`D${n}`,'RETURNED']);await writeCells(cfg().personal,tabs.pks,updates);return respond(res,200,{ok:true});}
 if(action==='notes'&&method==='GET'){
  if(!guest&&email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk membuka Personal Notes.',403);
  return respond(res,200,await listNotes());
 }
 if(action==='note-edit'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk mengedit catatan.',403);
  const b=body(req);
  return respond(res,200,await updateNote({
   start:b.start,revision:clean(b.revision,300),topic:clean(b.topic,200),note:clean(b.note,4000),formats:b.formats
  }));
 }
 if(action==='note-create'&&method==='POST'){
  if(email!==ADMIN_EMAIL)throw fail('Masuk dengan akun kerja PrimaKu untuk menulis catatan.',403);
  const b=body(req),title=clean(b.topic,200),text=clean(b.note,4000);
  if(!title||!text)throw fail('Topik dan catatan wajib');
  return respond(res,201,{ok:true,...await createNote(title,text,b.formats)});
 }
 if(action==='calendar'&&method==='GET'){const day=clean(req.query.day,10)||today();dateSerial(day);const range=dateRange({from:day,to:req.query.to});if(range.to&&dateSerial(range.to)-dateSerial(day)>90)throw fail('Pilih rentang maksimal 91 hari');const begin=new Date(day+'T00:00:00+07:00'),end=range.to?new Date(Date.parse(range.to+'T00:00:00+07:00')+86400000):new Date(+begin+7*86400000);const q=new URLSearchParams({timeMin:begin.toISOString(),timeMax:end.toISOString(),singleEvents:'true',orderBy:'startTime',timeZone:TZ,maxResults:'250'});let all=[],page;do{if(page)q.set('pageToken',page);const r=await google(calendarUrl('?'+q));all.push(...(r.items||[]));page=r.nextPageToken;}while(page&&all.length<1000);return respond(res,200,{rows:all.map(eventDetails)}); }
 if(action==='calendar-guests'&&method==='GET')return respond(res,200,await directoryGuests(req.query.q));
 if(action==='calendar-create'&&method==='POST'){
  return respond(res,200,await createCalendarEvent(body(req),session(req).email));
 }
 if(action==='rekap'&&method==='GET'){
  const {personal}=cfg();
  const metadata=await google('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(personal)+'?fields=sheets.properties(title,sheetId)');
  const sheets=metadata.sheets.map(sheet=>sheet.properties);
  const tab=sheets.find(sheet=>sheet.title===tabs.rekap)||sheets.find(sheet=>sheet.title==='Tim · '+tabs.rekap);
  if(!tab)throw fail('Tab Rekap PKS tidak ditemukan.',404);
  const rows=await values(personal,tab.title,'A1:E');
  return respond(res,200,{source:sheetUrl(personal,tab.sheetId),rows:rows.slice(1).filter(r=>r[0])
   .map(r=>({name:r[0],date:r[2],size:r[3],url:textLink(r[4])}))});
 }
 if(action==='logs'&&method==='GET'){const [logs,conflicts]=await batchValues(cfg().personal,[[tabs.log,'A1:D'],[tabs.conflict,'A1:G']]);return respond(res,200,{logSource:sheetUrl(cfg().personal,103),conflictSource:sheetUrl(cfg().personal,104),logs:logs.slice(1).filter(r=>r[0]).slice(-100).reverse(),conflicts:conflicts.slice(1).filter(r=>r[0]).slice(-200).reverse()});}
 return respond(res,404,{error:'Endpoint tidak ditemukan'});
 }catch(e){console.error('Workspace:',action,e.status||500,e.message?.slice(0,160));return respond(res,e.status||500,{error:cleanError(e)});}}
