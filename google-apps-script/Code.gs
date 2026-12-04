/** MY WORKSPACE · Installable Google Apps Script. Run setup() once, then inspect logs.
 * Never deploy this project as a public web app. Runs as authorized owner only.
 */
const C = {admin:'andrian.wicaksono@primaku.com',indira:'indira@primaku.com',mariani:'mariani.budi@primaku.com',personal:'1l_EiRmhEIGGXGk8qbMtMzfTyW9opSUi0zxKIB4Mm5Mg',team:'1I3qwpHDPSmXOFkb4FnHmBvNiAr6pxcJzD-hZIjV5kis',folder:'1q4CUwnd0nIvj9xljSewMAaPLsbTLBfri',tz:'Asia/Jakarta',clinic:'Data Akuisisi Klinik',pks:'PKS Monitoring',rekap:'Rekap PKS',log:'Sync Log',conflict:'Sync Conflict',baseline:'_SYNC_BASELINE',archive:'_PKS_ARCHIVE_INDEX',emailState:'_PKS_EMAIL_STATE',fields:[8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,31]};
const HEAD_BASE=['Identity key','JSON baseline'];
const HEAD_ARCH=['Message + attachment','SHA256','File ID','Filename','Saved at'];
const HEAD_MAIL=['Key','Name','First submission','Latest submission','Return date','Submission link','Return link','File ID','Filename','Return message ID','Review reason'];
const HEAD_PKS=['Nama klinik','Pengajuan pertama','Dikembalikan','Status','Hari pending','PDF Drive','Email pengajuan','Email pengembalian','Verifikasi tanda tangan','Catatan','Nama file'];
function owner_(){const email=Session.getEffectiveUser().getEmail().toLowerCase();if(email!==C.admin)throw new Error('Hanya akun admin PrimaKu boleh menjalankan otomasi.');}
function personal_(){return SpreadsheetApp.openById(C.personal);}
function team_(){return SpreadsheetApp.openById(C.team);}
function tab_(book,name){const s=book.getSheetByName(name);if(!s)throw new Error('Tab tidak ditemukan: '+name);return s;}
function ensure_(book,name,headers,hidden){let s=book.getSheetByName(name);if(!s){s=book.insertSheet(name);s.getRange(1,1,1,headers.length).setValues([headers]);s.setFrozenRows(1);if(hidden)s.hideSheet();}else if(headers.length&&s.getRange(1,1,1,headers.length).getDisplayValues()[0].join('|')!==headers.join('|'))throw new Error('Header berubah: '+name);return s;}
function stamp_(){return Utilities.formatDate(new Date(),C.tz,'yyyy-MM-dd HH:mm:ss');}
function literal_(v){return typeof v==='string'&&v.startsWith('=')?"'"+v:v;}
function log_(action,status,detail){try{tab_(personal_(),C.log).appendRow([stamp_(),action,status,literal_(String(detail).slice(0,4000))]);}catch(e){console.error('Log error: '+e.message);}}
function conflict_(list,name,col,base,team,personal,reason){const text=v=>v instanceof Date?Utilities.formatDate(v,C.tz,'yyyy-MM-dd HH:mm:ss'):typeof v==='object'?JSON.stringify(v):String(v??'');list.push([stamp_(),literal_(text(name)),literal_(text(col)),literal_(text(base)),literal_(text(team)),literal_(text(personal)),literal_(text(reason))]);}
function flushConflicts_(list){if(!list.length)return;const s=tab_(personal_(),C.conflict),existing=s.getLastRow()>1?s.getRange(2,2,s.getLastRow()-1,6).getDisplayValues():[];const set=new Set(existing.map(r=>r.join('|')));const unique=list.filter(r=>{const key=r.slice(1).map(String).join('|');if(set.has(key))return false;set.add(key);return true;});if(unique.length)appendRows_(s,unique);}
function appendRows_(s,rows){if(!rows.length)return;const first=s.getLastRow()+1,last=first+rows.length-1;if(last>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),last-s.getMaxRows());s.getRange(first,1,rows.length,rows[0].length).setValues(rows.map(r=>r.map(literal_)));}
function norm_(x){return String(x??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');}
function key_(r){return [r[0],r[1],r[2]].map(norm_).join('|');}
function usable_(r){return !!norm_(r[0])&&!!(norm_(r[1])||norm_(r[2]));}
function canon_(v){return v instanceof Date?{date:v.toISOString()}:v===null||v===undefined?'':v;}
function decode_(v){return v&&typeof v==='object'&&v.date?new Date(v.date):v;}
function same_(a,b){return JSON.stringify(canon_(a))===JSON.stringify(canon_(b));}
function asBase_(v){return JSON.stringify(canon_(v));}
function invalid_(v){return typeof v==='string'&&/^#(?:REF!|N\/A|ERROR!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)/.test(v);}
function table_(s,cols){const n=Math.max(1,s.getLastRow());return {values:s.getRange(1,1,n,cols).getValues(),formulas:s.getRange(1,1,n,cols).getFormulas()};}
function index_(data){const map=new Map();data.values.slice(1).forEach((r,i)=>{if(!usable_(r))return;const k=key_(r);if(!map.has(k))map.set(k,[]);map.get(k).push(i+2);});return map;}
function fieldOk_(cell,value){if(cell.getFormula())return false;if(invalid_(value)||typeof value==='string'&&value.startsWith('='))return false;const rule=cell.getDataValidation();if(!rule||value==='')return true;const t=String(rule.getCriteriaType()),args=rule.getCriteriaValues();if(t==='CHECKBOX')return typeof value==='boolean'&&(!args.length||args.length===2&&args[0]===true&&args[1]===false);if(t==='VALUE_IN_LIST')return (args[0]||[]).map(String).includes(String(value));if(t==='VALUE_IN_RANGE')return args[0].getDisplayValues().flat().map(String).includes(String(value));if(t==='DATE_IS_VALID'||t==='DATE_IS_DATE')return value instanceof Date||typeof value==='number';return false;}
function compareWrite_(s,row,key,col,expected,newValue){const id=s.getRange(row,1,1,3).getValues()[0];if(key_(id)!==key)return false;const cell=s.getRange(row,col);if(!same_(cell.getValue(),expected)||!fieldOk_(cell,newValue))return false;cell.setValue(literal_(newValue));return true;}
function readBase_(s){const map=new Map();if(s.getLastRow()<2)return map;s.getRange(2,1,s.getLastRow()-1,2).getValues().forEach((r,i)=>{try{if(r[0])map.set(String(r[0]),{row:i+2,fields:JSON.parse(r[1]||'{}')});}catch(e){throw new Error('Baseline rusak: '+r[0]);}});return map;}
function saveBase_(s,map){const rows=[...map].map(([k,x])=>[k,JSON.stringify(x.fields)]);if(!rows.length)return;const start=2;const need=rows.length+1;if(need>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),need-s.getMaxRows());s.getRange(start,1,rows.length,2).setValues(rows.map(r=>r.map(literal_)));if(s.getLastRow()>need)s.getRange(need+1,1,s.getLastRow()-need,2).clearContent();}
/** First run only establishes equal-cell baseline; differing cells become conflicts. No last-writer-wins. */
function syncClinics_(dryRun,conflicts,deadline){const ps=personal_(),ts=team_(),p=tab_(ps,C.clinic),t=tab_(ts,C.clinic),baseSheet=ensure_(ps,C.baseline,HEAD_BASE,true);const pr=table_(p,34),tr=table_(t,34);const headers=tr.values[0];if(norm_(headers[0])!=='nama faskes'||norm_(headers[7])!=='progress akuisisi bv'||norm_(pr.values[0][7])!==norm_(headers[7]))throw new Error('Struktur Data Akuisisi Klinik berubah');const pi=index_(pr),ti=index_(tr),base=readBase_(baseSheet);let push=0,pull=0,skipped=0,newCount=0;const all=new Set([...pi.keys(),...ti.keys()]);for(const k of all){if(Date.now()>deadline){if(!dryRun)saveBase_(baseSheet,base);throw new Error('Batas waktu sync klinik; baseline yang diproses disimpan.');}const a=pi.get(k)||[],b=ti.get(k)||[];if(a.length>1||b.length>1){conflict_(conflicts,k,'Identitas','',b.length,a.length,'Duplikasi; periksa nama/alamat/domisili');skipped++;continue;}if(!a.length&&b.length===1){if(base.has(k)){conflict_(conflicts,k,'Baris hilang','','Ada','Tidak ada','Tidak mengembalikan baris terhapus secara otomatis');continue;}if(dryRun){newCount++;continue;}const r=tr.values[b[0]-1].map(v=>invalid_(v)?'':v);appendRows_(p,[r]);const fields={};C.fields.forEach(c=>{if(!tr.formulas[b[0]-1][c-1]&&!invalid_(r[c-1]))fields[c]=canon_(r[c-1]);});base.set(k,{fields});newCount++;continue;}if(a.length===1&&!b.length){conflict_(conflicts,k,'Baris personal','','Tidak ada','Ada','Review manual sebelum tambah klinik ke sheet tim');continue;}if(!a.length||!b.length)continue;const ar=pr.values[a[0]-1],br=tr.values[b[0]-1],obj=base.get(k)||{fields:{}};base.set(k,obj);for(const c of C.fields){const av=ar[c-1]??'',bv=br[c-1]??'';if(pr.formulas[a[0]-1][c-1]||tr.formulas[b[0]-1][c-1]||invalid_(av)||invalid_(bv))continue;const has=Object.prototype.hasOwnProperty.call(obj.fields,c),old=has?decode_(obj.fields[c]):undefined;if(same_(av,bv)){obj.fields[c]=canon_(av);continue;}if(!has){conflict_(conflicts,ar[0],headers[c-1],'Belum ada baseline',bv,av,'Perbedaan awal; samakan manual untuk mulai sync');continue;}const aChanged=!same_(av,old),bChanged=!same_(bv,old);if(aChanged&&bChanged){conflict_(conflicts,ar[0],headers[c-1],old,bv,av,'Kedua sisi berubah; resolve manual');continue;}if(!aChanged&&!bChanged)continue;if(dryRun)continue;let ok=false;if(aChanged){ok=compareWrite_(t,b[0],k,c,bv,av);if(ok){obj.fields[c]=canon_(av);push++;}}else{ok=compareWrite_(p,a[0],k,c,av,bv);if(ok){obj.fields[c]=canon_(bv);pull++;}}if(!ok)conflict_(conflicts,ar[0],headers[c-1],old,bv,av,'Target berubah/formula/validasi; tidak ditimpa');}}
if(!dryRun)saveBase_(baseSheet,base);return {push,pull,newCount,skipped};}
function sha_(bytes){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function subject_(s){let n=String(s||'').replace(/^(?:(?:re|fw|fwd)\s*:\s*)+/ig,'').trim();let m=n.match(/^(?:sign\s+)?pks(?:\s+bv\s*&\s*sv)?(?:\s*[-:–]\s*|\s+)(.+)$/i);if(!m)return null;let name=m[1].trim();if(!name||/^(legalitas|dokumen|template|draft umum|review umum|administrasi|kontrak internal|perusahaan)(\b|$)/i.test(name))return null;return {key:norm_(name).replace(/[.,]+/g,'').replace(/\s+/g,' '),name};}
function address_(s){return (String(s||'').match(/<?([A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,})>?/i)||[])[1]?.toLowerCase()||'';}
function internal_(msg){return [msg.getTo(),msg.getCc(),msg.getBcc()].join(',').toLowerCase().includes(C.mariani);}
function validPdf_(a){return /\.pdf$/i.test(a.getName())&&/(?:pks|perjanjian|kerjasama|kerja\s*sama)/i.test(a.getName())&&a.getContentType()==='application/pdf';}
function archiveIndex_(s){const ids=new Map(),hashes=new Map();if(s.getLastRow()>1)s.getRange(2,1,s.getLastRow()-1,5).getValues().forEach(r=>{if(r[0]&&r[2])ids.set(String(r[0]),String(r[2]));if(r[1]&&r[2])hashes.set(String(r[1]),String(r[2]));});return {ids,hashes};}
function archive_(msg,a,i,folder,s,idx,conflicts){const name=a.getName(),bytes=a.getBytes();if(bytes.length<5||String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw new Error('Lampiran bukan PDF asli: '+name);const hash=sha_(bytes),key=msg.getId()+':'+i+':'+hash;let fileId=idx.ids.get(key)||idx.hashes.get(hash);if(fileId){try{if(DriveApp.getFileById(fileId).isTrashed())fileId='';}catch(e){fileId='';}}if(!fileId){const it=folder.getFilesByName(name);let collision=false;while(it.hasNext()){const file=it.next();if(file.isTrashed())continue;if(sha_(file.getBlob().getBytes())===hash){fileId=file.getId();break;}collision=true;}if(!fileId){const file=folder.createFile(a.copyBlob().setName(name));fileId=file.getId();if(collision)conflict_(conflicts,name,'Arsip PDF','','Nama file sama','Hash berbeda','Versi berbeda tersimpan; periksa revisi');}}if(!idx.ids.has(key)){appendRows_(s,[[key,hash,fileId,name,stamp_()]]);idx.ids.set(key,fileId);idx.hashes.set(hash,fileId);}return {fileId,name};}
function mailState_(s){const map=new Map();if(s.getLastRow()>1)s.getRange(2,1,s.getLastRow()-1,11).getValues().forEach(r=>{if(r[0])map.set(String(r[0]),r);});return map;}
function saveMail_(s,map){const rows=[...map.values()];if(!rows.length)return;if(s.getMaxRows()<rows.length+1)s.insertRowsAfter(s.getMaxRows(),rows.length+1-s.getMaxRows());s.getRange(2,1,rows.length,11).setValues(rows.map(r=>r.map(literal_)));}
function emailLink_(id){return 'https://mail.google.com/mail/u/0/#all/'+id;}
function syncMail_(conflicts,deadline){const ps=personal_(),idxSheet=ensure_(ps,C.archive,HEAD_ARCH,true),stateSheet=ensure_(ps,C.emailState,HEAD_MAIL,true),idx=archiveIndex_(idxSheet),state=mailState_(stateSheet),folder=DriveApp.getFolderById(C.folder),props=PropertiesService.getScriptProperties();let start=Number(props.getProperty('MAIL_OFFSET')||0),processed=0,complete=false,review=0;const query='subject:PKS {from:'+C.admin+' from:'+C.indira+' from:'+C.mariani+'}';while(Date.now()<deadline){const threads=GmailApp.search(query,start,30);let pageDone=0;if(!threads.length){complete=true;break;}for(const thread of threads){if(Date.now()>deadline)break;pageDone++;const msgs=thread.getMessages();const known=msgs.map(m=>subject_(m.getSubject())).filter(Boolean);if(!known.length){start++;continue;}const tk=known[0].key;if(known.some(k=>k.key!==tk)){conflict_(conflicts,known[0].name,'Thread PKS','','Subjek berbeda','','Perlu review thread');start++;continue;}let r=state.get(tk)||[tk,known[0].name,'','','','','','','','',''];for(const msg of msgs){const parsed=subject_(msg.getSubject());if(!parsed||parsed.key!==tk)continue;const sender=address_(msg.getFrom()),date=msg.getDate(),attachments=msg.getAttachments({includeInlineImages:false,includeAttachments:true}),pdfs=attachments.map((a,i)=>({a,i})).filter(x=>validPdf_(x.a));if([C.admin,C.indira].includes(sender)&&pdfs.length&&(internal_(msg)||msgs.some(m=>address_(m.getFrom())===C.mariani))){if(!r[2]||new Date(r[2])>date){r[2]=date;r[5]=emailLink_(msg.getId());}if(!r[3]||new Date(r[3])<date)r[3]=date;}if(sender===C.mariani&&pdfs.length&&[C.admin,C.indira].some(email=>[msg.getTo(),msg.getCc()].join(',').toLowerCase().includes(email))){if(pdfs.length>1)review++;let found=[];for(const {a,i} of pdfs)found.push(archive_(msg,a,i,folder,idxSheet,idx,conflicts));if(!r[4]||new Date(r[4])<date){r[10]=pdfs.length>1?'Lebih dari satu lampiran PKS; cek versi':'';r[4]=date;r[6]=emailLink_(msg.getId());r[7]=found[0].fileId;r[8]=found[0].name;r[9]=msg.getId();}}}if(r[2]||r[4])state.set(tk,r);start++;processed++;}saveMail_(stateSheet,state);props.setProperty('MAIL_OFFSET',String(start));if(pageDone===threads.length&&threads.length<30){complete=true;break;}}if(complete)props.deleteProperty('MAIL_OFFSET');saveMail_(stateSheet,state);mergeMail_(state,conflicts);return {processed,complete,review,records:state.size,returned:[...state.values()].filter(r=>r[7]).length};}
function pksNameKey_(v){return norm_(v).replace(/[.,]+/g,'').replace(/\s+/g,' ');}
function dateOnly_(d){if(!d)return '';if(typeof d==='number'&&d>20000&&d<100000)return new Date((Math.floor(d)-25569)*86400000).toISOString().slice(0,10);if(typeof d==='string'){const m=d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');if(/^\d{4}-\d{2}-\d{2}$/.test(d))return d;}const x=new Date(d);return isNaN(x.getTime())?'':Utilities.formatDate(x,C.tz,'yyyy-MM-dd');}
function age_(d){if(!d||!dateOnly_(d))return '';return Math.max(0,Math.floor((new Date(dateOnly_(new Date())+'T00:00:00+07:00')-new Date(dateOnly_(d)+'T00:00:00+07:00'))/86400000));}
function mergeMail_(state,conflicts){const s=tab_(personal_(),C.pks),n=s.getLastRow(),rows=n>1?s.getRange(2,1,n-1,11).getValues():[],byName=new Map();rows.forEach((r,i)=>{const k=pksNameKey_(r[0]);if(!byName.has(k))byName.set(k,[]);byName.get(k).push(i+2);});for(const r of state.values()){const k=pksNameKey_(r[1]),hits=byName.get(k)||[];let matching=hits;if(!hits.length&&r[7])matching=rows.map((x,i)=>[x,i+2]).filter(([x])=>String(x[5]||'').includes('/'+r[7]+'/')||String(x[10]||'')===String(r[8])).map(x=>x[1]);if(matching.length>1){conflict_(conflicts,r[1],'PKS monitoring','','Nama/file ganda','','Review manual');continue;}const row=matching[0],old=row?s.getRange(row,1,1,11).getValues()[0]:[],oldReturn=old[2]?new Date(old[2]):null,newReturn=r[4]?new Date(r[4]):null;if(oldReturn&&newReturn&&oldReturn>newReturn)continue;const returned=!!r[7],revision=returned&&r[3]&&new Date(r[3])>new Date(r[4]),status=r[10]||revision?'NEED REVIEW':returned?'RETURNED':'PENDING';if(!returned&&old[5])continue;const sameDocument=returned&&String(old[5]||'').includes('/'+r[7]+'/'),verified=sameDocument&&old[3]==='SIGNED VERIFIED'&&old[8]==='Terverifikasi';const data=[old[0]||r[1],r[2]||old[1]||'',r[4]||old[2]||'',verified&&status==='RETURNED'?'SIGNED VERIFIED':status,status==='PENDING'?age_(r[2]):'',returned?'https://drive.google.com/file/d/'+r[7]+'/view':old[5]||'',r[5]||old[6]||'',r[6]||old[7]||'',sameDocument?old[8]||'Belum diverifikasi':returned?'Belum diverifikasi':old[8]||'',old[9]||'',r[8]||old[10]||''];if(row){const live=s.getRange(row,1,1,11).getValues()[0];if(live[0]!==old[0]||!same_(live[8],old[8])||!same_(live[9],old[9])){conflict_(conflicts,r[1],'PKS manual','','Berubah','','Tidak menimpa verifikasi/catatan');continue;}s.getRange(row,1,1,8).setValues([data.slice(0,8).map(literal_)]);if(!sameDocument&&returned)s.getRange(row,9).setValue(data[8]);s.getRange(row,11).setValue(literal_(data[10]));}else{appendRows_(s,[data]);}}if(s.getLastRow()>1){const count=s.getLastRow()-1;s.getRange(2,2,count,2).setNumberFormat('dd/MM/yyyy');const all=s.getRange(2,1,count,5).getValues();const ages=all.map(r=>[r[3]==='PENDING'&&r[1]?age_(r[1]):'']);s.getRange(2,5,count,1).setValues(ages);}}
function linkId_(v){return (String(v||'').match(/\/file\/d\/([^/?#]+)/)||[])[1]||'';}
function normFile_(v){return norm_(v).replace(/\s+\(\d+\)(?=\.pdf$)/,'');}
function rekapRows_(s){if(s.getRange(1,1,1,5).getDisplayValues()[0].map(norm_).join('|')!=='nama file|pemilik|tanggal diubah|ukuran (kb)|link')throw new Error('Header Rekap PKS berubah');return s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,5).getValues().filter(r=>r[0]&&linkId_(r[4])):[];}
function mergeRekap_(conflicts){const p=tab_(personal_(),C.rekap),t=tab_(team_(),C.rekap),pr=rekapRows_(p),tr=rekapRows_(t);const idx=personal_().getSheetByName(C.archive);let fromArchive=[];if(idx&&idx.getLastRow()>1){const ids=new Set();idx.getRange(2,1,idx.getLastRow()-1,5).getValues().forEach(r=>{if(!r[2]||ids.has(r[2]))return;ids.add(r[2]);const f=DriveApp.getFileById(r[2]);if(f.isTrashed())return;let owner='';try{owner=f.getOwner()?.getEmail()||'';}catch(e){}fromArchive.push([f.getName(),owner,f.getLastUpdated(),Math.round(f.getSize()/1024*100)/100,f.getUrl()]);});}const approvedIds=new Set(fromArchive.map(r=>linkId_(r[4])));let addedP=0,addedT=0;for(const [s,existing,label] of [[p,pr,'personal'],[t,tr,'tim']]){const ids=new Set(existing.map(r=>linkId_(r[4]))),names=new Map(existing.map(r=>[normFile_(r[0]),linkId_(r[4])]));const union=label==='personal'?[...tr,...fromArchive]:[...pr.filter(r=>approvedIds.has(linkId_(r[4]))),...fromArchive];const add=[];for(const r of union){const id=linkId_(r[4]),name=normFile_(r[0]);if(!id||ids.has(id))continue;if(names.has(name)&&names.get(name)!==id){conflict_(conflicts,r[0],'Rekap PKS','','File ID '+names.get(name),'File ID '+id,'Nama sama, file berbeda; review sebelum duplikasi');continue;}ids.add(id);names.set(name,id);add.push(r);}appendRows_(s,add);if(label==='personal')addedP=add.length;else addedT=add.length;}return {addedP,addedT};}
function refreshDashboard_(){const p=tab_(personal_(),'Dashboard Data Klinik'),t=tab_(team_(),'Dashboard Data Klinik');const rows=Math.min(t.getLastRow(),1001),cols=Math.min(t.getLastColumn(),81);if(rows<1||cols<1)return;const vals=t.getRange(1,1,rows,cols).getValues(); // Preserve merged cells: write only their top-left cells.
const rg=p.getRange(1,1,rows,cols),merged=rg.getMergedRanges(),skip=new Set();for(const m of merged)for(let r=m.getRow();r<=m.getLastRow();r++)for(let c=m.getColumn();c<=m.getLastColumn();c++)if(r!==m.getRow()||c!==m.getColumn())skip.add(r+':'+c);for(let r=1;r<=rows;r++){let start=1,arr=[];for(let c=1;c<=cols+1;c++){if(c<=cols&&!skip.has(r+':'+c)){if(!arr.length)start=c;arr.push(literal_(vals[r-1][c-1]));}else if(arr.length){p.getRange(r,start,1,arr.length).setValues([arr]);arr=[];}}}}
function setup(){owner_();const p=personal_();team_();DriveApp.getFolderById(C.folder);GmailApp.getAliases();ensure_(p,C.baseline,HEAD_BASE,true);ensure_(p,C.archive,HEAD_ARCH,true);ensure_(p,C.emailState,HEAD_MAIL,true);const conflicts=[];const s=syncClinics_(false,conflicts,Date.now()+120000);flushConflicts_(conflicts);for(const trigger of ScriptApp.getProjectTriggers())if(trigger.getHandlerFunction()==='syncAll')ScriptApp.deleteTrigger(trigger);ScriptApp.newTrigger('syncAll').timeBased().everyDays(1).atHour(8).inTimezone(C.tz).create();log_('Apps Script setup','Selesai','Baseline dibuat. Trigger harian pada jendela 08.00–09.00 WIB. '+JSON.stringify(s));}
function dryRun(){owner_();const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw new Error('Sync sedang berjalan');try{const conflicts=[];const s=syncClinics_(true,conflicts,Date.now()+120000);log_('Dry run','Selesai',JSON.stringify(s)+'; konflik kandidat '+conflicts.length+'. Tidak menulis ke sheet tim.');console.log(JSON.stringify({summary:s,conflicts:conflicts.slice(0,10)}));}finally{lock.releaseLock();}}
function syncAll(){owner_();const lock=LockService.getScriptLock();if(!lock.tryLock(1000)){log_('Sync harian','Dilewati','Eksekusi sebelumnya masih berjalan');return;}const conflicts=[],start=Date.now();try{let failed=[];for(const [name,fn] of [['Sync klinik',()=>syncClinics_(false,conflicts,start+120000)],['Gmail & arsip PKS',()=>syncMail_(conflicts,start+260000)],['Rekap PKS',()=>mergeRekap_(conflicts)],['Dashboard tim',()=>refreshDashboard_()]]){if(Date.now()>start+290000){failed.push(name+' ditunda');continue;}try{let result=fn();log_(name,result?.complete===false?'Parsial':'Selesai',JSON.stringify(result||{}));}catch(e){failed.push(name+': '+e.message);log_(name,'Gagal',e.message);}}flushConflicts_(conflicts);log_('Sync harian',failed.length?'Parsial / gagal':'Selesai',failed.length?failed.join('; '):'Pemeriksaan selesai; konflik kandidat '+conflicts.length);}finally{lock.releaseLock();}}
function removeTriggers(){owner_();for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='syncAll')ScriptApp.deleteTrigger(t);log_('Apps Script','Dihentikan','Trigger syncAll dihapus.');}

/** Install a Gmail-to-PKS trigger on the work account, then run an initial sync. */
function setupPksMail() {
  owner_();
  ensure_(personal_(), C.pks, HEAD_PKS, false);
  DriveApp.getFolderById(C.folder);
  GmailApp.getAliases();

  const previous = ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === 'syncPksMail');
  ScriptApp.newTrigger('syncPksMail').timeBased().everyDays(1).atHour(8).inTimezone(C.tz).create();
  previous.forEach(trigger => ScriptApp.deleteTrigger(trigger));
  log_('Trigger PKS Gmail', 'Aktif', 'Pemeriksaan email PKS setiap pagi pada jendela 08.00–09.00 WIB.');
  return syncPksMail();
}

function syncPksMail(event) {
  owner_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { skipped: true };
  const conflicts = [];
  try {
    const result = syncMail_(conflicts, Date.now() + 240000);
    const status = result.complete ? 'Selesai' : 'Parsial';
    log_('Gmail → PKS Monitoring', status, JSON.stringify(result));
    if (event?.triggerUid) sendPksSyncSummary_(status, result);
    return result;
  } catch (error) {
    log_('Gmail → PKS Monitoring', 'Gagal', error.message);
    if (event?.triggerUid) sendPksSyncSummary_('Gagal');
    throw error;
  } finally {
    try { flushConflicts_(conflicts); } finally { lock.releaseLock(); }
  }
}

function sendPksSyncSummary_(status, result) {
  const monitoring = 'https://primaku-my-workspace.vercel.app/';
  const log = 'https://docs.google.com/spreadsheets/d/' + C.personal + '/edit#gid=103';
  const detail = result ? [
    'Thread diperiksa: ' + result.processed,
    'Total PKS yang tercatat dari Gmail: ' + result.records,
    'PKS dengan dokumen pengembalian: ' + result.returned,
    'Thread dengan lebih dari satu PDF: ' + result.review
  ] : ['Buka Sync Log untuk melihat penyebab kegagalan.'];
  const subject = '[PrimaKu Workspace] Sinkronisasi dokumen - ' + dateOnly_(new Date());
  try {
    GmailApp.sendEmail(C.admin, subject, [
      'Sinkronisasi PKS PrimaKu',
      stamp_() + ' WIB',
      'Status: ' + status,
      '',
      ...detail,
      '',
      'Workspace: ' + monitoring,
      'Sync Log: ' + log
    ].join('\n'));
    log_('Email ringkasan PKS', 'Terkirim', status);
  } catch (error) {
    log_('Email ringkasan PKS', 'Gagal', error.message);
  }
}
