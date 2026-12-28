'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const {parseCompactTarget}=require('../v95-moveroute-whatsapp-compact-target.js');

test('r6m1 in a WhatsApp proposal means Route 6 and Week 1-3',()=>{
  assert.deepEqual(parseCompactTarget('Sat rio mart/22177307/tobe r6m1'),{
    route:'6',week:'1-3',notation:'r6m1'
  });
});

test('r6p1 is equivalent to r6m1',()=>{
  assert.equal(parseCompactTarget('tobe r6p1').route,'6');
  assert.equal(parseCompactTarget('tobe r6p1').week,'1-3');
  assert.equal(parseCompactTarget('tobe r6m1').week,parseCompactTarget('tobe r6p1').week);
});

test('m2 and p2 mean Week 2-4 while preserving the route number',()=>{
  assert.deepEqual(parseCompactTarget('tobe r6m2'),{route:'6',week:'2-4',notation:'r6m2'});
  assert.deepEqual(parseCompactTarget('tobe r6p2'),{route:'6',week:'2-4',notation:'r6p2'});
});

test('supports all route numbers, case differences, and optional whitespace',()=>{
  assert.deepEqual(parseCompactTarget('TOBE R1M1'),{route:'1',week:'1-3',notation:'r1m1'});
  assert.deepEqual(parseCompactTarget('tobe rt 7 p 2'),{route:'7',week:'2-4',notation:'rt7p2'});
  assert.deepEqual(parseCompactTarget('route 4 m 1'),{route:'4',week:'1-3',notation:'route4m1'});
});

test('does not infer route or week from an ordinary customer code or a lone M1/P1',()=>{
  assert.equal(parseCompactTarget('22177307'),null);
  assert.equal(parseCompactTarget('tobe m1'),null);
  assert.equal(parseCompactTarget('tobe p1'),null);
  assert.equal(parseCompactTarget('customer r8m1'),null);
});
