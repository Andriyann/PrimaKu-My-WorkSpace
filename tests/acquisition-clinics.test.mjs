import test from 'node:test';
import assert from 'node:assert/strict';
import {acquisitionClinicMatcher} from '../lib/acquisition-clinics.js';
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
