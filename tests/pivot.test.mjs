import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const engine=app.slice(app.indexOf('const pivotLabel='),app.indexOf('function openPivot('));
const blanks=app.slice(app.indexOf('const isBlankData='),app.indexOf('const h='));
const buildPivot=runInNewContext(blanks+engine+'\nbuildPivot');

test('pivot groups multiple row and column fields and recomputes weighted totals',()=>{
  const source=[
    {cells:['Jakarta','A','Yes','Jan','10'],raw:['Jakarta','A','Yes','Jan',10]},
    {cells:['Jakarta','A','Yes','Feb','30'],raw:['Jakarta','A','Yes','Feb',30]},
    {cells:['Jakarta','B','No','Jan','-10'],raw:['Jakarta','B','No','Jan',-10]},
    {cells:['Bandung','C','Yes','Jan','100'],raw:['Bandung','C','Yes','Jan',100]}
  ];
  const pivot=buildPivot(source,{
    rows:[{column:0,sortBy:-1},{column:1,sortBy:-1}],
    columns:[{column:2,subtotal:true},{column:3}],
    values:[{column:4,op:'average'},{column:1,op:'count'}],
    filters:[{column:0,selected:new Set(['Jakarta'])}]
  });
  assert.equal(pivot.matched,3);
  const jakarta=pivot.children(pivot.root)[0];
  assert.equal(pivot.children(jakarta).length,2);
  assert.equal(pivot.value(jakarta,'subtotal:["Yes"]',0),20);
  assert.equal(pivot.value(pivot.root,pivot.totalKey,0),10);
  assert.equal(pivot.value(pivot.root,pivot.totalKey,1),3);
  assert.equal(pivot.value(pivot.root,'["No","Jan"]',0),-10);
});

test('pivot groups null placeholders as blanks and still counts zero and false as filled',()=>{
  const rows=[
    {cells:[null,null],raw:[]},
    {cells:['null','undefined'],raw:[]},
    {cells:['nullnull',0],raw:[null,0]},
    {cells:['',false],raw:[null,false]},
    {cells:['Nullable','annulled'],raw:[]}
  ];
  const pivot=buildPivot(rows,{
    rows:[{column:0,sortBy:-1}],columns:[],filters:[],
    values:[{column:1,op:'count'},{column:1,op:'sum'}]
  });
  const [blank,named]=pivot.children(pivot.root);
  assert.equal(blank.label,'');
  assert.equal(named.label,'Nullable');
  assert.equal(pivot.value(blank,pivot.totalKey,0),2);
  assert.equal(pivot.value(blank,pivot.totalKey,1),0);
  assert.equal(pivot.value(named,pivot.totalKey,1),null);
});
