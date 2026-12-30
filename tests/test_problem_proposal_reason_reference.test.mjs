'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require=createRequire(import.meta.url);
const references=require('../v95-problem-proposal-reason-reference.js');
const input=readFileSync(new URL('../v95-problem-proposal-whatsapp-input.js',import.meta.url),'utf8');
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
const worker=readFileSync(new URL('../worker/src/index.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../sql/tidb_create_customer_problem_reason_references.sql',import.meta.url),'utf8');

test('normalizes the raw WhatsApp phrase without changing its meaning',()=>{
  assert.equal(
    references.normalizePattern('HAPUS, ambil digrosir, kurang potensi'),
    'hapus ambil digrosir kurang potensi'
  );
  assert.equal(references.normalizePattern('  Toko   Bangkrut! '),'toko bangkrut');
});

test('online reference service uses the authenticated TiDB Worker bridge, not local or direct Supabase storage',()=>{
  const source=readFileSync(new URL('../v95-problem-proposal-reason-reference.js',import.meta.url),'utf8');
  assert.equal(references.TABLE,'customer_problem_reason_references');
  assert.match(source,/v95GetAccessContext/);
  assert.match(source,/CDS_V95_TURSO_STATUS/);
  assert.match(source,/context\.client/);
  assert.match(source,/\.in\('normalized_pattern',batch\)/);
  assert.match(source,/\.upsert\(batch,\{onConflict:'id'\}\)/);
  assert.match(source,/id:ownerId\+': '\+normalized/);
  assert.match(source,/owner_id:ownerId/);
  assert.doesNotMatch(source,/window\.v95Client|window\.v95Session|v95CloudReady|localStorage|indexedDB|supabase/i);
});

test('unclassified WhatsApp text can be resolved from TiDB references before the preview is rendered',()=>{
  assert.match(input,/REASON_REFERENCE\.readForTexts\(referenceTexts\)/);
  assert.match(input,/applyReasonReferencesToGroups\(\)/);
  assert.match(input,/group\.referenceMatched=true/);
  assert.match(input,/Keterangan dipilih otomatis dari referensi online/);
  assert.match(input,/koneksi TiDB melalui Cloudflare Worker/);
});

test('manual category choice is stored in TiDB only after the proposal row succeeds',()=>{
  assert.match(input,/group\.categoryManuallySelected=!!target\.value/);
  assert.match(input,/referenceDrafts\.push\(\{group:group,rawText:group\.rawReasons\[0\]/);
  assert.match(input,/savedReferenceDrafts=referenceDrafts\.filter\(draft=>insertedGroups\.has\(draft\.group\)\)/);
  assert.match(input,/if\(successCount&&savedReferenceDrafts\.length\)/);
  assert.match(input,/REASON_REFERENCE\.saveMany\(savedReferenceDrafts\)/);
  assert.match(input,/referensi keterangan tersimpan di TiDB/);
  assert.doesNotMatch(input,/Supabase Cloud/);
});

test('worker exposes the reference table to Survey Langganan users with tenant isolation and no device sync copy',()=>{
  assert.match(worker,/customer_problem_reason_references: \["id", \["surveyLangganan"\]\]/);
  assert.match(worker,/name !== "customer_problem_reason_references"/);
  assert.match(worker,/if \(table !== "customer_problem_reason_references"\) await recordChanges/);
  assert.match(worker,/customer_problem_reason_references","customer_survey_entries/);
});

test('TiDB migration creates a tenant-scoped indexed table and avoids Supabase policies',()=>{
  assert.match(migration,/CREATE TABLE IF NOT EXISTS customer_problem_reason_references/i);
  assert.match(migration,/owner_id VARCHAR\(64\) NOT NULL/i);
  assert.match(migration,/PRIMARY KEY \(id\)/i);
  assert.match(migration,/UNIQUE KEY uq_customer_problem_reason_owner_pattern \(owner_id, normalized_pattern\)/i);
  assert.match(migration,/ENGINE=InnoDB/i);
  assert.match(migration,/TiDB through Cloudflare Worker/i);
  assert.doesNotMatch(migration,/auth\.users|ENABLE ROW LEVEL SECURITY|CREATE POLICY|SUPABASE/i);
});

test('index and service worker load the shared reference service and invalidate the old shell',()=>{
  const rules=index.indexOf('v95-problem-proposal-whatsapp-rules.js');
  const service=index.indexOf('v95-problem-proposal-reason-reference.js');
  const inputIndex=index.indexOf('v95-problem-proposal-whatsapp-input.js');
  assert.ok(rules>=0&&service>rules&&inputIndex>service);
  assert.match(sw,/customerstudio-v95-shell-v69/);
  assert.ok(sw.includes('v95-problem-proposal-reason-reference.js'));
  assert.ok(sw.includes('20261231-online-reason-ref-1'));
});
