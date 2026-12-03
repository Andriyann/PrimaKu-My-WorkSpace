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

test('multiple values use OR for inclusion and exclude every listed value for inequality',()=>{
  const filters=parseFilters([
    {column:0,operator:'equals',values:['HdMall','Existing SV',' Referral ']},
    {column:1,operator:'not-equals',values:['Rejected','Drop']}
  ],2);
  assert.equal(matchesFilters(['hdmall','Follow-up'],filters),true);
  assert.equal(matchesFilters(['EXISTING SV','Follow-up'],filters),true);
  assert.equal(matchesFilters(['Referral','drop'],filters),false);
  assert.equal(matchesFilters(['Organic','Follow-up'],filters),false);
  const many=parseFilters([{column:0,operator:'contains',
    values:Array.from({length:400},(_,index)=>'Source '+index+'!')}],1);
  assert.equal(matchesFilters(['abc Source 399! def'],many),true);
});

test('filter choices are searchable and can load beyond the first options page',async()=>{
  const {filterChoices}=await import('../lib/table-filters.js');
  const rows=Array.from({length:300},(_,index)=>['Source '+index]);
  assert.deepEqual(filterChoices(rows,{choiceOffset:'250'}),{
    options:rows.slice(250).map(row=>row[0]),more:false
  });
  assert.deepEqual(filterChoices(rows,{choiceQ:'source 299'}),{options:['Source 299'],more:false});
});
