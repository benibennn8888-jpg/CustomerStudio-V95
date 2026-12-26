'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const nukRules=require('../v95-route-planner-nuk-week.js');

test('Pekan 1-3 maps to NUK1 and NUK3 only',()=>{
  assert.deepEqual(nukRules.slotsForWeek('1-3'),[0,2]);
  assert.deepEqual(nukRules.columnsForWeek('1-3'),[4,6]);
});

test('Pekan 2-4 maps to NUK2 and NUK4 only',()=>{
  assert.deepEqual(nukRules.slotsForWeek('2-4'),[1,3]);
  assert.deepEqual(nukRules.columnsForWeek('2-4'),[5,7]);
});

test('Pekan 1-2-3-4 expands into two independent visits',()=>{
  assert.deepEqual(nukRules.expandWeekGroups('1-2-3-4'),['1-3','2-4']);
  assert.deepEqual(nukRules.slotsForWeek('1-2-3-4'),[]);
});

test('Alternative all-week labels are normalized',()=>{
  for(const label of ['1–2–3–4','1,2,3,4','1/2/3/4','1-4','P1-4','PEKAN 1-2-3-4','ALL','SEMUA']) {
    assert.deepEqual(nukRules.expandWeekGroups(label),['1-3','2-4'],label);
  }
});

test('Two visits for an all-week customer retain separate visit numbers',()=>{
  const values=['','','',''];
  for(const week of nukRules.expandWeekGroups('1-2-3-4')){
    const visit=week==='1-3'?3:1;
    nukRules.applyVisitNumber(values,week,visit);
  }
  assert.deepEqual(values,['3','1','3','1']);
});

test('Existing alternating-week mapping stays unchanged',()=>{
  const values=['','','',''];
  nukRules.applyVisitNumber(values,'1-3',4);
  nukRules.applyVisitNumber(values,'2-4',7);
  assert.deepEqual(values,['4','7','4','7']);
});

test('Unknown week labels are not assigned to NUK columns',()=>{
  assert.deepEqual(nukRules.slotsForWeek('1-2'),[]);
  assert.deepEqual(nukRules.slotsForWeek(''),[]);
});
