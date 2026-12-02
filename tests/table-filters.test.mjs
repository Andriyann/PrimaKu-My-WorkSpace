import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesFilters,parseFilters} from '../lib/table-filters.js';

test('filters combine across columns and distinguish blank cells from false',()=>{
  const filters=parseFilters(JSON.stringify([
    {column:0,operator:'contains',value:'  Jakarta '},
    {column:1,operator:'blank'},
    {column:2,operator:'not-equals',value:'Sign PKS'}
  ]),3);
  assert.equal(matchesFilters(['Kota Jakarta','','Follow-up'],filters),true);
  assert.equal(matchesFilters(['Jakarta',false,'Follow-up'],filters),false);
  assert.equal(matchesFilters(['Jakarta','',' SIGN PKS '],filters),false);
  assert.throws(()=>parseFilters('[{"column":3,"operator":"blank"}]',3),/Filter/);
});
