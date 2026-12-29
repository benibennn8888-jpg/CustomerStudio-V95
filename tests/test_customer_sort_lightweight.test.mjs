import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const workerSource=readFileSync(new URL('../v95-customer-sort-worker.js',import.meta.url),'utf8');
const sorterSource=readFileSync(new URL('../v95-customer-sort.js',import.meta.url),'utf8');
const indexSource=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const swSource=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
const integrationSource=readFileSync(new URL('../v95-integration.js',import.meta.url),'utf8');
const cloudWorkerSource=readFileSync(new URL('../worker/src/index.js',import.meta.url),'utf8');

function record(id,depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText){
  return [id,depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText];
}
function runWorker(messages){
  const posted=[];
  const self={postMessage:(data)=>posted.push(data)};
  const context={self};
  runInNewContext(workerSource,context);
  for(const data of messages)self.onmessage({data});
  return posted;
}

test('worker applies Depo, Divisi, Master Sales/DA, HP and Minggu/Pekan in that order',()=>{
  const rows=[
    record(300,2,'2613-PWK',1,'AB2',1,'221230',1,'1',1,'p1'),
    record(200,1,'2612-CLC',2,'AB3',1,'221220',1,'1',1,'p1'),
    record(100,1,'2612-CLC',1,'AB2',20,'221200',1,'1',1,'p1'),
    record(101,1,'2612-CLC',1,'AB2',10,'221250',1,'1',1,'p1')
  ];
  const posted=runWorker([
    {type:'start',total:rows.length},
    {type:'rows',rows},
    {type:'finish'}
  ]);
  const sorted=posted.find(x=>x.type==='sorted');
  assert.ok(sorted);
  assert.deepEqual(Array.from(new Float64Array(sorted.buffer)),[101,100,200,300]);
  assert.equal(posted.find(x=>x.type==='rows_ack')?.received,4);
});

test('Minggu/Pekan is the final business sort key and Assignment ID is only the stable technical tie-breaker',()=>{
  const rows=[
    record(33,1,'2612-CLC',1,'AB2',1,'221200',1,'1',2,'p2'),
    record(40,1,'2612-CLC',1,'AB2',1,'221200',1,'1',1,'p1'),
    record(21,1,'2612-CLC',1,'AB2',1,'221200',1,'1',1,'p1'),
    record(10,1,'2612-CLC',1,'AB2',1,'221200',1,'1',2,'p2')
  ];
  const posted=runWorker([
    {type:'start',total:rows.length},
    {type:'rows',rows},
    {type:'finish'}
  ]);
  const sorted=posted.find(x=>x.type==='sorted');
  assert.ok(sorted);
  assert.deepEqual(Array.from(new Float64Array(sorted.buffer)),[21,40,10,33]);
});

test('worker rejects incomplete snapshots and refuses extra NUK or customer/location fields',()=>{
  const incomplete=runWorker([
    {type:'start',total:2},
    {type:'rows',rows:[record(10,1,'2612-CLC',1,'AB2',1,'221200',1,'1',1,'p1')]},
    {type:'finish'}
  ]);
  const failure=incomplete.find(x=>x.type==='error');
  assert.ok(failure);
  assert.match(failure.message,/Jumlah Assignment tidak cocok/);
  assert.equal(incomplete.some(x=>x.type==='sorted'),false);

  const extra=runWorker([
    {type:'start',total:1},
    {type:'rows',rows:[[...record(11,1,'2612-CLC',1,'AB2',1,'221200',1,'1',1,'p1'),'1-1-1-1','22000001','TOKO','KEC','KEL','DA','GPS']]},
    {type:'finish'}
  ]);
  const extraFailure=extra.find(x=>x.type==='error');
  assert.ok(extraFailure);
  assert.match(extraFailure.message,/5 tingkat urutan dan ID Assignment/);
  assert.equal(extra.some(x=>x.type==='sorted'),false);
});

test('sort worker does not import sql.js or receive/export the complete database image',()=>{
  assert.doesNotMatch(workerSource,/importScripts|initSqlJs|db\.export|SQLite format 3/);
  assert.match(workerSource,/padSigned/);
  assert.match(workerSource,/rows_ack/);
  assert.match(workerSource,/type:'sorted'/);
});

test('main sorter reads only sort keys in bounded batches and updates ranks transactionally',()=>{
  assert.match(sorterSource,/READ_BATCH=1200/);
  assert.match(sorterSource,/WRITE_BATCH=1200/);
  assert.match(sorterSource,/SELECT_SORT_ROWS/);
  assert.match(sorterSource,/a\.rowid>\?/);
  assert.match(sorterSource,/UPDATE assignments SET customer_sort_order=\? WHERE rowid=\?/);
  assert.match(sorterSource,/db\.run\('BEGIN'\)/);
  assert.match(sorterSource,/db\.run\('ROLLBACK'\)/);
  assert.match(sorterSource,/COUNT\(DISTINCT customer_sort_order\)/);
  assert.doesNotMatch(sorterSource,/db\.export\(\)|snapshot=db\.export|db\.close\(\);db=null/);
  assert.match(sorterSource,/await window\.v95PersistLocalOnly\(\)/);
  assert.match(sorterSource,/a\.minggu/);
  assert.match(sorterSource,/s\.display_order/);
  assert.doesNotMatch(sorterSource,/a\.nuk|customer_label|a\.kecamatan|a\.kelurahan|a\.nama_da|a\.gps|c\.customer_code|c\.customer_label|c\.gps/);
});

test('sort aliases contain exactly the five business keys plus no customer or NUK fields',()=>{
  const match=sorterSource.match(/const sortAliases=\[([\s\S]*?)\];/);
  assert.ok(match);
  const aliases=Array.from(match[1].matchAll(/'([^']+)'/g),item=>item[1]);
  assert.deepEqual(aliases,['depo_rank','depo_name','div_rank','div_name','da_order','da_code','hp_order','hp_text','week_order','week_text']);
  assert.doesNotMatch(workerSource,/nuk_rank|nuk_text|customer_text|store_text|district_text|village_text|da_name_text|gps_text/);
});

test('sort order follows the configured Depo, Divisi, Master Sales, HP and Pekan priorities',()=>{
  for(const value of ['2612-CLC','2613-PWK','2443-PWK','2751-PWK','AB2','AB3','AB23','AB4','SPC BB','HGT','s.display_order','a.hp','a.minggu']){
    assert.ok(sorterSource.includes(value),'missing priority key: '+value);
  }
  assert.match(sorterSource,/AFTER UPDATE OF da_code,hp,minggu,depo,divisi ON assignments/);
  assert.match(sorterSource,/AFTER UPDATE OF da_code,display_order,depo,divisi ON sales/);
  assert.match(sorterSource,/DROP TRIGGER IF EXISTS _v95_sort_ci/);
  assert.match(sorterSource,/DROP TRIGGER IF EXISTS _v95_sort_cu/);
  assert.match(sorterSource,/DROP TRIGGER IF EXISTS _v95_sort_cd/);
});

test('updating customer_sort_order does not create cloud Assignment queue revisions',()=>{
  assert.match(integrationSource,/filter\(name=>name!=='customer_sort_order'\)/);
  assert.match(sorterSource,/UPDATE assignments SET customer_sort_order=\? WHERE rowid=\?/);
});

test('new lightweight worker and sorter versions are loaded and precached',()=>{
  assert.ok(indexSource.includes('v95-customer-sort.js?v=20261229-no-assignment-queue-1'));
  assert.ok(indexSource.includes('Urutan baku: Depo → Divisi → Master Sales/DA → HP/Rute → Minggu/Pekan'));
  assert.ok(swSource.includes("'./v95-customer-sort.js?v=20261229-no-assignment-queue-1'"));
  assert.ok(swSource.includes("'./v95-customer-sort-worker.js?v=20261229-light-sort-3'"));
  assert.match(swSource,/customerstudio-v95-shell-v62/);
});


test('TiDB stores the ordered Assignment IDs in one owner-scoped state row',()=>{
  assert.match(cloudWorkerSource,/CREATE TABLE IF NOT EXISTS customer_sort_state/);
  assert.match(cloudWorkerSource,/owner_id TEXT PRIMARY KEY/);
  assert.match(cloudWorkerSource,/ordered_assignment_ids TEXT NOT NULL/);
  const start=cloudWorkerSource.indexOf('async function saveCustomerSortState(ctx, body)');
  const end=cloudWorkerSource.indexOf('async function readCustomerSortState(ctx)',start);
  assert.ok(start>=0&&end>start);
  const save=cloudWorkerSource.slice(start,end);
  assert.match(save,/JSON\.stringify\(ids\.map\(Number\)\)/);
  assert.match(save,/INSERT INTO customer_sort_state/);
  assert.match(save,/WHERE owner_id=\?/);
  assert.match(save,/recordChange\(ctx,"customer_sort_order","default","U"\)/);
  assert.doesNotMatch(save,/ROW_NUMBER\(\) OVER|UPDATE assignments SET customer_sort_order/);
  const route=cloudWorkerSource.slice(cloudWorkerSource.indexOf('parts[3] === "reorder-customer-list"'));
  assert.match(route,/request\.method === "GET"/);
  assert.match(route,/readCustomerSortState\(ctx\)/);
  assert.match(route,/request\.method === "POST"/);
  assert.match(route,/saveCustomerSortState\(ctx, body\)/);
});

test('client sends one sorted ID list to TiDB and materializes the shared list on other devices',()=>{
  assert.match(integrationSource,/assignment_ids:ids/);
  assert.match(integrationSource,/window\.v95FetchCustomerSortFromCloud/);
  assert.match(integrationSource,/window\.v95PersistCustomerSortToCloud = async function\(sortedIds\)/);
  assert.match(integrationSource,/await window\.__v95ApplyCustomerSortToLocal\(sortSyncId\)/);
  assert.match(sorterSource,/window\.v95PersistCustomerSortToCloud\(sortedIds\)/);
  assert.match(sorterSource,/window\.__v95ApplyCustomerSortToLocal=applyCustomerSortFromCloud/);
  assert.match(sorterSource,/UPDATE assignments SET customer_sort_order=\? WHERE assignment_id=\?/);
  assert.match(sorterSource,/Jumlah Assignment lokal/);
});


test('customer sort never pushes the regular Assignment queue',()=>{
  assert.match(integrationSource,/const needsTriggerUpgrade=localVersion!=='4'/);
  assert.match(integrationSource,/change_queue_version','4'/);
  assert.match(integrationSource,/filter\(name=>name!=='customer_sort_order'\)/);
  assert.match(integrationSource,/window\.v95PersistLocalOnly = async function\(\)/);
  assert.match(integrationSource,/await v95OriginalPersist\(\);\s*return true;/);
  assert.doesNotMatch(sorterSource,/window\.v95PrepareCustomerSort\(\)/);
  assert.doesNotMatch(sorterSource,/await persist\(\)/);
  assert.match(sorterSource,/window\.v95PersistLocalOnly\(\)/);
  assert.match(sorterSource,/window\.v95PersistCustomerSortToCloud\(sortedIds\)/);
  assert.match(sorterSource,/antrean sinkronisasi customer tidak disentuh/);
});

test('old v3 local change-queue triggers are forcibly rebuilt before sorting',()=>{
  const upgrade=integrationSource.slice(integrationSource.indexOf('function v95InstallChangeQueue'),integrationSource.indexOf('window.v95BeginDatabaseRestore'));
  assert.match(upgrade,/localVersion!=='4'/);
  assert.match(upgrade,/assignmentUpdateTrigger/);
  assert.match(upgrade,/includes\('customer_sort_order'\)/);
  assert.match(upgrade,/filter\(name=>name!=='customer_sort_order'\)/);
  assert.match(upgrade,/change_queue_version','4'/);
});


test('large Assignment backlogs are paused before any cloud request to protect the daily quota',()=>{
  assert.match(integrationSource,/pendingAssignments>100000/);
  assert.match(integrationSource,/assignment-queue-protection/);
  assert.match(integrationSource,/Tidak ada antrean yang dihapus/);
  const start=integrationSource.indexOf('window.v95PrepareCustomerSort = async function(){');
  const end=integrationSource.indexOf('persist=async function()',start);
  assert.ok(start>=0&&end>start);
  assert.doesNotMatch(integrationSource.slice(start,end),/v95SyncChanges\(\)/);
  assert.match(integrationSource,/const syncResult=await v95SyncChanges\(\)/);
  assert.match(integrationSource,/if\(syncResult\?\.paused\)/);
});
