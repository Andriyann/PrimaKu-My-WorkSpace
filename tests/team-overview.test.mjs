import test from 'node:test';
import assert from 'node:assert/strict';
import {teamOverview} from '../lib/domain.js';

test('weekly PKS cards use the team dashboard date range and preserve zero',()=>{
  const dashboard=Array.from({length:14},()=>[]);
  dashboard[0][64]=46354;
  dashboard[1][64]=46360;
  dashboard[7][2]=12;
  dashboard[8][2]=53;
  dashboard[12][64]=0;
  dashboard[13][64]=2;
  const result=teamOverview([[]],'2026-12-03',dashboard);
  assert.deepEqual(result.weekly,{start:'2026-11-28',end:'2026-12-04',sent:0,signed:2});
  assert.equal(result.sentTotal,12);
  assert.equal(result.signedTotal,53);
  assert.equal(teamOverview([[]],'2026-12-05',dashboard).weekly,null);
});
