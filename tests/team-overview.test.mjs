import test from 'node:test';
import assert from 'node:assert/strict';
import {teamOverview} from '../lib/domain.js';

test('team pipeline counts current stages and weekly sends independently',()=>{
  const clinic=(name,status,sent)=>{
    const row=[];
    row[0]=name;
    row[7]=status;
    row[20]=sent;
    return row;
  };
  const result=teamOverview([[],
    clinic('A',' sign PKS ','2026-11-30'),
    clinic('B','Follow-up','2026-11-29'),
    clinic('C','Sent PKS',''),
    clinic('D','Demo','2026-12-04'),
    clinic('','Sign PKS','2026-12-03')
  ],'2026-12-03');
  assert.equal(result.summary.signed,1);
  assert.equal(result.summary.byProgress['Follow-up'],1);
  assert.equal(result.sentTotal,3);
  assert.equal(result.sentThisWeek,1);
});
