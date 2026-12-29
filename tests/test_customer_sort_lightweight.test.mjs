import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const workerSource=readFileSync(new URL('../v95-customer-sort-worker.js',import.meta.url),'utf8');
const sorterSource=readFileSync(new URL('../v95-customer-sort.js',import.meta.url),'utf8');
const indexSource=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const swSource=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
const integrationSource=readFileSync(new URL('../v95-integration.js',import.meta.url),'utf8');

function record(id,depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText,nukRank,nukText,customer,store,district,village,daName,gps){
  return [id,depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText,nukRank,nukText,customer,store,district,village,daName,gps];
}
function runWorker(messages){
  const posted=[];
  const self={postMessage:(data)=>posted.push(data)};
  const context={self};
  runInNewContext(workerSource,context);
  for(const data of messages)self.onmessage({data});
  return posted;
}

test('worker applies Depo, Divisi, Master Sales order, HP, Minggu, NUK and customer tie-breakers',()=>{
  const rows=[
    record(300,2,'2613-PWK',1,'AB2',1,'221230',1,'1',1,'p1',1,'1-1-1-1','22000001','TOKO A','01-KABUPATEN','001-DESA','NAMA DA','-7,109'),
    record(200,1,'2612-CLC',2,'AB3',1,'221220',1,'1',1,'p1',1,'1-1-1-1','22000002','TOKO B','01-KABUPATEN','001-DESA','NAMA DA','-7,109'),
    record(100,1,'2612-CLC',1,'AB2',20,'221200',1,'1',1,'p1',1,'1-1-1-1','22000003','TOKO C','01-KABUPATEN','001-DESA','NAMA DA','-7,109'),
    record(101,1,'2612-CLC',1,'AB2',10,'221250',1,'1',1,'p1',1,'1-1-1-1','22000004','TOKO D','01-KABUPATEN','001-DESA','NAMA DA','-7,109')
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

test('worker rejects an incomplete source snapshot before any local rank update can begin',()=>{
  const posted=runWorker([
    {type:'start',total:2},
    {type:'rows',rows:[record(10,1,'2612-CLC',1,'AB2',1,'221200',1,'1',1,'p1',1,'1-1','22000001','TOKO','KEC','KEL','DA','GPS')]},
    {type:'finish'}
  ]);
  const failure=posted.find(x=>x.type==='error');
  assert.ok(failure);
  assert.match(failure.message,/Jumlah Assignment tidak cocok/);
  assert.equal(posted.some(x=>x.type==='sorted'),false);
});

test('sort worker does not import sql.js or receive/export the complete database image',()=>{
  assert.doesNotMatch(workerSource,/importScripts|initSqlJs|db\.export|SQLite format 3/);
  assert.match(workerSource,/padSigned/);
  assert.match(workerSource,/rows_ack/);
  assert.match(workerSource,/type:'sorted'/);
});

test('main sorter reads only sort columns in bounded batches and updates ranks transactionally',()=>{
  assert.match(sorterSource,/READ_BATCH=1200/);
  assert.match(sorterSource,/WRITE_BATCH=1200/);
  assert.match(sorterSource,/SELECT_SORT_ROWS/);
  assert.match(sorterSource,/a\.rowid>\?/);
  assert.match(sorterSource,/UPDATE assignments SET customer_sort_order=\? WHERE rowid=\?/);
  assert.match(sorterSource,/db\.run\('BEGIN'\)/);
  assert.match(sorterSource,/db\.run\('ROLLBACK'\)/);
  assert.match(sorterSource,/COUNT\(DISTINCT customer_sort_order\)/);
  assert.doesNotMatch(sorterSource,/db\.export\(\)|snapshot=db\.export|db\.close\(\);db=null/);
  assert.match(sorterSource,/await persist\(\)/);
});

test('SQLite sort-key aliases exactly match the field names read by the worker payload',()=>{
  const keys=['depo_rank','depo_name','div_rank','div_name','da_order','da_code','hp_order','hp_text','week_order','week_text','nuk_rank','nuk_text','customer_text','store_text','district_text','village_text','da_name_text','gps_text'];
  for(const key of keys)assert.ok(sorterSource.includes("'"+key+"'"),'missing Worker sort field '+key);
  assert.ok(sorterSource.includes('sortExpressions.map((expression,index)=>"("+expression+") AS \\""+sortAliases[index]+"\\"").join(",")+'));
  assert.match(sorterSource,/payload\\[i\\]=\\[rowId,\\.\\.\\.sortAliases\\.map\\(alias=>row\\[alias\\]\\)\\]/);
  assert.doesNotMatch(sorterSource,/AS k"\\+index/);
});

test('sort order follows the existing default business priorities',()=>{
  for(const value of ['2612-CLC','2613-PWK','2443-PWK','2751-PWK','AB2','AB3','AB23','AB4','SPC BB','HGT','s.display_order','a.hp','a.minggu','a.nuk','c.customer_code','c.customer_label','c.gps']){
    assert.ok(sorterSource.includes(value),'missing priority key: '+value);
  }
});


test('updating customer_sort_order does not create cloud Assignment queue revisions',()=>{
  assert.match(integrationSource,/filter\(name=>name!=='customer_sort_order'\)/);
  assert.match(sorterSource,/UPDATE assignments SET customer_sort_order=\? WHERE rowid=\?/);
});

test('new lightweight worker and sorter versions are loaded and precached',()=>{
  assert.ok(indexSource.includes('v95-customer-sort.js?v=20261229-light-sort-1'));
  assert.ok(swSource.includes("'./v95-customer-sort.js?v=20261229-light-sort-1'"));
  assert.ok(swSource.includes("'./v95-customer-sort-worker.js?v=20261229-light-sort-1'"));
  assert.match(swSource,/customerstudio-v95-shell-v59/);
});
