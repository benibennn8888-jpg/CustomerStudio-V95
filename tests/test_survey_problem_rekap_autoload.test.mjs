'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const active=readFileSync(new URL('../v95-integration-mymaps-lazy-open-filters-fix-20261205.js',import.meta.url),'utf8');
const standalone=readFileSync(new URL('../v95-integration-problem-proposal-rekap-20261228.js',import.meta.url),'utf8');
const launcher=readFileSync(new URL('../v95-integration-survey-utility-button-fix-20261218.js',import.meta.url),'utf8');
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const serviceWorker=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');

test('rekap loader uses the verified active tenant owner and a read-only query',()=>{
  const loadStart=active.indexOf('async function load(){');
  const loadEnd=active.indexOf('function openEditor(',loadStart);
  assert.ok(loadStart>=0&&loadEnd>loadStart,'problem rekap loader must exist');
  const load=active.slice(loadStart,loadEnd);
  assert.match(load,/const tenantOwner=String\(v95DataOwnerId\(\)\|\|''\)\.trim\(\)/);
  assert.match(load,/from\('customer_problem_proposals'\)/);
  assert.match(load,/\.eq\('owner_id',tenantOwner\)/);
  assert.doesNotMatch(load,/\.delete\(|\.update\(|\.insert\(/);
});

test('opening the Problem Proposal rekap panel automatically triggers a re-load',()=>{
  assert.match(launcher,/id==='v95ProblemProposalRekapPanel'/);
  assert.match(launcher,/window\.v95LoadProblemProposalRekap\(\)/);
});

test('manual Muat Rekap remains available as a retry control',()=>{
  assert.match(active,/\$\('v95ProblemRekapLoad'\).*addEventListener\('click',load\)/);
  assert.match(index,/<button type="button" id="v95ProblemRekapLoad">Muat Rekap<\/button>/);
});

test('zero-result and database-error states are distinct; records are not deleted by the loader',()=>{
  assert.match(active,/0 usulan ditemukan pada pemilik data aktif/);
  assert.match(active,/Rekap tidak dapat dimuat:/);
  assert.match(active,/Tidak ada record yang dihapus oleh proses Muat Rekap/);
});

test('updated Survey modules are referenced by the page and precached with a new shell version',()=>{
  assert.match(index,/mymaps-lazy-open-filters-fix-20261205\.js\?v=20261228-proposal-pk-diagnostic-1/);
  assert.match(index,/survey-utility-button-fix-20261218\.js\?v=20261228-problem-rekap-load-1/);
  assert.match(serviceWorker,/customerstudio-v95-shell-v63/);
  assert.match(serviceWorker,/mymaps-lazy-open-filters-fix-20261205\.js\?v=20261228-proposal-pk-diagnostic-1/);
  assert.match(serviceWorker,/survey-utility-button-fix-20261218\.js\?v=20261228-problem-rekap-load-1/);
  assert.match(index,/v95-integration-problem-proposal-rekap-20261228\.js\?v=20261228-rekap-bootstrap-1/);
  assert.match(serviceWorker,/customerstudio-v95-shell-v63/);
  assert.match(serviceWorker,/v95-integration-problem-proposal-rekap-20261228\.js\?v=20261228-rekap-bootstrap-1/);
  assert.match(standalone,/problemRekapOwnerId\(\)/);
  assert.match(standalone,/window\.v95LoadProblemProposalRekap=load/);
});


test('Problem Proposal customer changes clear draft fields and never reuse another customer photo',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  assert.match(standalone,/function resetProposalDraft\(\)/);
  assert.match(standalone,/selectedFile=file\|\|null;clearPreview\(\)/);
  assert.match(standalone,/button\.dataset\.customerCode/);
  assert.match(standalone,/data-customer-code=/);
  const sw=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
  assert.match(sw,/customerstudio-v95-shell-v63/);
});


test('customer+DA duplicate history lookup is not narrowed to a single owner id',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const start=standalone.indexOf('async function fetchProposalHistory(code)');
  const end=standalone.indexOf('function ensureProposalHistoryPanel()',start);
  const query=standalone.slice(start,end);
  assert.match(query,/\.eq\('customer_code',customerCode\)/);
  assert.doesNotMatch(query,/\.eq\('owner_id'/);
  assert.match(query,/Row-level security still applies/);
});


test('primary-key conflict handling and repair SQL are included in current proposal bundle',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const sql=readFileSync(new URL('../sql/repair_customer_problem_proposals_primary_key_sequence.sql',import.meta.url),'utf8');
  assert.match(standalone,/customer_problem_proposals_pkey/);
  assert.match(sql,/pg_get_serial_sequence/);
  assert.match(serviceWorker,/customerstudio-v95-shell-v63/);
});


test('proposal primary-key error points to safe diagnostics and the shell cache is refreshed',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const sql=readFileSync(new URL('../sql/diagnose_customer_problem_proposals_primary_key.sql',import.meta.url),'utf8');
  assert.match(standalone,/diagnose_customer_problem_proposals_primary_key\.sql/);
  assert.match(sql,/pg_get_constraintdef/);
  assert.match(serviceWorker,/customerstudio-v95-shell-v63/);
});
