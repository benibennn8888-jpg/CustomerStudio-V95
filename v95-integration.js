/* CustomerStudio V95 cloud bridge.
   Supabase is the canonical database; SQLite WASM is a local query/cache engine.
   Google Drive stores private image files. Never add secret/service_role credentials here.
*/
'use strict';
const V95_CFG = window.CDS_V95_CONFIG || {};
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
let v95LastChangeId = 0;
const V95_CACHE_VERSION = 2;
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
  const missing=[];
  if(!/^https:\/\//.test(V95_CFG.SUPABASE_URL||''))missing.push('SUPABASE_URL');
  if(!V95_CFG.SUPABASE_PUBLISHABLE_KEY||String(V95_CFG.SUPABASE_PUBLISHABLE_KEY).includes('ISI_'))missing.push('SUPABASE_PUBLISHABLE_KEY');
  if(!V95_CFG.GOOGLE_CLIENT_ID||String(V95_CFG.GOOGLE_CLIENT_ID).includes('ISI_'))missing.push('GOOGLE_CLIENT_ID');
  if(!V95_CFG.GOOGLE_API_KEY||String(V95_CFG.GOOGLE_API_KEY).includes('ISI_'))missing.push('GOOGLE_API_KEY');
  if(!V95_CFG.GOOGLE_PROJECT_NUMBER)missing.push('GOOGLE_PROJECT_NUMBER');
  return missing;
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
        for(const row of data)statement.run(cols.map(c=>row[c]===undefined?null:row[c]));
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
    );
    CREATE TABLE IF NOT EXISTS _v95_sync_control(
      id INTEGER PRIMARY KEY CHECK(id=1),
      suppress INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO _v95_sync_control(id,suppress) VALUES(1,0);`);
  for(const [table,meta] of Object.entries(V95_TABLES)){
    const pk=meta.pk, ti='"'+table+'"', pi='"'+pk+'"';
    const base='v95q_'+table.replace(/[^a-z0-9_]/gi,'_');
    // Rebuild triggers with a switch that prevents cloud-applied deltas from
    // being re-queued as local edits (which would otherwise echo forever).
    targetDb.run(`DROP TRIGGER IF EXISTS "${base}_i"; DROP TRIGGER IF EXISTS "${base}_u"; DROP TRIGGER IF EXISTS "${base}_d";`);
    targetDb.run(`CREATE TRIGGER "${base}_i" AFTER INSERT ON ${ti}
      WHEN COALESCE((SELECT suppress FROM _v95_sync_control WHERE id=1),0)=0
      BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U')
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
    targetDb.run(`CREATE TRIGGER "${base}_u" AFTER UPDATE ON ${ti}
      WHEN COALESCE((SELECT suppress FROM _v95_sync_control WHERE id=1),0)=0
      BEGIN
      INSERT INTO _v95_change_queue(table_name,pk_json,op)
      SELECT '${table}',json_quote(OLD.${pi}),'D' WHERE OLD.${pi} IS NOT NEW.${pi}
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D';
      INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U')
      ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
    targetDb.run(`CREATE TRIGGER "${base}_d" AFTER DELETE ON ${ti}
      WHEN COALESCE((SELECT suppress FROM _v95_sync_control WHERE id=1),0)=0
      BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(OLD.${pi}),'D')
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
function v95CacheMetaKey(userId){return `cds_v95_cache_${String(userId||'').replace(/[^a-z0-9_-]/gi,'_')}`;}
function v95ReadCacheMeta(userId){
  try{
    const raw=localStorage.getItem(v95CacheMetaKey(userId));
    if(!raw)return {version:V95_CACHE_VERSION,userId,lastLogId:0};
    const meta=JSON.parse(raw);
    if(meta.userId!==userId||meta.version!==V95_CACHE_VERSION)return {version:V95_CACHE_VERSION,userId,lastLogId:0};
    return {...meta,lastLogId:Number(meta.lastLogId||0)};
  }catch(_){return {version:V95_CACHE_VERSION,userId,lastLogId:0};}
}
function v95WriteCacheMeta(userId,lastLogId){
  v95LastChangeId=Number(lastLogId||0);
  try{localStorage.setItem(v95CacheMetaKey(userId),JSON.stringify({version:V95_CACHE_VERSION,userId,lastLogId:v95LastChangeId,savedAt:new Date().toISOString()}));}catch(e){console.warn('V95 cache checkpoint tidak dapat disimpan:',e);}
}
function v95LocalPkValue(table,value){
  const textKeys=new Set(['customers','sales','pw_range_settings']);
  if(textKeys.has(table))return String(value);
  const n=Number(value);return Number.isFinite(n)?n:value;
}
function v95PkJson(table,value){return JSON.stringify(v95LocalPkValue(table,value));}
async function v95TryRestoreLocalCache(userId){
  let saved=null,cacheDb=null;
  try{
    saved=await idbGet();
    if(!saved)return null;
    cacheDb=new SQL.Database(new Uint8Array(saved));
    const names=rowsFromDb(cacheDb,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
    const missing=Object.keys(V95_TABLES).filter(t=>!names.includes(t));
    if(missing.length)throw new Error('Cache belum lengkap: '+missing.join(', '));
    const c=Number(rowsFromDb(cacheDb,'SELECT COUNT(*) AS n FROM customers')[0]?.n||0);
    const a=Number(rowsFromDb(cacheDb,'SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
    const salesCount=Number(rowsFromDb(cacheDb,'SELECT COUNT(*) AS n FROM sales')[0]?.n||0);
    // Avoid mistaking an empty/old V94 browser database for a completed V95 cloud cache.
    if(c<1||a<1||salesCount<1)throw new Error('Cache V95 belum berisi snapshot cloud lengkap.');
    const meta=v95ReadCacheMeta(userId);
    return {db:cacheDb,lastLogId:meta.lastLogId,counts:{customers:c,assignments:a,sales:salesCount}};
  }catch(e){
    if(cacheDb){try{cacheDb.close()}catch(_){}}
    console.info('V95 cache lokal belum dapat dipakai; akan mengambil snapshot cloud:',e.message||e);
    return null;
  }
}
async function v95PullRemoteChanges(fromId=v95LastChangeId){
  if(!db||!v95Client||!v95Session)return {lastId:Number(fromId||0),applied:0};
  let cursor=Number(fromId||0),applied=0,pageNo=0;
  for(;;){
    const {data:events,error}=await v95Client.from('v95_change_log')
      .select('id,table_name,pk_value,operation')
      .eq('owner_id',v95Session.user.id)
      .gt('id',cursor).order('id',{ascending:true}).range(0,499);
    if(error)throw new Error('Gagal mengambil perubahan cloud: '+error.message+' (pastikan V95_Cache_Incremental_Sync.sql sudah dijalankan)');
    if(!events||!events.length)break;
    cursor=Number(events[events.length-1].id||cursor);
    const latest=new Map();
    for(const event of events){
      if(!V95_TABLES[event.table_name])continue;
      const key=String(event.table_name)+'|'+String(event.pk_value);
      latest.set(key,event);
    }
    const grouped=new Map();
    for(const event of latest.values()){
      if(!grouped.has(event.table_name))grouped.set(event.table_name,[]);
      grouped.get(event.table_name).push(event);
    }
    for(const [table,items] of grouped){
      const meta=V95_TABLES[table];
      const localCols=rowsFromDb(db,`PRAGMA table_info("${table}")`).map(x=>x.name);
      const upserts=items.filter(x=>x.operation!=='D');
      const deletes=items.filter(x=>x.operation==='D');
      const fetched=[];
      for(const chunk of v95Chunks(upserts.map(x=>v95LocalPkValue(table,x.pk_value)),100)){
        if(!chunk.length)continue;
        const {data,error}=await v95Client.from(table).select(localCols.join(',')).in(meta.pk,chunk);
        if(error)throw new Error(`${table} delta: ${error.message}`);
        if(data?.length)fetched.push(...data);
      }
      const found=new Set(fetched.map(r=>String(r[meta.pk])));
      const deleteKeys=new Set(deletes.map(x=>String(v95LocalPkValue(table,x.pk_value))));
      for(const item of upserts){
        const k=String(v95LocalPkValue(table,item.pk_value));
        if(!found.has(k))deleteKeys.add(k); // row was deleted after its log event
      }
      const insertSql=`INSERT OR REPLACE INTO "${table}" (${localCols.map(c=>'"'+c+'"').join(',')}) VALUES (${localCols.map(()=>'?').join(',')})`;
      const insert=db.prepare(insertSql);
      const wasHydrating=v95Hydrating;
      v95Hydrating=true;
      try{
        db.run('UPDATE _v95_sync_control SET suppress=1 WHERE id=1');
        db.run('BEGIN');
        for(const key of deleteKeys)db.run(`DELETE FROM "${table}" WHERE "${meta.pk}"=?`,[v95LocalPkValue(table,key)]);
        for(const row of fetched)insert.run(localCols.map(c=>row[c]===undefined?null:row[c]));
        db.run('COMMIT');
        db.run('UPDATE _v95_sync_control SET suppress=0 WHERE id=1');
        applied+=items.length;
      }catch(e){try{db.run('ROLLBACK')}catch(_){}try{db.run('UPDATE _v95_sync_control SET suppress=0 WHERE id=1')}catch(_){}throw e;}
      finally{insert.free();v95Hydrating=wasHydrating;}
    }
    v95WriteCacheMeta(v95Session.user.id,cursor);
    await v95OriginalPersist();
    pageNo++;
    if(events.length<500)break;
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  v95WriteCacheMeta(v95Session.user.id,cursor);
  if(applied)console.info(`V95: ${applied.toLocaleString('id-ID')} perubahan cloud diterapkan dari ${pageNo} batch.`);
  return {lastId:cursor,applied};
}
async function v95SyncBothWays(){
  await v95SyncChanges();
  const result=await v95PullRemoteChanges(v95LastChangeId);
  await v95OriginalPersist();
  v95SetCloudStatus(result.applied?`Online · ${result.applied.toLocaleString('id-ID')} perubahan terbaru diterapkan`:'Online · data lokal dan cloud sudah sinkron',true);
  return result;
}
persist=async function(){
  if(!db)return;
  // Module afterOpen hooks call persist during startup. Boot itself performs
  // one deliberate save when needed; avoid exporting the entire 170MB cache twice.
  if(v95Hydrating)return;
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
  v95SetLoadProgress(2,'Memeriksa cache lokal browser…');
  if(db){try{db.close()}catch(_){}db=null;}

  // Restore the previously downloaded 263k+ assignment snapshot from IndexedDB.
  // This is the normal path on the same browser after its first successful login.
  const cached=await v95TryRestoreLocalCache(session.user.id);
  try{
    if(cached){
      db=cached.db;
      v95LastChangeId=cached.lastLogId;
      v95InstallChangeQueue(db);
      v95SetLoadProgress(58,`Cache lokal siap: ${cached.counts.assignments.toLocaleString('id-ID')} assignment. Menyiapkan modul…`);
      afterOpen();
      v95Hydrating=false;
      v95CloudReady=true;
      v95SetLoadProgress(78,'Mengirim perubahan lokal dan mengambil perubahan cloud terbaru…');
      try{
        await v95SyncChanges();
        const delta=await v95PullRemoteChanges(v95LastChangeId);
        v95SetCloudStatus(delta.applied?`Online · cache lokal + ${delta.applied.toLocaleString('id-ID')} perubahan cloud`:'Online · cache lokal sudah terbaru',true);
      }catch(syncErr){
        // Keep the usable local snapshot available; the status makes delayed cloud sync visible.
        v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda',false);
        console.warn('V95 cache opened, cloud delta pending:',syncErr);
      }
      v95ShowAuthWall(false);
      const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=false;
      const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Cache browser aktif · Supabase menyimpan database utama';
      const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
      const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
      const about=document.getElementById('dbDetails');if(about&&!about.dataset.v95CloudInfo){about.innerHTML+='<p><b>Sumber utama:</b> Supabase Cloud</p><p><b>Cache browser:</b> IndexedDB · delta sync</p>';about.dataset.v95CloudInfo='1';}
      return;
    }

    // First login on this browser/device: download the full cloud snapshot once.
    const nextDb=new SQL.Database();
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
    v95SetLoadProgress(94,`Snapshot awal selesai: ${total.toLocaleString('id-ID')} baris. Menyiapkan modul V94…`);
    afterOpen();
    await v95OriginalPersist();
    v95Hydrating=false;
    v95CloudReady=true;
    await v95SyncChanges();
    // Start at zero so changes made while the initial snapshot was downloading are not missed.
    const delta=await v95PullRemoteChanges(0);
    v95WriteCacheMeta(session.user.id,delta.lastId);
    await v95OriginalPersist();
    v95ShowAuthWall(false);
    const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=false;
    v95SetCloudStatus('Online · snapshot cloud tersimpan di cache browser',true);
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Supabase PostgreSQL aktif · cache IndexedDB siap untuk pembukaan berikutnya';
    const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
    const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
    const about=document.getElementById('dbDetails');if(about&&!about.dataset.v95CloudInfo){about.innerHTML+='<p><b>Sumber utama:</b> Supabase Cloud</p><p><b>Cache browser:</b> IndexedDB · delta sync</p>';about.dataset.v95CloudInfo='1';}
  }catch(e){
    v95Hydrating=false;v95CloudReady=false;
    if(db){try{db.close()}catch(_){ }db=null;}
    document.getElementById('v95LoginForm').style.display='block';
    document.getElementById('v95LoadProgress').style.display='none';
    v95SetAuthStatus('Gagal menyiapkan database cloud: '+(e.message||String(e))+'\nPeriksa koneksi, RLS, dan struktur tabel. Data Supabase tidak dihapus.',true);
    console.error('V95 cloud boot failed:',e);
    throw e;
  }
}
async function v95Init(){
  try{
    if(!window.initSqlJs)throw new Error('SQLite WASM belum termuat.');
    SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/'+f});
    const missing=v95ConfigCheck();
    if(missing.length){v95ShowAuthWall(true);v95SetAuthStatus('Konfigurasi belum lengkap: '+missing.join(', ')+'. Isi file v95-config.js terlebih dahulu.',true);return;}
    if(!window.supabase?.createClient)throw new Error('Supabase JS library belum termuat.');
    v95Client=window.supabase.createClient(V95_CFG.SUPABASE_URL,V95_CFG.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const form=document.getElementById('v95LoginForm');
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const email=document.getElementById('v95LoginEmail').value.trim();
      const password=document.getElementById('v95LoginPassword').value;
      const btn=document.getElementById('v95LoginButton');btn.disabled=true;
      v95SetAuthStatus('Memverifikasi akun pemilik…');
      try{
        const {data,error}=await v95Client.auth.signInWithPassword({email,password});
        if(error)throw error;
        await v95BootSession(data.session);
      }catch(err){document.getElementById('v95LoginForm').style.display='block';document.getElementById('v95LoadProgress').style.display='none';v95SetAuthStatus('Login / persiapan database gagal: '+(err.message||err),true);}
      finally{btn.disabled=false;}
    });
    document.getElementById('v95SyncNow').onclick=async()=>{const b=document.getElementById('v95SyncNow');b.disabled=true;try{const r=await v95SyncBothWays();toast(r.applied?`Sinkron selesai. ${r.applied.toLocaleString('id-ID')} perubahan diterima.`:'Sinkron selesai. Data sudah terbaru.')}catch(e){alert('Sinkronisasi belum berhasil: '+e.message)}finally{b.disabled=!v95CloudReady;}};
    document.getElementById('v95SignOut').onclick=async()=>{if(!confirm('Keluar dari CustomerStudio V95? Perubahan yang belum tersinkron akan tetap berada di cache browser ini.'))return;await v95Client.auth.signOut();v95CloudReady=false;v95Session=null;v95ShowAuthWall(true);document.getElementById('v95LoginForm').style.display='block';document.getElementById('v95LoadProgress').style.display='none';v95SetAuthStatus('Kamu sudah keluar. Masuk kembali untuk memuat database cloud.');};
    const {data,error}=await v95Client.auth.getSession();if(error)throw error;
    if(data.session)await v95BootSession(data.session);
    else{v95ShowAuthWall(true);v95SetAuthStatus('Masuk menggunakan akun pemilik yang sudah dibuat di Supabase Authentication.');}
  }catch(e){v95ShowAuthWall(true);v95SetAuthStatus('Inisialisasi V95 gagal: '+(e.message||e),true);console.error(e);}
}

// ---------------- Google Drive + private photo history ----------------
function v95LoadScript(url){return new Promise((resolve,reject)=>{if([...document.scripts].some(s=>s.src===url)){resolve();return;}const s=document.createElement('script');s.src=url;s.async=true;s.onload=resolve;s.onerror=()=>reject(new Error('Gagal memuat '+url));document.head.appendChild(s);});}
async function v95GetGoogleToken(){
  if(v95GoogleAccessToken&&Date.now()<v95GoogleTokenExpires-60000)return v95GoogleAccessToken;
  await v95LoadScript('https://accounts.google.com/gsi/client');
  return new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:V95_CFG.GOOGLE_CLIENT_ID,
      scope:'https://www.googleapis.com/auth/drive.file',
      callback:resp=>{
        if(resp.error){reject(new Error(resp.error_description||resp.error));return;}
        v95GoogleAccessToken=resp.access_token;
        v95GoogleTokenExpires=Date.now()+(Number(resp.expires_in||3600)*1000);
        sessionStorage.setItem('v95GoogleConsentDone','1');
        resolve(v95GoogleAccessToken);
      },
      error_callback:err=>reject(new Error(err.message||'Google OAuth gagal'))
    });
    client.requestAccessToken({prompt: sessionStorage.getItem('v95GoogleConsentDone') === '1' ? '' : 'consent'});
  });
}
async function v95LoadPicker(){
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
  const el=document.getElementById('v95FolderStatus');if(!el)return;
  try{
    const [store,visit]=await Promise.all([v95GetSetting('drive_folder_store'),v95GetSetting('drive_folder_visit')]);
    el.textContent=`Folder Foto Toko: ${store?'sudah terhubung':'belum dipilih'}\nFolder Foto Kunjungan: ${visit?'sudah terhubung':'belum dipilih'}`;
  }catch(e){el.textContent=e.message;}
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
async function v95UploadPhoto(code,type){
  const isStore=type==='STORE';
  const fileInput=document.getElementById(isStore?'v95StorePhotoFile':'v95VisitPhotoFile');
  const file=fileInput?.files?.[0];if(!file)throw new Error('Pilih foto terlebih dahulu.');
  // Obtain token before awaiting compression to preserve the user-gesture authorization flow.
  const token=await v95GetGoogleToken();
  const folderId=await v95GetSetting(isStore?'drive_folder_store':'drive_folder_visit');
  if(!folderId)throw new Error(`Folder ${isStore?'Foto Toko':'Foto Kunjungan'} belum dipilih. Tekan tombol Pilih Folder terlebih dahulu.`);
  const photoDate=new Date();const compressed=await v95CompressImage(file);
  const customer=rows('SELECT customer_label FROM customers WHERE customer_code=?',[code])[0]||{};
  const label=v95SafeName(String(customer.customer_label||'').replace(code+'-',''));
  const cat=isStore?document.getElementById('v95PhotoCategory').value:null;
  const suffix=isStore?`#${cat}`:'#KUNJUNGAN';
  const fileName=`${code}-${label}${suffix}_${v95FileStamp(photoDate)}.jpg`;
  const uploaded=await v95DriveUpload(token,folderId,fileName,compressed);
  const meta={owner_id:v95Session.user.id,customer_code:code,photo_type:type,category:cat,drive_file_id:uploaded.id,file_name:fileName,mime_type:'image/jpeg',file_size_bytes:compressed.size,captured_at:photoDate.toISOString(),notes:isStore?null:(document.getElementById('v95VisitNotes')?.value||'').trim(),is_latest:isStore};
  try{
    if(isStore){
      const {error:updateError}=await v95Client.from('customer_photos').update({is_latest:false}).eq('customer_code',code).eq('photo_type','STORE').eq('category',cat).eq('is_latest',true);
      if(updateError)throw updateError;
    }
    const {error:insertError}=await v95Client.from('customer_photos').insert(meta);
    if(insertError)throw insertError;
  }catch(e){
    // Avoid an orphaned Drive file when metadata cannot be recorded.
    try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}
    throw new Error('Foto sudah diunggah ke Drive, tetapi metadata Supabase gagal disimpan: '+(e.message||e));
  }
  fileInput.value='';if(!isStore&&document.getElementById('v95VisitNotes'))document.getElementById('v95VisitNotes').value='';
  await v95RenderCustomerPhotos(code);
  return fileName;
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
async function v95RenderCustomerPhotos(code){
  v95CurrentPhotoCode=code;
  const storeHost=document.getElementById('v95StorePhotoCards');
  if(!storeHost)return;
  storeHost.innerHTML='<span class="muted small">Memuat metadata foto…</span>';
  try{
    const {data,error}=await v95Client.from('customer_photos').select('*').eq('customer_code',code).order('captured_at',{ascending:false});
    if(error)throw error;
    v95PhotoRowsCache=data||[];
    const categories=[['LRR','Tampak luar'],['DLM','Tampak dalam'],['CHL','Chiller / Frozen'],['PJG','Pajangan']];
    storeHost.innerHTML=categories.map(([cat,label])=>{
      const latest=v95PhotoRowsCache.find(x=>x.photo_type==='STORE'&&x.category===cat&&x.is_latest)||v95PhotoRowsCache.find(x=>x.photo_type==='STORE'&&x.category===cat);
      return `<div class="v95-photo-card"><div style="aspect-ratio:4/3;background:var(--line);border-radius:7px;display:flex;align-items:center;justify-content:center;color:var(--muted)">${latest?'Foto tersimpan':'Belum ada foto'}</div><b>${label} · #${cat}</b><small>${latest?esc(v95PhotoDate(latest.captured_at)):'Belum diunggah'}</small>${latest?`<button type="button" data-v95-view="${esc(latest.drive_file_id)}" data-v95-name="${esc(latest.file_name)}">Lihat foto terbaru</button>`:''}</div>`;
    }).join('');
    const storeHist=v95PhotoRowsCache.filter(x=>x.photo_type==='STORE'&&!x.is_latest).sort((a,b)=>new Date(b.captured_at||0)-new Date(a.captured_at||0));
    const visitHist=v95PhotoRowsCache.filter(x=>x.photo_type==='VISIT').sort((a,b)=>new Date(b.captured_at||0)-new Date(a.captured_at||0));
    v95RenderPhotoHistory(storeHist,document.getElementById('v95StorePhotoHistory'));
    v95RenderPhotoHistory(visitHist,document.getElementById('v95VisitPhotoHistory'));
    await v95ShowFolderStatus();
  }catch(e){storeHost.innerHTML=`<div class="notice">Gagal memuat foto: ${esc(e.message||e)}. Pastikan tabel customer_photos dan app_settings sudah tersedia.</div>`;}
}
function v95BindCustomerPhotos(code){
  const panel=document.getElementById('v95CustomerPhotoPanel');if(!panel)return;
  if(v95PreviewUrl){URL.revokeObjectURL(v95PreviewUrl);v95PreviewUrl='';}
  const preview=document.getElementById('v95PhotoPreview');if(preview)preview.classList.remove('show');
  v95RenderCustomerPhotos(code);
  document.getElementById('v95UploadStorePhoto').onclick=async()=>{const b=document.getElementById('v95UploadStorePhoto');b.disabled=true;try{const name=await v95UploadPhoto(code,'STORE');toast('Foto toko disimpan: '+name);}catch(e){alert('Upload foto toko gagal: '+e.message);}finally{b.disabled=false;}};
  document.getElementById('v95UploadVisitPhoto').onclick=async()=>{const b=document.getElementById('v95UploadVisitPhoto');b.disabled=true;try{const name=await v95UploadPhoto(code,'VISIT');toast('Foto kunjungan disimpan: '+name);}catch(e){alert('Upload foto kunjungan gagal: '+e.message);}finally{b.disabled=false;}};
  document.getElementById('v95ConnectDrive').onclick=async()=>{try{await v95GetGoogleToken();toast('Google Drive berhasil dihubungkan.');await v95ShowFolderStatus();}catch(e){alert('Google Drive belum terhubung: '+e.message);}};
  document.getElementById('v95ChooseStoreFolder').onclick=()=>v95ChooseDriveFolder('STORE').catch(e=>alert(e.message));
  document.getElementById('v95ChooseVisitFolder').onclick=()=>v95ChooseDriveFolder('VISIT').catch(e=>alert(e.message));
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
init();
