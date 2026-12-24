'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const rules=require('../v95-moveroute-pah-export-rules.js');

test('24 December 2026 is Rute 4 Pekan 1-3',()=>{
  assert.deepEqual(rules.deriveRouteWeek('2026-12-24'),{route:4,week:'1-3',weekCycle:8});
});

test('Pekan changes only when the 7-day route cycle returns to Rute 1',()=>{
  assert.deepEqual(rules.deriveRouteWeek('2026-10-27'),{route:2,week:'1-3',weekCycle:0});
  assert.deepEqual(rules.deriveRouteWeek('2026-11-02'),{route:1,week:'2-4',weekCycle:1});
  assert.deepEqual(rules.deriveRouteWeek('2026-12-28'),{route:1,week:'2-4',weekCycle:9});
});

test('PR with ASIS Rute 4 Pekan 1-3 is split to PAH for 24 Dec 2026',()=>{
  const matchingA={detail:{proses:'PR',asis_route:'4',asis_week:'1-3',code:'22038823'}};
  const matchingB={detail:{proses:'PR',asis_route:'R4',asis_week:'P1-3',code:'22042375'}};
  const otherWeek={detail:{proses:'PR',asis_route:'4',asis_week:'2-4',code:'22040000'}};
  const otherRoute={detail:{proses:'PR',asis_route:'2',asis_week:'1-3',code:'22050000'}};
  const cr={detail:{proses:'CR',asis_route:'4',asis_week:'1-3',code:'22060000'}};
  const result=rules.splitPahPRRows([matchingA,matchingB,otherWeek,otherRoute,cr],'2026-12-24');
  assert.deepEqual(result.routeWeek,{route:4,week:'1-3',weekCycle:8});
  assert.deepEqual(result.pah,[matchingA,matchingB]);
  assert.deepEqual(result.regular,[otherWeek,otherRoute,cr]);
});

test('invalid date and non-PR records never receive PAH classification',()=>{
  assert.equal(rules.deriveRouteWeek('24/12/2026'),null);
  assert.equal(rules.isPahPR({detail:{proses:'CR',asis_route:'4',asis_week:'1-3'}},'2026-12-24'),false);
});
