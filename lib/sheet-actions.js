import {createHash} from 'node:crypto';
import {duplicateKey,duplicateSignature,findSheetDuplicates} from './sheet-duplicates.js';
import {clinicCheckboxColumns,clinicDateColumns,clinicSchema,teamClinicTab} from './acquisition-clinics.js';
import {a1} from './config.js';
import {append,google,values,write} from './google.js';
import {col,dateSerial,displayDate} from './domain.js';
import {linkedHeader,linkedTab} from './linked-sheet.js';
import {workspaceFolders} from './folders.js';
import {fail} from './security.js';
import {sheetCellText} from './table-filters.js';

async function sheetTarget(entry){
  if(entry.source==='clinics'){
    const sheet=await teamClinicTab();
    if(entry.gid!==undefined&&entry.gid!==String(sheet.sheetId))throw fail('Tab klinik berubah. Muat ulang tabel.',409);
    return sheet;
  }
  const {items}=await workspaceFolders();
  const item=items.find(item=>item.id===entry.source&&item.kind==='link');
  if(!item)throw fail('Tautan spreadsheet tidak ditemukan',404);
  if(typeof entry.gid!=='string'||!/^\d+$/.test(entry.gid))throw fail('Pilih tab spreadsheet');
  const sheet=await linkedTab(item.url,entry.gid);
  return {...sheet,width:sheet.gridProperties.columnCount};
}

function cellState(cell){
  const entered=cell.userEnteredValue||{};
  const type=cell.dataValidation?.condition?.type;
  const format=cell.effectiveFormat?.numberFormat?.type;
  const options=type==='ONE_OF_LIST'?(cell.dataValidation.condition.values||[]).map(v=>v.userEnteredValue):[];
  const readOnly=Boolean(entered.formulaValue||cell.pivotTable||cell.dataSourceFormula||
    cell.textFormatRuns?.length||cell.chipRuns?.length||(!cell.userEnteredValue&&cell.effectiveValue));
  if(type==='BOOLEAN'&&!(cell.dataValidation.condition.values||[]).length){
    return {kind:'checkbox',value:entered.boolValue==null?'':String(entered.boolValue),options,readOnly};
  }
  const date=format==='DATE'||type==='DATE_IS_VALID';
  const number=typeof entered.numberValue==='number'||['NUMBER','CURRENCY','SCIENTIFIC'].includes(format);
  const kind=options.length?'select':date?'date':number?'number':'text';
  const value=date?displayDate(entered.numberValue??entered.stringValue):
    String(entered.stringValue??entered.numberValue??entered.boolValue??cell.formattedValue??'');
  return {kind,value,options,readOnly:readOnly||['DATE_TIME','TIME','PERCENT'].includes(format)};
}

function valueFor(state,value){
  if(value==='')return '';
  if(state.kind==='checkbox'){
    if(value!=='true'&&value!=='false')throw fail('Pilih nilai checkbox');
    return value==='true';
  }
  if(state.kind==='date')return dateSerial(value);
  if(state.kind==='number'){
    if(!value.trim()||!Number.isFinite(Number(value)))throw fail('Masukkan angka yang valid');
    return Number(value);
  }
  if(state.kind==='select'&&!state.options.includes(value))throw fail('Pilih nilai yang tersedia di sheet');
  return value;
}

async function currentColumns(sheet,clinic){
  const header=clinic?(await values(sheet.id,sheet.title,'A1:'+sheet.end+'1','FORMATTED_VALUE'))[0]||[]:
    (await linkedHeader(sheet)).header;
  return header;
}

function requireCurrentColumns(expected,header,clinic){
  if(!Array.isArray(expected)||expected.length<header.length||(clinic&&expected.length!==header.length)||
    expected.some((label,i)=>label!==((clinic?String(header[i]??'').trim():sheetCellText(header[i]))||col(i)))){
    throw fail('Kolom spreadsheet berubah. Muat ulang tabel sebelum melanjutkan.',409);
  }
}

export async function sheetCellAction(entry,action){
  const sheet=await sheetTarget(entry);
  const {row,column,expected}=entry;
  if(entry.columns!==undefined){
    const clinic=entry.source==='clinics';
    requireCurrentColumns(entry.columns,await currentColumns(sheet,clinic),clinic);
  }
  if(!Number.isSafeInteger(row)||row<1||row>sheet.gridProperties.rowCount||
    !Number.isSafeInteger(column)||column<0||column>=sheet.width||
    !Array.isArray(expected)||expected.length<=column||expected.length>sheet.width){
    throw fail('Posisi sel tidak valid');
  }
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheet.id);
  const address=col(column)+row;
  const get=new URLSearchParams({ranges:a1(sheet.title,'A'+row+':'+col(expected.length-1)+row),
    fields:'sheets(data(rowData(values(formattedValue,userEnteredValue,effectiveValue,effectiveFormat(numberFormat),dataValidation,pivotTable,dataSourceFormula,textFormatRuns,chipRuns))))'});
  const data=await google(base+'?'+get);
  const cells=data.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values||[];
  if(expected.some((value,i)=>String(value??'')!==(cells[i]?.formattedValue??''))){
    throw fail('Data pada baris ini berubah. Muat ulang tabel sebelum melanjutkan.',409);
  }
  const state=cellState(cells[column]||{});
  if(action==='inspect')return state;
  if(action==='edit'){
    if(state.readOnly)throw fail('Sel formula, hasil otomatis, atau format khusus harus dikelola di Google Sheets.',409);
    if(typeof entry.value!=='string'||entry.value.length>10000)throw fail('Nilai terlalu panjang');
    if(entry.before!==state.value)throw fail('Nilai sel berubah. Muat ulang tabel terlebih dahulu.',409);
    await write(sheet.id,sheet.title,address,[[valueFor(state,entry.value)]]);
  }else{
    const content=typeof entry.comment==='string'?entry.comment.trim():'';
    if(!content||content.length>4000)throw fail('Masukkan komentar hingga 4.000 karakter');
    const coordinate={sheetId:sheet.sheetId,rowIndex:row-1,columnIndex:column};
    const result=await google(base+':batchUpdate','POST',{requests:[{insertComment:{content,coordinate}}]});
    if(result.commentUpdateState!=='ALL_SAVED')throw fail('Google belum mengonfirmasi penyimpanan komentar. Cek sel di Google Sheets sebelum mencoba lagi.',502);
  }
  return {ok:true,address};
}

export async function sheetDuplicates(entry,action){
  const sheet=await sheetTarget(entry);
  const clinic=entry.source==='clinics';
  const end=col(sheet.width-1);
  const {header,dataStart}=clinic?{header:await currentColumns(sheet,true),dataStart:2}:await linkedHeader(sheet);
  const columns=header.map((label,i)=>sheetCellText(label)||col(i));
  const selection=entry.selection??'auto';
  const rowCount=sheet.gridProperties.rowCount;
  if(action==='list'){
    const rows=dataStart>rowCount?[]:await values(sheet.id,sheet.title,'A'+dataStart+':'+end+rowCount,'FORMATTED_VALUE');
    const width=rows.reduce((max,row)=>Math.max(max,row.length),columns.length);
    const labels=Array.from({length:width},(_,i)=>columns[i]||col(i));
    return {...findSheetDuplicates(rows,dataStart,labels,selection,Number.parseInt(entry.page)||1,entry.q),columns:labels};
  }
  const {keep,merge}=entry;
  if(keep===merge||[keep,merge].some(row=>!Number.isSafeInteger(row)||row<dataStart||row>rowCount)){
    throw fail('Pilih dua baris data yang berbeda.');
  }
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheet.id);
  const cellFields=[
    'userEnteredValue','effectiveValue','formattedValue','dataValidation','note','hyperlink',
    'textFormatRuns','chipRuns','pivotTable','dataSourceFormula','dataSourceTable'
  ];
  const query=new URLSearchParams({fields:`sheets(merges,data(startRow,rowData(values(${cellFields.join(',')}))))`});
  for(const row of [keep,merge])query.append('ranges',a1(sheet.title,'A'+row+':'+end+row));
  const result=await google(base+'?'+query);
  const grid=result.sheets?.[0];
  const pair=[keep,merge].map(row=>grid?.data?.find(range=>range.startRow===row-1)?.rowData?.[0]?.values||[]);
  const merges=(grid?.merges||[]).filter(range=>[keep,merge].some(row=>
    (range.startRowIndex??0)<=row-1&&row-1<range.endRowIndex));
  const special=cell=>cell.note||cell.hyperlink||cell.textFormatRuns?.length||cell.chipRuns?.length||
    cell.userEnteredValue?.formulaValue||cell.pivotTable||cell.dataSourceFormula||cell.dataSourceTable||
    (!cell.userEnteredValue&&cell.effectiveValue);
  const width=Math.max(columns.length,...pair.map(row=>row.length));
  const labels=Array.from({length:width},(_,i)=>columns[i]||col(i));
  const key=duplicateKey(labels,selection);
  const ids=pair.map(row=>duplicateSignature(row.map(cell=>cell.formattedValue),key)?.id);
  if(!ids[0]||ids[0]!==ids[1])throw fail('Kedua baris sudah berubah atau tidak cocok. Muat ulang daftar duplikat.',409);
  const stamp=createHash('sha256').update(JSON.stringify([sheet.id,sheet.sheetId,keep,merge,selection,labels,pair,merges])).digest('hex');
  const skipped=[];
  const changes=Array.from({length:width},(_,i)=>{
    const [first,second]=pair.map(row=>row[i]||{});
    const a=first.userEnteredValue,b=second.userEnteredValue;
    if(special(first)||special(second)||merges.some(range=>(range.startColumnIndex??0)<=i&&i<range.endColumnIndex)||
      (b&&first.dataValidation&&JSON.stringify(first.dataValidation)!==JSON.stringify(second.dataValidation))){
      skipped.push(labels[i]);
      return null;
    }
    if(!b||(a&&JSON.stringify(a)===JSON.stringify(b)))return null;
    return {i,a,b,first,second};
  }).filter(Boolean);
  if(action==='preview'){
    return {stamp,keep,merge,skipped,changes:changes.map(({i,a,first,second})=>({
      column:i,label:labels[i],conflict:Boolean(a),keep:first.formattedValue??'',merge:second.formattedValue??''
    }))};
  }
  if(entry.stamp!==stamp)throw fail('Isi atau struktur baris berubah. Buka ulang pratinjau penggabungan.',409);
  if(action==='delete'){
    if(entry.confirmRow!==merge)throw fail('Konfirmasi nomor baris yang akan dihapus.');
    await google(base+':batchUpdate','POST',{requests:[{deleteDimension:{range:{
      sheetId:sheet.sheetId,dimension:'ROWS',startIndex:merge-1,endIndex:merge
    }}}]});
    return {ok:true};
  }
  const choices=entry.choices||{};
  const update=(row,column,entered)=>({updateCells:{
    start:{sheetId:sheet.sheetId,rowIndex:row-1,columnIndex:column},
    rows:[{values:entered.map(userEnteredValue=>userEnteredValue?{userEnteredValue}:{})}],fields:'userEnteredValue'
  }});
  const requests=[];
  for(const {i,a,b} of changes){
    if(a&&!['keep','merge'].includes(choices[i]))throw fail('Pilih nilai untuk setiap kolom yang berbeda.');
    if(a&&choices[i]==='keep')continue;
    requests.push(update(keep,i,[b]));
  }
  if(!skipped.length)requests.push(update(merge,0,Array(pair[1].length).fill(null)));
  if(requests.length)await google(base+':batchUpdate','POST',{requests});
  return {ok:true,sourcePreserved:skipped.length>0,updated:requests.length>0};
}

export async function appendSheetRow(entry){
  const sheet=await sheetTarget(entry);
  const input=entry.values;
  if(!Array.isArray(input)||input.length>sheet.width||
    input.some(value=>typeof value!=='string'||value.length>2000)||
    !input.some(value=>value.trim())){
    throw fail('Isi minimal satu kolom. Panjang maksimal 2.000 karakter per kolom.');
  }
  const clinic=entry.source==='clinics';
  const header=await currentColumns(sheet,clinic);
  if(clinic&&!input[clinicSchema(header).name]?.trim())throw fail('Nama Faskes wajib diisi.');
  requireCurrentColumns(entry.columns,header,clinic);
  if(input.length!==entry.columns.length)throw fail('Jumlah kolom tidak sesuai dengan data yang dikirim.',409);
  const clinicChecks=new Set(clinic?clinicCheckboxColumns(header):[]);
  const clinicDates=new Set(clinic?clinicDateColumns(header):[]);
  const row=input.map((value,i)=>{
    if(!value||entry.source!=='clinics')return value;
    if(clinicDates.has(i))return dateSerial(value);
    if(clinicChecks.has(i))return valueFor({kind:'checkbox'},value);
    return value;
  });
  const result=await append(sheet.id,sheet.title,'A:'+col(sheet.width-1),[row]);
  return {ok:true,range:result.updates?.updatedRange};
}
