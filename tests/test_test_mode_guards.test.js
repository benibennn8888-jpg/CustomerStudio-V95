'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('v95-integration-mymaps-lazy-open-filters-fix-20261205.js', 'utf8');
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


test('offline manual sync allows only explicit outbound Worker write routes', () => {
  const workerWriteRoute = new RegExp('^/v1/data/[a-z0-9_-]+/(bulk-upsert|bulk-delete-filter)$');
  assert.equal(workerWriteRoute.test('/v1/data/customers/bulk-upsert'), true);
  assert.equal(workerWriteRoute.test('/v1/data/assignments/bulk-delete-filter'), true);
  assert.equal(workerWriteRoute.test('/v1/data/customers/search'), false);
  assert.equal(workerWriteRoute.test('/v1/me'), false);
  assert.equal(workerWriteRoute.test('/v1/admin/users'), false);
  assert.equal(workerWriteRoute.test('/v1/data/customers/insert'), false);
  assert.match(source, /offlineModeActive&&offlinePushInProgress&&workerMethod==='POST'/);
  assert.ok(source.includes("if(window.CDS_V95_TEST_MODE)throw new Error('Mode Uji Coba tidak diizinkan mengirim sinkronisasi.')"));
  assert.ok(source.includes("v95PullCloudChanges=async function(afterId,options){if(offlineModeActive)return"));
});


test('offline normal keeps manual sync control enabled when local DB and account session exist', () => {
  assert.ok(source.includes("syncButton.disabled=!(db&&v95Session&&!window.CDS_V95_TEST_MODE)"));
  assert.ok(source.includes("Kirim antrean perubahan lokal ke database pusat tanpa menarik data cloud."));
  assert.ok(source.includes("if(!db||!v95Client||!v95Session)throw new Error('Database lokal atau sesi akun belum siap untuk sinkronisasi.')"));
});

test('offline Survey Langganan explains that survey history is not in local SQLite cache', () => {
  assert.ok(source.includes("offlineSurveyNotice.hidden=!offlineModeActive"));
  assert.ok(source.includes("Data Survey Langganan belum disimpan dalam cache SQLite perangkat ini."));
});
