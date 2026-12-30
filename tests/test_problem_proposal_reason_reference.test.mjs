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
const migration=readFileSync(new URL('../sql/tidb_create_customer_problem_reason_references_v2.sql',import.meta.url),'utf8');

test('normalizes the raw WhatsApp phrase without changing its meaning',()=>{
  assert.equal(
    references.normalizePattern('HAPUS, ambil digrosir, kurang potensi'),
    'hapus ambil digrosir kurang potensi'
  );
  assert.equal(references.normalizePattern('  Toko   Bangkrut! '),'toko bangkrut');
});

test('online reference service uses the authenticated TiDB Worker bridge, not local or direct Supabase storage',()=>{
  const service=readFileSync(new URL('../v95-problem-proposal-reason-reference.js',import.meta.url),'utf8');
  assert.equal(references.TABLE,'customer_problem_reason_references_v2');
  assert.match(service,/v95GetAccessContext/);
  assert.match(service,/CDS_V95_TURSO_STATUS/);
  assert.match(service,/context\.client/);
  assert.match(service,/\.in\('normalized_pattern',batch\)/);
  assert.match(service,/\.upsert\(batch,\{onConflict:'id'\}\)/);
  assert.match(service,/id:ownerId\+':'\+normalized/);
  assert.match(service,/owner_id:ownerId/);
  assert.match(service,/updated_at:new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(service,/window\.v95Client|window\.v95Session|v95CloudReady|localStorage|indexedDB|supabase/i);
});

test('unclassified WhatsApp text can be resolved from TiDB references before the preview is rendered',()=>{
  assert.match(input,/REASON_REFERENCE\.readForTexts\(referenceTexts\)/);
  assert.match(input,/applyReasonReferencesToGroups\(\)/);
  assert.match(input,/group\.referenceMatched=true/);
  assert.match(input,/Keterangan dipilih otomatis dari referensi online/);
  assert.match(input,/koneksi TiDB melalui Cloudflare Worker/);
});

test('manual category choice is stored in TiDB after a proposal or a verified prior proposal',()=>{
  assert.match(input,/group\.categoryManuallySelected=!!target\.value/);
  assert.match(input,/referenceDrafts\.push\(\{group:group,rawText:group\.rawReasons\[0\]/);
  assert.match(input,/referenceOnlyGroups\.add\(group\)/);
  assert.match(input,/REASON_REFERENCE\.saveMany\(savedReferenceDrafts\)/);
  assert.match(input,/referensi keterangan tersimpan di TiDB/);
  assert.doesNotMatch(input,/Supabase Cloud/);
});

test('already-saved DA rows can retry learning a manual phrase without creating duplicate proposals',()=>{
  assert.match(input,/pendingReferenceRetry\(group\)/);
  assert.match(input,/referenceRetryTotal/);
  assert.match(input,/if\(!entries\.length&&!referenceOnlyGroups\.size\)/);
  assert.match(input,/referenceOnlyGroups\.add\(group\)/);
  assert.match(input,/confirmedGroups\.has\(draft\.group\)/);
  assert.match(input,/group\.referenceSaved=true/);
});

test('worker exposes the versioned reference table to Survey Langganan users and tenant-scopes it without device sync copies',()=>{
  assert.match(worker,/customer_problem_reason_references_v2: \["id", \["surveyLangganan"\]\]/);
  assert.match(worker,/name !== PROBLEM_REASON_REFERENCE_TABLE/);
  assert.match(worker,/table !== PROBLEM_REASON_REFERENCE_TABLE/);
  assert.match(worker,/ensureProblemReasonReferenceSchema\(ctx\.db\)/);
  assert.match(worker,/CREATE TABLE IF NOT EXISTS \$\{quote\(PROBLEM_REASON_REFERENCE_TABLE\)\}/);
  assert.match(worker,/customer_problem_reason_references_v2","customer_survey_entries/);
  assert.match(worker,/PRIMARY KEY \(id\)/);
  assert.match(worker,/UNIQUE \(owner_id, normalized_pattern\)/);
});

test('TiDB v2 migration creates a clean tenant-scoped table without depending on the legacy schema',()=>{
  assert.match(migration,/CREATE TABLE IF NOT EXISTS customer_problem_reason_references_v2/i);
  assert.match(migration,/owner_id VARCHAR\(64\) NOT NULL/i);
  assert.match(migration,/PRIMARY KEY \(id\)/i);
  assert.match(migration,/UNIQUE \(owner_id, normalized_pattern\)/i);
  assert.match(migration,/updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP/i);
  assert.doesNotMatch(migration,/auth\.users|ENABLE ROW LEVEL SECURITY|CREATE POLICY/i);
});

test('index and service worker load the shared reference service and invalidate the old shell',()=>{
  const rules=index.indexOf('v95-problem-proposal-whatsapp-rules.js');
  const service=index.indexOf('v95-problem-proposal-reason-reference.js');
  const inputIndex=index.indexOf('v95-problem-proposal-whatsapp-input.js');
  assert.ok(rules>=0&&service>rules&&inputIndex>service);
  assert.match(sw,/customerstudio-v95-shell-v70/);
  assert.ok(sw.includes('v95-problem-proposal-reason-reference.js'));
  assert.ok(sw.includes('20261231-online-reason-ref-2'));
});
