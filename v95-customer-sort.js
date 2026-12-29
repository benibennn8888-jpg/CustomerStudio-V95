/* CustomerStudio V95 — lightweight, resumable-in-UI default sort.
 * Only sort-key columns are sent to the Worker. The full SQLite database stays
 * open on the main thread and is persisted once after the local transaction.
 */
(()=>{
 'use strict';
 if(window.__v95PersistedCustomerSortInstalled)return;
 window.__v95PersistedCustomerSortInstalled=true;
 const button=document.getElementById('customerSortApply');
 if(!button)return;
 const originalLabel='↕ Urutkan Ulang';
 const READ_BATCH=1200,WRITE_BATCH=1200;
 let running=false,worker=null,cancelRequested=false,phase='idle',waiters=new Map();

 function overlay(){
  let box=document.getElementById('v95DefaultSortOverlay');
  if(!box){
   box=document.createElement('div');
   box.id='v95DefaultSortOverlay';
   box.style.cssText='position:fixed;inset:0;z-index:999999;background:rgba(12,20,35,.72);display:flex;align-items:center;justify-content:center;padding:20px;color:#172033;font:14px Segoe UI,Arial';
   box.innerHTML='<div style="background:white;border-radius:14px;padding:22px;max-width:500px;width:100%;box-shadow:0 20px 60px #0004">'+
    '<b style="font-size:16px">Menyusun urutan baku Data Customer</b>'+
    '<p id="v95DefaultSortMessage" style="margin:10px 0;color:#526078">Menyiapkan Worker pengurutan ringan…</p>'+
    '<div style="height:9px;background:#e8edf5;border-radius:20px;overflow:hidden"><div id="v95DefaultSortProgress" style="height:100%;width:1%;background:#315efb;transition:width .15s"></div></div>'+
    '<small id="v95DefaultSortNote" style="display:block;margin-top:10px;color:#718096;line-height:1.5">Worker hanya menerima kolom pengurutan. Database penuh, foto, riwayat, dan data penugasan tidak disalin atau dihapus.</small>'+
    '<div style="display:flex;justify-content:flex-end;margin-top:14px"><button type="button" id="v95DefaultSortCancel" class="secondary">Batalkan</button></div>'+
    '</div>';
   document.body.appendChild(box);
   box.querySelector('#v95DefaultSortCancel').addEventListener('click',cancelSort);
  }
  return box;
 }
 function setProgress(percent,message){
  const label=document.getElementById('v95DefaultSortMessage');
  const bar=document.getElementById('v95DefaultSortProgress');
  if(label)label.textContent=message;
  if(bar)bar.style.width=Math.max(1,Math.min(100,percent))+'%';
 }
 function setCancelEnabled(enabled,label){
  const cancel=document.getElementById('v95DefaultSortCancel');
  if(cancel){cancel.disabled=!enabled;if(label)cancel.textContent=label;}
 }
 function rejectWaiters(error){
  for(const entry of waiters.values()){clearTimeout(entry.timer);entry.reject(error);}
  waiters.clear();
 }
 function waitFor(type,timeoutMs=120000){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{
    waiters.delete(type);
    reject(new Error('Worker terlalu lama tidak merespons pada tahap '+type+'. Tidak ada perubahan urutan yang diterapkan.'));
   },timeoutMs);
   waiters.set(type,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);},timer});
  });
 }
 function workerMessage(event){
  const data=event.data||{};
  if(data.type==='progress'){setProgress(data.pct||1,data.message||'Memproses…');return;}
  if(data.type==='error'){rejectWaiters(new Error(data.message||'Worker pengurutan gagal.'));return;}
  const pending=waiters.get(data.type);
  if(pending){waiters.delete(data.type);pending.resolve(data);}
 }
 function cancelSort(){
  if(!running||phase==='persist')return;
  cancelRequested=true;
  setCancelEnabled(false,'Membatalkan…');
  if(worker){try{worker.postMessage({type:'cancel'});}catch(_){}worker.terminate();worker=null;}
  rejectWaiters(new Error('Pengurutan dibatalkan. Urutan sebelumnya tetap dipakai.'));
 }
 function ensureSortSchema(){
  if(!db)throw new Error('Database lokal belum siap.');
  const columns=rows('PRAGMA table_info("assignments")').map(row=>String(row.name));
  if(!columns.includes('customer_sort_order'))db.run('ALTER TABLE assignments ADD COLUMN customer_sort_order INTEGER NOT NULL DEFAULT 2147483647');
  db.run('CREATE INDEX IF NOT EXISTS idx_assign_customer_sort ON assignments(customer_sort_order,assignment_id)');
  db.exec(
   "CREATE TABLE IF NOT EXISTS _v95_customer_sort_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);"+
   "CREATE TRIGGER IF NOT EXISTS _v95_sort_ai AFTER INSERT ON assignments BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;"+
   "DROP TRIGGER IF EXISTS _v95_sort_au;"+
   "CREATE TRIGGER _v95_sort_au AFTER UPDATE OF da_code,hp,minggu,depo,divisi ON assignments BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;"+
   "CREATE TRIGGER IF NOT EXISTS _v95_sort_ad AFTER DELETE ON assignments BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;"+
   "CREATE TRIGGER IF NOT EXISTS _v95_sort_si AFTER INSERT ON sales BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;"+
   "DROP TRIGGER IF EXISTS _v95_sort_su;"+
   "CREATE TRIGGER _v95_sort_su AFTER UPDATE OF da_code,display_order,depo,divisi ON sales BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;"+
   "CREATE TRIGGER IF NOT EXISTS _v95_sort_sd AFTER DELETE ON sales BEGIN INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1'); END;"+
   "DROP TRIGGER IF EXISTS _v95_sort_ci;"+
   "DROP TRIGGER IF EXISTS _v95_sort_cu;"+
   "DROP TRIGGER IF EXISTS _v95_sort_cd;"
  );
 }
 const sortExpressions=(()=>{
  const depoName="upper(trim(COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),''),'')))";
  const divName="upper(trim(COALESCE(NULLIF(trim(s.divisi),''),NULLIF(trim(a.divisi),''),'')))";
  const weekText="lower(trim(COALESCE(a.minggu,'')))";
  return [
   "CASE "+depoName+" WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 WHEN '2751-PWK' THEN 4 ELSE 5 END",
   depoName,
   "CASE "+divName+" WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB23' THEN 3 WHEN 'AB4' THEN 4 WHEN 'SPC BB' THEN 5 WHEN 'HGT' THEN 6 ELSE 7 END",
   divName,
   "COALESCE(s.display_order,2147483647)",
   "upper(trim(COALESCE(a.da_code,'')))",
   "CASE WHEN trim(COALESCE(a.hp,'')) GLOB '[0-9]*' THEN CAST(trim(a.hp) AS INTEGER) ELSE 999 END",
   "upper(trim(COALESCE(a.hp,'')))",
   "CASE WHEN "+weekText+" GLOB 'p[0-9]*' THEN CAST(substr("+weekText+",2) AS INTEGER) WHEN "+weekText+" GLOB '[0-9]*' THEN CAST("+weekText+" AS INTEGER) ELSE 999 END",
   weekText
  ];
 })();
 const sortAliases=[
  'depo_rank','depo_name','div_rank','div_name','da_order','da_code',
  'hp_order','hp_text','week_order','week_text'
 ];
 const SELECT_SORT_ROWS=
  "SELECT a.rowid AS rid,a.customer_sort_order AS old_sort_order,"+
  sortExpressions.map((expression,index)=>"("+expression+") AS \""+sortAliases[index]+"\"").join(",")+
  " FROM assignments a"+
  " LEFT JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE"+
  " WHERE a.rowid>? ORDER BY a.rowid ASC LIMIT ?";
 function yieldToUi(){return new Promise(resolve=>setTimeout(resolve,0));}
 function cleanup(){
  if(worker){worker.terminate();worker=null;}
  rejectWaiters(new Error('Worker ditutup.'));
  document.getElementById('v95DefaultSortOverlay')?.remove();
  running=false;phase='idle';cancelRequested=false;
  button.disabled=false;
  if(button.textContent==='Menyusun…')button.textContent=originalLabel;
 }
 async function restorePreviousRanks(ids,values){
  if(!db||!ids?.length)return;
  db.run('BEGIN');
  const statement=db.prepare('UPDATE assignments SET customer_sort_order=? WHERE rowid=?');
  try{
   for(let start=0;start<ids.length;start+=WRITE_BATCH){
    const end=Math.min(ids.length,start+WRITE_BATCH);
    for(let i=start;i<end;i++)statement.run([values[i],ids[i]]);
    await yieldToUi();
   }
   db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1')");
   db.run('COMMIT');
  }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
  finally{statement.free();}
 }
 async function run(){
  if(running||!db)return;
  if(window.CDS_V95_TEST_MODE){if(window.toast)window.toast('Pengurutan permanen tidak dijalankan dalam Mode Uji Coba.');return;}
  if(!confirm('Susun ulang seluruh Assignment sesuai urutan baku: Depo → Divisi → Master Sales/Kode DA → HP/Rute → Minggu/Pekan. Jika semua kunci sama, ID Assignment hanya menjadi tie-breaker teknis. Hasil disimpan di perangkat ini dan, saat online serta sinkronisasi siap, dikirim ke TiDB agar perangkat lain memakai urutan yang sama. Data Customer dan Assignment tidak dihapus.'))return;
  running=true;cancelRequested=false;phase='prepare';button.disabled=true;button.textContent='Menyusun…';overlay();
  let transactionOpen=false,committed=false,persisted=false,update=null;
  let oldIds=null,oldRanks=null,cloudPrepared=false,cloudSaved=false,cloudWarning='';
  try{
   if(!db)throw new Error('Database lokal belum siap.');
   ensureSortSchema();
   if(typeof window.v95PersistCustomerSortToCloud==='function'){
    // Do not start or wait for the regular Assignment change queue here.
    // The cloud call below sends one compact sort-state payload only.
    cloudPrepared=true;
    setProgress(1,'Menyiapkan urutan baku · antrean sinkronisasi customer tidak disentuh…');
   }else{
    cloudWarning='Worker TiDB belum siap; urutan akan disimpan hanya pada perangkat ini.';
   }
   const total=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
   if(!total)throw new Error('Tidak ada Assignment untuk diurutkan.');
   oldIds=new Float64Array(total);oldRanks=new Float64Array(total);
   worker=new Worker('v95-customer-sort-worker.js?v=20261229-light-sort-3');
   worker.onmessage=workerMessage;
   worker.onerror=event=>rejectWaiters(new Error('Worker pengurutan gagal dimuat: '+(event.message||'periksa koneksi aplikasi.')));
   setProgress(2,'Menyiapkan Worker pengurutan ringan…');
   const ready=waitFor('ready');
   worker.postMessage({type:'start',total});
   await ready;
   if(cancelRequested)throw new Error('Pengurutan dibatalkan. Urutan sebelumnya tetap dipakai.');
   let lastRowId=0,loaded=0;
   while(loaded<total){
    if(cancelRequested)throw new Error('Pengurutan dibatalkan. Urutan sebelumnya tetap dipakai.');
    const chunk=rows(SELECT_SORT_ROWS,[lastRowId,READ_BATCH]);
    if(!chunk.length)break;
    const payload=new Array(chunk.length);
    for(let i=0;i<chunk.length;i++){
     const row=chunk[i],rowId=Number(row.rid);
     if(!Number.isSafeInteger(rowId)||rowId<=0)throw new Error('Ditemukan ID Assignment lokal yang tidak valid.');
     oldIds[loaded+i]=rowId;oldRanks[loaded+i]=Number(row.old_sort_order||2147483647);
     payload[i]=[rowId,...sortAliases.map(alias=>row[alias])];
    }
    lastRowId=Number(chunk[chunk.length-1].rid);
    const ack=waitFor('rows_ack');
    worker.postMessage({type:'rows',rows:payload});
    const received=await ack;
    loaded=Number(received.received||loaded+chunk.length);
    if(loaded>total)throw new Error('Jumlah baris pengurutan melebihi total Assignment.');
    setProgress(5+Math.round(42*loaded/total),'Membaca kunci urutan: '+loaded.toLocaleString('id-ID')+' / '+total.toLocaleString('id-ID')+' Assignment…');
    await yieldToUi();
   }
   if(loaded!==total)throw new Error('Jumlah Assignment yang terbaca tidak cocok: '+loaded.toLocaleString('id-ID')+' dari '+total.toLocaleString('id-ID')+'. Urutan lama tetap dipakai.');
   if(cancelRequested)throw new Error('Pengurutan dibatalkan. Urutan sebelumnya tetap dipakai.');
   setProgress(53,'Mengurutkan '+total.toLocaleString('id-ID')+' Assignment…');
   const sortedPromise=waitFor('sorted');
   worker.postMessage({type:'finish'});
   const sorted=await sortedPromise;
   if(cancelRequested)throw new Error('Pengurutan dibatalkan. Urutan sebelumnya tetap dipakai.');
   if(Number(sorted.total)!==total)throw new Error('Hasil pengurutan tidak lengkap. Urutan lama tetap dipakai.');
   const sortedIds=new Float64Array(sorted.buffer);
   if(sortedIds.length!==total)throw new Error('Jumlah ID hasil pengurutan tidak cocok.');
   if(worker){worker.terminate();worker=null;}
   phase='apply';
   setProgress(70,'Menyimpan nomor urut '+total.toLocaleString('id-ID')+' Assignment ke SQLite lokal…');
   db.run('BEGIN');transactionOpen=true;
   update=db.prepare('UPDATE assignments SET customer_sort_order=? WHERE rowid=?');
   let updated=0;
   try{
    for(let start=0;start<total;start+=WRITE_BATCH){
     if(cancelRequested)throw new Error('Pengurutan dibatalkan. Transaksi dikembalikan ke urutan sebelumnya.');
     const end=Math.min(total,start+WRITE_BATCH);
     for(let i=start;i<end;i++){
      update.run([i+1,Number(sortedIds[i])]);
     }
     updated=end;
     setProgress(70+Math.round(22*updated/total),'Menyimpan urutan: '+updated.toLocaleString('id-ID')+' / '+total.toLocaleString('id-ID')+' Assignment…');
     await yieldToUi();
    }
    db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','0')");
    const check=rows('SELECT COUNT(*) AS total,COUNT(DISTINCT customer_sort_order) AS ranks,MIN(customer_sort_order) AS min_rank,MAX(customer_sort_order) AS max_rank FROM assignments')[0]||{};
    if(Number(check.total)!==total||Number(check.ranks)!==total||Number(check.min_rank)!==1||Number(check.max_rank)!==total){
     throw new Error('Validasi urutan gagal. Database dikembalikan ke urutan sebelumnya.');
    }
    db.run('COMMIT');transactionOpen=false;committed=true;
   }catch(error){
    if(transactionOpen){try{db.run('ROLLBACK')}catch(_){}transactionOpen=false;}
    throw error;
   }finally{
    try{update?.free()}catch(_){}
    update=null;
   }
   phase='persist';
   setCancelEnabled(false,'Menyimpan…');
   setProgress(92,'Menyimpan urutan lokal ke IndexedDB browser…');
   if(typeof window.v95PersistLocalOnly!=='function')throw new Error('Fungsi simpan lokal tanpa sinkronisasi belum tersedia. Muat ulang CustomerStudio.');
   await window.v95PersistLocalOnly();
   persisted=true;
   if(cloudPrepared){
    try{
     setProgress(95,'Mengirim satu daftar urutan ke TiDB…');
     const cloud=await window.v95PersistCustomerSortToCloud(sortedIds);
     const syncId=Number(cloud?.data?.sync_id||0);
     if(!syncId)throw new Error('TiDB tidak mengembalikan ID sinkronisasi urutan.');
     cloudSaved=true;
     db.run('BEGIN');
     try{
      db.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('customer_sort_sync_id',?)",[String(syncId)]);
      db.run("DELETE FROM _v95_local_meta WHERE key='customer_sort_sync_pending_id'");
      db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','0')");
      db.run('COMMIT');
     }catch(metaError){try{db.run('ROLLBACK')}catch(_){}throw metaError;}
     try{await window.v95PersistLocalOnly()}catch(metaPersistError){
      cloudWarning='TiDB berhasil menyimpan urutan, tetapi penanda lokal belum tersimpan: '+(metaPersistError?.message||metaPersistError);
      console.warn(cloudWarning);
     }
    }catch(cloudError){
     cloudWarning=cloudError?.message||String(cloudError);
     console.warn('Urutan tersimpan lokal tetapi belum berhasil disimpan ke TiDB:',cloudWarning);
    }
   }
   if(!cloudSaved){
    db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','1')");
    try{await window.v95PersistLocalOnly()}catch(localMetaError){console.warn('Penanda urutan lokal tertunda:',localMetaError?.message||localMetaError);}
   }
   if(window.v95RefreshDatabaseStatusUi)window.v95RefreshDatabaseStatusUi();
   if(typeof window.loadCustomers==='function')window.loadCustomers();
   setProgress(100,'Selesai: '+total.toLocaleString('id-ID')+' Assignment tersusun sesuai urutan baku.');
   button.textContent=cloudSaved?'✓ Urutan Baku Tersimpan di TiDB':'✓ Tersimpan di Perangkat Ini';
   if(window.toast){
    if(cloudSaved)window.toast('Urutan baku tersimpan di TiDB · '+total.toLocaleString('id-ID')+' Assignment · perangkat lain akan mengikuti.');
    else window.toast('Urutan baku tersimpan lokal · belum terkirim ke TiDB'+(cloudWarning?' · '+cloudWarning:''));
   }
   setTimeout(cleanup,1800);
  }catch(error){
   if(transactionOpen){try{db.run('ROLLBACK')}catch(_){}transactionOpen=false;}
   if(committed&&!persisted&&oldIds&&oldRanks){
    try{
     phase='restore';
     setProgress(96,'Penyimpanan lokal gagal. Mengembalikan nomor urut sebelumnya…');
     await restorePreviousRanks(oldIds,oldRanks);
    }catch(restoreError){
     console.error('Pulihkan nomor urut sebelumnya:',restoreError);
     if(window.toast)window.toast('Penyimpanan gagal dan pemulihan nomor urut perlu diperiksa: '+(restoreError.message||restoreError));
    }
   }
   const message=error?.message||String(error);
   if(cancelRequested||/dibatalkan/i.test(message)){
    if(window.toast)window.toast('Pengurutan dibatalkan. Urutan sebelumnya tetap dipakai.');
   }else{
    alert('Pengurutan belum berhasil: '+message+' Data Customer dan Assignment tetap utuh.');
    console.error('Customer lightweight sort failed:',error);
   }
   if(typeof window.loadCustomers==='function')window.loadCustomers();
   cleanup();
  }finally{
   try{update?.free()}catch(_){}
  }
 }
 async function applyCustomerSortFromCloud(syncId=0){
  if(!db||typeof window.v95FetchCustomerSortFromCloud!=='function')return false;
  const response=await window.v95FetchCustomerSortFromCloud();
  const state=response?.data;
  if(!state)return false;
  if(state.algorithm_version&&state.algorithm_version!=='customer-order-v2-five-keys'){
   throw new Error('Versi urutan di TiDB belum sesuai dengan lima tingkat urutan baku terbaru.');
  }
  const ids=state.ordered_assignment_ids;
  const expected=Number(state.assignment_count||0);
  if(!Array.isArray(ids)||!expected||ids.length!==expected||ids.length>500000){
   throw new Error('Daftar urutan TiDB tidak lengkap atau melewati batas 500.000 Assignment.');
  }
  const localCount=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
  if(localCount!==expected){
   throw new Error('Jumlah Assignment lokal ('+localCount.toLocaleString('id-ID')+') berbeda dari urutan TiDB ('+expected.toLocaleString('id-ID')+'). Periksa sinkronisasi data sebelum menerapkan urutan.');
  }
  const seen=new Set();
  for(let i=0;i<ids.length;i++){
   const id=Number(ids[i]);
   if(!Number.isSafeInteger(id)||id<=0||seen.has(id)){
    throw new Error('Daftar urutan TiDB memuat ID Assignment tidak valid atau ganda.');
   }
   seen.add(id);
  }
  const statement=db.prepare('UPDATE assignments SET customer_sort_order=? WHERE assignment_id=?');
  let transactionOpen=false;
  try{
   db.run('BEGIN');transactionOpen=true;
   for(let start=0;start<ids.length;start+=WRITE_BATCH){
    const end=Math.min(ids.length,start+WRITE_BATCH);
    for(let i=start;i<end;i++)statement.run([i+1,Number(ids[i])]);
    await yieldToUi();
   }
   const check=rows('SELECT COUNT(*) AS total,COUNT(DISTINCT customer_sort_order) AS ranks,MIN(customer_sort_order) AS min_rank,MAX(customer_sort_order) AS max_rank FROM assignments')[0]||{};
   if(Number(check.total)!==expected||Number(check.ranks)!==expected||Number(check.min_rank)!==1||Number(check.max_rank)!==expected){
    throw new Error('Validasi hasil urutan dari TiDB gagal. Urutan lokal sebelumnya dipertahankan.');
   }
   const markerId=Number(state.sync_id||syncId||0);
   if(markerId){
    db.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('customer_sort_sync_id',?)",[String(markerId)]);
    db.run("DELETE FROM _v95_local_meta WHERE key='customer_sort_sync_pending_id'");
   }
   db.run("INSERT OR REPLACE INTO _v95_customer_sort_meta(key,value) VALUES('dirty','0')");
   db.run('COMMIT');transactionOpen=false;
   return true;
  }catch(error){
   if(transactionOpen){try{db.run('ROLLBACK')}catch(_){}transactionOpen=false;}
   throw error;
  }finally{try{statement.free()}catch(_){}}
 }
 window.__v95ApplyCustomerSortToLocal=applyCustomerSortFromCloud;
 window.__v95RunPersistedCustomerSort=run;
 try{
  const meta=rows("SELECT value FROM _v95_customer_sort_meta WHERE key='dirty'");
  if(meta.length&&meta[0].value==='0')button.textContent='✓ Urutan Baku Tersimpan';
  else button.textContent='↻ Perbarui Urutan Baku';
 }catch(_){button.textContent=originalLabel;}
})();