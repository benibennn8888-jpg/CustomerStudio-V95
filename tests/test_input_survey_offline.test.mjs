'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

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

test('Offline survey entry saves locally while Drive photo access remains available separately', () => {
  assert.ok(source.includes('Survey tersimpan di SQLite/IndexedDB lokal'));
  assert.match(source, /Mode Offline: internet tetap digunakan untuk Google Drive/);
  assert.match(source, /v95OfflineDrivePhotosEnabled=true/);
});

test('Offline Mode keeps external Google Drive and map services reachable while database writes remain guarded', () => {
  const guardStart = source.indexOf('function installOfflineNetworkGuard()');
  const guardEnd = source.indexOf('// One explicit, read-only history operation', guardStart);
  const guard = source.slice(guardStart, guardEnd);
  assert.ok(guardStart >= 0 && guardEnd > guardStart);
  assert.match(guard, /const isWorker=!!workerBase/);
  assert.match(guard, /const isSupabaseRest=!!supabaseBase/);
  assert.match(guard, /if\(offlineModeActive&&\(\(isWorker&&!/);
  assert.doesNotMatch(guard, /if\(offlineModeActive\)\s*return Promise\.resolve/);
  assert.match(guard, /allowedOfflinePhotoMetadataPush/);
  assert.match(source, /fetch\('https:\/\/www\.googleapis\.com\/drive\/v3\/files\?/);
  assert.match(source, /fetch\('https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files/);
  assert.match(source, /Mode Offline: internet tetap digunakan untuk Google Drive/);
});

test('Offline Input Survey photo files are uploaded to Drive while metadata stays in local SQLite until manual sync', () => {
  assert.match(source, /CREATE TABLE IF NOT EXISTS '\+PHOTO_TABLE\+/);
  assert.match(source, /window\.v95FieldSyncOfflinePhotoQueue=async function\(\)/);
  assert.match(source, /v95Client\.from\('customer_photos'\)\.insert\(meta\)/);
  assert.match(source, /sync_status=0/);
  assert.match(source, /if\(OFFLINE\(\)\)return uploadOfflineStorePhoto/);
  assert.match(source, /if\(OFFLINE\(\)\)return uploadOfflineIdentityPhoto/);
  assert.match(source, /v95DriveDownload\(item\.drive_file_id\)/);
  assert.match(source, /localStorage\.setItem\(driveFoldersCacheKey\(\)/);
  assert.match(source, /v95DriveFindOrCreateFolder\(token,root,'Foto Toko'\)/);
});

test('Store-photo mirroring is one-way: LRR may create DLM, DLM never creates LRR', () => {
  const start=source.indexOf('function v95StorePhotoUploadTargets');
  assert.notEqual(start,-1,'shared one-way category helper exists');
  const end=source.indexOf('\n}',start)+2;
  assert.ok(end>start);
  const helper=vm.runInNewContext(source.slice(start,end)+';v95StorePhotoUploadTargets');
  assert.deepEqual(Array.from(helper('LRR',[])),['LRR','DLM']);
  assert.deepEqual(Array.from(helper('LRR',['DLM'])),['LRR']);
  assert.deepEqual(Array.from(helper('DLM',[])),['DLM']);
  assert.deepEqual(Array.from(helper('DLM',['LRR'])),['DLM']);
  assert.deepEqual(Array.from(helper('CHL',[])),['CHL']);
  assert.deepEqual(Array.from(helper('PJG',['LRR','DLM'])),['PJG']);
});

test('Online and Offline photo uploads both use the shared one-way LRR-to-DLM rule', () => {
  assert.match(source,/categories=v95StorePhotoUploadTargets\(cat,existingCategories\)/);
  assert.match(source,/const categories=v95StorePhotoUploadTargets\(cat,existingCategories\)/);
  assert.match(source,/const existingCategories=existing\.map\(x=>driveFileCategory\(x\.name\)\)\.filter\(Boolean\)/);
  assert.match(source,/cat==='LRR'&&!existing\.has\('DLM'\)/);
});
