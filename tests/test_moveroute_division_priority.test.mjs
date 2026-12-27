'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const rules=require('../v95-integration-moveroute-division-priority-20261228.js');

test('selects active DA 221218 in AB2 before DA 221262 in AB4 for target DA 221211',()=>{
  const assignments=[
    {assignment_id:10,customer_code:'22180064',da_code:'221262',hp:'3',minggu:'1-3',effective_divisi:'AB4',sales_urut:2},
    {assignment_id:11,customer_code:'22180064',da_code:'221218',hp:'6',minggu:'1-3',effective_divisi:'AB2',sales_urut:5}
  ];
  const selected=rules.selectSameDivisionAssignment(assignments,{
    targetDa:'221211',targetDivision:'AB2',targetWeek:'1-3'
  });
  assert.equal(selected.da_code,'221218');
  assert.equal(selected.hp,'6');
});

test('prefers a same-division assignment covering the proposed week',()=>{
  const assignments=[
    {assignment_id:10,da_code:'221219',hp:'2',minggu:'2-4',effective_divisi:'AB2',sales_urut:1},
    {assignment_id:11,da_code:'221218',hp:'6',minggu:'1-3',effective_divisi:'AB2',sales_urut:8}
  ];
  const selected=rules.selectSameDivisionAssignment(assignments,{
    targetDa:'221211',targetDivision:'AB2',targetWeek:'1-3'
  });
  assert.equal(selected.da_code,'221218');
});

test('an existing assignment on the target DA is not selected as a same-division conflict',()=>{
  const assignments=[
    {assignment_id:10,da_code:'221211',hp:'5',minggu:'2-4',effective_divisi:'AB2'},
    {assignment_id:11,da_code:'221218',hp:'6',minggu:'1-3',effective_divisi:'AB2'}
  ];
  assert.equal(rules.selectSameDivisionAssignment(assignments,{
    targetDa:'221211',targetDivision:'AB2',targetWeek:'1-3'
  }).da_code,'221218');
  // The installer only calls this fallback when the result's ASIS DA is not target DA.
});

test('inactive/non-operational routes do not produce a same-division cover warning',()=>{
  const assignments=[
    {assignment_id:10,da_code:'221218',hp:'7',minggu:'1-3',effective_divisi:'AB2'},
    {assignment_id:11,da_code:'221262',hp:'3',minggu:'1-3',effective_divisi:'AB4'}
  ];
  assert.equal(rules.selectSameDivisionAssignment(assignments,{
    targetDa:'221211',targetDivision:'AB2',targetWeek:'1-3'
  }),null);
});

test('same-division comparison is normalized and supports all-week assignments',()=>{
  const assignments=[
    {assignment_id:10,da_code:'221218',hp:'6',minggu:'1-2-3-4',effective_divisi:' ab2 '}
  ];
  const selected=rules.selectSameDivisionAssignment(assignments,{
    targetDa:'221211',targetDivision:'AB2',targetWeek:'2-4'
  });
  assert.equal(selected.da_code,'221218');
  assert.equal(rules.normWeek('P1–3'),'1-3');
  assert.equal(rules.normWeek('PEKAN 2-4'),'2-4');
});

test('same-division warning detail identifies current DA, route, week, division and target DA',()=>{
  const message=rules.statusDetail({
    da_code:'221218',hp:'6',minggu:'1-3'
  },'221211','AB2');
  assert.match(message,/DA 221218/);
  assert.match(message,/Rute 6/);
  assert.match(message,/Pekan 1-3/);
  assert.match(message,/AB2/);
  assert.match(message,/221211/);
});
