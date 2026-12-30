import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const integration=readFileSync(new URL('../v95-integration.js',import.meta.url),'utf8');
const monitoring=readFileSync(new URL('../v95-dashboard-monitoring.js',import.meta.url),'utf8');
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const serviceWorker=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');

// Dashboard queue monitoring is read-only: only the existing sync acknowledger may remove queue rows.
test('sync engine publishes a live progress snapshot without changing queue acknowledgement rules',()=>{
  assert.match(integration,/let v95SyncProgressState\s*=\s*\{/);
  assert.match(integration,/window\.v95GetSyncProgressSnapshot=\(\)=>/);
  assert.match(integration,/window\.dispatchEvent\(new CustomEvent\('v95:sync-progress'/);
  const start=integration.indexOf('async function v95SyncChanges(){');
  const end=integration.indexOf('window.v95PrepareCustomerSort',start);
  const sync=integration.slice(start,end);
  assert.match(sync,/status:'running',total:snapshot\.length,processed:0/);
  assert.match(sync,/processed:acknowledgedItems/);
  assert.match(sync,/status:'complete'/);
  assert.match(sync,/status:'error'/);
  assert.match(sync,/DELETE FROM _v95_change_queue WHERE id=\? AND revision=\?/);
});

test('local queue snapshot includes waiting, in-flight and per-table queue details',()=>{
  assert.match(integration,/window\.v95GetLocalQueueSnapshot\s*=\s*function\(\)/);
  const start=integration.indexOf('window.v95GetLocalQueueSnapshot = function(){');
  const end=integration.indexOf('window.v95GetLocalMonitoringSnapshot = function(){',start);
  const snapshot=integration.slice(start,end);
  assert.match(snapshot,/queue_total/);
  assert.match(snapshot,/queue_by_table/);
  assert.match(snapshot,/sync_progress:window\.v95GetSyncProgressSnapshot/);
});

test('Dashboard refreshes local queue display every second only while visible on Dashboard',()=>{
  assert.match(monitoring,/function renderQueueLocal\(local\)/);
  assert.match(monitoring,/setInterval\(\(\)=>\{/);
  assert.match(monitoring,/\},1000\)/);
  assert.match(monitoring,/dashboardIsActive\(\)/);
  assert.match(monitoring,/document\.hidden/);
  assert.match(monitoring,/visibilitychange/);
  assert.match(monitoring,/clearInterval\(queueRefreshTimer\)/);
  const start=monitoring.indexOf('function startQueueRefresh(){');
  const end=monitoring.indexOf('function bindQueueRefreshEvents()',start);
  const poll=monitoring.slice(start,end);
  assert.doesNotMatch(poll,/v95RequestMonitoringSummary|refresh\(true\)/);
});

test('Dashboard shows acknowledged progress, remaining local queue and last update time',()=>{
  assert.match(monitoring,/vmQueueProgress/);
  assert.match(monitoring,/vmQueueProgressBar/);
  assert.match(monitoring,/progress\.processed/);
  assert.match(monitoring,/progress\.total/);
  assert.match(monitoring,/progress\.error/);
  assert.match(monitoring,/vmQueueUpdated/);
  assert.match(monitoring,/aria-live="polite"/);
});

test('queue display updates immediately on sync progress events and does not mutate queue data',()=>{
  assert.match(monitoring,/addEventListener\('v95:sync-progress'/);
  assert.match(monitoring,/renderQueueLocal\(\)/);
  const start=monitoring.indexOf('function renderQueueLocal(local)');
  const end=monitoring.indexOf('function dashboardIsActive()',start);
  const render=monitoring.slice(start,end);
  assert.doesNotMatch(render,/DELETE FROM|UPDATE _v95_change_queue|clear.*queue/i);
});

test('new monitoring scripts are versioned and the Service Worker precaches the exact versions',()=>{
  const integrationTag='v95-integration.js?v=20261229-queue-controls-1';
  const monitoringTag='v95-dashboard-monitoring.js?v=20261229-queue-controls-1';
  assert.ok(index.includes(integrationTag));
  assert.ok(index.includes(monitoringTag));
  assert.ok(serviceWorker.includes("'./"+integrationTag+"'"));
  assert.ok(serviceWorker.includes("'./"+monitoringTag+"'"));
  assert.match(serviceWorker,/customerstudio-v95-shell-v66/);
  assert.match(monitoring,/id="vmPauseQueue"/);
  assert.match(monitoring,/id="vmCancelSortQueue"/);
});


test('LPD can sync while the large Assignment backlog stays protected',()=>{
  const start=integration.indexOf('async function v95SyncChanges(){');
  const end=integration.indexOf('window.v95PrepareCustomerSort',start);
  const sync=integration.slice(start,end);
  assert.match(sync,/protectAssignmentBacklog=pendingAssignments>100000/);
  assert.match(sync,/WHERE table_name='lpd_records' ORDER BY id LIMIT 5000/);
  assert.match(sync,/return \{paused:true,pausedAssignments:true/);
  assert.match(sync,/syncedTable:'lpd_records'/);
  assert.match(sync,/remainingAssignments/);
  assert.doesNotMatch(sync,/if\(pendingAssignments>100000\)\{[\s\S]{0,800}?return \{paused:true,reason:'assignment-queue-protection'/);
});

test('LPD page refreshes when cloud sync applies new LPD records while it is open',()=>{
  assert.match(integration,/\['customers','sales','cover','routeRecap','lpdPage','masterKecamatanPage'/);
  assert.match(integration,/if\(syncResult\?\.pausedAssignments\)/);
  assert.match(integration,/toast\(syncResult\.message\)/);
});
