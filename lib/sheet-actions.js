import {clinicDateColumns,clinicTableWidth} from './acquisition-clinics.js';
import {cfg,tabs,a1} from './config.js';
import {append,google,values,write} from './google.js';
import {col,dateSerial,displayDate} from './domain.js';
import {linkedTab} from './linked-sheet.js';
import {workspaceFolders} from './folders.js';
import {fail} from './security.js';

async function sheetTarget(entry){
  if(entry.source==='clinics'){
    const id=cfg().team;
    const metadata=await google('https://sheets.googleapis.com/v4/spreadsheets/'+id+'?fields=sheets.properties(sheetId,title,gridProperties)');
    const sheet=metadata.sheets.map(s=>s.properties).find(s=>s.title===tabs.clinic);
    if(!sheet?.gridProperties)throw fail('Tab Data Akuisisi Klinik tidak ditemukan',404);
    return {...sheet,id,width:Math.min(clinicTableWidth,sheet.gridProperties.columnCount)};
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

export async function sheetCellAction(entry,action){
  const sheet=await sheetTarget(entry);
  const {row,column,expected}=entry;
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

export async function appendSheetRow(entry){
  const sheet=await sheetTarget(entry);
  const input=entry.values;
  if(!Array.isArray(input)||input.length>sheet.width||
    input.some(value=>typeof value!=='string'||value.length>2000)||
    !input.some(value=>value.trim())){
    throw fail('Isi minimal satu kolom. Panjang maksimal 2.000 karakter per kolom.');
  }
  if(entry.source==='clinics'&&!input[0]?.trim())throw fail('Nama Faskes wajib diisi.');
  const header=entry.source==='clinics'&&sheet.width===clinicTableWidth?
    (await values(sheet.id,sheet.title,'A1:'+col(sheet.width-1),'FORMATTED_VALUE'))[0]:null;
  if(header?.length===clinicTableWidth&&input.length!==clinicTableWidth)throw fail('Kolom klinik berubah. Muat ulang sebelum menambah baris.',409);
  const clinicChecks=new Set(header?header.flatMap((label,i)=>
    ['BV/BL','SV','RME','1PP','Group WA','Akun registered','Training','Live BV/BL','Live RME'].includes(label)?[i]:[]):[8,9,10,11,12,13,15,16,17]);
  const clinicDates=new Set(header?clinicDateColumns(header):[14,20,21,24,25,26,27,29,30]);
  const row=input.map((value,i)=>{
    if(!value||entry.source!=='clinics')return value;
    if(clinicDates.has(i))return dateSerial(value);
    if(clinicChecks.has(i))return valueFor({kind:'checkbox'},value);
    return value;
  });
  const result=await append(sheet.id,sheet.title,'A:'+col(sheet.width-1),[row]);
  return {ok:true,range:result.updates?.updatedRange};
}
