'use strict';
const app=document.querySelector('#app'),modal=document.querySelector('#modal'),toastEl=document.querySelector('#toast');
const fmt=new Intl.NumberFormat('id-ID'),today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let role='anonymous',guestScope='',demo=false,view='dashboard',overview=null,clinicState={q:'',status:'',page:1},pksCache=[],requestId=0,toastTimer;
const isBlankData=value=>value==null||(typeof value==='string'&&/^(?:(?:null\s*)+|undefined)?$/i.test(value.trim()));
const displayData=value=>isBlankData(value)?'—':typeof value==='boolean'?String(value):value;
const h=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v===null||v===undefined||v===false)continue;if(k.startsWith('on')&&typeof v==='function')n.addEventListener(k.slice(2),v);else if(k==='class')n.className=v;else if(k==='checked'||k==='disabled'||k==='selected')n[k]=Boolean(v);else if(k==='value')n.value=v;else n.setAttribute(k,String(v));}for(const ch of children.flat(Infinity))if(ch!==null&&ch!==undefined&&ch!==false)n.append(ch instanceof Node?ch:document.createTextNode(String(typeof ch==='string'&&ch.trim()&&isBlankData(ch)?'—':ch)));return n;};
const div=(cls,...c)=>h('div',{class:cls},...c),p=(s,cls='')=>h('p',{class:cls},s),btn=(s,fn,cls='',attrs={})=>h('button',{type:'button',class:'btn '+cls,onclick:fn,...attrs},s),link=(label,url,cls='')=>url&&/^https:\/\/(drive|docs|mail|calendar)\.google\.com\//.test(url)?h('a',{class:cls,href:url,target:'_blank',rel:'noopener noreferrer'},label):h('span',{class:'muted'},'—');
const badge=v=>{let t=String(displayData(v));let c=/SIGNED VERIFIED|Sign PKS|RETURNED|Done|Live|Selesai|Terverifikasi/.test(t)?'good':/PENDING|Sent PKS|High|In Progress|Follow-up|NEED REVIEW/.test(t)?'warn':/Rejected|Blocked|Urgent|Gagal|Conflict/.test(t)?'bad':'info';return h('span',{class:'badge '+c},t);};
const input=(name,placeholder='',value='',type='text')=>h('input',{class:'input',name,type,placeholder,value});
const select=(name,opts,val='')=>{let n=h('select',{name},opts.map(o=>h('option',{value:typeof o==='string'?o:o.value},typeof o==='string'?o:o.label)));n.value=val;return n;};
const field=(label,el,wide=false)=>div('field'+(wide?' wide':''),h('label',{},label),el);
const textArea=(name,val='',ph='')=>{let n=h('textarea',{name,rows:3,placeholder:ph});n.value=val;return n;};
const formVals=f=>Object.fromEntries(new FormData(f).entries());
const number=n=>fmt.format(Number(n)||0);
function dateText(s){if(isBlankData(s))return '—';if(/^\d{4}-\d{2}-\d{2}$/.test(s))return new Date(s+'T12:00:00+07:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'});return String(s);}
function iso(v){if(typeof v==='number'&&v>20000&&v<100000)return new Date((Math.floor(v)-25569)*86400000).toISOString().slice(0,10);if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v))return v.slice(0,10);const m=String(v||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:'';}
function notify(msg,err=false){toastEl.textContent=msg;toastEl.className='visible'+(err?' error':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.className='',5500);}
async function api(action,params={},post=false){const url='/api/workspace?'+new URLSearchParams({action,...(!post?params:{})});const r=await fetch(url,{method:post?'POST':'GET',credentials:'same-origin',...(post?{headers:{'Content-Type':'application/json'},body:JSON.stringify(params)}:{})});const out=await r.json().catch(()=>({error:'Respons server tidak valid'}));if(!r.ok)throw new Error(out.error||`Server ${r.status}`);return out;}
function sheetPageSummary({page,size,total,rows}){
 const start=rows.length?(page-1)*size+1:0;
 const end=rows.length?start+rows.length-1:0;
 const visible=start===end?number(end):number(start)+'–'+number(end);
 return h('p',{class:'muted'},
   'Halaman '+number(page)+' dari '+number(Math.max(1,Math.ceil(total/size)))+' · ',
   h('strong',{},visible+' dari '+number(total)+' baris'));
}
function table(headers,rows,blank='—'){if(!rows.length)return div('empty','Belum ada data yang cocok.');return h('div',{class:'table-wrap',tabindex:0,'aria-label':'Tabel data, dapat digulir'},h('table',{class:'table'},h('thead',{},h('tr',{},headers.map(x=>h('th',{},x)))),h('tbody',{},rows.map(r=>h('tr',{},r.map(x=>h('td',{},isBlankData(x)?blank:displayData(x))))))));}
function panel(title,sub,...content){return div('panel',div('panel-header',div('',h('h2',{},title),sub?p(sub):null)),content);}
const kpi=(label,val,note,mark='')=>div('kpi',h('span',{class:'label'},label),h('div',{class:'number'},val),mark?h('span',{class:'mark'},mark):null,note?h('small',{},note):null);
function bars(entries,max,onSelect){
 return div('chart',entries.map(([name,value])=>{
   const content=[div('label',h('span',{},name),h('strong',{},value==null?'—':number(value))),
     h('progress',{max:Math.max(1,max),value:Number(value)||0,'aria-hidden':'true'})];
   return onSelect&&value!=null
     ?h('button',{type:'button',class:'btn bar-row report-chart-button',
       'aria-label':name+' · '+number(value)+' · Buka Data Klinik',onclick:()=>onSelect(name)},content)
     :div('bar-row',content);
 }));
}
function verticalBars(entries,onSelect){
 const max=Math.max(0,...entries.map(([,value])=>value??0));
 const min=Math.min(0,...entries.map(([,value])=>value??0));
 const span=max-min||1;
 const zero=min<0?6+118*max/span:124;
 const heightFor=value=>118*Math.abs(value??0)/span;
 const needsMarker=value=>heightFor(value)>0&&heightFor(value)<5;
 return div('',div('vertical-chart',entries.map(([label,value])=>{
   const height=heightFor(value);
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 56 124');
   svg.setAttribute('aria-hidden','true');
   const bar=document.createElementNS(svg.namespaceURI,'rect');
   for(const [key,attribute] of Object.entries({x:7,y:value<0?zero:zero-height,width:42,height,rx:Math.min(6,height/2)})){
     bar.setAttribute(key,attribute);
   }
   svg.append(bar);
   if(min<0){
     const baseline=document.createElementNS(svg.namespaceURI,'line');
     for(const [key,attribute] of Object.entries({x1:0,x2:56,y1:zero,y2:zero,stroke:'currentColor','stroke-opacity':0.35})){
       baseline.setAttribute(key,attribute);
     }
     svg.append(baseline);
   }
   if(needsMarker(value)){
     const marker=document.createElementNS(svg.namespaceURI,'circle');
     marker.setAttribute('cx','28');
     marker.setAttribute('cy',String(value<0?Math.min(121,zero+height):Math.max(3,zero-height-3)));
     marker.setAttribute('r','3');
     svg.append(marker);
   }
   const content=[h('strong',{},value==null?'—':number(value)),svg,h('span',{},label)];
   return onSelect&&value!=null
     ?h('button',{type:'button',class:'vertical-bar report-chart-button',
       'aria-label':label+' · '+number(value),onclick:()=>onSelect(label)},content)
     :div('vertical-bar',content);
 })),entries.some(([,value])=>needsMarker(value))?p('Titik menandai nilai positif dengan batang yang sangat pendek.','muted'):null);
}
const healthArt={dashboard:0,acquisition:1,pks:2,clinics:3,support:4,notes:5,sync:6,calendar:7,presentation:8,rekap:2,'linked-sheet':1,login:8};
function healthDoodle(page){
 const variant=healthArt[page]??([...page].reduce((sum,char)=>sum+char.codePointAt(0),0)%9);
 return h('span',{class:'health-doodle health-doodle-'+variant,'aria-hidden':'true'});
}
const printableViews=new Set(['dashboard','calendar','calendar-tasks','pks','rekap','notes','sync']);
function pdfButton(title,getReport){
 const button=btn('Ekspor PDF',async()=>{
   if(document.querySelector('#print-report'))return;
   button.disabled=true;
   try{
     const report=await getReport();
     if(!report||!button.isConnected||document.querySelector('#print-report'))return;
     const printed=div('print-report',h('h1',{},title),p('Diekspor '+dateText(today())+' · WIB','muted'),report.cloneNode(true));
     printed.id='print-report';
     printed.querySelectorAll('button').forEach(control=>{
       if(control.matches('.report-chart-button')){
         control.replaceWith(div(control.classList.contains('vertical-bar')?'vertical-bar':'bar-row',Array.from(control.childNodes)));
         return;
       }
       const keep=control.matches('.column-filter')||control.closest('td')&&/^\d[\d.,]*$/.test(control.textContent.trim());
       if(keep)control.replaceWith(control.textContent.trim().replace(/ [⌄▾]$/,''));
       else control.remove();
     });
     printed.querySelectorAll('iframe,form,.toolbar,.pager,.spotify-player,.daily-greeting,details,.health-doodle,.heading,.presentation-top,.dashboard-clock,.print-ignore').forEach(node=>node.remove());
     printed.querySelectorAll('th').forEach(header=>{
       if(header.textContent.trim().toLowerCase()!=='aksi')return;
       for(const row of header.closest('table').rows)row.cells[header.cellIndex]?.classList.add('print-ignore');
     });
     printed.querySelectorAll('table').forEach(grid=>{
       const columns=[...grid.tHead?.rows[0]?.cells||[]];
       if(columns.length<=9)return;
       const keyCount=columns[1]?.textContent==='Total di sheet'?2:1;
       const groups=[];
       for(let first=keyCount;first<columns.length;first+=9-keyCount){
         const indices=[...columns.keys()].filter(i=>i<keyCount||i>=first&&i<first+9-keyCount);
         groups.push(div('print-table-part',table(indices.map(i=>columns[i].textContent),
           [...grid.tBodies[0].rows].map(row=>indices.map(i=>row.cells[i]?.textContent||'')))));
       }
       grid.closest('.table-wrap').replaceWith(...groups);
     });
     const priorTitle=document.title;
     document.title=title;
     document.body.append(printed);
     const cleanup=()=>{printed.remove();document.title=priorTitle;};
     window.addEventListener('afterprint',cleanup,{once:true});
     try{window.print();}catch(error){window.removeEventListener('afterprint',cleanup);cleanup();throw error;}
   }catch(error){notify(error.message,true);}
   finally{button.disabled=false;}
 },'small');
 return button;
}
async function exportTableRows(action,params){
 const rows=[];
 let columns,more=true;
 for(let page=1;more;page++){
   const data=await readTable(action,{...params,page});
   if(action==='clinics'&&data.page!==page)throw new Error('Data terlalu besar untuk diekspor sekaligus. Persempit filter laporan.');
   columns??=data.columns;
   rows.push(...data.rows);
   more=action==='clinics'?page*data.size<data.total&&data.rows.length>0:data.more;
 }
 if(!rows.length)return div('empty','Tidak ada baris yang cocok dengan filter aktif.');
 const parts=[];
 for(let first=1;first<columns.length||first===1;first+=7){
   const indices=[0,...columns.slice(first,first+7).map((_,i)=>first+i)];
   parts.push(div('print-table-part',
     parts.length?h('h2',{},'Kolom '+(first+1)+'–'+Math.min(first+7,columns.length)):null,
     table(indices.map(index=>columns[index]),
       rows.map(({cells})=>indices.map(index=>cells[index]??'')))));
 }
 return div('',p(number(rows.length)+' baris sesuai filter aktif','muted'),parts);
}
const heading=(title,sub,...actions)=>div('heading workspace-heading'+(view==='dashboard'?' dashboard-heading':''),
 div('heading-copy',div('',h('div',{class:'eyebrow'},'PRIMAKU / WORKSPACE'),h('h1',{},title),p(sub,'muted'))),
 div('heading-end',healthDoodle(view==='folders'?(activeMenu()||'folders'):view),div('row',actions,
   printableViews.has(view)?pdfButton(title,()=>document.querySelector('#content')):null)));
function loading(){return div('loading',h('span',{class:'spinner'}),'  Memuat data Google…');}
function errorBox(e,retry){return div('notice error',p(e.message||String(e)),btn('Coba lagi',retry,'small'));}
function showModal(title,sub,form){modal.replaceChildren(div('modal-title',div('',h('h2',{},title),p(sub||'','muted')),btn('×',()=>modal.close(),'ghost')),form);modal.showModal();animatePage(modal);}
function submitForm(f,handler,label='Simpan'){let save=h('button',{type:'submit',class:'btn primary'},label);f.append(div('form-footer',btn('Batal',()=>modal.close()),save));f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await handler(formVals(f));modal.close();}catch(err){notify(err.message,true);}finally{save.disabled=false;}});return f;}
const menu=[
 ['dashboard','Dashboard','◈'],['acquisition','Akuisisi Task','▤'],
 ['support','CS Task','☑'],['notes','Personal Notes','✎'],['sync','Sync Center','↻'],['whatsapp','Inbox Qontak','↗']
];
const acquisitionPages=[['clinics','Data Klinik'],['pks','Monitoring PKS'],['pks-automation','Buat PKS']];
let folderItems=[],foldersLoaded=false;
let profile={name:'',photo:'',icons:{}},accountEmail='';
const defaultIcons={dashboard:'📊',acquisition:'📋',support:'🎧',notes:'📝',sync:'🔄',whatsapp:'💬'};

function openTask(id){
 currentFolder=id;
 return navigate('folders');
}
function activeMenu(){
 if(view==='spk-one-pp'||acquisitionPages.some(([id])=>id===view))return 'acquisition';
 if(view==='refund')return 'support';
 if(!['folders','linked-sheet'].includes(view))return view;
 let id=currentFolder;
 let parent=folderItems.find(i=>i.id===id)?.parent;
 while(parent&&parent!=='root'){
   id=parent;
   parent=folderItems.find(i=>i.id===id)?.parent;
 }
 return id;
}
function taskMenu(){
 const custom=folderItems.filter(i=>i.parent==='root'&&i.kind==='folder'&&!['acquisition','support'].includes(i.id));
 const fixedMenu=menu.filter(([id])=>!foldersLoaded||!['acquisition','support'].includes(id)||folderItems.some(item=>item.id===id));
 const entries=[...fixedMenu,...custom.map(i=>[i.id,i.name,'▱'])];
 let order=[];
 try{const saved=JSON.parse(localStorage.getItem('workspace-menu-order'));if(Array.isArray(saved))order=saved;}catch{}
 const rank=id=>order.includes(id)?order.indexOf(id):Infinity;
 return entries.sort((a,b)=>rank(a[0])-rank(b[0]));
}
function reorderMenu(){
 const order=taskMenu();
 const list=div('list');
 function paint(){
  list.replaceChildren(...order.map(([id,label],i)=>div('list-item',div('grow',label),
    ...[-1,1].map(step=>btn(step<0?'↑':'↓',()=>{
      [order[i],order[i+step]]=[order[i+step],order[i]];
      paint();
    },'small',{disabled:!order[i+step],'aria-label':(step<0?'Naikkan ':'Turunkan ')+label})))));
 }
 paint();
 showModal('Urutkan menu','Urutan disimpan di browser ini.',submitForm(h('form',{},list),async()=>{
   localStorage.setItem('workspace-menu-order',JSON.stringify(order.map(x=>x[0])));
   paintMenu();
 }));

}
function paintMenu(){
 const crumb=document.querySelector('.crumb strong');
 const label=taskMenu().find(([id])=>id===activeMenu())?.[1];
 if(crumb&&label)crumb.textContent=label;
 document.querySelector('#workspace-nav')?.replaceChildren(
   ...taskMenu().filter(([id])=>role==='admin'||id!=='whatsapp').map(([id,label])=>{
     const active=activeMenu()===id;
     const action={onclick:()=>['dashboard','notes','sync','whatsapp'].includes(id)?navigate(id):openTask(id)};
     return h('button',{class:'nav-btn'+(active?' active':''),'aria-current':active?'page':null,...action},
       h('span',{class:'nav-icon','aria-hidden':'true'},profile.icons[id]||defaultIcons[id]||'📁'),label);
   }),
   ...(role==='admin'?[
     btn('Urutkan menu',reorderMenu,'small'),
     h('button',{class:'nav-btn',onclick:addTaskMenu},h('span',{class:'nav-icon','aria-hidden':'true'},'+'),'Tambah menu task')
   ]:[])
 );
}
function addTaskMenu(){
 const name=input('name','Contoh: Pelatihan');
 name.required=true;
 name.maxLength=160;
 showModal('Tambah menu task','Menu baru muncul di sidebar.',submitForm(h('form',{},field('Nama menu',name)),async values=>{
   const created=await api('folder-add',{name:values.name,parent:'root',kind:'folder'},true);
   folderItems.push({id:created.id,name:values.name.trim(),parent:'root',kind:'folder'});
   await openTask(created.id);
 }));
}
async function encodeAvatar(file){
 if(!['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(file.type)||file.size>8000000){
   throw Error('Pilih foto JPG, PNG, WebP, GIF, atau AVIF maksimal 8 MB.');
 }
 const image=await createImageBitmap(file);
 try{
   const canvas=document.createElement('canvas');
   canvas.width=canvas.height=128;
   const ctx=canvas.getContext('2d');
   const side=Math.min(image.width,image.height);
   ctx.fillStyle='#eef5fc';
   ctx.fillRect(0,0,128,128);
   ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,128,128);
   return canvas.toDataURL('image/jpeg',.78);
 }finally{image.close();}
}
let preferredTheme;
try{preferredTheme=localStorage.getItem('workspace-theme');}catch{}
const systemTheme=matchMedia('(prefers-color-scheme: dark)');
const darkTheme=()=>preferredTheme?preferredTheme==='dark':systemTheme.matches;
function applyTheme(){
 const dark=darkTheme();
 document.documentElement.dataset.theme=dark?'dark':'light';
 document.querySelectorAll('[data-theme-toggle]').forEach(control=>{
   control.textContent=dark?'☀️':'🌙';
   control.setAttribute('aria-label',dark?'Aktifkan tema terang':'Aktifkan tema gelap');
   control.setAttribute('title',control.getAttribute('aria-label'));
 });
}
function themeControl(){
 const control=btn('',()=>{
   preferredTheme=darkTheme()?'light':'dark';
   try{localStorage.setItem('workspace-theme',preferredTheme);}catch{}
   applyTheme();
 },'small theme-toggle',{'data-theme-toggle':'true'});
 control.textContent=darkTheme()?'☀️':'🌙';
 control.setAttribute('aria-label',darkTheme()?'Aktifkan tema terang':'Aktifkan tema gelap');
 control.title=control.getAttribute('aria-label');
 return control;
}
applyTheme();
systemTheme.addEventListener('change',applyTheme);
function profileControl(){
 const name=profile.name||accountEmail.split('@')[0]||'Admin';
 return btn(div('account',
   profile.photo?h('img',{class:'avatar profile-photo',src:profile.photo,alt:''}):div('avatar',name.slice(0,1).toUpperCase()),
   div('',h('strong',{},name),h('small',{},accountEmail))
 ),editProfile,'small ghost',{'aria-label':'Pengaturan profil'});
}
async function editProfile(){
 const control=document.querySelector('#profile-control');
 if(!control||control.dataset.loading)return;
 control.dataset.loading='true';
 try{
   profile=await api('profile');
   const name=input('name','Nama tampilan',profile.name);
   name.maxLength=80;
   const file=h('input',{type:'file',accept:'image/jpeg,image/png,image/webp,image/gif,image/avif'});
   const clear=h('input',{type:'checkbox',name:'clear'});
   const menus=taskMenu();
   const emojiFields=menus.map(([id,label])=>{
     const emoji=input('icon-'+id,defaultIcons[id]||'📁',profile.icons[id]||'');
     emoji.maxLength=32;
     emoji.setAttribute('aria-label','Emoji '+label);
     return field(label,emoji);
   });
   const form=h('form',{},field('Nama tampilan',name),field('Foto profil',file),
     profile.photo?h('label',{},clear,' Hapus foto profil'):null,
     h('h3',{class:'profile-section'},'Emoji menu'),div('form-grid',emojiFields));
   showModal('Pengaturan profil','Gunakan satu emoji per menu. Kosongkan untuk memakai emoji bawaan.',
     submitForm(form,async values=>{
       const icons={...profile.icons};
       for(const [id] of menus){
         const emoji=values['icon-'+id].trim();
         if(emoji)icons[id]=emoji;
         else delete icons[id];
       }
       const photo=file.files[0]?await encodeAvatar(file.files[0]):clear.checked?'':profile.photo;
       profile=await api('profile',{name:values.name,photo,icons},true);
       document.querySelector('#profile-control')?.replaceChildren(profileControl());
       paintMenu();
       notify('Profil disimpan.');
     }));
 }catch(error){notify(error.message,true);}
 finally{delete control.dataset.loading;}
}
let menuPresentation=false;
const presentationColumns=new Map();
let acquisitionPresentationPeriod='';
function toggleMenuPresentation(){
 menuPresentation=!menuPresentation;
 return navigate(view,false);
}
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&menuPresentation&&!modal.open&&!event.defaultPrevented)void toggleMenuPresentation();
});
function presentationSummary(title,rows,labelOf){
 const counts=new Map();
 for(const row of rows){
   const label=labelOf(row)||'Belum diisi';
   counts.set(label,(counts.get(label)||0)+1);
 }
 const groups=[...counts].sort((a,b)=>b[1]-a[1]);
 const entries=groups.slice(0,12);
 if(groups.length>12)entries.push(['Kategori lain',groups.slice(12).reduce((sum,[,count])=>sum+count,0)]);
 return panel(title,number(rows.length)+' catatan',
   entries.length?verticalBars(entries):div('empty','Belum ada data untuk ditampilkan.'));
}
function menuPresentationSummary(page,data){
 if(page==='folders'&&currentFolder!=='acquisition'){
   const items=data.items.filter(item=>item.parent===currentFolder);
   return presentationSummary('Isi menu',items,item=>item.kind==='folder'?'Subfolder':
     /docs\.google\.com\/spreadsheets\//.test(item.url)?'Google Sheets':'File dan tautan');
 }
 if(page==='pks')return presentationSummary('Status pengembalian PKS',
   filterByDate(data.rows,getDates('pks'),row=>row.submitted),row=>row.status);
 if(page==='calendar-tasks')return presentationSummary('Task aktif per daftar',data.rows,row=>row.list);
 if(page==='calendar')return presentationSummary('Agenda per tanggal',data.rows,
   row=>row.start?dateText(row.start.includes('T')?localCalendarDay(row.start):row.start):'');
 if(page==='notes'&&!data.error)return presentationSummary('Catatan per tanggal',
   filterByDate(data.rows,getDates('notes'),row=>row[0]),row=>dateText(localCalendarDay(row[0])));
 if(page==='sync')return presentationSummary('Status sinkronisasi',
   filterByDate(data.logs,getDates('sync'),row=>row[0]),row=>row[2]);
 if(page==='rekap')return presentationSummary('Dokumen per tanggal',
   filterByDate(data.rows,getDates('rekap'),row=>row.date),row=>String(row.date||''));
 return null;
}
function localCalendarDay(value){
 const date=new Date(value);
 return Number.isFinite(+date)?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(date):'';
}
let presentationRefresh=0;
setInterval(()=>{
 if(!menuPresentation||document.hidden||modal.open||document.querySelector('#print-report')||
   document.activeElement?.matches('input,select,textarea,button')||Date.now()-presentationRefresh<60000)return;
 const content=document.querySelector('#content');
 if(content&&!content.querySelector('.loading'))void navigate(view,false);
},15000);
function workWindow(day=today()){
 return {start:Date.parse(day+'T09:00:00+07:00'),end:Date.parse(day+'T17:00:00+07:00')};
}
function updateAfterHours(){
 const banner=document.querySelector('#after-hours');
 if(!banner)return;
 const now=Date.now(),{start,end}=workWindow();
 const message=now<start?'Kopinya dulu, kerja mulai jam 09.00 ☕':
   now>=end?'Kerja mulu, istirahatnya kapan? Sheet-nya masih ada besok 😄':'';
 banner.hidden=!message;
 if(banner.textContent!==message)banner.textContent=message;
}
const reminderState={meetings:[],tasks:[],errors:[],loaded:false};
let reminderRequest;
let reminderBody;
const reminderAccess=()=>role==='admin'&&!demo&&accountEmail==='andrian.wicaksono@primaku.com';
const reminderKey=kind=>'mw-reminders:'+accountEmail+':'+kind;
function remindOnce(key,title,message){
 const storageKey=reminderKey('delivered');
 const now=Date.now();
 let shown={};
 try{shown=JSON.parse(localStorage.getItem(storageKey)||'{}')||{};}catch{}
 if(now-Number(shown[key])<86400000)return;
 let delivered=!document.hidden;
 if(delivered)notify(title+' · '+message);
 if(typeof Notification!=='undefined'&&Notification.permission==='granted'&&
   localStorage.getItem(reminderKey('desktop'))==='yes'){
   try{
     const notification=new Notification(title,{body:message,tag:key});
     notification.onclick=()=>{window.focus();notification.close();};
     delivered=true;
   }catch{}
 }
 if(delivered){
   const recent=Object.entries(shown).filter(([,time])=>now-time<86400000);
   try{localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries([...recent,[key,now]])));}catch{}
 }
 return delivered;
}
function desktopReminderControl(){
 if(typeof Notification==='undefined')return p('Notifikasi desktop tidak tersedia di browser ini.','muted');
 if(Notification.permission==='denied')return p('Notifikasi desktop diblokir oleh pengaturan browser.','muted');
 const enabled=Notification.permission==='granted'&&localStorage.getItem(reminderKey('desktop'))==='yes';
 return btn(enabled?'Matikan notifikasi desktop':'Aktifkan notifikasi desktop',async()=>{
   try{
     if(enabled)localStorage.removeItem(reminderKey('desktop'));
     else if(await Notification.requestPermission()==='granted'){
       localStorage.setItem(reminderKey('desktop'),'yes');
       notify('Notifikasi desktop aktif.');
     }
     paintReminders();
   }catch(error){notify(error.message,true);}
 },'small');
}
let reminderAudio;
async function playReminderSound(){
 const Audio=window.AudioContext||window.webkitAudioContext;
 if(!Audio)throw new Error('Browser ini belum mendukung suara pengingat.');
 reminderAudio??=new Audio();
 await reminderAudio.resume();
 const at=reminderAudio.currentTime;
 for(const [offset,frequency] of [[0,660],[0.13,880]]){
   const note=reminderAudio.createOscillator();
   const volume=reminderAudio.createGain();
   note.frequency.value=frequency;
   note.connect(volume).connect(reminderAudio.destination);
   volume.gain.setValueAtTime(0.13,at+offset);
   volume.gain.exponentialRampToValueAtTime(0.001,at+offset+0.18);
   note.start(at+offset);
   note.stop(at+offset+0.18);
 }
}
async function removeTaskPush(){
 const registration=await navigator.serviceWorker?.getRegistration();
 const subscription=await registration?.pushManager?.getSubscription();
 if(subscription){
   await subscription.unsubscribe();
   await api('task-push',{endpoint:subscription.endpoint,enabled:false},true).catch(()=>{});
 }
 localStorage.removeItem(reminderKey('task-push'));
}
function taskPushControl(){
 if(!('PushManager' in window)||!navigator.serviceWorker||typeof Notification==='undefined')return null;
 const enabled=localStorage.getItem(reminderKey('task-push'))==='yes';
 return btn(enabled?'Matikan push task':'Aktifkan push task',async event=>{
   const button=event.currentTarget;
   button.disabled=true;
   try{
     if(enabled){
       await removeTaskPush();
       notify('Push task dimatikan pada perangkat ini.');
     }else{
       if(await Notification.requestPermission()!=='granted')throw new Error('Izinkan notifikasi di pengaturan browser.');
       const {publicKey}=await api('task-push');
       if(!publicKey)throw new Error('Push terjadwal belum aktif di server. Gunakan notifikasi desktop saat Workspace terbuka.');
       const registration=await navigator.serviceWorker.getRegistration();
       if(!registration?.active)throw new Error('Muat ulang Workspace untuk menyiapkan push.');
       const previous=await registration.pushManager.getSubscription();
       const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0));
       const previousKey=previous?.options.applicationServerKey;
       const matches=previousKey&&new Uint8Array(previousKey).every((byte,index)=>byte===key[index]);
       if(previous&&!matches)await removeTaskPush();
       const subscription=matches?previous:await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
       try{
         await api('task-push',{endpoint:subscription.endpoint,enabled:true},true);
       }catch(error){
         await subscription.unsubscribe().catch(()=>{});
         throw error;
       }
       localStorage.setItem(reminderKey('task-push'),'yes');
       notify('Push task aktif pada perangkat ini.');
     }
     paintReminders();
   }catch(error){notify(error.message,true);}
   finally{button.disabled=false;}
 },'small');
}
function paintReminders(){
 const {meetings,tasks,errors,loaded}=reminderState;
 const button=document.querySelector('#workspace-reminders');
 const count=meetings.length+tasks.length;
 if(button)button.textContent=count?'🔔 Notifikasi ('+number(count)+')':'🔔 Notifikasi';
 if(!reminderBody?.isConnected)return;
 const time=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'});
 const taskLabel=task=>!task.due?'Tanpa tanggal':task.due<today()?'Lewat tanggal · '+dateText(task.due):'Hari ini';
 reminderBody.replaceChildren(...[div('toolbar',desktopReminderControl(),taskPushControl(),btn('Uji suara',()=>playReminderSound().catch(error=>notify(error.message,true)),'small')),
   p('Pengingat task pukul 09.00 dan 17.00 WIB. Suara push mengikuti pengaturan perangkat.','muted'),
   ...errors.map(message=>p(message,'muted')),
   !loaded?loading():null,
   loaded?panel('Agenda dalam 10 menit',null,meetings.length?div('list',meetings.map(event=>div('list-item',
     div('grow',h('strong',{},event.title),p(time.format(new Date(event.start))+' WIB','muted')),
     meetButton(event),event.url?link('Buka agenda ↗',event.url,'btn small'):null
   ))):p('Tidak ada agenda yang segera mulai.','muted')):null,
   loaded?panel('Task belum selesai',null,tasks.length?div('list',tasks.map(task=>div('list-item',
     div('grow',h('strong',{},task.title),p(task.list+' · '+taskLabel(task),'muted'))
   ))):p('Tidak ada task hari ini, yang terlambat, atau tanpa tanggal.','muted'),
     h('a',{class:'btn small',href:'https://calendar.google.com/calendar/u/0/r/tasks',target:'_blank',rel:'noopener noreferrer'},'Buka Google Tasks ↗')):null].filter(Boolean));
}
function showReminders(){
 reminderBody=div('reminder-list');
 showModal('Notifikasi Workspace','Pengingat dari Google Calendar dan Google Tasks.',reminderBody);
 paintReminders();
 void refreshReminders();
}
function refreshReminders(){
 if(!reminderAccess()||menuPresentation||view==='presentation')return;
 if(reminderRequest)return reminderRequest;
 const day=today();
 reminderRequest=Promise.allSettled([
   api('calendar',{day,to:plusDays(day,1)}),
   api('calendar-tasks',{from:day,to:day,pending:'1'})
 ]).then(([calendar,tasks])=>{
   if(!reminderAccess()||menuPresentation||view==='presentation')return;
   const now=Date.now();
   reminderState.errors=[];
   reminderState.loaded=true;
   if(calendar.status==='fulfilled'){
     reminderState.meetings=calendar.value.rows.filter(event=>{
       const start=event.start?.includes('T')?Date.parse(event.start):NaN;
       return start>now&&start<=now+600000;
     });
     for(const event of reminderState.meetings){
       const minutes=Math.ceil((Date.parse(event.start)-now)/60000);
       remindOnce('meeting:'+event.id+':'+event.start,'Agenda mulai dalam '+minutes+' menit',event.title);
     }
   }else{
     reminderState.meetings=[];
     reminderState.errors.push('Agenda Google Calendar belum bisa diperiksa.');
   }
   if(tasks.status==='fulfilled'){
     reminderState.tasks=tasks.value.rows.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
     const hour=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',hourCycle:'h23'}).format(now);
     const pushEnabled=typeof Notification!=='undefined'&&Notification.permission==='granted'&&localStorage.getItem(reminderKey('task-push'))==='yes';
     if(reminderState.tasks.length&&!pushEnabled&&['09','17'].includes(hour)){
       const shown=remindOnce('pending-tasks:'+day+':'+hour,'Task belum selesai',number(reminderState.tasks.length)+' task perlu dicek');
       if(shown&&!document.hidden&&reminderAudio?.state==='running')void playReminderSound().catch(()=>{});
     }
   }else{
     reminderState.tasks=[];
     reminderState.errors.push('Google Tasks belum bisa diperiksa.');
   }
   paintReminders();
 }).finally(()=>{reminderRequest=null;});
 return reminderRequest;
}
setInterval(refreshReminders,45000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshReminders();});
function shell(){app.replaceChildren(div('shell'+(menuPresentation?' menu-presentation':''),h('aside',{class:'sidebar'},div('brand',div('brand-icon','MW'),h('strong',{},'MY WORKSPACE')),div('',div('nav-label','WORKSPACE'),h('nav',{class:'nav',id:'workspace-nav','aria-label':'Menu utama'})),div('side-bottom',h('span',{class:'badge'},role==='guest'?'GUEST · HANYA LIHAT':'ADMIN • PRIVATE'),p('Asia/Jakarta · WIB','muted'))),h('main',{class:'main'},h('header',{class:'topbar'},div('crumb',p('Personal workspace','muted'),h('strong',{},taskMenu().find(x=>x[0]===activeMenu())?.[1]||(view==='calendar'?'Google Calendar':'Workspace'))),div('top-actions',themeControl(),btn('↻ Refresh',()=>navigate(view),'small'),
 btn(menuPresentation?'Keluar presentasi':'Presentasikan menu ini',toggleMenuPresentation,'small'),
 btn('Mode meeting',()=>navigate('presentation'),'small'),
 reminderAccess()&&!menuPresentation?btn('🔔 Notifikasi',showReminders,'small',{id:'workspace-reminders'}):null,
 menuPresentation||role!=='admin'?null:btn('Guest link',guestLink,'small'),
 h('div',{id:'profile-control'},menuPresentation||role!=='admin'?null:profileControl()),menuPresentation?null:btn('Keluar',logout,'small ghost'))),menuPresentation?null:h('div',{id:'after-hours',class:'notice after-hours print-ignore',role:'status',hidden:true}),h('section',{class:'content',id:'content'},loading()))));paintMenu();updateAfterHours();paintReminders();if(!reminderState.loaded)void refreshReminders();}
async function logout(){try{if(reminderAccess())await removeTaskPush().catch(()=>{});await api('logout',{},true);location.href='/';}catch(e){notify(e.message,true);}}
function guestLink(){
 const options=[{value:'presentation',label:'Ringkasan anonim · Mode meeting'}];
 if(canEditSheets())options.unshift({value:'workspace',label:'Workspace · Semua menu baca saja'});
 const scope=select('scope',options,options[0].value);
 scope.setAttribute('aria-label','Cakupan akses tamu');
 const create=h('button',{type:'submit',class:'btn primary'},'Buat Guest Link');
 const output=div('');
 const form=h('form',{},field('Cakupan akses',scope),div('form-footer',create),output);
 form.addEventListener('submit',async event=>{
   event.preventDefault();
   create.disabled=true;
   try{
     const share=await api('guest-link',{scope:scope.value},true);
     if(!form.isConnected)return;
     const url=input('guest','',share.url);
     url.readOnly=true;
     url.classList.add('copyfield');
     url.setAttribute('aria-label','Guest Link');
     output.replaceChildren(p('Link berlaku 2 jam sejak dibuat. Siapa pun yang menerima link dapat membukanya selama aktif.','muted'),
       div('toolbar',url,btn('Salin link',async()=>{
         try{await navigator.clipboard.writeText(share.url);notify('Link guest disalin.');}
         catch{url.select();notify('Salin link yang dipilih secara manual.');}
       },'small')));
   }catch(error){notify(error.message,true);}
   finally{create.disabled=false;}
 });
 scope.addEventListener('change',()=>output.replaceChildren());
 showModal('Bagikan akses tamu','Workspace mencakup data kerja, agenda, dan Personal Notes. Riwayat refund hanya menampilkan ringkasan.',form);
}

function login(message=''){app.replaceChildren(div('login',div('login-card',div('login-art',div('brand-icon','MW'),healthDoodle('login')),div('',h('div',{class:'eyebrow'},'MY SISTEM GUEH'),h('h1',{},'MY WORKSPACE'),p('Aplikasi ini dibuat karena saya ribet kalo pake sheet.','muted')),message?div('notice error',message):null,h('a',{class:'btn primary',href:'/api/workspace?action=login'},'Masuk dengan Google'),div('rule',h('h3',{},'Akses terbatas'),p('Tamu menggunakan link presentasi dari admin.','muted')))));}
const viewDates=new Map();
let pksPeriodDay='';
const getDates=key=>viewDates.get(key)||{};
const plusDays=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
function dateControls(range,apply,columns=[]){
 const from=input('from','',range.from||'','date'),to=input('to','',range.to||'','date');
 from.setAttribute('aria-label','Tanggal mulai');
 to.setAttribute('aria-label','Tanggal akhir');
 const column=columns.length?select('dateColumn',columns,String(range.dateColumn??columns[0].value)):null;
 if(column)column.setAttribute('aria-label','Kolom tanggal');
 const form=h('form',{class:'toolbar date-controls'},column?field('Kolom tanggal',column):null,
   field('Mulai',from),field('Sampai',to),h('button',{class:'btn small',type:'submit'},'Terapkan tanggal'),
   range.from||range.to?btn('Reset tanggal',()=>apply({}),'small ghost'):null);
 form.addEventListener('submit',event=>{
   event.preventDefault();
   if(from.value&&to.value&&from.value>to.value){notify('Tanggal mulai harus sebelum tanggal akhir.',true);return;}
   apply({from:from.value,to:to.value,...(column?{dateColumn:column.value}:{})});
 });
 return form;
}
function filterByDate(rows,range,value){
 if(!range.from&&!range.to)return rows;
 return rows.filter(row=>{
   const raw=value(row);
   const date=typeof raw==='string'&&raw.includes('T')&&Number.isFinite(Date.parse(raw))?
     new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(raw)):iso(raw);
   return date&&(!range.from||date>=range.from)&&(!range.to||date<=range.to);
 });
}
function localDateControls(key){
 return dateControls(getDates(key),range=>{viewDates.set(key,range);navigate(key);});
}
function calendarDates(){
 const range=getDates('calendar');
 return {day:range.from||range.to||today(),to:range.to||plusDays(range.from||today(),6)};
}
function taskDates(){
 const range=getDates('calendar-tasks');
 return {from:range.from||range.to||today(),to:range.to||range.from||today()};
}
function dashboardDates(){
 const range=getDates('dashboard');
 return {from:range.from||range.to||today(),to:range.to||range.from||today()};
}
function openDaySource(key){
 viewDates.set(key,dashboardDates());
 return navigate(key);
}
function openPksWeek(weekly,signed){
 clinicState={q:'',status:signed?'Sign PKS':'Sent PKS',page:1,
   from:weekly.start,to:weekly.end,weekly:'1'};
 tableFilters.delete('clinics');
 return navigate('clinics');
}
function openAcquisitionMetric(metric,period){
 clinicState={q:'',status:'',page:1,metric,
   from:period?.start||'',to:period?.end||''};
 tableFilters.delete('clinics');
 return navigate('clinics');
}
function clickableKpi(card,action){
 return action?h('button',{class:'kpi-drill',type:'button',onclick:action},card):card;
}
const workspaceViews=new Set(['dashboard','folders','linked-sheet','clinics','calendar-tasks','pks','rekap','calendar','notes','sync','refund','pks-automation','spk-one-pp','whatsapp','presentation']);
function recordWorkspaceView(next){
 if((role!=='admin'&&guestScope!=='workspace')||!workspaceViews.has(next))return;
 const route={page:next,account:accountEmail};
 if(next==='folders'||next==='linked-sheet')route.folder=currentFolder;
 if(next==='linked-sheet')route.source=sourceView;
 if(next==='clinics')route.clinics=clinicState;
 if(['calendar','calendar-tasks'].includes(next))route.range=getDates(next);
 const key=JSON.stringify([next,route.folder,route.source?.item.id,route.source?.gid]);
 const previous=history.state?.workspace;
 const state={workspace:{...route,key}};
 if(!previous||previous.account!==accountEmail||previous.key===key)history.replaceState(state,'');
 else history.pushState(state,'');
}
function restoreWorkspaceView(state){
 const route=state?.workspace;
 if(route?.account!==accountEmail||!workspaceViews.has(route.page))return navigate('dashboard',false);
 if(route.folder)currentFolder=route.folder;
 if(route.source)sourceView=route.source;
 if(route.clinics)clinicState=route.clinics;
 if(route.range)viewDates.set(route.page,route.range);
 if(modal.open)modal.close();
 return navigate(route.page,false);
}
window.addEventListener('popstate',event=>{
 if(role==='admin'||guestScope==='workspace')void restoreWorkspaceView(event.state);
});
async function navigate(next,record=true){if(record)recordWorkspaceView(next);view=next;const seq=++requestId;if(role==='guest'&&['pks-automation','spk-one-pp','whatsapp'].includes(next))return navigate('dashboard');if(next==='presentation'||(role==='guest'&&guestScope!=='workspace')){menuPresentation=false;app.replaceChildren(div('presentation',loading()));try{const s=await api('presentation');if(seq===requestId){renderPresentation(s);animatePage(app.firstElementChild);}}catch(e){if(seq===requestId)app.replaceChildren(div('presentation',errorBox(e,()=>navigate('presentation')),btn('Kembali',()=>role==='admin'||guestScope==='workspace'?navigate('dashboard'):logout())));}return;}shell();const el=document.querySelector('#content');try{let data;switch(next){case'folders':data=await api('folders');if(seq===requestId){folderItems=data.items||[];foldersLoaded=true;paintMenu();}break;case'dashboard':{const [work,calendar,googleTasks]=await Promise.all([api('overview',pksPeriodDay?{periodDay:pksPeriodDay}:{}).catch(error=>({error})),api('calendar',{day:dashboardDates().from,to:dashboardDates().to}).catch(error=>({error})),api('calendar-tasks',{...dashboardDates(),completed:'1'}).catch(error=>({error}))]);data={...work,calendar,googleTasks};break;}case'linked-sheet':data=await readLinkedSheet(sourceView);break;case'clinics':data=await readTable('clinics',{...clinicState,...filterParams('clinics')});break;case'pks':data=await api('pks');pksCache=data.rows;break;case'rekap':data=await api('rekap');break;case'calendar':{const {day,to}=calendarDates();const [events,tasks]=await Promise.all([api('calendar',{day,to}),api('calendar-tasks',{from:day,to}).catch(error=>({error}))]);data={...events,tasks};break;}case'calendar-tasks':data=await api('calendar-tasks',taskDates());break;case'notes':data=await api('notes').catch(error=>({error}));break;case'sync':data=await api('logs');break;case'whatsapp':data=await api('qontak-inbox');break;case'refund':{if(role==='guest'){data=await api('guest-refund-history');break;}const [status,storage]=await Promise.all([api('refund-status'),api('refund-history').catch(error=>({error}))]);data={...status,storage};break;}}if(seq!==requestId)return;const render={dashboard:renderDashboard,folders:renderFolders,'linked-sheet':renderSource,clinics:renderClinics,pks:renderPks,rekap:renderRekap,calendar:renderCalendar,'calendar-tasks':renderTaskRange,notes:renderNotes,sync:renderSync,whatsapp:renderQontakInbox,refund:role==='guest'?renderGuestRefund:renderRefund,'pks-automation':renderPksAutomation,'spk-one-pp':renderSpkOnePP}[next];el.replaceChildren(...(demo?[div('notice','PREVIEW LOKAL — DATA SINTETIS, READ-ONLY. Bukan data PrimaKu.')]:[]),...(acquisitionPages.some(([id])=>id===next)?[btn('← Akuisisi Task',()=>openTask('acquisition'),'small')]:[]),...render(data).filter(item=>item!=null));if(menuPresentation){
 const summary=menuPresentationSummary(next,data);
 if(summary)el.querySelector('.heading')?.after(summary);
 presentationRefresh=Date.now();
 }animatePage(el);}catch(e){if(seq===requestId)el.replaceChildren(heading('Tidak dapat memuat','Periksa akses Google atau koneksi.'),errorBox(e,()=>navigate(next)));}}
let currentFolder='root';
const tableFilters=new Map();
const sourceFilterKey=(item,gid)=>'sheet:'+item.id+':'+(gid??'default');
const activeFilters=key=>tableFilters.get(key)||[];
function filterParams(key){
 const filters=activeFilters(key);
 return filters.length?{filters}:{};
}
function readTable(action,params){
 return api(action,params,Boolean(params.filters?.length));
}
const filterOperators=[
 ['contains','Berisi'],['equals','Sama dengan'],['not-equals','Tidak sama dengan'],
 ['blank','Kosong'],['not-blank','Tidak kosong']
];
function filterColumns(columns,key,reload,loadChoices){
 const filters=activeFilters(key);
 return columns.map((label,column)=>{
   const current=filters.find(filter=>filter.column===column);
   return btn(label+(current?' ▾':' ⌄'),()=>{
     const operator=select('operator',filterOperators.map(([value,label])=>({value,label})),current?.operator||'equals');
     operator.setAttribute('aria-label','Kondisi filter');
     const normalize=value=>value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
     const initial=current?.values??(current?.value?[current.value]:[]);
     const selected=new Map(initial.map(value=>[normalize(value),value]));
     const selectedValues=div('row');
     const query=input('choice-query','Cari nilai dari sheet','','search');
     query.setAttribute('aria-label','Cari nilai dari sheet');
     query.maxLength=250;
     const choices=div('filter-value-list');
     const more=div('');
     const value=input('value','Masukkan nilai sendiri');
     value.maxLength=250;
     value.setAttribute('aria-label','Nilai filter tambahan');
     const picker=div('filter-choices',selectedValues,query,choices,more,
       div('toolbar',value,btn('Tambah nilai',addManual,'small')));
     let options=[],revision=0,timer;
     function paint(){
       selectedValues.replaceChildren(...[...selected].map(([key,label])=>
         btn(label+' ×',()=>{selected.delete(key);paint();},'small',{'aria-label':'Hapus nilai '+label})));
       choices.replaceChildren(...options.map(label=>{
         const key=normalize(label);
         const check=h('input',{type:'checkbox',checked:selected.has(key)});
         check.addEventListener('change',()=>{
           if(check.checked)selected.set(key,label);else selected.delete(key);
           paint();
           [...choices.querySelectorAll('input')].find(node=>node.value===key)?.focus();
         });
         check.value=key;
         return h('label',{},check,label);
       }));
     }
     function addManual(){
       const label=value.value.trim();
       if(label)selected.set(normalize(label),label);
       value.value='';
       paint();
     }
     value.addEventListener('keydown',event=>{
       if(event.key==='Enter'&&value.value.trim()){
         event.preventDefault();
         addManual();
       }
     });
     query.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});
     async function load(offset=0){
       const request=++revision;
       more.replaceChildren(p('Memuat pilihan…','muted'));
       try{
         const result=await loadChoices(column,{choiceQ:query.value,choiceOffset:String(offset)});
         if(request!==revision)return;
         options=offset?[...options,...result.options]:result.options;
         paint();
         more.replaceChildren(...(result.more?[btn('Muat pilihan berikutnya',()=>load(options.length),'small')]:
           options.length?[]:[p('Tidak ada nilai yang cocok.','muted')]));
       }catch{
         if(request===revision)more.replaceChildren(p('Pilihan gagal dimuat. Kamu bisa menambahkan nilai sendiri.','muted'));
       }
     }
     query.addEventListener('input',()=>{
       revision++;
       options=[];
       paint();
       clearTimeout(timer);
       timer=setTimeout(load,250);
     });
     const takesValue=()=>!['blank','not-blank'].includes(operator.value);
     const update=()=>{picker.hidden=!takesValue();};
     operator.addEventListener('change',update);update();
     const replace=filter=>{
       const remaining=filters.filter(f=>f.column!==column);
       tableFilters.set(key,filter?[...remaining,filter]:remaining);
       reload();
     };
     const form=h('form',{},field('Kondisi',operator),picker,current?btn('Hapus filter kolom',()=>{
       modal.close();replace(null);
     },'small'):null);
     showModal('Filter '+label,'Pilih beberapa nilai dalam kolom ini. Filter dari kolom lain tetap berlaku.',
       submitForm(form,()=>{
         if(takesValue()&&value.value.trim())addManual();
         if(takesValue()&&!selected.size)throw new Error('Pilih atau tambahkan minimal satu nilai.');
         replace({column,operator:operator.value,values:takesValue()?[...selected.values()]:[]});
       },'Terapkan'));
     paint();
     void load();

   },'column-filter'+(current?' filtered':''),{'aria-label':'Filter '+label,'aria-pressed':Boolean(current)});
 });
}
function resetFilters(key,reload){
 return activeFilters(key).length?btn('Hapus semua filter',()=>{
   tableFilters.delete(key);reload();
 },'small'):null;
}
let sourceView;
function readLinkedSheet({item,page,gid,q,participation}){
 const key=sourceFilterKey(item,gid);
 const chartColumn=presentationColumns.get(key);
 return readTable('linked-sheet',{id:item.id,page,
   ...(menuPresentation?{chartColumn:chartColumn??'auto'}:{}),
   ...(participation?{participation}:{}),...(q?{q}:{}),...(gid==null?{}:{gid}),
   ...filterParams(key),...getDates(key)});
}
function showSource(item,page=1,gid,q='',participation=''){
 sourceView={item,page,gid,q,participation};
 return navigate('linked-sheet');
}
const canEditSheets=()=>role==='admin'&&!demo&&!menuPresentation&&accountEmail==='andrian.wicaksono@primaku.com';
const sheetDuplicateKeys=new Map();
function sheetDuplicateNotice(target,columns,count,refresh,initialQuery=''){
 if(!columns.length)return null;
 const id=JSON.stringify(target);
 const selection=sheetDuplicateKeys.get(id)||'auto';
 const notice=div('row',p(count?number(count)+' kelompok duplikat terdeteksi.':'Tidak ada duplikat pada pemeriksaan otomatis.','muted'));
 if(!canEditSheets())return notice;
 let query=initialQuery;
 const open=()=>{
   const choices=select('duplicates-key',[
     {value:'auto',label:'Otomatis'},
     {value:'exact',label:'Semua kolom'},
     ...columns.map((label,i)=>({value:String(i),label:label+' · kolom '+(i+1)}))
   ],sheetDuplicateKeys.get(id)||'auto');
   const results=div('');
   const search=input('duplicate-search','Cari nama klinik, ClinicCode, atau nomor baris',query,'search');
   search.setAttribute('aria-label','Cari kelompok duplikat');
   search.maxLength=150;
   const searchForm=h('form',{class:'toolbar'},div('search',search),h('button',{type:'submit',class:'btn primary'},'Cari'));
   let request=0;
   const list=async(page=1)=>{
     const revision=++request;
     results.replaceChildren(loading());
     const selection=choices.value;
     try{
       const data=await api('sheet-duplicates',{...target,selection,page,q:query},true);
       if(revision!==request)return;
       sheetDuplicateKeys.set(id,selection);
       if(!query)notice.firstChild.textContent=data.total?number(data.total)+' kelompok duplikat terdeteksi.':'Tidak ada duplikat pada pemeriksaan ini.';
       const key=data.key.map(i=>data.columns[i]).join(' + ')||'semua kolom';
       results.replaceChildren(p(number(data.total)+' kelompok ditemukan berdasarkan '+key+'.','muted'),
         ...data.groups.map(({label,rows,possible})=>{
           const options=rows.map(row=>({value:String(row),label:'Baris '+row}));
           const keep=select('keep',options,String(rows[0]));
           const merge=select('merge',options,String(rows[1]));
           const feedback=h('div',{role:'status'});
           const previewButton=btn('Pratinjau penggabungan',async()=>{
             const pair={...target,selection,keep:Number(keep.value),merge:Number(merge.value)};
             if(pair.keep===pair.merge){
               feedback.replaceChildren(p('Pilih dua baris yang berbeda.','muted'));
               return;
             }
             previewButton.disabled=keep.disabled=merge.disabled=true;
             feedback.replaceChildren(p('Memuat pratinjau…','muted'));
             try{
               const preview=await api('sheet-merge-preview',pair,true);
               if(!modal.open||!results.isConnected||revision!==request)return;
               const partial=Boolean(preview.skipped?.length);
               const form=h('form',{},partial?div('notice',
                 p('Kolom dilewati karena berisi formula, tautan, catatan, sel gabungan, hasil otomatis, atau aturan validasi berbeda.'),
                 p(preview.skipped.join(', '))):null,...preview.changes.map(change=>change.conflict?
                 field(change.label,select(String(change.column),[
                   {value:'',label:'Pilih nilai'},
                   {value:'keep',label:'Baris '+preview.keep+' · '+change.keep},
                   {value:'merge',label:'Baris '+preview.merge+' · '+change.merge}
                 ],''),true):p(change.label+' akan diisi dengan '+change.merge)),
                 preview.changes.length?null:p('Baris yang dipertahankan sudah memuat semua nilai yang dipilih.'),
                 div('row',btn('Kembali ke daftar',open,'small'),
                   btn('Hapus baris '+preview.merge,()=>{
                     const confirm=input('confirmRow','Ketik '+preview.merge,'','text');
                     confirm.required=true;
                     confirm.inputMode='numeric';
                     confirm.setAttribute('aria-label','Nomor baris yang dihapus');
                     showModal('Hapus baris '+preview.merge+' dari Google Sheets?',
                       label+' · Baris '+preview.keep+' dipertahankan.',
                       submitForm(h('form',{},p('Seluruh isi baris '+preview.merge+' akan dihapus dan baris di bawahnya bergeser.'),
                         field('Ketik nomor baris untuk konfirmasi',confirm)),async values=>{
                           if(values.confirmRow.trim()!==String(preview.merge))throw Error('Nomor konfirmasi harus '+preview.merge+'.');
                           await api('sheet-duplicate-delete',{...pair,stamp:preview.stamp,confirmRow:preview.merge},true);
                           notify('Baris '+preview.merge+' dihapus dari Google Sheets.');
                           await refresh();
                         },'Hapus baris '+preview.merge));
                   },'small')));
               showModal('Gabungkan baris '+preview.keep+' dan '+preview.merge,
                 partial?'Salin nilai yang dipilih ke baris '+preview.keep+'. Baris sumber '+preview.merge+' tetap utuh.':
                   'Nilai disimpan di baris '+preview.keep+'. Isi baris '+preview.merge+' akan dikosongkan di Google Sheets.',
                 partial&&!preview.changes.length?form:submitForm(form,async values=>{
                   const result=await api('sheet-merge',{...pair,stamp:preview.stamp,choices:values},true);
                   notify(result.sourcePreserved?(result.updated?'Nilai disalin. Baris sumber tetap utuh.':'Tidak ada nilai yang disalin.'):
                     'Baris duplikat berhasil digabungkan.');
                   await refresh();
                 },partial?'Salin nilai yang dipilih':'Gabungkan dan kosongkan baris sumber'));
             }catch(error){
               feedback.replaceChildren(div('notice error',error.message));
             }finally{
               previewButton.disabled=keep.disabled=merge.disabled=false;
             }
           },'small');
           return panel(label,number(rows.length)+(possible?' baris · Kandidat duplikat':' baris cocok'),
             possible?p('Cocokkan identitas serta periksa perbedaan alamat dan nomor telepon sebelum menggabungkan.','muted'):null,
             div('form-grid',field('Pertahankan',keep),field('Gabungkan dari',merge)),previewButton,feedback);
         }),
         data.total>data.size?div('row',
           btn('Sebelumnya',()=>list(data.page-1),'small',{disabled:data.page===1}),
           btn('Berikutnya',()=>list(data.page+1),'small',{disabled:data.page*data.size>=data.total})):document.createDocumentFragment());
     }catch(error){if(revision===request)results.replaceChildren(p(error.message,'muted'));}
   };
   searchForm.addEventListener('submit',event=>{event.preventDefault();query=search.value.trim();void list();});
   search.addEventListener('search',()=>{if(!search.value&&query){query='';void list();}});
   choices.addEventListener('change',()=>list());
   showModal('Periksa duplikat','Pemeriksaan mencakup semua baris pada tab ini.',
     div('',field('Bandingkan berdasarkan',choices),searchForm,results));
   void list();
 };
 notice.append(btn(count?'Tinjau duplikat':'Periksa duplikat',open,'small'));
 if(selection!=='auto'){
   void api('sheet-duplicates',{...target,selection},true).then(data=>{
     notice.firstChild.textContent=data.total?number(data.total)+' kelompok duplikat terdeteksi.':'Tidak ada duplikat pada pemeriksaan ini.';
   }).catch(()=>sheetDuplicateKeys.delete(id));
 }
 return notice;
}

function addSheetRow(target,columns,refresh,dateColumns=[],clinicNameColumn=-1,checkboxColumns=[]){
 if(!canEditSheets()||!columns.length)return null;
 return btn('+ Tambah baris',()=>{
   const clinic=target.source==='clinics';
   const dates=new Set(dateColumns);
   const controls=columns.map((label,i)=>{
     const name=String(i);
     const control=clinic&&checkboxColumns.includes(i)
       ?select(name,[{value:'',label:'Kosong'},{value:'true',label:'Dicentang'},{value:'false',label:'Tidak dicentang'}])
       :input(name,'','',clinic&&dates.has(i)?'date':'text');
     control.setAttribute('aria-label',label);
     control.required=clinic&&i===clinicNameColumn;
     control.maxLength=2000;
     return control;
   });
   const form=h('form',{},div('form-grid',controls.map((control,i)=>field(columns[i],control))));
   showModal('Tambah baris','Baris baru disimpan di tab sumber Google Sheets.',submitForm(form,async values=>{
     const result=await api('sheet-add-row',{...target,columns,values:controls.map((_,i)=>values[i]??'')},true);
     const address=result.range?.split('!').at(-1);
     notify(address?'Baris tersimpan di '+address+'.':'Baris tersimpan di sheet sumber.');
     await refresh();
   }));
 },'primary');
}
function sheetRowActions(target,row,cells,columns,refresh){
 if(!canEditSheets())return null;
 return btn('Edit / Komentar',()=>{
   const column=select('column',columns.map((label,i)=>({label,value:String(i)})),'0');
   const operation=select('operation',[{label:'Edit nilai',value:'edit'},{label:'Tambah komentar',value:'comment'}],'edit');
   const editor=div('');
   let request=0,state=null;
   const payload=()=>{
     const i=Number(column.value);
     return {source:target.source,gid:target.gid,row,column:i,columns,
       expected:Array.from({length:Math.max(cells.length,i+1)},(_,j)=>cells[j]??'')};
   };
   const form=h('form',{},field('Kolom',column),field('Tindakan',operation),editor);
   submitForm(form,async v=>{
     const entry=payload();
     form.inert=true;
     try{
       if(v.operation==='comment'){
         await api('sheet-comment',{...entry,comment:v.comment},true);
         notify('Komentar ditambahkan ke sel di Google Sheets.');
         return;
       }
       if(!state||state.readOnly)throw new Error('Pilih sel yang bisa diedit.');
       await api('sheet-edit-cell',{...entry,value:v.value,before:state.value},true);
       notify('Perubahan tersimpan di sheet sumber.');
       await refresh();
     }finally{form.inert=false;}
   });
   const save=form.querySelector('[type=submit]');
   const load=async()=>{
     const revision=++request;
     state=null;
     if(operation.value==='comment'){
       const comment=textArea('comment','');
       comment.required=true;
       comment.maxLength=4000;
       editor.replaceChildren(field('Komentar baru',comment));
       save.disabled=false;
       return;
     }
     save.disabled=true;
     editor.replaceChildren(loading());
     try{
       const current=await api('sheet-cell',payload(),true);
       if(revision!==request)return;
       state=current;
       if(current.readOnly){
         editor.replaceChildren(p('Sel formula, hasil otomatis, atau format khusus dapat dikelola di Google Sheets.','muted'));
         return;
       }
       const blank={value:'',label:'Kosong'};
       const value=current.kind==='checkbox'
         ?select('value',[blank,{value:'true',label:'Dicentang'},{value:'false',label:'Tidak dicentang'}],current.value)
         :current.kind==='select'
           ?select('value',[blank,...current.options],current.value)
           :current.kind==='text'
             ?textArea('value',current.value)
             :input('value','',current.value,current.kind);
       if(current.kind==='number')value.step='any';
       value.maxLength=10000;
       editor.replaceChildren(field('Nilai',value));
       save.disabled=false;
     }catch(e){
       if(revision===request)editor.replaceChildren(errorBox(e,load));
     }
   };
   column.addEventListener('change',load);
   operation.addEventListener('change',load);
   showModal('Edit atau komentari sel','Baris '+row+' · Perubahan disimpan langsung ke Google Sheets.',form);
   void load();
 },'small');
}
function reviewOnePPClinic(clinic,refresh){
 const code=input('code','Isi jika akun klinik sudah dibuat');
 code.maxLength=80;
 const name=h('input',{class:'input',value:clinic.name,readonly:'',required:true});
 const join=select('join',[{value:'',label:'Pilih konfirmasi'},'Yes','No']);
 const injection=select('injection',[{value:'',label:'Pilih status inject'},'Sudah','Belum']);
 join.required=injection.required=true;
 const missingCode=p('Belum punya ClinicCode · akan masuk daftar tindak lanjut.','muted');
 code.addEventListener('input',()=>{missingCode.hidden=Boolean(code.value.trim().replace(/^[-–—]+$/,''));});
 const form=h('form',{},
   p(clinic.address||'Alamat belum tercatat di Data Klinik.','muted'),
   field('Nama klinik (StoreName) · Wajib',name),
   field('ClinicCode (opsional)',code),missingCode,
   field('Join One Price · Wajib',join),
   field('Sudah di-inject? · Wajib',injection),
   field('AE (opsional)',input('ae','',clinic.ae)),
   field('Wilayah (opsional)',input('region','',clinic.region)),
   field('No HP',input('phone','',clinic.phone,'tel')),
   field('Giveaway',select('giveaway',[{value:'',label:'Belum ditentukan'},'Yes','No'])),
   field('Catatan',textArea('note')));
 const preview=div('');
 const save=h('button',{type:'submit',class:'btn primary'},'Periksa & simpan');
 form.append(preview,div('form-footer',btn('Batal',()=>modal.close()),save));
 let snapshot;
 form.addEventListener('input',()=>{
   snapshot=undefined;
   preview.replaceChildren();
   save.textContent='Periksa & simpan';
 });
 form.addEventListener('submit',async event=>{
   event.preventDefault();
   save.disabled=true;
   const fields={...formVals(form),row:clinic.row,key:clinic.key};
   const inputs=[...form.querySelectorAll('input,select,textarea')];
   inputs.forEach(control=>control.disabled=true);
   try{
     let result;
     if(snapshot){
       result=await api('one-pp-review',{...fields,mode:'merge',snapshot},true);
     }else{
       const match=await api('one-pp-review',{...fields,mode:'preview'},true);
       if(match.duplicate){
         snapshot=match.snapshot;
         preview.replaceChildren(div('notice',h('strong',{},match.name+' · '+match.code),
           p('Pastikan kliniknya sama. Penggabungan hanya mengisi kolom One PP yang kosong.'),
           table(['Kolom','One PP saat ini','Dari validasi','Hasil'],match.fields.map(field=>[
             field.label,field.existing,field.incoming,field.fill?field.incoming:field.existing
           ]))));
         save.textContent='Gabungkan ke baris yang ada';
         return;
       }
       result=await api('one-pp-review',fields,true);
     }
     if(form.isConnected)modal.close();
     notify(result.merged?'Klinik digabungkan ke baris One PP yang sudah ada.':'Klinik tersimpan di Konfirmasi List One Price.');
     await refresh();
   }catch(error){
     snapshot=undefined;
     preview.replaceChildren(div('notice error',error.message));
     save.textContent='Periksa & simpan';
   }finally{save.disabled=false;inputs.forEach(control=>control.disabled=false);}
 });
 showModal(clinic.name,'Periksa data sebelum menyimpannya ke Konfirmasi List One Price.',form);
}
function onePPReviewNotice(refreshTable){
 const holder=div('one-pp-review-panels');
 const details=h('details',{class:'notice'});
 const content=div('');
 const search=input('onePPQuery','Cari klinik yang perlu divalidasi');
 search.setAttribute('aria-label','Cari klinik yang perlu divalidasi');
 const list=div('');
 content.append(search,list);
 const refresh=async()=>{
   try{
     const {candidates,followUp,injectionAvailable,source}=await api('one-pp-review');
     const paint=()=>{
       const query=search.value.trim().toLowerCase();
       const matches=candidates.filter(clinic=>(clinic.name+' '+clinic.address).toLowerCase().includes(query));
       list.replaceChildren(...(matches.length?[
         ...matches.slice(0,20).map(clinic=>div('metric-line',div('',h('strong',{},clinic.name),
           p(clinic.address||'Baris '+clinic.row,'muted'),
           clinic.ambiguous?p('Nama ganda di Data Klinik. Periksa identitas di sheet sumber.','muted'):null),
           canEditSheets()?btn('Validasi & masukkan',()=>reviewOnePPClinic(clinic,refreshTable||refresh),
             'small',{disabled:clinic.ambiguous}):null)),
         ...(matches.length>20?[p('Menampilkan 20 hasil. Gunakan pencarian untuk menemukan klinik lain.','muted')]:[])
       ]:[p('Klinik tidak ditemukan.','muted')]));
     };
     search.oninput=paint;
     details.className='notice'+(candidates.length?' warn':'');
     details.replaceChildren(h('summary',{},number(candidates.length)+' klinik perlu validasi One PP'),content);
     paint();
     const statusPanel=followUp?panel('Tindak lanjut One PP','Status klinik yang sudah konfirmasi ikut.',
       !injectionAvailable?p('Kolom status inject tidak ditemukan di tab One PP.','muted'):null,
       Object.entries({
         missingCode:'Belum punya ClinicCode',missingAe:'Belum punya AE',
         ...(injectionAvailable?{pendingInjection:'Punya ClinicCode · Belum di-inject',injected:'Sudah di-inject'}:{})
       }).map(([key,label])=>h('details',{class:'notice'},
         h('summary',{},number(followUp[key].length)+' · '+label),
         followUp[key].length?h('ul',{},followUp[key].map(clinic=>h('li',{},
           link(clinic.name,source+'&range=A'+clinic.row),clinic.code?' · '+clinic.code:''))):
           p('Tidak ada klinik dengan status ini.','muted')))):null;
     const validationPanel=panel('Validasi One PP','Klinik yang tercentang 1PP di Data Klinik dan masih perlu dicatat di daftar One PP.',
       candidates.length?details:div('notice success','✓ Seluruh klinik yang tercentang 1PP sudah tercatat di daftar One PP.'));
     holder.replaceChildren(...[validationPanel,statusPanel].filter(Boolean));
   }catch(e){holder.replaceChildren(errorBox(e,refresh));}
 };
 if(!demo)void refresh();
 return holder;
}
function statusDonut(series,active,onChange){
 const total=series.reduce((sum,item)=>sum+item.count,0);
 const colors=['#429989','#c17b3f','#5688cf','#9768c1','#c45274','#3b93ae','#8b8c45','#a16852','#60769b','#70817b'];
 const percentageFormat=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const svg=(tag,attrs)=>{
   const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [name,value] of Object.entries(attrs))node.setAttribute(name,value);
   return node;
 };
 const ring=svg('svg',{viewBox:'0 0 120 120','aria-hidden':'true'});
 const circle={cx:60,cy:60,r:49,pathLength:100,fill:'none','stroke-width':16};
 ring.append(svg('circle',{...circle,class:'one-pp-ring-track'}));
 let offset=0;
 const toggle=key=>onChange(active===key?'':key);
 const legend=series.map(({value:key,label,count,color},index)=>{
   const ink=color||colors[index%colors.length];
   const percentage=total?100*count/total:0;
   if(percentage){
     const segment=svg('circle',{...circle,class:'one-pp-segment'+(active&&active!==key?' inactive':''),stroke:ink,
       transform:'rotate(-90 60 60)','stroke-dasharray':percentage+' '+(100-percentage),'stroke-dashoffset':-offset});
     segment.addEventListener('click',()=>toggle(key));
     ring.append(segment);
   }
   offset+=percentage;
   const button=h('button',{class:'btn one-pp-legend',type:'button',
     'aria-pressed':active===key,onclick:()=>toggle(key)},
     svg('svg',{class:'one-pp-swatch',viewBox:'0 0 12 12','aria-hidden':'true'}),h('span',{},label),
     h('strong',{},number(count)+' · '+percentageFormat.format(percentage)+'%'));
   button.firstElementChild.append(svg('circle',{cx:6,cy:6,r:6,fill:ink}));
   return button;
 });
 return div('one-pp-chart',div('one-pp-donut',ring,div('one-pp-donut-total',h('strong',{},number(total)),h('span',{},'klinik'))),
   div('one-pp-legend-list',legend));
}
function onePPChart(counts,active,onChange){
 const series=[{value:'joined',label:'Ikut One PP',count:counts.joined},{value:'notJoined',label:'Tidak ikut One PP',count:counts.notJoined}];
 return panel('Partisipasi One PP','Status dari Join One Price',statusDonut(series,active,onChange),
   counts.unspecified?p(number(counts.unspecified)+' klinik belum memiliki status Ya atau Tidak.','muted'):null,
   active?div('row',p('Filter aktif · '+series.find(item=>item.value===active)?.label,'muted'),
     btn('Hapus filter One PP',()=>onChange(''),'small')):null);
}
function linkedPresentationChart(data,key,reload){
 const available=data.columns.map((label,index)=>({value:String(index),label}));
 if(!available.length)return null;
 const chart=data.chart;
 const column=select('chartColumn',available,String(chart?.column??0));
 column.setAttribute('aria-label','Kolom grafik presentasi');
 column.addEventListener('change',()=>{
   presentationColumns.set(key,column.value);
   reload();
 });
 const series=chart?.groups.map(group=>[group.label,group.count])||[];
 if(chart?.other)series.push(['Kategori lain',chart.other]);
 const card=panel('Grafik spreadsheet',chart?number(chart.rows)+' baris sesuai filter aktif':null,
   field('Kelompokkan berdasarkan kolom',column),
   series.length?verticalBars(series):div('empty','Tidak ada baris untuk grafik.'));
 return card;
}
const pivotOperations=[
 ['rows','Jumlah baris'],['count','COUNTA · Isi terisi'],['numbers','COUNT · Angka'],
 ['sum','SUM · Total'],['average','AVERAGE · Rata-rata'],['min','MIN · Minimum'],['max','MAX · Maksimum']
];
const pivotLabel=value=>isBlankData(value)?'':String(value).trim();
function buildPivot(source,layout){
 const collator=new Intl.Collator('id',{numeric:true,sensitivity:'base'});
 const columnGroups=new Map();
 const root={label:'Total keseluruhan',path:[],children:new Map(),buckets:new Map()};
 const cell=(row,index)=>pivotLabel(row.cells[index]);
 let matched=0;
 function add(node,key,values){
   let bucket=node.buckets.get(key);
   if(!bucket){
     bucket=layout.values.map(()=>({rows:0,count:0,numbers:0,sum:0,min:Infinity,max:-Infinity}));
     node.buckets.set(key,bucket);
   }
   values.forEach(({filled,number},i)=>{
     const stat=bucket[i];
     stat.rows++;
     if(filled)stat.count++;
     if(typeof number!=='number'||!Number.isFinite(number))return;
     stat.numbers++;
     stat.sum+=number;
     stat.min=Math.min(stat.min,number);
     stat.max=Math.max(stat.max,number);
   });
 }
 for(const row of source){
   if(!layout.filters.every(({column,selected})=>selected===null||selected.has(cell(row,column))))continue;
   matched++;
   const columns=layout.columns.map(({column})=>cell(row,column));
   const key=JSON.stringify(columns);
   columnGroups.set(key,columns);
   const subtotals=layout.columns.flatMap((item,i)=>{
     if(!item.subtotal||i===columns.length-1)return [];
     const prefix=columns.slice(0,i+1);
     const subtotalKey='subtotal:'+JSON.stringify(prefix);
     columnGroups.set(subtotalKey,prefix);
     return [subtotalKey];
   });
   const values=layout.values.map(({column})=>({filled:cell(row,column)!=='',number:row.raw?.[column]}));
   let node=root;
   for(const dimension of [null,...layout.rows]){
     if(dimension){
       const label=cell(row,dimension.column);
       if(!node.children.has(label))node.children.set(label,{label,path:[...node.path,label],children:new Map(),buckets:new Map()});
       node=node.children.get(label);
     }
     add(node,key,values);
     for(const subtotal of subtotals)add(node,subtotal,values);
     if(layout.columns.length)add(node,'total',values);
   }
 }
 function value(node,key,index){
   const op=layout.values[index].op;
   const stat=node.buckets.get(key)?.[index];
   if(['rows','count','numbers'].includes(op))return stat?.[op]??0;
   if(!stat?.numbers)return null;
   return op==='average'?stat.sum/stat.numbers:stat[op];
 }
 const columns=[...columnGroups].sort(([,a],[,b])=>{
   for(let i=0;i<a.length;i++){
     if(i===a.length||i===b.length)return b.length-a.length;
     const order=collator.compare(a[i],b[i]);
     if(order)return layout.columns[i].descending?-order:order;
   }
   return 0;
 }).map(([key,path])=>({key,label:path.map(part=>part||'(Kosong)').join(' / ')+(key.startsWith('subtotal:')?' · Subtotal':'')}));
 const totalKey=layout.columns.length?'total':'[]';
 function children(node){
   const {descending,sortBy}=layout.rows[node.path.length]||{};
   return [...node.children.values()].sort((a,b)=>{
     const byValue=sortBy>=0?(value(a,totalKey,sortBy)??0)-(value(b,totalKey,sortBy)??0):0;
     return (descending?-1:1)*(byValue||collator.compare(a.label,b.label));
   });
 }
 return {root,columns,matched,value,children,totalKey};
}
function openPivot(title,load){
 const result=div('pivot-results',loading());
 const editor=div('pivot-editor');
 const frame=div('pivot-layout',result,editor);
 showModal('Pivot table',title,frame);
 modal.classList.add('pivot-modal');
 modal.addEventListener('close',()=>modal.classList.remove('pivot-modal'),{once:true});
 void (async()=>{
   const {columns,rows}=await load();
   if(!frame.isConnected||!modal.open)return;
   if(!columns.length||!rows.length){
     result.replaceChildren(div('empty','Tidak ada data yang cocok dengan filter aktif.'));
     return;
   }
   const suggested=Math.max(0,columns.findIndex(label=>/status|progress|area|join one price/i.test(label)));
   const defaultValue=()=>({column:0,op:'rows'});
   const layout={rows:[{column:suggested,sortBy:-1}],columns:[],values:[defaultValue()],filters:[]};
   const collapsed=new Set();
   let showTotal=true,chartMetric=0,chartKey=null,pivot,page=0;
   const sections=[['rows','Baris'],['columns','Kolom'],['values','Nilai'],['filters','Filter']];
   const labelForValue=({column,op})=>op==='rows'?'Jumlah baris':pivotOperations.find(([key])=>key===op)[0].toUpperCase()+' · '+columns[column];
   const picker=input('fields','Telusuri kolom…','','search');
   picker.setAttribute('aria-label','Telusuri kolom sumber');
   const options=columns.map((label,i)=>({label,value:String(i)}));
   function choice(label,options,value,onChange){
     const control=select('',options.map(option=>({...option,value:String(option.value)})),String(value));
     control.setAttribute('aria-label',label);
     control.addEventListener('change',()=>onChange(control.value));
     return field(label,control);
   }
   function check(label,value,change){
     const control=h('input',{type:'checkbox',checked:value,onchange:event=>change(event.target.checked)});
     return h('label',{class:'pivot-check'},control,label);
   }
   const settings=div('pivot-settings');
   function recalculate(){page=0;pivot=buildPivot(rows,layout);paintResult();}
   function changed(){collapsed.clear();paintEditor();recalculate();}
   function move(items,index,step){
     [items[index],items[index+step]]=[items[index+step],items[index]];
     changed();
   }
   function paintEditor(){
     settings.replaceChildren(...sections.map(([kind,label])=>{
       const fields=layout[kind];
       const available=options.filter(option=>option.label.toLowerCase().includes(picker.value.trim().toLowerCase())&&
         (kind==='values'||!fields.some(item=>item.column===Number(option.value))));
       const add=choice('Tambah '+label.toLowerCase(),[{label:'Pilih kolom…',value:''},...available],'',value=>{
         if(value==='')return;
         fields.push({column:Number(value),...(kind==='values'?{op:'count'}:kind==='filters'?{selected:null}:{sortBy:-1})});
         changed();
       });
       return div('pivot-section',h('h3',{},label),add,fields.map((item,index)=>{
         const name=columns[item.column];
         const remove=btn('×',()=>{
           fields.splice(index,1);
           if(kind==='values'){
             chartMetric=0;
             for(const row of layout.rows)row.sortBy=-1;
           }
           changed();
         },'small ghost',{'aria-label':'Hapus '+label.toLowerCase()+' '+name});
         const actions=div('row',btn('↑',()=>move(fields,index,-1),'small',{'aria-label':'Naikkan '+name,disabled:index===0}),
           btn('↓',()=>move(fields,index,1),'small',{'aria-label':'Turunkan '+name,disabled:index===fields.length-1}),remove);
         let controls;
         if(kind==='values'){
           controls=choice('Ringkas menurut',pivotOperations.map(([value,label])=>({label,value})),item.op,value=>{item.op=value;changed();});
         }else if(kind==='filters'){
           const values=[...new Set(rows.map(row=>pivotLabel(row.cells[item.column])))].sort((a,b)=>a.localeCompare(b,'id'));
           const search=input('filter-values','Cari nilai…','','search');
           search.setAttribute('aria-label','Cari nilai '+name);
           const list=div('pivot-filter-values');
           const paintValues=()=>{
             const query=search.value.toLowerCase();
             const matches=values.filter(value=>(value||'(Kosong)').toLowerCase().includes(query));
             list.replaceChildren(...[...matches.slice(0,150).map(value=>check(value||'(Kosong)',item.selected?.has(value)??false,checked=>{
               item.selected??=new Set();
               if(checked)item.selected.add(value);else item.selected.delete(value);
               if(!item.selected.size)item.selected=null;
               recalculate();
             })),matches.length>150?p('Cari untuk menampilkan nilai lainnya.','muted'):null].filter(Boolean));
           };
           search.addEventListener('input',paintValues);
           paintValues();
           controls=[search,list,btn('Semua nilai',()=>{item.selected=null;paintValues();recalculate();},'small')];
         }else{
           controls=[
             choice('Urutan',[{label:'Menaik',value:0},{label:'Menurun',value:1}],item.descending?1:0,value=>{item.descending=value==='1';recalculate();}),
             kind==='rows'?choice('Urutkan menurut',[{label:name,value:-1},...layout.values.map((value,i)=>({label:labelForValue(value),value:i}))],
               item.sortBy,value=>{item.sortBy=Number(value);recalculate();}):null,
             check('Tampilkan subtotal',item.subtotal,value=>{item.subtotal=value;recalculate();}),
             kind==='rows'?check('Ulangi label baris',item.repeat,value=>{item.repeat=value;paintResult();}):null
           ];
         }
         return div('pivot-field',div('pivot-field-heading',h('strong',{},name),actions),controls);
       }));
     }));
   }
   function paintResult(){
     if(!layout.values.length){result.replaceChildren(div('empty','Tambahkan minimal satu kolom Nilai.'));return;}
     const {root,children,value,totalKey,matched}=pivot;
     if(!matched){result.replaceChildren(div('empty','Tidak ada baris yang cocok dengan filter pivot.'));return;}
     const visibleColumns=pivot.columns.slice(0,Math.max(1,Math.floor(120/layout.values.length)));
     if(layout.columns.length&&showTotal)visibleColumns.push({key:totalKey,label:'Total'});
     const headers=[...layout.rows.map(item=>columns[item.column]),
       ...visibleColumns.flatMap(({label})=>layout.values.map(item=>[label,labelForValue(item)].filter(Boolean).join(' · ')))];
     const format=value=>value===null?'—':number(value);
     const cells=node=>visibleColumns.flatMap(({key})=>layout.values.map((_,i)=>format(value(node,key,i))));
     const body=[];
     function visit(node,labels){
       const depth=node.path.length-1;
       const key=JSON.stringify(node.path);
       const foldable=node.children.size>0;
       const folded=collapsed.has(key);
       const name=node.label||'(Kosong)';
       const rowLabel=foldable?btn((folded?'▸ ':'▾ ')+name,()=>{
         if(folded)collapsed.delete(key);else collapsed.add(key);
         paintResult();
       },'small ghost',{'aria-expanded':!folded}):name;
       if(foldable&&!folded){
         children(node).forEach((child,index)=>{
           const ancestors=labels.map((label,i)=>index===0||typeof label==='string'?label:
             layout.rows[i].repeat?node.path[i]||'(Kosong)':'');
           visit(child,[...ancestors,index===0?rowLabel:layout.rows[depth].repeat?name:'']);
         });
         if(layout.rows[depth].subtotal){
           body.push([...Array(depth).fill(''),h('strong',{},'Subtotal · '+name),
             ...Array(layout.rows.length-depth-1).fill(''),...cells(node).map(amount=>h('strong',{},amount))]);
         }
         return;
       }
       const leading=[...labels,rowLabel];
       body.push([...leading,...Array(layout.rows.length-leading.length).fill(''),...cells(node)]);
     }
     for(const node of children(root))visit(node,[]);
     if(showTotal||!layout.rows.length){
       body.push([...(layout.rows.length?[h('strong',{},'Total keseluruhan'),...Array(layout.rows.length-1).fill('')]:[]),...cells(root).map(amount=>h('strong',{},amount))]);
     }
     page=Math.min(page,Math.max(0,Math.ceil(body.length/100)-1));
     const chartColumn=visibleColumns.find(column=>column.key===chartKey)?.key??totalKey;
     const graphNodes=layout.rows.length?children(root):[root];
     const series=graphNodes.map(node=>[node.label||'(Kosong)',value(node,chartColumn,chartMetric)])
       .filter(([,amount])=>amount!==null).sort((a,b)=>b[1]-a[1]);
     result.replaceChildren(...[
       pivot.columns.length>visibleColumns.filter(entry=>entry.key!==totalKey||!layout.columns.length).length?
         p('Terlalu banyak kategori kolom untuk ditampilkan sekaligus. Persempit Filter pivot untuk melihat kategori lainnya.','muted'):null,
       table(headers,body.slice(page*100,page*100+100),''),
       body.length>100?div('pager',p('Halaman '+(page+1)+' dari '+Math.ceil(body.length/100),'muted'),
         div('row',btn('Sebelumnya',()=>{page--;paintResult();},'small',{disabled:page===0}),
           btn('Berikutnya',()=>{page++;paintResult();},'small',{disabled:(page+1)*100>=body.length}))):null,
       h('p',{class:'pivot-source-total'},h('strong',{},number(matched)+' baris sumber')),
       h('h3',{},series.length>12?'Grafik · 12 nilai tertinggi':'Grafik pivot'),
       div('toolbar',choice('Nilai grafik',layout.values.map((item,i)=>({label:labelForValue(item),value:i})),chartMetric,value=>{chartMetric=Number(value);paintResult();}),
         layout.columns.length?choice('Kolom grafik',[{label:'Total',value:totalKey},...visibleColumns.filter(column=>column.key!==totalKey).map(column=>({label:column.label,value:column.key}))],
           chartColumn,value=>{chartKey=value;paintResult();}):null),
       series.length?verticalBars(series.slice(0,12)):div('empty','Tidak ada nilai numerik untuk grafik.')].filter(Boolean));
   }
   picker.addEventListener('input',paintEditor);
   editor.replaceChildren(h('h3',{},'Kolom sumber'),picker,
     div('row',btn('Saran · '+columns[suggested],()=>{
       Object.assign(layout,{rows:[{column:suggested,sortBy:-1}],columns:[],values:[defaultValue()],filters:[]});
       chartMetric=0;changed();
     },'small'),btn('Reset',()=>{
       Object.assign(layout,{rows:[],columns:[],values:[defaultValue()],filters:[]});
       chartMetric=0;changed();
     },'small')),
     check('Tampilkan total keseluruhan',true,value=>{showTotal=value;paintResult();}),settings);
   changed();
 })().catch(error=>{
   if(frame.isConnected)result.replaceChildren(div('notice',error.message));
 });
}
function pivotButton(title,action,params){
 return btn('Buat pivot table',()=>openPivot(title,()=>readTable(action,{...params,pivotSource:'1'})),'small');
}
function localPivotButton(title,columns,readRows){
 return btn('Buat pivot table',()=>openPivot(title,()=>{
   const rows=readRows();
   return {columns,rows:rows.map(cells=>({cells,raw:cells}))};
 }),'small');
}
function renderSource(data,{search:activeSearch,review:activeReview}={}){
 if(sourceView.gid==null){
   sourceView.gid=String(data.gid);
   const route=history.state?.workspace;
   if(route?.page==='linked-sheet'){
     const key=JSON.stringify(['linked-sheet',currentFolder,sourceView.item.id,sourceView.gid]);
     history.replaceState({workspace:{...route,source:sourceView,key}},'');
   }
 }
 const {item,gid,q='',participation=''}=sourceView;
 const {page}=data;
 const key=sourceFilterKey(item,gid);
 const reload=(nextPage=page)=>showSource(item,nextPage,gid,q,participation);
 const refilter=()=>showSource(item,1,gid,search.value.trim(),participation);
 const search=activeSearch||input('q','Cari isi sheet…',q,'search');
 search.setAttribute('aria-label','Cari di '+data.title);
 search.maxLength=150;
 const searchStatus=h('p',{class:'muted',role:'status'});
 const review=activeReview||(item.id==='one-pp'?onePPReviewNotice(()=>navigate('linked-sheet',false)):null);
 const route=sourceView;
 let searchTimer,searchRevision=0;
 function scheduleSearch(delay=550){
   clearTimeout(searchTimer);
   const revision=++searchRevision;
   const nextQuery=search.value.trim();
   if(nextQuery===q){searchStatus.textContent='';return;}
   searchTimer=setTimeout(async()=>{
     if(route!==sourceView||!search.isConnected)return;
     searchStatus.textContent='Mencari di sheet…';
     const next={...route,page:1,q:nextQuery};
     try{
       const fresh=await readLinkedSheet(next);
       if(revision!==searchRevision||route!==sourceView||!search.isConnected)return;
       const content=search.closest('#content');
       const focused=document.activeElement===search;
       const selection=[search.selectionStart,search.selectionEnd];
       sourceView=next;
       recordWorkspaceView('linked-sheet');
       content.replaceChildren(...renderSource(fresh,{search,review}).filter(node=>node!=null));
       if(menuPresentation){
         const summary=menuPresentationSummary('linked-sheet',fresh);
         if(summary)content.querySelector('.heading')?.after(summary);
       }
       if(focused){search.focus({preventScroll:true});search.setSelectionRange(...selection);}
     }catch(error){
       if(revision===searchRevision&&route===sourceView&&search.isConnected)searchStatus.textContent=error.message;
     }
   },delay);
 }
 search.oninput=event=>{if(!event.isComposing)scheduleSearch();};
 search.oncompositionstart=()=>{clearTimeout(searchTimer);searchRevision++;};
 search.oncompositionend=()=>scheduleSearch();
 const searchForm=h('form',{class:'toolbar'},div('search',search),
   q?btn('Hapus pencarian',()=>{search.value='';search.focus();scheduleSearch(0);},'small'):null,searchStatus);
 searchForm.addEventListener('submit',event=>{event.preventDefault();scheduleSearch(0);});
 const tabs=select('gid',data.tabs.map(tab=>({value:String(tab.sheetId),label:tab.title})),String(data.gid));
 tabs.id='linked-sheet-tab';
 const tabPicker=div('sheet-tab-picker',
   h('label',{for:tabs.id},h('span',{'aria-hidden':'true'},'↳'),' Pilih tab sheet'),tabs);
 tabs.addEventListener('change',()=>showSource(item,1,tabs.value,search.value.trim()));
 const showActions=canEditSheets();
 const grid=table([...(showActions?['Aksi']:[]),...filterColumns(data.columns,key,refilter,(column,query)=>api('linked-sheet',{id:item.id,gid:sourceView.gid,choiceColumn:column,...query}))],data.rows.map(({row,cells})=>[
   ...(showActions?[sheetRowActions({source:item.id,gid:String(data.gid)},row,cells,data.columns,()=>reload())]:[]),
   ...data.columns.map((_,i)=>cells[i]??'')
 ]));
 grid.classList.add('clinic-grid');
 if(showActions)grid.classList.add('source-grid');
 if(data.rows.length){
   grid.tabIndex=0;
   grid.setAttribute('aria-label','Data spreadsheet. Geser horizontal untuk melihat kolom lain.');
 }
 return [
   btn('← Kembali ke folder',()=>navigate('folders'),'small'),
   heading(item.name,data.title,data.rows.length?pivotButton(data.title,'linked-sheet',{id:item.id,gid,q,participation,...filterParams(key),...getDates(key)}):null,pdfButton(item.name,()=>exportTableRows('linked-sheet',
     {id:item.id,gid,q,participation,...filterParams(key),...getDates(key)})),addSheetRow({source:item.id,gid:String(data.gid)},data.columns,()=>reload()),link('Buka Google Sheets ↗',data.source,'btn')),
   menuPresentation&&!data.participation?linkedPresentationChart(data,key,reload):null,
   data.participation?onePPChart(data.participation,participation,next=>showSource(item,1,gid,search.value.trim(),next)):null,
   panel('Data spreadsheet','Nilai terbaru dari tab sumber',
     review,searchForm,sheetDuplicateNotice({source:item.id,gid:String(data.gid)},data.columns,data.duplicateCount,()=>reload(),q),
     div('toolbar sheet-tab-toolbar',tabPicker,btn('Muat ulang',()=>reload(),'small'),resetFilters(key,refilter)),
     data.columns.length?dateControls(getDates(key),range=>{viewDates.set(key,range);refilter();},
       data.columns.map((label,i)=>({value:String(i),label}))):null,
     grid,
     div('pager',sheetPageSummary(data),div('row',
       btn('Sebelumnya',()=>reload(page-1),'small',{disabled:page===1}),
       btn('Berikutnya',()=>reload(page+1),'small',{disabled:!data.more}))))
 ];
}
function acquisitionPeriodDashboard(){
 const holder=div('');
 const load=async()=>{
   holder.replaceChildren(loading());
   try{
     const {periods,metrics,source}=await api('acquisition-periods');
     const periodName=period=>dateText(period.start)+' – '+dateText(period.end);
     const periodFor=date=>periods.findIndex(period=>period.start<=date&&date<=period.end);
     const todayIndex=periodFor(today());
     const latestIndex=periods.reduce((best,period,i)=>period.start<=today()&&
       (best<0||period.start>periods[best].start)?i:best,-1);
     const initial=todayIndex>=0?todayIndex:latestIndex;
     const date=input('periodDay','',todayIndex>=0?today():periods[initial]?.start||today(),'date');
     date.setAttribute('aria-label','Tanggal dalam periode akuisisi');
     const choices=select('period',[
       {value:'all',label:'Semua periode dari sheet'},
       ...periods.map((period,i)=>({value:String(i),label:periodName(period)}))
     ],menuPresentation&&acquisitionPresentationPeriod==='all'?'all':
       String(menuPresentation&&acquisitionPresentationPeriod&&periodFor(acquisitionPresentationPeriod)>=0?periodFor(acquisitionPresentationPeriod):initial<0?'all':initial));
     choices.setAttribute('aria-label','Periode akuisisi dari sheet tim');
     const results=div('');
     const metricButton=(label,count,period)=>count==null?'—':
       btn(number(count),()=>openAcquisitionMetric(label,period),'small',
         {'aria-label':'Buka klinik '+label+' · '+(period?periodName(period):'Total di sheet')});
     const paint=selection=>{
       acquisitionPresentationPeriod=selection==='all'?'all':periods[Number(selection)].start;
       const indices=selection==='all'?periods.map((_,i)=>i):[Number(selection)];
       const grid=table(['Metrik','Total di sheet',...indices.map(i=>periodName(periods[i]))],
         metrics.map(metric=>[metric.label,metricButton(metric.label,metric.total),
           ...indices.map(i=>metricButton(metric.label,metric.values[i],periods[i]))]));
       grid.classList.add('clinic-grid');
       grid.tabIndex=0;
       grid.setAttribute('aria-label','Ringkasan akuisisi per periode');
       const period=selection==='all'?null:periods[Number(selection)];
       const chart=metrics.map(metric=>[metric.label,period?metric.values[Number(selection)]:metric.total]);
       results.replaceChildren(
         div('acquisition-bar-chart',h('h3',{},period?periodName(period):'Total di sheet'),
           verticalBars(chart,label=>openAcquisitionMetric(label,period))),
         grid);
     };
     date.addEventListener('change',()=>{
       const index=periodFor(date.value);
       if(index<0){
         choices.selectedIndex=-1;
         results.replaceChildren(div('empty','Tanggal ini berada di luar periode yang tersedia di sheet tim.'));
         return;
       }
       choices.value=String(index);
       paint(choices.value);
     });
     choices.addEventListener('change',()=>{
       if(choices.value!=='all')date.value=periods[Number(choices.value)].start;
       paint(choices.value);
     });
     paint(choices.value);
     if(menuPresentation&&choices.value!=='all'&&periodFor(date.value)!==Number(choices.value))date.value=periods[Number(choices.value)].start;
     holder.replaceChildren(div('toolbar',field('Tanggal acuan',date),field('Periode di sheet',choices),
       btn('Muat ulang',load,'small'),source?link('Buka tab Dashboard Data Klinik ↗',source,'btn small'):null,pdfButton('Dashboard Akuisisi',()=>results),
       localPivotButton('Dashboard Akuisisi',['Metrik','Periode','Jumlah'],()=>metrics.flatMap(metric=>
         (choices.value==='all'?periods.map((_,i)=>i):choices.selectedIndex<0?[]:[Number(choices.value)])
           .map(i=>[metric.label,periodName(periods[i]),metric.values[i]])))),results);
   }catch(error){holder.replaceChildren(errorBox(error,load));}
 };
 if(!demo)void load();
 return panel('Dashboard akuisisi','Dashboard Data Klinik · Spreadsheet tim',holder);
}
function renderFolders(data){
 const items=data.items||[];
 const folder=items.find(i=>i.id===currentFolder);
 const open=openTask;
 const title=taskMenu().find(([id])=>id===currentFolder)?.[1]||folder?.name||'Folder kerja';
 const add=(title,placeholder='')=>{
   const parent=currentFolder;
   const name=input('name');
   name.required=true;
   name.maxLength=160;
   const url=input('url',placeholder,'','url');
   url.required=true;
   const form=h('form',{},field('Nama',name),placeholder?field('URL',url):null);
   showModal(title,folder?.name||'Folder kerja',submitForm(form,async values=>{
     await api('folder-add',{...values,parent,kind:placeholder?'link':'folder'},true);
     notify('Tersimpan.');
     await openTask(parent);
   }));
 };
 function upload(){
   const fileInput=h('input',{type:'file',required:true});
   const parent=currentFolder;
   showModal('Unggah ke Google Drive','Maksimal 3 MB per file.',submitForm(h('form',{},field('Pilih file',fileInput)),async()=>{
     const file=fileInput.files[0];
     if(!file||file.size>3000000)throw Error('Pilih file berukuran maksimal 3 MB.');
     const data=await new Promise((resolve,reject)=>{
       const reader=new FileReader();
       reader.onload=()=>resolve(reader.result.split(',')[1]);
       reader.onerror=()=>reject(Error('File gagal dibaca'));
       reader.readAsDataURL(file);
     });
     await api('file-upload',{parent,name:file.name,mime:file.type,data},true);
     notify('File tersimpan di Google Drive.');
     await openTask(parent);
   },'Unggah'));
 }
 function remove(item){
   const parent=item.id===currentFolder?item.parent:currentFolder;
   const message=item.kind==='folder'?'Isi folder dan subfolder juga akan dihapus dari workspace. File sumber tetap tersimpan.':
     'Tautan ini akan dihapus dari workspace. File sumber tetap tersimpan.';
   showModal('Hapus '+item.name,message,submitForm(h('form'),async()=>{
     await api('folder-remove',{id:item.id},true);
     notify('Item dihapus dari workspace.');
     if(parent!=='root'){await openTask(parent);return;}
     const data=await api('folders');
     folderItems=data.items||[];
     foldersLoaded=true;
     await navigate('dashboard');
   },'Hapus'));
 }
 function move(item){
   const folderIndex=new Map(items.filter(i=>i.kind==='folder').map(i=>[i.id,i]));
   const options=[];
   for(const target of folderIndex.values()){
     if(target.id===item.parent)continue;
     const path=[];
     let cursor=target;
     while(cursor&&cursor.id!==item.id){
       path.unshift(taskMenu().find(([id])=>id===cursor.id)?.[1]||cursor.name);
       cursor=folderIndex.get(cursor.parent);
     }
     if(!cursor)options.push({value:target.id,label:path.join(' / ')});
   }
   if(!options.length){notify('Belum ada folder tujuan yang tersedia.',true);return;}
   options.sort((a,b)=>a.label.localeCompare(b.label,'id'));
   const parent=select('parent',[{value:'',label:'Pilih menu atau subfolder'},...options]);
   parent.required=true;
   parent.setAttribute('aria-label','Pilih menu atau subfolder tujuan');
   showModal('Pindahkan '+item.name,item.kind==='folder'?'Folder beserta isinya akan muncul di tujuan yang dipilih.':'Item akan muncul di tujuan yang dipilih.',
     submitForm(h('form',{},field('Tujuan',parent)),async values=>{
       await api('folder-move',{id:item.id,parent:values.parent},true);
       notify('Dipindahkan.');
       await openTask(values.parent);
     },'Pindahkan'));
 }
 function fileActions(item,card){
   if(role!=='admin'||(!item.removable&&!item.movable))return card;
   return div('workspace-item',card,div('row',
     item.fixed?null:btn('Pindahkan',()=>move(item),'small',{'aria-label':'Pindahkan '+item.name}),
     item.removable?btn('Hapus',()=>remove(item),'small ghost',{'aria-label':'Hapus '+item.name}):null));
 }
 const onePP=items.find(i=>i.id==='one-pp');
 const children=items.filter(i=>i.parent===currentFolder&&i.id!=='one-pp');
 const cards=[...children.filter(i=>i.kind==='folder').reverse(),...children.filter(i=>i.kind!=='folder')].map(i=>{
   if(i.kind==='folder')return fileActions(i,btn('▱  '+i.name,()=>open(i.id),'folder-card'));
   let url;
   try{url=new URL(i.url);}catch{return p(i.name);}
   if(url.protocol!=='https:')return p(i.name);
   const type=url.hostname==='docs.google.com'&&url.pathname.startsWith('/spreadsheets/')?'Google Sheets':
     url.hostname==='docs.google.com'&&url.pathname.startsWith('/document/')?'Google Docs':
     url.hostname==='docs.google.com'&&url.pathname.startsWith('/presentation/')?'Google Slides':
     url.hostname==='drive.google.com'&&url.pathname.includes('/folders/')?'Folder Google Drive':'Tautan';
   const label=div('grow',h('strong',{},i.name),p(type,'muted'));
   if(type==='Google Sheets')return fileActions(i,btn(label,()=>showSource(i),'folder-card'));
   return fileActions(i,h('a',{class:'btn folder-card',href:i.url,target:'_blank',rel:'noopener noreferrer'},label,' ↗'));
 });
 return [heading(title,'Sheet dan file pekerjaan',...(role==='admin'?[folder?.removable&&!folder.fixed&&folder.parent==='root'?btn('Pindahkan folder',()=>move(folder),'small'):null,folder?.removable?btn('Hapus folder',()=>remove(folder),'small ghost'):null,btn('+ Dokumen Google',()=>add('Tautkan Docs, Sheets, atau Slides','https://docs.google.com/…'),'primary'),btn('+ Tautan folder Drive',()=>add('Tautkan folder Google Drive','https://drive.google.com/drive/folders/…')),btn('Unggah file',upload),btn('+ Subfolder',()=>add('Tambah subfolder')),btn('+ Tautan lain',()=>add('Tautkan file','https://'))]:[])),
 currentFolder==='acquisition'?panel('Pekerjaan akuisisi','',div('folder-grid',acquisitionPages.filter(([id])=>role==='admin'||id!=='pks-automation').map(([id,label])=>btn(label,()=>navigate(id),'folder-card')),
   onePP?btn(onePP.name,()=>showSource(onePP),'folder-card'):null)):null,
 currentFolder==='acquisition'&&!demo?acquisitionPeriodDashboard():null,
 currentFolder==='support'&&!menuPresentation&&!demo?panel('Refund Vaksin',null,
   btn(role==='guest'?'Lihat riwayat refund':'Buat Refund',()=>navigate('refund'),'primary')):null,
 folder&&folder.parent!=='root'?btn('← '+(items.find(i=>i.id===folder.parent)?.name||'Folder kerja'),()=>open(folder.parent),'small'):null,
 cards.length?div('folder-grid',cards):div('empty','Folder ini masih kosong.')].filter(Boolean);
}
function todayTaskCount(data){
 return clickableKpi(kpi('Task aktif',data.error?'—':number(data.rows.length),'Google Tasks · '+dateText(dashboardDates().from)+(dashboardDates().from===dashboardDates().to?'':' – '+dateText(dashboardDates().to))),()=>openDaySource('calendar-tasks'));
}
function completeTaskButton(task){
 if(!canEditSheets()||!task.id||!task.listId)return null;
 const button=btn('Tandai selesai',async()=>{
   button.disabled=true;
   try{
     await api('calendar-task-complete',{list:task.listId,id:task.id},true);
     notify('Task selesai dan tersinkron ke Google Tasks.');
     if(view==='dashboard')await refreshTodayTasks(true);
     else if(['calendar','calendar-tasks'].includes(view))await navigate(view);
   }catch(e){notify(e.message,true);}
   finally{button.disabled=false;}
 },'small',{'aria-label':'Tandai selesai '+task.title});
 return button;
}
function todayTasks(data){
 if(data.error)return errorBox(data.error,refreshTodayTasks);
 return data.rows.length?div('list',data.rows.map(t=>div('list-item',div('grow',h('strong',{},t.title),p(t.list,'muted')),completeTaskButton(t)))):
   div('empty','Tidak ada task aktif pada rentang ini.');
}
function agendaCount(data,range){
 const isToday=range.from===today()&&range.to===today();
 return clickableKpi(kpi(isToday?'Agenda hari ini':'Agenda pada periode',
   data.error?'—':number(data.rows.length),'Google Calendar'),()=>openDaySource('calendar'));
}
function meetButton(event){
 return event.meet?h('a',{class:'btn small primary',href:event.meet,target:'_blank',rel:'noopener noreferrer'},'Gabung Google Meet ↗'):
   event.meetStatus==='pending'?p('Link Meet sedang dibuat oleh Google.','muted'):
   event.meetStatus==='failure'?p('Google gagal membuat link Meet untuk jadwal ini.','muted'):null;
}
function agendaList(data,retry){
 if(data.error)return errorBox(data.error,retry);
 const clock=new Intl.DateTimeFormat('id-ID',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
 return data.rows.length?div('list',data.rows.map(event=>div('list-item',
   h('strong',{},event.start.includes('T')?clock.format(new Date(event.start)):'Seharian'),div('grow',p(event.title),meetButton(event))))):
   div('empty','Belum ada agenda pada rentang ini.');
}
let scheduleRefreshing=false,scheduleRevision=0;
async function refreshTodayTasks(force=false){
 if((scheduleRefreshing&&!force)||role!=='admin'||view!=='dashboard'||document.hidden)return;
 const tasks=document.querySelector('.today-tasks'),taskCount=document.querySelector('.today-task-count');
 const events=document.querySelector('.today-agenda'),eventCount=document.querySelector('.today-agenda-count');
 if(!tasks||!taskCount||!events||!eventCount)return;
 const revision=++scheduleRevision;
 scheduleRefreshing=true;
 try{
   const range=dashboardDates();
   const [taskData,eventData]=await Promise.all([
     api('calendar-tasks',{...range,completed:'1'}).catch(error=>({error})),
     api('calendar',{day:range.from,to:range.to}).catch(error=>({error}))
   ]);
   const current=dashboardDates();
   if(revision===scheduleRevision&&tasks.isConnected&&range.from===current.from&&range.to===current.to){
     tasks.replaceChildren(todayTasks(taskData));
     taskCount.replaceChildren(todayTaskCount(taskData));
     events.replaceChildren(agendaList(eventData,refreshTodayTasks));
     eventCount.replaceChildren(agendaCount(eventData,range));
     void refreshDashboardClock(range,eventData,taskData);
   }
 }finally{if(revision===scheduleRevision)scheduleRefreshing=false;}
}
setInterval(refreshTodayTasks,60000);
document.addEventListener('visibilitychange',()=>refreshTodayTasks());
function teamAcquisition(d,retry){
 if(d.error)return panel('Pipeline akuisisi tim','Spreadsheet tim · Data Akuisisi Klinik',errorBox(d.error,retry));
 const {summary}=d;
 const pipeline=Object.entries(summary.byProgress).sort((a,b)=>b[1]-a[1]);
 return div('cols',panel('Pipeline akuisisi tim','Jumlah klinik per status di Data Akuisisi Klinik',
   pipeline.length?bars(pipeline,pipeline[0][1]):div('empty','Belum ada klinik pada spreadsheet tim.')),
   panel('Ringkasan akuisisi','Spreadsheet tim',[
     ['Total klinik',summary.total],['Follow-up',summary.byProgress['Follow-up']||0],
     ['Sent PKS total',d.sentTotal],['Sign PKS total',d.signedTotal],['Live BV/BL',summary.liveBV],['Live RME',summary.liveRME]
   ].map(([label,value])=>div('metric-line',p(label),h('strong',{},value==null?'—':number(value))))));
}
const dailyReflections=[
 ['Stoisisme','Mulailah dari hal yang bisa kamu kendalikan. Satu tindakan yang baik sudah cukup untuk menggerakkan hari ini.'],
 ['Filosofi Jawa','Kerjakan bagianmu dengan tekun, lalu beri ruang bagi hasil untuk tumbuh pada waktunya.'],
 ['Zen','Hadir sepenuhnya pada satu pekerjaan. Perhatian yang tenang membuat hal kecil terasa utuh.'],
 ['Ubuntu','Hari ini, bantu satu orang melangkah maju. Kita tumbuh lewat cara kita saling menguatkan.'],
 ['Taoisme','Ketika jalan terasa buntu, beri diri waktu untuk melihat cara lain. Keluwesan juga bentuk kekuatan.'],
 ['Filosofi Yunani','Keberanian tumbuh lewat latihan. Mulailah dari satu keputusan kecil yang selaras dengan nilaimu.'],
 ['Tradisi Sufi','Sediakan jeda untuk mendengar. Kadang kejernihan datang ketika kita memberi ruang bagi keheningan.'],
 ['Filosofi India','Kerjakan yang terbaik dengan perhatian penuh. Nilai dari usahamu hadir bahkan sebelum hasilnya terlihat.']
];
const reflectionInterval=3*60*60*1000;
const jakartaHour=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Asia/Jakarta'});
const greetingForHour=hour=>hour<11?'Selamat pagi':hour<15?'Selamat siang':hour<18?'Selamat sore':'Selamat malam';
function dashboardGreeting(now=Date.now()){
 const hour=Number(jakartaHour.format(now));
 const greeting=greetingForHour(hour);
 const index=Math.floor((now+7*60*60*1000)/reflectionInterval)%dailyReflections.length;
 const [theme,reflection]=dailyReflections[index];
 const card=div('daily-greeting',
   h('span',{class:'daily-greeting-icon','aria-hidden':'true'},hour<18?'☀️':'🌙'),
   div('',h('h2',{},greeting+'! Semangat hari ini.'),p(reflection),h('small',{},'Terinspirasi dari '+theme)));
 card.dataset.reflection=String(index);
 return card;
}
function updateReflection(){
 const previous=document.querySelector('.daily-greeting');
 if(!previous)return;
 const next=dashboardGreeting();
 if(previous.dataset.reflection!==next.dataset.reflection||previous.querySelector('h2').textContent!==next.querySelector('h2').textContent){
   previous.replaceWith(next);
   animatePage(next);
 }
}
function animatePage(element){
 if(!element?.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 element.animate([{opacity:.72,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],
   {duration:220,easing:'ease-out'});
}
setInterval(updateReflection,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateReflection();});

function spotifyMedia(value){
 const text=value.trim();
 const match=/^spotify:(track|album|playlist):([a-zA-Z0-9]{22})$/.exec(text)||
   /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([a-zA-Z0-9]{22})(?:[?#].*)?$/.exec(text);
 return match?{type:match[1],id:match[2],uri:'spotify:'+match[1]+':'+match[2],url:'https://open.spotify.com/'+match[1]+'/'+match[2]}:null;
}
function spotifyPlayer(){
 const selectedKey='mw-spotify-media:'+accountEmail;
 const initial=spotifyMedia(localStorage.getItem(selectedKey)||'')||
   spotifyMedia('spotify:playlist:37i9dQZF1DX4sWSpwq3LiO');
 const holder=div('spotify-embed');
 const lyrics=h('a',{class:'btn small',target:'_blank',rel:'noopener noreferrer',href:initial.url},'Buka lirik di Spotify ↗');
 const mediaInput=input('spotify-media','Tempel link lagu, album, atau playlist Spotify');
 mediaInput.setAttribute('aria-label','Link lagu, album, atau playlist Spotify');
 const form=h('form',{class:'toolbar'},mediaInput,h('button',{type:'submit',class:'btn small'},'Muat'));
 const search=input('spotify-query','Cari judul lagu, artis, album, atau playlist');
 search.setAttribute('aria-label','Cari di Spotify');
 search.required=true;
 search.minLength=2;
 search.maxLength=150;
 const type=select('spotify-type',[{value:'track',label:'Lagu'},{value:'album',label:'Album'},{value:'playlist',label:'Playlist'}],'track');
 type.setAttribute('aria-label','Jenis hasil Spotify');
 const searchButton=h('button',{type:'submit',class:'btn primary small'},'Cari Spotify');
 const searchForm=h('form',{class:'toolbar'},search,type,searchButton);
 const results=div('spotify-results');
 results.setAttribute('aria-live','polite');
 const wrap=div('spotify-player',demo?null:searchForm,results,form,holder,div('row',lyrics));
 const load=next=>{
   lyrics.href=next.url;
   lyrics.textContent=next.type==='track'?'Buka lirik di Spotify ↗':'Buka pilihan ini di Spotify ↗';
   const frame=h('iframe',{
     title:'Pemutar Spotify',
     src:'https://open.spotify.com/embed/'+next.type+'/'+next.id,
     width:'100%',height:next.type==='track'?'152':'352',
     allow:'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
     referrerpolicy:'strict-origin-when-cross-origin'
   });
   holder.replaceChildren(frame);
   return frame;
 };
 form.addEventListener('submit',event=>{
   event.preventDefault();
   const next=spotifyMedia(mediaInput.value);
   if(!next){notify('Tempel link lagu, album, atau playlist dari open.spotify.com.',true);return;}
   localStorage.setItem(selectedKey,next.uri);
   mediaInput.value='';
   load(next);
 });
 searchForm.addEventListener('submit',async event=>{
   event.preventDefault();
   if(searchButton.disabled)return;
   searchButton.disabled=true;
   results.replaceChildren(p('Mencari di Spotify…','muted'));
   try{
     const {items}=await api('spotify-search',{q:search.value,type:type.value});
     results.replaceChildren(...(items.length?items.map(item=>div('metric-line',
       div('',h('strong',{},item.name),item.detail?p(item.detail,'muted'):null),
       btn('Muat ke pemutar',()=>{
         const next=spotifyMedia(item.uri);
         if(!next)return;
         localStorage.setItem(selectedKey,next.uri);
         const frame=load(next);
         results.replaceChildren(p(item.name+' dipilih. Gunakan tombol Play di pemutar Spotify.','muted'));
         frame.focus();
       },'small'))):[p('Hasil Spotify tidak ditemukan.','muted')]));
   }catch(error){
     results.replaceChildren(p(error.message,'muted'));
     if(error.message.includes('Hubungkan ulang'))results.append(h('a',{class:'btn small',href:'/api/workspace?action=spotify-connect'},'Hubungkan ulang Spotify'));
   }finally{searchButton.disabled=false;}
 });
 load(initial);
 return wrap;
}
function spotifyCard(){
 const content=div('row',loading());
 const openSpotify=h('a',{class:'btn small',href:'https://open.spotify.com/',target:'_blank',rel:'noopener noreferrer'},'Buka Spotify ↗');
 const paint=async()=>{
   try{
     const {configured,profile}=await api('spotify-status');
     content.replaceChildren(...[
       profile?p('Terhubung sebagai '+profile.name):null,
       profile?h('a',{class:'btn small',href:'https://open.spotify.com/user/'+encodeURIComponent(profile.id),target:'_blank',rel:'noopener noreferrer'},'Profil Spotify ↗'):null,
       configured&&!profile?h('a',{class:'btn primary small',href:'/api/workspace?action=spotify-connect'},'Hubungkan Spotify'):null,
       profile?btn('Putuskan koneksi',async()=>{
         try{await api('spotify-disconnect',{},true);await paint();}
         catch(e){notify(e.message,true);}
       },'small'):null,
       openSpotify,
       !configured?p('Koneksi akun menunggu konfigurasi Spotify Developer.','muted'):null
     ].filter(Boolean));
   }catch(e){content.replaceChildren(openSpotify,errorBox(e,paint));}
 };
 if(!demo)void paint();
 else content.replaceChildren(openSpotify);
 const card=panel('Musik dulu, baru kerja 🎧','Putar lagu atau playlist untuk menemani kerja.',content,spotifyPlayer());
 card.classList.add('print-ignore');
 return card;
}
const jakartaClock=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Asia/Jakarta',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'
});
let clockModel;
let clockNodes;
function clockDuration(ms){
 const seconds=Math.max(0,Math.ceil(ms/1000));
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function tickDashboardClock(){
 if(!clockNodes?.card.isConnected)return;
 const day=today(),now=Date.now();
 const start=Date.parse(day+'T00:00:00+07:00'),end=start+86400000;
 const {time,progress,remaining,next,totals,work}=clockNodes;
 time.textContent=jakartaClock.format(now)+' WIB';
 progress.value=now-start;
 remaining.textContent=clockDuration(end-now)+' tersisa hari ini';
 const shift=workWindow(day);
 work.textContent=now<shift.start?'Mulai kerja dalam '+clockDuration(shift.start-now):
   now<shift.end?'Sisa jam kerja '+clockDuration(shift.end-now):'Jam kerja hari ini selesai.';

 const model=clockModel?.day===day?clockModel:null;
 const events=model?.events?.rows?.filter(event=>event.start?.includes('T'))||[];
 const upcoming=events.find(event=>Date.parse(event.start)>now);
 const running=events.find(event=>Date.parse(event.start)<=now&&Date.parse(event.end)>now);
 next.textContent=running
   ? running.title+' · selesai dalam '+clockDuration(Date.parse(running.end)-now)
   : upcoming
     ? upcoming.title+' · mulai dalam '+clockDuration(Date.parse(upcoming.start)-now)
     : model?.events?.error?'Agenda Google Calendar gagal dimuat.'
       : model?.tasks?.rows?.length?'Task aktif hari ini · '+clockDuration(end-now)+' sebelum ganti hari':'';
 const elapsed=model?.events?.rows?.filter(event=>Date.parse(event.end?.includes('T')?event.end:(event.end||'')+'T00:00:00+07:00')<=now).length;
 const details=[];
 if(elapsed!=null)details.push(elapsed+' agenda berlalu');
 if(model?.tasks?.completed!=null)details.push(model.tasks.completed+' task diselesaikan');
 if(model?.tasks?.rows)details.push(model.tasks.rows.length+' task aktif');
 totals.textContent=details.join(' · ');
}
async function refreshDashboardClock(range,events,tasks){
 const day=today(),nodes=clockNodes;
 if(range.from!==day||range.to!==day){
   [events,tasks]=await Promise.all([
     api('calendar',{day,to:day}).catch(error=>({error})),
     api('calendar-tasks',{from:day,to:day,completed:'1'}).catch(error=>({error}))
   ]);
 }
 if(nodes!==clockNodes||view!=='dashboard')return;
 clockModel={day,events,tasks};
 tickDashboardClock();
}
function dashboardClock(range,events,tasks){
 const time=h('time',{class:'dashboard-clock-time'},jakartaClock.format(Date.now())+' WIB');
 const remaining=p('','muted'),next=p(''),totals=p('','muted'),work=p('');
 const progress=h('progress',{max:86400000,'aria-label':'Waktu yang sudah berlalu hari ini'});
 const card=panel('Jam kerja WIB','09.00–17.00 WIB',div('dashboard-clock',time,work,progress,remaining,next,totals));
 clockNodes={card,time,progress,remaining,next,totals,work};
 void refreshDashboardClock(range,events,tasks);
 queueMicrotask(tickDashboardClock);
 return card;
}
setInterval(tickDashboardClock,1000);
setInterval(updateAfterHours,10000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateAfterHours();});
function renderDashboard(d){
 const day=today(),range=dashboardDates();
 const isToday=range.from===day&&range.to===day;
 const retry=()=>navigate('dashboard');
 const weekly=d.weekly;
 const canCreate=role==='admin'&&!demo&&!menuPresentation;
 const periodDay=input('periodDay','',pksPeriodDay||day,'date');
 periodDay.setAttribute('aria-label','Tanggal dalam periode PKS');
 periodDay.addEventListener('change',()=>{pksPeriodDay=periodDay.value;navigate('dashboard');});
 const period=weekly?dateText(weekly.start)+' – '+dateText(weekly.end):'Periode belum tersedia di sheet tim';
 const shortcuts=canEditSheets()?[
   btn('Buat PKS',()=>navigate('pks-automation')),
   btn('Buat SPK One PP',()=>navigate('spk-one-pp')),
   btn('Buat Refund',()=>navigate('refund'))
 ]:[];
 return [heading('Dashboard kerja',dateText(day)+' · WIB',
   h('a',{class:'btn primary',href:'https://calendar.google.com/calendar/u/0/r/tasks',target:'_blank',rel:'noopener'},'Buka Google Tasks')),
 shortcuts.length?div('row dashboard-shortcuts',shortcuts):null,
 div(role==='guest'?'dashboard-intro-stack':'dashboard-intro',div('dashboard-intro-stack',dashboardGreeting(),dashboardClock(range,d.calendar,d.googleTasks)),role==='admin'?spotifyCard():null),
 div('cols dashboard-schedule',
   panel(isToday?'Agenda hari ini':'Agenda pada periode','Google Calendar · WIB',
     div('today-agenda',agendaList(d.calendar,retry)),
     div('row dashboard-schedule-actions',btn('Buka kalender',()=>openDaySource('calendar'),'small'),
       canCreate?btn('+ Tambah jadwal',()=>newEvent(),'small primary'):null)),
   panel(isToday?'Task hari ini':'Task pada periode','Google Tasks · diperbarui otomatis',
     div('today-tasks',todayTasks(d.googleTasks)),
     canCreate?div('row dashboard-schedule-actions',btn('+ Tambah task',async()=>{
       try{
         const lists=d.googleTasks.lists??(await api('calendar-tasks',range)).lists;
         if(view==='dashboard')newGoogleTask(lists||[],range.from);
       }catch(error){notify(error.message,true);}
     },'small primary')):null)),
 panel('Rentang data Dashboard','Pilih satu tanggal untuk melihat periode PKS yang memuat tanggal tersebut di sheet tim.',
   dateControls(range,next=>{viewDates.set('dashboard',next);navigate('dashboard');}),field('Tanggal dalam periode PKS',periodDay)),
 div('kpis',div('today-agenda-count',agendaCount(d.calendar,range)),div('today-task-count',todayTaskCount(d.googleTasks)),clickableKpi(kpi(pksPeriodDay&&pksPeriodDay!==day?'Sent PKS pada periode':'Sent PKS minggu ini',weekly?.sent==null?'—':number(weekly.sent),period),weekly?()=>openPksWeek(weekly,false):null),clickableKpi(kpi(pksPeriodDay&&pksPeriodDay!==day?'Sign PKS pada periode':'Sign PKS minggu ini',weekly?.signed==null?'—':number(weekly.signed),period),weekly?()=>openPksWeek(weekly,true):null)),
 teamAcquisition(d,retry)];
}
function renderPresentation(s){app.replaceChildren(div('presentation',div('presentation-top',div('row',div('brand-icon','MW'),div('',h('div',{class:'eyebrow'},'PRIMAKU · MEETING VIEW'),h('h1',{},'Acquisition Overview')),healthDoodle('presentation')),div('row',h('span',{class:'badge good'},'Read-only • Guest-safe'),btn('↻ Refresh',()=>navigate('presentation')),pdfButton('Acquisition Overview',()=>document.querySelector('.presentation')),role==='admin'?btn('+ Jadwal baru',()=>newEvent(),'primary'):null,btn(role==='admin'||guestScope==='workspace'?'Kembali ke Workspace':'Keluar',()=>role==='admin'||guestScope==='workspace'?navigate('dashboard'):logout()))),p('Ringkasan data workspace · '+dateText(today())+' · WIB','muted'),teamAcquisition({summary:s,sentTotal:s.sentTotal,signedTotal:s.signedTotal},()=>navigate('presentation')),panel('Sebaran area','Agregat data tanpa nama klinik atau tautan dokumen',bars(s.byArea,Math.max(...s.byArea.map(x=>x[1]),1))),p('Mode presentasi tidak menampilkan catatan, kontak, email, agenda pribadi, atau file PKS.','muted')));}
function renderClinics(d){
 const search=input('q','Cari nama, alamat, PIC, atau isi kolom lain',clinicState.q);
 const metricOptions=d.metricDetail?.options||[];
 const progressOptions=d.progressOptions||d.statuses.map(label=>({label,value:label}));
 const stat=select('status',[
   {label:'Semua progress',value:''},
   ...metricOptions.map(label=>({label,value:'metric:'+label})),
   ...progressOptions.map(option=>metricOptions.some(metric=>metric.toLowerCase()===option.label.toLowerCase())
     ?{...option,label:option.label+' · status saat ini'}:option)
 ],d.metricDetail?'metric:'+clinicState.metric:
   d.progressOptions?String(clinicState.status||'').toLowerCase().trim().replace(/\s+/g,' '):clinicState.status);
 stat.setAttribute('aria-label','Progress atau metrik akuisisi');
 const applyStatus=status=>{
   const metric=status.startsWith('metric:')?status.slice(7):'';
   const clearPeriod=Boolean((clinicState.metric&&!metric)||(clinicState.weekly&&status!==clinicState.status.toLowerCase()));
   clinicState={...clinicState,...(clearPeriod?{from:'',to:'',weekly:''}:{}),
     q:search.value,status:metric?'':status,metric,page:1};
   navigate('clinics');
 };
 const filter=()=>applyStatus(stat.value);
 search.addEventListener('keydown',e=>{if(e.key==='Enter')filter();});
 stat.addEventListener('change',filter);
 const missing=d.missingPksDate;
 const missingRows=new Set(missing?.clinics.map(clinic=>clinic.row));
 const pksStatus=missing?.status==='sent pks'?'Sent PKS':'Sign PKS';
 const missingNotice=missing?.clinics.length?h('details',{class:'notice'},
   h('summary',{},number(missing.clinics.length)+' klinik '+pksStatus+' belum punya tanggal PKS'),
   p('Kolom '+d.columns[missing.column]+' kosong di spreadsheet tim. Daftar ini mencakup seluruh klinik dengan status tersebut.'),
   h('ul',{},missing.clinics.map(clinic=>h('li',{},d.source
     ?link(clinic.name,d.source+'&range='+missing.letter+clinic.row):clinic.name)))):
   missing?div('notice success','✓ Berhasil! Semua klinik berstatus '+pksStatus+' sudah memiliki tanggal '+pksStatus+'.'):null;
 const refilter=()=>{clinicState.page=1;navigate('clinics');};
 const grid=table(filterColumns(d.columns,'clinics',refilter,(column,query)=>api('clinics',{choiceColumn:column,...query})),d.rows.map(({cells,row})=>d.columns.map((_,i)=>{
   const value=isBlankData(cells[i])?'':cells[i];
   if(i===d.clinicNameColumn&&d.source)return div('',link(String(value),d.source+'&range='+d.clinicNameLetter+row),
     div('',sheetRowActions({source:'clinics',gid:String(d.gid)},row,cells,d.columns,()=>navigate('clinics'))));
   if(i===(d.progressColumn??7)&&value)return div('',badge(value),missingRows.has(row)?p('Tanggal PKS belum diisi','muted'):null);
   if(d.checkboxColumns?.includes(i)&&['TRUE','FALSE'].includes(String(value).toUpperCase())){
     const checked=String(value).toUpperCase()==='TRUE';
     return h('span',{class:checked?'clinic-check checked':'clinic-check',role:'img','aria-label':checked?'Dicentang':'Tidak dicentang'},checked?'☑':'☐');
   }
   return value===''?'—':value;
 })));
 grid.classList.add('clinic-grid');
 if(d.rows.length){
   grid.tabIndex=0;
   grid.setAttribute('aria-label','Tabel klinik. Geser horizontal untuk melihat semua kolom.');
 }
 const move=step=>{clinicState.page=d.page+step;navigate('clinics');};
 return [
   heading('Data Akuisisi Klinik','Spreadsheet tim · Data Akuisisi Klinik',
     canEditSheets()?btn('Buat SPK One PP',()=>navigate('spk-one-pp')):null,
     pivotButton('Data Akuisisi Klinik','clinics',{...clinicState,...filterParams('clinics')}),pdfButton('Data Akuisisi Klinik',()=>exportTableRows('clinics',{...clinicState,...filterParams('clinics')})),addSheetRow({source:'clinics',gid:String(d.gid)},d.columns,()=>navigate('clinics'),d.dateColumns,d.clinicNameColumn,d.checkboxColumns),d.source?link('Buka spreadsheet tim ↗',d.source,'btn'):null),
   onePPReviewNotice(),
   !d.metricDetail&&d.progressChart?.length?panel('Progress Akuisisi BV',null,
     statusDonut(d.progressChart,stat.value,applyStatus),
     stat.value?btn('Hapus filter progress',()=>applyStatus(''),'small'):null):null,
   missingNotice,
   panel('Database klinik',number(d.total)+' hasil · Geser tabel untuk melihat semua '+d.columns.length+' kolom',
     div('toolbar',div('search',search),stat,btn('Cari',filter,'primary'),resetFilters('clinics',refilter)),
     sheetDuplicateNotice({source:'clinics',gid:String(d.gid)},d.columns,d.duplicateCount,()=>navigate('clinics'),clinicState.q),
     d.metricDetail?null:dateControls({...clinicState,dateColumn:clinicState.weekly?String(d.missingPksDate?.column??''):clinicState.dateColumn},range=>{
       const {from,to,dateColumn}=range;
       clinicState={...clinicState,from,to,dateColumn,weekly:'',metric:'',page:1};
       navigate('clinics');
     },(d.dateColumns||[]).map(i=>({value:String(i),label:d.columns[i]}))),
     clinicState.weekly?p('Periode dan aturan hitung mengikuti Dashboard Data Klinik tim.','muted'):null,
     d.metricDetail?div('notice',h('strong',{},clinicState.metric),
       p(clinicState.from?dateText(clinicState.from)+' – '+dateText(clinicState.to):'Total di sheet'),
       p(number(d.total)+' klinik cocok · '+number(d.metricDetail.matches)+' catatan cocok'+
         (d.metricDetail.expected==null?'':' · '+number(d.metricDetail.expected)+' di Dashboard Data Klinik')),
       btn('Hapus filter metrik',()=>applyStatus(''),'small')):null,grid,
     div('pager',sheetPageSummary(d),
       div('row',btn('←',()=>move(-1),'small',{disabled:d.page<=1}),
         btn('→',()=>move(1),'small',{disabled:d.page*d.size>=d.total}))))
 ];
}
function pksSyncNotice(sync){
 if(!sync)return null;
 const {latest,success,day}=sync;
 const timestamp=entry=>dateText(entry.at.slice(0,10))+(entry.at.length>10?' · '+entry.at.slice(11,16)+' WIB':'');
 const syncedToday=latest?.status==='Selesai'&&latest.at.startsWith(day);
 return div(syncedToday?'notice success':'notice',
   h('strong',{},syncedToday?'Sinkronisasi Gmail selesai hari ini':!latest?'Belum ada log sinkronisasi Gmail':
     latest.at.startsWith(day)?'Sinkronisasi Gmail hari ini '+String(latest.status).toLowerCase():
       'Belum ada log sinkronisasi Gmail hari ini'),
   latest?p('Percobaan terakhir '+timestamp(latest)+' · '+latest.status):null,
   success&&!syncedToday?p('Sinkronisasi berhasil terakhir '+timestamp(success)):null);
}
function renderPks(d){const s=filterByDate(d.rows,getDates('pks'),row=>row.submitted),filter=input('q','Cari nama klinik atau file'),status=select('status',[{label:'Semua status',value:''},'PENDING','RETURNED','SIGNED VERIFIED','NEED REVIEW']),holder=div('');const paint=()=>{const q=filter.value.toLowerCase(),st=status.value,rows=s.filter(r=>(!q||(r.name+' '+r.filename).toLowerCase().includes(q))&&(!st||r.status===st));holder.replaceChildren(table(['Klinik','Pengajuan','Dikembalikan','Status','PDF / Email','Verifikasi'],rows.map(r=>[r.name,dateText(r.submitted),dateText(r.returned),div('',badge(r.status),r.status==='PENDING'?h('small',{class:'muted'},' '+(Number.isFinite(Number(r.age))&&r.age!==''?r.age+' hari':'')):null),div('row',link('PDF',r.pdf),link('Ajukan',r.submission),link('Balasan',r.reply)),div('row',h('small',{},r.verification||'—'),role==='admin'?btn('Review',()=>editPks(r),'small'):null)])));};filter.addEventListener('input',paint);status.addEventListener('change',paint);paint();return [heading('Monitoring PKS','Pengembalian PKS internal dari Bu Mariani',
 d.source?link('Buka tab PKS Monitoring ↗',d.source,'btn'):null,
 d.logSource?link('Buka Sync Log ↗',d.logSource,'btn small'):null,
 btn('Muat ulang data',()=>navigate('pks'),'small'),
 localPivotButton('Monitoring PKS',['Klinik','Pengajuan','Dikembalikan','Status','Hari pending','Verifikasi'],()=>s
   .filter(r=>(r.name+' '+r.filename).toLowerCase().includes(filter.value.toLowerCase())&&(!status.value||r.status===status.value))
   .map(r=>[r.name,r.submitted,r.returned,r.status,isBlankData(r.age)?null:Number(r.age),r.verification]))),pksSyncNotice(d.sync),localDateControls('pks'),div('kpis',kpi('Total',number(s.length),'Data monitoring'),kpi('Returned / Verified',number(s.filter(r=>['RETURNED','SIGNED VERIFIED'].includes(r.status)).length),'Dokumen dikembalikan'),kpi('Pending',number(s.filter(r=>r.status==='PENDING').length),'Belum ada balasan cocok'),kpi('Signed Verified',number(s.filter(r=>r.status==='SIGNED VERIFIED').length),'Verifikasi manual')),div('notice','Returned bukan bukti bahwa tanda tangan sudah diperiksa. Review hanya setelah membuka dokumen asli.'),panel('Register PKS','PDF tersimpan di Drive; data email diperbarui Apps Script.',div('toolbar',div('search',filter),status),holder)];}
function editPks(r){const f=h('form',{},div('form-grid',field('Verifikasi',select('verification',['Belum diverifikasi','Terverifikasi','Perlu review'],['Belum diverifikasi','Terverifikasi','Perlu review'].includes(r.verification)?r.verification:'Belum diverifikasi'),true),field('Catatan',textArea('note',r.note),true)),p('Pilih Terverifikasi hanya setelah mengecek dokumen secara manual.','muted'),r.pdf?link('Buka PDF asli ↗',r.pdf):p('PDF belum ada.','muted'));showModal(r.name,'Verifikasi internal',submitForm(f,async v=>{await api('pks-update',{...v,row:r.row,name:r.name,expectedVerification:r.verification,expectedNote:r.note},true);notify('Verifikasi disimpan.');await navigate('pks');}));}
function renderRekap(d){let q=input('q','Cari nama dokumen'),holder=div('');const paint=()=>{let rs=filterByDate(d.rows,getDates('rekap'),row=>row.date).filter(r=>String(r.name).toLowerCase().includes(q.value.toLowerCase()));holder.replaceChildren(p(`${number(rs.length)} dokumen`,'muted'),table(['Nama file','Tanggal diubah','Ukuran (KB)','Dokumen'],rs.map(r=>[r.name,r.date||'—',r.size??'—',link('Buka PDF ↗',r.url)])));};q.addEventListener('input',paint);paint();return [heading('Arsip PKS','Metadata dokumen dari Rekap PKS',d.source?link('Buka tab Rekap PKS ↗',d.source,'btn'):null),panel('Dokumen kerja sama','Tanggal diubah · akses file mengikuti izin Google Drive.',localDateControls('rekap'),q,
 localPivotButton('Arsip PKS',['Nama file','Tanggal diubah','Ukuran (KB)'],()=>filterByDate(d.rows,getDates('rekap'),r=>r.date)
   .filter(r=>String(r.name).toLowerCase().includes(q.value.toLowerCase())).map(r=>[r.name,r.date,r.size])),holder)];}
function renderCalendar(d){
 const list=div('');
 const search=input('calendar-search','Cari agenda, nama atau email tamu, lokasi, atau link Meet');
 search.setAttribute('aria-label','Cari agenda dan tamu');
 const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'});
 const clock=new Intl.DateTimeFormat('id-ID',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
 const paint=()=>{
   const grouped=new Map();
   const query=search.value.trim().toLowerCase();
   for(const event of d.rows){
     const attendees=event.attendees||[];
     const searchable=[event.title,event.location,event.description,event.meet,...attendees.flatMap(p=>[p.name,p.email])];
     if(query&&!searchable.some(value=>String(value||'').toLowerCase().includes(query)))continue;
     const timed=event.start.includes('T');
     const date=timed?localDay.format(new Date(event.start)):event.start;
     if(!grouped.has(date))grouped.set(date,[]);
     grouped.get(date).push(div('event',div('time',timed?clock.format(new Date(event.start)):'Sepanjang hari'),
       div('event-detail',h('strong',{},event.title),event.location?p(event.location,'muted'):null,
         attendees.length?p(attendees.map(p=>p.name||p.email).join(', '),'muted'):null,
         event.description?h('details',{},h('summary',{},'Deskripsi'),p(event.description,'note-text')):null,
         div('row',meetButton(event),event.url?link('Buka di Calendar ↗',event.url):null,
           (event.attachments||[]).map(file=>link(file.title||'Lampiran ↗',file.url))))));
   }
   const events=[...grouped.entries()].map(([date,rows])=>div('day-group',h('h3',{},dateText(date)),rows));
   list.replaceChildren(...(events.length?events:[div('empty','Tidak ada agenda yang cocok.')]));
 };
 search.addEventListener('input',paint);paint();
 const {day,to}=calendarDates();
 return [heading('Google Calendar','Agenda · Asia/Jakarta',role==='admin'?btn('+ Jadwal baru',()=>newEvent(),'primary'):null),
   panel('Agenda terhubung','Google Calendar',dateControls({from:day,to},range=>{
     viewDates.set('calendar',range);navigate('calendar');
   }),search,list),
   panel('Task pada rentang yang sama','Google Tasks',d.tasks.error?errorBox(d.tasks.error,()=>navigate('calendar')):[
     role==='admin'?btn('+ Task baru',()=>newGoogleTask(d.tasks.lists||[],day),'small'):null,
     localPivotButton('Google Tasks',['Task','Daftar','Jatuh tempo','Status'],()=>d.tasks.rows.map(r=>[r.title,r.list,r.due,r.status])),
     taskMeetingTable(d.tasks.rows)])];
}
function taskMeetingTable(rows){
 return table(['Task','Daftar','Tanggal','Aksi'],rows.map(task=>[
   task.title,task.list,dateText(task.due),div('row',completeTaskButton(task),role==='admin'?btn('Jadwalkan meeting',()=>newEvent(task),'small'):null)
 ]));
}
function newGoogleTask(lists,day){
 const fromDashboard=view==='dashboard';
 if(!lists.length){notify('Buat daftar di Google Tasks terlebih dahulu.',true);return;}
 const title=input('title','Tambahkan judul');
 title.required=true;
 title.maxLength=1024;
 const date=input('due','',day,'date');
 date.required=true;
 const note=textArea('notes','','Deskripsi atau tautan Google Drive');
 note.maxLength=8192;
 const list=select('list',lists.map(item=>({value:item.id,label:item.title})),lists[0].id);
 const form=h('form',{},div('form-grid',field('Judul',title,true),field('Tanggal',date),
   field('Daftar task',list),field('Deskripsi atau tautan',note,true)));
 showModal('Task baru','Tugas disimpan langsung ke Google Tasks akun kerja PrimaKu.',
   submitForm(form,async values=>{
     const task=await api('calendar-task-create',values,true);
     if(fromDashboard){
       await refreshTodayTasks(true);
     }else{
       viewDates.set('calendar-tasks',{from:task.due,to:task.due});
       await navigate('calendar-tasks');
     }
     notify('Task tersimpan di Google Tasks.');
   },'Simpan task'));
}
function renderTaskRange(d){
 return [
   heading('Google Tasks','Task aktif berdasarkan tanggal',role==='admin'?btn('+ Task baru',()=>newGoogleTask(d.lists||[],taskDates().from),'primary'):null),
   panel('Daftar task','Google Tasks',dateControls(taskDates(),range=>{
     viewDates.set('calendar-tasks',range);navigate('calendar-tasks');
   }),localPivotButton('Google Tasks',['Task','Daftar','Jatuh tempo','Status'],()=>d.rows.map(r=>[r.title,r.list,r.due,r.status])),
   taskMeetingTable(d.rows))
 ];
}
function meetingGuests({label="Tambahkan tamu",single=false,refund=false,onSelectionChange=()=>{}}={}){
 const search=input('guestSearch','Ketik nama atau alamat email');
 search.setAttribute('aria-label',label+' · cari nama atau email');
 const matches=div('guest-results');
 const selected=div('row');
 const invite=h('input',{type:'checkbox',name:'invite'});
 const guests=new Map();
 let timer,revision=0;
 function paint(){
   selected.replaceChildren(...[...guests.values()].map(person=>btn(person.name+' ×',()=>{
     guests.delete(person.email);paint();onSelectionChange();
   },'small',{'aria-label':'Hapus tamu '+person.name})));
 }
 function add(person){
   if(single)guests.clear();
   guests.set(person.email,person);
   search.value='';
   revision++;
   matches.replaceChildren();
   paint();
   onSelectionChange();
 }
 function query(){
   clearTimeout(timer);
   const version=++revision;
   const value=search.value.trim();
   matches.replaceChildren();
   const defaults=refund?[{email:'indira@primaku.com',name:'Indira'},{email:accountEmail,name:profile.name||accountEmail}]:[];
   const known=defaults.filter(person=>!guests.has(person.email)&&[person.name,person.email].some(text=>text.toLowerCase().includes(value.toLowerCase())));
   const personButton=person=>btn(div('guest-person',h('strong',{},person.name),h('small',{},person.email)),()=>add(person),'ghost');
   if(!value){
     matches.append(...known.map(personButton));
     return;
   }
   const manual=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(value)?
     btn('Tambahkan '+value,()=>add({email:value.toLowerCase(),name:value}),'small'):null;
   matches.append(...known.map(personButton));
   if(manual)matches.append(manual);
   timer=setTimeout(async()=>{
     try{
       const {rows}=await api('calendar-guests',{q:value});
       if(version!==revision||!matches.isConnected)return;
       const people=[...new Map([...known,...rows].filter(person=>!guests.has(person.email)&&
         (!refund||person.email.endsWith('@primaku.com'))).map(person=>[person.email,person])).values()];
       matches.replaceChildren(...people.map(personButton),...(manual?[manual]:[]));
       if(!people.length&&!manual)matches.append(p('Nama tidak ditemukan di direktori. Coba email lengkap.','muted'));
     }catch(error){
       if(version===revision&&matches.isConnected){
         matches.replaceChildren(...known.map(personButton),p(error.message+' Email lengkap bisa ditambahkan langsung.','muted'),...(manual?[manual]:[]));
       }
     }
   },250);
 }
 search.addEventListener('input',query);
 if(refund)search.addEventListener('focus',query);
 search.addEventListener('keydown',event=>{
   if(event.key==='Enter'){event.preventDefault();matches.querySelector('button')?.click();}
 });
 return {section:div('meeting-guests',field(label,search),matches,selected,
   refund?null:h('label',{class:'row'},invite,'Kirim undangan ke tamu yang dipilih')),guests,invite,search,restore(people){
   guests.clear();
   search.value='';
   revision++;
   matches.replaceChildren();
   for(const person of people)guests.set(person.email,person);
   paint();
 }};
}
function newEvent(task=null){
 const fromDashboard=view==='dashboard';
 const day=task?.due||(fromDashboard?dashboardDates().from:calendarDates().day);
 const {section,guests,invite,search}=meetingGuests();
 const meet=h('input',{name:'meet',type:'checkbox',checked:true});
 const requestId=crypto.randomUUID();
 const form=h('form',{},div('form-grid',
   field('Judul',input('title','Meeting / agenda',task?.title||''),true),
   field('Mulai (WIB)',input('start','',day+'T09:00','datetime-local')),
   field('Selesai (WIB)',input('end','',day+'T10:00','datetime-local')),
   field('Lokasi',input('location','Opsional')),
   field('Ketersediaan',select('availability',[{value:'busy',label:'Sibuk'},{value:'free',label:'Tersedia'}],'busy')),
   field('Visibilitas',select('visibility',[{value:'default',label:'Default kalender'},{value:'private',label:'Pribadi'}],'default')),
   field('Deskripsi',textArea('note',task?.notes||''),true),
   field('Lampiran Drive / Docs',textArea('attachments','','Satu tautan per baris'),true)),
   h('label',{class:'row'},meet,'Buat link Google Meet otomatis'),section);
 showModal(task?'Jadwalkan meeting dari task':'Jadwal baru','Jadwal dibuat di Google Calendar akun kerja PrimaKu.',
   submitForm(form,async values=>{
     if(search.value.trim())throw Error('Pilih hasil pencarian tamu atau kosongkan kolom pencarian.');
     if(guests.size&&!invite.checked)throw Error('Centang Kirim undangan untuk menambahkan tamu.');
     const result=await api('calendar-create',{
       ...values,requestId,meet:meet.checked,invite:invite.checked,guests:[...guests.keys()],
       attachments:values.attachments.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
     },true);
     if(fromDashboard){
       await refreshTodayTasks(true);
     }else{
       const start=values.start.slice(0,10);
       viewDates.set('calendar',{from:start,to:values.end.slice(0,10)});
       await navigate('calendar');
     }
     notify(result.meetStatus==='failure'?'Jadwal tersimpan. Google gagal membuat link Meet.':
       result.meetStatus==='pending'?'Jadwal tersimpan. Google sedang membuat link Meet.':'Jadwal tersimpan di Google Calendar.');
     if(result.meetStatus==='pending')setTimeout(()=>{
       if(fromDashboard)void refreshTodayTasks(true);
       else if(view==='calendar'&&!modal.open)navigate('calendar',false);
     },4500);
   },'Buat jadwal'));
}
function downloadRefundFile(file){
 const bytes=Uint8Array.from(atob(file.data),char=>char.charCodeAt(0));
 const url=URL.createObjectURL(new Blob([bytes],{type:file.mime}));
 const download=h('a',{href:url,download:file.name});
 document.body.append(download);
 download.click();
 download.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function drawRefundSignature(onUse){
 const canvas=h('canvas',{class:'refund-signature-pad',width:720,height:260,'aria-label':'Kanvas tanda tangan'});
 const ctx=canvas.getContext('2d');
 if(!ctx){notify('Kanvas tidak tersedia di browser ini.',true);return;}
 const strokes=[];
 let pointer=null;
 function paint(){
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.strokeStyle=ctx.fillStyle='#18222b';
   ctx.lineWidth=4;
   ctx.lineCap=ctx.lineJoin='round';
   for(const stroke of strokes){
     const [first,...rest]=stroke;
     ctx.beginPath();
     if(!rest.length){
       ctx.arc(first.x,first.y,2,0,Math.PI*2);
       ctx.fill();
       continue;
     }
     ctx.moveTo(first.x,first.y);
     for(const point of rest)ctx.lineTo(point.x,point.y);
     ctx.stroke();
   }
   undo.disabled=clear.disabled=use.disabled=!strokes.length||pointer!==null;
 }
 const undo=btn('Urungkan',()=>{strokes.pop();paint();},'small');
 const clear=btn('Bersihkan',()=>{strokes.length=0;paint();},'small');
 const use=btn('Gunakan tanda tangan',()=>{
   if(!strokes.length||pointer!==null)return;
   let left=canvas.width,right=0,top=canvas.height,bottom=0;
   for(const stroke of strokes)for(const {x,y} of stroke){
     left=Math.min(left,x);
     right=Math.max(right,x);
     top=Math.min(top,y);
     bottom=Math.max(bottom,y);
   }
   const x=Math.max(0,Math.floor(left)-9),y=Math.max(0,Math.floor(top)-9);
   const width=Math.min(canvas.width,Math.ceil(right)+9)-x;
   const height=Math.min(canvas.height,Math.ceil(bottom)+9)-y;
   const scale=Math.min(1,360/Math.max(width,height));
   const output=h('canvas',{width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))});
   output.getContext('2d').drawImage(canvas,x,y,width,height,0,0,output.width,output.height);
   onUse(output.toDataURL('image/png'));
   modal.close();
 },'primary');
 function point(event){
   const rect=canvas.getBoundingClientRect();
   return {x:Math.max(0,Math.min(canvas.width,(event.clientX-rect.left)*canvas.width/rect.width)),
     y:Math.max(0,Math.min(canvas.height,(event.clientY-rect.top)*canvas.height/rect.height))};
 }
 canvas.addEventListener('pointerdown',event=>{
   if(pointer!==null||event.button!==0)return;
   event.preventDefault();
   pointer=event.pointerId;
   canvas.setPointerCapture(pointer);
   strokes.push([point(event)]);
   paint();
 });
 canvas.addEventListener('pointermove',event=>{
   if(event.pointerId!==pointer)return;
   const samples=event.getCoalescedEvents?.();
   strokes.at(-1).push(...(samples?.length?samples:[event]).map(point));
   paint();
 });
 function finish(event){
   if(event.pointerId!==pointer)return;
   if(event.type==='pointerup')strokes.at(-1).push(point(event));
   pointer=null;
   paint();
 }
 for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,finish);
 paint();
 showModal('Gambar tanda tangan','Gunakan mouse, trackpad, atau layar sentuh.',
   div('refund-signature-drawing',canvas,div('row',undo,clear),div('form-footer',btn('Batal',()=>modal.close(),'small'),use)));
}
function renderSpkOnePP(){
 const controls=[
   ['name','Nama penandatangan'],['title','Jabatan'],['clinic','Nama klinik'],
   ['address','Alamat klinik'],['date','Tanggal surat','date']
 ].map(([name,label,type='text'])=>{
   const control=input(name,'',type==='date'?today():'',type);
   control.required=true;
   control.maxLength=400;
   return field(label,control);
 });
 const submit=h('button',{type:'submit',class:'btn primary'},'Buat dan unduh SPK');
 const result=div('row');
 const form=h('form',{},div('form-grid',controls),div('row',submit),result);
 form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   submit.disabled=true;
   result.replaceChildren();
   try{
     const file=await api('spk-one-pp-create',formVals(form),true);
     downloadRefundFile(file);
     result.append(btn('Unduh ulang',()=>downloadRefundFile(file),'small'));
   }catch(error){notify(error.message,true);}
   finally{submit.disabled=false;}
 });
 return [btn('← Data Akuisisi Klinik',()=>navigate('clinics'),'small'),
   heading('Buat SPK One PP','Akuisisi Task'),
   panel('Data klinik',null,form)];
}
function renderPksAutomation(){
 const controls=[
   ['clinic','Nama klinik / partner'],['address','Alamat partner'],
   ['contact','Nama korespondensi'],['phone','No. telepon','tel'],['email','Email korespondensi','email'],
   ['bank','Bank'],['account','No. rekening'],['holder','Nama pemilik rekening'],
   ['effective','Tanggal efektif','date'],['signer','Nama penandatangan (opsional)'],
   ['title','Jabatan penandatangan (opsional)']
 ].map(([name,label,type='text'])=>{
   const value=name==='effective'?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(new Date()):'';
   const control=input(name,'',value,type);
   control.required=!['signer','title'].includes(name);
   control.maxLength=400;
   return field(label,control);
 });
 const submit=h('button',{type:'submit',class:'btn primary'},'Buat dan unduh PKS');
 const result=div('row');
 const form=h('form',{},div('form-grid',controls),div('row',submit),result);
 let pending=false;
 form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(pending)return;
   pending=true;
   submit.disabled=true;
   try{
     const file=await api('pks-create',formVals(form),true);
     result.replaceChildren(p('Nomor '+file.number),btn('Unduh ulang',()=>downloadRefundFile(file),'small'),
       btn('Buat PKS baru',()=>{form.reset();result.replaceChildren();submit.disabled=false;},'small'));
     downloadRefundFile(file);
   }catch(error){submit.disabled=false;notify(error.message,true);}
   finally{pending=false;}
 });
 return [heading('Buat PKS','Akuisisi Task'),
   panel('Data partner','Nomor perjanjian dibuat otomatis. Masa berlaku satu tahun sejak tanggal efektif.',form)];
}
let refundSaveQueue=Promise.resolve();
const refundSubjectDate=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'long',year:'numeric'});
const defaultRefundSubject=(date=new Date())=>'Refund Vaccine - '+refundSubjectDate.format(date);
function renderGuestRefund({rows}){
 return [heading('Riwayat Refund','Ringkasan pengajuan · Hanya lihat'),
   panel('Pengajuan refund',null,table(['Klinik','Tanggal','Status'],rows.map(row=>[
     row.clinic,new Date(row.savedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}),row.sent?'Terkirim':'Riwayat lama'
   ])))];
}
function renderRefund(data){
 const signatureKey='mw-refund-signature:'+accountEmail;
 const imageKey=signatureKey+':form-image';
 let formSignature=localStorage.getItem(imageKey)||'';
 const signatureFile=h('input',{type:'file',accept:'image/png,image/jpeg'});
 const signaturePreview=div('');
 const signature=textArea('signature',localStorage.getItem(signatureKey)||'','Nama, jabatan, dan kontak sesuai signature kamu');
 signature.maxLength=1000;
 const controls=[
   ['clinic','Nama Klinik','text',true,200],['bookingCode','Kode Booking','text',true,100],
   ['name','Nama Pasien','text',true,200],['email','Email pasien','email',true,200],
   ['account','No. Rekening','text',true,70],['bank','Bank','text',true,100],
   ['holder','Atas Nama','text',true,200],['amount','Nominal refund','text',true,22],
   ['nik','No. NIK','text',false,40],['npwp','NPWP','text',false,40],
   ['reference','Nomor formulir','text',false,100]
 ].map(([key,label,type,required,length])=>{
   const control=input(key,'','',type);
   control.required=required;
   control.maxLength=length;
   control.setAttribute('aria-label',label);
   if(key==='amount'){
     control.inputMode='numeric';
     control.placeholder='Rp 985.000';
     control.addEventListener('input',()=>{
       const digits=control.value.replace(/\D/g,'').slice(0,15);
       control.value=digits?'Rp '+number(Number(digits)):'';
     });
   }
   return field(label,control);
 });
 const reason=textArea('reason');
 reason.required=true;
 reason.maxLength=1200;
 const proof=h('input',{type:'file',accept:'image/png,image/jpeg,application/pdf'});
 const recipient=meetingGuests({label:'Kepada',single:true,refund:true,onSelectionChange:scheduleDraft});
 const cc=meetingGuests({label:'CC',refund:true,onSelectionChange:scheduleDraft});
 const submitter=input('submitterName','Nama di kolom Diajukan',localStorage.getItem(signatureKey+':name')||profile.name||'Andrian Wicaksono');
 submitter.maxLength=120;
 const salutation=input('salutation','Contoh: Bu Indira','Bu Indira');
 salutation.maxLength=100;
 salutation.defaultValue=salutation.value;
 const subject=input('subject','',defaultRefundSubject());
 subject.maxLength=180;
 subject.defaultValue=subject.value;
 const message=textArea('message');
 message.maxLength=6000;
 message.rows=12;
 let edited=false;
 const actions=div('row');
 const links=div('row');
 const signatureInEmail=p('','note-text muted');
 let processing=false;
 const form=h('form',{},
   div('form-grid',controls,field('Alasan Cancel',reason,true),field('Bukti pembayaran (PNG, JPG, atau PDF, maks. 2 MB)',proof,true)),
   h('h3',{},'Email refund'),recipient.section,cc.section,
   div('form-grid',field('Sapaan penerima',salutation),field('Subjek',subject),field('Isi email',message,true)),
   signatureInEmail,actions,links);
 function paintSignature(){
   signatureInEmail.textContent=signature.value.trim();
   signaturePreview.replaceChildren(...(formSignature?[h('img',{class:'refund-signature-preview',src:formSignature,alt:'Pratinjau tanda tangan formulir'})]:[]));
 }
 const storageStatus=p(data.storage.error?data.storage.error.message:'','muted');
 const historySelect=h('select',{'aria-label':'Riwayat refund'});
 let history=data.storage.history||[];
 let saveTimer,dirty=false;
 function showHistory(){
   historySelect.replaceChildren(h('option',{value:''},'Pilih riwayat…'),...history.map((record,index)=>
     h('option',{value:String(index)},[record.fields.clinic||record.fields.name||'Refund',record.sentId?'Terkirim':'Riwayat lama',
       new Date(record.savedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})].join(' · '))));
 }
 function restoreDraft(record,replay=false){
   if(!record)return;
   for(const [key,value] of Object.entries(record.fields)){
     const control=form.elements.namedItem(key);
     if(control)control.value=value;
   }
   if(!subject.value||subject.value==='Pengajuan Refund'){
     subject.value=defaultRefundSubject(replay?new Date():new Date(record.savedAt));
   }else if(replay&&/^Refund Vaccine - \d{2} \p{L}+ \d{4}$/u.test(subject.value)){
     subject.value=defaultRefundSubject();
   }
   if(record.fields.submitterName)submitter.value=record.fields.submitterName;
   recipient.restore(record.to);
   cc.restore(record.cc);
   edited=Boolean(record.sentId)||record.edited;
   updateMessage();
 }
 function draftSnapshot(){
   const snapshot={fields:{...formVals(form),submitterName:submitter.value},edited,
     to:[...recipient.guests.values()],cc:[...cc.guests.values()]};
   delete snapshot.fields.proof;
   delete snapshot.fields.guestSearch;
   return snapshot;
 }
 function queueDraft(snapshot){
   const job=refundSaveQueue.catch(()=>{}).then(()=>api('refund-history',snapshot,true));
   refundSaveQueue=job;
   return job;
 }
 async function saveDraft(){
   clearTimeout(saveTimer);
   if(!dirty)return;
   dirty=false;
   storageStatus.textContent='Menyimpan draf…';
   try{
     await queueDraft(draftSnapshot());
     storageStatus.textContent='Draf tersimpan.';
   }catch(error){
     dirty=true;
     storageStatus.textContent=error.message;
   }
 }
 function resetSentForm(){
   subject.defaultValue=defaultRefundSubject();
   form.reset();
   recipient.restore([]);
   cc.restore([]);
   edited=false;
   updateMessage();
 }
 async function archiveSent(snapshot){
   try{
     const {draft}=await queueDraft(snapshot);
     history=[draft,...history.filter(item=>item.sentId!==draft.sentId)].slice(0,30);
     showHistory();
     storageStatus.replaceChildren('Email terkirim tersimpan di riwayat.');
   }catch{
     const retry=btn('Coba simpan riwayat lagi',()=>{
       retry.disabled=true;
       void archiveSent(snapshot);
     },'small');
     storageStatus.replaceChildren('Email sudah terkirim. Riwayat atau draf belum tersimpan dengan benar. ',retry);
   }
 }
 function scheduleDraft(){
   dirty=true;
   clearTimeout(saveTimer);
   saveTimer=setTimeout(()=>saveDraft(),500);
 }
 restoreDraft(data.storage.draft);
 showHistory();
 historySelect.addEventListener('change',()=>{
   if(historySelect.value==='')return;
   restoreDraft(history[Number(historySelect.value)],true);
   proof.value='';
   scheduleDraft();
 });
 submitter.addEventListener('input',scheduleDraft);
 paintSignature();
 signatureFile.addEventListener('change',async()=>{
   const file=signatureFile.files[0];
   if(!file)return;
   try{
     if(!['image/png','image/jpeg'].includes(file.type)||file.size>4000000)throw new Error('Pilih tanda tangan PNG atau JPG maksimal 4 MB.');
     const image=await createImageBitmap(file);
     try{
       const scale=Math.min(1,360/Math.max(image.width,image.height));
       const canvas=document.createElement('canvas');
       canvas.width=Math.max(1,Math.round(image.width*scale));
       canvas.height=Math.max(1,Math.round(image.height*scale));
       canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
       const normalized=canvas.toDataURL('image/png');
       if(normalized.length>330000)throw new Error('Gambar tanda tangan terlalu besar.');
       formSignature=normalized;
     }finally{image.close();}
     paintSignature();
   }catch(error){notify(error.message,true);}
 });
 function updateMessage(force=false){
   if(edited&&!force)return;
   const values=formVals(form);
   const greeting=greetingForHour(Number(jakartaHour.format(Date.now())));
   const recipientName=values.salutation.trim();
   message.value=[
     greeting+(recipientName?' '+recipientName:'')+',',
     'Mohon bantuannya untuk pengajuan refund berikut ini.','',
     values.clinic.trim(),'',
     '- Kode Booking: '+values.bookingCode,'- Nama Pasien: '+values.name,'- Email: '+values.email,
     '- No. Rekening: '+values.account,'- Bank: '+values.bank,'- Atas Nama: '+values.holder,
     '- Nominal refund: '+values.amount,'- Alasan Cancel: '+values.reason,'','Terima kasih banyak.'
   ].join('\n').trimEnd();
   edited=false;
 }
 form.addEventListener('input',event=>{if(event.target===message)edited=true;else updateMessage();
   if(event.target!==proof&&event.target!==recipient.search&&event.target!==cc.search)scheduleDraft();});
 signature.addEventListener('input',paintSignature);
 form.addEventListener('submit',event=>event.preventDefault());
 updateMessage();
 function generate(label,action,isEmail){
   let button;
   const sending=action==='refund-send',gmail=sending||action==='refund-draft';
   button=btn(label,async()=>{
     if(processing||!form.reportValidity())return;
     if(isEmail&&(!recipient.guests.size||!subject.value.trim()||!message.value.trim())){
       notify('Isi email tujuan, subjek, dan isi draft.',true);
       return;
     }
     processing=true;
     button.disabled=true;
     try{
       const archived=draftSnapshot();
       const payload={...formVals(form),to:[...recipient.guests.keys()][0]||'',cc:[...cc.guests.keys()].join(','),
         submitterName:submitter.value.trim()};
       payload.message=[payload.message.trim(),signature.value.trim()].filter(Boolean).join('\n\n');
       if(formSignature)payload.signature={type:'image/png',data:formSignature.split(',')[1]};
       const file=proof.files[0];
       if(file){
         if(file.size>2000000)throw new Error('Bukti pembayaran maksimal 2 MB.');
         const encoded=await new Promise((resolve,reject)=>{
           const reader=new FileReader();
           reader.onload=()=>resolve(String(reader.result).split(',')[1]);
           reader.onerror=()=>reject(new Error('Bukti pembayaran gagal dibaca.'));
           reader.readAsDataURL(file);
         });
         payload.proof={type:file.type,data:encoded};
       }
       const sentId=sending?crypto.randomUUID():null;
       if(sending)await saveDraft();
       const result=await api(action,payload,true);
       if(sending){
         const clearDraft=JSON.stringify(draftSnapshot())===JSON.stringify(archived);
         if(clearDraft){
           clearTimeout(saveTimer);
           dirty=false;
           resetSentForm();
         }
         await archiveSent({...archived,sentId,clearDraft});
       }
       if(gmail){
         const status=sending?'Email refund sudah dikirim.':'Draft tersimpan di Gmail.';
         links.replaceChildren(p(status),link(sending?'Buka email terkirim ↗':'Buka Drafts Gmail ↗',result.url,'btn small'));
         notify(status);
       }else downloadRefundFile(result);
     }catch(error){notify(error.message,true);}
     finally{processing=false;button.disabled=false;}
   },sending?'primary':'small');
   return button;
 }
 actions.append(generate('Unduh form PDF','refund-document',false),
   generate('Unduh draft email','refund-email',true),
   btn('Isi ulang template email',()=>{updateMessage(true);scheduleDraft();},'small'),
   ...(data.connected?[generate('Buat draft Gmail','refund-draft',true),generate('Kirim email','refund-send',true)]:[
     btn('Hubungkan Gmail',async()=>{await saveDraft();if(!dirty)location.assign('/api/workspace?action=refund-gmail');},'primary')]));
 return [btn('← CS Task',()=>openTask('support'),'small'),
   heading('Pengajuan Refund','CS Task · Form Refund Booking Vaccine'),
   panel('Data dan draft refund',data.connected?'Gmail akun kerja terhubung.':'Hubungkan Gmail sebelum mengisi agar bisa membuat draft atau mengirim email.',
     link('Lihat template Google Docs ↗','https://docs.google.com/document/d/1Ft9c_KYxRj3hrfAQFX2gJvmPTlBfUYM9/edit','btn small'),
     field('Riwayat refund',historySelect),storageStatus,form),
   panel('Signature','Signature teks ditambahkan di akhir email. Gambar tanda tangan masuk ke kolom Diajukan di form PDF.',
     field('Signature email',signature),field('Nama pengaju',submitter),
     btn('Gambar tanda tangan',()=>drawRefundSignature(image=>{
       formSignature=image;
       signatureFile.value='';
       paintSignature();
     }),'small'),
     field('Atau unggah gambar (PNG atau JPG)',signatureFile),signaturePreview,
     div('row',btn('Simpan signature',()=>{
       localStorage.setItem(signatureKey,signature.value.trim());
       localStorage.setItem(signatureKey+':name',submitter.value.trim());
       if(formSignature)localStorage.setItem(imageKey,formSignature);
       else localStorage.removeItem(imageKey);
       notify('Signature disimpan di browser ini.');
     },'small'),btn('Hapus gambar tanda tangan',()=>{
       formSignature='';
       signatureFile.value='';
       localStorage.removeItem(imageKey);
       paintSignature();
     },'small')))];
}
const noteMarks={bold:'b',italic:'i',underline:'u',strikethrough:'s'};
function noteTextParts(text,formats=[]){
 let start=0;
 const parts=[];
 for(const run of formats){
   parts.push(text.slice(start,run.start));
   let styled=text.slice(run.start,run.end);
   for(const mark of run.marks)if(noteMarks[mark])styled=h(noteMarks[mark],{},styled);
   parts.push(styled);
   start=run.end;
 }
 parts.push(text.slice(start));
 return parts;
}

function noteEditor(text,formats){
 const editor=h('div',{class:'input note-editor',contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':'Isi catatan'},
   noteTextParts(text,formats));
 let cursor;
 function remember(){
   const selection=getSelection();
   if(selection.rangeCount&&editor.contains(selection.anchorNode)&&editor.contains(selection.focusNode))cursor=selection.getRangeAt(0).cloneRange();
 }
 for(const event of ['keyup','mouseup','blur','input'])editor.addEventListener(event,remember);
 function command(name,value){
   editor.focus();
   const selection=getSelection();
   if(cursor&&editor.contains(cursor.commonAncestorContainer)){
     selection.removeAllRanges();
     selection.addRange(cursor);
   }
   document.execCommand(name,false,value);
   remember();
 }
 const toolbar=div('row note-toolbar');
 for(const [label,mark] of [['Tebal','bold'],['Miring','italic'],['Garis bawah','underline'],['Coret','strikethrough']]){
   const icon=h(noteMarks[mark],{}, {bold:'B',italic:'I',underline:'U',strikethrough:'S'}[mark]);
   toolbar.append(btn(icon,()=>command(mark),'small',{title:label,'aria-label':label,onmousedown:event=>event.preventDefault()}));
 }
 const emojis=select('note-emoji',[{label:'Tambah emoji',value:''},'😊','✨','✅','📌','💡','❤️','🎉']);
 emojis.setAttribute('aria-label','Sisipkan emoji');
 emojis.addEventListener('change',()=>{if(emojis.value)command('insertText',emojis.value);emojis.value='';});
 toolbar.append(emojis);
 editor.addEventListener('paste',event=>{
   event.preventDefault();
   document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));
 });
 editor.addEventListener('drop',event=>event.preventDefault());

 function read(){
   let text='';
   const formats=[];
   function append(value,active=[]){
     const start=text.length;
     text+=value.replace(/\u00a0/g,' ').replace(/[\x00-\x08\x0B-\x1F\uE000-\uF8FF]/g,'');
     const marks=Object.keys(noteMarks).filter(mark=>active.includes(mark));
     if(text.length>start&&marks.length){
       const previous=formats.at(-1);
       if(previous?.end===start&&previous.marks.join()===marks.join())previous.end=text.length;
       else formats.push({start,end:text.length,marks});
     }
   }
   function visit(node,active=[]){
     if(node.nodeType===Node.TEXT_NODE){append(node.data,active);return;}
     if(node.nodeType!==Node.ELEMENT_NODE)return;
     if(node.tagName==='BR'){
       if(node.nextSibling||node.parentNode.childNodes.length===1)append('\n');
       return;
     }
     if(['DIV','P'].includes(node.tagName)&&node!==editor&&text&&!text.endsWith('\n'))append('\n');
     const style=node.style;
     const decoration=style.textDecorationLine||style.textDecoration;
     const next=[
       ...active,
       ...(['B','STRONG'].includes(node.tagName)||['bold','700'].includes(style.fontWeight)?['bold']:[]),
       ...(['I','EM'].includes(node.tagName)||style.fontStyle==='italic'?['italic']:[]),
       ...(node.tagName==='U'||decoration.includes('underline')?['underline']:[]),
       ...(['S','STRIKE','DEL'].includes(node.tagName)||decoration.includes('line-through')?['strikethrough']:[])
     ];
     for(const child of node.childNodes)visit(child,next);
     if(['DIV','P'].includes(node.tagName)&&node!==editor&&node.nextSibling&&!text.endsWith('\n'))append('\n');
   }
   visit(editor);
   const offset=text.length-text.trimStart().length,end=text.trimEnd().length;
   return {note:text.trim(),formats:formats.flatMap(run=>run.start>=end||run.end<=offset?[]:
     [{start:Math.max(run.start,offset)-offset,end:Math.min(run.end,end)-offset,marks:run.marks}])};
 }
 return {editor,toolbar,read};
}

function renderNotes(d){
 const rows=d.error?[]:filterByDate(d.rows,getDates('notes'),row=>row[0]);
 const monthName=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'Asia/Jakarta'});
 const dayName=new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'Asia/Jakarta'});
 const time=new Intl.DateTimeFormat('id-ID',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
 const search=input('note-search','Cari judul atau isi catatan','','search');
 search.setAttribute('aria-label','Cari catatan');
 const results=div('');
 const paint=()=>{
   const query=search.value.trim().toLowerCase();
   const months=new Map();
   for(const [created,title,text,start,formats] of rows){
     if(query&&![title,text].some(value=>String(value).toLowerCase().includes(query)))continue;
     const date=new Date(created);
     if(!Number.isFinite(+date))continue;
     const month=monthName.format(date),day=dayName.format(date);
     if(!months.has(month))months.set(month,new Map());
     const days=months.get(month);
     if(!days.has(day))days.set(day,[]);
     days.get(day).push(div('note',h('small',{},time.format(date)+' WIB'),h('strong',{},title),h('p',{class:'note-text'},noteTextParts(text,formats)),
       role==='admin'&&d.revision&&start&&!demo&&!menuPresentation?btn('Edit',()=>newNote({title,text,start,formats,revision:d.revision}),'small'):null));
   }
   results.replaceChildren(...(months.size?[...months].map(([month,days])=>h('section',{class:'notes-month'},
     h('h3',{},month),[...days].map(([day,notes])=>div('notes-day',h('h4',{},day),div('note-grid',notes))))):
     [div('empty',query?'Catatan tidak ditemukan.':d.url?'Belum ada catatan pada rentang ini.':'Catatan pertama akan membuat dokumen Personal Notes PrimaKu.')]));
 };
 search.addEventListener('input',paint);
 paint();
 return [heading('Personal Notes','Google Docs · akun kerja PrimaKu',
   d.url?link('Buka Google Docs ↗',d.url,'btn'):null,
   d.error||menuPresentation||role!=='admin'?null:btn('+ Catatan',()=>newNote(),'primary')),
   d.error?errorBox(d.error,()=>navigate('notes')):panel('Catatan','Dikelompokkan per bulan dan tanggal · WIB',
     localDateControls('notes'),search,results)];
}
function newNote(existing){
 const topic=input('topic','Topik catatan',existing?.title||'');
 const note=noteEditor(existing?.text||'',existing?.formats);
 topic.required=true;
 topic.maxLength=200;
 const form=h('form',{},div('form-grid',field('Topik',topic,true),div('field wide',h('label',{},'Catatan'),note.toolbar,note.editor)));
 showModal(existing?'Edit catatan':'Catatan pribadi',existing?'Perubahan langsung disimpan di Google Docs.':'Disimpan di Google Docs pada bagian tanggal hari ini.',submitForm(form,async values=>{
   const {note:text,formats}=note.read();
   if(!text||text.length>4000)throw new Error('Isi catatan harus berisi 1–4.000 karakter.');
   await api(existing?'note-edit':'note-create',{topic:values.topic,note:text,formats,
     ...(existing?{start:existing.start,revision:existing.revision}:{})},true);
   notify('Catatan disimpan di Google Docs.');
   await navigate('notes');
 }));
}
function renderQontakInbox(data){
 const external=link('Buka Qontak','https://chat.qontak.com/inbox-v2','btn');
 if(!data.configured)return [heading('Inbox Qontak','',external),p('Admin perlu mengaktifkan akses OAuth dan API Chat Qontak untuk Workspace.')];
 if(!data.connected)return [heading('Inbox Qontak','',external),
   btn('Hubungkan Qontak',async()=>{
     try{const result=await api('qontak-connect',{},true);location.assign(result.url);}
     catch(error){notify(error.message,true);}
   },'primary')];
 const inbox=div('');
 const chat=div('',p('Pilih percakapan untuk membaca pesan.'));
 let roomRequest=0;
 const nextPage=(page,loaded,reload)=>div('row',
   btn('Sebelumnya',()=>reload(page-1),'small',{disabled:page===1}),
   btn('Berikutnya',()=>reload(page+1),'small',{disabled:!loaded}));
 const open=async(room,page=1)=>{
   const current=++roomRequest;
   chat.replaceChildren(loading());
   try{
     const result=await api('qontak-inbox',{room:room.id,page});
     if(current!==roomRequest||!chat.isConnected)return;
     if(!result.connected){await navigate('whatsapp');return;}
     const messages=result.rows.map(message=>p(
       [message.type,message.at,message.text||'Pesan nonteks'].filter(Boolean).join(' · ')));
     chat.replaceChildren(panel(room.name||'Percakapan','',messages.length?messages:p('Belum ada pesan.'),
       nextPage(page,messages.length,next=>open(room,next))));
   }catch(error){if(current===roomRequest)chat.replaceChildren(errorBox(error,()=>open(room,page)));}
 };
 const showRooms=(rows,page=1)=>inbox.replaceChildren(panel('Percakapan','',
   rows.length?rows.map(room=>div('',btn(room.name||'Percakapan',()=>open(room),'small'),p(room.text,'muted'))):p('Belum ada percakapan.'),
   nextPage(page,rows.length,async next=>{
     try{
       const result=await api('qontak-inbox',{page:next});
       if(!inbox.isConnected)return;
       if(result.connected)showRooms(result.rows,next);
       else await navigate('whatsapp');
     }catch(error){notify(error.message,true);}
   })));
 showRooms(data.rows);
 return [heading('Inbox Qontak','',external,btn('Putuskan koneksi',async()=>{
   try{await api('qontak-disconnect',{},true);await navigate('whatsapp');}
   catch(error){notify(error.message,true);}
 },'small')),div('cols',inbox,chat)];
}
function renderSync(d){const range=getDates('sync');return [heading('Sync Center','Riwayat dan konflik sinkronisasi Google Apps Script',d.logSource?link('Buka Sync Log ↗',d.logSource,'btn'):null,d.conflictSource?link('Buka Sync Conflict ↗',d.conflictSource,'btn'):null),localDateControls('sync'),div('notice','Status di sini berasal dari log aktual. Jika belum ada log Apps Script sukses, jangan anggap sinkronisasi dua arah sudah aktif. Periksa Panduan di spreadsheet dan petunjuk pemasangan di ZIP.'),panel('Sync Log','Eksekusi terbaru (maks. 100)',localPivotButton('Sync Log',['Tanggal','Aktivitas','Status','Catatan'],()=>filterByDate(d.logs,range,row=>row[0])),table(['Tanggal','Aktivitas','Status','Catatan'],filterByDate(d.logs,range,row=>row[0]).map(r=>[String(r[0]??''),r[1]||'',badge(r[2]),r[3]||'']))),panel('Sync Conflict','Data ambigu atau perubahan bertabrakan tidak ditimpa otomatis.',localPivotButton('Sync Conflict',['Tanggal','Klinik','Kolom','Awal','Tim','Personal','Resolusi'],()=>filterByDate(d.conflicts,range,row=>row[0])),table(['Tanggal','Klinik','Kolom','Awal','Tim','Personal','Resolusi'],filterByDate(d.conflicts,range,row=>row[0]).map(r=>r.slice(0,7).map(v=>String(v??''))))),panel('Sumber data','Buka spreadsheet untuk melakukan review.',div('links',link('Workspace personal ↗','https://docs.google.com/spreadsheets/d/1l_EiRmhEIGGXGk8qbMtMzfTyW9opSUi0zxKIB4Mm5Mg/edit','btn'),link('Spreadsheet tim ↗','https://docs.google.com/spreadsheets/d/1I3qwpHDPSmXOFkb4FnHmBvNiAr6pxcJzD-hZIjV5kis/edit','btn')))];}
(async()=>{try{let fragment=new URLSearchParams(location.hash.slice(1));if(fragment.has('guest')){const token=fragment.get('guest');await api('guest-redeem',{token},true);history.replaceState({},'',location.pathname+location.search);}const s=await api('session');role=s.role;guestScope=s.scope||'';const refund=new URLSearchParams(location.search).get('refund');if(refund&&role==='admin'){
 const url=new URL(location.href);url.searchParams.delete('refund');history.replaceState(history.state,'',url);
 notify(refund==='connected'?'Gmail terhubung untuk membuat draft refund.':'Izin Gmail belum diberikan. Kamu tetap bisa mengunduh form dan draft.',refund!=='connected');
 }const spotify=new URLSearchParams(location.search).get('spotify');if(spotify&&role==='admin'){
 const url=new URL(location.href);url.searchParams.delete('spotify');history.replaceState(history.state,'',url);
 notify(spotify==='connected'?'Akun Spotify terhubung.':'Spotify belum terhubung. Coba hubungkan kembali.',spotify!=='connected');
 }const qontak=new URLSearchParams(location.search).get('qontak');if(qontak&&role==='admin'){
 const url=new URL(location.href);url.searchParams.delete('qontak');history.replaceState(history.state,'',url);
 notify(qontak==='connected'?'Qontak terhubung.':'Otorisasi Qontak belum berhasil.',qontak!=='connected');
 }accountEmail=s.email||'';demo=Boolean(s.demo);if(role==='admin'){void api('profile').then(data=>{profile=data;document.querySelector('#profile-control')?.replaceChildren(profileControl());paintMenu();}).catch(()=>{});void api('folders').then(data=>{folderItems=data.items||[];foldersLoaded=true;paintMenu();}).catch(()=>{});await (qontak?navigate('whatsapp'):refund?navigate('refund'):history.state?.workspace?.account===accountEmail?restoreWorkspaceView(history.state):navigate('dashboard'));}else if(role==='guest'){
   if(guestScope==='workspace'){
     await api('folders').then(data=>{folderItems=data.items||[];foldersLoaded=true;}).catch(()=>{});
     await (history.state?.workspace?.account===accountEmail?restoreWorkspaceView(history.state):navigate('dashboard'));
   }else await navigate('presentation');
 }else login(new URLSearchParams(location.search).has('auth')?'Akun Google tidak diizinkan atau proses login dibatalkan.':'');}catch(e){login(e.message);}})();
