/* CustomerStudio V95 — one-time persistent customer ordering.
 * Uses the existing assignments.customer_sort_order column consumed by the
 * optimized Data Customer loader. Work is performed off the UI thread.
 */
importScripts('https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/sql-wasm.js');
const yieldWorker=()=>new Promise(resolve=>setTimeout(resolve,0));
const rows=(db,sql)=>{const st=db.prepare(sql),out=[];try{while(st.step())out.push(st.getAsObject())}finally{st.free()}return out};
const progress=(pct,message)=>self.postMessage({type:'progress',pct,message});
async function build(buffer){
 const SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+f});
 const db=new SQL.Database(new Uint8Array(buffer));
 try{
  const cols=rows(db,'PRAGMA table_info("assignments")').map(x=>String(x.name));
  if(!cols.length)throw Error('Tabel assignments tidak ditemukan.');
  if(!cols.includes('customer_sort_order'))db.run('ALTER TABLE assignments ADD COLUMN customer_sort_order INTEGER NOT NULL DEFAULT 2147483647');
  for(const t of ['customers','sales'])if(!rows(db,`SELECT name FROM sqlite_master WHERE type='table' AND name='${t}'`).length)throw Error('Tabel '+t+' tidak ditemukan.');
  db.exec(`
   CREATE INDEX IF NOT EXISTS idx_assign_customer_sort ON assignments(customer_sort_order,assignment_id);
   CREATE TABLE IF NOT EXISTS _v95_customer_sort_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
   INSERT OR IGNORE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   CREATE TRIGGER IF NOT EXISTS _v95_sort_ai AFTER INSERT ON assignments BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_au AFTER UPDATE OF da_code,hp,minggu,depo,divisi,nuk ON assignments BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_ad AFTER DELETE ON assignments BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_si AFTER INSERT ON sales BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_su AFTER UPDATE ON sales BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_sd AFTER DELETE ON sales BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;
  `);
  const total=Number(rows(db,'SELECT COUNT(*) n FROM assignments')[0]?.n||0);
  if(!total)throw Error('Tidak ada assignment untuk diurutkan.');
  const depoRank=`CASE upper(trim(COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),''),''))) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 WHEN '2751-PWK' THEN 4 ELSE 5 END`;
  const depoName=`upper(trim(COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),''),'')))`;
  const divName=`upper(trim(COALESCE(NULLIF(trim(s.divisi),''),NULLIF(trim(a.divisi),''),'')))`;
  const divRank=`CASE ${divName} WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB23' THEN 3 WHEN 'AB4' THEN 4 WHEN 'SPC BB' THEN 5 WHEN 'HGT' THEN 6 ELSE 7 END`;
  const daOrder='COALESCE(s.display_order,2147483647)';
  const daCode=`upper(trim(COALESCE(a.da_code,'')))`;
  const hpOrder=`CASE WHEN trim(COALESCE(a.hp,'')) GLOB '[0-9]*' THEN CAST(trim(a.hp) AS INTEGER) ELSE 999 END`;
  const hpText=`upper(trim(COALESCE(a.hp,'')))`;
  const weekText=`lower(trim(COALESCE(a.minggu,'')))`;
  const weekOrder=`CASE WHEN ${weekText} GLOB 'p[0-9]*' THEN CAST(substr(${weekText},2) AS INTEGER) WHEN ${weekText} GLOB '[0-9]*' THEN CAST(substr(${weekText},1,instr(${weekText}||'-','-')-1) AS INTEGER) ELSE 999 END`;
  const nukRaw=`replace(upper(trim(COALESCE(NULLIF(trim(a.nuk),''),''))),' ','')`;
  const nukText=`CASE ${nukRaw} WHEN '1' THEN '1-1' WHEN '2' THEN '2-2' ELSE ${nukRaw} END`;
  const nukRank=`CASE ${nukText} WHEN '1-1-1-1' THEN 1 WHEN '2-2-2-2' THEN 2 WHEN '1-1' THEN 3 WHEN '2-2' THEN 4 ELSE 9 END`;
  const order=[depoRank,depoName,divRank,divName,daOrder,daCode,hpOrder,hpText,weekOrder,weekText,nukRank,nukText,`upper(trim(COALESCE(c.customer_code,'')))`,`upper(trim(COALESCE(c.customer_label,'')))`,`upper(trim(COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')))`,`upper(trim(COALESCE(c.kelurahan,a.kelurahan,'')))`,`upper(trim(COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da,'')))`,`upper(trim(COALESCE(c.gps,a.gps,'')))`];
  const sql=`WITH ranked AS (
   SELECT a.assignment_id,ROW_NUMBER() OVER(ORDER BY ${order.join(',')},a.assignment_id ASC) sort_rank
   FROM assignments a LEFT JOIN customers c ON c.customer_code=a.customer_code
   LEFT JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE
  )
  UPDATE assignments SET customer_sort_order=(
   SELECT ranked.sort_rank FROM ranked WHERE ranked.assignment_id=assignments.assignment_id
  )`;
  db.run('BEGIN');
  try{
   db.run(sql);
   db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','0')");
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
  progress(97,'Menyimpan urutan permanen ke database lokal…');await yieldWorker();
  const out=db.export(),result=out.buffer.slice(out.byteOffset,out.byteOffset+out.byteLength);
  self.postMessage({type:'done',buffer:result,total},[result]);
 }finally{db.close()}
}
self.onmessage=async e=>{if(e.data?.type!=='build')return;try{await build(e.data.buffer)}catch(e){self.postMessage({type:'error',message:e?.message||String(e)})}};
