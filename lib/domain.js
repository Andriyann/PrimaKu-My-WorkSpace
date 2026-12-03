import {fail,clean} from './security.js';
export const norm=v=>String(v??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
export const keyOf=r=>[r?.[0],r?.[1],r?.[2]].map(norm).join('|');
export const col=i=>{let s='';for(let n=i+1;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
export const dateSerial=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw fail('Tanggal tidak valid');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)throw fail('Tanggal tidak valid');return Math.round(+d/86400000)+25569;};
export function displayDate(v){
  if(typeof v==='number'&&v>20000&&v<100000)return new Date((Math.floor(v)-25569)*86400000).toISOString().slice(0,10);
  if(typeof v!=='string')return '';
  if(/^\d{4}-\d{2}-\d{2}/.test(v))return v.slice(0,10);
  const numeric=v.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})(?:\s|$)/);
  if(numeric)return `${numeric[3]}-${numeric[2].padStart(2,'0')}-${numeric[1].padStart(2,'0')}`;
  const named=v.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})(?:\s|$)/i);
  if(!named)return '';
  const months=['jan','feb','mar','apr','mei','jun','jul','agu','sep','okt','nov','des'];
  const name=named[2].slice(0,3).toLowerCase();
  const month=months.indexOf(({may:'mei',aug:'agu',oct:'okt',dec:'des'})[name]||name)+1;
  return month?`${named[3]}-${String(month).padStart(2,'0')}-${named[1].padStart(2,'0')}`:'';
}
export const progress=['Ditawarkan','Follow-up','Responded','Rejected','Rejected after demo','Agree to Demo','Demo','Sent PKS','Sign PKS','Live'];
export const statuses=['Masih Aman','Coba Dulu'];
export const fields={7:{label:'Progress',type:'enum',options:progress},8:{label:'BV/BL',type:'bool'},9:{label:'SV',type:'bool'},10:{label:'RME',type:'bool'},11:{label:'1PP',type:'bool'},12:{label:'Group WA',type:'bool'},13:{label:'Akun registered',type:'bool'},14:{label:'Tanggal training',type:'date'},15:{label:'Training',type:'bool'},16:{label:'Live BV/BL',type:'bool'},17:{label:'Live RME',type:'bool'},18:{label:'Note Progress (tim)',type:'text'},19:{label:'Status',type:'enum',options:statuses},20:{label:'Tgl Sent PKS',type:'date'},21:{label:'Tanggal TTD PKS',type:'date'},22:{label:'Ket:',type:'text'},23:{label:'PIC',type:'text'},24:{label:'Initial Contact',type:'date'},25:{label:'FU 1',type:'date'},26:{label:'FU 2',type:'date'},27:{label:'FU 3',type:'date'},30:{label:'Tgl Respond',type:'date'}};
export function normalizeField(i,value){const f=fields[i];if(!f)throw fail('Kolom tidak dapat diedit');if(value===''||value==null)return '';if(f.type==='bool'){if(typeof value!=='boolean')throw fail('Nilai checkbox tidak valid');return value;}if(f.type==='date')return dateSerial(value);if(f.type==='enum'){if(!f.options.includes(value))throw fail('Opsi tidak valid');return value;}const s=clean(value,2000);return s;}
export function allowedValidation(rule,value){if(!rule||value==='')return true;const t=rule.condition?.type;const vs=(rule.condition?.values||[]).map(x=>x.userEnteredValue);if(t==='BOOLEAN')return typeof value==='boolean';if(t==='ONE_OF_LIST')return vs.includes(String(value));if(t==='DATE_IS_VALID')return typeof value==='number';return false;}
export const scalar=v=>v??'';
export const equal=(a,b)=>JSON.stringify(scalar(a))===JSON.stringify(scalar(b));
export function uniqueRow(rows,key){const hits=[];for(let i=1;i<rows.length;i++)if(keyOf(rows[i])===key)hits.push(i);if(hits.length!==1)throw fail('Identitas klinik tidak unik atau sudah berubah. Muat ulang data.',409);return hits[0];}
export function aggregate(clinics,pks){const c=clinics.slice(1).filter(r=>String(r[0]??'').trim()),p=pks.slice(1).filter(r=>String(r[0]??'').trim());const byProgress={},byArea={};for(const r of c){const k=String(r[7]||'Belum diisi');byProgress[k]=(byProgress[k]||0)+1;const a=String(r[3]||'Belum diisi');byArea[a]=(byArea[a]||0)+1;}const returned=p.filter(r=>['RETURNED','SIGNED VERIFIED'].includes(String(r[3]).toUpperCase())).length,pending=p.filter(r=>String(r[3]).toUpperCase()==='PENDING').length,verified=p.filter(r=>String(r[3]).toUpperCase()==='SIGNED VERIFIED').length;return {total:c.length,contacted:c.filter(r=>r[24]!==''&&r[24]!=null).length,signed:byProgress['Sign PKS']||0,liveBV:c.filter(r=>r[16]===true||r[16]==='TRUE').length,liveRME:c.filter(r=>r[17]===true||r[17]==='TRUE').length,byProgress,byArea:Object.entries(byArea).sort((a,b)=>b[1]-a[1]).slice(0,8),pks:{total:p.length,returned,pending,verified,review:p.filter(r=>String(r[3]).toUpperCase()==='NEED REVIEW').length},target:200};}

export function guestAggregate(s){const byProgress={};for(const [k,v] of Object.entries(s.byProgress)){const label=progress.includes(k)?k:'Lainnya / belum diisi';byProgress[label]=(byProgress[label]||0)+v;}const known=['Jabodebek','Bandung','Others Area','Surabaya','Yogyakarta','Semarang','Makassar','Medan','Jawa Barat','DKI Jakarta','Jawa Tengah','Jawa Timur','Banten','Bali','Sumatera Utara','Sulawesi Selatan','Belum diisi'];const areas={};for(const [k,v] of s.byArea){const label=known.includes(k)?k:'Area lainnya';areas[label]=(areas[label]||0)+v;}return {...s,byProgress,byArea:Object.entries(areas).sort((a,b)=>b[1]-a[1])};}

export function teamOverview(clinics,day,dashboard=[]){
  const known=new Map(progress.map(status=>[norm(status),status]));
  const rows=clinics.slice(1).filter(row=>norm(row[0])).map(row=>{
    const status=norm(row[7]);
    const normalized=[...row];
    normalized[7]=known.get(status)||(status?'Lainnya':'Belum diisi');
    return normalized;
  });
  const summary=aggregate([clinics[0],...rows],[]);
  const startDates=dashboard[0]||[];
  const endDates=dashboard[1]||[];
  const week=startDates.findIndex((value,i)=>{
    const start=displayDate(value),end=displayDate(endDates[i]);
    return i>13&&start&&end&&start<=day&&day<=end;
  });
  const count=value=>Number.isFinite(value)?value:null;
  return {
    summary,
    sentTotal:count(dashboard[7]?.[2]),
    signedTotal:count(dashboard[8]?.[2]),
    weekly:week<0?null:{
      start:displayDate(startDates[week]),
      end:displayDate(endDates[week]),
      sent:count(dashboard[12]?.[week]),
      signed:count(dashboard[13]?.[week])
    }
  };
}
