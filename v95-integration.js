/* CustomerStudio V95 cloud bridge.
   Supabase is the canonical database; SQLite WASM is a local query/cache engine.
   Google Drive stores private image files. Never add secret/service_role credentials here.
*/
'use strict';
const V95_RAW_CFG = window.CDS_V95_CONFIG || window.CUSTOMERSTUDIO_CONFIG || window.V95_CONFIG || {};
// Accept the older Supabase anon-key spelling as well as the current publishable key.
const V95_CFG = Object.assign({}, V95_RAW_CFG, {
  SUPABASE_URL: V95_RAW_CFG.SUPABASE_URL || V95_RAW_CFG.supabaseUrl || window.SUPABASE_URL || '',
  SUPABASE_PUBLISHABLE_KEY: V95_RAW_CFG.SUPABASE_PUBLISHABLE_KEY || V95_RAW_CFG.SUPABASE_ANON_KEY || V95_RAW_CFG.SUPABASE_KEY || V95_RAW_CFG.ANON_KEY || V95_RAW_CFG.supabaseAnonKey || window.SUPABASE_ANON_KEY || ''
});
let v95CardThumbUrls = [];
const v95DriveBlobCache = new Map();
let v95GoogleIdentityLoadPromise = null;
let v95GoogleTokenRequestPromise = null;
const V95_TABLES = {"area_cover":{"pk":"id","order":["id"]},"assignments":{"pk":"assignment_id","order":["assignment_id"]},"customers":{"pk":"customer_code","order":["customer_code"]},"lpd_records":{"pk":"id","order":["id"]},"move_route_history":{"pk":"id","order":["id"]},"pw_area_adjustment_approval":{"pk":"id","order":["id"]},"pw_area_history":{"pk":"id","order":["id"]},"pw_area_map":{"pk":"id","order":["id"]},"pw_exclusions":{"pk":"id","order":["id"]},"pw_pw_review":{"pk":"id","order":["id"]},"pw_range_settings":{"pk":"setting_key","order":["setting_key"]},"pw_records":{"pk":"id","order":["id"]},"pw_runs":{"pk":"id","order":["id"]},"pw_uploads":{"pk":"id","order":["id"]},"sales":{"pk":"da_code","order":["display_order","da_code"]},"sales_name_update_log":{"pk":"id","order":["id"]}};
const V95_SQLITE_SCHEMA = "CREATE TABLE area_cover(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kecamatan1 TEXT,kecamatan2 TEXT,kode_kec TEXT,podes TEXT,cover_ab2 TEXT,cover_ab3 TEXT,team_ot_ab2 TEXT,team_ot_ab3 TEXT,pilot_ab4 TEXT);\nCREATE TABLE assignments(assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,customer_label TEXT NOT NULL,da_code TEXT NOT NULL,hp TEXT,hb TEXT,minggu TEXT,depo TEXT,area TEXT,team TEXT,divisi TEXT,nama_da TEXT,urut TEXT,status_customer TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);\nCREATE TABLE customers(customer_code TEXT PRIMARY KEY,customer_label TEXT NOT NULL,status_customer TEXT,no_identitas TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);\nCREATE TABLE lpd_records(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  divkd_customer TEXT,kd_customer TEXT,nama_customer TEXT,tgl_faktur TEXT,\n  nomor_faktur TEXT,nama_da TEXT,kd_da TEXT,divisi TEXT,da_asal TEXT,\n  nama_employee TEXT,tgl_jt TEXT,nilai_faktur TEXT,tgl_bayar TEXT,\n  nilai_pembayaran TEXT,saldo TEXT,intagih TEXT,incancelbayar TEXT,\n  source_file TEXT,imported_at TEXT\n , source_site TEXT, source_depot TEXT, report_date TEXT);\nCREATE TABLE move_route_history(\n  id INTEGER PRIMARY KEY AUTOINCREMENT, process_date TEXT NOT NULL, created_at TEXT NOT NULL,\n  customer_code TEXT NOT NULL, target_da TEXT NOT NULL, target_route TEXT NOT NULL, target_week TEXT NOT NULL,\n  result_json TEXT NOT NULL\n );\nCREATE TABLE pw_area_adjustment_approval(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  assignment_id INTEGER NOT NULL,\n  map_id INTEGER NOT NULL,\n  customer_code TEXT NOT NULL,\n  divisi TEXT NOT NULL,\n  depo TEXT,\n  team TEXT,\n  kecamatan TEXT,\n  da_asis TEXT,\n  da_tobe TEXT,\n  approval_status TEXT NOT NULL DEFAULT 'PENDING',\n  approval_ref TEXT,\n  updated_at TEXT\n );\nCREATE TABLE pw_area_history(id INTEGER PRIMARY KEY AUTOINCREMENT,applied_at TEXT,action TEXT,map_id INTEGER,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe_before TEXT,da_tobe TEXT,bp TEXT);\nCREATE TABLE pw_area_map(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,applied_da_tobe TEXT,bp TEXT,ll_value TEXT,active INTEGER DEFAULT 1,source_order INTEGER,updated_at TEXT, kemendagri TEXT);\nCREATE TABLE pw_exclusions(id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,divisi TEXT NOT NULL,active INTEGER DEFAULT 1,note TEXT,created_at TEXT,updated_at TEXT);\nCREATE TABLE pw_pw_review(id INTEGER PRIMARY KEY AUTOINCREMENT,run_id INTEGER,map_id INTEGER,customer_code TEXT,customer_label TEXT,divisi TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,week_asis TEXT,decision TEXT DEFAULT 'PW',exception_scope TEXT DEFAULT 'SEMENTARA',note TEXT,created_at TEXT,updated_at TEXT);\nCREATE TABLE pw_range_settings(setting_key TEXT PRIMARY KEY,b1 INTEGER,b2 INTEGER,b3 INTEGER,updated_at TEXT);\nCREATE TABLE pw_records(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,upload_id INTEGER,source_row INTEGER,customer_code TEXT,customer_label TEXT,customer_tobe_code TEXT,customer_tobe_label TEXT,divisi TEXT,depo TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,rute_tobe TEXT,pekan_tobe TEXT,reason TEXT,status TEXT,raw_json TEXT);\nCREATE TABLE pw_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT,run_type TEXT,total_candidates INTEGER DEFAULT 0,summary TEXT);\nCREATE TABLE pw_uploads(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,source_name TEXT,sheet_name TEXT,imported_at TEXT,row_count INTEGER DEFAULT 0);\nCREATE TABLE sales(da_code TEXT PRIMARY KEY,depo TEXT,area TEXT,team TEXT,urut TEXT,divisi TEXT,nama_da TEXT,display_order INTEGER, status_da TEXT DEFAULT '');\nCREATE TABLE sales_name_update_log(\n   id INTEGER PRIMARY KEY AUTOINCREMENT,da_code TEXT,old_name TEXT,new_name TEXT,\n   employee_code TEXT,source_file TEXT,report_date TEXT,updated_at TEXT\n  );\nCREATE INDEX idx_assign_customer ON assignments(customer_code);\nCREATE INDEX idx_assign_da ON assignments(da_code);\nCREATE INDEX idx_assign_depo_div ON assignments(depo,divisi);\nCREATE INDEX idx_assignments_pw_customer_div ON assignments(customer_code,divisi);\nCREATE INDEX idx_assignments_pw_route_summary ON assignments(depo,divisi,team,da_code,hp,minggu,kecamatan,customer_code);\nCREATE INDEX idx_assignments_pw_scope ON assignments(depo,divisi,team,hp,da_code,kecamatan,minggu);\nCREATE INDEX idx_customer_kec ON customers(kecamatan);\nCREATE INDEX idx_lpd_customer ON lpd_records(kd_customer);\nCREATE INDEX idx_lpd_customer_div_invoice ON lpd_records(kd_customer,divisi,tgl_faktur,nomor_faktur);\nCREATE INDEX idx_lpd_da ON lpd_records(kd_da);\nCREATE INDEX idx_lpd_da_asal ON lpd_records(da_asal);\nCREATE INDEX idx_lpd_depo_date ON lpd_records(source_depot,tgl_faktur);\nCREATE INDEX idx_lpd_division ON lpd_records(divisi);\nCREATE INDEX idx_lpd_invoice ON lpd_records(nomor_faktur);\nCREATE INDEX idx_lpd_site_invoice ON lpd_records(source_site,nomor_faktur);\nCREATE INDEX idx_pw_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id,customer_code,divisi,da_tobe,approval_status);\nCREATE INDEX idx_pw_area_active_scope ON pw_area_map(active,depo,divisi,team,kec2,id);\nCREATE UNIQUE INDEX idx_pw_area_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id);\nCREATE INDEX idx_pw_area_approval_status ON pw_area_adjustment_approval(approval_status,customer_code,divisi);\nCREATE INDEX idx_pw_area_key ON pw_area_map(divisi,team,kec2);\nCREATE UNIQUE INDEX idx_pw_exclusions_key ON pw_exclusions(customer_code,divisi);\nCREATE INDEX idx_pw_records_customer ON pw_records(customer_code,divisi);\nCREATE INDEX idx_pw_records_lookup_customer_latest ON pw_records(module,customer_code,id DESC);\nCREATE INDEX idx_pw_records_lookup_latest ON pw_records(module,customer_code,divisi,id DESC);\nCREATE INDEX idx_pw_records_module ON pw_records(module);\nCREATE INDEX idx_pw_review_run ON pw_pw_review(run_id,decision);\nCREATE INDEX idx_sales_pw_da_order ON sales(da_code,display_order);";
let v95Client = null;
let v95Session = null;
let v95CloudReady = false;
let v95Hydrating = false;
let v95SyncPromise = null;
let v95GoogleAccessToken = '';
let v95GoogleTokenExpires = 0;
let v95PickerLoaded = false;
let v95PhotoRowsCache = [];
let v95CurrentPhotoCode = '';
let v95PreviewUrl = '';
const v95OriginalPersist = persist;

function v95SetAuthStatus(message, isError=false){
  const el=document.getElementById('v95AuthStatus');
  if(el){el.textContent=message;el.style.color=isError?'#bd3347':'#3154df';}
}
function v95SetCloudStatus(message, good=true){
  const el=document.getElementById('dbStatus');
  if(el)el.textContent=message;
  const b=document.getElementById('v95SyncNow');
  if(b)b.disabled=!v95CloudReady;
  const out=document.getElementById('v95SignOut');
  if(out)out.disabled=!v95Session;
}
function v95SetLoadProgress(percent, text){
  const box=document.getElementById('v95LoadProgress');
  if(box)box.style.display='block';
  const bar=document.getElementById('v95LoadBar');
  if(bar)bar.style.width=Math.max(0,Math.min(100,percent))+'%';
  const label=document.getElementById('v95LoadText');
  if(label)label.textContent=text;
  v95SetAuthStatus(text);
}
function v95ShowAuthWall(show){
  const wall=document.getElementById('v95AuthWall');
  if(wall)wall.classList.toggle('show',!!show);
}
function v95ConfigCheck(){
  // Only Supabase credentials are mandatory for opening the application.
  // Google Drive credentials are checked when a Drive function is requested.
  const missing=[];
  if(!/^https:\/\//.test(String(V95_CFG.SUPABASE_URL||'')))missing.push('SUPABASE_URL');
  const key=String(V95_CFG.SUPABASE_PUBLISHABLE_KEY||'').trim();
  if(!key || /^(ISI_|YOUR_|PASTE_)/i.test(key))missing.push('SUPABASE_PUBLISHABLE_KEY / SUPABASE_ANON_KEY');
  return missing;
}

function v95LoadScriptWithTimeout(url, timeoutMs=12000){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');let settled=false;
    const timer=setTimeout(()=>{if(settled)return;settled=true;script.remove();reject(new Error('Waktu habis memuat library: '+url));},timeoutMs);
    script.src=url;script.async=true;
    script.onload=()=>{if(settled)return;settled=true;clearTimeout(timer);resolve();};
    script.onerror=()=>{if(settled)return;settled=true;clearTimeout(timer);reject(new Error('Gagal mengunduh library: '+url));};
    document.head.appendChild(script);
  });
}

async function v95EnsureSupabaseLibrary(){
  if(window.supabase?.createClient)return window.supabase;
  v95SetAuthStatus('Memuat koneksi Supabase…');
  const urls=[
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
    'https://unpkg.com/@supabase/supabase-js@2'
  ];
  let lastError=null;
  for(const url of urls){
    try{await v95LoadScriptWithTimeout(url,10000);if(window.supabase?.createClient)return window.supabase;}
    catch(e){lastError=e;}
  }
  throw new Error('Library Supabase gagal dimuat dari CDN utama maupun cadangan. '+(lastError?.message||''));
}

async function v95EnsureSqlReady(){
  if(SQL)return SQL;
  v95SetAuthStatus('Memuat mesin database lokal (SQLite)…');
  if(!window.initSqlJs){
    const scriptUrls=[
      'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js',
      'https://unpkg.com/sql.js@1.10.3/dist/sql-wasm.js'
    ];
    let loaded=false,lastError=null;
    for(const url of scriptUrls){
      try{await v95LoadScriptWithTimeout(url,10000);if(window.initSqlJs){loaded=true;break;}}
      catch(e){lastError=e;}
    }
    if(!loaded&&!window.initSqlJs)throw new Error('Library SQLite tidak berhasil dimuat. Periksa koneksi/CDN. '+(lastError?.message||''));
  }
  const wasmBases=[
    'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/',
    'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/',
    'https://unpkg.com/sql.js@1.10.3/dist/'
  ];
  let lastError=null;
  for(const base of wasmBases){
    v95SetAuthStatus('Menyiapkan SQLite… ('+(wasmBases.indexOf(base)+1)+'/'+wasmBases.length+')');
    try{
      SQL=await Promise.race([
        window.initSqlJs({locateFile:file=>base+file}),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timeout saat memuat SQLite WASM dari '+base)),12000))
      ]);
      return SQL;
    }catch(e){lastError=e;}
  }
  throw new Error('Mesin SQLite tidak dapat dimuat dari CDN utama maupun cadangan. '+(lastError?.message||''));
}
async function v95LoadRemoteTable(nextDb, table, index, total){
  const meta=V95_TABLES[table];
  const cols=rowsFromDb(nextDb,`PRAGMA table_info("${table}")`).map(x=>x.name);
  const statement=nextDb.prepare(`INSERT INTO "${table}" (${cols.map(c=>'"'+c+'"').join(',')}) VALUES (${cols.map(()=>'?').join(',')})`);
  let offset=0,loaded=0;
  try{
    for(;;){
      let query=v95Client.from(table).select(cols.join(','));
      for(const col of meta.order)query=query.order(col,{ascending:true,nullsFirst:false});
      const {data,error}=await query.range(offset,offset+999);
      if(error)throw new Error(`${table}: ${error.message}`);
      if(!data||!data.length)break;
      nextDb.run('BEGIN');
      try{
        for(let rowIndex=0;rowIndex<data.length;rowIndex++){
          const row=data[rowIndex];
          statement.run(cols.map(c=>row[c]===undefined?null:row[c]));
          // Release the main thread every 250 inserted records.
          if(rowIndex>0 && rowIndex%250===0) await new Promise(resolve=>setTimeout(resolve,0));
        }
        nextDb.run('COMMIT');
      }catch(e){try{nextDb.run('ROLLBACK')}catch(_){}throw e;}
      loaded+=data.length;
      offset+=data.length;
      v95SetLoadProgress(Math.min(92,4+Math.round((index/total)*88)),`Mengambil ${table}: ${loaded.toLocaleString('id-ID')} baris…`);
      await new Promise(resolve=>setTimeout(resolve,0));
      if(data.length<1000)break;
    }
  }finally{statement.free();}
  return loaded;
}
let v95AutoPersistTimer = null;
let v95LocalTransactionOpen = false;
let v95PendingWrite = false;
function v95ScheduleAutoPersist(statement){
  const text = String(statement || '').trim();
  if (!/^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(text)) return;
  if (/_v95_change_queue/i.test(text)) return;
  if (v95Hydrating || !v95CloudReady) return;
  if (v95LocalTransactionOpen) { v95PendingWrite = true; return; }
  if (v95AutoPersistTimer) clearTimeout(v95AutoPersistTimer);
  v95AutoPersistTimer = setTimeout(() => {
    v95AutoPersistTimer = null;
    persist().catch(e => console.warn('V95 auto-sync tertunda:', e.message || e));
  }, 1200);
}
function v95InstallAutoPersistHooks(targetDb){
  // Catch both db.run(...) and preparedStatement.run(...), because V94 has many
  // synchronous SQLite write paths. Defer cloud sync until a local transaction commits.
  const originalRun = targetDb.run.bind(targetDb);
  targetDb.run = function(statement, ...args){
    const text = String(statement || '').trim();
    const begins = /^BEGIN\b/i.test(text);
    const commits = /^(COMMIT|END)\b/i.test(text);
    const rollsBack = /^ROLLBACK\b/i.test(text);
    const result = originalRun(statement, ...args);
    if (begins) v95LocalTransactionOpen = true;
    else if (commits || rollsBack) {
      v95LocalTransactionOpen = false;
      if (commits && v95PendingWrite) v95ScheduleAutoPersist('UPDATE _v95_commit_marker');
      v95PendingWrite = false;
    } else v95ScheduleAutoPersist(statement);
    return result;
  };
  const originalPrepare = targetDb.prepare.bind(targetDb);
  targetDb.prepare = function(statement, ...args){
    const prepared = originalPrepare(statement, ...args);
    const originalStatementRun = prepared.run.bind(prepared);
    prepared.run = function(...runArgs){
      const result = originalStatementRun(...runArgs);
      v95ScheduleAutoPersist(statement);
      return result;
    };
    return prepared;
  };
}
function v95InstallChangeQueue(targetDb){
  targetDb.run(`PRAGMA recursive_triggers=ON;
    CREATE TABLE IF NOT EXISTS _v95_change_queue(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name TEXT NOT NULL,
      pk_json TEXT NOT NULL,
      op TEXT NOT NULL,
      UNIQUE(table_name,pk_json)
    );`);
  for(const [table,meta] of Object.entries(V95_TABLES)){
    const pk=meta.pk, ti='"'+table+'"', pi='"'+pk+'"';
    const base='v95q_'+table.replace(/[^a-z0-9_]/gi,'_');
    targetDb.run(`CREATE TRIGGER IF NOT EXISTS "${base}_i" AFTER INSERT ON ${ti} BEGIN
      INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U')
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
    targetDb.run(`CREATE TRIGGER IF NOT EXISTS "${base}_u" AFTER UPDATE ON ${ti} BEGIN
      INSERT INTO _v95_change_queue(table_name,pk_json,op)
      SELECT '${table}',json_quote(OLD.${pi}),'D' WHERE OLD.${pi} IS NOT NEW.${pi}
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D';
      INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U')
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
    targetDb.run(`CREATE TRIGGER IF NOT EXISTS "${base}_d" AFTER DELETE ON ${ti} BEGIN
      INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(OLD.${pi}),'D')
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D'; END;`);
  }
  v95InstallAutoPersistHooks(targetDb);
}
function v95Chunks(arr,size){const out=[];for(let i=0;i<arr.length;i+=size)out.push(arr.slice(i,i+size));return out;}
async function v95SyncChanges(){
  if(!db||!v95Client||!v95Session||!v95CloudReady)return;
  if(v95SyncPromise)return v95SyncPromise;
  v95SyncPromise=(async()=>{
    const snapshot=rows('SELECT id,table_name,pk_json,op FROM _v95_change_queue ORDER BY id');
    if(!snapshot.length){v95SetCloudStatus('Supabase tersambung · semua perubahan tersinkron',true);return;}
    // Remove this snapshot first. New edits made while network requests run create fresh queue rows.
    const ids=snapshot.map(x=>x.id);
    for(const group of v95Chunks(ids,400))db.run(`DELETE FROM _v95_change_queue WHERE id IN (${group.map(()=>'?').join(',')})`,group);
    await v95OriginalPersist();
    v95SetCloudStatus(`Mengirim ${snapshot.length.toLocaleString('id-ID')} perubahan…`,false);
    try{
      const groups=new Map();
      for(const item of snapshot){if(!groups.has(item.table_name))groups.set(item.table_name,[]);groups.get(item.table_name).push(item);}
      for(const [table,items] of groups){
        const meta=V95_TABLES[table];
        if(!meta)throw new Error(`Tabel perubahan tidak dikenal: ${table}`);
        const deletes=items.filter(x=>x.op==='D').map(x=>JSON.parse(x.pk_json));
        const updates=items.filter(x=>x.op!=='D').map(x=>JSON.parse(x.pk_json));
        for(const group of v95Chunks([...new Set(deletes)],100)){
          if(group.length){const {error}=await v95Client.from(table).delete().in(meta.pk,group);if(error)throw new Error(`${table} delete: ${error.message}`);}
        }
        for(const group of v95Chunks([...new Set(updates)],120)){
          if(!group.length)continue;
          const records=rows(`SELECT * FROM "${table}" WHERE "${meta.pk}" IN (${group.map(()=>'?').join(',')})`,group);
          const found=new Set(records.map(r=>String(r[meta.pk])));
          const vanished=group.filter(k=>!found.has(String(k)));
          if(vanished.length){const {error}=await v95Client.from(table).delete().in(meta.pk,vanished);if(error)throw new Error(`${table} cleanup: ${error.message}`);}
          const payload=records.map(r=>({...r,owner_id:v95Session.user.id}));
          for(const batch of v95Chunks(payload,100)){
            const {error}=await v95Client.from(table).upsert(batch,{onConflict:meta.pk});
            if(error)throw new Error(`${table} upsert: ${error.message}`);
          }
        }
      }
      await v95OriginalPersist();
      v95SetCloudStatus('Supabase tersambung · semua perubahan tersinkron',true);
    }catch(e){
      // Requeue old events unless a newer event for the same key is already present.
      for(const item of snapshot)db.run('INSERT OR IGNORE INTO _v95_change_queue(table_name,pk_json,op) VALUES(?,?,?)',[item.table_name,item.pk_json,item.op]);
      await v95OriginalPersist();
      v95SetCloudStatus('Belum tersinkron · '+(e.message||String(e)),false);
      console.error('V95 cloud sync failed:',e);
      throw e;
    }
  })();
  try{return await v95SyncPromise;}finally{v95SyncPromise=null;}
}
persist=async function(){
  if(!db)return;
  if(v95AutoPersistTimer){clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;}
  await v95OriginalPersist();
  if(v95CloudReady&&!v95Hydrating){
    try{await v95SyncChanges();}catch(e){console.warn('Perubahan tetap tersimpan lokal dan masuk antrean cloud:',e.message||e);}
  }
};
async function v95BootSession(session){
  v95Session=session;
  v95CloudReady=false;
  v95Hydrating=true;
  v95ShowAuthWall(true);
  document.getElementById('v95LoginForm').style.display='none';
  document.getElementById('v95LoadProgress').style.display='block';
  v95SetLoadProgress(2,'Menyiapkan mesin SQLite WASM…');
  if(db){try{db.close()}catch(_){}db=null;}
  const nextDb=new SQL.Database();
  try{
    nextDb.exec(V95_SQLITE_SCHEMA);
    const names=rowsFromDb(nextDb,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
    const needed=Object.keys(V95_TABLES);
    const missing=needed.filter(t=>!names.includes(t));
    if(missing.length)throw new Error('Skema lokal tidak lengkap: '+missing.join(', '));
    let total=0;
    for(let i=0;i<needed.length;i++){
      const table=needed[i];
      const loaded=await v95LoadRemoteTable(nextDb,table,i,needed.length);
      total+=loaded;
    }
    db=nextDb;
    v95InstallChangeQueue(db);
    v95SetLoadProgress(96,`Data cloud diterima: ${total.toLocaleString('id-ID')} baris dari ${needed.length} tabel. Menyiapkan modul V94…`);
    afterOpen();
    await v95OriginalPersist();
    v95Hydrating=false;
    v95CloudReady=true;
    // Any defaults/schema rows created by V94 module initializers are now pushed to the cloud.
    await v95SyncChanges();
    v95ShowAuthWall(false);
    const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=false;
    v95SetCloudStatus('Online · Supabase database aktif',true);
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Supabase PostgreSQL aktif · SQLite WASM digunakan sebagai cache/query lokal';
    const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
    const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
    const about=document.getElementById('dbDetails');if(about)about.innerHTML+='<p><b>Sumber utama:</b> Supabase Cloud</p><p><b>Cache browser:</b> SQLite WASM / IndexedDB</p>';
    // Preload Google Identity Services before any upload/customer-detail click.
    // The OAuth popup itself is requested only in a direct user click handler.
    v95PreloadGoogleIdentity().catch(e=>console.warn('Google Identity preload:',e.message||e));
    // Reuse the Drive folder IDs already saved in Supabase; no folder picker is needed.
    v95AutoConnectDrive().catch(e=>console.warn('Drive auto-connect:',e.message||e));
  }catch(e){
    v95Hydrating=false;v95CloudReady=false;
    try{nextDb.close()}catch(_){}
    db=null;
    document.getElementById('v95LoginForm').style.display='block';
    document.getElementById('v95LoadProgress').style.display='none';
    v95SetAuthStatus('Gagal menyiapkan database cloud: '+(e.message||String(e))+'\nPeriksa koneksi, RLS, dan struktur tabel. Data Supabase tidak dihapus.',true);
    console.error('V95 cloud boot failed:',e);
    throw e;
  }
}
async function v95Init(){
  const form=document.getElementById('v95LoginForm');
  const loginButton=document.getElementById('v95LoginButton');
  try{
    v95SetAuthStatus('Memeriksa konfigurasi Supabase…');
    const missing=v95ConfigCheck();
    if(missing.length){
      v95ShowAuthWall(true);
      v95SetAuthStatus('Konfigurasi belum lengkap: '+missing.join(', ')+'. Periksa file v95-config.js dan pastikan berada satu folder dengan index.html.',true);
      return;
    }
    await v95EnsureSupabaseLibrary();
    v95Client=window.supabase.createClient(V95_CFG.SUPABASE_URL,V95_CFG.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});

    if(form && !form.dataset.v95Bound){
      form.dataset.v95Bound='1';
      form.addEventListener('submit',async e=>{
        e.preventDefault();
        const email=document.getElementById('v95LoginEmail').value.trim();
        const password=document.getElementById('v95LoginPassword').value;
        const btn=document.getElementById('v95LoginButton');
        btn.disabled=true;
        try{
          const {data,error}=await v95Client.auth.signInWithPassword({email,password});
          if(error)throw error;
          await v95EnsureSqlReady();
          await v95BootSession(data.session);
        }catch(err){
          form.style.display='block';
          const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
          v95ShowAuthWall(true);
          v95SetAuthStatus('Login / pemuatan database gagal: '+(err.message||String(err)),true);
          console.error('V95 login failed:',err);
        }finally{btn.disabled=false;}
      });
    }
    const syncButton=document.getElementById('v95SyncNow');
    if(syncButton)syncButton.onclick=async()=>{try{await v95SyncChanges();toast('Perubahan berhasil disinkronkan ke Supabase.')}catch(e){alert('Sinkronisasi belum berhasil: '+e.message)}};
    const signOut=document.getElementById('v95SignOut');
    if(signOut)signOut.onclick=async()=>{if(!confirm('Keluar dari CustomerStudio V96? Perubahan yang belum tersinkron akan tetap berada di cache browser ini.'))return;await v95Client.auth.signOut();v95CloudReady=false;v95Session=null;v95ShowAuthWall(true);if(form)form.style.display='block';const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';v95SetAuthStatus('Kamu sudah keluar. Masuk kembali untuk memuat database cloud.');};

    v95SetAuthStatus('Memeriksa sesi login Supabase…');
    const {data,error}=await v95Client.auth.getSession();
    if(error)throw error;
    if(data.session){
      v95SetAuthStatus('Sesi ditemukan. Memuat database lokal…');
      await v95EnsureSqlReady();
      await v95BootSession(data.session);
    }else{
      v95ShowAuthWall(true);
      v95SetAuthStatus('Siap login. Masukkan email dan password akun pemilik Supabase.');
    }
  }catch(e){
    v95ShowAuthWall(true);
    v95SetAuthStatus('Inisialisasi CustomerStudio gagal: '+(e.message||String(e)),true);
    console.error('V96 startup failed:',e);
  }
}



// Startup is invoked by index.html's integration-script onload handler.
// This makes login independent from optional module setup later in this file.
window.v95StartApplication = function(){
  if(window.__v95StartPromise) return window.__v95StartPromise;
  window.__v95StartPromise = Promise.resolve().then(()=>{
    if(window.__v96InitWrapped && typeof init === 'function') return init();
    if(typeof v95Init === 'function') return v95Init();
    throw new Error('Fungsi login Supabase tidak tersedia setelah file integrasi dimuat.');
  }).catch(error=>{
    const status=document.getElementById('v95AuthStatus');
    if(status){status.textContent='Startup gagal: '+(error?.message||String(error));status.style.color='#bd3347';}
    console.error('CustomerStudio startup bootstrap failed:',error);
  });
  return window.__v95StartPromise;
};

// ---------------- Google Drive + private photo history ----------------
function v95LoadScript(url){return new Promise((resolve,reject)=>{if([...document.scripts].some(s=>s.src===url)){resolve();return;}const s=document.createElement('script');s.src=url;s.async=true;s.onload=resolve;s.onerror=()=>reject(new Error('Gagal memuat '+url));document.head.appendChild(s);});}
function v95PreloadGoogleIdentity(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(!v95GoogleIdentityLoadPromise){
    v95GoogleIdentityLoadPromise=new Promise((resolve,reject)=>{
      const url='https://accounts.google.com/gsi/client';
      const existing=[...document.scripts].find(s=>s.src===url);
      if(existing){
        if(window.google?.accounts?.oauth2){resolve();return;}
        existing.addEventListener('load',resolve,{once:true});
        existing.addEventListener('error',()=>reject(new Error('Google Identity Services gagal dimuat.')),{once:true});
        return;
      }
      const s=document.createElement('script');
      s.src=url;s.async=true;s.defer=true;
      s.onload=resolve;
      s.onerror=()=>reject(new Error('Google Identity Services gagal dimuat.'));
      document.head.appendChild(s);
    });
  }
  return v95GoogleIdentityLoadPromise;
}
function v95GoogleTokenIsValid(){
  return !!(v95GoogleAccessToken&&Date.now()<v95GoogleTokenExpires-60000);
}
// IMPORTANT: call this synchronously from a real click (customer detail or upload card).
// Google Identity Services opens the OAuth popup inside this user-gesture call stack.
function v95RequestGoogleTokenFromGesture(){
  if(!V95_CFG.GOOGLE_CLIENT_ID || /^(ISI_|YOUR_|PASTE_)/i.test(String(V95_CFG.GOOGLE_CLIENT_ID)))return Promise.reject(new Error('GOOGLE_CLIENT_ID belum diisi pada v95-config.js. Login Supabase tetap dapat digunakan.'));
  if(v95GoogleTokenIsValid())return Promise.resolve(v95GoogleAccessToken);
  if(v95GoogleTokenRequestPromise)return v95GoogleTokenRequestPromise;
  if(!window.google?.accounts?.oauth2){
    return Promise.reject(new Error('Layanan izin Google belum siap. Muat ulang halaman, lalu buka detail customer kembali.'));
  }
  v95GoogleTokenRequestPromise=new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:V95_CFG.GOOGLE_CLIENT_ID,
      scope:'https://www.googleapis.com/auth/drive.file',
      callback:resp=>{
        v95GoogleTokenRequestPromise=null;
        if(resp.error){reject(new Error(resp.error_description||resp.error));return;}
        v95GoogleAccessToken=resp.access_token;
        v95GoogleTokenExpires=Date.now()+(Number(resp.expires_in||3600)*1000);
        sessionStorage.setItem('v95GoogleConsentDone','1');
        resolve(v95GoogleAccessToken);
      },
      error_callback:err=>{
        v95GoogleTokenRequestPromise=null;
        reject(new Error(err.message||'Google OAuth gagal.'));
      }
    });
    const alreadyConsented=sessionStorage.getItem('v95GoogleConsentDone')==='1';
    try{
      client.requestAccessToken(alreadyConsented?{prompt:''}:{prompt:'consent'});
    }catch(err){
      v95GoogleTokenRequestPromise=null;
      reject(new Error(err?.message||'Popup Google diblokir browser. Klik ulang tombol Upload dan izinkan popup untuk situs CustomerStudio.'));
    }
  });
  return v95GoogleTokenRequestPromise;
}
async function v95GetGoogleToken(){
  if(v95GoogleTokenIsValid())return v95GoogleAccessToken;
  throw new Error('Izin Google Drive belum aktif atau sudah kedaluwarsa. Buka kembali detail customer atau klik tombol Upload untuk mengaktifkan izin Google, lalu ulangi.');
}
async function v95LoadPicker(){
  if(!V95_CFG.GOOGLE_API_KEY || !V95_CFG.GOOGLE_PROJECT_NUMBER)throw new Error('GOOGLE_API_KEY atau GOOGLE_PROJECT_NUMBER belum diisi pada v95-config.js.');
  if(v95PickerLoaded)return;
  await v95LoadScript('https://apis.google.com/js/api.js');
  await new Promise((resolve,reject)=>{try{gapi.load('picker',{callback:resolve,onerror:()=>reject(new Error('Google Picker gagal dimuat'))});}catch(e){reject(e)}});
  v95PickerLoaded=true;
}
async function v95GetSetting(key){
  const {data,error}=await v95Client.from('app_settings').select('setting_value').eq('setting_key',key).maybeSingle();
  if(error)throw new Error('Pengaturan folder belum tersedia: '+error.message+' (jalankan V95_Add_Settings.sql di Supabase).');
  return data?.setting_value||'';
}
async function v95SaveSetting(key,value){
  const row={setting_key:key,setting_value:value,owner_id:v95Session.user.id,updated_at:new Date().toISOString()};
  const {error}=await v95Client.from('app_settings').upsert(row,{onConflict:'setting_key'});
  if(error)throw new Error(error.message);
}
async function v95DriveFindOrCreateFolder(token,parentId,name){
  const q=`'${parentId}' in parents and name='${String(name).replace(/'/g,"\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const url='https://www.googleapis.com/drive/v3/files?q='+encodeURIComponent(q)+'&pageSize=20&fields=files(id,name,mimeType,parents)&supportsAllDrives=true&includeItemsFromAllDrives=true';
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token}});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error?.message||`Gagal mencari folder ${name} di Google Drive.`);
  const existing=(result.files||[]).find(x=>x.name===name);
  if(existing?.id)return existing.id;
  const create=await fetch('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name',{
    method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder',parents:[parentId],appProperties:{customerstudio:'V95'}})
  });
  const created=await create.json();
  if(!create.ok)throw new Error(created.error?.message||`Gagal membuat folder ${name}.`);
  return created.id;
}
async function v95EnsureDriveFolders(token){
  const [storedStore,storedVisit]=await Promise.all([
    v95GetSetting('drive_folder_store'),v95GetSetting('drive_folder_visit')
  ]);
  if(storedStore&&storedVisit)return {store:storedStore,visit:storedVisit};
  const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();
  if(!root)throw new Error('Folder utama Google Drive belum disetel di v95-config.js.');
  const [store,visit]=await Promise.all([
    storedStore?Promise.resolve(storedStore):v95DriveFindOrCreateFolder(token,root,'Foto Toko'),
    storedVisit?Promise.resolve(storedVisit):v95DriveFindOrCreateFolder(token,root,'Foto Kunjungan')
  ]);
  const saves=[];
  if(!storedStore)saves.push(v95SaveSetting('drive_folder_store',store));
  if(!storedVisit)saves.push(v95SaveSetting('drive_folder_visit',visit));
  await Promise.all(saves);
  return {store,visit};
}
async function v95AutoConnectDrive(){
  if(!v95CloudReady)return false;
  // No background OAuth popup. Reuse saved Drive folder IDs and wait for the
  // next customer-detail click to renew the Google access token if required.
  try{
    await v95ShowFolderStatus();
    return true;
  }catch(e){
    console.warn('Drive folder status:',e.message||e);
    return false;
  }
}
async function v95ChooseDriveFolder(kind){
  if(!v95CloudReady)throw new Error('Login Supabase terlebih dahulu.');
  const token=await v95GetGoogleToken();
  await v95LoadPicker();
  const view=new google.picker.DocsView(google.picker.ViewId.FOLDERS).setParent(V95_CFG.DRIVE_ROOT_FOLDER_ID).setIncludeFolders(true).setSelectFolderEnabled(true);
  const picker=new google.picker.PickerBuilder().setAppId(String(V95_CFG.GOOGLE_PROJECT_NUMBER)).setDeveloperKey(V95_CFG.GOOGLE_API_KEY).setOAuthToken(token).addView(view).setTitle(kind==='STORE'?'Pilih folder Foto Toko':'Pilih folder Foto Kunjungan').setCallback(async data=>{
    if(data.action!==google.picker.Action.PICKED)return;
    const doc=data.docs&&data.docs[0];if(!doc?.id)return;
    try{
      await v95SaveSetting(kind==='STORE'?'drive_folder_store':'drive_folder_visit',doc.id);
      await v95ShowFolderStatus();toast('Folder Google Drive berhasil disimpan ke Supabase.');
    }catch(e){alert('Gagal menyimpan folder: '+e.message);}
  }).build();
  picker.setVisible(true);
}
async function v95ShowFolderStatus(){
  const el=document.getElementById('v95DriveAutoStatus');if(!el)return;
  try{
    const [store,visit]=await Promise.all([v95GetSetting('drive_folder_store'),v95GetSetting('drive_folder_visit')]);
    el.textContent=store&&visit
      ?'Google Drive · terhubung otomatis · Foto Toko dan Foto Kunjungan siap.'
      :'Google Drive akan menyiapkan folder otomatis saat foto pertama diunggah.';
  }catch(e){el.textContent='Pengaturan Google Drive belum terbaca: '+e.message;}
}
function v95FileStamp(date=new Date()){
  const p=n=>String(n).padStart(2,'0');
  return `${date.getFullYear()}${p(date.getMonth()+1)}${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}
function v95SafeName(s){return String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[\\/:*?"<>|]/g,' ').replace(/\s+/g,' ').trim().slice(0,90)||'customer';}
async function v95CompressImage(file){
  if(!file.type.startsWith('image/'))throw new Error('Pilih file gambar.');
  let bitmap;
  try{bitmap=await createImageBitmap(file);}catch(e){throw new Error('Browser tidak dapat membaca gambar ini.');}
  let w=bitmap.width,h=bitmap.height,scale=Math.min(1,1600/Math.max(w,h));w=Math.round(w*scale);h=Math.round(h*scale);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false});ctx.drawImage(bitmap,0,0,w,h);bitmap.close?.();
  let quality=.78,blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',quality));
  while(blob&&blob.size>250*1024&&quality>.48){quality-=.08;blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',quality));}
  if(blob&&blob.size>250*1024){const scale2=Math.sqrt((250*1024)/blob.size)*.92;const nw=Math.max(720,Math.round(w*scale2)),nh=Math.max(720,Math.round(h*scale2));canvas.width=nw;canvas.height=nh;ctx.drawImage(canvas,0,0,nw,nh);blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.58));}
  if(!blob)throw new Error('Gagal mengompres foto.');
  return blob;
}
async function v95BlobToBase64(blob){const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';const chunk=0x8000;for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,i+chunk));return btoa(binary);}
async function v95DriveUpload(token,folderId,fileName,blob){
  const boundary='v95_drive_'+Math.random().toString(16).slice(2);
  const metadata={name:fileName,mimeType:'image/jpeg',parents:[folderId],appProperties:{customerstudio:'V95'}};
  const base64=await v95BlobToBase64(blob);
  const body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: image/jpeg\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64}\r\n--${boundary}--`;
  const response=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,createdTime',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary},body});
  const result=await response.json();if(!response.ok)throw new Error(result.error?.message||`Drive upload HTTP ${response.status}`);return result;
}
async function v95UploadPhoto(code,type,categoryOverride=null,fileOverride=null){
  const isStore=type==='STORE';
  const fileInput=isStore?null:document.getElementById('v95VisitPhotoFile');
  const file=fileOverride||(fileInput?.files?.[0]);
  if(!file)throw new Error('Pilih foto terlebih dahulu.');
  const token=await v95GetGoogleToken();
  const driveFolders=await v95EnsureDriveFolders(token);
  const folderId=isStore?driveFolders.store:driveFolders.visit;
  if(!folderId)throw new Error(`Folder ${isStore?'Foto Toko':'Foto Kunjungan'} belum siap di Google Drive.`);
  const photoDate=new Date();const compressed=await v95CompressImage(file);
  const customer=rows('SELECT customer_label FROM customers WHERE customer_code=?',[code])[0]||{};
  const label=v95SafeName(String(customer.customer_label||'').replace(code+'-',''));
  const cat=isStore?String(categoryOverride||'').toUpperCase():null;
  if(isStore&&!['LRR','DLM','CHL','PJG'].includes(cat))throw new Error('Kategori foto toko tidak valid.');
  const categories=[cat];
  // If DLM is missing entirely, mirror a new LRR photo once into DLM.
  if(isStore&&cat==='LRR'){
    const {data:dlmRows,error:dlmError}=await v95Client.from('customer_photos').select('id').eq('customer_code',code).eq('photo_type','STORE').eq('category','DLM').limit(1);
    if(dlmError)throw new Error('Gagal memeriksa foto DLM: '+dlmError.message);
    if(!dlmRows||!dlmRows.length)categories.push('DLM');
  }
  const savedNames=[];let mirrorWarning='';
  for(let i=0;i<categories.length;i++){
    const targetCat=categories[i];
    let previousLatest=[];let uploaded=null;
    try{
      if(isStore){
        const {data:prev,error:prevError}=await v95Client.from('customer_photos').select('id').eq('customer_code',code).eq('photo_type','STORE').eq('category',targetCat).eq('is_latest',true);
        if(prevError)throw prevError;
        previousLatest=prev||[];
        if(previousLatest.length){const {error:updateError}=await v95Client.from('customer_photos').update({is_latest:false}).eq('customer_code',code).eq('photo_type','STORE').eq('category',targetCat).eq('is_latest',true);if(updateError)throw updateError;}
      }
      const suffix=isStore?`#${targetCat}`:`#KUNJUNGAN_${v95FileStamp(photoDate)}`;
      const fileName=`${code}-${label}${suffix}.jpg`;
      uploaded=await v95DriveUpload(token,folderId,fileName,compressed);
      const meta={owner_id:v95Session.user.id,customer_code:code,photo_type:type,category:isStore?targetCat:null,drive_file_id:uploaded.id,file_name:fileName,mime_type:'image/jpeg',file_size_bytes:compressed.size,captured_at:photoDate.toISOString(),notes:isStore?null:(document.getElementById('v95VisitNotes')?.value||'').trim(),is_latest:isStore};
      const {error:insertError}=await v95Client.from('customer_photos').insert(meta);
      if(insertError)throw insertError;
      v95DriveBlobCache.set(uploaded.id,compressed);
      savedNames.push(fileName);
    }catch(e){
      if(uploaded?.id){try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}}
      if(isStore&&previousLatest.length){try{await v95Client.from('customer_photos').update({is_latest:true}).in('id',previousLatest.map(x=>x.id));}catch(_){}}
      if(i===0)throw new Error('Penyimpanan foto '+(targetCat||'kunjungan')+' gagal: '+(e.message||e));
      mirrorWarning='Foto LRR berhasil disimpan, tetapi salinan otomatis DLM gagal: '+(e.message||e);
      break;
    }
  }
  if(fileInput)fileInput.value='';
  if(!isStore&&document.getElementById('v95VisitNotes'))document.getElementById('v95VisitNotes').value='';
  if(type==='VISIT'){
    try{await v95UpsertSurveyRecord(code,photoDate.toISOString().slice(0,10),'Foto Kunjungan','Tanggal survey otomatis dari unggahan foto kunjungan.','');}
    catch(e){mirrorWarning=(mirrorWarning?mirrorWarning+' · ':'')+'Foto kunjungan tersimpan, tetapi tanggal survey gagal dicatat: '+e.message;}
  }
  await v95RenderCustomerPhotos(code);if(type==='VISIT')await v95RenderSurveyForCustomer(code);
  v95DashboardCache.at=0;if(v95CloudReady&&isStore)dashboard();
  if(mirrorWarning)toast(mirrorWarning);
  else if(isStore&&cat==='LRR'&&savedNames.length===2)toast('LRR tersimpan dan DLM otomatis dibuat karena sebelumnya belum ada foto DLM.');
  else if(isStore&&cat==='LRR')toast('LRR tersimpan satu file; foto DLM sudah tersedia.');
  return savedNames.join(' + ');
}
async function v95DriveDownload(fileId){
  const token=await v95GetGoogleToken();
  const response=await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,{headers:{Authorization:'Bearer '+token}});
  if(!response.ok){let t='';try{t=(await response.json()).error?.message||''}catch(_){}throw new Error(t||`Gagal membaca foto dari Drive (${response.status}).`);}
  return await response.blob();
}
async function v95PreviewDrivePhoto(fileId,fileName){
  const panel=document.getElementById('v95PhotoPreview');if(!panel)return;
  try{
    const blob=await v95DriveDownload(fileId);
    if(v95PreviewUrl)URL.revokeObjectURL(v95PreviewUrl);
    v95PreviewUrl=URL.createObjectURL(blob);
    document.getElementById('v95PhotoPreviewName').textContent=fileName;
    document.getElementById('v95PhotoPreviewImage').src=v95PreviewUrl;
    panel.classList.add('show');
    panel.scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(e){alert('Tidak dapat membuka foto: '+e.message);}
}
function v95PhotoDate(v){if(!v)return '-';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString('id-ID');}
function v95RenderPhotoHistory(items,host){
  if(!host)return;
  host.innerHTML=items.length?items.map(x=>`<div class="v95-photo-history-item"><span><b>${esc(x.file_name)}</b><br>${esc(v95PhotoDate(x.captured_at))}${x.notes?'<br>'+esc(x.notes):''}</span><button type="button" data-v95-view="${esc(x.drive_file_id)}" data-v95-name="${esc(x.file_name)}">Lihat</button></div>`).join(''):'<span class="muted small">Belum ada riwayat foto.</span>';
}
function v95ClearCardThumbUrls(){
  for(const url of v95CardThumbUrls){try{URL.revokeObjectURL(url)}catch(_){}}
  v95CardThumbUrls=[];
}
async function v95LoadCardThumbs(items){
  const valid=(items||[]).filter(x=>x?.drive_file_id&&x?.category);
  if(!valid.length)return;
  if(!v95GoogleTokenIsValid()){
    for(const item of valid){
      const label=document.getElementById(`v95ThumbLoading_${item.category}`);
      if(label)label.textContent='Menunggu izin Google Drive…';
    }
    return;
  }
  // Six thumbnails at most; load in parallel so the detail panel becomes visual quickly.
  await Promise.all(valid.map(async item=>{
    const image=document.getElementById(`v95PhotoThumb_${item.category}`);
    const loading=document.getElementById(`v95ThumbLoading_${item.category}`);
    if(!image)return;
    try{
      const blob=v95DriveBlobCache.get(item.drive_file_id)||await v95DriveDownload(item.drive_file_id);
      const url=URL.createObjectURL(blob);
      v95CardThumbUrls.push(url);
      if(!document.getElementById(`v95PhotoThumb_${item.category}`)) {URL.revokeObjectURL(url);return;}
      image.onload=()=>{if(loading)loading.style.display='none';};
      image.onerror=()=>{if(loading){loading.style.display='flex';loading.textContent='Pratinjau tidak dapat ditampilkan.';}};
      image.src=url;
      image.style.display='block';
    }catch(e){
      if(loading){loading.style.display='flex';loading.textContent='Gagal memuat foto.';}
      console.warn('Thumbnail Drive gagal:',item.file_name,e.message||e);
    }
  }));
}
async function v95RenderCustomerPhotos(code){
  v95CurrentPhotoCode=code;
  v95ClearCardThumbUrls();
  const storeHost=document.getElementById('v95StorePhotoCards');
  if(!storeHost)return;
  storeHost.innerHTML='<span class="muted small">Memuat foto dan dokumen customer…</span>';
  try{
    const {data,error}=await v95Client.from('customer_photos').select('*').eq('customer_code',code).order('captured_at',{ascending:false});
    if(error)throw error;
    v95PhotoRowsCache=data||[];
    const categories=[
      ['LRR','Tampak luar','STORE'],['DLM','Tampak dalam','STORE'],
      ['CHL','Chiller / Frozen','STORE'],['PJG','Pajangan','STORE'],
      ['KTP','KTP','IDENTITY'],['NPWP','NPWP','IDENTITY']
    ];
    const latestItems=categories.map(([cat,label,type])=>({
      category:cat,
      item:v95PhotoRowsCache.find(x=>x.photo_type===type&&x.category===cat&&x.is_latest)
        ||v95PhotoRowsCache.find(x=>x.photo_type===type&&x.category===cat)
    }));
    storeHost.innerHTML=categories.map(([cat,label,type])=>{
      const latest=latestItems.find(x=>x.category===cat)?.item;
      const inputId=`v95CardUpload_${cat}`;
      const preview=latest
        ?`<button type="button" class="v95-card-thumb-button" data-v95-view="${esc(latest.drive_file_id)}" data-v95-name="${esc(latest.file_name)}">
             <img id="v95PhotoThumb_${cat}" alt="${esc(label)}" style="display:none">
             <span class="v95-card-thumb-loading" id="v95ThumbLoading_${cat}">Memuat foto…</span>
           </button>`
        :`<div class="v95-card-thumb-button" style="display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:10px;cursor:default">Belum ada file</div>`;
      const latestBlock=latest
        ?`<div class="v95-card-latest"><b>${esc(v95PhotoDate(latest.captured_at))}</b><small>${esc(latest.file_name)}</small></div>`
        :`<div class="v95-card-photo-status">Belum diunggah</div>`;
      const actionLabel=type==='IDENTITY'?`Upload ${cat}`:'Upload / Kamera';
      return `<article class="v95-photo-card v95-photo-card-${cat.toLowerCase()}">
        ${preview}
        <b>${label} · #${cat}</b><span class="v95-card-category-pill">${type==='IDENTITY'?'Dokumen identitas':'Foto kondisi toko'}</span>
        ${latestBlock}
        <input class="v95-card-upload-input" type="file" id="${inputId}" accept="image/*" capture="environment" data-v95-upload-input="${cat}" data-v95-upload-type="${type}">
        <button type="button" class="primary v95-upload-category-button" data-v95-upload-trigger="${cat}" aria-label="Upload ${label}">＋ ${actionLabel}</button>
        <div class="v95-card-photo-status" id="v95CardStatus_${cat}"></div>
      </article>`;
    }).join('');
    const storeHist=v95PhotoRowsCache.filter(x=>(x.photo_type==='STORE'||x.photo_type==='IDENTITY')&&!x.is_latest)
      .sort((a,b)=>new Date(b.captured_at||0)-new Date(a.captured_at||0));
    const visitHist=v95PhotoRowsCache.filter(x=>x.photo_type==='VISIT')
      .sort((a,b)=>new Date(b.captured_at||0)-new Date(a.captured_at||0));
    v95RenderPhotoHistory(storeHist,document.getElementById('v95StorePhotoHistory'));
    v95RenderPhotoHistory(visitHist,document.getElementById('v95VisitPhotoHistory'));
    await v95LoadCardThumbs(latestItems.map(x=>x.item).filter(Boolean));
    await v95ShowFolderStatus();
  }catch(e){storeHost.innerHTML=`<div class="notice">Gagal memuat foto dan dokumen: ${esc(e.message||e)}. Pastikan tabel customer_photos dan app_settings sudah tersedia.</div>`;}
}
function v95BindCustomerPhotos(code){
  const panel=document.getElementById('v95CustomerPhotoPanel');if(!panel)return;
  if(v95PreviewUrl){URL.revokeObjectURL(v95PreviewUrl);v95PreviewUrl='';}
  v95ClearCardThumbUrls();
  const preview=document.getElementById('v95PhotoPreview');if(preview)preview.classList.remove('show');
  // showCustomer() is invoked by a customer-code click. Ask for a Drive token
  // in this direct user gesture so the existing photos can load as thumbnails.
  if(!v95GoogleTokenIsValid()){
    v95RequestGoogleTokenFromGesture()
      .then(()=>v95RenderCustomerPhotos(code))
      .catch(err=>{
        console.warn('Google Drive token not available:',err.message||err);
        const status=document.getElementById('v95DriveAutoStatus');
        if(status)status.textContent='Klik tombol Upload pada salah satu kartu untuk mengizinkan Google Drive. Setelah izin, thumbnail tampil otomatis.';
      });
  }
  v95RenderCustomerPhotos(code);
  const cards=document.getElementById('v95StorePhotoCards');
  if(cards&&!cards.dataset.uploadBound){
    cards.dataset.uploadBound='1';
    cards.addEventListener('click',e=>{
      const trigger=e.target.closest('[data-v95-upload-trigger]');
      if(!trigger)return;
      e.preventDefault();
      const cat=trigger.dataset.v95UploadTrigger;
      const input=document.getElementById('v95CardUpload_'+cat);
      const status=document.getElementById('v95CardStatus_'+cat);
      if(!input)return;
      if(v95GoogleTokenIsValid()){
        input.click();
        return;
      }
      if(status)status.textContent='Meminta izin Google Drive…';
      // This is deliberately called before any await, while the card click
      // still has browser user activation. Once approved, click Upload again
      // to open the native file chooser.
      v95RequestGoogleTokenFromGesture()
        .then(()=>{
          if(status)status.textContent='Google Drive siap. Klik tombol Upload sekali lagi untuk memilih foto.';
          v95RenderCustomerPhotos(code).catch(err=>console.warn(err));
        })
        .catch(err=>{
          if(status)status.textContent='Izin Google gagal: '+(err.message||err);
          alert('Google Drive belum mendapat izin: '+(err.message||err));
        });
    });
    cards.addEventListener('change',async e=>{
      const input=e.target.closest('[data-v95-upload-input]');
      if(!input||!input.files?.[0])return;
      const cat=input.dataset.v95UploadInput,type=input.dataset.v95UploadType;
      const button=cards.querySelector(`[data-v95-upload-trigger="${cat}"]`);
      const status=document.getElementById('v95CardStatus_'+cat);
      if(button)button.disabled=true;
      if(status)status.textContent='Mengunggah…';
      try{
        if(type==='IDENTITY'){
          const name=await v95UploadIdentityPhoto(code,cat,input.files[0]);
          toast('Dokumen tersimpan: '+name);
        }else{
          const name=await v95UploadPhoto(code,'STORE',cat,input.files[0]);
          toast('Foto toko tersimpan: '+name);
        }
      }catch(err){
        if(status)status.textContent='Gagal: '+(err.message||err);
        alert('Upload '+cat+' gagal: '+(err.message||err));
      }finally{
        if(button)button.disabled=false;
        input.value='';
      }
    });
  }
  document.getElementById('v95UploadVisitPhoto').onclick=async()=>{const b=document.getElementById('v95UploadVisitPhoto');b.disabled=true;try{const name=await v95UploadPhoto(code,'VISIT');toast('Foto kunjungan disimpan: '+name);}catch(e){alert('Upload foto kunjungan gagal: '+e.message);}finally{b.disabled=false;}};
  document.getElementById('v95ClosePhotoPreview').onclick=()=>{document.getElementById('v95PhotoPreview').classList.remove('show');if(v95PreviewUrl)URL.revokeObjectURL(v95PreviewUrl);v95PreviewUrl='';};
  panel.addEventListener('click',e=>{const b=e.target.closest('[data-v95-view]');if(b)v95PreviewDrivePhoto(b.dataset.v95View,b.dataset.v95Name||'Foto customer');});
}

// Keep the existing V94 SQLite SQL engine and modules. Supabase is the authoritative store;
// IndexedDB is only a local cache to preserve V94's fast, synchronous SQL query interface.
init=async function(){
  try{
    const missing=v95ConfigCheck();
    if(missing.length){v95ShowAuthWall(true);v95SetAuthStatus('Konfigurasi belum lengkap: '+missing.join(', ')+'. Lengkapi v95-config.js sebelum aplikasi dipublikasikan.',true);return;}
    await v95Init();
  }catch(e){v95ShowAuthWall(true);v95SetAuthStatus('Gagal memulai V95: '+(e.message||e),true);}
};
// Move the original V94 open/restore buttons out of the normal online workflow.
const v95OpenDbButton=document.getElementById('openDbBtn');if(v95OpenDbButton){v95OpenDbButton.disabled=true;v95OpenDbButton.title='Database V95 dimuat dari Supabase';}
const v95RestoreButton=document.getElementById('restoreBtn');if(v95RestoreButton){v95RestoreButton.disabled=true;v95RestoreButton.title='Pulihkan data cloud melalui Supabase';}
const v95OpenDbCard=v95OpenDbButton?.closest('.card');if(v95OpenDbCard){const p=v95OpenDbCard.querySelector('p');if(p)p.textContent='Database utama V95 dimuat dari Supabase setelah login. Backup SQLite tetap tersedia sebagai salinan lokal, bukan sumber database utama.';}

const v95RenderCustomerPhotosBeforeRelease=v95RenderCustomerPhotos;
v95RenderCustomerPhotos=async function(code){await v95RenderCustomerPhotosBeforeRelease(code);try{await v95RenderIdentityPhotos(code);await v95RenderSurveyForCustomer(code);}catch(e){console.warn('Render dokumen/survey:',e.message||e);}};
const v95BindCustomerPhotosBeforeRelease=v95BindCustomerPhotos;
v95BindCustomerPhotos=function(code){v95BindCustomerPhotosBeforeRelease(code);v95EnsureCustomerSurveyIdentityUI(code);};

// ---------------- V95 RELEASE: Active dashboard, survey history, identity photos, survey ZIP ----------------
const V95_ACTIVE_DIVISIONS = ['AB2','AB3','AB4','SPC BB','AB23'];
const V95_STORE_CATEGORIES = ['LRR','DLM','CHL','PJG'];
let v95DashboardCache = {at:0, value:null};
let v95SurveyWorkbook = null;
let v95SurveyMatrix = [];
let v95SurveyHeaderIndex = 0;
let v95SurveyImportName = '';

function v95Esc(value){return esc(String(value??''));}
function v95FormatNumber(value){return Number(value||0).toLocaleString('id-ID');}
function v95SurveyParseDate(value){
  if(value instanceof Date&&!Number.isNaN(value.getTime()))return value.toISOString().slice(0,10);
  if(typeof value==='number'&&Number.isFinite(value)&&value>15000&&value<90000){return new Date(Date.UTC(1899,11,30)+Math.round(value)*86400000).toISOString().slice(0,10);}
  const raw=String(value??'').trim();if(!raw)return '';
  if(/^\d{5}(?:\.0+)?$/.test(raw)){const n=Number(raw);if(n>15000&&n<90000)return new Date(Date.UTC(1899,11,30)+Math.round(n)*86400000).toISOString().slice(0,10);}
  let m=raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);if(m)return `${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`;
  m=raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);if(m)return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
  m=raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/);if(m){const y=Number(m[3]);return `${y>=70?1900+y:2000+y}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;}
  return '';
}
function v95SurveyExtractCode(value){const raw=String(value??'').trim().replace(/\.0$/,'');const m=raw.match(/\b\d{8}\b/);return m?m[0]:raw;}
function v95SurveyNormalizeHeader(value){return String(value??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[_\-./]+/g,' ').replace(/\s+/g,' ').trim();}
function v95SurveyGuessCodeHeader(value){const x=v95SurveyNormalizeHeader(value);return ['kode customer','kode toko','kd customer','kd cust','customer code','kode pelanggan','kode langganan'].includes(x)||/(kode|kd) (customer|cust|toko|pelanggan|langganan)/.test(x);}
function v95SurveyGuessDateHeader(value){const x=v95SurveyNormalizeHeader(value);return ['tanggal survey','tgl survey','tanggal survei','tgl survei','tanggal kunjungan','tgl kunjungan','survey date','visit date'].includes(x)||/(survey|survei|kunjung|visit).*(tanggal|tgl|date)|(tanggal|tgl|date).*(survey|survei|kunjung|visit)/.test(x);}
async function v95FetchAllSupabaseRows(table,columns,configure){
  const all=[];let from=0;
  for(;;){let q=v95Client.from(table).select(columns);if(configure)q=configure(q);if(table==='customer_photos'||table==='customer_survey_history')q=q.order('id',{ascending:true});q=q.range(from,from+999);const {data,error}=await q;if(error)throw new Error(`${table}: ${error.message}`);if(!data?.length)break;all.push(...data);from+=data.length;if(data.length<1000)break;}
  return all;
}

async function v95RenderActiveDashboard(force=false){
  if(!db||!v95Client||!v95Session)return;
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');
  if(!host||!divHost||!quality)return;
  if(!force&&v95DashboardCache.value&&Date.now()-v95DashboardCache.at<60000){v95PaintActiveDashboard(v95DashboardCache.value);return;}
  host.innerHTML='<div class="muted" style="padding:12px">Menghitung customer aktif…</div>';
  try{
    const activeRows=rows(`SELECT DISTINCT c.customer_code,c.no_identitas,
      upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,
      upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi
      FROM assignments a
      JOIN customers c ON c.customer_code=a.customer_code
      JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
      WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
       AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
       AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
       AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
         OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))`);
    const customers=new Map();
    const depots=new Map();
    const divisions=new Map(V95_ACTIVE_DIVISIONS.map(x=>[x,new Set()]));
    for(const r of activeRows){
      const code=String(r.customer_code);if(!customers.has(code))customers.set(code,String(r.no_identitas||''));
      const depo=String(r.depo||'(kosong)');if(!depots.has(depo))depots.set(depo,new Map(V95_ACTIVE_DIVISIONS.map(x=>[x,new Set()])));
      if(divisions.has(r.divisi)){divisions.get(r.divisi).add(code);depots.get(depo).get(r.divisi).add(code);}
    }
    const [photoRows,surveyRows]=await Promise.all([
      v95FetchAllSupabaseRows('customer_photos','customer_code,photo_type,category,is_latest',q=>q.eq('photo_type','STORE').eq('is_latest',true)),
      v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date')
    ]);
    const photosByCustomer=new Map();
    for(const p of photoRows){if(!photosByCustomer.has(p.customer_code))photosByCustomer.set(p.customer_code,new Set());if(V95_STORE_CATEGORIES.includes(p.category))photosByCustomer.get(p.customer_code).add(p.category);}
    const surveyed=new Set(surveyRows.map(x=>String(x.customer_code)));
    let missingId=0,noPhoto=0,noSurvey=0,noPhotoOrSurvey=0,incomplete=0;
    for(const [code,nik] of customers){
      if(!String(nik).trim()||String(nik).trim()==='0')missingId++;
      const cats=photosByCustomer.get(code)||new Set();
      const hasAny=cats.size>0,hasAll=V95_STORE_CATEGORIES.every(x=>cats.has(x)),hasSurvey=surveyed.has(code);
      if(!hasAny)noPhoto++;
      if(!hasSurvey)noSurvey++;
      if(!hasAny||!hasSurvey)noPhotoOrSurvey++;
      if(!hasAll)incomplete++;
    }
    const depOrder=['2612-CLC','2613-PWK','2443-PWK'];
    const depoRows=[...depots.entries()].sort((a,b)=>{const ia=depOrder.indexOf(a[0]),ib=depOrder.indexOf(b[0]);return (ia<0?99:ia)-(ib<0?99:ib)||a[0].localeCompare(b[0]);}).map(([depo,cols])=>({depo,...Object.fromEntries(V95_ACTIVE_DIVISIONS.map(d=>[d,cols.get(d).size])),total:new Set([...cols.values()].flatMap(s=>[...s])).size}));
    const divRows=V95_ACTIVE_DIVISIONS.map(divisi=>({divisi,total:divisions.get(divisi).size})).filter(x=>x.total>0);
    const payload={depoRows,divRows,totalUnique:customers.size,missingId,noPhoto,noSurvey,noPhotoOrSurvey,incomplete};
    v95DashboardCache={at:Date.now(),value:payload};v95PaintActiveDashboard(payload);
  }catch(e){
    host.innerHTML=`<div class="notice" style="margin:8px">Gagal membuat rekap: ${v95Esc(e.message||e)}</div>`;
    divHost.innerHTML='';quality.querySelectorAll('.metric').forEach(x=>x.textContent='—');
  }
}
function v95PaintActiveDashboard(x){
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
  host.innerHTML=`<table><thead><tr><th>Depo</th><th>AB2</th><th>AB3</th><th>AB4</th><th>SPC BB</th><th>AB23</th><th>Total customer unik</th></tr></thead><tbody>${x.depoRows.map(r=>`<tr><td>${v95Esc(r.depo)}</td>${V95_ACTIVE_DIVISIONS.map(d=>`<td>${v95FormatNumber(r[d])}</td>`).join('')}<td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')||'<tr><td colspan="7">Tidak ada data customer aktif.</td></tr>'}</tbody></table>`;
  divHost.innerHTML=`<table><thead><tr><th>Divisi</th><th>Customer aktif unik</th></tr></thead><tbody>${x.divRows.map(r=>`<tr><td>${v95Esc(r.divisi)}</td><td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')}</tbody></table><div class="notice" style="margin-top:8px"><b>Total single counting seluruh depo/divisi: ${v95FormatNumber(x.totalUnique)} customer.</b> Customer yang muncul pada lebih dari satu divisi hanya dihitung satu kali pada total gabungan.</div>`;
  const metrics=[['Customer aktif unik',x.totalUnique],['No. Identitas kosong',x.missingId],['Belum ada foto toko',x.noPhoto],['Belum disurvei',x.noSurvey],['Belum ada foto ATAU belum disurvei',x.noPhotoOrSurvey],['Foto toko belum lengkap',x.incomplete]];
  quality.innerHTML=metrics.map(([label,n])=>`<div class="card"><div class="kpi-label">${label}</div><div class="metric">${v95FormatNumber(n)}</div></div>`).join('');
  const foot=document.getElementById('v95ActiveDashboardFoot');if(foot)foot.textContent='Aktif = Customer status AKTIF + DA status aktif sesuai Master Sales + HP/Rute 1–6. Divisi AB23 hanya Depo 2443-PWK. Foto dan tanggal survey diambil dari Supabase / Google Drive.';
}
const v95DashboardBeforeRelease=dashboard;
dashboard=function(){v95DashboardBeforeRelease();if(v95Client&&v95Session&&v95CloudReady)v95RenderActiveDashboard().catch(e=>console.warn(e));};

async function v95UpsertSurveyRecord(code,date,source='Input manual',notes='',sourceFile=''){
  const normalized=v95SurveyParseDate(date);if(!normalized)throw new Error('Tanggal survey tidak valid.');
  const record={owner_id:v95Session.user.id,customer_code:String(code),survey_date:normalized,survey_source:source,notes:notes||null,source_file:sourceFile||null,updated_at:new Date().toISOString()};
  const {data,error}=await v95Client.from('customer_survey_history').upsert(record,{onConflict:'owner_id,customer_code,survey_date'}).select('id,customer_code,survey_date,survey_source,notes,created_at,updated_at').single();
  if(error)throw new Error(error.message);return data;
}
async function v95GetSurveyHistory(code){
  const {data,error}=await v95Client.from('customer_survey_history').select('id,customer_code,survey_date,survey_source,notes,created_at,updated_at').eq('customer_code',String(code)).order('survey_date',{ascending:false});
  if(error)throw new Error(error.message);return data||[];
}
async function v95UpdateSurveyRecord(recordId,code,newDate){
  const date=v95SurveyParseDate(newDate);if(!date)return alert('Pilih tanggal survey yang valid.');
  const existing=await v95GetSurveyHistory(code);const collision=existing.find(x=>String(x.survey_date)===date&&String(x.id)!==String(recordId));
  if(collision){
    const {error:deleteError}=await v95Client.from('customer_survey_history').delete().eq('id',recordId).eq('customer_code',String(code));
    if(deleteError){alert('Gagal menggabungkan tanggal survey: '+deleteError.message);return;}
  }else{
    const {error}=await v95Client.from('customer_survey_history').update({survey_date:date,updated_at:new Date().toISOString()}).eq('id',recordId).eq('customer_code',String(code));
    if(error){alert('Gagal mengubah tanggal survey: '+error.message);return;}
  }
  await v95RenderSurveyForCustomer(code);v95DashboardCache.at=0;dashboard();toast('Tanggal survey berhasil diperbarui.');
}
async function v95SaveManualSurveyDate(code){
  const input=document.getElementById('v95ManualSurveyDate');const date=v95SurveyParseDate(input?.value);
  if(!date)return alert('Pilih tanggal survey.');
  try{
    const history=await v95GetSurveyHistory(code);
    if(history.length){await v95UpdateSurveyRecord(history[0].id,code,date);}
    else{await v95UpsertSurveyRecord(code,date,'Input manual','Tanggal survey diisi dari detail customer.');}
    await v95RenderSurveyForCustomer(code);v95DashboardCache.at=0;dashboard();toast('Tanggal terakhir survey tersimpan di Supabase.');
  }catch(e){alert('Gagal menyimpan tanggal survey: '+e.message);}
}
window.v95SaveManualSurveyDate=v95SaveManualSurveyDate;
window.v95UpdateSurveyRecord=v95UpdateSurveyRecord;
async function v95RenderSurveyForCustomer(code){
  const dateInput=document.getElementById('v95ManualSurveyDate'),lastLabel=document.getElementById('v95ManualSurveyStatus'),historyHost=document.getElementById('v95CustomerSurveyHistory');
  if(!dateInput&&!historyHost)return;
  try{
    const records=await v95GetSurveyHistory(code);const latest=records[0];
    if(dateInput)dateInput.value=latest?.survey_date||'';
    if(lastLabel)lastLabel.textContent=latest?`Terakhir disurvey: ${latest.survey_date} · ${latest.survey_source||'Survey'}`:'Belum ada tanggal survey.';
    if(historyHost)historyHost.innerHTML=records.length?records.map(r=>`<div class="v95-survey-history-row"><input type="date" value="${v95Esc(r.survey_date)}" aria-label="Tanggal survey ${v95Esc(r.survey_date)}"><span class="small muted">${v95Esc(r.survey_source||'Survey')}${r.notes?' · '+v95Esc(r.notes):''}</span><button type="button" class="tiny" onclick="v95UpdateSurveyRecord(${Number(r.id)},'${v95Esc(code)}',this.parentElement.querySelector('input').value)">Simpan</button></div>`).join(''):'<span class="muted small">Belum ada riwayat tanggal survey.</span>';
  }catch(e){if(lastLabel)lastLabel.textContent='Gagal memuat tanggal survey: '+e.message;if(historyHost)historyHost.textContent='Riwayat survey belum dapat dimuat: '+e.message;}
}

function v95EnsureCustomerSurveyIdentityUI(code){
  const detail=document.getElementById('detailContent');if(!detail)return;
  const photoPanel=document.getElementById('v95CustomerPhotoPanel');if(!photoPanel)return;
  let surveyPanel=document.getElementById('v95SurveyIdentityPanel');
  if(!surveyPanel){
    photoPanel.insertAdjacentHTML('afterend',`<section class="v95-identity-panel" id="v95SurveyIdentityPanel">
      <div class="sectiontitle"><h3>Tanggal Terakhir Disurvey</h3><span class="pill">Supabase</span></div>
      <div class="v95-manual-survey-row"><input type="date" class="v95-survey-date-field" id="v95ManualSurveyDate"><button type="button" class="primary" id="v95SaveManualSurveyDate">Simpan Tanggal Survey</button><span class="hint" id="v95ManualSurveyStatus">Memuat tanggal survey…</span></div>
      <details class="v95-photo-history" open style="margin-top:10px"><summary>Riwayat Tanggal Survey</summary><div id="v95CustomerSurveyHistory" class="v95-photo-history-list"></div></details>
    </section>`);
    surveyPanel=document.getElementById('v95SurveyIdentityPanel');
  }
  document.getElementById('v95SaveManualSurveyDate').onclick=()=>v95SaveManualSurveyDate(code);
  if(!surveyPanel.dataset.bound){
    surveyPanel.dataset.bound='1';
    surveyPanel.addEventListener('click',e=>{const b=e.target.closest('[data-v95-view]');if(b)v95PreviewDrivePhoto(b.dataset.v95View,b.dataset.v95Name||'Riwayat survey');});
  }
  v95RenderSurveyForCustomer(code).catch(()=>{});
}
async function v95RenderIdentityPhotos(code){
  // Identity thumbnails/history are rendered as two cards inside #v95StorePhotoCards
  // by v95RenderCustomerPhotos, so they stay grouped with LRR/DLM/CHL/PJG.
  return;
}
async function v95UploadIdentityPhoto(code,category,fileOverride=null){
  if(!['KTP','NPWP'].includes(category))throw new Error('Kategori identitas tidak valid.');
  const file=fileOverride;if(!file)throw new Error('Pilih foto '+category+' terlebih dahulu.');
  const token=await v95GetGoogleToken();const folders=await v95EnsureDriveFolders(token);const folderId=folders.store;if(!folderId)throw new Error('Folder Foto Toko belum siap di Google Drive.');
  const customer=rows('SELECT customer_label FROM customers WHERE customer_code=?',[code])[0]||{};const label=v95SafeName(String(customer.customer_label||'').replace(code+'-',''));
  const blob=await v95CompressImage(file),name=`${code}-${label}#${category}.jpg`;
  const {data:previous,error:previousError}=await v95Client.from('customer_photos').select('id').eq('customer_code',code).eq('photo_type','IDENTITY').eq('category',category).eq('is_latest',true);
  if(previousError)throw previousError;
  const oldRows=previous||[];const uploaded=await v95DriveUpload(token,folderId,name,blob);
  try{
    if(oldRows.length){const {error:updateError}=await v95Client.from('customer_photos').update({is_latest:false}).eq('customer_code',code).eq('photo_type','IDENTITY').eq('category',category).eq('is_latest',true);if(updateError)throw updateError;}
    const meta={owner_id:v95Session.user.id,customer_code:code,photo_type:'IDENTITY',category,drive_file_id:uploaded.id,file_name:name,mime_type:'image/jpeg',file_size_bytes:blob.size,captured_at:new Date().toISOString(),notes:null,is_latest:true};
    const {error:insertError}=await v95Client.from('customer_photos').insert(meta);if(insertError)throw insertError;
    v95DriveBlobCache.set(uploaded.id,blob);
  }catch(e){
    try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}
    if(oldRows.length){try{await v95Client.from('customer_photos').update({is_latest:true}).in('id',oldRows.map(x=>x.id));}catch(_){}}
    throw e;
  }
  await v95RenderCustomerPhotos(code);await v95RenderIdentityPhotos(code);return name;
}

// Survey Langganan page: Excel/CSV import and photo ZIP export.
function v95SurveyReadRows(sheetName){if(!v95SurveyWorkbook)return[];const ws=v95SurveyWorkbook.Sheets[sheetName||v95SurveyWorkbook.SheetNames[0]];return ws?XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:false}):[];}
function v95SurveyBuildColumnOptions(){
  const headers=(v95SurveyMatrix[v95SurveyHeaderIndex]||[]).map((v,i)=>String(v||'').trim()||`Kolom ${i+1}`);
  const codeIdx=headers.findIndex(v95SurveyGuessCodeHeader),dateIdx=headers.findIndex(v95SurveyGuessDateHeader);
  const fill=(id,guess)=>{const el=document.getElementById(id);el.innerHTML='<option value="">Pilih kolom</option>'+headers.map((h,i)=>`<option value="${i}">${v95Esc(h)}</option>`).join('');el.disabled=false;el.value=guess>=0?String(guess):'';};
  fill('v95SurveyCodeCol',codeIdx);fill('v95SurveyDateCol',dateIdx);v95SurveyPreviewImport();
}
function v95SurveyPreviewImport(){
  const host=document.getElementById('v95SurveyImportPreview');if(!host)return;
  const codeSel=document.getElementById('v95SurveyCodeCol'),dateSel=document.getElementById('v95SurveyDateCol');
  const ci=codeSel?.value===''?-1:Number(codeSel?.value),di=dateSel?.value===''?-1:Number(dateSel?.value);
  const header=v95SurveyMatrix[v95SurveyHeaderIndex]||[],sample=v95SurveyMatrix.slice(v95SurveyHeaderIndex+1).filter(r=>r.some(v=>String(v??'').trim())).slice(0,5);
  host.innerHTML=`Header baris ${v95SurveyHeaderIndex+1} · ${Math.max(0,v95SurveyMatrix.length-v95SurveyHeaderIndex-1).toLocaleString('id-ID')} baris data<br>Kolom kode: <b>${v95Esc(header[ci]||'belum dipilih')}</b> · tanggal: <b>${v95Esc(header[di]||'belum dipilih')}</b><div class="tablewrap" style="margin-top:8px"><table><thead><tr>${header.slice(0,8).map(x=>`<th>${v95Esc(x)}</th>`).join('')}</tr></thead><tbody>${sample.map(r=>`<tr>${r.slice(0,8).map(x=>`<td>${v95Esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const btn=document.getElementById('v95SurveyImportBtn');if(btn)btn.disabled=!(ci>=0&&di>=0&&ci!==di&&sample.length>0);
}
function v95SurveyDetectHeader(){let best={index:0,score:-1};for(let i=0;i<Math.min(20,v95SurveyMatrix.length);i++){const row=v95SurveyMatrix[i]||[];const c=row.some(v95SurveyGuessCodeHeader),d=row.some(v95SurveyGuessDateHeader);const score=(c?2:0)+(d?2:0);if(score>best.score)best={index:i,score};if(score===4)break;}return best.index;}
async function v95SurveyOnFile(file){
  if(!file)return;
  const ext=(file.name.split('.').pop()||'').toLowerCase();v95SurveyImportName=file.name;
  if(['xlsx','xls'].includes(ext)){v95SurveyWorkbook=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false,raw:false});}
  else{const text=await file.text();v95SurveyWorkbook=XLSX.read(text,{type:'string',raw:false});}
  const sheet=document.getElementById('v95SurveySheet');sheet.innerHTML=v95SurveyWorkbook.SheetNames.map(n=>`<option value="${v95Esc(n)}">${v95Esc(n)}</option>`).join('');sheet.disabled=false;
  v95SurveyMatrix=v95SurveyReadRows(sheet.value);v95SurveyHeaderIndex=v95SurveyDetectHeader();
  const headerSel=document.getElementById('v95SurveyHeaderRow');headerSel.innerHTML=v95SurveyMatrix.slice(0,20).map((r,i)=>`<option value="${i}">Baris ${i+1}</option>`).join('');headerSel.disabled=false;headerSel.value=String(v95SurveyHeaderIndex);v95SurveyBuildColumnOptions();
}
async function v95SurveyImport(){
  if(!v95CloudReady)throw new Error('Login ke Supabase terlebih dahulu.');
  const ci=Number(document.getElementById('v95SurveyCodeCol').value),di=Number(document.getElementById('v95SurveyDateCol').value);if(!(ci>=0&&di>=0&&ci!==di))throw new Error('Pilih kolom kode customer dan tanggal survey.');
  const known=new Set(rows('SELECT customer_code FROM customers').map(x=>String(x.customer_code)));
  const out=new Map();let invalid=0,notFound=0,empty=0;
  for(const row of v95SurveyMatrix.slice(v95SurveyHeaderIndex+1)){
    const code=v95SurveyExtractCode(row[ci]);if(!code){empty++;continue;}const date=v95SurveyParseDate(row[di]);if(!date){invalid++;continue;}if(!known.has(code)){notFound++;continue;}
    const key=code+'|'+date;out.set(key,{owner_id:v95Session.user.id,customer_code:code,survey_date:date,survey_source:'Import web pusat',notes:'Diimpor dari hasil tarikan web pusat',source_file:v95SurveyImportName,updated_at:new Date().toISOString()});
  }
  const records=[...out.values()];if(!records.length)throw new Error(`Tidak ada baris valid. Kosong: ${empty}; tanggal invalid: ${invalid}; kode tidak ditemukan: ${notFound}.`);
  let saved=0;
  for(let i=0;i<records.length;i+=100){const {error}=await v95Client.from('customer_survey_history').upsert(records.slice(i,i+100),{onConflict:'owner_id,customer_code,survey_date'});if(error)throw new Error(`Import berhenti pada batch ${Math.floor(i/100)+1}: ${error.message}`);saved+=Math.min(100,records.length-i);document.getElementById('v95SurveyImportResult').textContent=`Menyimpan ${saved.toLocaleString('id-ID')} / ${records.length.toLocaleString('id-ID')} tanggal survey…`;}
  document.getElementById('v95SurveyImportResult').textContent=`Selesai: ${saved.toLocaleString('id-ID')} tanggal survey. Kosong: ${empty}; tanggal invalid: ${invalid}; kode tidak ditemukan: ${notFound}.`;
  toast(`Import tanggal survey selesai: ${saved.toLocaleString('id-ID')} record.`);await v95SurveyRefreshDates();v95DashboardCache.at=0;dashboard();
}
async function v95SurveyRefreshDates(){
  const select=document.getElementById('v95SurveyExportDate');if(!select)return;
  const rowsSurvey=await v95FetchAllSupabaseRows('customer_survey_history','survey_date');const counts=new Map();rowsSurvey.forEach(r=>{if(r.survey_date)counts.set(r.survey_date,(counts.get(r.survey_date)||0)+1)});
  const prev=select.value;const list=[...counts.entries()].sort((a,b)=>b[0].localeCompare(a[0]));select.innerHTML='<option value="">Pilih tanggal survey</option>'+list.map(([d,n])=>`<option value="${v95Esc(d)}">${v95Esc(d)} · ${v95FormatNumber(n)} record survey</option>`).join('');if(list.some(x=>x[0]===prev))select.value=prev;else select.value=list[0]?.[0]||'';await v95SurveyPreviewExport();
}
async function v95SurveyPreviewExport(){
  const date=document.getElementById('v95SurveyExportDate')?.value||'',summary=document.getElementById('v95SurveyExportSummary'),host=document.getElementById('v95SurveyExportPreview'),button=document.getElementById('v95SurveyExportZip');if(!date){if(summary)summary.textContent='Belum ada tanggal survey yang dipilih.';if(host)host.innerHTML='';if(button)button.disabled=true;return;}
  const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date',q=>q.eq('survey_date',date));const codes=[...new Set(surveys.map(x=>String(x.customer_code)))];
  const photos=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);if(!batch.length)continue;const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);photos.push(...(data||[]));}
  const byCode=new Map();photos.forEach(p=>{if(!byCode.has(p.customer_code))byCode.set(p.customer_code,new Set());byCode.get(p.customer_code).add(p.category)});
  const labelMap=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);const names=rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch);names.forEach(x=>labelMap.set(x.customer_code,x.customer_label));}
  const rowsPreview=codes.slice().sort().map(code=>{const label=String(labelMap.get(code)||code);const display=label.startsWith(code)?label:`${code}-${label}`;const cats=byCode.get(code)||new Set();return {code,display,available:[...cats],missing:V95_STORE_CATEGORIES.filter(c=>!cats.has(c))};});
  summary.innerHTML=`Tanggal <b>${v95Esc(date)}</b> · <b>${v95FormatNumber(codes.length)}</b> customer · ${v95FormatNumber(rowsPreview.filter(x=>!x.missing.length).length)} customer memiliki empat kategori foto lengkap.`;
  host.innerHTML=`<table><thead><tr><th>No</th><th>Customer</th><th>Foto tersedia</th><th>Foto kurang</th></tr></thead><tbody>${rowsPreview.slice(0,100).map((x,i)=>`<tr><td>${i+1}</td><td>${v95Esc(x.display)}</td><td>${v95Esc(x.available.join(', ')||'—')}</td><td>${v95Esc(x.missing.join(', ')||'—')}</td></tr>`).join('')}</tbody></table>${rowsPreview.length>100?`<div class="hint" style="padding:8px">Preview 100 dari ${v95FormatNumber(rowsPreview.length)} customer.</div>`:''}`;
  button.disabled=!codes.length;
}
async function v95SurveyExportZip(){
  const date=document.getElementById('v95SurveyExportDate').value;if(!date)return alert('Pilih tanggal survey.');if(!window.JSZip)return alert('Library ZIP belum termuat. Muat ulang halaman dan periksa koneksi internet.');
  const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date',q=>q.eq('survey_date',date));const codes=[...new Set(surveys.map(x=>String(x.customer_code)))].sort();if(!codes.length)return alert('Tidak ada customer pada tanggal survey ini.');
  const allPhotos=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);allPhotos.push(...(data||[]));}
  const photoMap=new Map();allPhotos.forEach(p=>{if(!photoMap.has(p.customer_code))photoMap.set(p.customer_code,new Map());photoMap.get(p.customer_code).set(p.category,p);});
  const names=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch).forEach(x=>names.set(x.customer_code,x.customer_label));}
  const zip=new JSZip(),folder=zip.folder('Foto Toko'),listLines=[],missingLines=[];let downloaded=0,failed=0;
  async function runLimited(items,limit,task){let next=0;const workers=Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;await task(items[i],i);}});await Promise.all(workers);}
  const jobs=[];
  for(const code of codes){const label=String(names.get(code)||code),display=label.startsWith(code)?label:`${code}-${label}`;listLines.push(display);const itemMap=photoMap.get(code)||new Map();const missing=V95_STORE_CATEGORIES.filter(cat=>!itemMap.has(cat));if(missing.length)missingLines.push(`${display}: kurang ${missing.join(', ')}`);for(const cat of V95_STORE_CATEGORIES){const p=itemMap.get(cat);if(p)jobs.push({code,display,cat,p});}}
  await runLimited(jobs,3,async job=>{try{const blob=await v95DriveDownload(job.p.drive_file_id);const name=job.p.file_name||`${job.display}#${job.cat}.jpg`;folder.file(name,blob);downloaded++;}catch(e){failed++;missingLines.push(`${job.display}: gagal mengunduh ${job.cat} (${e.message})`);}});
  zip.file(`List_Customer_${date}.txt`,listLines.join('\r\n'));
  zip.file(`Rekap_Export_${date}.txt`,[`Tanggal survey: ${date}`,`Jumlah customer: ${codes.length}`,`Jumlah foto berhasil diunduh: ${downloaded}`,`Jumlah foto gagal: ${failed}`,'','Foto kategori belum tersedia / gagal:',...(missingLines.length?missingLines:['Semua foto kategori tersedia.'])].join('\r\n'));
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Survey_Langganan_${date}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);toast(`ZIP selesai: ${v95FormatNumber(codes.length)} customer, ${v95FormatNumber(downloaded)} foto.`);
}
function v95SurveyDownloadTemplate(){const data=[['Kode Customer','Tanggal Survey','Keterangan'],['22112233','2026-12-03','Survey dari web pusat']];const ws=XLSX.utils.aoa_to_sheet(data);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Tanggal Survey');XLSX.writeFile(wb,'Template_Import_Tanggal_Survey.xlsx');}

// Android-friendly Field Survey module. Uses the same active-customer SQL rules,
// customer_photos cloud storage, Drive folder settings, and survey date history as V95.
const V95_FIELD_SURVEY_CATEGORY_OPTIONS = Array.from(new Set(["MT 300", "MT 500", "MT 750", "MT 1jt", "MT 2jt", "Apotek", "Jamu", "Toko Bangunan 1", "Toko Bangunan 2", "Lampu 1", "Lampu 2", "Furniture 1", "Furniture 2", "Perabot", "Elektronik 1", "Elektronik 2", "Konter 1", "Konter 100", "Konter 300", "Foto", "Mainan", "FC 1", "FC 2", "ATK 1", "ATK 2", "Fashion 1", "Fashion 2", "Plastik", "Rombong 1", "Rombong 2", "Trader", "Madura", "Madura 2", "Koperasi", "Warung Sayur", "Warung Kelontong", "Kelontong 100", "Kelontong 200", "Kelontong 300", "Kelontong 500", "Grosir Swalayan 500", "Grosir Swalayan 750", "Grosir Swalayan 1jt", "Grosir Swalayan 5jt", "Grosir Swalayan 10jt", "Grosir Mix 500", "Grosir Mix 750", "Grosir Mix 1jt", "Grosir Mix 2jt", "Grosir Mix 5jt", "Grosir Mix 10jt", "Grosir Makanan 500", "Grosir Makanan 750", "Grosir Makanan 1jt", "Grosir Makanan 2jt", "Grosir Makanan 5jt", "Grosir Minuman 500", "Grosir Minuman 750", "Grosir Minuman 1jt", "Grosir Minuman 2jt", "Grosir Minuman 5jt", "Rumah Makan PR", "Rumah Makan BR", "Rumah Makan MIX", "Tutup"]));
const V95_FIELD_SURVEY_ROAD_OPTIONS = ['Jalan Kaki/Jalan Motor','1 Mobil','2 Mobil'];
const V95_FIELD_SURVEY_LOCATION_OPTIONS = [
 'SPBU','Pemukiman','Apartemen','Perkantoran','Pabrik','Sekolah','Universitas',
 'Tempat Ibadah','Rumah Sakit','Pasar','Mall','Tempat Wisata','Tempat Olahraga',
 'Hotel','Pusat Kuliner','Lokalisasi','Food Court','Airport','Terminal Bus',
 'Pelabuhan','Stasiun Kereta','Rest Area','Pantai'
];
let v95FieldActiveCustomers = [];
let v95FieldSelectedCustomer = null;
let v95FieldSavedSignature = '';
let v95FieldPhotoObjectUrls = [];
let v95FieldPhotoMetadata = [];
let v95FieldMap = null;
let v95FieldMapMarkers = null;
let v95FieldPhoneGps = null;
let v95FieldSurveyGps = null;

function v95FieldLocalToday(){
 const d=new Date(),p=n=>String(n).padStart(2,'0');
 return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
function v95FieldSurveySignature(){
 return JSON.stringify({
  customer:v95FieldSelectedCustomer?.customer_code||'',
  category:document.getElementById('v95FieldStoreCategory')?.value||'',
  road:document.getElementById('v95FieldRoadType')?.value||'',
  location:document.getElementById('v95FieldLocation')?.value||'',
  number:document.getElementById('v95FieldNumberCode')?.value||'',
  date:document.getElementById('v95FieldSurveyDate')?.value||'',
  gps:v95FieldSurveyGps?`${v95FieldSurveyGps.lat},${v95FieldSurveyGps.lon},${v95FieldSurveyGps.capturedAt}`:''
 });
}
function v95FieldSetStatus(text,isError=false){
 const el=document.getElementById('v95FieldSurveySaveStatus');
 if(el){el.textContent=text;el.style.color=isError?'var(--danger,#b42318)':'var(--muted)';}
}
function v95FieldClearPhotoUrls(){
 for(const u of v95FieldPhotoObjectUrls){try{URL.revokeObjectURL(u)}catch(e){}}
 v95FieldPhotoObjectUrls=[];
}
function v95FieldActiveQuery(){
 return rows(`SELECT DISTINCT c.customer_code,c.customer_label,
   upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,
   upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi,
   COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,
   COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,
   COALESCE(c.gps_lat,a.gps_lat) AS gps_lat,
   COALESCE(c.gps_lon,a.gps_lon) AS gps_lon,
   COALESCE(NULLIF(trim(c.gps),''),NULLIF(trim(a.gps),''),'') AS gps
  FROM assignments a
  JOIN customers c ON c.customer_code=a.customer_code
  JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
  WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
   AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
   AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
   AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
     OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))
  ORDER BY c.customer_label COLLATE NOCASE,c.customer_code`);
}
function v95FieldParseCoordinates(lat,lon,gpsText=''){
 const a=Number(lat),b=Number(lon);
 if(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180&&(a!==0||b!==0))return {lat:a,lon:b};
 const raw=String(gpsText||'').trim();if(!raw)return null;
 const pair=raw.match(/(-?\d{1,2}(?:[.,]\d+)?)\s*[,; ]+\s*(-?\d{1,3}(?:[.,]\d+)?)/);
 if(pair){
  const x=Number(pair[1].replace(',','.')),y=Number(pair[2].replace(',','.'));
  if(Math.abs(x)<=90&&Math.abs(y)<=180)return {lat:x,lon:y};
 }
 const hemi=[...raw.matchAll(/([NSEW])\s*(-?\d{1,3}(?:[.,]\d+)?)/gi)];
 if(hemi.length>=2){
  const vals=hemi.slice(0,2).map(m=>({h:m[1].toUpperCase(),v:Number(m[2].replace(',','.'))}));
  const la=vals.find(x=>x.h==='S'||x.h==='N'),lo=vals.find(x=>x.h==='E'||x.h==='W');
  if(la&&lo){const y=Math.abs(la.v)*(la.h==='S'?-1:1),x=Math.abs(lo.v)*(lo.h==='W'?-1:1);if(Math.abs(y)<=90&&Math.abs(x)<=180)return {lat:y,lon:x};}
 }
 return null;
}
function v95FieldBuildUniqueCustomers(){
 const raw=v95FieldActiveQuery(),map=new Map();
 for(const r of raw){
  const code=String(r.customer_code||'').trim();if(!code)continue;
  let x=map.get(code);
  if(!x){
   let label=String(r.customer_label||code).trim();
   label=label.replace(new RegExp('^'+code.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&')+'[-\\s]*','i'),'').trim()||code;
   x={customer_code:code,customer_label:label,depos:new Set(),divisions:new Set(),kecamatans:new Set(),kelurahans:new Set(),lat:null,lon:null};
   map.set(code,x);
  }
  if(r.depo)x.depos.add(String(r.depo).trim());
  if(r.divisi)x.divisions.add(String(r.divisi).trim());
  if(r.kecamatan)x.kecamatans.add(String(r.kecamatan).trim());
  if(r.kelurahan)x.kelurahans.add(String(r.kelurahan).trim());
  if(x.lat===null||x.lon===null){const point=v95FieldParseCoordinates(r.gps_lat,r.gps_lon,r.gps);if(point){x.lat=point.lat;x.lon=point.lon;}}
 }
 return [...map.values()].map(x=>({
  customer_code:x.customer_code,customer_label:x.customer_label,
  depo:[...x.depos].join(', '),divisi:[...x.divisions].join(', '),
  depos:[...x.depos].sort(),divisions:[...x.divisions].sort(),
  kecamatan:[...x.kecamatans].join(', '),kelurahan:[...x.kelurahans].join(', '),
  kecamatans:[...x.kecamatans].sort(),kelurahans:[...x.kelurahans].sort(),
  lat:x.lat,lon:x.lon
 }));
}
async function v95FieldRefreshCustomers(){
 const count=document.getElementById('v95FieldSurveyActiveCount'),info=document.getElementById('v95FieldSurveySearchInfo');
 const results=document.getElementById('v95FieldSurveyCustomerResults');
 if(!db||!v95CloudReady){if(info)info.textContent='Menunggu database Supabase selesai dimuat.';if(results)results.innerHTML='<div class="notice">Database belum siap.</div>';return;}
 if(count)count.textContent='Memuat…';
 if(results)results.innerHTML='<div class="muted small">Mengambil customer aktif dari database…</div>';
 try{
  v95FieldActiveCustomers=v95FieldBuildUniqueCustomers();
  v95FieldPopulateFilters();
  if(count)count.textContent=v95FormatNumber(v95FieldActiveCustomers.length);
  if(info)info.textContent=`Daftar terbaru dari database: status customer Aktif · DA Aktif di Master Sales · HP/Rute 1–6 · ${v95FormatNumber(v95FieldActiveCustomers.length)} kode customer unik.`;
  v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
 }catch(e){
  if(count)count.textContent='—';
  if(info)info.textContent='Gagal membaca daftar customer aktif: '+(e.message||e);
  if(results)results.innerHTML=`<div class="notice">Gagal mengambil customer: ${v95Esc(e.message||e)}</div>`;
 }
}
function v95FieldSelectedFilterValues(){
 return {depo:document.getElementById('v95FieldFilterDepo')?.value||'',kecamatan:document.getElementById('v95FieldFilterKecamatan')?.value||'',kelurahan:document.getElementById('v95FieldFilterKelurahan')?.value||''};
}
function v95FieldFillOneFilter(id,values,placeholder){
 const el=document.getElementById(id);if(!el)return;
 const previous=el.value,clean=[...new Set(values.filter(Boolean).map(x=>String(x).trim()))].sort((a,b)=>a.localeCompare(b,'id'));
 el.innerHTML=`<option value="">${placeholder}</option>`+clean.map(x=>`<option value="${v95Esc(x)}">${v95Esc(x)}</option>`).join('');
 if(clean.includes(previous))el.value=previous;
}
function v95FieldPopulateFilters(){
 v95FieldFillOneFilter('v95FieldFilterDepo',v95FieldActiveCustomers.flatMap(x=>x.depos||[]),'Semua Depo');
 v95FieldFillOneFilter('v95FieldFilterKecamatan',v95FieldActiveCustomers.flatMap(x=>x.kecamatans||[]),'Semua Kecamatan');
 v95FieldFillOneFilter('v95FieldFilterKelurahan',v95FieldActiveCustomers.flatMap(x=>x.kelurahans||[]),'Semua Kelurahan');
}
function v95FieldHaversineKm(a,b){
 const rad=x=>x*Math.PI/180,dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon);
 const q=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(q),Math.sqrt(1-q));
}
function v95FieldFilteredCustomers(searchText=''){
 const q=String(searchText||'').trim().toLowerCase(),f=v95FieldSelectedFilterValues();
 let list=v95FieldActiveCustomers.filter(x=>
  (!q||[x.customer_code,x.customer_label,x.depo,x.divisi,x.kecamatan,x.kelurahan].some(v=>String(v||'').toLowerCase().includes(q)))&&
  (!f.depo||(x.depos||[]).includes(f.depo))&&
  (!f.kecamatan||(x.kecamatans||[]).includes(f.kecamatan))&&
  (!f.kelurahan||(x.kelurahans||[]).includes(f.kelurahan))
 );
 if(v95FieldPhoneGps)list=list.map(x=>({...x,distanceKm:x.lat===null?null:v95FieldHaversineKm(v95FieldPhoneGps,{lat:x.lat,lon:x.lon})})).sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
 return list;
}
function v95FieldRenderCustomerResults(searchText=''){
 const host=document.getElementById('v95FieldSurveyCustomerResults');if(!host)return;
 const list=v95FieldFilteredCustomers(searchText),shown=list.slice(0,40);
 host.innerHTML=shown.length?shown.map(x=>`<button type="button" class="v95-field-customer-choice" data-v95-field-customer="${v95Esc(x.customer_code)}">
  <b>${v95Esc(x.customer_code)} · ${v95Esc(x.customer_label)}</b>
  <span>${v95Esc(x.depo||'-')} · ${v95Esc(x.divisi||'-')}</span>
  <span class="v95-field-area">${v95Esc(x.kecamatan||'-')} · ${v95Esc(x.kelurahan||'-')}</span>
  ${x.distanceKm!==undefined&&x.distanceKm!==null?`<span class="v95-field-distance">${x.distanceKm.toFixed(2)} km dari GPS HP</span>`:''}
 </button>`).join(''):`<div class="notice">${String(searchText||'').trim()||Object.values(v95FieldSelectedFilterValues()).some(Boolean)?'Customer tidak ditemukan sesuai pencarian/filter.':'Tidak ada customer aktif.'}</div>`;
 if(list.length>40)host.innerHTML+=`<div class="hint" style="grid-column:1/-1">Menampilkan 40 dari ${v95FormatNumber(list.length)} hasil. Persempit filter atau pencarian.</div>`;
 const info=document.getElementById('v95FieldSurveySearchInfo');
 if(info)info.textContent=`${v95FormatNumber(list.length)} customer cocok dari ${v95FormatNumber(v95FieldActiveCustomers.length)} customer aktif unik.${v95FieldPhoneGps?' Diurutkan berdasarkan jarak GPS HP.':''}`;
 v95FieldRenderMap();
}
function v95FieldEnsureMap(){
 if(v95FieldMap)return true;if(!window.L)return false;
 const host=document.getElementById('v95FieldSurveyMap');if(!host)return false;
 v95FieldMap=L.map(host,{preferCanvas:true,zoomControl:true}).setView([-7.45,109.25],10);
 const primary=L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',{subdomains:'abc',maxZoom:20,attribution:'© OpenStreetMap contributors'}).addTo(v95FieldMap);
 let fallback=false;
 primary.on('tileerror',()=>{if(fallback)return;fallback=true;if(v95FieldMap.hasLayer(primary))v95FieldMap.removeLayer(primary);L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png',{maxZoom:20,attribution:'© OpenStreetMap contributors'}).addTo(v95FieldMap);});
 v95FieldMapMarkers=L.layerGroup().addTo(v95FieldMap);return true;
}
function v95FieldRenderMap(){
 const wrap=document.getElementById('v95FieldSurveyMapWrap');if(!wrap||wrap.hidden||!v95FieldEnsureMap())return;
 v95FieldMapMarkers.clearLayers();
 const list=v95FieldFilteredCustomers(document.getElementById('v95FieldSurveySearch')?.value||''),points=list.filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)),bounds=[];
 for(const x of points){
  const marker=L.circleMarker([x.lat,x.lon],{radius:5,color:'#2457d6',weight:1,fillColor:'#4385ff',fillOpacity:.78}).bindPopup(`<b>${v95Esc(x.customer_code)} · ${v95Esc(x.customer_label)}</b><br>${v95Esc(x.depo||'-')}<br>${v95Esc(x.kecamatan||'-')} · ${v95Esc(x.kelurahan||'-')}<br><button type="button" onclick="v95FieldChooseCustomer('${v95Esc(x.customer_code)}')">Pilih customer</button>`);
  v95FieldMapMarkers.addLayer(marker);bounds.push([x.lat,x.lon]);
 }
 if(v95FieldPhoneGps){v95FieldMapMarkers.addLayer(L.circleMarker([v95FieldPhoneGps.lat,v95FieldPhoneGps.lon],{radius:9,color:'#1463ff',fillColor:'#3d8bff',fillOpacity:.9,weight:3}).bindPopup('Lokasi GPS HP'));bounds.push([v95FieldPhoneGps.lat,v95FieldPhoneGps.lon]);}
 const info=document.getElementById('v95FieldSurveyMapInfo');
 if(info)info.textContent=`${points.length.toLocaleString('id-ID')} titik toko tersedia dari ${list.length.toLocaleString('id-ID')} customer hasil filter. ${list.length-points.length?`${(list.length-points.length).toLocaleString('id-ID')} toko belum mempunyai koordinat.`:''}`;
 if(bounds.length){if(bounds.length===1)v95FieldMap.setView(bounds[0],15);else v95FieldMap.fitBounds(bounds,{padding:[20,20],maxZoom:14});}
 else v95FieldMap.setView([-7.45,109.25],10);
 setTimeout(()=>v95FieldMap.invalidateSize(true),80);
}
function v95FieldToggleMap(){
 const wrap=document.getElementById('v95FieldSurveyMapWrap'),button=document.getElementById('v95FieldToggleMap');if(!wrap)return;
 wrap.hidden=!wrap.hidden;if(button)button.textContent=wrap.hidden?'⌖ Tampilkan Peta Titik Toko':'⌖ Sembunyikan Peta Titik Toko';
 if(!wrap.hidden){v95FieldRenderMap();setTimeout(()=>v95FieldMap?.invalidateSize(true),120);}
}
function v95FieldCaptureGps(target='survey'){
 const status=document.getElementById(target==='survey'?'v95FieldSurveyGpsStatus':'v95FieldNearbyStatus');
 if(!navigator.geolocation){if(status)status.textContent='Browser ini tidak menyediakan GPS/geolocation.';return;}
 if(status)status.textContent='Mengambil koordinat GPS… Izinkan akses lokasi jika diminta.';
 navigator.geolocation.getCurrentPosition(pos=>{
  const point={lat:Number(pos.coords.latitude),lon:Number(pos.coords.longitude),accuracy:Number(pos.coords.accuracy||0),capturedAt:new Date().toISOString()};
  if(target==='survey'){
   v95FieldSurveyGps=point;v95FieldPhoneGps=point;
   if(status)status.textContent=`GPS survey: ${point.lat.toFixed(6)}, ${point.lon.toFixed(6)} · akurasi ±${Math.round(point.accuracy)} m`;
   v95FieldUpdateFormDirty();
  }else{
   v95FieldPhoneGps=point;
   if(status)status.textContent=`GPS aktif: ${point.lat.toFixed(6)}, ${point.lon.toFixed(6)} · akurasi ±${Math.round(point.accuracy)} m. Diurutkan dari toko terdekat.`;
   v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
  }
  v95FieldRenderMap();
 },err=>{
  const reasons={1:'Izin lokasi ditolak. Aktifkan izin lokasi untuk CustomerStudio pada pengaturan Chrome.',2:'GPS tidak dapat menentukan lokasi. Pastikan layanan lokasi HP aktif.',3:'Waktu pengambilan GPS habis. Coba di area terbuka.'};
  if(status)status.textContent=reasons[err.code]||('GPS gagal: '+err.message);
 },{enableHighAccuracy:true,timeout:20000,maximumAge:5000});
}
function v95FieldSetPhotoCardsEnabled(enabled){
 document.querySelectorAll('#v95FieldSurveyPhotoCards [data-v95-field-photo-trigger]').forEach(b=>b.disabled=!enabled);
 const note=document.getElementById('v95FieldSurveyPhotoStatus');
 if(note)note.textContent=enabled?'Data survey sudah tersimpan. Foto dapat diunggah satu per satu.':'Simpan data survey terlebih dahulu sebelum mengunggah foto.';
}
async function v95FieldChooseCustomer(code){
 const selected=v95FieldActiveCustomers.find(x=>x.customer_code===String(code));
 if(!selected)return;
 v95FieldSelectedCustomer=selected;
 v95FieldSavedSignature='';
 v95FieldSurveyGps=null;
 const gpsStatusOnSelect=document.getElementById('v95FieldSurveyGpsStatus');if(gpsStatusOnSelect)gpsStatusOnSelect.textContent='Belum diambil. Gunakan GPS HP Android saat berada di lokasi toko.';
 const search=document.getElementById('v95FieldSurveySearch');
 const suggestions=document.getElementById('v95FieldSurveyCustomerResults');
 if(search)search.value=`${selected.customer_code} - ${selected.customer_label}`;
 if(suggestions)suggestions.innerHTML='';
 const badge=document.getElementById('v95FieldSurveySelected');
 if(badge){badge.hidden=false;badge.innerHTML=`<b>${v95Esc(selected.customer_code)} · ${v95Esc(selected.customer_label)}</b><span>${v95Esc(selected.depo||'-')} · ${v95Esc(selected.divisi||'-')}</span><span>${v95Esc(selected.kecamatan||'-')} · ${v95Esc(selected.kelurahan||'-')}</span>${selected.lat!==null&&selected.lon!==null?`<span>GPS toko: ${selected.lat.toFixed(6)}, ${selected.lon.toFixed(6)}</span>`:'<span>Koordinat toko belum tersedia pada database.</span>'}`;}
 const form=document.getElementById('v95FieldSurveyFormPanel'),photos=document.getElementById('v95FieldSurveyPhotosPanel');
 if(form)form.hidden=false;if(photos)photos.hidden=false;
 document.getElementById('v95FieldStoreCategory').value='';
 document.getElementById('v95FieldRoadType').value='';
 document.getElementById('v95FieldLocation').value='';
 document.getElementById('v95FieldNumberCode').value='';
 document.getElementById('v95FieldSurveyDate').value=v95FieldLocalToday();
 v95FieldSetStatus('Isi data survey, lalu simpan sebelum mengunggah foto.');
 v95FieldSetPhotoCardsEnabled(false);
 v95FieldRenderPhotoCardShell();
 v95FieldClearPhotoUrls();
 // Request/refresh the Drive token synchronously from this customer-selection click.
 // If the browser requires consent, the popup is opened while user activation is valid.
 let tokenPromise=null;
 if(!v95GoogleTokenIsValid()){
  try{tokenPromise=v95RequestGoogleTokenFromGesture();}
  catch(e){console.warn('Permintaan izin Drive:',e.message||e);}
 }
 await v95FieldLoadTodayEntry();
 if(tokenPromise){
  try{await tokenPromise;}catch(e){v95FieldSetStatus('Foto Drive belum dapat ditampilkan. Klik tombol Upload saat akan mengunggah foto.');}
 }
 await v95FieldRenderPhotos();
}
async function v95FieldLoadTodayEntry(){
 if(!v95FieldSelectedCustomer)return;
 const date=document.getElementById('v95FieldSurveyDate').value;
 try{
  const {data,error}=await v95Client.from('customer_survey_entries').select('*')
   .eq('customer_code',v95FieldSelectedCustomer.customer_code).eq('survey_date',date).maybeSingle();
  if(error)throw error;
  if(data){
   document.getElementById('v95FieldStoreCategory').value=data.store_category||'';
   document.getElementById('v95FieldRoadType').value=data.road_type||'';
   document.getElementById('v95FieldLocation').value=data.location_type||'';
   document.getElementById('v95FieldNumberCode').value=String(data.number_code||'');
   if(data.survey_lat!==null&&data.survey_lat!==undefined&&data.survey_lon!==null&&data.survey_lon!==undefined){
    v95FieldSurveyGps={lat:Number(data.survey_lat),lon:Number(data.survey_lon),accuracy:Number(data.gps_accuracy_m||0),capturedAt:data.gps_captured_at||data.updated_at};
    const gpsStatus=document.getElementById('v95FieldSurveyGpsStatus');if(gpsStatus)gpsStatus.textContent=`GPS survey tersimpan: ${v95FieldSurveyGps.lat.toFixed(6)}, ${v95FieldSurveyGps.lon.toFixed(6)} · akurasi ±${Math.round(v95FieldSurveyGps.accuracy)} m`;
   }
   v95FieldSavedSignature=v95FieldSurveySignature();
   v95FieldSetStatus('Data survey tanggal ini sudah tersimpan. Kamu bisa memperbarui atau melanjutkan upload foto.');
   v95FieldSetPhotoCardsEnabled(true);
  }
 }catch(e){
  v95FieldSetStatus('Belum dapat memuat data survey hari ini: '+(e.message||e),true);
 }
}
function v95FieldValidateSurvey(){
 const category=document.getElementById('v95FieldStoreCategory').value;
 const road=document.getElementById('v95FieldRoadType').value;
 const location=document.getElementById('v95FieldLocation').value;
 const number=document.getElementById('v95FieldNumberCode').value;
 const date=v95SurveyParseDate(document.getElementById('v95FieldSurveyDate').value);
 if(!v95FieldSelectedCustomer)throw new Error('Pilih customer aktif terlebih dahulu.');
 if(!V95_FIELD_SURVEY_CATEGORY_OPTIONS.includes(category))throw new Error('Pilih kategori toko.');
 if(!V95_FIELD_SURVEY_ROAD_OPTIONS.includes(road))throw new Error('Pilih tipe jalan.');
 if(!V95_FIELD_SURVEY_LOCATION_OPTIONS.includes(location))throw new Error('Pilih lokasi.');
 if(!/^[0-9]{6}$/.test(number))throw new Error('Input angka harus tepat 6 digit. Angka 0 di depan tetap diperbolehkan.');
 if(!date)throw new Error('Tanggal survey tidak valid.');
 return {
  customer_code:v95FieldSelectedCustomer.customer_code,survey_date:date,
  store_category:category,road_type:road,location_type:location,number_code:number,
  survey_lat:v95FieldSurveyGps?.lat??null,survey_lon:v95FieldSurveyGps?.lon??null,
  gps_accuracy_m:v95FieldSurveyGps?.accuracy??null,gps_captured_at:v95FieldSurveyGps?.capturedAt??null
 };
}
async function v95FieldSaveSurvey(){
 const button=document.getElementById('v95FieldSurveySave');
 try{
  if(!v95CloudReady||!v95Session||!v95Client)throw new Error('Koneksi Supabase belum siap. Login kembali.');
  const data=v95FieldValidateSurvey();
  button.disabled=true;button.textContent='Menyimpan…';
  const record={owner_id:v95Session.user.id,...data,updated_at:new Date().toISOString()};
  const {error}=await v95Client.from('customer_survey_entries').upsert(record,{onConflict:'owner_id,customer_code,survey_date'});
  if(error)throw new Error('Penyimpanan data survey gagal: '+error.message);
  const gpsNote=data.survey_lat!==null?`; GPS: ${data.survey_lat},${data.survey_lon}`:'';
  const note=`Kategori toko: ${data.store_category}; Tipe jalan: ${data.road_type}; Lokasi: ${data.location_type}; Angka: ${data.number_code}${gpsNote}`;
  await v95UpsertSurveyRecord(data.customer_code,data.survey_date,'Input Survey Android',note,'');
  v95FieldSavedSignature=v95FieldSurveySignature();
  v95FieldSetPhotoCardsEnabled(true);
  v95FieldSetStatus(`Survey tersimpan di Supabase · ${data.survey_date}. Foto dapat diunggah sekarang.`);
  v95DashboardCache.at=0;
  toast('Data survey tersimpan.');
 }catch(e){v95FieldSetStatus(e.message||String(e),true);alert(e.message||String(e));}
 finally{if(button){button.disabled=false;button.textContent='Simpan Data Survey';}}
}
function v95FieldRenderPhotoCardShell(){
 const host=document.getElementById('v95FieldSurveyPhotoCards');if(!host)return;
 const categories=[['LRR','Tampak Luar','STORE'],['DLM','Tampak Dalam','STORE'],['CHL','Chiller / Frozen','STORE'],['PJG','Pajangan','STORE'],['KTP','KTP','IDENTITY'],['NPWP','NPWP','IDENTITY']];
 host.innerHTML=categories.map(([cat,label,type])=>`<article class="v95-field-photo-card">
   <div class="v95-field-photo-thumb" id="v95FieldThumbWrap_${cat}"><span id="v95FieldThumbText_${cat}">Pilih customer untuk memuat foto</span><img id="v95FieldThumb_${cat}" alt="${label}" style="display:none"></div>
   <b>${label} · #${cat}</b>
   <small id="v95FieldPhotoName_${cat}">Belum diunggah</small>
   <input type="file" accept="image/*" capture="environment" id="v95FieldFile_${cat}" data-v95-field-file="${cat}" data-v95-field-type="${type}">
   <button type="button" class="primary v95-field-upload" data-v95-field-photo-trigger="${cat}" disabled>＋ ${type==='IDENTITY'?'Upload '+cat:'Upload / Kamera'}</button>
   <span class="v95-field-photo-state" id="v95FieldPhotoState_${cat}"></span>
  </article>`).join('');
}
async function v95FieldRenderPhotos(){
 if(!v95FieldSelectedCustomer)return;
 const code=v95FieldSelectedCustomer.customer_code;
 v95FieldClearPhotoUrls();
 try{
  const {data,error}=await v95Client.from('customer_photos').select('*').eq('customer_code',code).order('captured_at',{ascending:false});
  if(error)throw error;
  v95FieldPhotoMetadata=data||[];
  const cats=[['LRR','STORE'],['DLM','STORE'],['CHL','STORE'],['PJG','STORE'],['KTP','IDENTITY'],['NPWP','IDENTITY']];
  await Promise.all(cats.map(async([cat,type])=>{
   const latest=v95FieldPhotoMetadata.find(x=>x.photo_type===type&&x.category===cat&&x.is_latest)
     ||v95FieldPhotoMetadata.find(x=>x.photo_type===type&&x.category===cat);
   const img=document.getElementById(`v95FieldThumb_${cat}`),text=document.getElementById(`v95FieldThumbText_${cat}`),name=document.getElementById(`v95FieldPhotoName_${cat}`);
   if(!img||!text||!name)return;
   if(!latest){img.style.display='none';text.style.display='flex';text.textContent='Belum ada foto';name.textContent='Belum diunggah';return;}
   name.textContent=latest.file_name||'Foto tersimpan';
   if(!v95GoogleTokenIsValid()){text.style.display='flex';text.textContent='Izin Google Drive diperlukan untuk menampilkan foto';return;}
   try{
    const blob=v95DriveBlobCache.get(latest.drive_file_id)||await v95DriveDownload(latest.drive_file_id);
    v95DriveBlobCache.set(latest.drive_file_id,blob);
    const url=URL.createObjectURL(blob);v95FieldPhotoObjectUrls.push(url);
    img.onload=()=>{img.style.display='block';text.style.display='none';};
    img.onerror=()=>{img.style.display='none';text.style.display='flex';text.textContent='Preview gagal ditampilkan';};
    img.src=url;
   }catch(e){text.style.display='flex';text.textContent='Gagal memuat foto';}
  }));
 }catch(e){
  const host=document.getElementById('v95FieldSurveyPhotoCards');
  if(host)host.insertAdjacentHTML('afterbegin',`<div class="notice" style="grid-column:1/-1">Gagal membaca metadata foto: ${v95Esc(e.message||e)}</div>`);
 }
}
function v95FieldUpdateFormDirty(){
 if(!v95FieldSelectedCustomer)return;
 const same=v95FieldSavedSignature&&v95FieldSavedSignature===v95FieldSurveySignature();
 v95FieldSetPhotoCardsEnabled(!!same);
 if(v95FieldSavedSignature&&!same)v95FieldSetStatus('Ada perubahan yang belum disimpan. Simpan ulang sebelum upload foto.');
}
function v95FieldBind(){
 const el=id=>document.getElementById(id);if(!el('v95FieldSurveySearch'))return;
 el('v95FieldStoreCategory').innerHTML='<option value="">Pilih kategori toko</option>'+V95_FIELD_SURVEY_CATEGORY_OPTIONS.map(x=>`<option value="${v95Esc(x)}">${v95Esc(x)}</option>`).join('');
 el('v95FieldSurveySearch').addEventListener('input',e=>v95FieldRenderCustomerResults(e.target.value));
 ['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan'].forEach(id=>el(id).addEventListener('change',()=>v95FieldRenderCustomerResults(el('v95FieldSurveySearch').value)));
 el('v95FieldToggleMap').addEventListener('click',v95FieldToggleMap);
 el('v95FieldUseGpsForNearby').addEventListener('click',()=>v95FieldCaptureGps('nearby'));
 el('v95FieldCaptureSurveyGps').addEventListener('click',()=>v95FieldCaptureGps('survey'));
 el('v95FieldSurveyCustomerResults').addEventListener('click',e=>{
  const b=e.target.closest('[data-v95-field-customer]');if(b)v95FieldChooseCustomer(b.dataset.v95FieldCustomer).catch(err=>alert(err.message));
 });
 el('v95FieldSurveyRefreshCustomers').addEventListener('click',()=>v95FieldRefreshCustomers().catch(e=>alert(e.message)));
 el('v95FieldSurveySave').addEventListener('click',()=>v95FieldSaveSurvey());
 ['v95FieldStoreCategory','v95FieldRoadType','v95FieldLocation','v95FieldNumberCode','v95FieldSurveyDate'].forEach(id=>{
  el(id).addEventListener('input',v95FieldUpdateFormDirty);el(id).addEventListener('change',v95FieldUpdateFormDirty);
 });
 el('v95FieldNumberCode').addEventListener('input',e=>{e.target.value=e.target.value.replace(/[^0-9]/g,'').slice(0,6);});
 const cards=el('v95FieldSurveyPhotoCards');
 cards.addEventListener('click',e=>{
  const b=e.target.closest('[data-v95-field-photo-trigger]');if(!b)return;
  if(!v95FieldSelectedCustomer)return;
  if(v95FieldSavedSignature!==v95FieldSurveySignature())return alert('Simpan data survey terlebih dahulu.');
  const cat=b.dataset.v95FieldPhotoTrigger,input=el('v95FieldFile_'+cat),state=el('v95FieldPhotoState_'+cat);
  if(!input)return;
  if(v95GoogleTokenIsValid()){input.click();return;}
  if(state)state.textContent='Meminta izin Google Drive…';
  v95RequestGoogleTokenFromGesture().then(()=>{
   if(state)state.textContent='Izin siap. Tekan tombol upload sekali lagi untuk memilih foto.';
   v95FieldRenderPhotos().catch(()=>{});
  }).catch(err=>{
   if(state)state.textContent='Izin gagal: '+(err.message||err);
   alert('Google Drive belum mendapat izin: '+(err.message||err));
  });
 });
 cards.addEventListener('change',async e=>{
  const input=e.target.closest('[data-v95-field-file]');if(!input||!input.files?.[0])return;
  const cat=input.dataset.v95FieldFile,type=input.dataset.v95FieldType;
  const b=cards.querySelector(`[data-v95-field-photo-trigger="${cat}"]`),state=el('v95FieldPhotoState_'+cat);
  if(b)b.disabled=true;if(state)state.textContent='Mengunggah…';
  try{
   if(type==='STORE')await v95UploadPhoto(v95FieldSelectedCustomer.customer_code,'STORE',cat,input.files[0]);
   else await v95UploadIdentityPhoto(v95FieldSelectedCustomer.customer_code,cat,input.files[0]);
   if(state)state.textContent='Upload berhasil.';
   await v95FieldRenderPhotos();
   toast(`Foto ${cat} berhasil diunggah dan terhubung ke Data Customer.`);
  }catch(err){
   if(state)state.textContent='Gagal: '+(err.message||err);
   alert(`Upload ${cat} gagal: `+(err.message||err));
  }finally{if(b)b.disabled=false;input.value='';}
 });
}
function v95FieldOpenPage(){
 if(!v95CloudReady||!db){
  const count=document.getElementById('v95FieldSurveyActiveCount');if(count)count.textContent='—';
  const info=document.getElementById('v95FieldSurveySearchInfo');if(info)info.textContent='Menunggu database Supabase selesai dimuat.';
  return;
 }
 // Re-read the current SQLite cache each time this page opens; the list is never a hard-coded 6,149.
 v95FieldRefreshCustomers().catch(e=>console.warn('Refresh customer survey:',e));
}

function v95BindSurveyModule(){
  const el=id=>document.getElementById(id);if(!el('v95SurveyImportFile'))return;
  el('v95SurveyImportFile').addEventListener('change',e=>{const file=e.target.files?.[0];if(file)v95SurveyOnFile(file).catch(err=>alert('Gagal membaca file: '+err.message));});
  el('v95SurveySheet').addEventListener('change',()=>{v95SurveyMatrix=v95SurveyReadRows(el('v95SurveySheet').value);v95SurveyHeaderIndex=v95SurveyDetectHeader();el('v95SurveyHeaderRow').value=String(v95SurveyHeaderIndex);v95SurveyBuildColumnOptions();});
  el('v95SurveyHeaderRow').addEventListener('change',()=>{v95SurveyHeaderIndex=Number(el('v95SurveyHeaderRow').value)||0;v95SurveyBuildColumnOptions();});
  ['v95SurveyCodeCol','v95SurveyDateCol'].forEach(id=>el(id).addEventListener('change',v95SurveyPreviewImport));
  el('v95SurveyImportBtn').addEventListener('click',()=>v95SurveyImport().catch(e=>alert('Import gagal: '+e.message)));
  el('v95SurveyTemplateBtn').addEventListener('click',v95SurveyDownloadTemplate);
  el('v95SurveyClearBtn').addEventListener('click',()=>{el('v95SurveyImportFile').value='';el('v95SurveyImportPreview').textContent='Belum ada file dipilih.';el('v95SurveyImportResult').textContent='';el('v95SurveyImportBtn').disabled=true;v95SurveyMatrix=[];v95SurveyWorkbook=null;});
  el('v95SurveyRefreshDates').addEventListener('click',()=>v95SurveyRefreshDates().catch(e=>alert(e.message)));
  el('v95SurveyExportDate').addEventListener('change',()=>v95SurveyPreviewExport().catch(e=>alert(e.message)));
  el('v95SurveyExportZip').addEventListener('click',()=>v95SurveyExportZip().catch(e=>alert('Export ZIP gagal: '+e.message)));
}
const v95SetPageBeforeRelease=setPage;
setPage=function(p){
 v95SetPageBeforeRelease(p);
 if(p==='surveyLangganan'){
  document.getElementById('pageTitle').textContent='Survey Langganan';
  document.getElementById('pageTitle').nextElementSibling.textContent='Import tanggal survey dari web pusat dan export foto toko berdasarkan tanggal.';
  if(v95CloudReady)v95SurveyRefreshDates().catch(e=>console.warn(e));
 }
 if(p==='inputSurveyPage'){
  document.getElementById('pageTitle').textContent='Input Survey';
  document.getElementById('pageTitle').nextElementSibling.textContent='Aplikasi survey customer aktif · tampilan Android / mobile.';
  v95FieldOpenPage();
 }
};
v95BindSurveyModule();
v95FieldBind();


/* V96 performance, dashboard and linked-filter layer */
/* CustomerStudio V96 performance layer.
   Cache-first SQLite + Supabase delta sync, fast active dashboard and linked area filters.
   Loaded by v95-integration.js after V95 declarations but before init().
*/
(function(){
'use strict';

const V96_TABLES = V95_TABLES;
let v96DeltaPromise = null;
let v96DeltaEnabled = false;
let v96PollTimer = null;
let v96DashboardAt = 0;
let v96DashboardValue = null;
let v96ApplyingRemote = false;
const v96BaseAutoPersistSchedule = v95ScheduleAutoPersist;
v95ScheduleAutoPersist = function(statement){ if(v96ApplyingRemote)return; return v96BaseAutoPersistSchedule(statement); };
const V96_FILTER_GROUPS = {
  customer: {
    ids:['fDepo','fDiv','fTeam','fDA','fKec','fKel','fDACover','fHp','fMinggu'],
    cols:{fDepo:'a.depo',fDiv:'a.divisi',fTeam:'a.team',fDA:'a.da_code',fKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",fKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",fDACover:'a.da_code',fHp:'a.hp',fMinggu:'a.minggu'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  map: {
    ids:['mapDepo','mapDiv','mapDA','mapKec','mapKel','mapDACover','mapHp','mapMinggu'],
    cols:{mapDepo:"COALESCE(NULLIF(trim(s.depo),''),a.depo)",mapDiv:"COALESCE(NULLIF(trim(s.divisi),''),a.divisi)",mapDA:'a.da_code',mapKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",mapKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",mapDACover:'a.da_code',mapHp:'a.hp',mapMinggu:'a.minggu'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  maps: {
    ids:['mmDepo','mmDiv','mmDA','mmKec','mmKel','mmDACover','mmHp','mmMinggu'],
    cols:{mmDepo:'a.depo',mmDiv:'a.divisi',mmDA:'a.da_code',mmKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",mmKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",mmDACover:'a.da_code',mmHp:'a.hp',mmMinggu:'a.minggu'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  route: {
    ids:['rrDepo','rrDiv','rrTeam','rrDA','rrKec','rrKel','rrDACover'],
    cols:{rrDepo:"COALESCE(NULLIF(trim(s.depo),''),a.depo)",rrDiv:"COALESCE(NULLIF(trim(s.divisi),''),a.divisi)",rrTeam:"COALESCE(NULLIF(trim(s.team),''),a.team)",rrDA:'a.da_code',rrKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",rrKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",rrDACover:'a.da_code'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  sales: {
    ids:['salesDepo','salesDiv','salesDA','salesKec','salesKel','salesDACover'],
    cols:{salesDepo:'s.depo',salesDiv:'s.divisi',salesDA:'s.da_code',salesKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",salesKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",salesDACover:'s.da_code'},
    base:'sales s JOIN assignments a ON upper(trim(a.da_code))=upper(trim(s.da_code)) JOIN customers c ON c.customer_code=a.customer_code'
  },
  cover: {
    ids:['coverDepo','coverKec','coverDA'],
    cols:{coverDepo:'depo',coverKec:'kecamatan',coverDA:'da_code'},
    base:'area_cover ac'
  },
  lpd: {
    ids:['lpdFilterDepo','lpdFilterDiv','lpdFilterDA','lpdFilterDAAsal','lpdFilterKec','lpdFilterKel','lpdFilterDACover'],
    cols:{lpdFilterDepo:'source_depot',lpdFilterDiv:'divisi',lpdFilterDA:'kd_da',lpdFilterDAAsal:'da_asal',lpdFilterKec:'kecamatan',lpdFilterKel:'kelurahan',lpdFilterDACover:'kd_da'},
    base:'lpd_records l LEFT JOIN customers c ON c.customer_code=l.kd_customer'
  },
  pw: {
    ids:['pwFilterDepo','pwFilterDA','pwFilterKec','pwFilterKel','pwFilterDACover'],
    cols:{pwFilterDepo:'d.depo',pwFilterDA:'d.nama_da',pwFilterKec:'d.kecamatan',pwFilterKel:'c.kelurahan',pwFilterDACover:'d.da_tobe'},
    base:'pw_detail_cache d LEFT JOIN customers c ON c.customer_code=d.customer_code'
  }
};
const V96_COLUMNS = {
 fDepo:'a.depo',fDiv:'a.divisi',fTeam:'a.team',fDA:'a.da_code',fKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',fKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',fDACover:'a.da_code',fHp:'a.hp',fMinggu:'a.minggu',
 mapDepo:'COALESCE(NULLIF(trim(s.depo),\'\'),a.depo)',mapDiv:'COALESCE(NULLIF(trim(s.divisi),\'\'),a.divisi)',mapDA:'a.da_code',mapKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',mapKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',mapDACover:'a.da_code',mapHp:'a.hp',mapMinggu:'a.minggu',
 mmDepo:'a.depo',mmDiv:'a.divisi',mmDA:'a.da_code',mmKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',mmKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',mmDACover:'a.da_code',mmHp:'a.hp',mmMinggu:'a.minggu',
 rrDepo:'COALESCE(NULLIF(trim(s.depo),\'\'),a.depo)',rrDiv:'COALESCE(NULLIF(trim(s.divisi),\'\'),a.divisi)',rrTeam:'COALESCE(NULLIF(trim(s.team),\'\'),a.team)',rrDA:'a.da_code',rrKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',rrKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',rrDACover:'a.da_code',
 salesDepo:'s.depo',salesDiv:'s.divisi',salesDA:'s.da_code',salesKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',salesKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',salesDACover:'s.da_code',
 coverDepo:'ac.depo',coverKec:'ac.kecamatan1',coverDA:'ac.cover_ab2',
 lpdFilterDepo:'l.source_depot',lpdFilterDiv:'l.divisi',lpdFilterDA:'l.kd_da',lpdFilterDAAsal:'l.da_asal',lpdFilterKec:'c.kecamatan',lpdFilterKel:'c.kelurahan',lpdFilterDACover:'l.kd_da',
 pwFilterDepo:'d.depo',pwFilterDA:'d.nama_da',pwFilterLPD:"''",pwFilterProses:"(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)",pwFilterIdentifikasi:'d.sumber_proses',pwFilterFinalAcc:"'-'",pwFilterKeputusan:"(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)",pwFilterKec:'d.kecamatan',pwFilterKel:'c.kelurahan',pwFilterDACover:'d.da_tobe'
};

function v96Values(id){const el=document.getElementById(id);return el&&el.value?[String(el.value)]:[];}
function v96Esc(v){return typeof v95Esc==='function'?v95Esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function v96GetAssignmentColumns(){return new Set(rows('PRAGMA table_info("assignments")').map(x=>x.name));}
function v96EnsureFilter(id,label,afterId){
 if(document.getElementById(id))return;
 const anchor=document.getElementById(afterId);if(!anchor)return;
 const el=document.createElement('select');el.id=id;el.title=label;el.innerHTML='<option value="">'+label+'</option>';
 anchor.insertAdjacentElement('afterend',el);
}
function v96AddRegionalFilters(){
 [['fKec','Semua Kecamatan','fTeam'],['fKel','Semua Kelurahan','fKec'],['fDACover','Semua DA Cover','fDA'],
  ['mapKel','Semua Kelurahan','mapKec'],['mapDACover','Semua DA Cover','mapDA'],
  ['mmKec','Semua Kecamatan','mmDiv'],['mmKel','Semua Kelurahan','mmKec'],['mmDACover','Semua DA Cover','mmDA'],
  ['rrKec','Semua Kecamatan','rrTeam'],['rrKel','Semua Kelurahan','rrKec'],['rrDACover','Semua DA Cover','rrDA'],
  ['salesKec','Semua Kecamatan','salesDiv'],['salesKel','Semua Kelurahan','salesKec'],['salesDACover','Semua DA Cover','salesDA'],
  ['coverKec','Semua Kecamatan','coverDepo'],['coverDA','Semua DA Cover','coverKec'],
  ['lpdFilterKec','Semua Kecamatan','lpdFilterDiv'],['lpdFilterKel','Semua Kelurahan','lpdFilterKec'],['lpdFilterDACover','Semua DA Cover','lpdFilterDA'],
  ['pwFilterKec','Semua Kecamatan','pwFilterDA'],['pwFilterKel','Semua Kelurahan','pwFilterKec'],['pwFilterDACover','Semua DA Cover','pwFilterKel']
 ].forEach(x=>v96EnsureFilter(...x));
}
function v96SetSelectOptions(id,label,values){
 const el=document.getElementById(id);if(!el)return;
 const previous=el.value;
 const unique=[...new Set((values||[]).map(x=>String(x??'').trim()).filter(Boolean))];
 el.innerHTML='<option value="">'+v96Esc(label)+'</option>'+unique.map(v=>'<option value="'+v96Esc(v)+'">'+v96Esc(v)+'</option>').join('');
 if(unique.includes(previous))el.value=previous;
}
function v96FilterWhere(group,omitId){
 const g=V96_FILTER_GROUPS[group],clauses=[],params=[];
 for(const id of g.ids){if(id===omitId)continue;const v=v96Values(id)[0];if(!v)continue;
  if(id==='coverKec'){clauses.push('(ac.kecamatan1=? OR ac.kecamatan2=?)');params.push(v,v);continue;}
  if(id==='coverDA'){clauses.push('(ac.cover_ab2 LIKE ? OR ac.cover_ab3 LIKE ? OR ac.team_ot_ab2 LIKE ? OR ac.team_ot_ab3 LIKE ? OR ac.pilot_ab4 LIKE ?)');params.push(...Array(5).fill('%'+v+'%'));continue;}
  if(id.endsWith('DACover')){const predicate=v96DaCoverPredicate(group,v);if(predicate){clauses.push(predicate.sql);params.push(...predicate.params);}continue;}
  const col=V96_COLUMNS[id];if(!col)continue;
  if(id==='pwFilterProses'||id==='pwFilterKeputusan'){const expr="(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)";clauses.push(expr+'=?');params.push(v);continue;}
  clauses.push(col+'=?');params.push(v);
 }
 if(group==='route'){clauses.push("upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')");clauses.push('CAST(trim(COALESCE(a.hp,\'\')) AS INTEGER) BETWEEN 1 AND 6');}
 return {sql:clauses.length?'WHERE '+clauses.join(' AND '):'',params};
}
function v96CoverDaCodes(){
 if(!db)return [];
 const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
 const found=new Set();
 try{const data=rows('SELECT '+fields.join(',')+' FROM area_cover');for(const r of data)for(const field of fields){const raw=String(r[field]||'');const matches=raw.match(/[A-Za-z0-9]{6}/g);if(matches)matches.forEach(x=>found.add(x.toUpperCase()));}}
 catch(e){console.warn('Baca DA Cover:',e.message||e);}
 return [...found];
}
const v96CoverLocationMemo=new Map();
function v96NormDistrict(value){return String(value||'').trim().toUpperCase().replace(/^\d+\s*[-.]\s*/, '').replace(/\s+/g,' ');}
function v96ExtractCoverCodes(row){
 const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'],out=new Set();
 for(const f of fields){const raw=String(row?.[f]||'');const matches=raw.match(/[A-Za-z0-9]{6}/g)||[];matches.forEach(x=>out.add(x.toUpperCase()));}
 return out;
}
function v96CoverCodesForLocation(depo,kecamatan){
 if(!db||!depo||!kecamatan)return [];
 const depot=String(depo).trim().toUpperCase(),district=v96NormDistrict(kecamatan),key=depot+'|'+district,out=new Set();
 if(v96CoverLocationMemo.has(key))return [...v96CoverLocationMemo.get(key)];
 try{
  const rowsForDepot=rows('SELECT * FROM area_cover WHERE upper(trim(COALESCE(depo,\'\'))) = ?',[depot]);
  for(const r of rowsForDepot){
   const names=[r.kecamatan1,r.kecamatan2].map(v96NormDistrict);
   if(names.includes(district))for(const code of v96ExtractCoverCodes(r))out.add(code);
  }
 }catch(e){console.warn('Lookup DA Cover:',e.message||e);}
 v96CoverLocationMemo.set(key,new Set(out));return [...out];
}
function v96DaCoverPredicate(group,selected){
 const v=String(selected||'').trim();if(!v)return null;
 const region={
  customer:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  map:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  maps:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  route:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  sales:["COALESCE(NULLIF(trim(s.depo),''),a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  lpd:["l.source_depot","c.kecamatan"],
  pw:["d.depo","d.kecamatan"]
 }[group];
 if(group==='lpdOuter'){
  const district="upper(trim(CASE WHEN instr(ac.kecamatan1,'-')>0 THEN substr(ac.kecamatan1,instr(ac.kecamatan1,'-')+1) ELSE ac.kecamatan1 END))=upper(trim(CASE WHEN instr(c_cov.kecamatan,'-')>0 THEN substr(c_cov.kecamatan,instr(c_cov.kecamatan,'-')+1) ELSE c_cov.kecamatan END)) OR upper(trim(CASE WHEN instr(ac.kecamatan2,'-')>0 THEN substr(ac.kecamatan2,instr(ac.kecamatan2,'-')+1) ELSE ac.kecamatan2 END))=upper(trim(CASE WHEN instr(c_cov.kecamatan,'-')>0 THEN substr(c_cov.kecamatan,instr(c_cov.kecamatan,'-')+1) ELSE c_cov.kecamatan END))";
  const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
  const contains=fields.map(f=>"instr(upper(COALESCE(ac."+f+",'')),upper(?))>0").join(' OR ');
  return {sql:`EXISTS (SELECT 1 FROM customers c_cov JOIN area_cover ac ON upper(trim(ac.depo))=upper(trim(lpd_records.source_depot)) AND (${district}) WHERE c_cov.customer_code=lpd_records.kd_customer AND (${contains}))`,params:[v,v,v,v,v]};
 }
 if(!region)return null;
 const [depoExpr,kecExpr]=region;
 const district="upper(trim(CASE WHEN instr(ac.kecamatan1,'-')>0 THEN substr(ac.kecamatan1,instr(ac.kecamatan1,'-')+1) ELSE ac.kecamatan1 END))=upper(trim(CASE WHEN instr(("+kecExpr+"),'-')>0 THEN substr(("+kecExpr+"),instr(("+kecExpr+"),'-')+1) ELSE ("+kecExpr+") END)) OR upper(trim(CASE WHEN instr(ac.kecamatan2,'-')>0 THEN substr(ac.kecamatan2,instr(ac.kecamatan2,'-')+1) ELSE ac.kecamatan2 END))=upper(trim(CASE WHEN instr(("+kecExpr+"),'-')>0 THEN substr(("+kecExpr+"),instr(("+kecExpr+"),'-')+1) ELSE ("+kecExpr+") END))";
 const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
 const contains=fields.map(f=>"instr(upper(COALESCE(ac."+f+",'')),upper(?))>0").join(' OR ');
 return {sql:`EXISTS (SELECT 1 FROM area_cover ac WHERE upper(trim(ac.depo))=upper(trim(${depoExpr})) AND (${district}) AND (${contains}))`,params:[v,v,v,v,v]};
}
function v96DaCoverOptionsForGroup(group,filter){
 const region={
  customer:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  map:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  maps:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  route:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  sales:["COALESCE(NULLIF(trim(s.depo),''),a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  lpd:["l.source_depot","c.kecamatan"],pw:["d.depo","d.kecamatan"]
 }[group];
 if(!region)return v96CoverDaCodes();
 const [depoExpr,kecExpr]=region,g=V96_FILTER_GROUPS[group];
 const regionRows=rows(`SELECT DISTINCT ${depoExpr} AS depo,${kecExpr} AS kecamatan FROM ${g.base} ${filter.sql}`,filter.params);
 const out=new Set();
 for(const r of regionRows)for(const code of v96CoverCodesForLocation(r.depo,r.kecamatan))out.add(code);
 return [...out].sort();
}
const v96FilterRefreshAt=new Map();
function v96FilterPlaceholder(id){
 if(id==='coverKec')return 'Semua Kecamatan';
 if(id==='coverDA'||id.endsWith('DACover'))return 'Semua DA Cover';
 if(id==='lpdFilterDAAsal')return 'Semua DA Asal';
 if(id==='fDA'||id==='mapDA'||id==='mmDA'||id==='rrDA'||id==='salesDA'||id==='lpdFilterDA'||id==='pwFilterDA')return 'Semua DA';
 if(id.endsWith('Depo'))return 'Semua Depo';
 if(id.endsWith('Div'))return 'Semua Divisi';
 if(id.endsWith('Team'))return 'Semua Tim';
 if(id.endsWith('Kec'))return 'Semua Kecamatan';
 if(id.endsWith('Kel'))return 'Semua Kelurahan';
 if(id.endsWith('Hp'))return 'Semua Rute/HP';
 if(id.endsWith('Minggu'))return 'Semua Pekan/Minggu';
 return 'Semua';
}
function v96RefreshFilterGroup(group,force=false){
 if(!db||!V96_FILTER_GROUPS[group])return;
 const now=Date.now(),last=v96FilterRefreshAt.get(group)||0;
 if(!force&&now-last<2500)return;
 v96FilterRefreshAt.set(group,now);
 const g=V96_FILTER_GROUPS[group];
 for(const id of g.ids){
  const filter=v96FilterWhere(group,id),col=V96_COLUMNS[id];
  try{
   let list=[];
   if(id==='coverKec'){
    const data=rows('SELECT kecamatan1,kecamatan2 FROM area_cover ac '+filter.sql,filter.params);
    list=[...new Set(data.flatMap(x=>[x.kecamatan1,x.kecamatan2]).map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
   }else if(id==='coverDA'){
    const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
    const data=rows('SELECT '+fields.join(',')+' FROM area_cover ac '+filter.sql,filter.params);const set=new Set();
    data.forEach(r=>v96ExtractCoverCodes(r).forEach(x=>set.add(x)));list=[...set].sort();
   }else if(id.endsWith('DACover'))list=v96DaCoverOptionsForGroup(group,filter);
   else{
    let sql='SELECT DISTINCT '+col+' AS v FROM '+g.base+' '+filter.sql+(filter.sql?' AND ':' WHERE ')+'trim(COALESCE(CAST('+col+' AS TEXT),\'\'))<>\'\'';
    if(id==='mmHp')sql+=' AND CAST('+col+' AS INTEGER) BETWEEN 1 AND 6';
    sql+=' ORDER BY v COLLATE NOCASE LIMIT 3000';
    list=rows(sql,filter.params).map(x=>x.v);
   }
   v96SetSelectOptions(id,v96FilterPlaceholder(id),list);
  }catch(e){console.warn('V96 filter '+id+':',e.message||e);}
 }
}

function v96RefreshSimpleFilter(id,label,sql){try{v96SetSelectOptions(id,label,rows(sql).map(x=>x.v));}catch(e){console.warn(e);}}
function v96RefreshAllFilterOptions(){
 if(!db)return;
 ['customer','map','maps','route','sales','cover','lpd','pw'].forEach(v96RefreshFilterGroup);
}
const V96_FILTER_ORDER={
 customer:['fDepo','fDiv','fTeam','fKec','fKel','fDA','fDACover','fHp','fMinggu'],
 map:['mapDepo','mapDiv','mapKec','mapKel','mapDA','mapDACover','mapHp','mapMinggu'],
 maps:['mmDepo','mmDiv','mmKec','mmKel','mmDA','mmDACover','mmHp','mmMinggu'],
 route:['rrDepo','rrDiv','rrTeam','rrKec','rrKel','rrDA','rrDACover'],
 sales:['salesDepo','salesDiv','salesKec','salesKel','salesDA','salesDACover'],
 cover:['coverDepo','coverKec','coverDA'],
 lpd:['lpdFilterDepo','lpdFilterDiv','lpdFilterKec','lpdFilterKel','lpdFilterDAAsal','lpdFilterDA','lpdFilterDACover'],
 pw:['pwFilterDepo','pwFilterKec','pwFilterKel','pwFilterDA','pwFilterDACover']
};
function v96ClearDescendantFilters(group,changedId){
 const order=V96_FILTER_ORDER[group]||[],index=order.indexOf(changedId);
 if(index<0)return;
 for(const id of order.slice(index+1)){const el=document.getElementById(id);if(el)el.value='';}
}
function v96BindFilterEvents(){
 const groups={fDepo:'customer',fDiv:'customer',fTeam:'customer',fDA:'customer',fKec:'customer',fKel:'customer',fDACover:'customer',fHp:'customer',fMinggu:'customer',
  mapDepo:'map',mapDiv:'map',mapDA:'map',mapKec:'map',mapKel:'map',mapDACover:'map',mapHp:'map',mapMinggu:'map',
  mmDepo:'maps',mmDiv:'maps',mmDA:'maps',mmKec:'maps',mmKel:'maps',mmDACover:'maps',mmHp:'maps',mmMinggu:'maps',
  rrDepo:'route',rrDiv:'route',rrTeam:'route',rrDA:'route',rrKec:'route',rrKel:'route',rrDACover:'route',
  salesDepo:'sales',salesDiv:'sales',salesDA:'sales',salesKec:'sales',salesKel:'sales',salesDACover:'sales',
  coverDepo:'cover',coverKec:'cover',coverDA:'cover',
  lpdFilterDepo:'lpd',lpdFilterDiv:'lpd',lpdFilterDA:'lpd',lpdFilterDAAsal:'lpd',lpdFilterKec:'lpd',lpdFilterKel:'lpd',lpdFilterDACover:'lpd',
  pwFilterDepo:'pw',pwFilterDA:'pw',pwFilterKec:'pw',pwFilterKel:'pw',pwFilterDACover:'pw'};
 Object.entries(groups).forEach(([id,group])=>{
  const el=document.getElementById(id);if(!el||el.dataset.v96Bound)return;el.dataset.v96Bound='1';
  el.addEventListener('change',event=>{
   event.stopImmediatePropagation();
   v96ClearDescendantFilters(group,id);
   v96FilterRefreshAt.delete(group);
   v96RefreshFilterGroup(group,true);
   if(group==='customer'){page=0;loadCustomers();}
   else if(group==='map'){try{drawMap();}catch(e){console.warn('Refresh peta:',e);}}
   else if(group==='maps'){try{if(typeof myMapsMode==='undefined'||myMapsMode==='filter')processMyMapsByFilter();}catch(e){console.warn('Refresh My Maps:',e);}}
   else if(group==='route'){try{rrBuild();}catch(e){console.warn(e);}}
   else if(group==='sales')loadSales();else if(group==='cover')loadCover();else if(group==='lpd'){lpdPage=0;lpdRender();}else if(group==='pw'){pwDetailPage=0;pwRenderDetail();}
  },true);
 });
 ['pwFilterLPD','pwFilterProses','pwFilterIdentifikasi','pwFilterFinalAcc','pwFilterKeputusan'].forEach(id=>{const el=document.getElementById(id);if(!el||el.dataset.v96Bound)return;el.dataset.v96Bound='1';el.addEventListener('change',event=>{event.stopImmediatePropagation();pwDetailPage=0;pwRenderDetail();},true);});
}
function v96SetFilterStyles(){
 if(document.getElementById('v96-filter-style'))return;
 const style=document.createElement('style');style.id='v96-filter-style';style.textContent='.filters select,.pw-detail-searchline select{min-width:125px;max-width:100%}@media(max-width:760px){.filters select,.pw-detail-searchline select{width:100%;min-height:38px}}';document.head.appendChild(style);
}

/* ---------- IndexedDB cache-first and row-level delta synchronization ---------- */
function v96EnsureMeta(target){
 target.run("CREATE TABLE IF NOT EXISTS _v96_sync_meta(meta_key TEXT PRIMARY KEY,meta_value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS _v96_flags(id INTEGER PRIMARY KEY CHECK(id=1),remote_apply INTEGER NOT NULL DEFAULT 0); INSERT OR IGNORE INTO _v96_flags(id,remote_apply) VALUES(1,0);");
}
function v96Cursor(){try{return Number(rows("SELECT meta_value FROM _v96_sync_meta WHERE meta_key='remote_cursor'")[0]?.meta_value||0);}catch(e){return 0;}}
function v96SetCursor(n){db.run("INSERT OR REPLACE INTO _v96_sync_meta(meta_key,meta_value) VALUES('remote_cursor',?),('cache_initialized','1')",[String(Number(n)||0)]);}
function v96CacheInitialized(target){try{return rowsFromDb(target,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='cache_initialized'")[0]?.meta_value==='1';}catch(e){return false;}}
function v96InstallGuardedQueue(target,hooksAlreadyInstalled=false){
 const hasQueue=rowsFromDb(target,"SELECT name FROM sqlite_master WHERE type='table' AND name='_v95_change_queue'").length>0;
 if(!hasQueue)v95InstallChangeQueue(target);else if(!hooksAlreadyInstalled)v95InstallAutoPersistHooks(target);
 v96EnsureMeta(target);
 const expected=Object.keys(V96_TABLES).length*3;
 const installed=rowsFromDb(target,"SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'v95q_%'").length;
 const marker=rowsFromDb(target,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='guarded_queue_version'")[0]?.meta_value;
 if(marker==='2'&&installed>=expected)return;
 for(const [table,meta] of Object.entries(V96_TABLES)){
  const pk=meta.pk,ti='"'+table+'"',pi='"'+pk+'"',base='v95q_'+table.replace(/[^a-z0-9_]/gi,'_');
  target.run('DROP TRIGGER IF EXISTS "'+base+'_i"; DROP TRIGGER IF EXISTS "'+base+'_u"; DROP TRIGGER IF EXISTS "'+base+'_d";');
  target.run(`CREATE TRIGGER "${base}_i" AFTER INSERT ON ${ti} WHEN COALESCE((SELECT remote_apply FROM _v96_flags WHERE id=1),0)=0 BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U') ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
  target.run(`CREATE TRIGGER "${base}_u" AFTER UPDATE ON ${ti} WHEN COALESCE((SELECT remote_apply FROM _v96_flags WHERE id=1),0)=0 BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) SELECT '${table}',json_quote(OLD.${pi}),'D' WHERE OLD.${pi} IS NOT NEW.${pi} ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D'; INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U') ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
  target.run(`CREATE TRIGGER "${base}_d" AFTER DELETE ON ${ti} WHEN COALESCE((SELECT remote_apply FROM _v96_flags WHERE id=1),0)=0 BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(OLD.${pi}),'D') ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D'; END;`);
 }
 target.run("INSERT OR REPLACE INTO _v96_sync_meta(meta_key,meta_value) VALUES('guarded_queue_version','2')");
}

function v96ValidateCache(candidate){
 const list=rowsFromDb(candidate,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
 if(!Object.keys(V96_TABLES).every(t=>list.includes(t)))return false;
 const required={assignments:['assignment_id','customer_code','da_code','hp','depo','divisi','team','minggu','kecamatan','kelurahan'],customers:['customer_code','customer_label','status_customer','no_identitas','kecamatan','kelurahan'],sales:['da_code','depo','divisi','team','nama_da','display_order','status_da'],area_cover:['id','depo','kecamatan1','kecamatan2','cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4']};
 for(const [table,cols] of Object.entries(required)){const actual=new Set(rowsFromDb(candidate,`PRAGMA table_info("${table}")`).map(x=>x.name));if(cols.some(c=>!actual.has(c)))return false;}
 return true;
}
async function v96RemoteMax(){
 const {data,error}=await v95Client.from('v96_sync_changes').select('id').order('id',{ascending:false}).limit(1);
 if(error)throw new Error(error.message);return Number(data?.[0]?.id||0);
}
function v96Chunks(items,size){const out=[];for(let i=0;i<items.length;i+=size)out.push(items.slice(i,i+size));return out;}
async function v96SyncDelta(){
 if(!v96DeltaEnabled||!v95CloudReady||!db||!v95Client||!v95Session)return {changes:0,disabled:!v96DeltaEnabled};
 if(v96DeltaPromise)return v96DeltaPromise;
 v96DeltaPromise=(async()=>{
  const cursor=v96Cursor();let offset=0,high=cursor;const latest=new Map();
  for(;;){
   const {data,error}=await v95Client.from('v96_sync_changes').select('id,table_name,pk_value,operation').gt('id',cursor).order('id',{ascending:true}).range(offset,offset+499);
   if(error)throw new Error('Delta Supabase: '+error.message);
   if(!data?.length)break;
   for(const r of data){high=Math.max(high,Number(r.id)||0);if(!V96_TABLES[r.table_name])continue;latest.set(r.table_name+'|'+String(r.pk_value),{table:r.table_name,key:String(r.pk_value),op:r.operation});}
   offset+=data.length;if(data.length<500)break;
  }
  if(high===cursor)return {changes:0};
  const localPending=new Set(rows('SELECT table_name,pk_json FROM _v95_change_queue').map(x=>x.table_name+'|'+String(JSON.parse(x.pk_json))));
  const grouped=new Map();for(const x of latest.values()){if(localPending.has(x.table+'|'+x.key))continue;if(!grouped.has(x.table))grouped.set(x.table,[]);grouped.get(x.table).push(x);}
  let count=0,coreChanged=false;
  v96ApplyingRemote=true;
  db.run('UPDATE _v96_flags SET remote_apply=1 WHERE id=1');
  try{
   for(const [table,items] of grouped){
    const pk=V96_TABLES[table].pk;
    const deletes=items.filter(x=>x.op==='D').map(x=>x.key);
    for(const part of v96Chunks(deletes,150))if(part.length)db.run(`DELETE FROM "${table}" WHERE "${pk}" IN (${part.map(()=>'?').join(',')})`,part);
    const updates=items.filter(x=>x.op!=='D').map(x=>x.key);
    for(const part of v96Chunks(updates,100)){
     if(!part.length)continue;
     const {data,error}=await v95Client.from(table).select('*').in(pk,part);
     if(error)throw new Error(table+': '+error.message);
     const cols=rows('PRAGMA table_info("'+table+'")').map(x=>x.name);
     const stmt=db.prepare('INSERT OR REPLACE INTO "'+table+'" ('+cols.map(c=>'"'+c+'"').join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')');
     try{for(const r of data||[])stmt.run(cols.map(c=>r[c]===undefined?null:r[c]));}finally{stmt.free();}
    }
    count+=items.length;if(['assignments','customers','sales','area_cover'].includes(table))coreChanged=true;
   }
   v96SetCursor(high);
  }finally{db.run('UPDATE _v96_flags SET remote_apply=0 WHERE id=1');v96ApplyingRemote=false;}
  await v95OriginalPersist();
  if(coreChanged){v96CoverLocationMemo.clear();v96FilterRefreshAt.clear();try{afterOpen();}catch(e){console.warn('Refresh cache setelah update cloud:',e.message||e);}}
  return {changes:count,cursor:high};
 })();
 try{return await v96DeltaPromise;}finally{v96DeltaPromise=null;}
}
function v96StartSyncWatch(){
 if(!v96DeltaEnabled)return;
 if(v96PollTimer)clearInterval(v96PollTimer);
 v96PollTimer=setInterval(()=>{if(v95CloudReady&&document.visibilityState==='visible')v96SyncDelta().catch(e=>{v95SetCloudStatus('Online · sinkronisasi tertunda',false);console.warn('V96 delta polling:',e.message||e);});},45000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&v95CloudReady)v96SyncDelta().catch(e=>console.warn(e));});
}
const v96OriginalBoot=v95BootSession;
v95BootSession=async function(session){
 let candidate=null;
 try{
  const saved=await idbGet();
  if(saved){candidate=new SQL.Database(new Uint8Array(saved));if(v96ValidateCache(candidate)){
   v96EnsureMeta(candidate);
   const meta=rowsFromDb(candidate,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='remote_cursor'")[0];
   if(v96CacheInitialized(candidate)){
    if(db){try{db.close();}catch(e){}}
    db=candidate;candidate=null;v95Session=session;v95Hydrating=false;v95CloudReady=true;v96DeltaEnabled=true;
    v96InstallGuardedQueue(db,false);
    v95ShowAuthWall(false);
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    const login=document.getElementById('v95LoginForm');if(login)login.style.display='none';
    const signout=document.getElementById('v95SignOut');if(signout)signout.disabled=false;
    const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
    const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Cache SQLite lokal aktif · memeriksa perubahan Supabase';
    v95SetCloudStatus('Online · membuka cache lokal',true);
    afterOpen();
    v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
    v95PreloadGoogleIdentity().catch(e=>console.warn(e));v95AutoConnectDrive().catch(e=>console.warn(e));
    // Do not block the UI on network refresh. Local data is visible immediately.
    Promise.resolve().then(async()=>{try{await v95SyncChanges();const result=await v96SyncDelta();v95SetCloudStatus('Online · cache tersinkron'+(result.changes?' · '+result.changes+' perubahan':''),true);if(result.changes){dashboard();}}catch(e){v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda',false);console.warn('V96 background sync:',e.message||e);}});
    v96StartSyncWatch();
    return;
   }
  }}
 }catch(e){console.warn('Cache V96 tidak dapat dipakai; lanjut baseline cloud:',e.message||e);}
 try{candidate?.close();}catch(e){}
 // Record the high-water mark before the full baseline pull. Changes made while the
 // baseline is loading will be replayed after the initial download.
 let watermark=null;try{watermark=await v96RemoteMax();}catch(e){console.warn('Migrasi SQL V96 belum aktif; baseline tetap dapat dimuat:',e.message||e);}
 await v96OriginalBoot(session);
 if(db){
  try{
   v96InstallGuardedQueue(db,true);
   if(watermark!==null){v96DeltaEnabled=true;v96SetCursor(watermark);const delta=await v96SyncDelta();v95SetCloudStatus('Online · baseline tersimpan, delta sync aktif',true);if(delta.changes)afterOpen();}
   else{v96DeltaEnabled=false;v95SetCloudStatus('Online · jalankan migrasi SQL V96 untuk mengaktifkan cache cepat',false);}
   await v95OriginalPersist();
   v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
   if(v96DeltaEnabled)v96StartSyncWatch();
   v96RenderActiveDashboard(true).catch(e=>console.warn(e));
  }catch(e){console.warn('Aktivasi optimasi V96:',e.message||e);}
 }
};
const v96PreviousPersist=persist;
persist=async function(){
 v96DashboardAt=0;v96DashboardValue=null;
 await v96PreviousPersist();
 if(v95CloudReady){try{await v96SyncDelta();}catch(e){console.warn('Delta setelah simpan:',e.message||e);}}
};

/* ---------- Customer-activity dashboard ---------- */
async function v96FetchRelatedRows(table,columns,codes,extra){
 const out=[];for(const group of v96Chunks(codes,200)){
  if(!group.length)continue;let q=v95Client.from(table).select(columns).in('customer_code',group);if(extra)q=extra(q);
  const {data,error}=await q;if(error)throw error;if(data?.length)out.push(...data);
 }return out;
}
async function v96ComputeDashboardLocal(){
 const ac=v96GetAssignmentColumns(),cc=new Set(rows('PRAGMA table_info("customers")').map(x=>x.name)),sc=new Set(rows('PRAGMA table_info("sales")').map(x=>x.name));
 const hp=ac.has('hp')?'a.hp':ac.has('rute')?'a.rute':"''";
 const statusCustomer=cc.has('status_customer')?"upper(trim(COALESCE(c.status_customer,'')))='AKTIF'":"1=1";
 const statusDa=sc.has('status_da')?"COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'":"upper(trim(COALESCE(s.divisi,a.divisi,''))) IN ('AB2','AB3','AB4','AB23','SPC BB')";
 const depoExpr=sc.has('depo')?"COALESCE(NULLIF(trim(s.depo),''),a.depo,'')":"COALESCE(a.depo,'')";
 const divExpr=sc.has('divisi')?"COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')":"COALESCE(a.divisi,'')";
 const active=rows(`SELECT DISTINCT c.customer_code,COALESCE(c.no_identitas,'') no_identitas,upper(trim(${depoExpr})) depo,upper(trim(${divExpr})) divisi FROM assignments a JOIN customers c ON c.customer_code=a.customer_code JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE ${statusCustomer} AND ${statusDa} AND CAST(trim(COALESCE(${hp},'')) AS INTEGER) BETWEEN 1 AND 6 AND (upper(trim(${divExpr})) IN ('AB2','AB3','AB4','SPC BB') OR (upper(trim(${divExpr}))='AB23' AND upper(trim(${depoExpr}))='2443-PWK'))`);
 const customerMap=new Map(),divMap=new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])),depoMap=new Map();
 for(const r of active){const code=String(r.customer_code);customerMap.set(code,String(r.no_identitas||''));if(!depoMap.has(r.depo||'(kosong)'))depoMap.set(r.depo||'(kosong)',new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])));if(divMap.has(r.divisi)){divMap.get(r.divisi).add(code);depoMap.get(r.depo||'(kosong)').get(r.divisi).add(code);}}
 const codes=[...customerMap.keys()];let photoRows=[],surveyRows=[];
 if(codes.length){
  const settled=await Promise.allSettled([
   v96FetchRelatedRows('customer_photos','customer_code,photo_type,category,is_latest',codes,q=>q.eq('photo_type','STORE').eq('is_latest',true)),
   v96FetchRelatedRows('customer_survey_history','customer_code,survey_date',codes)
  ]);
  if(settled[0].status==='fulfilled')photoRows=settled[0].value;else console.warn('Metadata foto dashboard:',settled[0].reason?.message||settled[0].reason);
  if(settled[1].status==='fulfilled')surveyRows=settled[1].value;else console.warn('Metadata survey dashboard:',settled[1].reason?.message||settled[1].reason);
 }
 const photoMap=new Map();for(const p of photoRows){if(!photoMap.has(String(p.customer_code)))photoMap.set(String(p.customer_code),new Set());if(['LRR','DLM','CHL','PJG'].includes(p.category))photoMap.get(String(p.customer_code)).add(p.category);}
 const surveyed=new Set(surveyRows.map(x=>String(x.customer_code)));let missingId=0,noPhoto=0,noSurvey=0,noPhotoOrSurvey=0,incomplete=0;
 for(const [code,nik] of customerMap){if(!String(nik).trim()||String(nik).trim()==='0')missingId++;const cats=photoMap.get(code)||new Set(),any=cats.size>0,all=['LRR','DLM','CHL','PJG'].every(x=>cats.has(x)),survey=surveyed.has(code);if(!any)noPhoto++;if(!survey)noSurvey++;if(!any||!survey)noPhotoOrSurvey++;if(!all)incomplete++;}
 const order=['2612-CLC','2613-PWK','2443-PWK'];const depoRows=[...depoMap.entries()].sort((a,b)=>{let x=order.indexOf(a[0]),y=order.indexOf(b[0]);return (x<0?9:x)-(y<0?9:y)||a[0].localeCompare(b[0]);}).map(([depo,counts])=>({depo,...Object.fromEntries(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,counts.get(d).size])),total:new Set([...counts.values()].flatMap(s=>[...s])).size}));
 const divRows=['AB2','AB3','AB4','SPC BB','AB23'].map(divisi=>({divisi,total:divMap.get(divisi).size})).filter(x=>x.total>0);
 return {depoRows,divRows,totalUnique:customerMap.size,missingId,noPhoto,noSurvey,noPhotoOrSurvey,incomplete};
}
function v96ComputeDashboardCoreLocal(){
 const ac=v96GetAssignmentColumns(),cc=new Set(rows('PRAGMA table_info("customers")').map(x=>x.name)),sc=new Set(rows('PRAGMA table_info("sales")').map(x=>x.name));
 const hp=ac.has('hp')?'a.hp':ac.has('rute')?'a.rute':"''";
 const statusCustomer=cc.has('status_customer')?"upper(trim(COALESCE(c.status_customer,'')))='AKTIF'":"1=1";
 const statusDa=sc.has('status_da')?"COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'":"upper(trim(COALESCE(s.divisi,a.divisi,''))) IN ('AB2','AB3','AB4','AB23','SPC BB')";
 const depoExpr=sc.has('depo')?"COALESCE(NULLIF(trim(s.depo),''),a.depo,'')":"COALESCE(a.depo,'')";
 const divExpr=sc.has('divisi')?"COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')":"COALESCE(a.divisi,'')";
 const active=rows(`SELECT DISTINCT c.customer_code,COALESCE(c.no_identitas,'') no_identitas,upper(trim(${depoExpr})) depo,upper(trim(${divExpr})) divisi FROM assignments a JOIN customers c ON c.customer_code=a.customer_code JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE ${statusCustomer} AND ${statusDa} AND CAST(trim(COALESCE(${hp},'')) AS INTEGER) BETWEEN 1 AND 6 AND (upper(trim(${divExpr})) IN ('AB2','AB3','AB4','SPC BB') OR (upper(trim(${divExpr}))='AB23' AND upper(trim(${depoExpr}))='2443-PWK'))`);
 const customerMap=new Map(),divMap=new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])),depoMap=new Map();
 for(const r of active){const code=String(r.customer_code);customerMap.set(code,String(r.no_identitas||''));if(!depoMap.has(r.depo||'(kosong)'))depoMap.set(r.depo||'(kosong)',new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])));if(divMap.has(r.divisi)){divMap.get(r.divisi).add(code);depoMap.get(r.depo||'(kosong)').get(r.divisi).add(code);}}
 const order=['2612-CLC','2613-PWK','2443-PWK'];
 const depoRows=[...depoMap.entries()].sort((a,b)=>{const x=order.indexOf(a[0]),y=order.indexOf(b[0]);return (x<0?9:x)-(y<0?9:y)||a[0].localeCompare(b[0]);}).map(([depo,counts])=>({depo,...Object.fromEntries(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,counts.get(d).size])),total:new Set([...counts.values()].flatMap(v=>[...v])).size}));
 const divRows=['AB2','AB3','AB4','SPC BB','AB23'].map(divisi=>({divisi,total:divMap.get(divisi).size})).filter(x=>x.total>0);
 let missingId=0;for(const v of customerMap.values())if(!String(v).trim()||String(v).trim()==='0')missingId++;
 return {depoRows,divRows,totalUnique:customerMap.size,missingId,noPhoto:null,noSurvey:null,noPhotoOrSurvey:null,incomplete:null};
}
function v96PaintDashboardCore(data){
 const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
 host.innerHTML=`<table><thead><tr><th>Depo</th><th>AB2</th><th>AB3</th><th>AB4</th><th>SPC BB</th><th>AB23</th><th>Total customer unik</th></tr></thead><tbody>${data.depoRows.map(r=>`<tr><td>${v96Esc(r.depo)}</td>${['AB2','AB3','AB4','SPC BB','AB23'].map(d=>`<td>${v95FormatNumber(r[d])}</td>`).join('')}<td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')||'<tr><td colspan="7">Tidak ada data customer aktif.</td></tr>'}</tbody></table>`;
 divHost.innerHTML=`<table><thead><tr><th>Divisi</th><th>Customer aktif unik</th></tr></thead><tbody>${data.divRows.map(r=>`<tr><td>${v96Esc(r.divisi)}</td><td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')}</tbody></table><div class="notice" style="margin-top:8px"><b>Total single counting seluruh depo/divisi: ${v95FormatNumber(data.totalUnique)} customer.</b> Customer yang muncul pada lebih dari satu divisi hanya dihitung satu kali pada total gabungan.</div>`;
 const metrics=[['Customer aktif unik',data.totalUnique],['No. Identitas kosong',data.missingId],['Belum ada foto toko','Memuat…'],['Belum disurvei','Memuat…'],['Belum ada foto ATAU belum disurvei','Memuat…'],['Foto toko belum lengkap','Memuat…']];
 quality.innerHTML=metrics.map(([label,n])=>`<div class="card"><div class="kpi-label">${label}</div><div class="metric">${typeof n==='number'?v95FormatNumber(n):n}</div></div>`).join('');
}
let v96DashboardPromise=null;
async function v96RenderActiveDashboard(force=false){
 if(!db||!v95Client||!v95Session)return;
 const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
 if(v96DashboardPromise&&!force)return v96DashboardPromise;
 if(!force&&v96DashboardValue&&Date.now()-v96DashboardAt<45000){v95PaintActiveDashboard(v96DashboardValue);return;}
 try{const core=v96ComputeDashboardCoreLocal();v96PaintDashboardCore(core);}catch(e){console.error('Dashboard lokal V96:',e);host.innerHTML='<div class="notice">Gagal menghitung rekap customer aktif: '+v96Esc(e.message||e)+'</div>';}
 v96DashboardPromise=(async()=>{
  try{
   let data=null;
   try{const r=await v95Client.rpc('v96_dashboard_active_summary');if(!r.error&&r.data)data=Array.isArray(r.data)?r.data[0]:r.data;else if(r.error)console.warn('RPC dashboard V96:',r.error.message);}catch(e){console.warn('RPC dashboard V96:',e.message||e);}
   if(!data)data=await v96ComputeDashboardLocal();
   if(!data||!Array.isArray(data.depoRows)||!Array.isArray(data.divRows))throw new Error('Struktur rekap dashboard tidak sesuai.');
   v96DashboardValue=data;v96DashboardAt=Date.now();v95PaintActiveDashboard(data);return data;
  }catch(e){
   quality.innerHTML=`<div class="notice">Rekap customer aktif berhasil dihitung, tetapi kelengkapan foto/survey belum dapat dimuat: ${v96Esc(e.message||e)}</div>`;
   console.error('Dashboard V96:',e);return null;
  }finally{v96DashboardPromise=null;}
 })();
 return v96DashboardPromise;
}

v95RenderActiveDashboard=v96RenderActiveDashboard;
const v96LegacyMetricsDashboard=(typeof v95DashboardBeforeRelease==='function'?v95DashboardBeforeRelease:dashboard);
dashboard=function(){
 const result=v96LegacyMetricsDashboard.apply(this,arguments);
 if(v95Client&&v95Session&&v95CloudReady){v96RenderActiveDashboard(false).catch(e=>console.warn('Dashboard V96:',e));}
 return result;
};
const v96OldSetPage=setPage;
setPage=function(p){
 const result=v96OldSetPage.apply(this,arguments);
 setTimeout(()=>{try{v96LoadPage(p);}catch(e){console.warn('Muat modul '+p+':',e.message||e);}},0);
 return result;
};

/* ---------- Main customer filters use the shared, cascading dimensions ---------- */
customerWhere=function(includeStatus=true){
 const q=$('q').value.trim(),w=[],p=[];if(q){w.push('(c.customer_code LIKE ? OR c.customer_label LIKE ? OR c.alamat LIKE ? OR c.kecamatan LIKE ? OR a.da_code LIKE ? OR a.nama_da LIKE ?)');p.push(...Array(6).fill('%'+q+'%'));}
 const map=[['fDepo','a.depo'],['fDiv','a.divisi'],['fTeam','a.team'],['fDA','a.da_code'],['fKec','COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)'],['fKel','COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)'],['fHp','a.hp'],['fMinggu','a.minggu']];
 for(const [id,col] of map){const v=v96Values(id)[0];if(v){w.push(col+'=?');p.push(v);}}
 const cover=v96Values('fDACover')[0];if(cover){const cp=v96DaCoverPredicate('customer',cover);if(cp){w.push(cp.sql);p.push(...cp.params);}}
 if(includeStatus){const status=$('fStatus').value;if(status==='aktif')w.push("upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6");else if(status==='tidak_aktif')w.push("upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(a.hp) AS INTEGER)=7");else if(status==='tampungan')w.push("upper(trim(a.divisi)) NOT IN ('AB2','AB3','AB4','SPC BB')");}
 return {where:w.length?'WHERE '+w.join(' AND '):'',params:p};
};

/* Map filters: the same region context as customer list. */
drawMap=function(){
 if(!db)return alert('Buka database terlebih dahulu.');initMap();markers.clearLayers();const w=[],p=[];
 for(const [id,col] of [['mapDepo',"COALESCE(NULLIF(trim(s.depo),''),a.depo)"],['mapDiv',"COALESCE(NULLIF(trim(s.divisi),''),a.divisi)"],['mapDA','a.da_code'],['mapKec','COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)'],['mapKel','COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)'],['mapHp','a.hp'],['mapMinggu','a.minggu']]){const v=v96Values(id)[0];if(v){w.push(col+'=?');p.push(v);}}
 const mapCover=v96Values('mapDACover')[0];if(mapCover){const cp=v96DaCoverPredicate('map',mapCover);if(cp){w.push(cp.sql);p.push(...cp.params);}}
 const active="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')",st=$('mapStatus').value;if(st==='aktif')w.push(active+' AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6');else if(st==='tidak_aktif')w.push(active+' AND CAST(trim(a.hp) AS INTEGER)=7');else if(st==='tampungan')w.push('NOT '+active);
 const data=rows(`SELECT c.customer_code,c.customer_label,c.gps_lat,c.gps_lon,c.kecamatan,c.kelurahan,a.da_code,a.depo,a.divisi,a.hp,a.minggu,COALESCE(NULLIF(a.status_customer,''),c.status_customer,'') status_customer FROM assignments a JOIN customers c USING(customer_code) LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE c.gps_lat IS NOT NULL AND c.gps_lon IS NOT NULL ${w.length?'AND '+w.join(' AND '):''} GROUP BY c.customer_code ORDER BY c.customer_code LIMIT 3000`,p);
 const bounds=[];data.forEach(r=>{const label=r.customer_code+'-'+(r.customer_label||'');const m=L.circleMarker([r.gps_lat,r.gps_lon],{radius:5,color:'#2457d6',weight:1,fillColor:'#4385ff',fillOpacity:.8}).bindTooltip(v96Esc(label)).bindPopup('<b>'+v96Esc(label)+'</b><br>'+v96Esc(r.kecamatan)+' · '+v96Esc(r.kelurahan)+'<br>'+v96Esc(r.da_code)+' · '+v96Esc(r.depo)+'<br>'+v96Esc(r.divisi)+' · HP '+v96Esc(r.hp)+' · Minggu '+v96Esc(r.minggu));m.addTo(markers);bounds.push([r.gps_lat,r.gps_lon]);});if(bounds.length)map.fitBounds(bounds,{padding:[24,24]});$('mapInfo').textContent='Menampilkan '+data.length.toLocaleString('id-ID')+' titik (maksimal 3.000)';
};

/* My Maps generator also accepts the shared location/cover filters. */
processMyMapsByFilter=function(){
 try{if(!db){toast('Buka database terlebih dahulu');return;}const vals={depo:v96Values('mmDepo')[0],divisi:v96Values('mmDiv')[0],da_code:v96Values('mmDA')[0],hp:v96Values('mmHp')[0],minggu:v96Values('mmMinggu')[0],kecamatan:v96Values('mmKec')[0],kelurahan:v96Values('mmKel')[0],daCover:v96Values('mmDACover')[0]};const clauses=["upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB','HGT')"],params=[];for(const [key,col] of [['depo','a.depo'],['divisi','a.divisi'],['da_code','a.da_code'],['hp','a.hp'],['minggu','a.minggu'],['kecamatan','COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)'],['kelurahan','COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)']])if(vals[key]){clauses.push(col+'=?');params.push(vals[key]);}
 if(vals.daCover){const cp=v96DaCoverPredicate('maps',vals.daCover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}
 const data=rows('SELECT c.customer_code,c.customer_label,c.alamat,c.kecamatan,c.kelurahan,c.gps,c.gps_lat,c.gps_lon,a.gps a_gps,a.da_code,a.nama_da,a.hp,a.minggu,a.depo,a.divisi FROM assignments a JOIN customers c ON c.customer_code=a.customer_code WHERE '+clauses.join(' AND ')+' ORDER BY c.customer_code',params);myMapsResults=[];myMapsMissing=[];const seen=new Set();for(const a of data){if(seen.has(a.customer_code))continue;seen.add(a.customer_code);const gps=a.gps||((a.gps_lat!=null&&a.gps_lon!=null)?a.gps_lat+','+a.gps_lon:a.a_gps||'');const parts=parseGpsParts(gps);myMapsResults.push({customer:a.customer_code+'-'+String(a.customer_label||'').replace(a.customer_code+'-',''),alamat:a.alamat||'',kecamatan:a.kecamatan||'',kelurahan:a.kelurahan||'',keterangan:'-',da:a.nama_da||a.da_code||'',rute_pekan:String(a.hp||'')+'.'+String(a.minggu||''),lat:parts[0],long:parts[1],status:parts[0]&&parts[1]?'GPS tersedia':'GPS kosong',_code:a.customer_code});}
 $('mmSummary').textContent=data.length.toLocaleString('id-ID')+' penugasan sesuai filter · '+myMapsResults.length.toLocaleString('id-ID')+' customer unik · '+myMapsResults.filter(x=>!x.lat||!x.long).length+' GPS kosong';$('mmRows').innerHTML=myMapsResults.map(r=>'<tr><td>'+v96Esc(r.customer)+'</td><td>'+v96Esc(r.alamat)+'</td><td>'+v96Esc(r.kecamatan)+'</td><td>'+v96Esc(r.kelurahan)+'</td><td>-</td><td>'+v96Esc(r.da)+'</td><td>'+v96Esc(r.rute_pekan)+'</td><td>'+v96Esc(r.lat)+'</td><td>'+v96Esc(r.long)+'</td><td>'+v96Esc(r.status)+'</td></tr>').join('')||'<tr><td colspan="10">Tidak ada penugasan sesuai filter.</td></tr>';$('mmExport').disabled=!myMapsResults.length;$('mmExportMissing').disabled=true;$('mmBatchExport').disabled=!myMapsResults.length;
 }catch(e){$('mmSummary').textContent='Gagal memproses: '+e.message;toast('Gagal: '+e.message);console.error(e);}
};

/* LPD is linked to master customer location and DA cover dimensions. */
lpdCurrentWhere=function(){
 const clauses=[],params=[],q=String($('lpdSearch')?.value||'').trim();if(q){const like='%'+q+'%';clauses.push('(kd_customer LIKE ? OR nama_customer LIKE ? OR nomor_faktur LIKE ? OR nama_da LIKE ? OR kd_da LIKE ? OR da_asal LIKE ? OR nama_employee LIKE ? OR divisi LIKE ?)');params.push(...Array(8).fill(like));}
 for(const [id,col] of [['lpdFilterDepo','source_depot'],['lpdFilterDiv','divisi'],['lpdFilterDA','kd_da'],['lpdFilterDAAsal','da_asal']]){const v=document.getElementById(id)?.value;if(v){clauses.push(col+'=?');params.push(v);}}
 const lpdCover=document.getElementById('lpdFilterDACover')?.value;if(lpdCover){const cp=v96DaCoverPredicate('lpdOuter',lpdCover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}
 for(const [id,col] of [['lpdFilterKec','c.kecamatan'],['lpdFilterKel','c.kelurahan']]){const v=document.getElementById(id)?.value;if(v){clauses.push('EXISTS (SELECT 1 FROM customers c WHERE c.customer_code=lpd_records.kd_customer AND '+col+'=?)');params.push(v);}}
 const from=$('lpdDateFrom')?.value||'',to=$('lpdDateTo')?.value||'';if(from){clauses.push('date(tgl_faktur)>=date(?)');params.push(from);}if(to){clauses.push('date(tgl_faktur)<=date(?)');params.push(to);}return {sql:clauses.length?'WHERE '+clauses.join(' AND '):'',params};
};

/* Pecah Wilayah detail uses the same district/subdistrict and DA cover context. */
pwDetailSearchWhere=function(type){
 const clauses=[],params=[],q=pw$('pwDetailSearch').value.trim();if(q){const like='%'+q+'%';if(type==='usulan'||type==='gabung'||type==='rkp'){clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR divisi LIKE ? OR reason LIKE ? OR raw_json LIKE ?)');params.push(like,like,like,like,like);}else if(type==='dbnaik'){clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR ab2_da_asis LIKE ? OR ab2_da_tobe LIKE ? OR ab3_da_asis LIKE ? OR ab3_da_tobe LIKE ?)');params.push(...Array(6).fill(like));}else{clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR depo LIKE ? OR divisi LIKE ? OR team LIKE ? OR kecamatan LIKE ? OR da_asis LIKE ? OR da_tobe LIKE ? OR sumber_proses LIKE ?)');params.push(...Array(9).fill(like));}}
 if(type==='pecah'){const proc="(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)";for(const [id,col] of [['pwFilterDepo','d.depo'],['pwFilterDA','d.nama_da'],['pwFilterLPD',"''"],['pwFilterProses',proc],['pwFilterIdentifikasi','d.sumber_proses'],['pwFilterFinalAcc',"'-'"],['pwFilterKeputusan',proc],['pwFilterKec','d.kecamatan']]){const v=pw$(id)?.value;if(v){clauses.push('COALESCE(CAST('+col+' AS TEXT),\'\')=?');params.push(v);}}const kel=pw$('pwFilterKel')?.value;if(kel){clauses.push('EXISTS (SELECT 1 FROM customers c WHERE c.customer_code=d.customer_code AND c.kelurahan=?)');params.push(kel);}const cover=pw$('pwFilterDACover')?.value;if(cover){const cp=v96DaCoverPredicate('pw',cover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}}
 return {sql:clauses.length?' WHERE '+clauses.join(' AND '):'',params};
};

/* Input Survey Android: connect Depo, Kecamatan, Kelurahan, DA and DA Cover filters. */
function v96AddInputSurveyFilters(){
 v96EnsureFilter('v95FieldFilterDA','Semua DA','v95FieldFilterKelurahan');
 v96EnsureFilter('v95FieldFilterDACover','Semua DA Cover','v95FieldFilterDA');
}
const v96OldBuildSurveyCustomers=v95FieldBuildUniqueCustomers;
v95FieldActiveQuery=function(){
 return rows(`SELECT DISTINCT c.customer_code,c.customer_label,a.da_code,
  upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,
  upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi,
  COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,
  COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,
  COALESCE(c.gps_lat,a.gps_lat) AS gps_lat,COALESCE(c.gps_lon,a.gps_lon) AS gps_lon,
  COALESCE(NULLIF(trim(c.gps),''),NULLIF(trim(a.gps),''),'') AS gps
  FROM assignments a JOIN customers c ON c.customer_code=a.customer_code
  JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))
  WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
   AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
   AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
   AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
    OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))`);
};
v95FieldBuildUniqueCustomers=function(){
 const raw=v95FieldActiveQuery(),map=new Map();
 for(const r of raw){
  const code=String(r.customer_code||'').trim();if(!code)continue;
  let x=map.get(code);
  if(!x){let label=String(r.customer_label||code).trim();label=label.replace(new RegExp('^'+code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[-\\s]*','i'),'').trim()||code;x={customer_code:code,customer_label:label,depos:new Set(),divisions:new Set(),kecamatans:new Set(),kelurahans:new Set(),das:new Set(),daCovers:new Set(),lat:null,lon:null};map.set(code,x);}
  if(r.depo)x.depos.add(String(r.depo).trim());if(r.divisi)x.divisions.add(String(r.divisi).trim());if(r.kecamatan){x.kecamatans.add(String(r.kecamatan).trim());v96CoverCodesForLocation(r.depo,r.kecamatan).forEach(d=>x.daCovers.add(d));}if(r.kelurahan)x.kelurahans.add(String(r.kelurahan).trim());if(r.da_code)x.das.add(String(r.da_code).trim());
  if(x.lat===null||x.lon===null){const point=v95FieldParseCoordinates(r.gps_lat,r.gps_lon,r.gps);if(point){x.lat=point.lat;x.lon=point.lon;}}
 }
 return [...map.values()].map(x=>({customer_code:x.customer_code,customer_label:x.customer_label,depo:[...x.depos].join(', '),divisi:[...x.divisions].join(', '),depos:[...x.depos].sort(),divisions:[...x.divisions].sort(),kecamatan:[...x.kecamatans].join(', '),kelurahan:[...x.kelurahans].join(', '),kecamatans:[...x.kecamatans].sort(),kelurahans:[...x.kelurahans].sort(),das:[...x.das].sort(),daCovers:[...x.daCovers].sort(),lat:x.lat,lon:x.lon}));
};
v95FieldSelectedFilterValues=function(){return {
 depo:document.getElementById('v95FieldFilterDepo')?.value||'',
 kecamatan:document.getElementById('v95FieldFilterKecamatan')?.value||'',
 kelurahan:document.getElementById('v95FieldFilterKelurahan')?.value||'',
 da:document.getElementById('v95FieldFilterDA')?.value||'',
 daCover:document.getElementById('v95FieldFilterDACover')?.value||''
};};
v95FieldPopulateFilters=function(){
 const selected=v95FieldSelectedFilterValues();
 const specs=[
  ['v95FieldFilterDepo','depo','depos','Semua Depo'],
  ['v95FieldFilterKecamatan','kecamatan','kecamatans','Semua Kecamatan'],
  ['v95FieldFilterKelurahan','kelurahan','kelurahans','Semua Kelurahan'],
  ['v95FieldFilterDA','da','das','Semua DA'],
  ['v95FieldFilterDACover','daCover','daCovers','Semua DA Cover']
 ];
 for(const [id,key,field,label] of specs){
  let list=v95FieldActiveCustomers.filter(x=>specs.every(([otherId,otherKey,otherField])=>{if(otherId===id||!selected[otherKey])return true;if(otherKey==='da')return (x.das||[]).includes(selected[otherKey]);if(otherKey==='daCover')return (x.daCovers||[]).includes(selected[otherKey]);return (x[otherField]||[]).includes(selected[otherKey]);}));
  let values=list.flatMap(x=>x[field]||[]);
  v95FieldFillOneFilter(id,values,label);
 }
};
v95FieldFilteredCustomers=function(searchText=''){
 const q=String(searchText||'').trim().toLowerCase(),f=v95FieldSelectedFilterValues();
 let list=v95FieldActiveCustomers.filter(x=>(!q||[x.customer_code,x.customer_label,x.depo,x.divisi,x.kecamatan,x.kelurahan,(x.das||[]).join(' ')].some(v=>String(v||'').toLowerCase().includes(q)))&&
  (!f.depo||(x.depos||[]).includes(f.depo))&&(!f.kecamatan||(x.kecamatans||[]).includes(f.kecamatan))&&(!f.kelurahan||(x.kelurahans||[]).includes(f.kelurahan))&&(!f.da||(x.das||[]).includes(f.da))&&(!f.daCover||(x.daCovers||[]).includes(f.daCover)));
 if(v95FieldPhoneGps)list=list.map(x=>({...x,distanceKm:x.lat===null?null:v95FieldHaversineKm(v95FieldPhoneGps,{lat:x.lat,lon:x.lon})})).sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
 return list;
};
function v96BindInputSurveyFilters(){
 v96AddInputSurveyFilters();
 for(const id of ['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan','v95FieldFilterDA','v95FieldFilterDACover']){
  const el=document.getElementById(id);if(!el||el.dataset.v96Bound)return;el.dataset.v96Bound='1';el.addEventListener('change',event=>{event.stopImmediatePropagation();
   const order=['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan','v95FieldFilterDA','v95FieldFilterDACover'],idx=order.indexOf(id);
   if(idx>=0)for(const child of order.slice(idx+1)){const node=document.getElementById(child);if(node)node.value='';}
   v95FieldPopulateFilters();v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
  },true);
 }
}

/* Apply the additional shared dimensions to existing modules that have their own legacy renderers. */
const v96OldLoadSales=loadSales;
loadSales=function(){
 v96OldLoadSales();
 const kec=$('salesKec')?.value||'',kel=$('salesKel')?.value||'',cover=$('salesDACover')?.value||'';
 if(!kec&&!kel&&!cover)return;
 const clauses=[],params=[];if(kec){clauses.push("COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)=?");params.push(kec);}if(kel){clauses.push("COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)=?");params.push(kel);}if(cover){const cp=v96DaCoverPredicate('sales',cover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}
 const allowed=new Set(rows('SELECT DISTINCT a.da_code FROM assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE '+clauses.join(' AND '),params).map(x=>String(x.da_code)));
 document.querySelectorAll('#salesRows tr[data-da]').forEach(tr=>tr.hidden=!allowed.has(tr.dataset.da));
};
const v96OldLoadCover=loadCover;
loadCover=function(){
 v96OldLoadCover();
 const depo=$('coverDepo')?.value||'',kec=$('coverKec')?.value||'',da=$('coverDA')?.value||'';
 const where=[],params=[];
 if(depo){where.push('upper(trim(ac.depo))=upper(trim(?))');params.push(depo);}
 if(kec){where.push('(upper(trim(ac.kecamatan1))=upper(trim(?)) OR upper(trim(ac.kecamatan2))=upper(trim(?)))');params.push(kec,kec);}
 if(da){const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];where.push('('+fields.map(f=>"instr(upper(COALESCE(ac."+f+",'')),upper(?))>0").join(' OR ')+')');params.push(...Array(fields.length).fill(da));}
 const allowed=new Set(rows('SELECT ac.id FROM area_cover ac'+(where.length?' WHERE '+where.join(' AND '):''),params).map(r=>String(r.id)));
 document.querySelectorAll('#coverRows tr[data-cover-id]').forEach(tr=>tr.hidden=!allowed.has(String(tr.dataset.coverId)));
};

const v96OldRrBuild=rrBuild;
rrBuild=function(){
 v96OldRrBuild();
 const kec=$('rrKec')?.value||'',kel=$('rrKel')?.value||'',cover=$('rrDACover')?.value||'';
 if(!kec&&!kel&&!cover)return;
 const body=$('rrBody');if(!body)return;
 const allRows=[...body.querySelectorAll('tr')].filter(tr=>tr.querySelector('.rr-remove-da'));
 const codes=allRows.map(tr=>tr.querySelector('.rr-remove-da')?.dataset.da||tr.cells[0]?.textContent?.trim()).filter(Boolean);
 if(!codes.length){if($('rrCountDA'))$('rrCountDA').textContent='0';if($('rrCountAssignments'))$('rrCountAssignments').textContent='0';return;}
 const where=[`a.da_code IN (${codes.map(()=>'?').join(',')})`,"upper(trim(COALESCE(s.divisi,a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')","CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6","a.minggu IN ('1-3','2-4','1-2-3-4')"],params=[...codes];
 if(kec){where.push("COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)=?");params.push(kec);}
 if(kel){where.push("COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)=?");params.push(kel);}
 if(cover){const cp=v96DaCoverPredicate('route',cover);if(cp){where.push(cp.sql);params.push(...cp.params);}}
 const base=`FROM assignments a JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) LEFT JOIN customers c ON c.customer_code=a.customer_code WHERE ${where.join(' AND ')}`;
 const counts=rows(`WITH base AS (SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,a.minggu ${base}), expanded AS (
  SELECT da_code,customer_code,rute,'1-3' pekan FROM base WHERE minggu IN ('1-3','1-2-3-4')
  UNION ALL SELECT da_code,customer_code,rute,'2-4' pekan FROM base WHERE minggu IN ('2-4','1-2-3-4')
 ) SELECT da_code,pekan,rute,COUNT(DISTINCT customer_code) jumlah FROM expanded GROUP BY da_code,pekan,rute`,params);
 const districts=rows(`WITH base AS (SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,a.minggu,COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'(Kecamatan tidak tercatat)') kecamatan ${base}), expanded AS (
  SELECT da_code,customer_code,rute,'1-3' pekan,kecamatan FROM base WHERE minggu IN ('1-3','1-2-3-4')
  UNION ALL SELECT da_code,customer_code,rute,'2-4' pekan,kecamatan FROM base WHERE minggu IN ('2-4','1-2-3-4')
 ) SELECT da_code,pekan,rute,kecamatan,COUNT(DISTINCT customer_code) jumlah FROM expanded GROUP BY da_code,pekan,rute,kecamatan ORDER BY da_code,pekan,rute,jumlah DESC,kecamatan COLLATE NOCASE`,params);
 const countMap=new Map(counts.map(r=>[`${r.da_code}|${r.pekan}|${r.rute}`,Number(r.jumlah)||0]));
 const districtMap=new Map();for(const r of districts){const key=`${r.da_code}|${r.pekan}|${r.rute}`;if(!districtMap.has(key))districtMap.set(key,`${r.kecamatan} (${Number(r.jumlah)||0})`);}
 const totalCols=Array(12).fill(0);let grand=0,combo=0,visible=0;
 for(const tr of allRows){
  const code=tr.querySelector('.rr-remove-da')?.dataset.da||tr.cells[0]?.textContent?.trim();let sum=0,any=false;
  let index=0;
  for(const week of ['1-3','2-4'])for(let route=1;route<=6;route++,index++){
   const key=`${code}|${week}|${route}`,n=countMap.get(key)||0;sum+=n;totalCols[index]+=n;if(n){any=true;combo++;}
   if(tr.cells[5+index])tr.cells[5+index].textContent=n?n.toLocaleString('id-ID'):'-';
   if(tr.cells[18+index]){const dest=districtMap.get(key)||'-';tr.cells[18+index].textContent=dest;tr.cells[18+index].title=dest;}
  }
  if(tr.cells[17])tr.cells[17].textContent=sum?sum.toLocaleString('id-ID'):'-';
  tr.hidden=!any;if(any){visible++;grand+=sum;}
 }
 const total=[...body.querySelectorAll('tr')].find(tr=>!tr.querySelector('.rr-remove-da')&&tr.cells[0]?.colSpan>=5);
 if(total){for(let i=0;i<12;i++)if(total.cells[1+i])total.cells[1+i].textContent=totalCols[i]?totalCols[i].toLocaleString('id-ID'):'-';if(total.cells[13])total.cells[13].textContent=grand.toLocaleString('id-ID');}
 if($('rrCountDA'))$('rrCountDA').textContent=visible.toLocaleString('id-ID');
 if($('rrCountAssignments'))$('rrCountAssignments').textContent=grand.toLocaleString('id-ID');
 if($('rrStatus'))$('rrStatus').textContent=`${visible} DA · ${combo} kombinasi DA-Rute-Pekan berisi data sesuai filter wilayah`;
};

const v96OldPwRenderDetail=pwRenderDetail;
pwRenderDetail=function(){
 const result=v96OldPwRenderDetail.apply(this,arguments);
 Promise.resolve(result).finally(()=>setTimeout(()=>{v96FilterRefreshAt.delete('pw');v96RefreshFilterGroup('pw',true);},0));
 return result;
};

/* Install regional filters after initial V95 render and after every cache re-open. */
const v96OldLpdRefreshFilters=lpdRefreshFilters;
lpdRefreshFilters=function(){v96OldLpdRefreshFilters.apply(this,arguments);v96RefreshFilterGroup('lpd');};
function v96CurrentPageGroup(pageId){
 return ({customers:'customer',mapPage:'map',myMapsPage:'maps',routeRecap:'route',sales:'sales',cover:'cover',lpdPage:'lpd',pecahWilayah:'pw'})[pageId]||null;
}
function v96RefreshCurrentPageFilters(pageId){
 const group=v96CurrentPageGroup(pageId);if(group){v96FilterRefreshAt.delete(group);v96RefreshFilterGroup(group,true);}
}
function v96LoadPage(pageId){
 if(!db)return;
 if(pageId==='pecahWilayah'&&typeof pwEnsureStore==='function')pwEnsureStore();
 if(pageId==='lpdPage'&&typeof lpdEnsureStore==='function')lpdEnsureStore();
 v96AddRegionalFilters();v96BindInputSurveyFilters();v96BindFilterEvents();v96BindResetControls();
 if(pageId==='routeRecap')rrFillFilters();
 v96RefreshCurrentPageFilters(pageId);
 if(pageId==='dashboard')dashboard();
 else if(pageId==='customers'){page=0;loadCustomers();}
 else if(pageId==='sales')loadSales();
 else if(pageId==='routeRecap'){rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();rrBuild();}
 else if(pageId==='cover')loadCover();
 else if(pageId==='mapPage'){/* map draws when the user presses the map button or changes a filter */}
 else if(pageId==='inputSurveyPage'){/* V95 setPage wrapper refreshes Input Survey once. */}
 else if(pageId==='lpdPage'){/* Existing V95 setPage wrapper initializes and renders LPD. */}
 else if(pageId==='pecahWilayah'){/* Existing V95 setPage wrapper prepares Pecah Wilayah and its local cache. */}
}
const v96OldAfterOpen=afterOpen;
afterOpen=function(){
 if(!db)return v96OldAfterOpen.apply(this,arguments);
 const c=val('SELECT COUNT(*) n FROM customers').n,a=val('SELECT COUNT(*) n FROM assignments').n,salesCount=val('SELECT COUNT(*) n FROM sales').n,v=val('SELECT COUNT(*) n FROM area_cover').n;
 if($('backupBtn'))$('backupBtn').disabled=false;if($('exportCustomer'))$('exportCustomer').disabled=false;if($('exportAllExcel'))$('exportAllExcel').disabled=false;
 if($('dbStatus'))$('dbStatus').innerHTML='<b>Database aktif.</b> '+Number(c).toLocaleString('id-ID')+' customer · '+Number(a).toLocaleString('id-ID')+' penugasan';
 if($('dbDetails'))$('dbDetails').innerHTML=`<p>Customer: <b>${Number(c).toLocaleString('id-ID')}</b></p><p>Penugasan DA: <b>${Number(a).toLocaleString('id-ID')}</b></p><p>Master DA: <b>${Number(salesCount).toLocaleString('id-ID')}</b></p><p>Area Cover: <b>${Number(v).toLocaleString('id-ID')}</b></p><p>Cache lokal aktif; ukuran database diperbarui saat backup.</p><p><b>Sumber utama:</b> Supabase Cloud · <b>Cache:</b> SQLite lokal / IndexedDB</p>`;
 try{rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();}catch(e){console.warn('Persiapan rekap rute:',e.message||e);}
 v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
 const active=document.querySelector('.page.active')?.id||'dashboard';
 if(active==='dashboard')dashboard();else v96LoadPage(active);
};

function v96WrapReset(id,extraIds,refresh){
 const button=document.getElementById(id);if(!button||button.dataset.v96ResetBound)return;
 const old=button.onclick;button.dataset.v96ResetBound='1';
 button.onclick=event=>{if(typeof old==='function')old.call(button,event);for(const fid of extraIds){const el=document.getElementById(fid);if(el)el.value='';}if(refresh){refresh();} };
}
function v96BindResetControls(){
 v96WrapReset('resetFilters',['fKec','fKel','fDACover'],()=>{v96FilterRefreshAt.delete('customer');v96RefreshFilterGroup('customer',true);page=0;loadCustomers();});
 v96WrapReset('resetMapFilters',['mapKel','mapDACover'],()=>{v96FilterRefreshAt.delete('map');v96RefreshFilterGroup('map',true);if(map)drawMap();});
 v96WrapReset('rrReset',['rrKec','rrKel','rrDACover'],()=>{v96FilterRefreshAt.delete('route');v96RefreshFilterGroup('route',true);rrBuild();});
 v96WrapReset('resetSalesFilters',['salesKec','salesKel','salesDACover'],()=>{v96FilterRefreshAt.delete('sales');v96RefreshFilterGroup('sales',true);loadSales();});
 v96WrapReset('resetCoverFilters',['coverKec','coverDA'],()=>{v96FilterRefreshAt.delete('cover');v96RefreshFilterGroup('cover',true);loadCover();});
 v96WrapReset('lpdReset',['lpdFilterKec','lpdFilterKel','lpdFilterDACover'],()=>{v96FilterRefreshAt.delete('lpd');v96RefreshFilterGroup('lpd',true);lpdPage=0;lpdRender();});
}
function v96BootUi(){v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',v96BootUi,{once:true});else v96BootUi();

// Keep the existing Sync button, but include both local outbox upload and server delta pull.
async function v96ManualSync(){
 const button=document.getElementById('v95SyncNow');if(button){button.disabled=true;button.textContent='Menyinkronkan…';}
 try{
  await v95SyncChanges();
  if(!v96DeltaEnabled){v95SetCloudStatus('Online · perubahan lokal tersimpan; jalankan migrasi SQL V96 untuk cache dan delta sync',false);if(typeof toast==='function')toast('Perubahan terkirim. Migrasi SQL V96 diperlukan untuk sinkronisasi delta.');return {changes:0,disabled:true};}
  const result=await v96SyncDelta();
  v95SetCloudStatus('Online · sinkronisasi selesai'+(result.changes?' · '+result.changes+' perubahan diterapkan':''),true);
  if(result.changes){v96DashboardAt=0;v96DashboardValue=null;dashboard();}
  if(typeof toast==='function')toast('Sinkronisasi selesai.');
  return result;
 }finally{if(button){button.disabled=false;button.textContent='↥ Sinkronkan';}}
}
const v96OriginalInit=init;
init=async function(){await v96OriginalInit.apply(this,arguments);const button=document.getElementById('v95SyncNow');if(button)button.onclick=()=>v96ManualSync().catch(e=>{alert('Sinkronisasi gagal: '+e.message);console.error(e);});};
window.__v96InitWrapped = true;
window.v96SyncNow=v96ManualSync;

/* ================= V96.3 LITE PERFORMANCE LAYER =================
   - Do not eagerly render every module after opening the database.
   - Load LPD / route-history / Pecah Wilayah tables only when those modules open.
   - First baseline fetches only core tables when the V96 change-log migration exists.
   - Dashboard uses the server aggregate RPC and a small cached summary; no large
     synchronous DISTINCT scan on the browser main thread.
   - Filter option refreshes are cached and cascade only to dependent filters.
*/
let v96LoadingTables = false;
let v96TableLoadQueue = Promise.resolve();
let v96LoadedTableNames = new Set();
let v96DashboardLitePromise = null;
let v96PendingChangedFilter = '';

function v96SetLoadedTables(target, names){
  const list=[...new Set((names||[]).filter(x=>V96_TABLES[x]))];
  target.run("INSERT OR REPLACE INTO _v96_sync_meta(meta_key,meta_value) VALUES('loaded_tables',?)",[JSON.stringify(list)]);
  return new Set(list);
}
function v96ReadLoadedTables(target){
  try{
    const row=rowsFromDb(target,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='loaded_tables'")[0];
    // V96.2 caches had a full baseline and no loaded_tables marker.
    if(!row)return new Set(Object.keys(V96_TABLES));
    const parsed=JSON.parse(row.meta_value||'[]');
    return new Set(Array.isArray(parsed)?parsed.filter(x=>V96_TABLES[x]):[]);
  }catch(e){return new Set(Object.keys(V96_TABLES));}
}
function v96SetRuntime(message){
  const el=document.getElementById('runtimeStatus');
  if(el)el.textContent=message;
}
function v96SetCloudUiReady(){
  v95ShowAuthWall(false);
  const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
  const login=document.getElementById('v95LoginForm');if(login)login.style.display='none';
  const signout=document.getElementById('v95SignOut');if(signout)signout.disabled=false;
  const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
  const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
}
function v96SetDatabaseInfo(){
  if(!db)return;
  const c=Number(val('SELECT COUNT(*) n FROM customers').n||0);
  const a=Number(val('SELECT COUNT(*) n FROM assignments').n||0);
  const s=Number(val('SELECT COUNT(*) n FROM sales').n||0);
  const v=Number(val('SELECT COUNT(*) n FROM area_cover').n||0);
  if($('backupBtn'))$('backupBtn').disabled=false;
  if($('exportCustomer'))$('exportCustomer').disabled=false;
  if($('exportAllExcel'))$('exportAllExcel').disabled=false;
  if($('dbStatus'))$('dbStatus').innerHTML='<b>Database aktif.</b> '+c.toLocaleString('id-ID')+' customer · '+a.toLocaleString('id-ID')+' penugasan';
  if($('dbDetails'))$('dbDetails').innerHTML=`<p>Customer: <b>${c.toLocaleString('id-ID')}</b></p><p>Penugasan DA: <b>${a.toLocaleString('id-ID')}</b></p><p>Master DA: <b>${s.toLocaleString('id-ID')}</b></p><p>Area Cover: <b>${v.toLocaleString('id-ID')}</b></p><p>Modul tambahan dimuat saat dibuka.</p><p><b>Sumber utama:</b> Supabase Cloud · <b>Cache:</b> SQLite lokal / IndexedDB</p>`;
}

// Serialize lazy table loads and pause delta application while a table snapshot is replaced.
async function v96EnsureTables(tableNames){
  const wanted=[...new Set((tableNames||[]).filter(t=>V96_TABLES[t]))];
  const task=async()=>{
    const missing=wanted.filter(t=>!v96LoadedTableNames.has(t));
    if(!missing.length)return;
    if(v96DeltaPromise){try{await v96DeltaPromise;}catch(e){console.warn('Menunggu delta sync:',e.message||e);}}
    v96LoadingTables=true;
    try{
      for(let index=0;index<missing.length;index++){
        const table=missing[index];
        v96SetRuntime(`Membuka data ${table}…`);
        const flagTable=rowsFromDb(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='_v96_flags'").length>0;
        if(flagTable)db.run('UPDATE _v96_flags SET remote_apply=1 WHERE id=1');
        try{
          db.run(`DELETE FROM "${table}"`);
          await v95LoadRemoteTable(db,table,index,missing.length);
          v96LoadedTableNames.add(table);
          v96SetLoadedTables(db,v96LoadedTableNames);
        }finally{
          if(flagTable)db.run('UPDATE _v96_flags SET remote_apply=0 WHERE id=1');
        }
      }
      // Export once after the module's required tables have all loaded.
      await v95OriginalPersist();
    }finally{v96LoadingTables=false;}
    v96SetRuntime('SQLite lokal aktif · data modul dimuat sesuai kebutuhan');
    if(v96DeltaEnabled){try{await v96SyncDelta();}catch(e){console.warn('Delta setelah lazy-load:',e.message||e);}}
  };
  const run=v96TableLoadQueue.then(task,task);
  v96TableLoadQueue=run.catch(()=>{});
  return run;
}

// Replace the old full-baseline boot. Existing V96.2 caches are preserved as-is;
// fresh installations download only core data and fetch specialist tables on demand.
const v96CoreTables=['customers','sales','assignments','area_cover'];
const v96PecahTables=['pw_area_adjustment_approval','pw_area_history','pw_area_map','pw_exclusions','pw_pw_review','pw_range_settings','pw_records','pw_runs','pw_uploads'];
const v96AllTableNames=Object.keys(V96_TABLES);
const v96BootBeforeLite=v95BootSession;
v95BootSession=async function(session){
  let candidate=null;
  try{
    const saved=await idbGet();
    if(saved){
      candidate=new SQL.Database(new Uint8Array(saved));
      if(v96ValidateCache(candidate)){
        v96EnsureMeta(candidate);
        if(v96CacheInitialized(candidate)){
          if(db){try{db.close();}catch(_){}}
          db=candidate;candidate=null;
          v96LoadedTableNames=v96ReadLoadedTables(db);
          // V96.2 caches are complete. Persist the marker once so they remain complete.
          v96SetLoadedTables(db,v96LoadedTableNames);
          v95Session=session;v95Hydrating=false;v95CloudReady=true;v96DeltaEnabled=true;
          v96InstallGuardedQueue(db,false);
          v96SetCloudUiReady();
          v96SetCloudStatus('Online · cache lokal aktif',true);
          v96SetRuntime('Cache SQLite lokal aktif · menyegarkan perubahan Supabase di latar belakang');
          afterOpen();
          await v95OriginalPersist();
          v96StartSyncWatch();
          // Network work runs after the page has been painted.
          setTimeout(()=>{
            Promise.resolve().then(async()=>{
              try{
                await v95SyncChanges();
                const result=await v96SyncDelta();
                v95SetCloudStatus('Online · cache tersinkron'+(result.changes?' · '+result.changes+' perubahan':''),true);
              }catch(e){v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda',false);console.warn('V96.3 background sync:',e.message||e);}
            });
          },0);
          return;
        }
      }
    }
  }catch(e){console.warn('Cache V96.3 tidak dapat dibuka; membuat baseline baru:',e.message||e);}
  try{candidate?.close();}catch(_){}

  let watermark=null;
  try{watermark=await v96RemoteMax();}
  catch(e){
    // Without the SQL change-log migration, retain the known V96 full-baseline path.
    console.warn('Migrasi delta V96 belum aktif; memakai baseline kompatibel:',e.message||e);
    await v96BootBeforeLite(session);
    if(db){
      v96EnsureMeta(db);v96LoadedTableNames=new Set(v96AllTableNames);v96SetLoadedTables(db,v96LoadedTableNames);
      v96InstallGuardedQueue(db,true);v96DeltaEnabled=false;
      await v95OriginalPersist();
      v96SetRuntime('Database aktif · jalankan migrasi SQL V96 untuk cache delta');
    }
    return;
  }

  const nextDb=new SQL.Database();
  try{
    nextDb.exec(V95_SQLITE_SCHEMA);
    v95Hydrating=true;v95CloudReady=false;v95Session=session;
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='block';
    const login=document.getElementById('v95LoginForm');if(login)login.style.display='none';
    v95SetLoadProgress(2,'Menyiapkan database inti CustomerStudio…');
    let total=0;
    for(let i=0;i<v96CoreTables.length;i++){
      const table=v96CoreTables[i];
      total+=await v95LoadRemoteTable(nextDb,table,i,v96CoreTables.length);
    }
    if(db){try{db.close();}catch(_){}}
    db=nextDb;
    v96EnsureMeta(db);
    v96LoadedTableNames=new Set(v96CoreTables);
    v96SetLoadedTables(db,v96LoadedTableNames);
    v96SetCursor(watermark);
    v96InstallGuardedQueue(db,false);
    v95Hydrating=false;v95CloudReady=true;v96DeltaEnabled=true;
    v96SetCloudUiReady();
    v96SetCloudStatus('Online · database inti aktif',true);
    v96SetRuntime(`Database inti aktif · ${total.toLocaleString('id-ID')} baris · modul tambahan dimuat saat dibuka`);
    await v95OriginalPersist();
    afterOpen();
    v96StartSyncWatch();
    setTimeout(()=>{
      Promise.resolve().then(async()=>{
        try{
          await v95SyncChanges();
          const result=await v96SyncDelta();
          v95SetCloudStatus('Online · database tersinkron'+(result.changes?' · '+result.changes+' perubahan':''),true);
        }catch(e){v95SetCloudStatus('Database lokal aktif · sinkronisasi tertunda',false);console.warn('V96.3 initial delta:',e.message||e);}
      });
    },0);
  }catch(e){
    v95Hydrating=false;v95CloudReady=false;v96DeltaEnabled=false;
    try{nextDb.close();}catch(_){}
    v95ShowAuthWall(true);
    const form=document.getElementById('v95LoginForm');if(form)form.style.display='block';
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    v95SetAuthStatus('Gagal memuat database inti: '+(e.message||String(e)),true);
    throw e;
  }
};

// Do not let delta polling run while a lazily loaded table is being replaced.
const v96SyncDeltaBeforeLite=v96SyncDelta;
v96SyncDelta=async function(){
  if(v96LoadingTables)return {changes:0,paused:true};
  return v96SyncDeltaBeforeLite.apply(this,arguments);
};

// Dashboard: paint a tiny local snapshot immediately, then refresh through the
// server-side RPC. Never scan/iterate 100k+ assignments synchronously in the browser.
function v96DashboardStorageKey(){return 'customerstudio-v96-dashboard-'+String(v95Session?.user?.id||'guest');}
function v96ReadDashboardStorage(){
  try{const raw=localStorage.getItem(v96DashboardStorageKey());if(!raw)return null;const x=JSON.parse(raw);if(!x||!Array.isArray(x.depoRows)||!Array.isArray(x.divRows))return null;return x;}catch(_){return null;}
}
function v96ShowDashboardLoading(message){
  const host=document.getElementById('v95ActiveByDepo');
  if(host)host.innerHTML=`<div class="muted" style="padding:12px">${v96Esc(message)}</div>`;
  const d=document.getElementById('v95ActiveByDivision');if(d&&!d.innerHTML.trim())d.innerHTML='<div class="muted">Menunggu ringkasan…</div>';
}
v96RenderActiveDashboard=async function(force=false){
  if(!db||!v95Client||!v95Session)return;
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');
  if(!host||!divHost||!quality)return;
  if(v96DashboardLitePromise&&!force)return v96DashboardLitePromise;
  let cached=v96DashboardValue||v96ReadDashboardStorage();
  if(cached){v96DashboardValue=cached;v95PaintActiveDashboard(cached);}
  else v96ShowDashboardLoading('Mengambil rekap customer aktif dari Supabase…');
  if(!force&&cached&&Date.now()-v96DashboardAt<45000)return cached;
  v96DashboardLitePromise=(async()=>{
    try{
      const {data,error}=await v95Client.rpc('v96_dashboard_active_summary');
      if(error)throw new Error(error.message||'RPC dashboard tidak tersedia');
      const value=Array.isArray(data)?data[0]:data;
      if(!value||!Array.isArray(value.depoRows)||!Array.isArray(value.divRows))throw new Error('Format ringkasan dashboard tidak sesuai. Pastikan migrasi SQL V96 sudah dijalankan.');
      v96DashboardValue=value;v96DashboardAt=Date.now();
      try{localStorage.setItem(v96DashboardStorageKey(),JSON.stringify(value));}catch(_){ }
      v95PaintActiveDashboard(value);
      return value;
    }catch(e){
      if(!cached){
        host.innerHTML=`<div class="notice">Rekap customer aktif belum dapat dimuat: ${v96Esc(e.message||e)}. Periksa migrasi SQL V96 dan koneksi Supabase.</div>`;
      }else{
        host.insertAdjacentHTML('beforeend',`<div class="hint">Menampilkan rekap tersimpan. Pembaruan cloud tertunda: ${v96Esc(e.message||e)}</div>`);
      }
      console.warn('Dashboard V96.3:',e.message||e);
      return cached||null;
    }finally{v96DashboardLitePromise=null;}
  })();
  return v96DashboardLitePromise;
};
v95RenderActiveDashboard=v96RenderActiveDashboard;

// Lazy module dependency map. Tables outside the core are downloaded only on entry.
const v96PageTables={
  importPage:['sales_name_update_log'],
  moveRoutePage:['move_route_history'],
  lpdPage:['lpd_records'],
  pecahWilayah:v96PecahTables
};
v96LoadPage=async function(pageId){
  if(!db)return;
  try{
    const required=v96PageTables[pageId]||[];
    if(required.length)await v96EnsureTables(required);
    if(!document.getElementById(pageId)?.classList.contains('active'))return;
    if(pageId==='pecahWilayah')pwEnsureStore();
    if(pageId==='lpdPage')lpdEnsureStore();
    v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
    v96RefreshCurrentPageFilters(pageId);
    if(pageId==='dashboard')dashboard();
    else if(pageId==='customers'){page=0;loadCustomers();}
    else if(pageId==='sales')loadSales();
    else if(pageId==='routeRecap'){rrFillFilters();rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();rrBuild();}
    else if(pageId==='cover')loadCover();
    else if(pageId==='mapPage'){if(map)setTimeout(()=>map.invalidateSize(true),100);}
    else if(pageId==='myMapsPage'){if(typeof fillMyMapsFilters==='function')fillMyMapsFilters();}
    else if(pageId==='moveRoutePage'){if(typeof mvLoadHistory==='function')mvLoadHistory();if(typeof mvRefreshDAOptions==='function')mvRefreshDAOptions();}
    else if(pageId==='lpdPage'){lpdEnsureStore();lpdRefreshSummary();lpdRender();}
    else if(pageId==='pecahWilayah'){pwEnsureStore();pwRefreshAll();}
    else if(pageId==='inputSurveyPage')v95FieldOpenPage();
    else if(pageId==='surveyLangganan')v95SurveyRefreshDates().catch(e=>console.warn('Survey Langganan:',e.message||e));
    else if(pageId==='importPage')updateMainImportSelection();
  }catch(e){
    console.error('Gagal membuka modul '+pageId+':',e);
    if(typeof toast==='function')toast('Gagal memuat modul '+pageId+': '+(e.message||e));
    v96SetRuntime('Modul '+pageId+' gagal dimuat: '+(e.message||e));
  }
};

// Replace nested setPage wrappers with one lightweight navigator. Module data is
// loaded before expensive module rendering begins.
setPage=function(p){
  const titles={dashboard:'Dashboard',customers:'Data Customer',importPage:'Import Data',sales:'Master Sales',routeRecap:'Rekap Rute DA',cover:'Area Cover',mapPage:'Peta Persebaran',myMapsPage:'My Maps Generator',moveRoutePage:'Pindah Rute & Cross Divisi',pecahWilayah:'Pecah Wilayah',lpdPage:'LPD',surveyLangganan:'Survey Langganan',inputSurveyPage:'Input Survey',about:'Status & Bantuan'};
  const subtitles={
    dashboard:'Ringkasan data customer, sales, dan persebaran wilayah.',
    customers:'Cari, filter, dan lihat detail setiap customer.',
    routeRecap:'Rekap penugasan DA berdasarkan rute dan pekan.',
    pecahWilayah:'Pengolahan usulan, naik turun toko, gabung langganan, dan simulasi perubahan area.',
    lpdPage:'Pengolahan dan pemantauan data LPD.',
    inputSurveyPage:'Aplikasi survey customer aktif · tampilan Android / mobile.',
    surveyLangganan:'Import tanggal survey dari web pusat dan export foto toko berdasarkan tanggal.'
  };
  if($('pageTitle'))$('pageTitle').textContent=titles[p]||'Customer Data Studio';
  if($('pageTitle')?.nextElementSibling)$('pageTitle').nextElementSibling.textContent=subtitles[p]||'Kelola dan analisis data customer.';
  document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===p));
  document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('active',x.dataset.page===p));
  setTimeout(()=>v96LoadPage(p),0);
  if(p==='mapPage')setTimeout(()=>{if(map)map.invalidateSize(true)},250);
};

// A lightweight afterOpen updates only database totals and the currently visible page.
afterOpen=function(){
  if(!db)return;
  v96SetDatabaseInfo();
  v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
  const active=document.querySelector('.page.active')?.id||'dashboard';
  if(active==='dashboard')dashboard();
  else v96LoadPage(active);
};

// Longer filter cache; on change, only descendants of the changed selector are refreshed.
pwRenderDetail=function(){return v96OldPwRenderDetail.apply(this,arguments);};
function v96RefreshOneFilter(group,id){
  const g=V96_FILTER_GROUPS[group];if(!g||!g.ids.includes(id))return;
  const filter=v96FilterWhere(group,id),col=V96_COLUMNS[id];
  try{
    let list=[];
    if(id==='coverKec'){
      const data=rows('SELECT kecamatan1,kecamatan2 FROM area_cover ac '+filter.sql,filter.params);
      list=[...new Set(data.flatMap(x=>[x.kecamatan1,x.kecamatan2]).map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    }else if(id==='coverDA'){
      const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
      const data=rows('SELECT '+fields.join(',')+' FROM area_cover ac '+filter.sql,filter.params);const set=new Set();
      data.forEach(r=>v96ExtractCoverCodes(r).forEach(x=>set.add(x)));list=[...set].sort();
    }else if(id.endsWith('DACover'))list=v96DaCoverOptionsForGroup(group,filter);
    else{
      let sql='SELECT DISTINCT '+col+' AS v FROM '+g.base+' '+filter.sql+(filter.sql?' AND ':' WHERE ')+'trim(COALESCE(CAST('+col+' AS TEXT),\'\'))<>\'\'';
      if(id==='mmHp')sql+=' AND CAST('+col+' AS INTEGER) BETWEEN 1 AND 6';
      sql+=' ORDER BY v COLLATE NOCASE LIMIT 3000';
      list=rows(sql,filter.params).map(x=>x.v);
    }
    v96SetSelectOptions(id,v96FilterPlaceholder(id),list);
  }catch(e){console.warn('V96 filter '+id+':',e.message||e);}
}
const v96RefreshGroupBase=v96RefreshFilterGroup;
document.addEventListener('change',event=>{
  const id=event.target?.id||'';
  if(Object.values(V96_FILTER_GROUPS).some(g=>g.ids.includes(id)))v96PendingChangedFilter=id;
},true);
v96RefreshFilterGroup=function(group,force=false){
  const changed=v96PendingChangedFilter;v96PendingChangedFilter='';
  const ids=V96_FILTER_GROUPS[group]?.ids||[];
  if(changed&&ids.includes(changed)){
    const order=V96_FILTER_ORDER[group]||ids;
    const start=order.indexOf(changed);
    const descendants=start>=0?order.slice(start+1):[];
    descendants.forEach(id=>v96RefreshOneFilter(group,id));
    v96FilterRefreshAt.set(group,Date.now());
    return;
  }
  const last=v96FilterRefreshAt.get(group)||0;
  if(!force&&Date.now()-last<30000)return;
  v96RefreshGroupBase(group,true);
  v96FilterRefreshAt.set(group,Date.now());
};
v96RefreshCurrentPageFilters=function(pageId){
  const group=v96CurrentPageGroup(pageId);
  if(group)v96RefreshFilterGroup(group,false);
};

// Debounce background snapshots; edits still sync to Supabase and persist locally,
// but a burst of keystrokes/updates no longer exports the entire SQLite database repeatedly.
v95ScheduleAutoPersist=function(statement){
  const text=String(statement||'').trim();
  if(!/^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(text)||/_v95_change_queue/i.test(text))return;
  if(v95Hydrating||!v95CloudReady||v96LoadingTables||v96ApplyingRemote)return;
  if(v95LocalTransactionOpen){v95PendingWrite=true;return;}
  if(v95AutoPersistTimer)clearTimeout(v95AutoPersistTimer);
  v95AutoPersistTimer=setTimeout(()=>{
    v95AutoPersistTimer=null;
    persist().catch(e=>console.warn('V96.3 autosave tertunda:',e.message||e));
  },4000);
};

v96SetRuntime('CustomerStudio V96.3 Lite · pemuatan modul sesuai kebutuhan');

})();
