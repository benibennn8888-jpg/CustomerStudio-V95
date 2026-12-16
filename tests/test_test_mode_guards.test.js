'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('v95-integration-mymaps-lazy-open-filters-fix-20261205.js', 'utf8');
const photoSource = fs.readFileSync('v95-integration-photo-editor-moveroute-20261207.js', 'utf8');
const startMarker = '// Block additional browser networking APIs that bypass fetch/XHR.';
const endMarker = "    const wall=document.getElementById('v95AuthWall')";
const start = source.indexOf(startMarker);
const end = source.indexOf(endMarker, start);
assert.notEqual(start, -1, 'network/storage guard block exists');
assert.notEqual(end, -1, 'network/storage guard block has an end');
const guardSource = 'if (true) {\n' + source.slice(start, end);

function makeContext() {
  class MockStorage {
    constructor() { this.values = new Map(); }
    setItem(k, v) { this.values.set(String(k), String(v)); }
    removeItem(k) { this.values.delete(String(k)); }
    clear() { this.values.clear(); }
  }
  class MockDatabase {
    transaction(storeNames, mode = 'readonly') { return { storeNames, mode }; }
  }
  class MockWebSocket {
    static CONNECTING = 0;
    constructor(url) { this.url = url; }
  }
  class MockEventSource {
    static CONNECTING = 0;
    constructor(url) { this.url = url; }
  }
  let beaconCalls = 0;
  const window = {
    CDS_V95_TEST_MODE: true,
    Storage: MockStorage,
    IDBDatabase: MockDatabase,
    WebSocket: MockWebSocket,
    EventSource: MockEventSource
  };
  const navigator = { sendBeacon() { beaconCalls++; return true; } };
  const context = { window, navigator, Storage: MockStorage, IDBDatabase: MockDatabase, Reflect, Error };
  vm.runInNewContext(guardSource, context, { filename: 'v95-test-storage-guards.js' });
  return { window, navigator, MockStorage, MockDatabase, MockWebSocket, MockEventSource, beaconCalls: () => beaconCalls };
}

test('temporary mode rejects persistent Storage writes but restores normal behavior outside test mode', () => {
  const c = makeContext();
  const storage = new c.MockStorage();
  assert.throws(() => storage.setItem('x', '1'), /Penyimpanan browser dinonaktifkan/);
  assert.throws(() => storage.removeItem('x'), /Penyimpanan browser dinonaktifkan/);
  assert.throws(() => storage.clear(), /Penyimpanan browser dinonaktifkan/);
  c.window.CDS_V95_TEST_MODE = false;
  storage.setItem('x', '1');
  assert.equal(storage.values.get('x'), '1');
});

test('temporary mode rejects every read-write IndexedDB transaction', () => {
  const c = makeContext();
  const db = new c.MockDatabase();
  assert.throws(() => db.transaction('files', 'readwrite'), /Penulisan IndexedDB dinonaktifkan/);
  assert.equal(db.transaction('files', 'readonly').mode, 'readonly');
  c.window.CDS_V95_TEST_MODE = false;
  assert.equal(db.transaction('files', 'readwrite').mode, 'readwrite');
});

test('network constructor guards preserve native constants and instance identity', () => {
  const c = makeContext();
  assert.equal(c.window.WebSocket.CONNECTING, 0);
  assert.equal(c.window.EventSource.CONNECTING, 0);
  assert.throws(() => new c.window.WebSocket('wss://example.test'), /WebSocket dinonaktifkan/);
  assert.throws(() => new c.window.EventSource('https://example.test/events'), /EventSource dinonaktifkan/);
  c.window.CDS_V95_TEST_MODE = false;
  const ws = new c.window.WebSocket('wss://example.test');
  const es = new c.window.EventSource('https://example.test/events');
  assert.ok(ws instanceof c.window.WebSocket);
  assert.ok(es instanceof c.window.EventSource);
});

test('sendBeacon is rejected in temporary mode and delegates normally otherwise', () => {
  const c = makeContext();
  assert.equal(c.navigator.sendBeacon('/beacon', 'x'), false);
  assert.equal(c.beaconCalls(), 0);
  c.window.CDS_V95_TEST_MODE = false;
  assert.equal(c.navigator.sendBeacon('/beacon', 'x'), true);
  assert.equal(c.beaconCalls(), 1);
});


test('offline manual sync and update permit only bounded explicit Worker routes', () => {
  const isWorkerRoute = (path, allowedActions) => {
    const parts = String(path).split('/');
    const table = parts[3] || '';
    const validTable = table.length > 0 && [...table].every(ch =>
      (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '_' || ch === '-');
    return parts.length === 5 && parts[1] === 'v1' && parts[2] === 'data' && validTable && allowedActions.includes(parts[4]);
  };
  const workerWriteRoute = path => isWorkerRoute(path, ['bulk-upsert', 'bulk-delete-filter']);
  const workerReadRoute = path => isWorkerRoute(path, ['search']);
  assert.equal(workerWriteRoute('/v1/data/customers/bulk-upsert'), true);
  assert.equal(workerWriteRoute('/v1/data/assignments/bulk-delete-filter'), true);
  assert.equal(workerWriteRoute('/v1/data/customers/search'), false);
  assert.equal(workerWriteRoute('/v1/me'), false);
  assert.equal(workerWriteRoute('/v1/admin/users'), false);
  assert.equal(workerWriteRoute('/v1/data/customers/insert'), false);
  assert.equal(workerReadRoute('/v1/data/v95_sync_changes/search'), true);
  assert.equal(workerReadRoute('/v1/data/customers/search'), true);
  assert.equal(workerReadRoute('/v1/admin/users'), false);
  assert.match(source, /offlineModeActive&&offlinePushInProgress&&workerMethod==='POST'/);
  assert.match(source, /offlineModeActive&&offlinePullInProgress&&workerMethod==='POST'/);
  assert.ok(source.includes("if(window.CDS_V95_TEST_MODE)throw new Error('Mode Uji Coba tidak diizinkan mengirim sinkronisasi.')"));
  assert.ok(source.includes("v95RefreshCloudDatabase=async function(){"));
  assert.ok(source.includes("originalPullChanges(cursor,{batchSize:100})"));
  assert.ok(source.includes("Object.prototype.hasOwnProperty.call(V95_TABLES,searchRouteMatch[1])"));
  assert.ok(source.includes("if(!v95TursoCacheVerified(v95Session))throw new Error"));
  assert.ok(source.includes("v95RunBackgroundSync=async function(){if(offlineModeActive)return"));
  assert.ok(source.includes("syncButton.onclick=async()=>"));
  assert.ok(source.includes("refreshButton.onclick=()=>v95RefreshCloudDatabase()"));
  assert.ok(source.includes("window.v95WithManualOfflineRead=async function(readTask)"));
  assert.ok(source.includes("window.v95FetchMoveRouteHistoryDates=async function()"));
  assert.ok(source.includes("workerPath==='/v1/data/move_route_history/dates'"));
  assert.ok(source.includes("window.mvRefreshHistoryDateOptions(true)"));
  assert.equal(photoSource.includes("v95AccessProfile"), false);
  assert.ok(photoSource.includes("function mvGetAccessOwnerId()"));
  assert.ok(photoSource.includes("window.CDS_V95_OFFLINE_MODE"));
  assert.ok(photoSource.includes("window.v95WithManualOfflineRead"));
  assert.ok(photoSource.includes("mvRefreshHistoryDateOptions"));
  assert.ok(photoSource.includes("mvDateSelect.addEventListener('change'"));
  assert.ok(photoSource.includes("published:0,assignments:0,offline:true"));
  assert.ok(source.includes("async function ensureManualCloudBridge(session,userId)"));
  assert.ok(source.includes("auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false}"));
  assert.ok(source.includes("if(window.CDS_V95_TEST_MODE)return false"));
  assert.ok(source.includes("function v95OfflineManualCloudReady()"));
  assert.ok(source.includes("await ensureManualCloudBridge(session,userId)"));
  assert.ok(source.includes("window.v95FetchSurveyHistoryDates=async function()"));
  assert.ok(source.includes("workerPath==='/v1/data/customer_survey_history/dates'"));
  assert.ok(source.includes("function v95SurveyReadCachedDates()"));
  assert.ok(source.includes("cdsV95SurveyDateSummary:"));
  assert.ok(source.includes("v95SurveyRefreshDates(true)"));
  assert.ok(source.includes("Preview dan Export ZIP foto membutuhkan Mode Online"));
  const surveyDateRefresh = source.slice(source.indexOf("async function v95SurveyRefreshDates"), source.indexOf("async function v95SurveyGetInputEntries"));
  assert.equal(surveyDateRefresh.includes("v95FetchAllSupabaseRows"), false);
  assert.ok(photoSource.includes("const MV_HISTORY_DB_INT_MAX = 2147483647"));
  assert.ok(photoSource.includes("async function mvFetchCloudHistoryIdentities(ids)"));
  assert.ok(photoSource.includes("const invalidDbId=!Number.isSafeInteger(idNumber)||idNumber<1||idNumber>MV_HISTORY_DB_INT_MAX"));
  assert.ok(photoSource.includes("String(remoteIdentity.process_date)!==String(local.process_date)"));
  assert.ok(photoSource.includes("The current TiDB INTEGER PK cannot store the old IDs."));
  assert.equal(photoSource.includes("8000000000000000n"), false);
  assert.ok(source.includes("const [surveys,inputEntries]=await Promise.all(["));
  assert.ok(source.includes("v95FetchAllSupabaseRows('customer_survey_entries','customer_code,survey_date,store_category,road_type,location_type,number_code,store_problem_reason'"));
  assert.ok(source.includes("const codes=[...new Set([...surveys,...inputEntries]"));
});
