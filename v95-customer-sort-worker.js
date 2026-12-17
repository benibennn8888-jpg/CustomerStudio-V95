/* CustomerStudio V95 — one-time persistent default customer ordering.
 * Runs entirely in a Web Worker. The order table is local SQLite metadata;
 * triggers mark it dirty whenever assignments or Master Sales change.
 */
importScripts('https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/sql-wasm.js');
const yieldWorker=()=>new Promise(resolve=>setTimeout(resolve,0));
const rows=(db,sql)=>{const st=db.prepare(sql),out=[];try{while(st.step())out.push(st.getAsObject());}finally{st.free();}return out;};
function progress(pct,message){self.postMessage({type:'progress',pct,message});}
async function build(buffer){
 const SQL=await initSqlJs({locateFile:file=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+file});
 const db=new SQL.Database(new Uint8Array(buffer));
 try{
  const has=rows(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='assignments'").length;
  const sales=rows(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='sales'").length;
  if(!has||!sales)throw Error('Tabel assignments atau sales tidak ditemukan.');
  const columns=rows(db,"PRAGMA table_info(assignments)").map(x=>String(x.name));
  for(const col of ['assignment_id','depo','divisi','da_code','hp','minggu','nuk'])if(!columns.includes(col))throw Error('Kolom assignments.'+col+' tidak ditemukan.');
  db.exec(`
   CREATE TABLE IF NOT EXISTS _v95_customer_sort_order(
    assignment_id INTEGER PRIMARY KEY,
    sort_rank INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS _v95_customer_sort_meta(
    key TEXT PRIMARY KEY,value TEXT NOT NULL
   );
   INSERT OR IGNORE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   CREATE INDEX IF NOT EXISTS idx_v95_customer_sort_rank ON _v95_customer_sort_order(sort_rank);
   CREATE TRIGGER IF NOT EXISTS _v95_sort_ai AFTER INSERT ON assignments BEGIN
    INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_au AFTER UPDATE ON assignments BEGIN
    INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_ad AFTER DELETE ON assignments BEGIN
    INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_si AFTER INSERT ON sales BEGIN
    INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_su AFTER UPDATE ON sales BEGIN
    INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   END;
   CREATE TRIGGER IF NOT EXISTS _v95_sort_sd AFTER DELETE ON sales BEGIN
    INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1');
   END;
  `);
  const total=Number(rows(db,'SELECT COUNT(*) n FROM assignments')[0]?.n||0);
  if(!total)throw Error('Tidak ada assignment untuk diurutkan.');
  const ordered=db.prepare(`SELECT a.assignment_id
   FROM assignments a
   LEFT JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE
   ORDER BY
    CASE upper(trim(COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),''),'')))
     WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 WHEN '2751-PWK' THEN 4 ELSE 5 END,
    CASE upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(s.divisi),''),'')))
     WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB23' THEN 3 WHEN 'AB4' THEN 4 WHEN 'SPC BB' THEN 5 WHEN 'HGT' THEN 6 ELSE 7 END,
    COALESCE(s.display_order,s.rowid,2147483647),
    CAST(trim(COALESCE(a.hp,'')) AS INTEGER),trim(COALESCE(a.hp,'')),
    CASE WHEN trim(COALESCE(a.minggu,'')) GLOB '[0-9]*' THEN CAST(trim(a.minggu) AS INTEGER) ELSE 999 END,
    trim(COALESCE(a.minggu,'')),
    trim(COALESCE(a.nuk,'')) COLLATE NOCASE,
    a.assignment_id`);
  const insert=db.prepare('INSERT INTO _v95_customer_sort_order(assignment_id,sort_rank) VALUES(?,?)');
  let rank=0;
  db.run('BEGIN');
  try{
   db.run('DELETE FROM _v95_customer_sort_order');
   while(ordered.step()){
    const row=ordered.getAsObject();rank++;
    insert.run([Number(row.assignment_id),rank]);insert.reset();
    if(rank%1500===0){progress(Math.min(94,Math.round(rank/total*94)),'Menyimpan urutan baku '+rank.toLocaleString('id-ID')+' / '+total.toLocaleString('id-ID')+' assignment');await yieldWorker();}
   }
   db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','0')");
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
  finally{ordered.free();insert.free();}
  progress(97,'Memfinalkan indeks urutan baku…');await yieldWorker();
  const out=db.export(),result=out.buffer.slice(out.byteOffset,out.byteOffset+out.byteLength);
  self.postMessage({type:'done',buffer:result,total:rank},[result]);
 }finally{db.close();}
}
self.onmessage=async e=>{if(e.data?.type!=='build')return;try{await build(e.data.buffer)}catch(err){self.postMessage({type:'error',message:err?.message||String(err)})}};
