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
const migration=readFileSync(new URL('../sql/create_customer_problem_reason_references.sql',import.meta.url),'utf8');

test('normalizes the raw WhatsApp phrase without changing its meaning',()=>{
  assert.equal(
    references.normalizePattern('HAPUS, ambil digrosir, kurang potensi'),
    'hapus ambil digrosir kurang potensi'
  );
  assert.equal(references.normalizePattern('  Toko   Bangkrut! '),'toko bangkrut');
});

test('online reference service reads exact normalized phrases and writes shared cloud rows',()=>{
  const source=readFileSync(new URL('../v95-problem-proposal-reason-reference.js',import.meta.url),'utf8');
  assert.equal(references.TABLE,'customer_problem_reason_references');
  assert.match(source,/from\(TABLE\)/);
  assert.match(source,/\.in\('normalized_pattern',batch\)/);
  assert.match(source,/\.upsert\(payload,\{onConflict:'normalized_pattern'\}\)/);
  assert.match(source,/v95CloudReady/);
  assert.doesNotMatch(source,/localStorage|indexedDB/i);
});

test('unclassified WhatsApp text can be resolved from cloud references before the preview is rendered',()=>{
  assert.match(input,/REASON_REFERENCE\.readForTexts\(referenceTexts\)/);
  assert.match(input,/applyReasonReferencesToGroups\(\)/);
  assert.match(input,/group\.referenceMatched=true/);
  assert.match(input,/Keterangan dipilih otomatis dari referensi online/);
});

test('manual category choice is saved online together with the original phrase and selected detail',()=>{
  assert.match(input,/group\.categoryManuallySelected=!!target\.value/);
  assert.match(input,/rawText:group\.rawReasons\[0\]/);
  assert.match(input,/problemReason:category,otherReason:other,source:'whatsapp-paste'/);
  assert.match(input,/REASON_REFERENCE\.saveMany\(referenceDrafts\)/);
  assert.match(input,/referensi keterangan tersimpan online/);
});

test('ambiguous duplicate phrase choices are rejected rather than silently overwriting a reference',()=>{
  const source=readFileSync(new URL('../v95-problem-proposal-reason-reference.js',import.meta.url),'utf8');
  assert.match(source,/Teks WhatsApp yang sama dipilih dengan dua keterangan berbeda/);
});

test('Supabase migration makes references shared and accessible only to authenticated users',()=>{
  assert.match(migration,/create table if not exists public\.customer_problem_reason_references/);
  assert.match(migration,/enable row level security/i);
  assert.match(migration,/for select to authenticated/i);
  assert.match(migration,/for insert to authenticated/i);
  assert.match(migration,/for update to authenticated/i);
  assert.match(migration,/auth\.uid\(\) is not null/);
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
