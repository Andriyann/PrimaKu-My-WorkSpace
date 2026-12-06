import test from 'node:test';
import assert from 'node:assert/strict';
import {acquisitionClinicMatcher,clinicDateColumns,clinicSchema} from '../lib/acquisition-clinics.js';
import {dateSerial} from '../lib/domain.js';

test('Follow-up matches its dated records even if the clinic has moved to another status',()=>{
  const range={from:'2026-11-28',to:'2026-12-04'};
  const row=[];
  row[7]='Sign PKS';
  row[25]=dateSerial('2026-11-27');
  row[26]=dateSerial('2026-11-29');
  row[27]=dateSerial('2026-12-04');
  assert.equal(acquisitionClinicMatcher('Follow-up',range)(row),2);
  assert.equal(acquisitionClinicMatcher('Follow-up 1',range)(row),0);
});

test('an acquisition formula can identify the date and status columns and strict lower boundary',()=>{
  const range={from:'2026-11-28',to:'2026-12-04'};
  const row=[];
  row[7]='Rejected';
  row[30]=dateSerial(range.from);
  const formula=`=COUNTIFS('Data Akuisisi Klinik'!$AE$2:$AE,">"&BM$7,'Data Akuisisi Klinik'!$H$2:$H,"Rejected")`;
  const match=acquisitionClinicMatcher('Rejected',range,formula);
  assert.equal(match(row),0);
  row[30]++;
  assert.equal(match(row),1);
  row[7]='Responded';
  assert.equal(match(row),0);
});


test('Responded uses AF and the source status rather than the previous follow-up column',()=>{
  const range={from:'2026-11-28',to:'2026-12-04'};
  const header=Array(32).fill('');
  Object.assign(header,{7:'PROGRESS AKUISISI BV',14:'Note Account',15:'Tanggal Training',21:'Tgl Sent PKS',22:'Tanggal TTD PKS',
    26:'FU 1',27:'FU 2',28:'FU 3',30:'FU Terakhir',31:'Tgl Respond'});
  const formula=`=COUNTIFS('Data Akuisisi Klinik'!$AF:$AF;">"&BL$8+1;'Data Akuisisi Klinik'!$AF:$AF;"<"&BM$8+1;'Data Akuisisi Klinik'!$H:$H;$N10)`;
  const match=acquisitionClinicMatcher('Responded',range,formula,header);
  const date=dateSerial('2026-12-02');
  assert.equal(match(Object.assign([],{7:'Responded',30:date})),0);
  assert.equal(match(Object.assign([],{7:'Responded',31:date})),1);
  assert.equal(match(Object.assign([],{7:'Follow-up',31:date})),0);
  assert.equal(match(Object.assign([],{7:'Responded',31:dateSerial(range.from)})),0);
  assert.deepEqual(clinicDateColumns(header),[15,21,22,26,27,28,30,31]);
  const total=acquisitionClinicMatcher('Responded',{},`=COUNTIFS('Data Akuisisi Klinik'!H1:H;B10)`,header);
  assert.equal(total(Object.assign([],{7:'Responded'})),1);
});

test('the clinic schema and formulas follow moved columns and renamed tabs',()=>{
  const header=['Group','Nama Faskes','Tgl Respond','PROGRESS AKUISISI BV'];
  assert.deepEqual(clinicSchema(header),{name:1,progress:3});
  assert.throws(()=>clinicSchema([...header,'nama faskes']),/lebih dari sekali/);
  assert.throws(()=>clinicSchema(['Nama Faskes']),/tidak ditemukan/);
  const formula=`=COUNTIFS('Klinik Tim'!C2:C,">="&A1,'Klinik Tim'!D2:D,"Responded")`;
  const match=acquisitionClinicMatcher('Responded',{from:'2026-12-01'},formula,header,'Klinik Tim');
  assert.equal(match(['Group A','Klinik A',dateSerial('2026-12-02'),'Responded']),1);
  assert.equal(match(['Group A','Klinik A',dateSerial('2026-12-02'),'Follow-up']),0);
});
