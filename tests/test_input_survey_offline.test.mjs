'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('v95-integration-mymaps-lazy-open-filters-fix-20261205.js', 'utf8');

test('Input Survey has a tenant-scoped local SQLite store keyed by owner, customer, and survey date', () => {
  assert.match(source, /CREATE TABLE IF NOT EXISTS '\+TABLE\+/);
  assert.match(source, /PRIMARY KEY\(owner_id,customer_code,survey_date\)/);
  assert.match(source, /sync_status INTEGER NOT NULL DEFAULT 0/);
  assert.match(source, /CREATE INDEX IF NOT EXISTS idx_v95_offline_survey_date/);
});

test('offline and temporary test modes save locally before any cloud call', () => {
  const start = source.indexOf('v95FieldSaveSurvey=async function(){', source.indexOf('V95 Input Survey offline-first storage'));
  const end = source.indexOf('\n    };', start);
  assert.notEqual(start, -1, 'offline-aware Input Survey save function exists');
  assert.notEqual(end, -1, 'offline-aware Input Survey save function closes');
  const save = source.slice(start, end);
  assert.match(save, /const localOnly=OFFLINE\(\)\|\|navigator\.onLine===false/);
  assert.match(save, /if\(localOnly\)\{/);
  assert.match(save, /writeLocal\(data,TEST\(\)\?2:0\)/);
  assert.match(save, /await persistLocal\(\)/);
  assert.ok(save.indexOf('if(localOnly){') < save.indexOf("v95Client.from('customer_survey_entries')"));
  assert.match(save, /Mode Uji Sementara/);
});

test('online sync sends both result and date-history rows using composite tenant keys', () => {
  assert.match(source, /window\.v95FieldSyncOfflineSurveyQueue=async function\(\)/);
  assert.match(source, /v95Client\.from\('customer_survey_entries'\)\.upsert\(entries,\{onConflict:'owner_id,customer_code,survey_date'\}\)/);
  assert.match(source, /v95Client\.from\('customer_survey_history'\)\.upsert\(history,\{onConflict:'owner_id,customer_code,survey_date'\}\)/);
  assert.match(source, /sync_status=1 WHERE owner_id=\? AND customer_code=\? AND survey_date=\?/);
  assert.match(source, /if\(TEST\(\)\)throw new Error\('Mode Uji Lokal tidak diizinkan mengirim data survey ke cloud\.'/);
});

test('manual offline sync pushes survey queue while the existing offline push gate is open', () => {
  const start = source.indexOf('v95SyncAllPendingChanges=async function(){', source.indexOf('function v95InstallOfflineMode'));
  const end = source.indexOf('// Background pulls remain blocked in Offline Mode.', start);
  const sync = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(sync, /offlinePushInProgress=true/);
  assert.match(sync, /await window\.v95FieldSyncOfflineSurveyQueue\(\)/);
  assert.ok(sync.indexOf('offlinePushInProgress=true') < sync.indexOf('await window.v95FieldSyncOfflineSurveyQueue()'));
});

test('offline customer list, survey status, and selected-date loading use local SQLite without cloud reads', () => {
  assert.match(source, /v95FieldLoadSurveyStatusMap=async function\(force=false\)[\s\S]*?if\(OFFLINE\(\)\)[\s\S]*?mergeLocalSurveyStatus\(\)/);
  assert.match(source, /v95FieldRefreshCustomers=async function\(\)[\s\S]*?if\(OFFLINE\(\)&&db\)/);
  assert.match(source, /v95FieldLoadTodayEntry=async function\(\)[\s\S]*?const local=readLocal\([\s\S]*?if\(OFFLINE\(\)\)/);
  assert.match(source, /v95FieldChooseCustomer=async function\(code\)[\s\S]*?if\(!OFFLINE\(\)\)return originalChooseCustomer/);
});

test('Drive photo uploads remain explicitly unavailable offline and do not block survey entry saves', () => {
  assert.match(source, /Upload foto KTP\/NPWP dan foto toko memerlukan Mode Online/);
  assert.match(source, /Survey tersimpan di SQLite\/IndexedDB lokal/);
  assert.match(source, /Google Drive/);
});
