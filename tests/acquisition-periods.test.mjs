import test from 'node:test';
import assert from 'node:assert/strict';
import {readAcquisitionPeriods} from '../lib/acquisition-periods.js';

test('acquisition periods use the sheet dates and totals and keep blank cells separate from zero',()=>{
  const sheet=[
    ['Laporan Tim'],
    ['Periode','Total',46023,46025,'',46200],
    ['', '',46024,46031,'',46206],
    ['Initial Contact',2421,0,5,'',197],
    ['Responded',26,0,0],
    ['Follow-up','5.663',0,0,'',236],
    ['  Follow-up 1',2156,0,0,'',1],
    ['  Follow-up 2',2095,0,0,'',235],
    ['  Follow-up 3',1412,0,0,'',0],
    ['Rejected',59,0,0],
    ['Rejected after demo',11,0,0],
    ['Agree to Demo',5,0,' 1 '],
    ['Demo',0,0,0],
    ['Sent PKS',11,0,0],
    ['Sign PKS',53,0,0,'',1]
  ];
  const result=readAcquisitionPeriods(sheet);
  assert.deepEqual(result.periods.slice(0,2),[{start:'2026-01-01',end:'2026-01-02'},{start:'2026-01-03',end:'2026-01-09'}]);
  assert.equal(result.periods.length,3);
  assert.deepEqual(result.metrics.find(item=>item.label==='Agree to Demo').values,[0,1,null]);
  assert.deepEqual(result.metrics[2],{label:'Follow-up',total:5663,values:[0,0,236]});
  assert.deepEqual(result.metrics.at(-2),{label:'Sent PKS',total:11,values:[0,0,null]});
  assert.throws(()=>readAcquisitionPeriods(sheet.slice(0,3)),/Belum menemukan/);
});

test('period dashboard accepts shifted and renamed headers, extra metrics, and missing legacy rows',()=>{
  const sheet=[
    ['Tim'],
    ['', '', '', 'Jumlah', '', '1 Jan 2027', '', '8 Jan 2027'],
    [],
    ['', '', '', '', '', '7 Jan 2027', '', '14 Jan 2027'],
    ['', '', 'Initial Contact',12,'',7,'',5],
    ['', '', 'FU 1',4,'',0,'',4],
    ['', '', 'Metrik baru',7,'',3,'',4],
    ['', '', 'Signed PKS',5,'',2,'',3]
  ];
  assert.deepEqual(readAcquisitionPeriods(sheet),{
    periods:[{start:'2027-01-01',end:'2027-01-07'},{start:'2027-01-08',end:'2027-01-14'}],
    metrics:[
      {label:'Initial Contact',total:12,values:[7,5]},
      {label:'Follow-up 1',total:4,values:[0,4]},
      {label:'Metrik baru',total:7,values:[3,4]},
      {label:'Sign PKS',total:5,values:[2,3]}
    ]
  });
});
