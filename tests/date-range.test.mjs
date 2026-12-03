import test from 'node:test';
import assert from 'node:assert/strict';
import {dateRange,inDateRange,matchesTeamWeek} from '../lib/date-range.js';

test('custom ranges are inclusive and PKS drilldowns preserve the team formula boundary',()=>{
  const range=dateRange({from:'2026-11-28',to:'2026-12-04'});
  assert.equal(inDateRange('28/11/2026',range),true);
  assert.equal(inDateRange('4 Des 2026',range),true);
  assert.equal(inDateRange('2026-12-05',range),false);
  assert.equal(inDateRange('',range),false);
  assert.equal(matchesTeamWeek(46354,range),false);
  assert.equal(matchesTeamWeek(46354.5,range),true);
  assert.equal(matchesTeamWeek(46360.5,range),true);
  assert.equal(matchesTeamWeek(46361,range),false);
  assert.throws(()=>dateRange({from:'2026-12-05',to:'2026-12-04'}),/Tanggal awal/);
});
