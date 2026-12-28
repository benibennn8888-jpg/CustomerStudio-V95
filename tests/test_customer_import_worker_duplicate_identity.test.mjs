import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const worker = readFileSync(new URL('../v95-customer-import-worker.js', import.meta.url), 'utf8');
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const serviceWorker = readFileSync(new URL('../v95-offline-sw.js', import.meta.url), 'utf8');
const workflow = readFileSync(new URL('../.github/workflows/validate-v95-scripts.yml', import.meta.url), 'utf8');

test('legacy duplicate assignment keys are collapsed to the smallest stable assignment_id', () => {
  assert.match(worker, /CREATE TEMP TABLE _v95_duplicate_assignment_groups AS/);
  assert.match(worker, /MIN\(assignment_id\) AS keep_assignment_id/);
  assert.match(worker, /old_row_count-1/);
  assert.match(worker, /k\.assignment_id<>g\.keep_assignment_id/);
  assert.match(worker, /CREATE UNIQUE INDEX idx_v95_old_assignment_snapshot_key_unique/);
  assert.match(worker, /legacyDuplicateGroupsMerged/);
  assert.match(worker, /legacyDuplicateRowsCollapsed/);
});

test('duplicate assignments are not removed when another table has an unmapped assignment_id reference', () => {
  const guard = worker.indexOf('if(unhandledReferenceTables.length)');
  const deleteAssignments = worker.indexOf('DELETE FROM assignments WHERE assignment_id IN');
  assert.ok(guard >= 0 && deleteAssignments > guard);
  assert.match(worker, /unhandledReferenceTables\.join\(', '\)/);
  assert.match(worker, /belum memiliki pemetaan aman/);
});

test('multiple ACC decisions on the same map block automatic duplicate consolidation before deletion', () => {
  const collisionCheck = worker.indexOf('approvalCollisionCount=Number');
  const deleteAssignments = worker.indexOf('DELETE FROM assignments WHERE assignment_id IN');
  assert.ok(collisionCheck >= 0 && deleteAssignments > collisionCheck);
  assert.match(worker, /GROUP BY g\.snapshot_key,ap\.map_id HAVING COUNT\(\*\)>1/);
  assert.match(worker, /Keputusan tersebut tidak digabung otomatis/);
  assert.match(worker, /Snapshot dibatalkan; semua Assignment dan keputusan ACC lama tetap utuh/);
});

test('approval rows are remapped after duplicate assignment identities are normalized', () => {
  const deleteAssignments = worker.indexOf('DELETE FROM assignments WHERE assignment_id IN');
  const approvalRemap = worker.indexOf('upd.run([id,ap.id])');
  assert.ok(deleteAssignments >= 0 && approvalRemap > deleteAssignments);
  assert.match(worker, /approvalSnapshots/);
  assert.match(worker, /approvalRemapped/);
});

test('worker-import UI reports how many legacy duplicate groups and rows were consolidated', () => {
  assert.match(index, /legacyDuplicateGroupsMerged/);
  assert.match(index, /legacyDuplicateRowsCollapsed/);
  assert.match(index, /kelompok Assignment lama digabung/);
  assert.match(index, /baris duplikat dirapikan/);
});

test('customer import worker is versioned in the page, precached, and validated in CI', () => {
  const version = 'v95-customer-import-worker.js?v=20261229-worker-8';
  assert.ok(index.includes(version));
  assert.ok(serviceWorker.includes('./' + version));
  assert.match(serviceWorker, /customerstudio-v95-shell-v57/);
  assert.ok(workflow.includes('node --check v95-customer-import-worker.js'));
  assert.ok(workflow.includes('node --test tests/test_customer_import_worker_duplicate_identity.test.mjs'));
});

test('same customer assigned to different DAs remains separate Assignment rows', () => {
  // Assignment identity is composite: a shared customer code is not a duplicate
  // when the DA (or depot/HP/week) differs.
  assert.match(worker, /const snapshotKey=\[code,sale\.depo\|\|'',da,hp,minggu\]/);
  assert.match(worker, /const key=\[r\.customer_code,r\.depo,r\.da_code,r\.hp,r\.minggu\]/);
  assert.match(index, /const snapshotKey=\[code,sale\.depo\|\|'',da,hp,minggu\]/);
  assert.match(index, /if\(assignmentKeys\.has\(snapshotKey\)\)throw Error/);
});

test('TXT source rows are counted and validated as Assignment rows, not deduplicated by customer', () => {
  assert.match(worker, /dataRows:Math\.max\(0,lines\.length-1\)/);
  assert.match(worker, /importedAssignments:fileImported/);
  assert.match(worker, /expectedAssignments=Number\(rows\(db,'SELECT COUNT\(\*\) n FROM _v95_import_assignments'\)/);
  assert.match(index, /fileImported\+\+/);
  assert.match(index, /assignmentKeys\.add\(snapshotKey\)/);
  assert.match(index, /Assignment duplikat ditemukan:/);
});
