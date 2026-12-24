'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const {
  archiveViolationReasons,
  mergeArchiveItems,
  archiveItemAfterTombstone
}=require('../v95-integration-dwk-report-20261205.js');

test('DWK archive treats CALL at exactly 100 percent as standard',()=>{
  const flags=archiveViolationReasons({ll:10,calls:10,departure:'08:00:00',firstCall:'09:00:00'});
  assert.deepEqual(flags,{call:false,departure:false,firstCall:false});
});

test('DWK archive treats CALL above 100 percent as standard',()=>{
  const flags=archiveViolationReasons({ll:10,calls:13,departure:'08:00:00',firstCall:'09:00:00'});
  assert.deepEqual(flags,{call:false,departure:false,firstCall:false});
});

test('DWK archive flags CALL below 100 percent and LL zero',()=>{
  assert.equal(archiveViolationReasons({ll:10,calls:9}).call,true);
  assert.equal(archiveViolationReasons({ll:0,calls:0}).call,true);
});

test('DWK archive preserves strict departure and first-call time boundaries',()=>{
  assert.equal(archiveViolationReasons({ll:10,calls:10,departure:'08:00:00',firstCall:'09:00:00'}).departure,false);
  assert.equal(archiveViolationReasons({ll:10,calls:10,departure:'08:00:01',firstCall:'09:00:00'}).departure,true);
  assert.equal(archiveViolationReasons({ll:10,calls:10,departure:'08:00:00',firstCall:'09:00:01'}).firstCall,true);
  assert.equal(archiveViolationReasons({ll:10,calls:10,departure:'',firstCall:''}).firstCall,false);
});

test('DWK archive cloud merge keeps the latest edit per DA and merges different DAs',()=>{
  const local=[
    {key:'2026-12-24|2612-CLC|221240',code:'221240',notes:{call:'Catatan kantor'},updatedAt:'2026-12-24T01:00:00.000Z'},
    {key:'2026-12-24|2612-CLC|221241',code:'221241',notes:{call:'Catatan lokal'},updatedAt:'2026-12-24T01:00:00.000Z'}
  ];
  const remote=[
    {key:'2026-12-24|2612-CLC|221240',code:'221240',notes:{call:'Catatan rumah terbaru'},updatedAt:'2026-12-24T02:00:00.000Z'},
    {key:'2026-12-24|2612-CLC|221242',code:'221242',notes:{departure:'Tertahan'},updatedAt:'2026-12-24T01:30:00.000Z'}
  ];
  const merged=mergeArchiveItems(local,remote);
  assert.equal(merged.length,3);
  assert.equal(merged.find(x=>x.code==='221240').notes.call,'Catatan rumah terbaru');
  assert.ok(merged.some(x=>x.code==='221241'));
  assert.ok(merged.some(x=>x.code==='221242'));
});

test('DWK archive deletion tombstone suppresses stale snapshots but allows a later re-archive',()=>{
  const deletedAt='2026-12-24T03:00:00.000Z';
  assert.equal(archiveItemAfterTombstone({updatedAt:'2026-12-24T02:59:59.000Z'},deletedAt),false);
  assert.equal(archiveItemAfterTombstone({updatedAt:deletedAt},deletedAt),false);
  assert.equal(archiveItemAfterTombstone({updatedAt:'2026-12-24T03:00:01.000Z'},deletedAt),true);
});
