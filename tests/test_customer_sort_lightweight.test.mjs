import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const workerSource=readFileSync(new URL('../v95-customer-sort-worker.js',import.meta.url),'utf8');
const sorterSource=readFileSync(new URL('../v95-customer-sort.js',import.meta.url),'utf8');
const indexSource=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const swSource=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
const integrationSource=readFileSync(new URL('../v95-integration.js',import.meta.url),'utf8');

function record(id,depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText){
  return [id,depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText];
}
function runWorker(messages){
  const posted=[];
  const self={postMessage:(data)=>posted.push(data)};
  runInNewContext(workerSource,{self});
  for(const data of messages)self.onmessage({data});
  return posted;
}

test('worker sorts only Depo, Divisi, Master Sales/DA, HP and Minggu/Pekan',()=>{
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

test('Minggu/Pekan is the final business sort level and ties use only Assignment ID',()=>{
  const rows=[
    record(30,1,'2612-CLC',1,'AB2',10,'221240',1,'1',2,'p2'),
    record(12,1,'2612-CLC',1,'AB2',10,'221240',1,'1',1,'p1'),
    record(11,1,'2612-CLC',1,'AB2',10,'221240',1,'1',1,'p1')
  ];
  const posted=runWorker([
    {type:'start',total:rows.length},
    {type:'rows',rows},
    {type:'finish'}
  ]);
  const sorted=posted.find(x=>x.type==='sorted');
  assert.ok(sorted);
  assert.deepEqual(Array.from(new Float64Array(sorted.buffer)),[11,12,30]);
});

test('worker rejects an incomplete source snapshot before any local rank update can begin',()=>{
  const posted=runWorker([
    {type:'start',total:2},
    {type:'rows',rows:[record(10,1,'2612-CLC',1,'AB2',1,'221200',1,'1',1,'p1')]},
    {type:'finish'}
  ]);
  const failure=posted.find(x=>x.type==='error');
  assert.ok(failure);
  assert.match(failure.message,/Jumlah Assignment tidak cocok/);
  assert.equal(posted.some(x=>x.type==='sorted'),false);
});

test('worker validates the compact 11-field payload and does not import sql.js',()=>{
  const posted=runWorker([
    {type:'start',total:1},
    {type:'rows',rows:[[10,1,'2612-CLC']]},
    {type:'finish'}
  ]);
  assert.match(posted.find(x=>x.type==='error')?.message||'',/Format kunci pengurutan tidak lengkap/);
  assert.doesNotMatch(workerSource,/importScripts|initSqlJs|db\.export|SQLite format 3/);
  assert.match(workerSource,/padSigned/);
  assert.match(workerSource,/rows_ack/);
  assert.match(workerSource,/row\.length!==11/);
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

test('SQLite sorter sends exactly the ten keys through Minggu/Pekan',()=>{
  const expected=['depo_rank','depo_name','div_rank','div_name','da_order','da_code','hp_order','hp_text','week_order','week_text'];
  const aliasBlock=sorterSource.match(/const sortAliases=\[([\s\S]*?)\];/)?.[1]||'';
  const actual=[...aliasBlock.matchAll(/'([^']+)'/g)].map(x=>x[1]);
  assert.deepEqual(actual,expected);
  const expressionBlock=sorterSource.slice(sorterSource.indexOf('const sortExpressions'),sorterSource.indexOf('const sortAliases'));
  assert.doesNotMatch(expressionBlock,/nuk|customer|store|district|village|gps/i);
  assert.doesNotMatch(sorterSource,/LEFT JOIN customers c ON c\.customer_code/);
  assert.match(sorterSource,/da_code,hp,minggu,depo,divisi ON assignments/);
  assert.doesNotMatch(sorterSource,/UPDATE OF [^"]*nuk/);
  assert.match(sorterSource,/Depo → Divisi → Master Sales\/Kode DA → HP\/Rute → Minggu\/Pekan/);
});

test('updating customer_sort_order does not create cloud Assignment queue revisions',()=>{
  assert.match(integrationSource,/filter\(name=>name!=='customer_sort_order'\)/);
  assert.match(sorterSource,/UPDATE assignments SET customer_sort_order=\? WHERE rowid=\?/);
});

test('new week-only sorter and worker versions are loaded and precached',()=>{
  assert.ok(indexSource.includes('v95-customer-sort.js?v=20261229-light-sort-2'));
  assert.ok(indexSource.includes('Urutan baku: Depo → Divisi → DA → HP → Minggu/Pekan'));
  assert.ok(swSource.includes("'./v95-customer-sort.js?v=20261229-light-sort-2'"));
  assert.ok(swSource.includes("'./v95-customer-sort-worker.js?v=20261229-light-sort-2'"));
  assert.match(swSource,/customerstudio-v95-shell-v60/);
});
