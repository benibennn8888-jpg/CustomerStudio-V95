/* CustomerStudio V95 cloud bridge.
   Turso is the canonical database; Supabase Auth remains the login provider and SQLite WASM/IndexedDB is the local cache.
   Google Drive stores private image files. Never add secret/service_role credentials here.
   V20.12.17: parallel first-login snapshot paging + deferred assignments indexes.
   V20.12.19: SQL-aggregated Dashboard summaries + deferred photo/survey quality metrics.
*/
'use strict';
const V95_CFG = window.CDS_V95_CONFIG || {};
window.CDS_V95_TURSO_STATUS = V95_CFG.TURSO_WORKER_URL ? 'checking' : 'not-configured';
function v95SetTursoConnectionState(state){
  if(!V95_CFG.TURSO_WORKER_URL)return;
  window.CDS_V95_TURSO_STATUS=state;
  try{window.v95RefreshDatabaseStatusUi?.();}catch(error){console.warn('Render status Turso:',error.message||error);}
}
function v95TursoCacheBackendKey(session){return 'cdsV95CacheBackend:'+String(session?.user?.id||'');}
function v95TursoCacheVerified(session){
  let verified=false;
  try{verified=localStorage.getItem(v95TursoCacheBackendKey(session))==='turso-worker-v1';}catch(_){}
  window.CDS_V95_TURSO_BASELINE_READY=verified;
  return verified;
}
function v95MarkTursoCacheBackend(session){
  if(!V95_CFG.TURSO_WORKER_URL)return;
  try{localStorage.setItem(v95TursoCacheBackendKey(session),'turso-worker-v1');}catch(error){console.warn('Simpan penanda cache Turso:',error.message||error);}
  window.CDS_V95_TURSO_BASELINE_READY=true;
}
async function v95VerifyTursoBaselineCounts(requireNonEmpty=false){
  const checks=[
    ['customers','customer_code'],
    ['assignments','assignment_id'],
    ['sales','da_code'],
    ['area_cover','id']
  ];
  const result={};
  for(const [table,pk] of checks){
    const {data,error,count}=await v95Client.from(table).select(pk,{count:'exact',head:true});
    if(error)throw new Error('Gagal memeriksa jumlah '+table+' di Turso: '+error.message);
    const cloudCount=Number(count);
    if(!Number.isFinite(cloudCount))throw new Error('Jumlah '+table+' dari Turso tidak dapat diverifikasi.');
    const localCount=db?Number(rows('SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0):0;
    result[table]={cloud:cloudCount,local:localCount};
    if(requireNonEmpty&&['customers','assignments','sales'].includes(table)&&cloudCount===0){
      throw new Error('Tabel '+table+' di Turso masih kosong. Baseline dibatalkan agar cache lokal tidak tertimpa.');
    }
    // A first migration may add rows, but it must not silently delete records
    // from the existing trusted cache. Lower counts require explicit review.
    if(localCount>0&&cloudCount<localCount){
      throw new Error('Data Turso belum lengkap: '+table+' berisi '+cloudCount.toLocaleString('id-ID')+' baris, sedangkan cache lokal memiliki '+localCount.toLocaleString('id-ID')+'. Baseline dibatalkan; cache lama tetap aman.');
    }
  }
  return result;
}

let v95CardThumbUrls = [];
const v95DriveBlobCache = new Map();
const v95SurveyEditPhotoThumbUrls = [];
let v95GoogleIdentityLoadPromise = null;
let v95GoogleTokenRequestPromise = null;
let v95GoogleDriveReadTokenRequestPromise = null;
const V95_TABLES = {"area_cover":{"pk":"id","order":["id"]},"master_kecamatan":{"pk":"id","order":["id"]},"assignments":{"pk":"assignment_id","order":["assignment_id"]},"customers":{"pk":"customer_code","order":["customer_code"]},"lpd_records":{"pk":"id","order":["id"]},"move_route_history":{"pk":"id","order":["id"]},"pw_area_adjustment_approval":{"pk":"id","order":["id"]},"pw_area_history":{"pk":"id","order":["id"]},"pw_area_map":{"pk":"id","order":["id"]},"pw_exclusions":{"pk":"id","order":["id"]},"pw_pw_review":{"pk":"id","order":["id"]},"pw_range_settings":{"pk":"setting_key","order":["setting_key"]},"pw_records":{"pk":"id","order":["id"]},"pw_runs":{"pk":"id","order":["id"]},"pw_uploads":{"pk":"id","order":["id"]},"sales":{"pk":"da_code","order":["display_order","da_code"]},"sales_name_update_log":{"pk":"id","order":["id"]},"traffic_asp":{"pk":"id","order":["id"]},"traffic_asp_area":{"pk":"id","order":["id"]},"traffic_asp_tobe":{"pk":"id","order":["id"]},"traffic_asp_area_tobe":{"pk":"id","order":["id"]},"traffic_da_cover":{"pk":"id","order":["id"]},"traffic_plans":{"pk":"id","order":["id"]},"traffic_plan_items":{"pk":"id","order":["id"]}};
const V95_SQLITE_SCHEMA = "CREATE TABLE area_cover(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kecamatan1 TEXT,kecamatan2 TEXT,kode_kec TEXT,podes TEXT,cover_ab2 TEXT,cover_ab3 TEXT,team_ot_ab2 TEXT,team_ot_ab3 TEXT,pilot_ab4 TEXT);\nCREATE TABLE master_kecamatan(id TEXT PRIMARY KEY,province TEXT,county TEXT,district TEXT NOT NULL,kemendagri TEXT,podes TEXT,depo_cover TEXT,village_count INTEGER NOT NULL DEFAULT 0,village_list TEXT,source_file TEXT,source_rows INTEGER NOT NULL DEFAULT 0,updated_at TEXT);\nCREATE INDEX idx_v95_master_kecamatan_district ON master_kecamatan(county,district);\nCREATE INDEX idx_v95_master_kecamatan_depo ON master_kecamatan(depo_cover,county,district);\nCREATE INDEX idx_v95_master_kecamatan_kemendagri ON master_kecamatan(kemendagri);\nCREATE TABLE assignments(assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,customer_label TEXT NOT NULL,da_code TEXT NOT NULL,hp TEXT,hb TEXT,minggu TEXT,depo TEXT,area TEXT,team TEXT,divisi TEXT,nama_da TEXT,urut TEXT,status_customer TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);\nCREATE TABLE customers(customer_code TEXT PRIMARY KEY,customer_label TEXT NOT NULL,status_customer TEXT,no_identitas TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);\nCREATE TABLE lpd_records(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  divkd_customer TEXT,kd_customer TEXT,nama_customer TEXT,tgl_faktur TEXT,\n  nomor_faktur TEXT,nama_da TEXT,kd_da TEXT,divisi TEXT,da_asal TEXT,\n  nama_employee TEXT,tgl_jt TEXT,nilai_faktur TEXT,tgl_bayar TEXT,\n  nilai_pembayaran TEXT,saldo TEXT,intagih TEXT,incancelbayar TEXT,\n  source_file TEXT,imported_at TEXT\n , source_site TEXT, source_depot TEXT, report_date TEXT);\nCREATE TABLE move_route_history(\n  id INTEGER PRIMARY KEY AUTOINCREMENT, process_date TEXT NOT NULL, created_at TEXT NOT NULL,\n  customer_code TEXT NOT NULL, target_da TEXT NOT NULL, target_route TEXT NOT NULL, target_week TEXT NOT NULL,\n  result_json TEXT NOT NULL\n );\nCREATE TABLE pw_area_adjustment_approval(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  assignment_id INTEGER NOT NULL,\n  map_id INTEGER NOT NULL,\n  customer_code TEXT NOT NULL,\n  divisi TEXT NOT NULL,\n  depo TEXT,\n  team TEXT,\n  kecamatan TEXT,\n  da_asis TEXT,\n  da_tobe TEXT,\n  approval_status TEXT NOT NULL DEFAULT 'PENDING',\n  approval_ref TEXT,\n  updated_at TEXT\n );\nCREATE TABLE pw_area_history(id INTEGER PRIMARY KEY AUTOINCREMENT,applied_at TEXT,action TEXT,map_id INTEGER,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe_before TEXT,da_tobe TEXT,bp TEXT);\nCREATE TABLE pw_area_map(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,applied_da_tobe TEXT,bp TEXT,ll_value TEXT,active INTEGER DEFAULT 1,source_order INTEGER,updated_at TEXT, kemendagri TEXT,asp_cover TEXT);\nCREATE TABLE pw_exclusions(id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,divisi TEXT NOT NULL,active INTEGER DEFAULT 1,note TEXT,created_at TEXT,updated_at TEXT);\nCREATE TABLE pw_pw_review(id INTEGER PRIMARY KEY AUTOINCREMENT,run_id INTEGER,map_id INTEGER,customer_code TEXT,customer_label TEXT,divisi TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,week_asis TEXT,decision TEXT DEFAULT 'PW',exception_scope TEXT DEFAULT 'SEMENTARA',note TEXT,created_at TEXT,updated_at TEXT);\nCREATE TABLE pw_range_settings(setting_key TEXT PRIMARY KEY,b1 INTEGER,b2 INTEGER,b3 INTEGER,updated_at TEXT);\nCREATE TABLE pw_records(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,upload_id INTEGER,source_row INTEGER,customer_code TEXT,customer_label TEXT,customer_tobe_code TEXT,customer_tobe_label TEXT,divisi TEXT,depo TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,rute_tobe TEXT,pekan_tobe TEXT,reason TEXT,status TEXT,raw_json TEXT);\nCREATE TABLE pw_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT,run_type TEXT,total_candidates INTEGER DEFAULT 0,summary TEXT);\nCREATE TABLE pw_uploads(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,source_name TEXT,sheet_name TEXT,imported_at TEXT,row_count INTEGER DEFAULT 0);\nCREATE TABLE sales(da_code TEXT PRIMARY KEY,depo TEXT,area TEXT,team TEXT,urut TEXT,divisi TEXT,nama_da TEXT,display_order INTEGER, status_da TEXT DEFAULT '');\nCREATE TABLE sales_name_update_log(\n   id INTEGER PRIMARY KEY AUTOINCREMENT,da_code TEXT,old_name TEXT,new_name TEXT,\n   employee_code TEXT,source_file TEXT,report_date TEXT,updated_at TEXT\n  );\nCREATE INDEX idx_assign_customer ON assignments(customer_code);\nCREATE INDEX idx_assign_da ON assignments(da_code);\nCREATE INDEX idx_assign_depo_div ON assignments(depo,divisi);\nCREATE INDEX idx_assignments_pw_customer_div ON assignments(customer_code,divisi);\nCREATE INDEX idx_assignments_pw_route_summary ON assignments(depo,divisi,team,da_code,hp,minggu,kecamatan,customer_code);\nCREATE INDEX idx_assignments_pw_scope ON assignments(depo,divisi,team,hp,da_code,kecamatan,minggu);\nCREATE INDEX idx_customer_kec ON customers(kecamatan);\nCREATE INDEX idx_lpd_customer ON lpd_records(kd_customer);\nCREATE INDEX idx_lpd_customer_div_invoice ON lpd_records(kd_customer,divisi,tgl_faktur,nomor_faktur);\nCREATE INDEX idx_lpd_da ON lpd_records(kd_da);\nCREATE INDEX idx_lpd_da_asal ON lpd_records(da_asal);\nCREATE INDEX idx_lpd_depo_date ON lpd_records(source_depot,tgl_faktur);\nCREATE INDEX idx_lpd_division ON lpd_records(divisi);\nCREATE INDEX idx_lpd_invoice ON lpd_records(nomor_faktur);\nCREATE INDEX idx_lpd_site_invoice ON lpd_records(source_site,nomor_faktur);\nCREATE INDEX idx_pw_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id,customer_code,divisi,da_tobe,approval_status);\nCREATE INDEX idx_pw_area_active_scope ON pw_area_map(active,depo,divisi,team,kec2,id);\nCREATE UNIQUE INDEX idx_pw_area_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id);\nCREATE INDEX idx_pw_area_approval_status ON pw_area_adjustment_approval(approval_status,customer_code,divisi);\nCREATE INDEX idx_pw_area_key ON pw_area_map(divisi,team,kec2);\nCREATE UNIQUE INDEX idx_pw_exclusions_key ON pw_exclusions(customer_code,divisi);\nCREATE INDEX idx_pw_records_customer ON pw_records(customer_code,divisi);\nCREATE INDEX idx_pw_records_lookup_customer_latest ON pw_records(module,customer_code,id DESC);\nCREATE INDEX idx_pw_records_lookup_latest ON pw_records(module,customer_code,divisi,id DESC);\nCREATE INDEX idx_pw_records_module ON pw_records(module);\nCREATE INDEX idx_pw_review_run ON pw_pw_review(run_id,decision);\nCREATE TABLE traffic_asp(\n id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT\n);\nCREATE TABLE traffic_asp_area(\n id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT\n);\nCREATE TABLE traffic_asp_tobe(\n id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT\n);\nCREATE TABLE traffic_asp_area_tobe(\n id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT\n);\nCREATE TABLE traffic_da_cover(\n id TEXT PRIMARY KEY,depo TEXT,divisi TEXT,da_label TEXT,da_code TEXT,district_label TEXT,district_key TEXT,source_order INTEGER,updated_at TEXT\n);\nCREATE TABLE traffic_plans(\n id TEXT PRIMARY KEY,depo TEXT,plan_name TEXT,period_label TEXT,source_mode TEXT DEFAULT 'DUAL',target_min_da INTEGER DEFAULT 3,target_max_da INTEGER DEFAULT 4,km_same_district REAL DEFAULT 5,km_different_district REAL DEFAULT 10,status TEXT DEFAULT 'DRAFT',created_at TEXT,updated_at TEXT,reference_signature TEXT\n);\nCREATE TABLE traffic_plan_items(\n id TEXT PRIMARY KEY,plan_id TEXT NOT NULL,scenario TEXT NOT NULL,week_code TEXT NOT NULL,route_no INTEGER NOT NULL,asp_code TEXT,da_code TEXT NOT NULL,da_name TEXT,district_list TEXT,customer_count INTEGER DEFAULT 0,division_list TEXT,team_list TEXT,asp_candidates TEXT,asis_da TEXT,asis_route TEXT,asis_week TEXT,tobe_da TEXT,tobe_route TEXT,tobe_week TEXT,tobe_asp_code TEXT,locked INTEGER DEFAULT 0,sort_no INTEGER DEFAULT 0,notes TEXT,updated_at TEXT\n);\nCREATE INDEX idx_traffic_asp_depo ON traffic_asp(depo,active,display_order);\nCREATE INDEX idx_traffic_area_lookup ON traffic_asp_area(depo,district_key,asp_code);\nCREATE INDEX idx_traffic_asp_tobe_depo ON traffic_asp_tobe(depo,active,display_order);\nCREATE INDEX idx_traffic_area_tobe_lookup ON traffic_asp_area_tobe(depo,district_key,asp_code);\nCREATE INDEX idx_traffic_da_cover_lookup ON traffic_da_cover(depo,divisi,da_code,district_key);\nCREATE INDEX idx_traffic_plan_depo ON traffic_plans(depo,updated_at);\nCREATE INDEX idx_traffic_items_plan ON traffic_plan_items(plan_id,scenario,week_code,route_no,asp_code,sort_no);\nCREATE INDEX idx_traffic_items_da ON traffic_plan_items(plan_id,da_code,week_code,route_no);\nCREATE INDEX idx_sales_pw_da_order ON sales(da_code,display_order);";
let v95Client = null;
let v95Session = null;
// Tenant scope: staff sessions resolve to the database owner's ID.
let v95ActiveOwnerId = '';
let v95ActiveAccess = null;
function v95DataOwnerId(){ return String(v95ActiveOwnerId || v95Session?.user?.id || ''); }
function v95AccessSignature(){
  const p=v95ActiveAccess||{};
  const modules=Array.isArray(p.allowed_modules)?p.allowed_modules.map(String).sort():[];
  return JSON.stringify({owner_id:String(p.owner_id||''),role:String(p.role||''),modules});
}
function v95AccessSignatureKey(userId){return 'cdsV95AccessSignature:'+String(userId||'');}
window.v95GetAccessContext = () => ({session:v95Session, owner_id:v95DataOwnerId(), access:v95ActiveAccess, client:v95Client});
window.v95GetSupabaseClient = () => v95Client;
let v95CloudReady = false;
let v95Hydrating = false;
let v95SyncPromise = null;
// One shared refresh promise prevents concurrent expired requests from rotating
// the Supabase refresh token multiple times.
let v95AuthRefreshPromise = null;
let v95AuthSubscription = null;
const v95NativeFetch = window.fetch.bind(window);
let v95GoogleAccessToken = '';
let v95GoogleTokenExpires = 0;
let v95GoogleTokenOwnerId = '';
let v95PickerLoaded = false;
let v95PhotoRowsCache = [];
let v95CurrentPhotoCode = '';
let v95PreviewUrl = '';
const v95OriginalPersist = persist;

function v95SetAuthStatus(message, isError=false){
  const el=document.getElementById('v95AuthStatus');
  if(el){el.textContent=message;el.style.color=isError?'#bd3347':'#3154df';}
}
function v95CanUseCloudActions(){
  // Keep manual controls available whenever the user has an authenticated
  // session and a usable local cache. A temporary network/Worker outage must
  // not disable the retry controls; requests report the failure without
  // clearing the local queue, so the user can retry when connectivity returns.
  return !!(db&&v95Client&&v95Session);
}
function v95SetCloudStatus(message, good=true){
  let displayMessage=String(message??'');
  if(V95_CFG.TURSO_WORKER_URL){
    displayMessage=displayMessage
      .replaceAll('Supabase tersambung','Turso Online')
      .replaceAll('Supabase terhubung','Turso Online')
      .replaceAll('Baseline Supabase','Baseline Turso')
      .replaceAll('dari Supabase','dari Turso')
      .replaceAll('perubahan terbaru Supabase','perubahan terbaru Turso');
    if(displayMessage.startsWith('Online ·'))displayMessage='Turso '+displayMessage;
  }
  const el=document.getElementById('dbStatus');
  if(el)el.textContent=displayMessage;
  const b=document.getElementById('v95SyncNow');
  if(b)b.disabled=!v95CanUseCloudActions();
  const out=document.getElementById('v95SignOut');
  if(out)out.disabled=!v95Session;
  const refresh=document.getElementById('v95RefreshData');
  if(refresh)refresh.disabled=!v95CanUseCloudActions();
  const deviceOffline=document.getElementById('v95DeviceOfflineButton');
  if(deviceOffline)deviceOffline.disabled=!(db&&v95Session);
}
function v95SetLoadProgress(percent, text){
  const box=document.getElementById('v95LoadProgress');
  // Background cache maintenance must never reopen the blocking startup overlay.
  if(box&&!v95CloudReady)box.style.display='block';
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
async function v95LoadCurrentUserAccess(session){
  if(!v95Client||!session?.user?.id)throw new Error('Sesi pengguna belum tersedia.');
  const {data,error}=await v95Client.rpc('v95_get_my_access');
  if(error)throw new Error('Hak akses pengguna belum siap. Jalankan V95_User_Access_Migration.sql di Supabase. Detail: '+error.message);
  const profile=Array.isArray(data)?data[0]:data;
  if(!profile||!profile.owner_id||!profile.is_active){
    try{await v95Client.auth.signOut()}catch(_){}
    throw new Error('Akun belum diaktifkan oleh Owner/Admin CustomerStudio. Hubungi administrator.');
  }
  v95ActiveAccess={user_id:String(profile.user_id||session.user.id),owner_id:String(profile.owner_id),email:String(profile.email||session.user.email||''),display_name:String(profile.display_name||''),role:String(profile.role||'USER').toUpperCase(),allowed_modules:Array.isArray(profile.allowed_modules)?profile.allowed_modules.map(String):[],is_active:profile.is_active===true};
  v95ActiveOwnerId=v95ActiveAccess.owner_id;
  try{
    const safeProfile={user_id:v95ActiveAccess.user_id,owner_id:v95ActiveAccess.owner_id,email:v95ActiveAccess.email,display_name:v95ActiveAccess.display_name,role:v95ActiveAccess.role,allowed_modules:v95ActiveAccess.allowed_modules.slice(),is_active:v95ActiveAccess.is_active};
    localStorage.setItem('cdsV95OfflineAccess:'+v95ActiveAccess.user_id,JSON.stringify({user_id:v95ActiveAccess.user_id,verified_at:Date.now(),profile:safeProfile}));
    localStorage.setItem(v95AccessSignatureKey(v95ActiveAccess.user_id),v95AccessSignature());
  }catch(cacheError){console.warn('Simpan profil akses lokal untuk Mode Offline:',cacheError.message||cacheError);}
  window.v95ApplyUserAccessUi?.(v95ActiveAccess);
  return v95ActiveAccess;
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
  const PAGE_SIZE=1000;
  const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
  const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
  // The first login on a new browser must create a complete local tenant snapshot.
  // Fetch independent REST pages concurrently to avoid 72 sequential network waits
  // for a 72k-row assignments table. SQLite writes stay synchronous/serialized.
  const PAGE_CONCURRENCY=(mobile||lowMemory)?2:6;
  let nextOffset=0,loaded=0,finished=false,firstError=null;
  const loadWorker=async()=>{
    while(!finished&&!firstError){
      const offset=nextOffset;
      nextOffset+=PAGE_SIZE;
      try{
        let query=v95Client.from(table).select(cols.join(','));
        if(cols.includes('owner_id'))query=query.eq('owner_id',v95DataOwnerId());
        for(const col of meta.order)query=query.order(col,{ascending:true,nullsFirst:false});
        const {data,error}=await query.range(offset,offset+PAGE_SIZE-1);
        if(error)throw new Error(`${table}: ${error.message}`);
        const page=data||[];
        if(!page.length){finished=true;return;}
        // No await inside the transaction: workers cannot interleave SQLite writes.
        nextDb.run('BEGIN');
        try{
          for(const row of page)statement.run(cols.map(c=>row[c]===undefined?null:row[c]));
          nextDb.run('COMMIT');
        }catch(e){try{nextDb.run('ROLLBACK')}catch(_){}throw e;}
        loaded+=page.length;
        v95SetLoadProgress(Math.min(92,4+Math.round((index/total)*88)),`Mengambil ${table}: ${loaded.toLocaleString('id-ID')} baris · ${PAGE_CONCURRENCY} jalur unduh…`);
        if(page.length<PAGE_SIZE)finished=true;
        await new Promise(resolve=>setTimeout(resolve,0));
      }catch(e){firstError=e;return;}
    }
  };
  try{
    await Promise.all(Array.from({length:PAGE_CONCURRENCY},()=>loadWorker()));
    if(firstError)throw firstError;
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
  if (v95Hydrating || v95ApplyingCloud || !v95CloudReady) return;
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
  const originalExec = targetDb.exec.bind(targetDb);
  targetDb.exec = function(sql, ...args){
    const result = originalExec(sql, ...args);
    const writeStatement=String(sql||'').split(';').find(part=>/^(\s*)(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(part));
    if(writeStatement)v95ScheduleAutoPersist(writeStatement);
    return result;
  };
}
function v95InstallChangeQueue(targetDb){
  const hadQueue=rowsFromDb(targetDb,"SELECT name FROM sqlite_master WHERE type='table' AND name='_v95_change_queue'").length>0;
  targetDb.run(`PRAGMA recursive_triggers=ON;
    CREATE TABLE IF NOT EXISTS _v95_change_queue(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name TEXT NOT NULL,
      pk_json TEXT NOT NULL,
      op TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      UNIQUE(table_name,pk_json)
    );
    CREATE TABLE IF NOT EXISTS _v95_local_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);`);
  const queueCols=rowsFromDb(targetDb,'PRAGMA table_info("_v95_change_queue")').map(x=>x.name);
  let changed=!hadQueue;
  if(!queueCols.includes('revision')){
    targetDb.run('ALTER TABLE _v95_change_queue ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
    changed=true;
  }
  const localVersion=rowsFromDb(targetDb,"SELECT value FROM _v95_local_meta WHERE key='change_queue_version'")[0]?.value||'';
  const expectedTriggers=Object.keys(V95_TABLES).length*3;
  const triggerRows=rowsFromDb(targetDb,"SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name LIKE 'v95q_%'");
  const needsTriggerUpgrade=localVersion!=='2'||triggerRows.length!==expectedTriggers||triggerRows.some(x=>!String(x.sql||'').includes('revision'));
  if(needsTriggerUpgrade){
    for(const t of triggerRows)targetDb.run(`DROP TRIGGER IF EXISTS "${String(t.name).replace(/"/g,'""')}"`);
    for(const [table,meta] of Object.entries(V95_TABLES)){
      const pk=meta.pk,ti='"'+table+'"',pi='"'+pk+'"';
      const trigger='v95q_'+table.replace(/[^a-z0-9_]/gi,'_');
      targetDb.run(`CREATE TRIGGER "${trigger}_i" AFTER INSERT ON ${ti} BEGIN
        INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(NEW.${pi}),'U',1)
        ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U',revision=_v95_change_queue.revision+1; END;`);
      targetDb.run(`CREATE TRIGGER "${trigger}_u" AFTER UPDATE ON ${ti} BEGIN
        INSERT INTO _v95_change_queue(table_name,pk_json,op,revision)
        SELECT '${table}',json_quote(OLD.${pi}),'D',1 WHERE OLD.${pi} IS NOT NEW.${pi}
        ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D',revision=_v95_change_queue.revision+1;
        INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(NEW.${pi}),'U',1)
        ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U',revision=_v95_change_queue.revision+1; END;`);
      targetDb.run(`CREATE TRIGGER "${trigger}_d" AFTER DELETE ON ${ti} BEGIN
        INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(OLD.${pi}),'D',1)
        ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D',revision=_v95_change_queue.revision+1; END;`);
    }
    targetDb.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('change_queue_version','2')");
    changed=true;
  }
  v95InstallAutoPersistHooks(targetDb);
  return changed;
}
function v95Chunks(arr,size){const out=[];for(let i=0;i<arr.length;i+=size)out.push(arr.slice(i,i+size));return out;}
// Run independent cloud requests in a small worker pool. Promise.all() over every
// page can overload low-memory Android devices; a bounded pool overlaps network
// latency without opening dozens of simultaneous Supabase requests.
async function v95RunLimited(items,limit,worker){
  let next=0,firstError=null;
  const count=Math.max(1,Math.min(items.length||1,Number(limit)||1));
  const runners=Array.from({length:count},async()=>{
    while(!firstError){
      const index=next++;
      if(index>=items.length)return;
      try{await worker(items[index],index);}
      catch(error){if(!firstError)firstError=error;}
    }
  });
  await Promise.all(runners);
  if(firstError)throw firstError;
}
async function v95SyncChanges(){
  if(!db||!v95Client||!v95Session||!v95CanUseCloudActions())return;
  const importHold=rows("SELECT value FROM _v95_local_meta WHERE key='sync_hold_after_snapshot_import'")[0]?.value==='1';
  if(importHold)return {paused:true,pending:Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0)};
  if(v95SyncPromise)return v95SyncPromise;
  let pushCompleted=false;
  v95SyncPromise=(async()=>{
    const PUSH_BATCH_SIZE=(window.matchMedia?.('(max-width: 760px)')?.matches||false)?300:500;
    const snapshot=rows('SELECT id,table_name,pk_json,op,COALESCE(revision,1) AS revision FROM _v95_change_queue ORDER BY id LIMIT ?', [PUSH_BATCH_SIZE]);
    if(!snapshot.length){
      if(V95_CFG.TURSO_WORKER_URL&&!v95TursoCacheVerified(v95Session)){
        v95SetCloudStatus('Turso Online · tidak ada antrean lokal; baseline cache belum diverifikasi. Klik Periksa update untuk menyelesaikan baseline.',true);
      }else{
        v95SetCloudStatus('Supabase tersambung · semua perubahan tersinkron',true);
      }
      return;
    }
    const totalPending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||snapshot.length);
    v95SetCloudStatus(`Mengirim ${snapshot.length.toLocaleString('id-ID')} dari ${totalPending.toLocaleString('id-ID')} perubahan…`,false);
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
          const payload=records.map(r=>({...r,owner_id:v95DataOwnerId()}));
          for(const batch of v95Chunks(payload,100)){
            const {error}=await v95Client.from(table).upsert(batch,{onConflict:meta.pk});
            if(error)throw new Error(`${table} upsert: ${error.message}`);
          }
        }
      }
      // Acknowledge only the exact queue revisions included in this successful push.
      // If the same row was edited again while the request was in flight, its revision
      // has increased and its queue record remains for the next pass.
      db.run('BEGIN');
      try{
        for(const batch of v95Chunks(snapshot,300)){
          for(const item of batch)db.run('DELETE FROM _v95_change_queue WHERE id=? AND revision=?',[item.id,item.revision]);
        }
        db.run('COMMIT');
      }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
      pushCompleted=true;
      const remainingAfterPush=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      // Queue deletions are idempotent: if the browser closes before the final
      // checkpoint, the previous IndexedDB snapshot simply re-sends these rows.
      // Export the full SQLite database once when the push queue is drained.
      if(!remainingAfterPush)await v95OriginalPersist();
      if(V95_CFG.TURSO_WORKER_URL&&!v95TursoCacheVerified(v95Session)){
        v95SetCloudStatus(remainingAfterPush
          ?`Turso Online · ${snapshot.length} perubahan lokal terkirim · ${remainingAfterPush} masih menunggu · baseline cache belum diverifikasi`
          :`Turso Online · perubahan lokal terkirim · baseline cache belum diverifikasi; klik Periksa update`,true);
      }else{
        v95SetCloudStatus(remainingAfterPush
          ?`Supabase tersambung · ${snapshot.length} perubahan terkirim · ${remainingAfterPush} menunggu batch berikutnya`
          :'Supabase tersambung · semua perubahan tersinkron',true);
      }
    }catch(e){
      // Queue has deliberately not been cleared on failure. Retrying is idempotent.
      v95SetCloudStatus('Belum tersinkron · '+(e.message||String(e)),false);
      console.error('V95 cloud sync failed:',e);
      throw e;
    }
  })();
  try{return await v95SyncPromise;}finally{
    v95SyncPromise=null;
    // If another local edit arrived while the previous snapshot was uploading,
    // immediately schedule a second pass for the still-pending revisions.
    if(pushCompleted&&v95CloudReady&&db){
      const remaining=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      if(remaining)v95ScheduleBackgroundSync(900,'bounded-local-push-continuation');
    }
  }
}
async function v95SyncAllPendingChanges(){
  if(!v95CanUseCloudActions())throw new Error('Login dan database lokal belum siap.');
  // Explicit user action releases the post-import RU safety hold.
  db.run("DELETE FROM _v95_local_meta WHERE key='sync_hold_after_snapshot_import'");
  const button=document.getElementById('v95SyncNow');
  if(button){button.disabled=true;button.textContent='↥ Menyinkronkan…';}
  try{
    let passes=0,pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    // One manual action is capped to 10 bounded batches; the user can continue later.
    while(pending>0&&passes<10){
      await v95SyncChanges();
      passes++;
      pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    }
    if(pending>0)throw new Error('Masih ada '+pending.toLocaleString('id-ID')+' perubahan dalam antrean. Tekan Sinkronkan lagi untuk melanjutkan batch berikutnya.');
    v95SetCloudStatus(V95_CFG.TURSO_WORKER_URL
      ?(v95TursoCacheVerified(v95Session)?'Turso Online · semua perubahan lokal sudah terkirim':'Turso Online · antrean lokal kosong · baseline cache belum diverifikasi; lanjutkan dengan Periksa update')
      :'Cloud online · semua perubahan lokal sudah terkirim',true);
    toast('Sinkronisasi lokal selesai. Semua perubahan yang mengantre sudah dikirim.');
    return {pending:0,passes};
  }finally{
    if(button){button.disabled=!v95CanUseCloudActions();button.textContent='↥ Sinkronkan';}
  }
}
persist=async function(){
  if(!db)return;
  if(v95AutoPersistTimer){clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;}
  await v95OriginalPersist();
  if(v95CloudReady&&!v95Hydrating){
    try{await v95SyncChanges();}catch(e){console.warn('Perubahan tetap tersimpan lokal dan masuk antrean cloud:',e.message||e);}
  }
};
function v95SetOnlineReady(session, assignmentCount, fromCache){
  v95Hydrating=false;
  window.v95ApplyUserAccessUi?.(v95ActiveAccess);
  v95CloudReady=true;
  window.CDS_V95_TURSO_BASELINE_READY=V95_CFG.TURSO_WORKER_URL?v95TursoCacheVerified(session):true;
  try{localStorage.setItem('cdsV95CacheOwner',String(session?.user?.id||''));}catch(e){console.warn('Cache owner marker:',e.message||e);}
  try{localStorage.setItem(v95AccessSignatureKey(session?.user?.id),v95AccessSignature());}catch(e){console.warn('Access signature marker:',e.message||e);}
  try{localStorage.setItem('cdsV95CacheUpdatedAt',new Date().toISOString());}catch(e){}
  v95ShowAuthWall(false);
  const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=false;
  const refresh=document.getElementById('v95RefreshData');if(refresh)refresh.disabled=false;
  v95SetCloudStatus(fromCache
    ?`Turso Online · cache IndexedDB aktif · ${Number(assignmentCount||0).toLocaleString('id-ID')} penugasan · pemeriksaan perubahan berjalan di latar belakang`
    :'Turso Online · baseline cloud selesai · cache lokal tersimpan',true);
  const runtime=document.getElementById('runtimeStatus');
  if(runtime)runtime.textContent=fromCache
    ?'Cache IndexedDB aktif. Pemeriksaan perubahan Turso berjalan di latar belakang.'
    :'Data awal diambil dari Turso dan disimpan ke IndexedDB untuk pembukaan berikutnya.';
  v95StartRealtimeSync();
  const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
  const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
  const about=document.getElementById('dbDetails');
  if(about){
    const tag='<p><b>Sumber utama:</b> Turso Cloud</p><p><b>Cache browser:</b> SQLite WASM / IndexedDB</p>';
    if(!about.innerHTML.includes('Cache browser'))about.innerHTML+=tag;
  }
  // These are intentionally non-blocking. Neither is allowed to delay database readiness.
  v95PreloadGoogleIdentity().catch(e=>console.warn('Google Identity preload:',e.message||e));
  v95AutoConnectDrive().catch(e=>console.warn('Drive auto-connect:',e.message||e));
}
function v95EnsureLocalSchema(candidate){
  const before=Number(rowsFromDb(candidate,"SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table','index')")[0]?.n||0);
  const safeSchema=V95_SQLITE_SCHEMA
    .replace(/\bCREATE\s+TABLE\s+/gi,'CREATE TABLE IF NOT EXISTS ')
    .replace(/\bCREATE\s+UNIQUE\s+INDEX\s+/gi,'CREATE UNIQUE INDEX IF NOT EXISTS ')
    .replace(/\bCREATE\s+INDEX\s+/gi,'CREATE INDEX IF NOT EXISTS ');
  candidate.exec(safeSchema);
  const after=Number(rowsFromDb(candidate,"SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table','index')")[0]?.n||0);
  return after>before;
}
function v95ValidateCachedDatabase(candidate){
  const names=rowsFromDb(candidate,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
  const core=['assignments','customers','sales','area_cover'];
  const missing=core.filter(t=>!names.includes(t));
  if(missing.length)throw new Error('Cache tidak memiliki tabel inti: '+missing.join(', '));
  const checks={assignments:['assignment_id','customer_code','da_code','hp','depo','kecamatan','kelurahan'],customers:['customer_code','customer_label','status_customer'],sales:['da_code','depo','divisi'],area_cover:['id','depo']};
  for(const [table,required] of Object.entries(checks)){
    const cols=rowsFromDb(candidate,`PRAGMA table_info("${table}")`).map(x=>x.name);
    const absent=required.filter(c=>!cols.includes(c));
    if(absent.length)throw new Error(`Cache ${table} tidak kompatibel: ${absent.join(', ')}`);
  }
  return Number(rowsFromDb(candidate,'SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
}
async function v95TryRestoreLocalCache(session){
  v95CacheRestoreReason='';
  const currentUser=String(session?.user?.id||'');
  const owner=String(localStorage.getItem('cdsV95CacheOwner')||'');
  if(owner&&owner!==currentUser){v95CacheRestoreReason='cache lokal terakhir dipakai akun Supabase yang berbeda';return null;}
  const savedAccessSignature=String(localStorage.getItem(v95AccessSignatureKey(currentUser))||'');
  const currentAccessSignature=v95AccessSignature();
  if(savedAccessSignature&&savedAccessSignature!==currentAccessSignature&&!v95ActiveAccess?.offline_legacy){v95CacheRestoreReason='hak akses akun berubah; cache lokal perlu disegarkan';return null;}
  if(!savedAccessSignature&&v95ActiveAccess?.role!=='OWNER'&&!v95ActiveAccess?.offline_legacy){
    v95CacheRestoreReason='cache akun staf belum memiliki sidik hak akses; data perlu disegarkan';return null;
  }
  if(typeof idbGet!=='function'){v95CacheRestoreReason='fungsi IndexedDB tidak tersedia';return null;}
  let saved;
  try{saved=await idbGet();}catch(e){v95CacheRestoreReason='IndexedDB tidak dapat dibaca: '+(e.message||String(e));return null;}
  if(!saved){v95CacheRestoreReason='snapshot IndexedDB belum pernah tersimpan pada browser/origin ini';return null;}
  let candidate=null;
  try{
    // IndexedDB structured-clones Uint8Array. Reuse it directly to avoid an
    // unnecessary second copy of the full SQLite snapshot in memory.
    const cacheBytes=saved instanceof Uint8Array?saved:(saved instanceof ArrayBuffer?new Uint8Array(saved):new Uint8Array(saved.buffer||saved));
    candidate=new SQL.Database(cacheBytes);
    const assignmentCount=v95ValidateCachedDatabase(candidate);
    if(!assignmentCount)throw new Error('snapshot tidak memiliki assignments.');
    const schemaUpgraded=v95EnsureLocalSchema(candidate);
    const customersCount=Number(rowsFromDb(candidate,'SELECT COUNT(*) AS n FROM customers')[0]?.n||0);
    const salesCount=Number(rowsFromDb(candidate,'SELECT COUNT(*) AS n FROM sales')[0]?.n||0);
    if(!customersCount||!salesCount)throw new Error('snapshot belum berisi customers dan sales.');
    if(!owner&&currentUser)localStorage.setItem('cdsV95CacheOwner',currentUser);
    return {database:candidate,assignmentCount,schemaUpgraded};
  }catch(e){
    try{candidate?.close()}catch(_){}
    v95CacheRestoreReason='snapshot lama tidak kompatibel: '+(e.message||String(e));
    console.warn('Cache lokal belum kompatibel; baseline Supabase diperlukan:',e.message||e);
    return null;
  }
}

const V95_CLOUD_CURSOR_PREFIX='cdsV95CloudCursor:';
let v95DeltaSyncPromise=null;
let v95ApplyingCloud=false;
let v95RealtimeChannel=null;
let v95BackgroundSyncTimer=null;
let v95BackgroundPollTimer=null;
let v95CachedBootWarmupPromise=null;
let v95CloudDeltaAvailable=null;
let v95CacheRestoreReason='';
// A legacy Android cache can have a large one-time changelog backlog. Keep the
// page stable while batches are applied and refresh the visible module only
// once, after the backlog has been drained.
let v95CatchupUiRefreshPending=false;
let v95CatchupBatchStreak=0;
let v95CatchupTotalApplied=0;
// Keep a volatile cursor while applying many cloud pages. The durable cursor is
// advanced only after the SQLite snapshot has been committed to IndexedDB.
// This avoids exporting the entire (large) SQLite database after every 100 rows.
let v95WorkingCloudCursor=null;
let v95WorkingCloudCursorOwner='';
let v95CatchupUncheckpointedEvents=0;
const V95_CLOUD_CHECKPOINT_EVENTS=50000;
let v95CloudMirrorPersistTimer=null;
let v95CloudMirrorPersistPromise=null;
let v95CloudMirrorPersistRequested=false;
let v95CloudMirrorPersistLastAt=0;
function v95CloudCursorKey(){return V95_CLOUD_CURSOR_PREFIX+String(v95Session?.user?.id||'');}
function v95GetWorkingCloudCursor(){
  const owner=String(v95Session?.user?.id||'');
  if(owner!==v95WorkingCloudCursorOwner){
    v95WorkingCloudCursorOwner=owner;
    v95WorkingCloudCursor=v95GetLocalCloudCursor();
    v95CatchupUncheckpointedEvents=0;
  }
  if(v95WorkingCloudCursor===null)v95WorkingCloudCursor=v95GetLocalCloudCursor();
  return v95WorkingCloudCursor===null?0:v95WorkingCloudCursor;
}
function v95ScheduleCloudMirrorPersist(delay=1400){
  if(!db)return;
  v95CloudMirrorPersistRequested=true;
  if(v95CloudMirrorPersistTimer)clearTimeout(v95CloudMirrorPersistTimer);
  v95CloudMirrorPersistTimer=setTimeout(()=>{
    v95CloudMirrorPersistTimer=null;
    v95FlushCloudMirrorPersist().catch(e=>console.warn('Simpan cache cloud tertunda:',e.message||e));
  },Math.max(250,Number(delay)||1400));
}
async function v95FlushCloudMirrorPersist(force=false){
  if(!db)return;
  if(force)v95CloudMirrorPersistRequested=true;
  if(v95CloudMirrorPersistTimer){clearTimeout(v95CloudMirrorPersistTimer);v95CloudMirrorPersistTimer=null;}
  if(v95CloudMirrorPersistPromise){
    await v95CloudMirrorPersistPromise;
    if(v95CloudMirrorPersistRequested)return v95FlushCloudMirrorPersist(false);
    return;
  }
  if(!v95CloudMirrorPersistRequested)return;
  v95CloudMirrorPersistPromise=(async()=>{
    // Re-check after each full export: realtime may enqueue another mirror
    // update while IndexedDB's write transaction is completing.
    while(v95CloudMirrorPersistRequested){
      v95CloudMirrorPersistRequested=false;
      await v95OriginalPersist();
      v95CloudMirrorPersistLastAt=Date.now();
    }
  })();
  try{return await v95CloudMirrorPersistPromise;}
  finally{v95CloudMirrorPersistPromise=null;}
}
window.v95ScheduleCloudMirrorPersist=v95ScheduleCloudMirrorPersist;
window.v95FlushCloudMirrorPersist=v95FlushCloudMirrorPersist;
function v95GetLocalCloudCursor(){
  try{const raw=localStorage.getItem(v95CloudCursorKey());return raw===null?null:Math.max(0,Number(raw)||0);}catch(_){return null;}
}
function v95SaveLocalCloudCursor(value){
  const safe=Math.max(0,Number(value)||0);
  v95WorkingCloudCursor=safe;
  v95WorkingCloudCursorOwner=String(v95Session?.user?.id||'');
  try{localStorage.setItem(v95CloudCursorKey(),String(safe));}catch(e){console.warn('Simpan cursor sinkronisasi:',e.message||e);}
}
function v95IsMissingSyncTable(error){
  const m=String(error?.message||error||'').toLowerCase();
  return m.includes('v95_sync_changes')&&(m.includes('does not exist')||m.includes('schema cache')||m.includes('could not find')||m.includes('no such table'));
}
async function v95ReadCloudHighWater(){
  if(!v95Client||!v95Session)return null;
  const {data,error}=await v95Client.from('v95_sync_changes').select('id').eq('owner_id',v95DataOwnerId()).order('id',{ascending:false}).limit(1);
  if(error){if(v95IsMissingSyncTable(error)){v95CloudDeltaAvailable=false;return null;}throw new Error('Membaca penanda sinkronisasi: '+error.message);}
  v95CloudDeltaAvailable=true;
  return Number(data?.[0]?.id||0);
}
async function v95RefreshExistingCacheFromCloud(snapshotCursor){
  if(!db||!v95Client||!v95Session)throw new Error('Cache atau sesi Supabase belum siap untuk baseline cepat.');
  const tables=Object.entries(V95_TABLES);
  let totalFetched=0,totalInserted=0,totalDeleted=0;
  // The login/auth wall is still active. Temporarily remove SQLite queue triggers
  // so mirrored server rows do not become hundreds of thousands of fake local
  // edits. Restore the exact trigger SQL even if one table fails.
  const triggerSql=rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name LIKE 'v95q_%' AND sql IS NOT NULL").map(x=>x.sql);
  const priorApplying=v95ApplyingCloud;v95ApplyingCloud=true;
  try{
    for(const [triggerName] of rows("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'v95q_%'" ).map(x=>[x.name])){
      db.run(`DROP TRIGGER IF EXISTS "${String(triggerName).replace(/"/g,'""')}"`);
    }
    const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
    const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
    // Most baseline time is network wait between 1,000-row Supabase pages.
    // Process independent tables concurrently, but keep Android concurrency low.
    const tableConcurrency=(mobile||lowMemory)?2:4;
    await v95RunLimited(tables,tableConcurrency,async([table,meta],tableIndex)=>{
      const cols=rows(`PRAGMA table_info("${table}")`).map(x=>x.name);
      const pk=meta.pk;
      const pendingRows=rows('SELECT pk_json FROM _v95_change_queue WHERE table_name=?',[table]);
      const pendingKeys=new Set(pendingRows.map(x=>String(x.pk_json)));
      const seenKeys=new Set();
      const insert=db.prepare(`INSERT OR REPLACE INTO "${table}" (${cols.map(c=>'"'+c+'"').join(',')}) VALUES (${cols.map(()=>'?').join(',')})`);
      let offset=0,tableFetched=0;
      try{
        for(;;){
          let query=v95Client.from(table).select(cols.join(','));
          if(cols.includes('owner_id'))query=query.eq('owner_id',v95DataOwnerId());
          for(const col of meta.order)query=query.order(col,{ascending:true,nullsFirst:false});
          const {data,error}=await query.range(offset,offset+999);
          if(error)throw new Error(`Baseline ${table}: ${error.message}`);
          const page=data||[];
          if(!page.length)break;
          // Recheck queued edits after the network wait with one indexed lookup
          // per table/page. Avoid a 1,000-placeholder IN clause on mobile SQLite.
          const pendingNow=new Set(rows('SELECT pk_json FROM _v95_change_queue WHERE table_name=?',[table]).map(x=>String(x.pk_json)));
          db.run('BEGIN');
          try{
            for(let i=0;i<page.length;i++){
              const row=page[i],key=v95SqlitePkValue(table,row[pk]),keyJson=JSON.stringify(key);
              seenKeys.add(keyJson);
              if(pendingNow.has(keyJson)||pendingKeys.has(keyJson))continue;
              insert.run(cols.map(c=>row[c]===undefined?null:row[c]));
              db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,keyJson]);
              totalInserted++;
            }
            db.run('COMMIT');
          }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
          tableFetched+=page.length;totalFetched+=page.length;offset+=page.length;
          const runtime=document.getElementById('runtimeStatus');
          if(runtime)runtime.textContent=`Penyelarasan awal Android · ${table} ${tableFetched.toLocaleString('id-ID')} baris · total ${totalFetched.toLocaleString('id-ID')}`;
          v95SetCloudStatus(`Menyiapkan cache Android dari Supabase · ${table} ${tableFetched.toLocaleString('id-ID')} baris`,false);
          await new Promise(resolve=>setTimeout(resolve,0));
          if(page.length<1000)break;
        }
      }finally{insert.free();}

      // Remove cloud-deleted rows only when the device has no pending local edit.
      const localKeys=rows(`SELECT "${pk}" AS k FROM "${table}"`);
      const pendingAfterFetch=new Set(rows('SELECT pk_json FROM _v95_change_queue WHERE table_name=?',[table]).map(x=>String(x.pk_json)));
      const toDelete=[];
      for(const item of localKeys){
        const key=v95SqlitePkValue(table,item.k),keyJson=JSON.stringify(key);
        if(seenKeys.has(keyJson)||pendingKeys.has(keyJson)||pendingAfterFetch.has(keyJson))continue;
        toDelete.push(key);
      }
      if(toDelete.length){
        const del=db.prepare(`DELETE FROM "${table}" WHERE "${pk}"=?`);
        try{
          for(let i=0;i<toDelete.length;i+=1000){
            const group=toDelete.slice(i,i+1000);db.run('BEGIN');
            try{for(const key of group){del.run([key]);db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,JSON.stringify(key)]);totalDeleted++;}db.run('COMMIT');}
            catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
          }
        }finally{del.free();}
      }
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent=`Baseline ${tableIndex+1}/${tables.length} tabel selesai · ${totalFetched.toLocaleString('id-ID')} baris diperiksa`;
    });
  }finally{
    // Recreate the original queue triggers before normal app interaction resumes.
    for(const sql of triggerSql){try{db.exec(sql)}catch(e){console.error('Restore V95 local sync trigger failed:',e.message||e);throw e;}}
    v95ApplyingCloud=priorApplying;
  }
  // One database snapshot per baseline, then move the durable cursor. Any cloud
  // changes committed during this snapshot have IDs above snapshotCursor and are
  // picked up by the ordinary delta pass immediately afterward.
  await v95OriginalPersist();
  v95SaveLocalCloudCursor(snapshotCursor);
  v95CatchupUncheckpointedEvents=0;
  v95CloudMirrorPersistRequested=false;
  return {fetched:totalFetched,upserted:totalInserted,deleted:totalDeleted,cursor:snapshotCursor};
}
function v95SqlitePkValue(table,value){
  const numeric=['area_cover','assignments','lpd_records','move_route_history','pw_area_adjustment_approval','pw_area_history','pw_area_map','pw_exclusions','pw_pw_review','pw_records','pw_runs','pw_uploads','sales_name_update_log'];
  return numeric.includes(table)?Number(value):String(value);
}
async function v95PullCloudChanges(afterId=null, options={}){
  if(!v95Client||!v95Session||!db)return {available:false,applied:0,cursor:afterId||0,hasMore:false};
  const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
  const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
  const defaultBatch=(mobile||lowMemory)?100:200;
  const BATCH_SIZE=Math.max(100,Math.min(900,Number(options.batchSize)||defaultBatch));
  const REMOTE_FETCH_SIZE=80;
  const REMOTE_FETCH_CONCURRENCY=(mobile||lowMemory)?1:2;
  const cursor=Math.max(0,Number(afterId)||0);
  const query=v95Client.from('v95_sync_changes')
    .select('id,table_name,pk_value,operation')
    .eq('owner_id',v95DataOwnerId())
    .gt('id',cursor)
    .order('id',{ascending:true})
    .limit(BATCH_SIZE+1);
  const {data,error}=await query;
  if(error){
    if(v95IsMissingSyncTable(error)){v95CloudDeltaAvailable=false;return {available:false,applied:0,cursor,hasMore:false};}
    throw new Error('Mengambil perubahan cloud: '+error.message);
  }
  const fetchedRows=data||[];
  if(!fetchedRows.length){v95CloudDeltaAvailable=true;return {available:true,applied:0,externalChanged:false,cursor,hasMore:false,fetched:0};}
  const hasMore=fetchedRows.length>BATCH_SIZE;
  const events=fetchedRows.slice(0,BATCH_SIZE);

  // Process only one small page. Older builds tried to drain the entire cursor
  // in a single tab event; stale Android caches could therefore freeze while
  // hundreds/thousands of rows were fetched and applied at once.
  const latest=new Map();
  let externalChanged=false;
  const externalTables=new Set(['customer_photos','customer_survey_history','customer_survey_entries','app_settings']);
  let readCursor=cursor;
  for(const ev of events){
    const id=Number(ev.id)||readCursor;
    readCursor=Math.max(readCursor,id);
    const table=String(ev.table_name||''),pk=String(ev.pk_value??'');
    if(!pk)continue;
    if(!V95_TABLES[table]){if(externalTables.has(table))externalChanged=true;continue;}
    latest.set(table+'|'+pk,{id,table,pk,operation:ev.operation==='D'?'D':'U'});
  }

  const localPending=new Set(rows('SELECT table_name,pk_json FROM _v95_change_queue').map(x=>{
    let v;try{v=JSON.parse(x.pk_json)}catch(_){v=x.pk_json;}
    return String(x.table_name)+'|'+String(v);
  }));
  const groups=new Map();
  for(const ev of latest.values()){
    if(localPending.has(ev.table+'|'+ev.pk))continue;
    if(!groups.has(ev.table))groups.set(ev.table,[]);
    groups.get(ev.table).push(ev);
  }
  let applied=0;
  for(const [table,groupEvents] of groups){
    const meta=V95_TABLES[table];
    const cols=rows(`PRAGMA table_info("${table}")`).map(x=>x.name);
    // Fetch independent key groups concurrently with a small mobile worker pool.
    // Keep SQLite writes serialized below, so transactions never overlap.
    const batches=v95Chunks(groupEvents,REMOTE_FETCH_SIZE);
    const fetchedBatches=new Array(batches.length);
    await v95RunLimited(batches,REMOTE_FETCH_CONCURRENCY,async(batch,batchIndex)=>{
      const updateKeys=batch.filter(x=>x.operation!=='D').map(x=>v95SqlitePkValue(table,x.pk));
      let remoteRows=[];
      if(updateKeys.length){
        const {data:remoteData,error:remoteError}=await v95Client.from(table).select('*').in(meta.pk,updateKeys);
        if(remoteError)throw new Error(`Mengambil perubahan ${table}: ${remoteError.message}`);
        remoteRows=remoteData||[];
      }
      fetchedBatches[batchIndex]={batch,rowMap:new Map(remoteRows.map(r=>[String(r[meta.pk]),r]))};
    });
    for(const fetched of fetchedBatches){
      const batch=fetched.batch;
      const rowMap=fetched.rowMap;
      const keyPairs=batch.map(ev=>({ev,key:v95SqlitePkValue(table,ev.pk),pkJson:JSON.stringify(v95SqlitePkValue(table,ev.pk))}));
      const pendingJson=keyPairs.map(x=>x.pkJson);
      let pendingNowSet=new Set();
      if(pendingJson.length){
        const placeholders=pendingJson.map(()=>'?').join(',');
        const pendingRows=rows(`SELECT pk_json FROM _v95_change_queue WHERE table_name=? AND pk_json IN (${placeholders})`,[table,...pendingJson]);
        pendingNowSet=new Set(pendingRows.map(x=>String(x.pk_json)));
      }
      const priorApplying=v95ApplyingCloud;v95ApplyingCloud=true;
      try{
        db.run('BEGIN');
        try{
          for(const pair of keyPairs){
            const {ev,key,pkJson}=pair;
            if(pendingNowSet.has(pkJson))continue;
            const remote=rowMap.get(String(ev.pk));
            if(ev.operation==='D'||!remote){db.run(`DELETE FROM "${table}" WHERE "${meta.pk}"=?`,[key]);}
            else{
              const values=cols.map(c=>remote[c]===undefined?null:remote[c]);
              db.run(`INSERT OR REPLACE INTO "${table}" (${cols.map(c=>'"'+c+'"').join(',')}) VALUES (${cols.map(()=>'?').join(',')})`,values);
            }
            // A remote mirror must never be echoed back as a local edit.
            db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,pkJson]);
            applied++;
          }
          db.run('COMMIT');
        }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
      }finally{v95ApplyingCloud=priorApplying;}
    }
  }
  // Cursor in memory can move on page-by-page, but the durable cursor only
  // moves after an IndexedDB snapshot succeeds. A reload replays at most one
  // checkpoint window; it never skips cloud changes after an interrupted save.
  v95WorkingCloudCursor=readCursor;
  v95WorkingCloudCursorOwner=String(v95Session?.user?.id||'');
  v95CatchupUncheckpointedEvents+=events.length;
  if(applied)v95CloudMirrorPersistRequested=true;
  const checkpointDue=!hasMore||v95CatchupUncheckpointedEvents>=V95_CLOUD_CHECKPOINT_EVENTS;
  if(checkpointDue){
    // Persist the large SQLite snapshot only at a 50k-event checkpoint or at
    // the end of catch-up, not after every 100/700-row page. If interrupted,
    // the durable cursor remains behind and the last uncheckpointed window is
    // safely replayed on the next launch.
    if(v95CloudMirrorPersistRequested)await v95FlushCloudMirrorPersist();
    v95SaveLocalCloudCursor(readCursor);
    v95CatchupUncheckpointedEvents=0;
  }
  v95CloudDeltaAvailable=true;
  return {available:true,applied,externalChanged,cursor:readCursor,hasMore,fetched:events.length,checkpointed:checkpointDue};
}
// Lightweight rotating integrity audit; runs only after the UI is ready.
let v95IntegrityAuditIndex=0,v95IntegrityAuditPromise=null,v95IntegrityAuditLastAt=0;
async function v95RunIntegrityAudit(reason='periodic'){
 if(!v95CloudReady||!v95Client||!v95Session||!db||document.hidden||v95IntegrityAuditPromise||v95SyncPromise||v95DeltaSyncPromise||v95CachedBootWarmupPromise)return {skipped:true};
 v95IntegrityAuditPromise=(async()=>{
  const entries=Object.entries(V95_TABLES),selected=[];
  for(let i=0;i<Math.min(4,entries.length);i++)selected.push(entries[(v95IntegrityAuditIndex+i)%entries.length]);
  v95IntegrityAuditIndex=(v95IntegrityAuditIndex+selected.length)%entries.length;
  const mismatches=[];
  for(const [table,meta] of selected){
   const local=Number(rows(`SELECT COUNT(*) AS n FROM "${table}"`)[0]?.n||0);
   const cols=rows(`PRAGMA table_info("${table}")`).map(x=>x.name);
   let q=v95Client.from(table).select(meta.pk,{count:'exact',head:true});
   if(cols.includes('owner_id'))q=q.eq('owner_id',v95DataOwnerId());
   const {count,error}=await q;if(error)throw new Error(`Audit ${table}: ${error.message}`);
   if(local!==Number(count||0))mismatches.push({table,local,cloud:Number(count||0)});
  }
  v95IntegrityAuditLastAt=Date.now();
  if(mismatches.length){
   const detail=mismatches.map(x=>`${x.table} lokal ${x.local} · cloud ${x.cloud}`).join('; ');
   v95SetCloudStatus('PERBEDAAN DATA TERDETEKSI · '+detail,false);
   const runtime=document.getElementById('runtimeStatus');
   if(runtime)runtime.textContent='Audit menemukan perbedaan jumlah tabel. Tidak ada data yang dihapus; perlu rekonsiliasi aman.';
   console.warn('V95 integrity audit mismatch:',mismatches);
  }
  return {mismatches};
 })();
 try{return await v95IntegrityAuditPromise;}finally{v95IntegrityAuditPromise=null;}
}
async function v95RunBackgroundSync(reason='startup'){
  if(!v95CloudReady||!v95Session||!v95Client||!db)return {available:false,applied:0};
  const importHold=rows("SELECT value FROM _v95_local_meta WHERE key='sync_hold_after_snapshot_import'")[0]?.value==='1';
  if(importHold){
    const pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    v95SetCloudStatus(`Snapshot tersimpan lokal · ${pending.toLocaleString('id-ID')} perubahan menunggu · sinkronisasi cloud ditahan untuk menjaga RU. Tekan Sinkronkan bila siap.`,true);
    return {available:true,applied:0,deferred:true,reason:'snapshot-import-ru-hold',pending};
  }
  // Avoid racing background delta pulls with startup-only cache/schema warmup.
  // The warmup schedules a normal sync pass when it has finished.
  if(v95CachedBootWarmupPromise)return Promise.resolve({available:true,applied:0,deferred:true});
  if(v95DeltaSyncPromise)return v95DeltaSyncPromise;
  v95DeltaSyncPromise=(async()=>{
    try{
      // Local edits are pushed first in 300-row mobile / 500-row desktop batches.
      await v95SyncChanges();
      const cursor=v95GetWorkingCloudCursor();
      const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
      const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
      // Keep every cloud catch-up page bounded to 100 records, including desktop.
      // SQLite applies each page synchronously; smaller pages reduce the longest
      // uninterrupted main-thread task on large customer databases.
      const result=await v95PullCloudChanges(cursor,{batchSize:100});
      if(!result.hasMore&&!document.hidden&&Date.now()-v95IntegrityAuditLastAt>110000){
        v95RunIntegrityAudit(reason).catch(e=>console.warn('V95 integrity audit deferred:',e.message||e));
      }
      if(!result.available){
        v95SetCloudStatus('Online · cache lokal aktif · migrasi sinkronisasi V95 perlu diperiksa',false);
        return result;
      }

      const changed=!!(result.applied||result.externalChanged);
      if(changed){
        v95CatchupUiRefreshPending=true;
        v95CatchupTotalApplied+=Number(result.applied||0);
        window.__v95BaseFiltersReady=false;
        if(result.externalChanged&&typeof v95DashboardCache!=='undefined')v95DashboardCache.at=0;
      }

      if(result.hasMore){
        // Do NOT rebuild Dashboard, Input Survey or Move Route after each 100-row
        // page. On Android these full renders were the source of repeated refreshes.
        v95CatchupBatchStreak++;
        v95SetCloudStatus('Sinkronisasi cloud bertahap berjalan · halaman tetap aktif',true);
        const runtime=document.getElementById('runtimeStatus');
        if(runtime)runtime.textContent='Sedang menyelaraskan perubahan cloud lama secara bertahap. Modul tidak dimuat ulang sampai proses pengejaran selesai.';
        const slowDevice=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
        const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
        // Larger mobile pages plus a short yield replace the old 5-second wait
        // after every 100 rows. Every 10 pages we yield briefly to the browser.
        let delay=(mobile||slowDevice)?1500:700;
        if(v95CatchupBatchStreak>=4){delay=4000;v95CatchupBatchStreak=0;}
        if(v95CloudReady&&!document.hidden)v95ScheduleBackgroundSync(delay,'bounded-delta-continuation');
        return {...result,catchup:true,totalApplied:v95CatchupTotalApplied};
      }

      // The cursor has reached the current end. Refresh the visible page once,
      // not once per batch. New changes arriving afterward use Realtime's
      // single-row handler and do not enter this full-page refresh path.
      v95CatchupBatchStreak=0;
      const shouldRefresh=v95CatchupUiRefreshPending;
      v95CatchupUiRefreshPending=false;
      const totalApplied=v95CatchupTotalApplied;
      v95CatchupTotalApplied=0;
      if(shouldRefresh){
        const active=document.querySelector('.page.active')?.id;
        if(document.getElementById('dashboard')?.classList.contains('active')){
          try{dashboard();}catch(e){console.warn('Refresh dashboard setelah sinkronisasi:',e.message||e);}
        }else if(active==='moveRoutePage'&&typeof window.mvLoadHistory==='function'){
          try{window.mvLoadHistory();}catch(e){console.warn('Refresh riwayat pindah rute:',e.message||e);}
        }else if(['customers','sales','cover','routeRecap'].includes(active)){
          try{setPage(active);}catch(e){console.warn('Refresh modul setelah sinkronisasi:',e.message||e);}
        }else if(active==='inputSurveyPage'&&typeof v95FieldOpenPage==='function'){
          try{v95FieldOpenPage();}catch(e){console.warn('Refresh Input Survey setelah sinkronisasi:',e.message||e);}
        }
      }
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent=shouldRefresh
        ?`Sinkronisasi selesai · ${totalApplied.toLocaleString('id-ID')} perubahan diterapkan ke cache.`
        :'Cache lokal sudah tersinkron dengan Supabase.';
      v95SetCloudStatus('Online · semua perubahan cloud tersinkron',true);
      return {...result,catchup:false,totalApplied};
    }catch(e){
      v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda: '+(e.message||String(e)),false);
      console.warn('V95 background sync tertunda:',e.message||e);
      return {available:false,applied:0,error:e};
    }
  })();
  try{return await v95DeltaSyncPromise;}finally{v95DeltaSyncPromise=null;}
}
let v95AndroidResumeQuietUntil=0;
function v95ScheduleBackgroundSync(delay=900,reason='scheduled'){
  // A suspended tab must not start database sync work in the background.
  // Android resume itself is deliberately not a reason to inspect the database.
  if(document.hidden)return;
  if(reason==='visible')return;
  if(Date.now()<v95AndroidResumeQuietUntil&&!['online','manual'].includes(reason))return;
  if(v95BackgroundSyncTimer)clearTimeout(v95BackgroundSyncTimer);
  v95BackgroundSyncTimer=setTimeout(()=>{
    v95BackgroundSyncTimer=null;
    if(document.hidden)return;
    const run=()=>{if(!document.hidden)v95RunBackgroundSync(reason);};
    const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
    // On Android, requestIdleCallback can defer a task by several seconds for
    // every page. Use the already-yielded timer directly instead.
    if(!mobile&&'requestIdleCallback' in window)requestIdleCallback(run,{timeout:1500});else run();
  },Math.max(0,Number(delay)||0));
}
function v95StartRealtimeSync(){
  if(!v95Client||!v95Session||!v95CloudReady||!v95Client.channel)return;
  try{
    if(v95RealtimeChannel){v95Client.removeChannel(v95RealtimeChannel).catch(()=>{});v95RealtimeChannel=null;}
    const onLogChange=(payload)=>{
      const log=payload?.new||payload?.record||null;
      // Move-route history is a small, UI-specific table and keeps its targeted
      // one-row refresh. Assignments can contain hundreds of thousands of rows:
      // never issue one REST SELECT per Realtime notification. Let the normal
      // delta synchronizer coalesce keys and fetch assignment rows in bounded
      // IN(...) batches instead.
      if(log&&String(log.table_name||'')==='move_route_history'&&typeof window.mvHandleRealtimeLogChange==='function'){
        window.mvHandleRealtimeLogChange(log).catch(e=>console.warn('Realtime V95 move-history apply:',e.message||e));
        return;
      }
      v95ScheduleBackgroundSync(500,'realtime');
    };
    v95RealtimeChannel=v95Client.channel('v95-sync-'+v95DataOwnerId()+'-'+v95Session.user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'v95_sync_changes',filter:'owner_id=eq.'+v95DataOwnerId()},onLogChange)
      // The bounded changelog reuses one row per owner/table/key. Existing keys
      // therefore emit UPDATE rather than INSERT when their latest event moves.
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'v95_sync_changes',filter:'owner_id=eq.'+v95DataOwnerId()},onLogChange)
      .subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('Realtime V95 tidak tersedia; sinkronisasi tetap berjalan saat aplikasi dibuka/aktif.');});
  }catch(e){console.warn('Realtime V95:',e.message||e);}
}
if(!window.__v95SyncLifecycleBound){
  window.__v95SyncLifecycleBound=true;
  const scheduleNextPoll=(delay=120000)=>{
    if(v95BackgroundPollTimer)clearTimeout(v95BackgroundPollTimer);
    v95BackgroundPollTimer=setTimeout(()=>{
      v95BackgroundPollTimer=null;
      if(v95CloudReady&&navigator.onLine&&!document.hidden)v95ScheduleBackgroundSync(0,'periodic');
      // The next check is measured from the last visible/active period, not from
      // time spent in Android Recent Apps.
      if(!document.hidden)scheduleNextPoll(120000);
    },delay);
  };
  window.addEventListener('online',()=>{
    if(!document.hidden)v95ScheduleBackgroundSync(300,'online');
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      if(v95BackgroundSyncTimer){clearTimeout(v95BackgroundSyncTimer);v95BackgroundSyncTimer=null;}
      if(v95BackgroundPollTimer){clearTimeout(v95BackgroundPollTimer);v95BackgroundPollTimer=null;}
      // Flush only a pending local IndexedDB snapshot. Do not make a cloud request
      // while the app is minimized, and do not close/recreate the live SQLite DB.
      if(v95AutoPersistTimer){
        clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;
        v95OriginalPersist().catch(e=>console.warn('Snapshot lokal saat minimize tertunda:',e.message||e));
      }
    }else{
      // Keep the in-memory SQLite database and current screen. No boot, database
      // scan, delta pull, or dashboard refresh is triggered by returning to the app.
      v95AndroidResumeQuietUntil=Date.now()+15000;
      scheduleNextPoll(120000);
    }
  });
  window.addEventListener('pagehide',()=>{
    if(v95BackgroundSyncTimer){clearTimeout(v95BackgroundSyncTimer);v95BackgroundSyncTimer=null;}
    if(v95AutoPersistTimer){
      clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;
      v95OriginalPersist().catch(e=>console.warn('Snapshot lokal sebelum pagehide tertunda:',e.message||e));
    }
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted){
      v95AndroidResumeQuietUntil=Date.now()+15000;
      scheduleNextPoll(120000);
    }
  });
  // Backup polling runs every two minutes of visible use. Time spent minimized
  // in Android Recent Apps does not cause an immediate database check on resume.
  scheduleNextPoll(120000);
}

async function v95FetchFullRemoteDatabase(){
  const nextDb=new SQL.Database();
  try{
    nextDb.exec(V95_SQLITE_SCHEMA);
    const names=rowsFromDb(nextDb,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
    const needed=Object.keys(V95_TABLES);
    const missing=needed.filter(t=>!names.includes(t));
    if(missing.length)throw new Error('Skema lokal tidak lengkap: '+missing.join(', '));

    // Defer secondary indexes on the largest table during the initial bulk load.
    // Building these indexes once after 72k inserts is substantially cheaper than
    // updating six indexes for every inserted assignment row.
    const assignmentIndexes=rowsFromDb(nextDb,`SELECT name,sql FROM sqlite_master
      WHERE type='index' AND tbl_name='assignments' AND sql IS NOT NULL ORDER BY name`);
    for(const item of assignmentIndexes){
      const safeName=String(item.name).replace(/"/g,'""');
      nextDb.run(`DROP INDEX IF EXISTS "${safeName}"`);
    }

    let total=0,assignmentIndexesRestored=false;
    for(let i=0;i<needed.length;i++){
      const table=needed[i];
      const loaded=await v95LoadRemoteTable(nextDb,table,i,needed.length);
      total+=loaded;
      if(table==='assignments'){
        for(const item of assignmentIndexes)nextDb.exec(item.sql);
        assignmentIndexesRestored=true;
        v95SetLoadProgress(Math.min(90,4+Math.round(((i+1)/needed.length)*84)),`Assignments selesai: ${loaded.toLocaleString('id-ID')} baris. Menyiapkan indeks lokal…`);
      }
    }
    if(!assignmentIndexesRestored){for(const item of assignmentIndexes)nextDb.exec(item.sql);}
    return {database:nextDb,total};
  }catch(e){try{nextDb.close()}catch(_){}throw e;}
}
async function v95FinishCachedBootWarmup(session,options={}){
  if(v95CachedBootWarmupPromise)return v95CachedBootWarmupPromise;
  const ownerId=String(session?.user?.id||'');
  v95CachedBootWarmupPromise=(async()=>{
    // Let the dashboard paint before doing any optional startup maintenance.
    await new Promise(resolve=>setTimeout(resolve,250));
    if(!db||!v95CloudReady||String(v95Session?.user?.id||'')!==ownerId)return;
    try{
      if(options.persistNeeded){
        // Persist local schema/queue upgrades after the UI is usable. If Android
        // closes during this step, the untouched IndexedDB snapshot is still safe
        // and the same idempotent upgrade will run on the next cold start.
        await v95OriginalPersist();
      }
      if(options.loadMaster&&V95_TABLES.master_kecamatan){
        const masterCount=Number(rows('SELECT COUNT(*) AS n FROM master_kecamatan')[0]?.n||0);
        if(!masterCount){
          v95SetCloudStatus('Cache lokal aktif · melengkapi Master Kecamatan di latar belakang…',true);
          await v95LoadRemoteTable(db,'master_kecamatan',0,1);
          await v95OriginalPersist();
        }
      }
      // Never rebuild/reconcile every cloud table during a cached app session.
      // A large backlog is consumed by the bounded delta worker in small pages.
      // This keeps SQLite responsive for every module while preserving local data.
      const localCursor=v95GetLocalCloudCursor();
      const highWater=await v95ReadCloudHighWater();
      const backlog=highWater===null?0:Math.max(0,highWater-(localCursor===null?0:localCursor));
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent=highWater===null
        ?'Cache lokal siap · sinkronisasi perubahan menunggu.'
        :backlog>0
          ?`Cache lokal siap · ${backlog.toLocaleString('id-ID')} perubahan akan disinkronkan bertahap tanpa memuat ulang seluruh database.`
          :'Cache lokal siap · tidak ada perubahan cloud tertunda.';
    }catch(error){
      // Local database stays open and editable. A failed optional cloud warmup
      // leaves the durable cloud cursor unchanged so the next sync can retry.
      v95SetCloudStatus('Cache lokal siap · penyelarasan cloud tertunda: '+(error.message||error),false);
      console.warn('V95 cached startup warmup:',error);
    }
  })();
  try{return await v95CachedBootWarmupPromise;}
  finally{
    v95CachedBootWarmupPromise=null;
    if(v95CloudReady&&db){
      // Let the local Dashboard and its first paint settle before the first cloud
      // catch-up. The local cache is already available; this short delay does not
      // block data access or manual sync and avoids competing with startup queries.
      const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
      const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
      v95ScheduleBackgroundSync((mobile||lowMemory)?4500:2500,'cache-open-after-warmup');
    }
  }
}

async function v95BootSession(session){
  const requestedUserId=String(session?.user?.id||'');
  const activeUserId=String(v95Session?.user?.id||'');
  if(db&&v95CloudReady&&requestedUserId&&requestedUserId===activeUserId){
    v95Session=session;v95ShowAuthWall(false);
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    return {reused:true};
  }
  v95Session=session;v95ActiveAccess=null;v95ActiveOwnerId='';
  await v95LoadCurrentUserAccess(session);
  const nextOwner=String(session?.user?.id||'');
  if(nextOwner!==v95WorkingCloudCursorOwner){
    v95WorkingCloudCursorOwner=nextOwner;v95WorkingCloudCursor=v95GetLocalCloudCursor();v95CatchupUncheckpointedEvents=0;
  }
  v95CloudReady=false;v95Hydrating=true;v95ShowAuthWall(true);
  document.getElementById('v95LoginForm').style.display='none';
  document.getElementById('v95LoadProgress').style.display='block';
  v95SetLoadProgress(2,'Memeriksa cache IndexedDB…');
  if(db){try{db.close()}catch(_){}db=null;}
  try{
    const cached=await v95TryRestoreLocalCache(session);
    const hasTursoWorker=!!V95_CFG.TURSO_WORKER_URL;
    let tursoCacheReady=!hasTursoWorker;
    try{tursoCacheReady=tursoCacheReady||localStorage.getItem(v95TursoCacheBackendKey(session))==='turso-worker-v1';}catch(_){}
    window.CDS_V95_TURSO_BASELINE_READY=tursoCacheReady;
    if(cached){
      db=cached.database;
      const queueUpgraded=v95InstallChangeQueue(db);
      if(hasTursoWorker&&!tursoCacheReady){
        v95SetLoadProgress(7,'Menyiapkan perpindahan cache lama ke Turso…');
        try{
          // Preserve pending offline edits before reconciling the old browser
          // snapshot against Turso. Drain bounded batches to avoid dropping edits.
          v95Hydrating=false;v95CloudReady=true;
          let pending=0,passes=0;
          while(passes<100){
            pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
            if(!pending)break;
            await v95SyncChanges();passes++;
          }
          pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
          if(pending)throw new Error('Antrean lokal masih tersisa: '+pending.toLocaleString('id-ID')+' perubahan.');
          v95Hydrating=true;v95CloudReady=false;
          const baselineCursor=await v95ReadCloudHighWater();
          if(baselineCursor===null)throw new Error('Log v95_sync_changes tidak tersedia pada Turso.');
          const verifiedCounts=await v95VerifyTursoBaselineCounts(false);
          v95SetLoadProgress(16,'Baseline Turso diverifikasi · '+verifiedCounts.customers.cloud.toLocaleString('id-ID')+' customer · '+verifiedCounts.assignments.cloud.toLocaleString('id-ID')+' penugasan. Memperbarui cache lokal…');
          const baseline=await v95RefreshExistingCacheFromCloud(baselineCursor);
          const delta=await v95PullCloudChanges(baselineCursor);
          if(!delta.available)throw new Error('Log perubahan Turso tidak dapat dibaca setelah baseline.');
          v95SaveLocalCloudCursor(delta.cursor);
          await v95OriginalPersist();
          v95MarkTursoCacheBackend(session);
          const assignmentCount=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
          afterOpen();v95Hydrating=false;v95CloudReady=true;
          v95SetOnlineReady(session,assignmentCount,false);
          const runtime=document.getElementById('runtimeStatus');
          if(runtime)runtime.textContent='Baseline Turso selesai · '+Number(baseline.fetched||0).toLocaleString('id-ID')+' baris diperiksa · cache IndexedDB diperbarui.';
          return;
        }catch(migrationError){
          // Restore the last durable browser snapshot if the first Turso
          // baseline cannot be verified. Do not label a legacy cache as online.
          try{db?.close()}catch(_){}db=null;
          try{
            const saved=await idbGet();
            if(saved){
              const bytes=saved instanceof Uint8Array?saved:(saved instanceof ArrayBuffer?new Uint8Array(saved):new Uint8Array(saved.buffer||saved));
              db=new SQL.Database(bytes);v95InstallChangeQueue(db);
            }
          }catch(restoreError){console.warn('Pulihkan cache IndexedDB:',restoreError.message||restoreError);}
          v95Hydrating=false;
          const workerOnline=String(window.CDS_V95_TURSO_STATUS||'')==='online';
          // The local snapshot is still usable and the Worker may remain online.
          // Keep the actions available so Sync can drain local edits and Refresh
          // can retry the protected baseline. Never mark this cache as verified.
          v95CloudReady=!!(db&&v95Session&&v95Client&&workerOnline);
          if(db){
            afterOpen();v95ShowAuthWall(false);
            const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=false;
            const prefix=workerOnline?'Turso Online · baseline cache belum diverifikasi':'Turso Offline · baseline cache belum berhasil';
            v95SetCloudStatus(prefix+'; cache lokal dipertahankan. '+(migrationError.message||migrationError),false);
            const runtime=document.getElementById('runtimeStatus');
            if(runtime)runtime.textContent=workerOnline
              ?'Cache lokal aman. Sinkronkan dapat mengirim antrean lokal; Periksa update akan mencoba ulang baseline Turso.'
              :'Cache lokal aman, tetapi Worker belum dapat dijangkau. Tombol sinkronisasi aktif kembali setelah koneksi pulih.';
            console.warn('Baseline Turso tertunda; cache lokal dipertahankan:',migrationError);
            return;
          }
          throw migrationError;
        }
      }
      const masterCount=V95_TABLES.master_kecamatan
        ?Number(rowsFromDb(db,'SELECT COUNT(*) AS n FROM master_kecamatan')[0]?.n||0):1;
      afterOpen();v95Hydrating=false;v95CloudReady=true;
      v95SetOnlineReady(session,cached.assignmentCount,true);
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent='Cache IndexedDB terverifikasi dari Turso. Pemeriksaan perubahan berjalan di latar belakang.';
      const warmupOptions={persistNeeded:!!(cached.schemaUpgraded||queueUpgraded),loadMaster:!!(V95_TABLES.master_kecamatan&&!masterCount)};
      setTimeout(()=>{
        v95FinishCachedBootWarmup(session,warmupOptions).catch(error=>{
          console.warn('Warmup cache Turso ditunda:',error.message||error);
          v95ScheduleBackgroundSync(1200,'cache-warmup-retry');
        });
      },250);
      return;
    }
    v95SetLoadProgress(4,(v95CacheRestoreReason?'Cache lokal dilewati: '+v95CacheRestoreReason+'. ':'Cache lokal belum tersedia. ')+'Mengambil database awal dari Turso…');
    const verifiedCounts=await v95VerifyTursoBaselineCounts(true);
    v95SetLoadProgress(6,'Memuat Turso · '+verifiedCounts.customers.cloud.toLocaleString('id-ID')+' customer · '+verifiedCounts.assignments.cloud.toLocaleString('id-ID')+' penugasan…');
    let baselineCursor=null;
    try{baselineCursor=await v95ReadCloudHighWater();}
    catch(error){console.warn('Penanda sinkronisasi Turso:',error.message||error);}
    const fresh=await v95FetchFullRemoteDatabase();
    db=fresh.database;v95InstallChangeQueue(db);
    v95SetLoadProgress(93,`Data awal Turso diterima: ${fresh.total.toLocaleString('id-ID')} baris. Menyiapkan Dashboard…`);
    afterOpen();await v95OriginalPersist();v95MarkTursoCacheBackend(session);
    v95Hydrating=false;v95CloudReady=true;
    const assignmentCount=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
    v95SetOnlineReady(session,assignmentCount,false);
    if(baselineCursor!==null){
      try{
        const delta=await v95PullCloudChanges(baselineCursor);
        if(delta.available)v95SaveLocalCloudCursor(delta.cursor);
      }catch(error){console.warn('Perubahan selama baseline Turso:',error.message||error);v95ScheduleBackgroundSync(900,'baseline-retry');}
    }
  }catch(error){
    v95Hydrating=false;v95CloudReady=false;
    try{db?.close()}catch(_){}db=null;
    document.getElementById('v95LoginForm').style.display='block';
    document.getElementById('v95LoadProgress').style.display='none';
    v95SetTursoConnectionState('offline');
    v95SetAuthStatus('Gagal menyiapkan database Turso melalui Worker: '+(error.message||error)+'\\nCache IndexedDB lama tetap dipertahankan jika tersedia.',true);
    console.error('V95 Turso Worker boot failed:',error);
    throw error;
  }
}
async function v95RetryTursoBaseline(session){
  if(!db||!v95Client||!v95Session||!session)throw new Error('Cache lokal atau sesi login belum siap.');
  const backupBytes=db.export();
  try{
    // Drain queued offline edits first. Re-sending the same upserts is safe if
    // this operation is retried after an interrupted baseline.
    v95Hydrating=false;v95CloudReady=true;
    let pending=0,passes=0;
    while(passes<100){
      pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      if(!pending)break;
      await v95SyncChanges();
      passes++;
    }
    pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    if(pending)throw new Error('Antrean lokal masih tersisa: '+pending.toLocaleString('id-ID')+' perubahan.');
    v95Hydrating=true;v95CloudReady=false;
    const baselineCursor=await v95ReadCloudHighWater();
    if(baselineCursor===null)throw new Error('Log v95_sync_changes belum tersedia di Turso. Perlu diperiksa sebelum baseline dapat diselesaikan.');
    const counts=await v95VerifyTursoBaselineCounts(false);
    v95SetLoadProgress(16,'Baseline Turso diverifikasi · '+counts.customers.cloud.toLocaleString('id-ID')+' customer · '+counts.assignments.cloud.toLocaleString('id-ID')+' penugasan. Memperbarui cache…');
    const baseline=await v95RefreshExistingCacheFromCloud(baselineCursor);
    const delta=await v95PullCloudChanges(baselineCursor);
    if(!delta.available)throw new Error('Log perubahan Turso belum dapat dibaca setelah baseline.');
    v95SaveLocalCloudCursor(delta.cursor);
    await v95OriginalPersist();
    v95MarkTursoCacheBackend(session);
    afterOpen();
    v95Hydrating=false;v95CloudReady=true;
    const assignmentCount=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
    v95SetOnlineReady(session,assignmentCount,false);
    return baseline;
  }catch(error){
    // Roll back the in-memory database to the exact pre-retry SQLite snapshot.
    try{db?.close()}catch(_){}
    try{
      db=new SQL.Database(backupBytes);
      v95InstallChangeQueue(db);
      afterOpen();
    }catch(restoreError){
      console.error('Restore cache after failed Turso baseline:',restoreError);
    }
    v95Hydrating=false;
    const workerOnline=String(window.CDS_V95_TURSO_STATUS||'')==='online';
    v95CloudReady=!!(db&&v95Session&&v95Client&&workerOnline);
    if(db){
      v95ShowAuthWall(false);
      v95SetCloudStatus((workerOnline?'Turso Online · baseline cache belum diverifikasi':'Turso Offline · baseline cache belum berhasil')+'; cache lokal dipulihkan. '+(error.message||error),false);
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent='Baseline Turso belum selesai. Cache lokal sebelumnya dipulihkan tanpa menghapus data.';
    }
    throw error;
  }
}
async function v95RefreshCloudDatabase(){
  if(!v95CanUseCloudActions())throw new Error('Login dan database lokal belum siap. Silakan tunggu proses pemuatan database.');
  const button=document.getElementById('v95RefreshData');
  if(button){button.disabled=true;button.textContent='Menghubungi Turso…';}
  v95SetCloudStatus('Menghubungi Turso untuk memeriksa perubahan…',false);
  try{
    if(!v95TursoCacheVerified(v95Session)){
      const baseline=await v95RetryTursoBaseline(v95Session);
      toast('Baseline Turso berhasil diverifikasi. '+Number(baseline.fetched||0).toLocaleString('id-ID')+' baris telah diperiksa.');
      return;
    }
    const result=await v95RunBackgroundSync('manual');
    if(!result.available)throw new Error('Log perubahan Turso belum tersedia atau belum dapat dibaca melalui Worker.');
    toast(result.applied?`${result.applied.toLocaleString('id-ID')} perubahan Turso diterapkan.`:'Data Turso sudah terbaru. Tidak perlu mengunduh ulang assignments.');
  }finally{
    if(button){button.disabled=!v95CanUseCloudActions();button.textContent='↻ Periksa update';}
  }
}
function v95RequestUrl(input){
  try{
    const raw=(typeof Request!=='undefined'&&input instanceof Request)?input.url:String(input);
    return new URL(raw,window.location.href).href;
  }catch(_){return String(input||'');}
}
function v95RequestBearer(request){
  try{
    const value=request.headers.get('Authorization')||'';
    return value.replace(/^Bearer\s+/i,'').trim();
  }catch(_){return '';}
}
function v95IsFatalRefreshError(error){
  const message=String(error?.message||error||'').toLowerCase();
  return /invalid refresh token|refresh token.*(expired|invalid)|refresh_token_not_found|session_not_found|auth session missing|refresh token not found/.test(message);
}
function v95RequireSupabaseLogin(error){
  const form=document.getElementById('v95LoginForm');
  if(form)form.style.display='block';
  const progress=document.getElementById('v95LoadProgress');
  if(progress)progress.style.display='none';
  v95SetCloudStatus('Sesi Supabase perlu login ulang',false);
  v95SetAuthStatus('Sesi Supabase sudah tidak dapat diperbarui. Silakan login kembali. Cache lokal dan data customer tidak dihapus. '+(error?.message||''),true);
  v95ShowAuthWall(true);
}
async function v95RefreshSupabaseSession(failedAccessToken=''){
  if(!v95Client?.auth)throw new Error('Koneksi autentikasi Supabase belum siap.');
  if(v95AuthRefreshPromise)return v95AuthRefreshPromise;
  v95AuthRefreshPromise=(async()=>{
    const {data,error}=await v95Client.auth.getSession();
    if(error)throw error;
    const current=data?.session;
    if(!current?.refresh_token)throw new Error('Sesi Supabase tidak memiliki refresh token.');
    const expiresAt=Number(current.expires_at||0)*1000;
    // Another request/tab may already have refreshed the token while this
    // request was returning 401. Reuse that newer token instead of rotating again.
    if(failedAccessToken&&current.access_token&&current.access_token!==failedAccessToken&&(!expiresAt||expiresAt>Date.now()+15000)){
      v95Session=current;
      return current;
    }
    // Proactive calls only refresh when the access token is close to expiry.
    if(!failedAccessToken&&expiresAt>Date.now()+90000){
      v95Session=current;
      return current;
    }
    const refreshed=await v95Client.auth.refreshSession({refresh_token:current.refresh_token});
    if(refreshed.error)throw refreshed.error;
    if(!refreshed.data?.session?.access_token)throw new Error('Supabase tidak mengembalikan sesi baru setelah refresh token.');
    v95Session=refreshed.data.session;
    return refreshed.data.session;
  })();
  try{return await v95AuthRefreshPromise;}
  finally{v95AuthRefreshPromise=null;}
}
async function v95AuthAwareFetch(input,init){
  let request;
  try{
    request=(typeof Request!=='undefined'&&input instanceof Request)?input.clone():new Request(input,init);
  }catch(_){
    return v95NativeFetch(input,init);
  }
  const url=v95RequestUrl(request);
  const response=await v95NativeFetch(request.clone());
  // Do not intercept Supabase Auth endpoints; GoTrue must handle its own errors.
  if(response.status!==401||url.toLowerCase().includes('/auth/v1/'))return response;
  const failedToken=v95RequestBearer(request);
  try{
    const session=await v95RefreshSupabaseSession(failedToken);
    if(!session?.access_token)return response;
    const headers=new Headers(request.headers);
    headers.set('Authorization','Bearer '+session.access_token);
    const retryRequest=new Request(request,{headers});
    return await v95NativeFetch(retryRequest);
  }catch(error){
    console.warn('Supabase JWT refresh gagal:',error?.message||error);
    if(v95IsFatalRefreshError(error))v95RequireSupabaseLogin(error);
    else v95SetCloudStatus('Sesi Supabase belum dapat diperbarui · periksa koneksi',false);
    return response;
  }
}
function v95BindSupabaseAuthLifecycle(){
  if(!v95Client?.auth||v95AuthSubscription)return;
  try{
    const result=v95Client.auth.onAuthStateChange((event,session)=>{
      // Keep the application-level session pointer current after TOKEN_REFRESHED.
      // Do not await work inside this callback; Supabase auth callbacks run under
      // its internal lock.
      if(session){
        v95Session=session;
        if(event==='TOKEN_REFRESHED'&&v95Client?.realtime?.setAuth){
          Promise.resolve().then(()=>v95Client.realtime.setAuth(session.access_token)).catch(e=>console.warn('Realtime auth update:',e.message||e));
        }
      }else if(event==='SIGNED_OUT'){v95Session=null;v95ActiveAccess=null;v95ActiveOwnerId='';window.v95ApplyUserAccessUi?.(null);}
    });
    v95AuthSubscription=result?.data?.subscription||null;
  }catch(error){console.warn('Supabase auth state listener:',error?.message||error);}
  if(!document.documentElement.dataset.v95AuthLifecycleBound){
    document.documentElement.dataset.v95AuthLifecycleBound='1';
    // Do not refresh auth or query Supabase simply because Android returned
    // from Recent Apps. Refresh only when the device regains connectivity.
    const refreshWhenOnline=()=>{
      if(!document.hidden&&v95CloudReady&&v95Client){
        v95RefreshSupabaseSession().catch(e=>console.warn('Proactive Supabase session refresh:',e.message||e));
      }
    };
    window.addEventListener('online',refreshWhenOnline);
  }
}

function v95VerifySqliteTempExport(SQLModule){
  // sql.js <=1.14 closed/reopened the handle inside Database.export(), which
  // silently discarded every TEMP table on the live connection. V95 Detail
  // uses TEMP materialization tables, so verify this behavior before opening
  // the production database. The probe uses an isolated tiny database only.
  const probe=new SQLModule.Database();
  try{
    probe.exec('CREATE TEMP TABLE __v95_export_temp_probe(id INTEGER PRIMARY KEY); INSERT INTO __v95_export_temp_probe(id) VALUES(1);');
    const snapshot=probe.export();
    if(!snapshot||!snapshot.length)throw new Error('SQL.js export menghasilkan snapshot kosong.');
    const check=probe.exec("SELECT COUNT(*) FROM sqlite_temp_master WHERE type='table' AND name='__v95_export_temp_probe'");
    const retained=Number(check?.[0]?.values?.[0]?.[0]||0)===1;
    if(!retained)throw new Error('SQLite WASM masih menghapus TEMP table saat export. Wajib gunakan sql.js 1.15.2 atau lebih baru.');
  }finally{try{probe.close()}catch(_){}}
}

function v95CreateTursoSupabaseBridge(authClient, workerUrl) {
  const base = String(workerUrl || "").replace(/\/+$/, "");
  if (!base) return authClient;

  async function request(path, method = "POST", body = null) {
    try {
      const { data: sessionData, error: sessionError } = await authClient.auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error("Sesi login Supabase tidak tersedia.");
      const response = await fetch(base + path, {
        method,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        ...(body === null ? {} : { body: JSON.stringify(body) })
      });
      let payload = {};
      try { payload = await response.json(); } catch (_) {}
      if (!response.ok) {
        if(response.status===401)v95SetTursoConnectionState('auth-required');
        else if(response.status>=500)v95SetTursoConnectionState('offline');
        else v95SetTursoConnectionState('online');
        const error = new Error(payload.error || ("Worker HTTP " + response.status));
        error.status = response.status;
        error.code = payload.code || "WORKER_ERROR";
        return { data: null, error, count: payload.count ?? null, status: response.status };
      }
      v95SetTursoConnectionState('online');
      return { data: payload, error: null, count: payload.count ?? null, status: response.status };
    } catch (error) {
      v95SetTursoConnectionState('offline');
      return {
        data: null,
        error: { message: error?.message || String(error), code: error?.code || "NETWORK_ERROR", status: error?.status || 0 },
        count: null,
        status: 0
      };
    }
  }

  class TursoQuery {
    constructor(table) {
      this.table = String(table);
      this.columns = "*";
      this.filters = [];
      this.orders = [];
      this.limitValue = 100;
      this.offsetValue = 0;
      this.countMode = null;
      this.headOnly = false;
      this.singleMode = "";
      this.operation = "select";
      this.payload = null;
      this.onConflict = null;
    }
    select(columns = "*", options = {}) {
      this.columns = String(columns || "*").trim() || "*";
      this.countMode = options?.count || this.countMode;
      this.headOnly = options?.head === true || this.headOnly;
      return this;
    }
    eq(column, value) { this.filters.push({column, op:"eq", value}); return this; }
    neq(column, value) { this.filters.push({column, op:"neq", value}); return this; }
    gt(column, value) { this.filters.push({column, op:"gt", value}); return this; }
    gte(column, value) { this.filters.push({column, op:"gte", value}); return this; }
    lt(column, value) { this.filters.push({column, op:"lt", value}); return this; }
    lte(column, value) { this.filters.push({column, op:"lte", value}); return this; }
    like(column, value) { this.filters.push({column, op:"like", value}); return this; }
    ilike(column, value) { this.filters.push({column, op:"ilike", value}); return this; }
    is(column, value) { this.filters.push({column, op:"is", value}); return this; }
    in(column, values) { this.filters.push({column, op:"in", value:Array.isArray(values)?values:[]}); return this; }
    match(values = {}) {
      for (const [column, value] of Object.entries(values || {})) this.eq(column, value);
      return this;
    }
    order(column, options = {}) {
      this.orders.push({column, direction:options?.ascending === false ? "desc" : "asc"});
      return this;
    }
    limit(value) {
      this.limitValue = Math.max(1, Math.min(1000, Number(value) || 100));
      return this;
    }
    range(from, to) {
      const start = Math.max(0, Number(from) || 0);
      const end = Math.max(start, Number(to) || start);
      this.offsetValue = start;
      this.limitValue = Math.max(1, Math.min(1000, end - start + 1));
      return this;
    }
    maybeSingle() { this.singleMode = "maybe"; return this; }
    single() { this.singleMode = "single"; return this; }
    insert(rows) { this.operation = "insert"; this.payload = rows; return this; }
    upsert(rows, options = {}) {
      this.operation = "upsert";
      this.payload = rows;
      this.onConflict = options?.onConflict || null;
      return this;
    }
    update(values) { this.operation = "update"; this.payload = values; return this; }
    delete() { this.operation = "delete"; return this; }
    async execute() {
      const columns = this.columns === "*" ? undefined : this.columns.split(",").map(x => x.trim()).filter(Boolean);
      let response;
      const tablePath = encodeURIComponent(this.table);
      if (this.operation === "select") {
        response = await request("/v1/data/" + tablePath + "/search", "POST", {
          columns,
          filters: this.filters,
          order: this.orders,
          limit: this.limitValue,
          offset: this.offsetValue,
          count: this.countMode,
          head: this.headOnly
        });
      } else if (this.operation === "insert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        response = await request("/v1/data/" + tablePath + "/insert", "POST", {rows});
      } else if (this.operation === "upsert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        response = await request("/v1/data/" + tablePath + "/bulk-upsert", "POST", {rows, onConflict:this.onConflict});
      } else if (this.operation === "update") {
        response = await request("/v1/data/" + tablePath + "/bulk-update", "POST", {values:this.payload, filters:this.filters});
      } else {
        response = await request("/v1/data/" + tablePath + "/bulk-delete-filter", "POST", {filters:this.filters});
      }

      if (response.error) return {data:null,error:response.error,count:response.count,status:response.status};
      let data = this.operation === "select" ? (response.data?.data || []) : (response.data?.data || null);
      const count = response.data?.count ?? response.count ?? null;

      if (this.singleMode) {
        if (!Array.isArray(data)) data = data == null ? [] : [data];
        if (this.singleMode === "single" && data.length !== 1) {
          return {data:null,error:{message:"Expected exactly one row, received " + data.length + ".",code:"PGRST116",status:406},count,status:406};
        }
        if (this.singleMode === "maybe" && data.length > 1) {
          return {data:null,error:{message:"Expected zero or one row, received " + data.length + ".",code:"PGRST116",status:406},count,status:406};
        }
        data = data[0] || null;
      }
      if (this.operation === "delete" && !this.singleMode) data = null;
      return {data,error:null,count,status:response.status};
    }
    then(resolve, reject) { return this.execute().then(resolve, reject); }
    catch(reject) { return this.execute().catch(reject); }
  }

  function channelStub() {
    const channel = {
      on() { return channel; },
      subscribe(callback) {
        if (typeof callback === "function") queueMicrotask(() => callback("SUBSCRIBED"));
        return channel;
      },
      unsubscribe() { return Promise.resolve("ok"); }
    };
    return channel;
  }

  return {
    auth: authClient.auth,
    from(table) { return new TursoQuery(table); },
    rpc(name, args = {}) {
      const promise = (async () => {
        if (name === "v95_get_my_access") {
          const result = await request("/v1/me", "GET");
          return {data:result.data?.user || null,error:result.error};
        }
        if (name === "v95_current_owner_id") {
          const result = await request("/v1/me", "GET");
          return {data:result.data?.user?.owner_id || null,error:result.error};
        }
        if (name === "v95_current_user_role") {
          const result = await request("/v1/me", "GET");
          return {data:result.data?.user?.role || null,error:result.error};
        }
        if (name === "v95_user_has_any_module") {
          const result = await request("/v1/me", "GET");
          if (result.error) return {data:null,error:result.error};
          const profile = result.data?.user;
          const wanted = Array.isArray(args.p_modules) ? args.p_modules : [];
          return {data:profile?.role === "OWNER" || wanted.some(m => profile?.allowed_modules?.includes(m)),error:null};
        }
        if (name === "v95_admin_set_user_access") {
          const result = await request("/v1/admin/users", "POST", args);
          return {data:result.data?.data || null,error:result.error};
        }
        if (name === "v95_insert_assignment_cr") {
          const payload = Object.assign({}, args.p_payload || {});
          // The Worker binds the verified tenant owner_id and allocates assignment_id.
          delete payload.owner_id;
          delete payload.assignment_id;
          const result = await request("/v1/data/assignments/insert", "POST", {rows:[payload]});
          const inserted = result.data?.data || [];
          return {data:inserted[0] || null,error:result.error};
        }
        return {data:null,error:{message:"RPC " + name + " belum tersedia pada Worker Turso.",code:"RPC_NOT_SUPPORTED"}};
      })();
      return {
        then(resolve,reject) { return promise.then(resolve,reject); },
        catch(reject) { return promise.catch(reject); },
        single() {
          return promise.then(result => ({
            ...result,
            data:Array.isArray(result.data) ? (result.data[0] || null) : result.data
          }));
        },
        maybeSingle() {
          return promise.then(result => ({
            ...result,
            data:Array.isArray(result.data) ? (result.data[0] || null) : result.data
          }));
        }
      };
    },
    channel() { return channelStub(); },
    removeChannel() { return Promise.resolve("ok"); },
    realtime: { setAuth() {} }
  };
}

async function v95StartDeveloperMode(){
  // Temporary test mode: one in-memory SQL.js database, based on the existing
  // permanent CustomerStudioSQLite snapshot. Never create a second permanent DB.
  window.CDS_V95_DEVELOPER_MODE=true;
  window.CDS_V95_TEST_MODE=true;
  document.body.classList.add('v95-developer-mode');
  v95CloudReady=false;v95Hydrating=false;v95Session=null;v95ActiveAccess=null;v95ActiveOwnerId='';v95Client=null;
  try{
    if(!window.initSqlJs)throw new Error('SQLite WASM belum termuat.');
    SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+f});
    v95VerifySqliteTempExport(SQL);
    if(db){try{db.close()}catch(_){}db=null;}
    let saved=await idbGet();
    if(!saved)throw new Error('Database lokal utama belum ditemukan. Buka Mode Offline Normal atau login normal terlebih dahulu agar database tersimpan di komputer ini.');
    let bytes=saved instanceof Uint8Array?saved:(saved instanceof ArrayBuffer?new Uint8Array(saved):new Uint8Array(saved.buffer||saved));
    db=new SQL.Database(bytes);
    // SQL.js has copied the snapshot into WASM memory; release the JS-side
    // snapshot references immediately to avoid retaining a second full DB in RAM.
    bytes=null;saved=null;
    v95EnsureLocalSchema(db);
    v95ValidateCachedDatabase(db);
    // Prevent any module from reaching Worker/TiDB, Supabase, Google Drive,
    // or other remote services while the temporary test database is active.
    if(!window.__v95TestNetworkGuard){
      window.__v95TestNetworkGuard=true;
      const nativeFetch=window.fetch.bind(window);
      window.fetch=function(input,init){
        let url='';try{url=new URL((typeof Request!=='undefined'&&input instanceof Request)?input.url:String(input),location.href).href;}catch(_){}
        if(window.CDS_V95_TEST_MODE&&url&&new URL(url).origin!==location.origin)return Promise.reject(new Error('Akses jaringan dinonaktifkan selama Mode Uji Coba.'));
        return nativeFetch(input,init);
      };
      if(window.XMLHttpRequest){
        const nativeOpen=XMLHttpRequest.prototype.open,nativeSend=XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open=function(method,url,...args){
          let remote=false;try{remote=new URL(String(url),location.href).origin!==location.origin;}catch(_){}
          this.__v95TestBlocked=remote&&window.CDS_V95_TEST_MODE;
          return nativeOpen.call(this,method,url,...args);
        };
        XMLHttpRequest.prototype.send=function(...args){
          if(this.__v95TestBlocked&&window.CDS_V95_TEST_MODE)throw new Error('Akses jaringan dinonaktifkan selama Mode Uji Coba.');
          return nativeSend.apply(this,args);
        };
      }
      // Block additional browser networking APIs that bypass fetch/XHR.
      if(window.WebSocket&&!window.__v95TestWebSocketGuard){
        window.__v95TestWebSocketGuard=true;
        const NativeWebSocket=window.WebSocket;
        window.WebSocket=new Proxy(NativeWebSocket,{construct(target,args,newTarget){if(window.CDS_V95_TEST_MODE)throw new Error('WebSocket dinonaktifkan selama Mode Uji Coba.');return Reflect.construct(target,args,newTarget);}});
      }
      if(window.EventSource&&!window.__v95TestEventSourceGuard){
        window.__v95TestEventSourceGuard=true;
        const NativeEventSource=window.EventSource;
        window.EventSource=new Proxy(NativeEventSource,{construct(target,args,newTarget){if(window.CDS_V95_TEST_MODE)throw new Error('EventSource dinonaktifkan selama Mode Uji Coba.');return Reflect.construct(target,args,newTarget);}});
      }
      if(navigator.sendBeacon&&!window.__v95TestBeaconGuard){
        window.__v95TestBeaconGuard=true;
        const nativeSendBeacon=navigator.sendBeacon.bind(navigator);
        navigator.sendBeacon=function(url,data){if(window.CDS_V95_TEST_MODE)return false;return nativeSendBeacon(url,data);};
      }
      // Test mode must not persist preferences, tokens, or any other browser
      // storage writes through modules that bypass the main SQLite persist().
      if(window.Storage&&!window.__v95TestStorageGuard){
        window.__v95TestStorageGuard=true;
        for(const method of ['setItem','removeItem','clear']){
          const nativeMethod=Storage.prototype[method];
          Storage.prototype[method]=function(...args){
            if(window.CDS_V95_TEST_MODE)throw new Error('Penyimpanan browser dinonaktifkan selama Mode Uji Coba.');
            return nativeMethod.apply(this,args);
          };
        }
      }
      // Block read-write IndexedDB transactions across every database/store.
      if(window.IDBDatabase&&!window.__v95TestIndexedDbGuard){
        window.__v95TestIndexedDbGuard=true;
        const nativeTransaction=IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction=function(storeNames,mode,options){
          if(window.CDS_V95_TEST_MODE&&(mode==='readwrite'||mode==='versionchange')){
            throw new Error('Penulisan IndexedDB dinonaktifkan selama Mode Uji Coba.');
          }
          return nativeTransaction.call(this,storeNames,mode,options);
        };
      }
    }
    const wall=document.getElementById('v95AuthWall');if(wall)wall.classList.remove('show');
    const form=document.getElementById('v95LoginForm');if(form)form.style.display='none';
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    const open=document.getElementById('openDbBtn');if(open){open.style.display='inline-flex';open.removeAttribute('aria-hidden');open.removeAttribute('tabindex');open.disabled=false;open.textContent='Buka Backup SQLite untuk Uji';}
    const restore=document.getElementById('restoreBtn');if(restore){restore.style.display='none';restore.disabled=true;}
    const status=document.getElementById('dbStatus');if(status)status.textContent='MODE UJI SEMENTARA · salinan memori · cloud nonaktif';
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Mode Uji Coba aktif. Database lokal utama tidak diubah; seluruh perubahan uji hanya berada di memori dan akan dibuang saat aplikasi ditutup atau dimuat ulang.';
    const backupInfo=document.querySelector('#openDbBtn')?.closest('.card')?.querySelector('p');if(backupInfo)backupInfo.textContent='Mode Uji Coba menggunakan salinan sementara. Backup dan pemulihan dinonaktifkan agar database lokal utama tetap aman.';
    if(open)open.disabled=true;
    const button=document.getElementById('v95DeveloperModeButton');if(button)button.textContent='Keluar Mode Uji';
    if(typeof afterOpen==='function')afterOpen();
    // afterOpen enables normal export controls; re-disable them after UI setup
    // so test mode cannot present a misleading persistent-backup workflow.
    const backup=document.getElementById('backupBtn');if(backup)backup.disabled=true;
    const restoreMain=document.getElementById('restoreBtn');if(restoreMain)restoreMain.disabled=true;
    const sync=document.getElementById('v95SyncNow');if(sync)sync.disabled=true;
    const refresh=document.getElementById('v95RefreshData');if(refresh)refresh.disabled=true;
    const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=true;
    return {developer:true,test:true,temporary:true,localOnly:true};
  }catch(error){
    try{db?.close()}catch(_){}db=null;
    window.CDS_V95_TEST_MODE=false;
    window.CDS_V95_DEVELOPER_MODE=false;
    const status=document.getElementById('dbStatus');if(status)status.textContent='MODE UJI SEMENTARA · gagal dibuka';
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Mode Uji gagal: '+(error.message||error);
    console.error('V95 Temporary Test Mode:',error);throw error;
  }
}
window.v95StartDeveloperMode=v95StartDeveloperMode;

async function v95Init(){
  try{
    if(!window.initSqlJs)throw new Error('SQLite WASM belum termuat.');
    SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+f});
    v95VerifySqliteTempExport(SQL);
    const missing=v95ConfigCheck();
    if(missing.length){v95ShowAuthWall(true);v95SetAuthStatus('Konfigurasi belum lengkap: '+missing.join(', ')+'. Isi file v95-config.js terlebih dahulu.',true);return;}
    if(!window.supabase?.createClient)throw new Error('Supabase JS library belum termuat.');
    const v95AuthClient=window.supabase.createClient(V95_CFG.SUPABASE_URL,V95_CFG.SUPABASE_PUBLISHABLE_KEY,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
      global:{fetch:v95AuthAwareFetch}
    });
    v95Client=V95_CFG.TURSO_WORKER_URL
      ?v95CreateTursoSupabaseBridge(v95AuthClient,V95_CFG.TURSO_WORKER_URL)
      :v95AuthClient;
    if(!V95_CFG.TURSO_WORKER_URL)throw new Error('TURSO_WORKER_URL belum diatur pada v95-config.js.');
    v95BindSupabaseAuthLifecycle();
    const form=document.getElementById('v95LoginForm');
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const email=document.getElementById('v95LoginEmail').value.trim();
      const password=document.getElementById('v95LoginPassword').value;
      const btn=document.getElementById('v95LoginButton');btn.disabled=true;
      v95SetAuthStatus('Memverifikasi akun dan hak akses…');
      try{
        const {data,error}=await v95Client.auth.signInWithPassword({email,password});
        if(error)throw error;
        await v95BootSession(data.session);
      }catch(err){document.getElementById('v95LoginForm').style.display='block';document.getElementById('v95LoadProgress').style.display='none';v95SetAuthStatus('Login / persiapan database gagal: '+(err.message||err),true);}
      finally{btn.disabled=false;}
    });
    document.getElementById('v95SyncNow').onclick=async()=>{try{await v95SyncAllPendingChanges()}catch(e){v95SetCloudStatus('Sinkronisasi tertunda · '+(e.message||String(e)),false);alert('Sinkronisasi belum tuntas: '+(e.message||e))}};
    const refreshButton=document.getElementById('v95RefreshData');
    if(refreshButton)refreshButton.onclick=()=>v95RefreshCloudDatabase().catch(e=>alert('Pembaruan database gagal: '+(e.message||e)));
    document.getElementById('v95SignOut').onclick=async()=>{if(!confirm('Keluar dari CustomerStudio V95? Perubahan yang belum tersinkron akan tetap berada di cache browser ini.'))return;if(v95RealtimeChannel){try{await v95Client.removeChannel(v95RealtimeChannel)}catch(_){}v95RealtimeChannel=null;}await v95Client.auth.signOut();v95ClearGoogleTokenCache();v95GoogleTokenRequestPromise=null;v95CloudReady=false;v95Session=null;v95ActiveAccess=null;v95ActiveOwnerId='';v95ShowAuthWall(true);document.getElementById('v95LoginForm').style.display='block';document.getElementById('v95LoadProgress').style.display='none';v95SetAuthStatus('Kamu sudah keluar. Masuk kembali untuk membuka cache lokal.');};
    const {data,error}=await v95Client.auth.getSession();if(error)throw error;
    if(data.session)await v95BootSession(data.session);
    else{v95ShowAuthWall(true);v95SetAuthStatus('Masuk menggunakan akun CustomerStudio yang sudah diaktifkan Owner/Admin.');}
  }catch(e){v95ShowAuthWall(true);v95SetAuthStatus('Inisialisasi V95 gagal: '+(e.message||e),true);console.error(e);}
}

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
function v95GoogleTokenStorageKey(part){
  const userId=String(v95Session?.user?.id||'no-user');
  const clientId=String(V95_CFG.GOOGLE_CLIENT_ID||'no-client');
  return `v95GoogleDrive:${encodeURIComponent(clientId)}:${encodeURIComponent(userId)}:${part}`;
}
function v95ClearGoogleTokenCache(){
  try{
    sessionStorage.removeItem(v95GoogleTokenStorageKey('access_token'));
    sessionStorage.removeItem(v95GoogleTokenStorageKey('expires_at'));
    sessionStorage.removeItem(v95GoogleTokenStorageKey('owner_id'));
    sessionStorage.removeItem(v95GoogleTokenStorageKey('drive_read_scope'));
  }catch(_){}
  v95GoogleAccessToken='';
  v95GoogleTokenExpires=0;
  v95GoogleTokenOwnerId='';
}
function v95RestoreGoogleToken(){
  if(v95GoogleAccessToken&&v95GoogleTokenOwnerId===String(v95Session?.user?.id||''))return true;
  v95GoogleAccessToken='';v95GoogleTokenExpires=0;v95GoogleTokenOwnerId='';
  try{
    const token=sessionStorage.getItem(v95GoogleTokenStorageKey('access_token'))||'';
    const expires=Number(sessionStorage.getItem(v95GoogleTokenStorageKey('expires_at'))||0);
    const owner=sessionStorage.getItem(v95GoogleTokenStorageKey('owner_id'))||'';
    const currentOwner=String(v95Session?.user?.id||'');
    if(token&&owner&&owner===currentOwner&&expires>Date.now()+60000){
      v95GoogleAccessToken=token;
      v95GoogleTokenExpires=expires;
      v95GoogleTokenOwnerId=owner;
      return true;
    }
    if(token||expires||owner)v95ClearGoogleTokenCache();
  }catch(_){}
  return false;
}
function v95PersistGoogleToken(){
  const owner=String(v95Session?.user?.id||'');
  if(!owner||!v95GoogleAccessToken||!v95GoogleTokenExpires)return;
  v95GoogleTokenOwnerId=owner;
  try{
    // Session-only storage survives Android camera/gallery activity switches and
    // page restoration, but is cleared when the tab session ends or the user logs out.
    sessionStorage.setItem(v95GoogleTokenStorageKey('access_token'),v95GoogleAccessToken);
    sessionStorage.setItem(v95GoogleTokenStorageKey('expires_at'),String(v95GoogleTokenExpires));
    sessionStorage.setItem(v95GoogleTokenStorageKey('owner_id'),owner);
  }catch(e){console.warn('Google Drive token session cache unavailable:',e?.message||e);}
}
function v95GoogleTokenIsValid(){
  if(!v95GoogleAccessToken)v95RestoreGoogleToken();
  const owner=String(v95Session?.user?.id||'');
  if(v95GoogleAccessToken&&v95GoogleTokenOwnerId!==owner){v95ClearGoogleTokenCache();return false;}
  const valid=!!(v95GoogleAccessToken&&Date.now()<v95GoogleTokenExpires-60000);
  if(!valid&&v95GoogleAccessToken)v95ClearGoogleTokenCache();
  return valid;
}
// Call synchronously from a real click. Google requires a user gesture when a
// new/expired access token is requested, but the existing account grant is reused.
function v95RequestGoogleTokenFromGesture(){
  if(v95GoogleTokenIsValid())return Promise.resolve(v95GoogleAccessToken);
  if(v95GoogleTokenRequestPromise)return v95GoogleTokenRequestPromise;
  if(!window.google?.accounts?.oauth2){
    return Promise.reject(new Error('Layanan izin Google belum siap. Muat ulang halaman, lalu buka detail customer kembali.'));
  }
  v95GoogleTokenRequestPromise=new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:V95_CFG.GOOGLE_CLIENT_ID,
      scope:'https://www.googleapis.com/auth/drive.file'+(v95GoogleDriveReadWasGranted()?' https://www.googleapis.com/auth/drive.readonly':''),
      include_granted_scopes:true,
      callback:resp=>{
        v95GoogleTokenRequestPromise=null;
        if(resp.error){reject(new Error(resp.error_description||resp.error));return;}
        // This token request intentionally asks only for drive.file. Do not
        // reject it because it does not include drive.readonly: app-created
        // uploads and folder operations do not require the broader read scope.
        v95GoogleAccessToken=resp.access_token;
        v95GoogleTokenExpires=Date.now()+(Number(resp.expires_in||3600)*1000);
        v95GoogleTokenOwnerId=String(v95Session?.user?.id||'');
        v95PersistGoogleToken();
        if(v95GoogleDriveReadWasGranted()){try{sessionStorage.setItem(v95GoogleTokenStorageKey('drive_read_scope'),'1');}catch(_){}}
        resolve(v95GoogleAccessToken);
      },
      error_callback:err=>{
        v95GoogleTokenRequestPromise=null;
        reject(new Error(err.message||'Google OAuth gagal.'));
      }
    });
    try{
      // Never force `consent`: Google remembers the grant for this OAuth client.
      // Empty prompt avoids repeatedly showing account/consent selection after
      // the initial authorization. A gesture still occurs when requesting a token.
      client.requestAccessToken({prompt:''});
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

// Legacy Drive photos were uploaded outside CustomerStudio. The drive.file scope
// cannot enumerate those files; this explicit user action requests read-only
// access once, while retaining drive.file for uploads created by the app.
function v95GoogleDriveReadGrantStorageKey(){
  const userId=String(v95Session?.user?.id||'no-user');
  const clientId=String(V95_CFG.GOOGLE_CLIENT_ID||'no-client');
  return `v95GoogleDriveReadGranted:${encodeURIComponent(clientId)}:${encodeURIComponent(userId)}`;
}
function v95GoogleDriveReadWasGranted(){
  try{return localStorage.getItem(v95GoogleDriveReadGrantStorageKey())==='1';}catch(_){return false;}
}
function v95GoogleDriveReadScopeInSession(){
  try{return sessionStorage.getItem(v95GoogleTokenStorageKey('drive_read_scope'))==='1';}catch(_){return false;}
}
function v95RequestGoogleDriveReadTokenFromGesture(){
  if(v95GoogleTokenIsValid()&&v95GoogleDriveReadScopeInSession())return Promise.resolve(v95GoogleAccessToken);
  if(v95GoogleDriveReadTokenRequestPromise)return v95GoogleDriveReadTokenRequestPromise;
  if(!window.google?.accounts?.oauth2){
    return Promise.reject(new Error('Layanan izin Google belum siap. Muat ulang halaman, lalu coba lagi.'));
  }
  const alreadyGranted=v95GoogleDriveReadWasGranted();
  v95GoogleDriveReadTokenRequestPromise=new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:V95_CFG.GOOGLE_CLIENT_ID,
      scope:'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
      include_granted_scopes:true,
      callback:resp=>{
        v95GoogleDriveReadTokenRequestPromise=null;
        if(resp.error){reject(new Error(resp.error_description||resp.error));return;}
        if(resp.scope&&!String(resp.scope).split(/\s+/).includes('https://www.googleapis.com/auth/drive.readonly')){
          reject(new Error('Google belum memberikan izin drive.readonly. Izinkan akses baca Google Drive agar foto lama dapat dibuka.'));
          return;
        }
        v95GoogleAccessToken=resp.access_token;
        v95GoogleTokenExpires=Date.now()+(Number(resp.expires_in||3600)*1000);
        v95GoogleTokenOwnerId=String(v95Session?.user?.id||'');
        v95PersistGoogleToken();
        try{
          sessionStorage.setItem(v95GoogleTokenStorageKey('drive_read_scope'),'1');
          localStorage.setItem(v95GoogleDriveReadGrantStorageKey(),'1');
        }catch(_){}
        resolve(v95GoogleAccessToken);
      },
      error_callback:err=>{
        v95GoogleDriveReadTokenRequestPromise=null;
        reject(new Error(err.message||'Izin baca Google Drive gagal.'));
      }
    });
    try{
      // First indexing action requests the additional permission once. Later
      // actions reuse the account grant and do not force consent/account choice.
      client.requestAccessToken({prompt:alreadyGranted?'':'consent'});
    }catch(err){
      v95GoogleDriveReadTokenRequestPromise=null;
      reject(new Error(err?.message||'Popup izin Google diblokir browser.'));
    }
  });
  return v95GoogleDriveReadTokenRequestPromise;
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
  const row={setting_key:key,setting_value:value,owner_id:v95DataOwnerId(),updated_at:new Date().toISOString()};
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
  const token=await v95RequestGoogleTokenFromGesture();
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
function v95SafeName(s){return String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[\/:*?"<>|]/g,' ').replace(/\s+/g,' ').trim().slice(0,90)||'customer';}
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
function v95StorePhotoUploadTargets(category,existingCategories=[]){
  const cat=String(category||'').trim().toUpperCase();
  if(!['LRR','DLM','CHL','PJG'].includes(cat))throw new Error('Kategori foto toko tidak valid.');
  const existing=new Set((Array.isArray(existingCategories)?existingCategories:[]).map(x=>String(x||'').trim().toUpperCase()));
  // Mirroring is intentionally one-way: LRR may seed a missing DLM, but
  // uploading DLM (or any other category) never creates an LRR copy.
  return cat==='LRR'&&!existing.has('DLM')?['LRR','DLM']:[cat];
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
  let categories=[cat];
  if(isStore){
    let existingCategories=[];
    if(cat==='LRR'){
      const {data:dlmRows,error:dlmError}=await v95Client.from('customer_photos').select('id').eq('customer_code',code).eq('photo_type','STORE').eq('category','DLM').limit(1);
      if(dlmError)throw new Error('Gagal memeriksa foto DLM: '+dlmError.message);
      if(dlmRows&&dlmRows.length)existingCategories.push('DLM');
    }
    categories=v95StorePhotoUploadTargets(cat,existingCategories);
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
      const meta={owner_id:v95DataOwnerId(),customer_code:code,photo_type:type,category:isStore?targetCat:null,drive_file_id:uploaded.id,file_name:fileName,mime_type:'image/jpeg',file_size_bytes:compressed.size,captured_at:photoDate.toISOString(),notes:isStore?null:(document.getElementById('v95VisitNotes')?.value||'').trim(),is_latest:isStore};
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
async function v95DriveDownload(fileId,tokenOverride=null){
  const token=tokenOverride||(
    v95GoogleTokenIsValid()&&v95GoogleDriveReadScopeInSession()
      ?v95GoogleAccessToken
      :await v95RequestGoogleDriveReadTokenFromGesture()
  );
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
function v95DateDisplay(value){return window.v95FormatDateDisplay?window.v95FormatDateDisplay(value):String(value??'');}
function v95PhotoDate(v){if(!v)return '-';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):(window.v95FormatDateDisplay?window.v95FormatDateDisplay(d,{includeTime:true}):d.toLocaleString('id-ID'));}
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
  if(!v95GoogleTokenIsValid()||!v95GoogleDriveReadScopeInSession()){
    for(const item of valid){
      const label=document.getElementById(`v95ThumbLoading_${item.category}`);
      if(label)label.textContent='Aktifkan izin baca Google Drive untuk menampilkan foto.';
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
function v95ShowDriveReadGrantButton(code,message){
  const status=document.getElementById('v95DriveAutoStatus');
  if(!status)return;
  status.textContent=String(message||'Aktifkan izin baca Google Drive untuk menampilkan foto.');
  const button=document.createElement('button');
  button.type='button';
  button.textContent='Izinkan akses foto Google Drive';
  button.style.marginLeft='8px';
  button.addEventListener('click',async()=>{
    button.disabled=true;
    status.textContent='Meminta izin baca Google Drive…';
    try{
      // Keep token request synchronous with this actual click so the browser
      // considers the Google OAuth popup user-initiated.
      await v95RequestGoogleDriveReadTokenFromGesture();
      status.textContent='Izin Google Drive aktif. Memuat foto…';
      await v95RenderCustomerPhotos(code);
    }catch(error){
      status.textContent='Akses foto belum berhasil: '+(error.message||error);
      button.disabled=false;
    }
  });
  status.appendChild(button);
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
      return `<article class="v95-photo-card v95-photo-card-${cat.toLowerCase()}">
        ${preview}
        <b>${label} · #${cat}</b><span class="v95-card-category-pill">${type==='IDENTITY'?'Dokumen identitas':'Foto kondisi toko'}</span>
        ${latestBlock}
        <input class="v95-card-upload-input" type="file" id="${inputId}_camera" accept="image/*" capture="environment" data-v95-upload-input="${cat}" data-v95-upload-type="${type}" data-v95-upload-source="camera">
        <input class="v95-card-upload-input" type="file" id="${inputId}_gallery" accept="image/*" data-v95-upload-input="${cat}" data-v95-upload-type="${type}" data-v95-upload-source="gallery">
        <div class="v95-photo-source-actions">
          <button type="button" class="primary v95-upload-category-button" data-v95-upload-trigger="${cat}" data-v95-upload-source="camera" aria-label="Ambil ${label} dari kamera">📷 Kamera</button>
          <button type="button" class="v95-upload-category-button" data-v95-upload-trigger="${cat}" data-v95-upload-source="gallery" aria-label="Pilih ${label} dari galeri">▣ Galeri</button>
        </div>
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
  // The identity library is loaded early, but on a slow network it may not
  // finish before the customer detail is opened. Load it first, then show a
  // real button so the OAuth popup is launched from a fresh user gesture.
  if(!v95GoogleTokenIsValid()||!v95GoogleDriveReadScopeInSession()){
    const status=document.getElementById('v95DriveAutoStatus');
    if(!window.google?.accounts?.oauth2){
      if(status)status.textContent='Memuat layanan izin Google Drive…';
      v95PreloadGoogleIdentity().then(()=>{
        if(!window.google?.accounts?.oauth2)throw new Error('Google Identity Services belum tersedia setelah dimuat.');
        v95ShowDriveReadGrantButton(code,'Google Drive siap. Aktifkan izin baca untuk menampilkan foto lama.');
      }).catch(error=>{
        console.warn('Google Identity Services gagal dimuat:',error.message||error);
        if(status)status.textContent='Layanan izin Google gagal dimuat: '+(error.message||error);
      });
    }else{
      v95RequestGoogleDriveReadTokenFromGesture()
        .then(()=>v95RenderCustomerPhotos(code))
        .catch(error=>{
          console.warn('Google Drive read permission not available:',error.message||error);
          v95ShowDriveReadGrantButton(code,'Izin baca Google Drive belum aktif: '+(error.message||error));
        });
    }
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
      const source=trigger.dataset.v95UploadSource||'gallery';
      const input=document.getElementById(`v95CardUpload_${cat}_${source}`);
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
          if(status)status.textContent='Google Drive siap. Tekan tombol Kamera atau Galeri yang dipilih tadi.';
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
      const buttons=cards.querySelectorAll(`[data-v95-upload-trigger="${cat}"]`);
      const status=document.getElementById('v95CardStatus_'+cat);
      buttons.forEach(button=>button.disabled=true);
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
        buttons.forEach(button=>button.disabled=false);
        input.value='';
      }
    });
  }
  const visitControls=panel.querySelector('.v95-visit-photo-source-actions');
  if(visitControls&&!visitControls.dataset.bound){
    visitControls.dataset.bound='1';
    visitControls.addEventListener('click',e=>{
      const trigger=e.target.closest('[data-v95-visit-photo-trigger]');if(!trigger)return;
      const source=trigger.dataset.v95VisitPhotoTrigger;
      const input=document.getElementById(`v95VisitPhotoFile_${source}`);
      if(!input)return;
      if(v95GoogleTokenIsValid()){input.click();return;}
      const status=document.getElementById('v95VisitPhotoStatus');if(status)status.textContent='Meminta izin Google Drive…';
      v95RequestGoogleTokenFromGesture().then(()=>{if(status)status.textContent='Izin Google siap. Tekan Kamera atau Galeri sekali lagi.';})
       .catch(err=>{if(status)status.textContent='Izin gagal: '+(err.message||err);alert('Google Drive belum mendapat izin: '+(err.message||err));});
    });
    visitControls.addEventListener('change',async e=>{
      const input=e.target.closest('[data-v95-visit-file]');if(!input||!input.files?.[0])return;
      const buttons=visitControls.querySelectorAll('[data-v95-visit-photo-trigger]');
      const status=document.getElementById('v95VisitPhotoStatus');buttons.forEach(x=>x.disabled=true);
      if(status)status.textContent='Mengunggah foto kunjungan…';
      try{const name=await v95UploadPhoto(code,'VISIT',null,input.files[0]);if(status)status.textContent='Foto kunjungan tersimpan: '+name;toast('Foto kunjungan disimpan: '+name);}
      catch(err){if(status)status.textContent='Upload gagal: '+(err.message||err);alert('Upload foto kunjungan gagal: '+(err.message||err));}
      finally{buttons.forEach(x=>x.disabled=false);input.value='';}
    });
  }
  document.getElementById('v95ClosePhotoPreview').onclick=()=>{document.getElementById('v95PhotoPreview').classList.remove('show');if(v95PreviewUrl)URL.revokeObjectURL(v95PreviewUrl);v95PreviewUrl='';};
  panel.addEventListener('click',e=>{const b=e.target.closest('[data-v95-view]');if(b)v95PreviewDrivePhoto(b.dataset.v95View,b.dataset.v95Name||'Foto customer');});
}

// Keep the existing V94 SQLite SQL engine and modules. Supabase is the authoritative store;
// IndexedDB is only a local cache to preserve V94's fast, synchronous SQL query interface.
init=async function(){
  try{
    if(window.CDS_V95_DEVELOPER_MODE){await v95StartDeveloperMode();return;}
    const wall=document.getElementById('v95AuthWall');if(wall)wall.classList.add('show');
    const form=document.getElementById('v95LoginForm');if(form)form.style.display='none';
    const chooser=document.getElementById('v95StartupModeChooser');if(chooser)chooser.style.display='block';
    const manual=document.getElementById('v95OfflineManualOptions');if(manual)manual.style.display='none';
    const offlineWrap=document.getElementById('v95OfflineOpenWrap');if(offlineWrap)offlineWrap.style.display='none';
    const status=document.getElementById('v95AuthStatus');
    if(status)status.textContent='Pilih Login Normal atau Mode Offline / Manual.';
    window.v95ChooseStartupMode=async function(mode){
      if(mode==='back'){
        if(manual)manual.style.display='none';
        if(chooser)chooser.style.display='block';
        if(status)status.textContent='Pilih mode penggunaan.';
        return;
      }
      if(mode==='offline'){
        if(chooser)chooser.style.display='none';
        if(manual)manual.style.display='block';
        if(status)status.textContent='Pilih Offline Normal atau aktifkan Mode Uji Coba sementara.';
        return;
      }
      if(mode!=='normal')return;
      if(manual)manual.style.display='none';
      if(chooser)chooser.style.display='none';
      if(form)form.style.display='';
      if(status)status.textContent='Mode Normal dipilih. Menyiapkan autentikasi…';
      const missing=v95ConfigCheck();
      if(missing.length){v95SetAuthStatus('Konfigurasi belum lengkap: '+missing.join(', ')+'. Lengkapi v95-config.js terlebih dahulu.',true);return;}
      try{await v95Init();}
      catch(e){v95ShowAuthWall(true);v95SetAuthStatus('Gagal memulai V95: '+(e.message||e),true);}
    };
    window.v95OpenSelectedOfflineMode=async function(){
      const test=!!document.getElementById('v95EnableTemporaryTest')?.checked;
      const button=document.getElementById('v95OpenOfflineManual');
      if(button){button.disabled=true;button.textContent='Membuka database lokal…';}
      try{
        if(test){
          await v95StartDeveloperMode();
        }else{
          // Startup chooser intentionally skips the cloud bootstrap. Initialize
          // only the local SQLite engine required by the offline cache path.
          if(!SQL?.Database){
            if(!window.initSqlJs)throw new Error('Library SQLite WASM belum termuat. Muat ulang halaman dan coba kembali.');
            SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+f});
            v95VerifySqliteTempExport(SQL);
          }
          const result=await window.v95OpenOfflineMode?.(button);
          if(!result?.offline)throw new Error(result?.error||'Periksa sesi dan database lokal.');
        }
      }catch(e){
        const message=e.message||String(e);
        if(status)status.textContent=(test?'Mode Uji gagal dibuka: ':'Mode Offline Normal gagal dibuka: ')+message;
        if(test)alert('Mode Uji gagal dibuka. Database lokal utama tidak diubah.\n'+message);
        console.error('V95 startup offline mode:',e);
      }finally{
        if(button){button.disabled=false;button.textContent='Buka Mode Offline / Manual';}
      }
    };
  }catch(e){v95ShowAuthWall(true);v95SetAuthStatus('Gagal menyiapkan pilihan mode: '+(e.message||e),true);}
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
let v95SurveyPreviewRows = [];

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
  for(;;){let q=v95Client.from(table).select(columns);if(configure)q=configure(q);q=q.eq('owner_id',v95DataOwnerId());if(table==='customer_photos'||table==='customer_survey_history'||table==='customer_survey_entries')q=q.order('id',{ascending:true});q=q.range(from,from+999);const {data,error}=await q;if(error)throw new Error(`${table}: ${error.message}`);if(!data?.length)break;all.push(...data);from+=data.length;if(data.length<1000)break;}
  return all;
}

let v95DashboardQualityPromise=null;
let v95DashboardQualityTimer=null;
function v95ActiveDashboardCte(){
  return `WITH active AS (
    SELECT DISTINCT c.customer_code,c.no_identitas,
      upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,
      upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi
    FROM assignments a
    JOIN customers c ON c.customer_code=a.customer_code
    JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
    WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
      AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
      AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
      AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
        OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))
  )`;
}
function v95ScheduleActiveDashboardQuality(payload,storageKey,ownerId){
  if(payload.noPhoto!=null&&payload.noSurvey!=null&&payload.incomplete!=null)return;
  if(v95DashboardQualityPromise||v95DashboardQualityTimer)return;
  const begin=()=>{
    v95DashboardQualityTimer=null;
    if(!db||!v95Session||String(v95DataOwnerId()||'')!==String(ownerId||''))return;
    if(!document.getElementById('dashboard')?.classList.contains('active'))return;
    v95DashboardQualityPromise=(async()=>{
      // Run photo/survey quality work only after the main dashboard cards and
      // per-depot tables have painted. These remote tables are not needed to
      // unlock the rest of CustomerStudio.
      const activeCustomers=rows(`${v95ActiveDashboardCte()}
        SELECT customer_code,no_identitas FROM active GROUP BY customer_code,no_identitas`);
      const customers=new Map(activeCustomers.map(r=>[String(r.customer_code),String(r.no_identitas||'')]));
      const [photoRows,surveyRows]=await Promise.all([
        v95FetchAllSupabaseRows('customer_photos','customer_code,photo_type,category,is_latest',q=>q.eq('photo_type','STORE').eq('is_latest',true)),
        v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date')
      ]);
      const photosByCustomer=new Map();
      for(const photo of photoRows){
        const code=String(photo.customer_code||'');
        if(!photosByCustomer.has(code))photosByCustomer.set(code,new Set());
        if(V95_STORE_CATEGORIES.includes(photo.category))photosByCustomer.get(code).add(photo.category);
      }
      const surveyed=new Set(surveyRows.map(x=>String(x.customer_code)));
      let noPhoto=0,noSurvey=0,noPhotoOrSurvey=0,incomplete=0;
      for(const code of customers.keys()){
        const cats=photosByCustomer.get(code)||new Set();
        const hasAny=cats.size>0,hasAll=V95_STORE_CATEGORIES.every(x=>cats.has(x)),hasSurvey=surveyed.has(code);
        if(!hasAny)noPhoto++;
        if(!hasSurvey)noSurvey++;
        if(!hasAny||!hasSurvey)noPhotoOrSurvey++;
        if(!hasAll)incomplete++;
      }
      if(String(v95DataOwnerId()||'')!==String(ownerId||''))return;
      const complete={...payload,noPhoto,noSurvey,noPhotoOrSurvey,incomplete,qualityPending:false};
      v95DashboardCache={at:Date.now(),value:complete,ownerId:String(ownerId||'')};
      try{localStorage.setItem(storageKey,JSON.stringify(v95DashboardCache));}catch(e){}
      v95PaintActiveDashboard(complete);
    })().catch(error=>{
      const foot=document.getElementById('v95ActiveDashboardFoot');
      if(foot)foot.textContent='Ringkasan utama sudah siap. Penghitungan kelengkapan foto/survey tertunda: '+(error.message||error);
      console.warn('Dashboard quality summary:',error);
    }).finally(()=>{v95DashboardQualityPromise=null;});
  };
  if('requestIdleCallback' in window)v95DashboardQualityTimer=requestIdleCallback(begin,{timeout:4500});
  else v95DashboardQualityTimer=setTimeout(begin,1800);
}
async function v95RenderActiveDashboard(force=false){
  if(!db||!v95Client||!v95Session)return;
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');
  if(!host||!divHost||!quality)return;
  const ownerId=String(v95DataOwnerId()||v95Session?.user?.id||'');
  // Shared tenant cache lets a second staff account on the same browser reuse
  // the same aggregate without downloading or recalculating all rows again.
  const dashboardStorageKey='cdsV95ActiveDashboard:'+ownerId;
  if(v95DashboardCache.ownerId!==ownerId||!v95DashboardCache.value){
    try{
      let cached=JSON.parse(localStorage.getItem(dashboardStorageKey)||'null');
      if(!cached?.value&&String(v95Session?.user?.id||'')===ownerId)cached=JSON.parse(localStorage.getItem('cdsV95ActiveDashboard:'+String(v95Session?.user?.id||''))||'null');
      if(cached?.value){v95DashboardCache={at:Number(cached.at)||0,value:cached.value,ownerId};v95PaintActiveDashboard(cached.value);}
    }catch(e){}
  }
  const sameTenantCache=v95DashboardCache.ownerId===ownerId&&v95DashboardCache.value;
  const cacheFresh=sameTenantCache&&Date.now()-Number(v95DashboardCache.at||0)<5*60*1000;
  if(!force&&cacheFresh){
    v95PaintActiveDashboard(v95DashboardCache.value);
    if(v95DashboardCache.value.noPhoto==null||v95DashboardCache.value.noSurvey==null)
      v95ScheduleActiveDashboardQuality(v95DashboardCache.value,dashboardStorageKey,ownerId);
    return;
  }
  if(!sameTenantCache)host.innerHTML='<div class="muted" style="padding:12px">Menghitung ringkasan customer aktif…</div>';
  try{
    // Aggregate in SQLite and return only grouped rows. The previous version
    // copied every active customer into JS Sets before the dashboard could paint.
    const result=rows(`${v95ActiveDashboardCte()}
      SELECT 'DEPOT_DIV' AS kind,depo AS key1,divisi AS key2,COUNT(*) AS n FROM active GROUP BY depo,divisi
      UNION ALL
      SELECT 'DEPOT_TOTAL' AS kind,depo AS key1,'' AS key2,COUNT(DISTINCT customer_code) AS n FROM active GROUP BY depo
      UNION ALL
      SELECT 'DIVISION' AS kind,'' AS key1,divisi AS key2,COUNT(DISTINCT customer_code) AS n FROM active GROUP BY divisi
      UNION ALL
      SELECT 'TOTAL' AS kind,'' AS key1,'' AS key2,COUNT(DISTINCT customer_code) AS n FROM active
      UNION ALL
      SELECT 'MISSING_ID' AS kind,'' AS key1,'' AS key2,COUNT(DISTINCT CASE WHEN trim(COALESCE(no_identitas,''))='' OR trim(COALESCE(no_identitas,''))='0' THEN customer_code END) AS n FROM active`);
    const depotMap=new Map(),divisionMap=new Map();let totalUnique=0,missingId=0;
    for(const r of result){
      const n=Number(r.n)||0;
      if(r.kind==='DEPOT_DIV'){
        const depo=String(r.key1||'(kosong)'),divisi=String(r.key2||'');
        if(!depotMap.has(depo))depotMap.set(depo,{depo,...Object.fromEntries(V95_ACTIVE_DIVISIONS.map(d=>[d,0])),total:0});
        if(Object.prototype.hasOwnProperty.call(depotMap.get(depo),divisi))depotMap.get(depo)[divisi]=n;
      }else if(r.kind==='DEPOT_TOTAL'){
        const depo=String(r.key1||'(kosong)');
        if(!depotMap.has(depo))depotMap.set(depo,{depo,...Object.fromEntries(V95_ACTIVE_DIVISIONS.map(d=>[d,0])),total:0});
        depotMap.get(depo).total=n;
      }else if(r.kind==='DIVISION')divisionMap.set(String(r.key2||''),n);
      else if(r.kind==='TOTAL')totalUnique=n;
      else if(r.kind==='MISSING_ID')missingId=n;
    }
    const depOrder=['2612-CLC','2613-PWK','2443-PWK'];
    const depoRows=[...depotMap.values()].sort((a,b)=>{const ia=depOrder.indexOf(a.depo),ib=depOrder.indexOf(b.depo);return (ia<0?99:ia)-(ib<0?99:ib)||a.depo.localeCompare(b.depo);});
    const divRows=V95_ACTIVE_DIVISIONS.map(divisi=>({divisi,total:divisionMap.get(divisi)||0})).filter(x=>x.total>0);
    const payload={depoRows,divRows,totalUnique,missingId,noPhoto:null,noSurvey:null,noPhotoOrSurvey:null,incomplete:null,qualityPending:true};
    v95DashboardCache={at:Date.now(),value:payload,ownerId};
    try{localStorage.setItem(dashboardStorageKey,JSON.stringify(v95DashboardCache));}catch(e){}
    v95PaintActiveDashboard(payload);
    v95ScheduleActiveDashboardQuality(payload,dashboardStorageKey,ownerId);
  }catch(e){
    host.innerHTML=`<div class="notice" style="margin:8px">Gagal membuat rekap: ${v95Esc(e.message||e)}</div>`;
    divHost.innerHTML='';quality.querySelectorAll('.metric').forEach(x=>x.textContent='—');
    console.warn('Active dashboard summary:',e);
  }
}
function v95PaintActiveDashboard(x){
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
  host.innerHTML=`<table><thead><tr><th>Depo</th><th>AB2</th><th>AB3</th><th>AB4</th><th>SPC BB</th><th>AB23</th><th>Total customer unik</th></tr></thead><tbody>${x.depoRows.map(r=>`<tr><td>${v95Esc(r.depo)}</td>${V95_ACTIVE_DIVISIONS.map(d=>`<td>${v95FormatNumber(r[d])}</td>`).join('')}<td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')||'<tr><td colspan="7">Tidak ada data customer aktif.</td></tr>'}</tbody></table>`;
  divHost.innerHTML=`<table><thead><tr><th>Divisi</th><th>Customer aktif unik</th></tr></thead><tbody>${x.divRows.map(r=>`<tr><td>${v95Esc(r.divisi)}</td><td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')}</tbody></table><div class="notice" style="margin-top:8px"><b>Total single counting seluruh depo/divisi: ${v95FormatNumber(x.totalUnique)} customer.</b> Customer yang muncul pada lebih dari satu divisi hanya dihitung satu kali pada total gabungan.</div>`;
  const pending=n=>n==null?'…':v95FormatNumber(n);
  const metrics=[['Customer aktif unik',x.totalUnique],['No. Identitas kosong',x.missingId],['Belum ada foto toko',x.noPhoto],['Belum disurvei',x.noSurvey],['Belum ada foto ATAU belum disurvei',x.noPhotoOrSurvey],['Foto toko belum lengkap',x.incomplete]];
  quality.innerHTML=metrics.map(([label,n])=>`<div class="card"><div class="kpi-label">${label}</div><div class="metric">${pending(n)}</div>${n==null?'<div class="hint">Dihitung setelah ringkasan utama siap</div>':''}</div>`).join('');
  const foot=document.getElementById('v95ActiveDashboardFoot');
  if(foot)foot.textContent=x.qualityPending?'Ringkasan customer sudah siap. Kelengkapan foto toko dan tanggal survey sedang dihitung di latar belakang.':'Aktif = Customer status AKTIF + DA status aktif sesuai Master Sales + HP/Rute 1–6. Divisi AB23 hanya Depo 2443-PWK. Foto dan tanggal survey diambil dari Supabase / Google Drive.';
}
const v95DashboardBeforeRelease=dashboard;
let v95ActiveDashboardTimer=null;
dashboard=function(){
  const result=v95DashboardBeforeRelease();
  if(v95ActiveDashboardTimer)clearTimeout(v95ActiveDashboardTimer);
  if(v95Client&&v95Session&&v95CloudReady){
    // Do not compete with the four top-level dashboard cards. Build the
    // detailed active-customer dashboard after the initial summary has painted.
    v95ActiveDashboardTimer=setTimeout(()=>{
      v95ActiveDashboardTimer=null;
      if(document.getElementById('dashboard')?.classList.contains('active'))
        v95RenderActiveDashboard().catch(e=>console.warn(e));
    },1100);
  }
  return result;
};

async function v95UpsertSurveyRecord(code,date,source='Input manual',notes='',sourceFile=''){
  const normalized=v95SurveyParseDate(date);if(!normalized)throw new Error('Tanggal survey tidak valid.');
  const record={owner_id:v95DataOwnerId(),customer_code:String(code),survey_date:normalized,survey_source:source,notes:notes||null,source_file:sourceFile||null,updated_at:new Date().toISOString()};
  const {data,error}=await v95Client.from('customer_survey_history').upsert(record,{onConflict:'owner_id,customer_code,survey_date'}).select('id,customer_code,survey_date,survey_source,notes,created_at,updated_at').single();
  if(error)throw new Error(error.message);
  if(typeof v95FieldSetSurveyStatusForCustomer==='function'){
    // The history write is already committed. A non-critical cache/render
    // refresh must never make the caller report that the Supabase save failed.
    try{v95FieldSetSurveyStatusForCustomer(code,normalized);}
    catch(statusUiError){console.warn('Survey tersimpan; pembaruan tampilan status ditunda:',statusUiError?.message||statusUiError);}
  }
  return data;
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
  await v95RenderSurveyForCustomer(code);await v95FieldLoadSurveyStatusMap(true);v95DashboardCache.at=0;dashboard();toast('Tanggal survey berhasil diperbarui.');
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
    if(lastLabel)lastLabel.textContent=latest?`Terakhir disurvey: ${v95DateDisplay(latest.survey_date)} · ${latest.survey_source||'Survey'}`:'Belum ada tanggal survey.';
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
    const meta={owner_id:v95DataOwnerId(),customer_code:code,photo_type:'IDENTITY',category,drive_file_id:uploaded.id,file_name:name,mime_type:'image/jpeg',file_size_bytes:blob.size,captured_at:new Date().toISOString(),notes:null,is_latest:true};
    const {error:insertError}=await v95Client.from('customer_photos').insert(meta);if(insertError)throw insertError;
    v95DriveBlobCache.set(uploaded.id,blob);
  }catch(e){
    try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}
    if(oldRows.length){try{await v95Client.from('customer_photos').update({is_latest:true}).in('id',oldRows.map(x=>x.id));}catch(_){}}
    throw e;
  }
  await v95RenderCustomerPhotos(code);await v95RenderIdentityPhotos(code);return name;
}

// Index legacy customer photos that were uploaded directly to Google Drive
// before CustomerStudio had photo metadata. This creates only metadata rows;
// it never downloads or re-uploads the image bytes.
const V95_LEGACY_PHOTO_CATEGORIES = new Set(['LRR','DLM','CHL','PJG','KTP','NPWP']);
async function v95DriveListFolderFiles(token,folderId,onProgress){
  // Scan the selected folder and all nested folders. Google Drive list() returns
  // one parent level only, so use a breadth-first walk and de-duplicate folders.
  const all=[];const queue=[String(folderId)];const seenFolders=new Set();let scanned=0;
  while(queue.length){
    const parentId=queue.shift();if(!parentId||seenFolders.has(parentId))continue;
    seenFolders.add(parentId);
    let pageToken='';
    do{
      const safeParent=parentId.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
      const q=`'${safeParent}' in parents and trashed=false`;
      const params=new URLSearchParams({q,pageSize:'1000',orderBy:'name',fields:'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,parents,shortcutDetails)',supportsAllDrives:'true',includeItemsFromAllDrives:'true',corpora:'allDrives'});
      if(pageToken)params.set('pageToken',pageToken);
      const response=await fetch('https://www.googleapis.com/drive/v3/files?'+params.toString(),{headers:{Authorization:'Bearer '+token}});
      const result=await response.json();
      if(!response.ok){
        const message=result.error?.message||`Google Drive HTTP ${response.status}`;
        if(response.status===403)throw new Error('Google belum mengizinkan pembacaan foto lama. Pastikan izin drive.readonly disetujui dan scope tersebut sudah ditambahkan pada OAuth Google Cloud. Detail: '+message);
        throw new Error(message);
      }
      for(const file of result.files||[]){
        if(file.mimeType==='application/vnd.google-apps.folder'){
          if(file.id&&!seenFolders.has(file.id))queue.push(file.id);
        }else{
          all.push(file);
        }
      }
      scanned+=1;pageToken=result.nextPageToken||'';
      if(onProgress)onProgress(all.length,seenFolders.size,scanned);
    }while(pageToken);
  }
  all.foldersScanned=seenFolders.size;
  return all;
}
function v95ParseLegacyDrivePhoto(file,customerCodes){
  const name=String(file?.name||'').trim();
  const ext=name.match(/\.(jpe?g)$/i);if(!ext)return null;
  const stem=name.slice(0,-ext[0].length).trim();
  // Accept spaces around the hash separator and case-insensitive category tags.
  const categoryMatch=stem.match(/#\s*(LRR|DLM|CHL|PJG|KTP|NPWP)\s*$/i);
  if(!categoryMatch)return null;
  const category=categoryMatch[1].toUpperCase();
  const prefix=stem.slice(0,categoryMatch.index).trim();
  const upper=prefix.toUpperCase();
  // Longest customer code first; permit spaces or common dash variants after code.
  let code='',label='';
  for(const candidateRaw of customerCodes){
    const candidate=String(candidateRaw||'').trim();if(!candidate)continue;
    if(!upper.startsWith(candidate.toUpperCase()))continue;
    const rest=prefix.slice(candidate.length);
    if(!/^[\s\-–—_]+/.test(rest))continue;
    const remainder=rest.replace(/^[\s\-–—_]+/,'').trim();
    if(!remainder)continue;
    code=candidate;label=remainder;break;
  }
  if(!code)return null;
  const photoType=(category==='KTP'||category==='NPWP')?'IDENTITY':'STORE';
  const created=file.createdTime||file.modifiedTime||new Date().toISOString();
  const parsedDate=new Date(created);
  const capturedAt=Number.isNaN(parsedDate.getTime())?new Date().toISOString():parsedDate.toISOString();
  const size=Number(file.size||0);
  return {
    owner_id:v95DataOwnerId(),customer_code:code,photo_type:photoType,category,
    drive_file_id:String(file.id),file_name:name,mime_type:String(file.mimeType||'image/jpeg'),
    file_size_bytes:Number.isFinite(size)&&size>0?Math.round(size):null,captured_at:capturedAt,
    notes:'Diindeks dari Google Drive (foto lama)',is_latest:false
  };
}
async function v95FetchExistingPhotoRowsForCodes(codes){
  const all=[];
  for(let i=0;i<codes.length;i+=250){
    const batch=codes.slice(i,i+250);let from=0;
    for(;;){
      const {data,error}=await v95Client.from('customer_photos')
        .select('id,customer_code,photo_type,category,drive_file_id,captured_at,is_latest')
        .eq('owner_id',v95DataOwnerId()).in('customer_code',batch)
        .range(from,from+999);
      if(error)throw new Error('Gagal memeriksa metadata foto yang sudah ada: '+error.message);
      if(!data?.length)break;all.push(...data);from+=data.length;if(data.length<1000)break;
    }
  }
  return all;
}

async function v95RepairLegacyPhotoLatestFlags(photoRows,onProgress){
  const groups=new Map();
  for(const row of photoRows||[]){
    if(!row?.id||!row?.customer_code||!row?.category||!row?.photo_type)continue;
    const key=[row.customer_code,row.photo_type,row.category].join('|');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const winnerIds=new Set();
  for(const group of groups.values()){
    const sorted=group.slice().sort((a,b)=>{
      const ta=Date.parse(a.captured_at||'')||0,tb=Date.parse(b.captured_at||'')||0;
      if(tb!==ta)return tb-ta;
      return String(b.drive_file_id||'').localeCompare(String(a.drive_file_id||''));
    });
    if(sorted[0]?.id!=null)winnerIds.add(String(sorted[0].id));
  }
  const mustClear=(photoRows||[]).filter(x=>x?.is_latest===true&&x?.id!=null&&!winnerIds.has(String(x.id))).map(x=>x.id);
  const mustSet=(photoRows||[]).filter(x=>x?.id!=null&&winnerIds.has(String(x.id))&&x.is_latest!==true).map(x=>x.id);
  let updates=0;
  for(let i=0;i<mustClear.length;i+=300){
    const ids=mustClear.slice(i,i+300);
    const {error}=await v95Client.from('customer_photos').update({is_latest:false}).eq('owner_id',v95DataOwnerId()).in('id',ids);
    if(error)throw new Error('Gagal merapikan penanda foto lama: '+error.message);
    updates+=ids.length;if(onProgress)onProgress(updates,mustClear.length+mustSet.length);
  }
  for(let i=0;i<mustSet.length;i+=300){
    const ids=mustSet.slice(i,i+300);
    const {error}=await v95Client.from('customer_photos').update({is_latest:true}).eq('owner_id',v95DataOwnerId()).in('id',ids);
    if(error)throw new Error('Gagal menetapkan foto terbaru: '+error.message);
    updates+=ids.length;if(onProgress)onProgress(updates,mustClear.length+mustSet.length);
  }
  return {groups:groups.size,repaired:mustClear.length+mustSet.length};
}

async function v95SurveyIndexLegacyDrivePhotos(){
  const button=document.getElementById('v95SurveyIndexLegacyDriveBtn');
  const status=document.getElementById('v95SurveyIndexLegacyDriveStatus');
  const chooseButton=document.getElementById('v95SurveyChooseLegacyDriveFolder');
  if(!v95CloudReady||!v95Session)throw new Error('Login ke CustomerStudio terlebih dahulu.');
  if(button)button.disabled=true;if(chooseButton)chooseButton.disabled=true;
  const say=message=>{if(status)status.textContent=message;};
  try{
    say('Meminta izin satu kali untuk membaca foto lama di Google Drive…');
    const token=await v95RequestGoogleDriveReadTokenFromGesture();
    const folderId=await v95GetSetting('drive_folder_store');
    if(!folderId)throw new Error('Folder Foto Toko belum dipilih. Klik “Pilih Folder Foto Toko” terlebih dahulu.');
    say('Memindai folder Foto Toko dan seluruh subfolder…');
    const driveFiles=await v95DriveListFolderFiles(token,folderId,(count,folders)=>say(`Membaca Google Drive… ${v95FormatNumber(count)} file dari ${v95FormatNumber(folders)} folder/subfolder.`));
    const imageFiles=driveFiles.filter(f=>/\.jpe?g$/i.test(String(f.name||'')));
    const customerCodes=rows('SELECT customer_code FROM customers').map(x=>String(x.customer_code||'').trim()).filter(Boolean).sort((a,b)=>b.length-a.length);
    const recognized=[];let unmatched=0,notJpeg=driveFiles.length-imageFiles.length;
    for(const file of imageFiles){const parsed=v95ParseLegacyDrivePhoto(file,customerCodes);if(parsed)recognized.push(parsed);else unmatched++;}
    if(!recognized.length){
      const examples=imageFiles.slice(0,8).map(f=>f.name).join(' | ');
      say(`Pemindaian selesai. ${v95FormatNumber(driveFiles.length)} file ditemukan di ${v95FormatNumber(driveFiles.foldersScanned||1)} folder terpilih beserta subfolder; ${v95FormatNumber(imageFiles.length)} JPG/JPEG. Belum ada nama yang cocok dengan master customer dan format KODE-NAMA#LRR/DLM/CHL/PJG/KTP/NPWP. Contoh: ${examples||'tidak ada JPG/JPEG'}`);
      return;
    }
    say(`Mencocokkan ${v95FormatNumber(recognized.length)} foto dengan customer dan memeriksa metadata lama…`);
    const codeSet=[...new Set(recognized.map(x=>x.customer_code))];
    const existingRows=await v95FetchExistingPhotoRowsForCodes(codeSet);
    const existingIds=new Set(existingRows.map(x=>String(x.drive_file_id||'')));
    const newRows=recognized.filter(x=>!existingIds.has(x.drive_file_id));
    const duplicateCount=recognized.length-newRows.length;
    let insertedRows=[];
    if(newRows.length){
      say(`Mendaftarkan ${v95FormatNumber(newRows.length)} foto lama ke Supabase…`);
      for(let i=0;i<newRows.length;i+=100){
        const batch=newRows.slice(i,i+100);
        const {data,error}=await v95Client.from('customer_photos').insert(batch).select('id,customer_code,photo_type,category,drive_file_id,captured_at,is_latest');
        if(error)throw new Error(`Gagal mendaftarkan batch foto ${Math.floor(i/100)+1}: ${error.message}`);
        insertedRows.push(...(data||[]));
        say(`Mendaftarkan metadata foto… ${v95FormatNumber(insertedRows.length)} / ${v95FormatNumber(newRows.length)}.`);
      }
    }
    // Repair latest flags for both new and previously-indexed files. This fixes
    // old metadata that existed with is_latest=false and was previously skipped.
    const allPhotoRows=[...existingRows,...insertedRows];
    const repair=await v95RepairLegacyPhotoLatestFlags(allPhotoRows,(done,total)=>say(`Memeriksa penanda foto terbaru… ${v95FormatNumber(done)} / ${v95FormatNumber(total)} perubahan.`));
    const dateSelect=document.getElementById('v95SurveyExportDate');
    if(dateSelect?.value)await v95SurveyPreviewExport();
    v95DashboardCache.at=0;
    const message=`Indeks foto lama selesai. Ditemukan: ${v95FormatNumber(driveFiles.length)} file di folder/subfolder; JPG/JPEG: ${v95FormatNumber(imageFiles.length)}; cocok: ${v95FormatNumber(recognized.length)}; metadata baru: ${v95FormatNumber(insertedRows.length)}; sudah terdaftar: ${v95FormatNumber(duplicateCount)}; penanda foto terbaru diperbaiki: ${v95FormatNumber(repair.repaired)}; nama/kode tidak cocok: ${v95FormatNumber(unmatched)}; file selain JPG/JPEG: ${v95FormatNumber(notJpeg)}. Foto tidak diunggah ulang.`;
    say(message);toast(`Indeks selesai: ${v95FormatNumber(recognized.length)} foto dikenali, ${v95FormatNumber(repair.repaired)} status foto terbaru dirapikan.`);
  }catch(e){say('Indeks foto gagal: '+(e.message||e));throw e;}
  finally{if(button)button.disabled=false;if(chooseButton)chooseButton.disabled=false;}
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
    const key=code+'|'+date;out.set(key,{owner_id:v95DataOwnerId(),customer_code:code,survey_date:date,survey_source:'Import web pusat',notes:'Diimpor dari hasil tarikan web pusat',source_file:v95SurveyImportName,updated_at:new Date().toISOString()});
  }
  const records=[...out.values()];if(!records.length)throw new Error(`Tidak ada baris valid. Kosong: ${empty}; tanggal invalid: ${invalid}; kode tidak ditemukan: ${notFound}.`);
  let saved=0;
  for(let i=0;i<records.length;i+=100){const {error}=await v95Client.from('customer_survey_history').upsert(records.slice(i,i+100),{onConflict:'owner_id,customer_code,survey_date'});if(error)throw new Error(`Import berhenti pada batch ${Math.floor(i/100)+1}: ${error.message}`);saved+=Math.min(100,records.length-i);document.getElementById('v95SurveyImportResult').textContent=`Menyimpan ${saved.toLocaleString('id-ID')} / ${records.length.toLocaleString('id-ID')} tanggal survey…`;}
  document.getElementById('v95SurveyImportResult').textContent=`Selesai: ${saved.toLocaleString('id-ID')} tanggal survey. Kosong: ${empty}; tanggal invalid: ${invalid}; kode tidak ditemukan: ${notFound}.`;
  toast(`Import tanggal survey selesai: ${saved.toLocaleString('id-ID')} record.`);await v95FieldLoadSurveyStatusMap(true);await v95SurveyRefreshDates();v95DashboardCache.at=0;dashboard();
}
function v95SurveyDateCacheOwner(){
  try{
    const context=window.v95GetAccessContext?.()||{};
    return String(context.owner_id||window.CDS_V95_OFFLINE_PROFILE?.owner_id||v95ActiveOwnerId||v95Session?.user?.id||'');
  }catch(_){return String(window.CDS_V95_OFFLINE_PROFILE?.owner_id||v95Session?.user?.id||'');}
}
function v95SurveyDateCacheKey(){
  const owner=v95SurveyDateCacheOwner();
  return owner?'cdsV95SurveyDateSummary:'+owner:'';
}
function v95SurveyReadCachedDates(){
  const key=v95SurveyDateCacheKey();
  if(!key)return null;
  try{
    const record=JSON.parse(localStorage.getItem(key)||'null');
    if(!record||!Array.isArray(record.data))return null;
    return {saved_at:Number(record.saved_at||0),data:record.data};
  }catch(_){return null;}
}
function v95SurveyWriteCachedDates(data){
  const key=v95SurveyDateCacheKey();
  if(!key)return;
  const clean=(Array.isArray(data)?data:[]).slice(0,1000).map(row=>({
    survey_date:String(row?.survey_date||'').trim(),
    total:Math.max(0,Number(row?.total||0))
  })).filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.survey_date));
  try{localStorage.setItem(key,JSON.stringify({saved_at:Date.now(),data:clean}));}
  catch(error){console.warn('Cache tanggal survey tidak tersimpan:',error.message||error);}
}
function v95SurveyPaintDateOptions(data,previousValue){
  const select=document.getElementById('v95SurveyExportDate');
  if(!select)return [];
  const current=String(previousValue??select.value??'');
  const list=(Array.isArray(data)?data:[])
    .map(row=>({date:String(row?.survey_date||'').trim(),total:Math.max(0,Number(row?.total||0))}))
    .filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.date))
    .sort((a,b)=>b.date.localeCompare(a.date));
  select.innerHTML=list.length
    ?'<option value="">Pilih tanggal survey</option>'+list.map(row=>`<option value="${v95Esc(row.date)}">${v95Esc(v95DateDisplay(row.date))} · ${v95FormatNumber(row.total)} record survey</option>`).join('')
    :'<option value="">Belum ada tanggal survey tersimpan</option>';
  select.value=list.some(row=>row.date===current)?current:(list[0]?.date||'');
  return list;
}
async function v95SurveyRefreshDates(manual=false){
  const select=document.getElementById('v95SurveyExportDate');
  if(!select)return [];
  const summary=document.getElementById('v95SurveyExportSummary');
  const host=document.getElementById('v95SurveyExportPreview');
  const exportButton=document.getElementById('v95SurveyExportZip');
  const previous=select.value;
  const offline=!!window.CDS_V95_OFFLINE_MODE;
  const trial=!!window.CDS_V95_TEST_MODE;
  const cached=v95SurveyReadCachedDates();
  if(trial){
    const localList=v95SurveyPaintDateOptions(cached?.data||[],previous);
    if(exportButton)exportButton.disabled=true;
    if(host)host.innerHTML='';
    if(summary)summary.textContent='Mode Uji Lokal aktif. Pemeriksaan cloud dinonaktifkan; daftar tanggal hanya memakai cache yang sudah tersimpan.';
    return localList;
  }
  if(offline){
    const localList=v95SurveyPaintDateOptions(cached?.data||[],previous);
    if(exportButton)exportButton.disabled=true;
    if(host)host.innerHTML='';
    if(!manual){
      if(summary)summary.textContent=localList.length
        ?'Mode Offline · '+localList.length+' tanggal survey dari cache lokal. Tekan Muat tanggal untuk memeriksa pembaruan cloud.'
        :'Mode Offline · belum ada cache tanggal survey. Tekan Muat tanggal untuk mengambil ringkasan tanggal dari cloud.';
      return localList;
    }
    const button=document.getElementById('v95SurveyRefreshDates');
    const oldText=button?.textContent||'Muat tanggal';
    if(button){button.disabled=true;button.textContent='Memuat tanggal…';}
    if(summary)summary.textContent='Mode Offline · mengambil ringkasan tanggal survey dari cloud…';
    try{
      if(typeof window.v95WithManualOfflineRead!=='function'||typeof window.v95FetchSurveyHistoryDates!=='function'){
        throw new Error('Fungsi pemeriksaan tanggal survey belum siap. Muat ulang aplikasi.');
      }
      const data=await window.v95WithManualOfflineRead(()=>window.v95FetchSurveyHistoryDates());
      v95SurveyWriteCachedDates(data);
      const list=v95SurveyPaintDateOptions(data,previous);
      if(summary)summary.textContent=list.length
        ?'Mode Offline · '+list.length+' tanggal survey berhasil diperbarui dan disimpan sebagai cache lokal. Preview foto/ZIP memerlukan Mode Online.'
        :'Mode Offline · cloud tidak memiliki tanggal survey untuk akun ini.';
      return list;
    }catch(error){
      const stillCached=v95SurveyPaintDateOptions(cached?.data||[],previous);
      if(summary)summary.textContent='Pemeriksaan tanggal survey gagal: '+(error.message||error)
        +(stillCached.length?' · daftar cache lokal tetap tersedia.':'');
      throw error;
    }finally{
      if(button){button.disabled=false;button.textContent=oldText||'Muat tanggal';}
    }
  }
  if(summary)summary.textContent='Memuat ringkasan tanggal survey dari Turso…';
  const button=document.getElementById('v95SurveyRefreshDates');
  const oldText=button?.textContent||'Muat tanggal';
  if(manual&&button){button.disabled=true;button.textContent='Memuat tanggal…';}
  try{
    const data=await window.v95FetchSurveyHistoryDates();
    v95SurveyWriteCachedDates(data);
    const list=v95SurveyPaintDateOptions(data,previous);
    if(summary)summary.textContent=list.length
      ?list.length+' tanggal survey tersedia. Pilih tanggal untuk melihat rekap foto dan hasil survey.'
      :'Belum ada tanggal survey pada cloud.';
    if(!list.length){
      v95SurveyPreviewRows=[];
      if(host)host.innerHTML='';
      if(exportButton)exportButton.disabled=true;
      return list;
    }
    await v95SurveyPreviewExport();
    return list;
  }catch(error){
    const stillCached=v95SurveyPaintDateOptions(cached?.data||[],previous);
    if(summary)summary.textContent='Gagal memuat tanggal survey: '+(error.message||error)
      +(stillCached.length?' · memakai cache tanggal terakhir.':'');
    throw error;
  }finally{
    if(manual&&button){button.disabled=false;button.textContent=oldText||'Muat tanggal';}
  }
}
async function v95SurveyGetInputEntries(date,codes){
  const out=new Map();
  for(let i=0;i<codes.length;i+=300){
    const batch=codes.slice(i,i+300);if(!batch.length)continue;
    const {data,error}=await v95Client.from('customer_survey_entries')
      .select('*')
      .eq('survey_date',date).in('customer_code',batch);
    if(error){
      if(/does not exist|schema cache|could not find the table/i.test(error.message||'')){
        throw new Error('Tabel customer_survey_entries belum tersedia. Jalankan V95_Field_Survey_Migration.sql satu kali di Supabase.');
      }
      throw new Error('Gagal mengambil hasil Input Survey: '+error.message);
    }
    for(const row of data||[])out.set(String(row.customer_code),row);
  }
  return out;
}
function v95SurveyEntryValue(entry,key){return entry&&entry[key]!=null&&String(entry[key]).trim()?String(entry[key]):'—';}
// Defensively enforce the requested physical column order after each render.
// This also repairs the table if a stale/alternate template places Aksi earlier.
function v95EnsureSurveyActionColumnLast(root){
  const table=root&&root.querySelector?root.querySelector('table'):null;
  if(!table)return;
  const headRow=table.tHead&&table.tHead.rows.length?table.tHead.rows[0]:table.querySelector('thead tr');
  if(!headRow)return;
  const headCells=Array.from(headRow.cells||[]);
  const actionIndex=headCells.findIndex(cell=>String(cell.textContent||'').trim().toLowerCase()==='aksi');
  if(actionIndex<0)return;
  const lastIndex=headCells.length-1;
  if(actionIndex!==lastIndex){
    headRow.appendChild(headCells[actionIndex]);
    Array.from(table.tBodies||[]).forEach(tbody=>Array.from(tbody.rows||[]).forEach(row=>{
      const cell=row.cells[actionIndex];
      if(cell)row.appendChild(cell);
    }));
  }
  table.dataset.v95SurveyColumnOrder='customer-survey-actions-last';
}
function v95SurveyRowsToSheet(rowsPreview){
  const aoa=[['Customer','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)','Toko Bermasalah']];
  rowsPreview.forEach(x=>aoa.push([x.display,v95SurveyEntryValue(x.entry,'store_category'),v95SurveyEntryValue(x.entry,'road_type'),v95SurveyEntryValue(x.entry,'location_type'),v95SurveyEntryValue(x.entry,'number_code'),v95SurveyEntryValue(x.entry,'store_problem_reason')]));
  const ws=XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols']=[{wch:38},{wch:24},{wch:24},{wch:22},{wch:24},{wch:30}];
  ws['!autofilter']={ref:`A1:F${Math.max(1,aoa.length)}`};
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hasil Survey');
  return wb;
}
async function v95SurveyPreviewExport(){
  const date=document.getElementById('v95SurveyExportDate')?.value||'',summary=document.getElementById('v95SurveyExportSummary'),host=document.getElementById('v95SurveyExportPreview'),button=document.getElementById('v95SurveyExportZip');
  if(window.CDS_V95_OFFLINE_MODE){
    v95SurveyPreviewRows=[];
    if(summary)summary.textContent='Mode Offline · daftar tanggal survey dapat dilihat dari cache. Preview dan Export ZIP foto membutuhkan Mode Online karena foto berada di Google Drive.';
    if(host)host.innerHTML='';
    if(button)button.disabled=true;
    return;
  }
  if(!date){v95SurveyPreviewRows=[];if(summary)summary.textContent='Belum ada tanggal survey yang dipilih.';if(host)host.innerHTML='';if(button)button.disabled=true;return;}
  const [surveys,inputEntries]=await Promise.all([
    v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date',q=>q.eq('survey_date',date)),
    v95FetchAllSupabaseRows('customer_survey_entries','customer_code,survey_date,store_category,road_type,location_type,number_code,store_problem_reason',q=>q.eq('survey_date',date))
  ]);
  const codes=[...new Set([...surveys,...inputEntries].map(x=>String(x.customer_code||'')).filter(Boolean))];
  const surveyEntryMap=new Map(inputEntries.map(row=>[String(row.customer_code),row]));
  const photos=await (async()=>{const all=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);if(!batch.length)continue;const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);all.push(...(data||[]));}return all;})();
  const byCode=new Map();photos.forEach(p=>{if(!byCode.has(p.customer_code))byCode.set(p.customer_code,new Set());byCode.get(p.customer_code).add(p.category)});
  const labelMap=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);const names=rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch);names.forEach(x=>labelMap.set(x.customer_code,x.customer_label));}
  const rowsPreview=codes.slice().sort().map(code=>{const label=String(labelMap.get(code)||code);const display=label.startsWith(code)?label:`${code}-${label}`;const cats=byCode.get(code)||new Set();return {code,display,date,entry:surveyEntryMap.get(code)||null,available:[...cats],missing:V95_STORE_CATEGORIES.filter(c=>!cats.has(c))};});
  v95SurveyPreviewRows=rowsPreview;
  const inputCount=rowsPreview.filter(x=>x.entry).length;
  summary.innerHTML=`Tanggal <b>${v95Esc(v95DateDisplay(date))}</b> · <b>${v95FormatNumber(codes.length)}</b> customer · <b>${v95FormatNumber(inputCount)}</b> memiliki hasil Input Survey · ${v95FormatNumber(rowsPreview.filter(x=>!x.missing.length).length)} customer memiliki empat kategori foto lengkap.`;
  host.innerHTML=`<table><thead><tr><th>No</th><th>Customer</th><th>Kategori Toko</th><th>Tipe Jalan</th><th>Lokasi</th><th>Input Angka (6 digit)</th><th>Foto tersedia</th><th>Foto kurang</th><th>Toko Bermasalah</th><th>Aksi</th></tr></thead><tbody>${rowsPreview.slice(0,100).map((x,i)=>`<tr><td>${i+1}</td><td>${v95Esc(x.display)}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'store_category'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'road_type'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'location_type'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'number_code'))}</td><td>${v95Esc(x.available.join(', ')||'—')}</td><td>${v95Esc(x.missing.join(', ')||'—')}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'store_problem_reason'))}</td><td><div class="v95-survey-row-actions"><button type="button" data-v95-survey-edit="${i}">${x.entry?'Edit':'Isi'}</button><button type="button" class="danger" data-v95-survey-delete="${i}">Hapus</button></div></td></tr>`).join('')}</tbody></table>${rowsPreview.length>100?`<div class="hint" style="padding:8px">Preview 100 dari ${v95FormatNumber(rowsPreview.length)} customer.</div>`:''}`;
  v95EnsureSurveyActionColumnLast(host);
  button.disabled=!codes.length;
}
function v95SurveyClearEditPhotoThumbUrls(){
  while(v95SurveyEditPhotoThumbUrls.length){
    const url=v95SurveyEditPhotoThumbUrls.pop();
    try{URL.revokeObjectURL(url)}catch(_){}
  }
}
function v95SurveySetEditPhotoThumb(cat,blob){
  const img=document.getElementById(`v95SurveyEditPhotoThumb_${cat}`);
  const placeholder=document.getElementById(`v95SurveyEditPhotoPlaceholder_${cat}`);
  const state=document.getElementById(`v95SurveyEditPhotoThumbState_${cat}`);
  const load=document.getElementById(`v95SurveyEditPhotoLoad_${cat}`);
  if(!img||!blob)return;
  const url=URL.createObjectURL(blob);
  v95SurveyEditPhotoThumbUrls.push(url);
  img.onload=()=>{
    img.style.display='block';
    if(placeholder)placeholder.style.display='none';
    if(state)state.textContent='';
    if(load)load.style.display='none';
  };
  img.onerror=()=>{
    img.style.display='none';
    if(placeholder){placeholder.style.display='block';placeholder.textContent='Pratinjau tidak dapat ditampilkan.';}
    if(state)state.textContent='File berhasil dibaca, tetapi format gambar tidak dapat dipratinjau.';
    if(load)load.style.display='inline-block';
  };
  img.src=url;
}
async function v95SurveyLoadOneEditPhotoThumb(cat,fileId,{requestReadScope=false}={}){
  const state=document.getElementById(`v95SurveyEditPhotoThumbState_${cat}`);
  const load=document.getElementById(`v95SurveyEditPhotoLoad_${cat}`);
  if(state)state.textContent='Memuat gambar dari Google Drive…';
  if(load)load.disabled=true;
  try{
    if(requestReadScope||!v95GoogleTokenIsValid()){
      await v95RequestGoogleDriveReadTokenFromGesture();
    }
    let blob=v95DriveBlobCache.get(fileId);
    if(!blob){
      blob=await v95DriveDownload(fileId);
      v95DriveBlobCache.set(fileId,blob);
    }
    v95SurveySetEditPhotoThumb(cat,blob);
    if(state)state.textContent='';
    if(load)load.style.display='none';
    return true;
  }catch(err){
    const message=String(err?.message||err);
    if(state)state.textContent=/403|permission|insufficient|access|izin/i.test(message)
      ?'Izin baca foto Google Drive diperlukan.'
      :'Gagal memuat gambar: '+message;
    if(load){load.textContent='Aktifkan izin / Muat ulang foto';load.style.display='inline-block';}
    return false;
  }finally{
    if(load)load.disabled=false;
  }
}
async function v95SurveyRenderEditPhotoCards(code){
  const host=document.getElementById('v95SurveyEditPhotoCards');
  if(!host)return;
  v95SurveyClearEditPhotoThumbUrls();
  host.innerHTML='<div class="hint">Memuat status foto dan dokumen…</div>';
  const categories=[
    ['LRR','Tampak Luar','STORE'],['DLM','Tampak Dalam','STORE'],
    ['CHL','Chiller / Frozen','STORE'],['PJG','Pajangan','STORE'],
    ['KTP','KTP','IDENTITY'],['NPWP','NPWP','IDENTITY']
  ];
  try{
    const {data,error}=await v95Client.from('customer_photos')
      .select('id,customer_code,photo_type,category,drive_file_id,file_name,captured_at,is_latest')
      .eq('owner_id',v95DataOwnerId()).eq('customer_code',code)
      .order('captured_at',{ascending:false});
    if(error)throw error;
    const photoRows=data||[];
    const latestRows=categories.map(([cat,label,type])=>({
      cat,label,type,
      latest:photoRows.find(x=>x.photo_type===type&&x.category===cat&&x.is_latest)
        ||photoRows.find(x=>x.photo_type===type&&x.category===cat)
    }));
    host.innerHTML=latestRows.map(({cat,label,type,latest})=>{
      const detail=latest
        ?`${v95Esc(latest.file_name||'File tersimpan')} · ${v95Esc(v95PhotoDate(latest.captured_at))}`
        :'Belum ada foto / dokumen';
      const preview=latest?.drive_file_id
        ?`<button type="button" class="v95-survey-edit-photo-preview" data-v95-survey-edit-photo-view="${v95Esc(latest.drive_file_id)}" data-v95-survey-edit-photo-name="${v95Esc(latest.file_name||label)}" aria-label="Lihat ${v95Esc(label)}">
             <img id="v95SurveyEditPhotoThumb_${cat}" alt="${v95Esc(label)}" style="display:none">
             <span class="v95-survey-edit-photo-preview-placeholder" id="v95SurveyEditPhotoPlaceholder_${cat}">Memuat pratinjau foto…</span>
           </button>
           <button type="button" class="v95-survey-edit-photo-view" data-v95-survey-edit-photo-view="${v95Esc(latest.drive_file_id)}" data-v95-survey-edit-photo-name="${v95Esc(latest.file_name||label)}">Lihat ukuran penuh</button>
           <button type="button" class="v95-survey-edit-photo-load" id="v95SurveyEditPhotoLoad_${cat}" data-v95-survey-edit-photo-load="${cat}" data-v95-survey-edit-photo-fileid="${v95Esc(latest.drive_file_id)}">Aktifkan izin / Muat foto</button>
           <span class="v95-survey-edit-photo-state" id="v95SurveyEditPhotoThumbState_${cat}"></span>`
        :`<div class="v95-survey-edit-photo-preview"><span class="v95-survey-edit-photo-preview-placeholder">Belum ada foto / dokumen</span></div>`;
      return `<article class="v95-survey-edit-photo-card" data-v95-survey-edit-photo-category="${cat}">
        <b>${v95Esc(label)} · #${cat}</b>
        ${preview}
        <small id="v95SurveyEditPhotoName_${cat}">${detail}</small>
        <input class="v95-survey-edit-photo-input" type="file" accept="image/*" capture="environment" id="v95SurveyEditPhoto_${cat}_camera" data-v95-survey-edit-photo-file="${cat}" data-v95-survey-edit-photo-type="${type}" data-v95-survey-edit-photo-source="camera">
        <input class="v95-survey-edit-photo-input" type="file" accept="image/*" id="v95SurveyEditPhoto_${cat}_gallery" data-v95-survey-edit-photo-file="${cat}" data-v95-survey-edit-photo-type="${type}" data-v95-survey-edit-photo-source="gallery">
        <div class="v95-survey-edit-photo-actions">
          <button type="button" data-v95-survey-edit-photo-trigger="${cat}" data-v95-survey-edit-photo-source="camera">📷 Kamera</button>
          <button type="button" data-v95-survey-edit-photo-trigger="${cat}" data-v95-survey-edit-photo-source="gallery">▣ Galeri</button>
        </div>
        <span class="v95-survey-edit-photo-state" id="v95SurveyEditPhotoState_${cat}"></span>
      </article>`;
    }).join('');
    // Use the same Drive blob cache/download path as the customer detail cards.
    // Photos uploaded by the app usually display immediately; legacy Drive files
    // prompt for drive.readonly only when the current token cannot read them.
    await Promise.all(latestRows.filter(x=>x.latest?.drive_file_id).map(async ({cat,latest})=>{
      try{
        let blob=v95DriveBlobCache.get(latest.drive_file_id);
        if(!blob){
          if(!v95GoogleTokenIsValid()){
            const state=document.getElementById(`v95SurveyEditPhotoThumbState_${cat}`);
            if(state)state.textContent='Klik “Aktifkan izin / Muat foto” untuk memuat pratinjau.';
            const load=document.getElementById(`v95SurveyEditPhotoLoad_${cat}`);if(load)load.style.display='inline-block';
            return;
          }
          blob=await v95DriveDownload(latest.drive_file_id);
          v95DriveBlobCache.set(latest.drive_file_id,blob);
        }
        v95SurveySetEditPhotoThumb(cat,blob);
      }catch(err){
        const state=document.getElementById(`v95SurveyEditPhotoThumbState_${cat}`);
        const load=document.getElementById(`v95SurveyEditPhotoLoad_${cat}`);
        if(state)state.textContent=/403|permission|insufficient|access|izin/i.test(String(err?.message||err))
          ?'Izin baca foto Google Drive diperlukan.'
          :'Pratinjau gagal dimuat: '+(err?.message||err);
        if(load){load.textContent='Aktifkan izin / Muat foto';load.style.display='inline-block';}
      }
    }));
  }catch(e){
    host.innerHTML=`<div class="notice" style="grid-column:1/-1">Gagal membaca foto/dokumen: ${v95Esc(e.message||e)}</div>`;
  }
}
function v95SurveyBindEditPhotoControls(modal){
  const host=modal.querySelector('#v95SurveyEditPhotoCards');
  if(!host||host.dataset.bound)return;
  host.dataset.bound='1';
  host.addEventListener('click',e=>{
    const load=e.target.closest('[data-v95-survey-edit-photo-load]');
    if(load){
      const cat=load.dataset.v95SurveyEditPhotoLoad,fileId=load.dataset.v95SurveyEditPhotoFileid;
      if(cat&&fileId)v95SurveyLoadOneEditPhotoThumb(cat,fileId,{requestReadScope:true});
      return;
    }
    const view=e.target.closest('[data-v95-survey-edit-photo-view]');
    if(view){v95PreviewDrivePhoto(view.dataset.v95SurveyEditPhotoView,view.dataset.v95SurveyEditPhotoName||'Foto customer');return;}
    const trigger=e.target.closest('[data-v95-survey-edit-photo-trigger]');
    if(!trigger)return;
    const cat=trigger.dataset.v95SurveyEditPhotoTrigger,source=trigger.dataset.v95SurveyEditPhotoSource||'gallery';
    const input=host.querySelector(`#v95SurveyEditPhoto_${cat}_${source}`);
    const state=host.querySelector(`#v95SurveyEditPhotoState_${cat}`);
    if(!input)return;
    if(v95GoogleTokenIsValid()){input.click();return;}
    if(state)state.textContent='Meminta izin Google Drive…';
    // Request the token synchronously in this click gesture. The user then
    // taps the same Kamera/Galeri button again to open the Android picker.
    v95RequestGoogleTokenFromGesture().then(()=>{
      if(state)state.textContent='Google Drive siap. Tekan tombol Kamera/Galeri sekali lagi.';
    }).catch(err=>{
      if(state)state.textContent='Izin gagal: '+(err.message||err);
      alert('Google Drive belum mendapat izin: '+(err.message||err));
    });
  });
  host.addEventListener('change',async e=>{
    const input=e.target.closest('[data-v95-survey-edit-photo-file]');
    if(!input||!input.files?.[0])return;
    const form=modal.querySelector('#v95SurveyEntryEditForm');
    const row=v95SurveyPreviewRows[Number(form?.dataset.index)];
    const cat=input.dataset.v95SurveyEditPhotoFile,type=input.dataset.v95SurveyEditPhotoType;
    const state=host.querySelector(`#v95SurveyEditPhotoState_${cat}`);
    const buttons=host.querySelectorAll(`[data-v95-survey-edit-photo-trigger="${cat}"]`);
    if(!row?.entry){
      alert('Simpan hasil Input Survey terlebih dahulu sebelum mengunggah foto/dokumen.');
      input.value='';return;
    }
    buttons.forEach(b=>b.disabled=true);
    if(state)state.textContent='Mengunggah ke Google Drive…';
    try{
      const name=type==='IDENTITY'
        ?await v95UploadIdentityPhoto(row.code,cat,input.files[0])
        :await v95UploadPhoto(row.code,'STORE',cat,input.files[0]);
      if(state)state.textContent='Berhasil diunggah: '+name;
      await v95SurveyRenderEditPhotoCards(row.code);
      await v95SurveyPreviewExport();
      toast(`${cat} berhasil diunggah untuk ${row.display}.`);
    }catch(err){
      if(state)state.textContent='Gagal: '+(err.message||err);
      alert(`Upload ${cat} gagal: `+(err.message||err));
    }finally{
      buttons.forEach(b=>b.disabled=false);
      input.value='';
    }
  });
}

function v95SurveyEnsureEntryModal(){
  let modal=document.getElementById('v95SurveyEntryEditModal');
  if(modal)return modal;
  const style=document.createElement('style');
  style.id='v95SurveyEntryEditStyles';
  style.textContent=`
    #v95SurveyEntryEditModal .v95-survey-edit-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}
    #v95SurveyEntryEditModal label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:650;color:var(--ink,#172033)}
    #v95SurveyEntryEditModal input,#v95SurveyEntryEditModal select{width:100%;min-width:0;padding:11px;border:1px solid var(--line,#d9deea);border-radius:9px;background:var(--panel,#fff);color:var(--ink,#172033)}
    #v95SurveyEntryEditModal .v95-survey-edit-note{font-size:12px;color:var(--muted,#667085);margin-top:10px}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-section{margin-top:16px;padding-top:14px;border-top:1px solid var(--line,#d9deea)}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:10px}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-card{border:1px solid var(--line,#d9deea);border-radius:10px;padding:10px;min-width:0;background:var(--panel,#fff)}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-preview{position:relative;width:100%;height:112px;margin:3px 0 8px;border:1px solid var(--line,#d9deea);border-radius:8px;overflow:hidden;background:var(--surface,#f3f5f9);display:flex;align-items:center;justify-content:center}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-preview img{display:block;width:100%;height:100%;object-fit:cover;cursor:zoom-in}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-preview-placeholder{padding:8px;text-align:center;color:var(--muted,#667085);font-size:10px;line-height:1.4}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-load{display:none;margin-top:5px;padding:5px 8px;font-size:10px;border:1px solid var(--line,#d9deea);border-radius:6px;background:#edf2ff;color:#294dc2}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-card b{display:block;font-size:12px;margin-bottom:5px}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-card small{display:block;color:var(--muted,#667085);font-size:10px;line-height:1.4;min-height:30px;overflow-wrap:anywhere}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-state{display:block;font-size:10px;color:var(--muted,#667085);min-height:16px;margin-top:6px}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-actions{display:flex;gap:5px;margin-top:8px}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-actions button{flex:1;min-width:0;padding:7px 5px;font-size:11px;border:1px solid var(--line,#d9deea);border-radius:7px;background:#edf2ff;color:#294dc2}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-actions button:disabled{opacity:.55;cursor:not-allowed}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-input{display:none}
    #v95SurveyEntryEditModal .v95-survey-edit-photo-view{display:inline-block;margin-top:5px;padding:4px 7px;font-size:10px;border:1px solid var(--line,#d9deea);border-radius:6px;background:transparent}
    #v95SurveyEntryEditModal .v95-survey-edit-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:18px}
    #v95SurveyEntryEditModal .v95-survey-edit-actions button{padding:10px 14px}
    .v95-survey-row-actions{display:flex;gap:5px;white-space:nowrap}
    .v95-survey-row-actions button{padding:5px 9px;font-size:11px;border:1px solid var(--line,#d9deea);border-radius:7px;background:#edf2ff;color:#294dc2}
    .v95-survey-row-actions button.danger{background:#fff0f0;color:#a52828;border-color:#f3caca}
    @media(max-width:760px){#v95SurveyEntryEditModal .v95-survey-edit-grid{grid-template-columns:1fr}#v95SurveyEntryEditModal .v95-survey-edit-photo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:420px){#v95SurveyEntryEditModal .v95-survey-edit-photo-grid{grid-template-columns:1fr}}
  `;
  document.head.appendChild(style);
  modal=document.createElement('div');
  modal.id='v95SurveyEntryEditModal';
  modal.className='modal';
  modal.innerHTML=`<div class="modalbox" style="max-width:680px"><div class="modalhead"><div><h2 id="v95SurveyEntryEditTitle">Edit Hasil Input Survey</h2><div id="v95SurveyEntryEditCustomer" class="hint"></div></div><button type="button" id="v95SurveyEntryEditClose">Tutup</button></div><form id="v95SurveyEntryEditForm"><div class="v95-survey-edit-grid"><label>Kategori Toko<select id="v95SurveyEditCategory" required></select></label><label>Tipe Jalan<select id="v95SurveyEditRoad" required></select></label><label>Lokasi<select id="v95SurveyEditLocation" required></select></label><label>Input Angka (6 digit)<input id="v95SurveyEditNumber" type="text" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}" placeholder="Contoh: 011000" required></label><label>Toko Bermasalah<select id="v95SurveyEditProblem"><option value="">Tidak ada / tidak bermasalah</option>${V95_FIELD_SURVEY_PROBLEM_OPTIONS.map(x=>`<option value="${v95Esc(x)}">${v95Esc(x)}</option>`).join('')}</select></label></div><section class="v95-survey-edit-photo-section"><b>Foto &amp; Dokumen Customer</b><div class="hint">Unggah atau perbarui foto toko dan dokumen identitas. Foto disimpan ke Google Drive dan metadata tetap terhubung ke customer.</div><div class="v95-survey-edit-photo-grid" id="v95SurveyEditPhotoCards"><div class="hint">Memuat status foto…</div></div></section><div class="v95-survey-edit-note" id="v95SurveyEntryEditStatus">Perubahan akan disimpan ke Supabase.</div><div class="v95-survey-edit-actions"><button type="button" id="v95SurveyEntryEditCancel">Batal</button><button type="submit" class="primary" id="v95SurveyEntryEditSave">Simpan Perubahan</button></div></form></div>`;
  document.body.appendChild(modal);
  const close=()=>{modal.classList.remove('show');v95SurveyClearEditPhotoThumbUrls();};
  modal.addEventListener('click',e=>{if(e.target===modal)close();});
  document.getElementById('v95SurveyEntryEditClose').onclick=close;
  document.getElementById('v95SurveyEntryEditCancel').onclick=close;
  document.getElementById('v95SurveyEditNumber').addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,6);});
  document.getElementById('v95SurveyEntryEditForm').addEventListener('submit',v95SurveySaveEntryFromModal);
  v95SurveyBindEditPhotoControls(modal);
  return modal;
}
function v95SurveyFillEditSelect(id,values,selected,placeholder){
  const el=document.getElementById(id);if(!el)return;
  el.innerHTML=`<option value="">${v95Esc(placeholder)}</option>`+values.map(v=>`<option value="${v95Esc(v)}">${v95Esc(v)}</option>`).join('');
  el.value=values.includes(String(selected||''))?String(selected):'';
}
function v95SurveyOpenEntryEditor(index){
  const row=v95SurveyPreviewRows[Number(index)];if(!row)return;
  const modal=v95SurveyEnsureEntryModal();
  const entry=row.entry||{};
  document.getElementById('v95SurveyEntryEditTitle').textContent=row.entry?'Edit Hasil Input Survey':'Isi Hasil Input Survey';
  document.getElementById('v95SurveyEntryEditCustomer').textContent=`${row.display} · Tanggal survey ${v95DateDisplay(row.date)}`;
  const categories=Array.isArray(V95_FIELD_SURVEY_CATEGORY_OPTIONS)?V95_FIELD_SURVEY_CATEGORY_OPTIONS:[];
  const roads=Array.isArray(V95_FIELD_SURVEY_ROAD_OPTIONS)?V95_FIELD_SURVEY_ROAD_OPTIONS:[];
  const locations=Array.isArray(V95_FIELD_SURVEY_LOCATION_OPTIONS)?V95_FIELD_SURVEY_LOCATION_OPTIONS:[];
  v95SurveyFillEditSelect('v95SurveyEditCategory',categories,entry.store_category,'Pilih kategori toko');
  v95SurveyFillEditSelect('v95SurveyEditRoad',roads,entry.road_type,'Pilih tipe jalan');
  v95SurveyFillEditSelect('v95SurveyEditLocation',locations,entry.location_type,'Pilih lokasi');
  document.getElementById('v95SurveyEditNumber').value=String(entry.number_code||'').replace(/\D/g,'').slice(0,6);
  document.getElementById('v95SurveyEditProblem').value=String(entry.store_problem_reason||'');
  document.getElementById('v95SurveyEntryEditStatus').textContent=row.entry?'Edit data survey untuk customer dan tanggal ini.':'Belum ada hasil Input Survey. Simpan formulir ini untuk membuat hasil survey baru.';
  document.getElementById('v95SurveyEntryEditForm').dataset.index=String(index);
  const photoHost=document.getElementById('v95SurveyEditPhotoCards');
  if(photoHost){photoHost.innerHTML=row.entry?'<div class="hint">Memuat status foto dan dokumen…</div>':'<div class="hint" style="grid-column:1/-1">Simpan hasil Input Survey terlebih dahulu, kemudian buka Edit untuk mengunggah foto dan dokumen.</div>'; }
  const save=document.getElementById('v95SurveyEntryEditSave');save.disabled=false;save.textContent='Simpan Perubahan';
  modal.classList.add('show');
  if(row.entry)v95SurveyRenderEditPhotoCards(row.code).catch(err=>{if(photoHost)photoHost.innerHTML=`<div class="notice">${v95Esc(err.message||err)}</div>`;});
}
async function v95SurveySaveEntryFromModal(event){
  event.preventDefault();
  if(!v95CloudReady||!v95Client||!v95Session)throw new Error('Login Supabase terlebih dahulu.');
  const form=event.currentTarget,index=Number(form.dataset.index),row=v95SurveyPreviewRows[index];if(!row)return;
  const store_category=document.getElementById('v95SurveyEditCategory').value;
  const road_type=document.getElementById('v95SurveyEditRoad').value;
  const location_type=document.getElementById('v95SurveyEditLocation').value;
  const number_code=document.getElementById('v95SurveyEditNumber').value.trim();
  const store_problem_reason=document.getElementById('v95SurveyEditProblem').value;
  if(store_problem_reason&&!V95_FIELD_SURVEY_PROBLEM_OPTIONS.includes(store_problem_reason))throw new Error('Pilihan Toko Bermasalah tidak valid.');
  if(!store_category||!road_type||!location_type)throw new Error('Lengkapi kategori toko, tipe jalan, dan lokasi.');
  if(!/^\d{6}$/.test(number_code))throw new Error('Input angka harus tepat 6 digit.');
  const save=document.getElementById('v95SurveyEntryEditSave'),status=document.getElementById('v95SurveyEntryEditStatus');
  save.disabled=true;save.textContent='Menyimpan…';status.textContent='Menyimpan perubahan ke Supabase…';
  try{
    const payload={store_category,road_type,location_type,number_code,store_problem_reason:store_problem_reason||null,updated_at:new Date().toISOString()};
    if(row.entry){
      const {error}=await v95Client.from('customer_survey_entries').update(payload)
        .eq('owner_id',v95DataOwnerId()).eq('customer_code',row.code).eq('survey_date',row.date);
      if(error)throw new Error('Gagal memperbarui hasil Input Survey: '+error.message);
    }else{
      const {error}=await v95Client.from('customer_survey_entries').insert({
        owner_id:v95DataOwnerId(),customer_code:row.code,survey_date:row.date,...payload
      });
      if(error)throw new Error('Gagal membuat hasil Input Survey: '+error.message);
    }
    const problemNote=store_problem_reason?`; Toko bermasalah: ${store_problem_reason}`:'';
    const note=`Kategori toko: ${store_category}; Tipe jalan: ${road_type}; Lokasi: ${location_type}; Angka: ${number_code}${problemNote}`;
    const {error:historyError}=await v95Client.from('customer_survey_history').update({notes:note,updated_at:new Date().toISOString()})
      .eq('owner_id',v95DataOwnerId()).eq('customer_code',row.code).eq('survey_date',row.date);
    if(historyError)console.warn('Hasil Input Survey sudah tersimpan, tetapi catatan riwayat tanggal tidak terbarui:',historyError.message);
    document.getElementById('v95SurveyEntryEditModal').classList.remove('show');
    v95DashboardCache.at=0;
    await v95SurveyPreviewExport();
    toast(row.entry?'Hasil Input Survey berhasil diperbarui.':'Hasil Input Survey berhasil ditambahkan.');
  }catch(e){status.textContent=e.message||String(e);status.style.color='#b42318';alert(e.message||String(e));}
  finally{save.disabled=false;save.textContent='Simpan Perubahan';}
}
async function v95SurveyDeleteRow(index){
  const row=v95SurveyPreviewRows[Number(index)];if(!row)return;
  const message=`Hapus ${row.display} dari rekap tanggal ${v95DateDisplay(row.date)}?\n\nHasil Input Survey dan catatan tanggal survey untuk baris ini akan dihapus. Foto toko di Google Drive dan data customer TIDAK dihapus.`;
  if(!confirm(message))return;
  if(!v95CloudReady||!v95Client||!v95Session)throw new Error('Login Supabase terlebih dahulu.');
  try{
    // Delete the structured survey first, then remove the history row that feeds this date's export list.
    const {error:entryError}=await v95Client.from('customer_survey_entries').delete()
      .eq('owner_id',v95DataOwnerId()).eq('customer_code',row.code).eq('survey_date',row.date);
    if(entryError)throw new Error('Gagal menghapus hasil Input Survey: '+entryError.message);
    const {error:historyError}=await v95Client.from('customer_survey_history').delete()
      .eq('owner_id',v95DataOwnerId()).eq('customer_code',row.code).eq('survey_date',row.date);
    if(historyError)throw new Error('Hasil Input Survey terhapus, tetapi catatan tanggal survey belum terhapus: '+historyError.message);
    await v95FieldLoadSurveyStatusMap(true);
    v95DashboardCache.at=0;
    await v95SurveyRefreshDates();
    toast(`${row.display} dihapus dari rekap tanggal ${v95DateDisplay(row.date)}. Foto toko tetap tersimpan.`);
  }catch(e){alert('Hapus data gagal: '+(e.message||e));}
}
async function v95SurveyExportZip(){
  if(window.CDS_V95_OFFLINE_MODE)return alert('Export ZIP foto memerlukan Mode Online karena file foto disimpan di Google Drive.');
  const date=document.getElementById('v95SurveyExportDate').value;if(!date)return alert('Pilih tanggal survey.');if(!window.JSZip)return alert('Library ZIP belum termuat. Muat ulang halaman dan periksa koneksi internet.');
  // Acquire/renew the Drive token immediately from the Export button gesture.
  const exportDriveToken=v95GoogleTokenIsValid()?v95GoogleAccessToken:await v95RequestGoogleTokenFromGesture();
  const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date',q=>q.eq('survey_date',date));const codes=[...new Set(surveys.map(x=>String(x.customer_code)))].sort();if(!codes.length)return alert('Tidak ada customer pada tanggal survey ini.');
  const [allPhotos,surveyEntryMap]=await Promise.all([
    (async()=>{const all=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);all.push(...(data||[]));}return all;})(),
    v95SurveyGetInputEntries(date,codes)
  ]);
  const photoMap=new Map();allPhotos.forEach(p=>{if(!photoMap.has(p.customer_code))photoMap.set(p.customer_code,new Map());photoMap.get(p.customer_code).set(p.category,p);});
  const names=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch).forEach(x=>names.set(x.customer_code,x.customer_label));}
  const zip=new JSZip(),folder=zip.folder('Foto Toko'),listLines=[],missingLines=[];let downloaded=0,failed=0;
  async function runLimited(items,limit,task){let next=0;const workers=Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;await task(items[i],i);}});await Promise.all(workers);}
  const jobs=[],surveySheetRows=[];
  for(const code of codes){
    const label=String(names.get(code)||code),display=label.startsWith(code)?label:`${code}-${label}`;listLines.push(display);
    const entry=surveyEntryMap.get(code)||null;
    surveySheetRows.push({display,entry});
    const itemMap=photoMap.get(code)||new Map(),missing=V95_STORE_CATEGORIES.filter(cat=>!itemMap.has(cat));
    if(missing.length)missingLines.push(`${display}: kurang ${missing.join(', ')}`);
    for(const cat of V95_STORE_CATEGORIES){const p=itemMap.get(cat);if(p)jobs.push({code,display,cat,p});}
  }
  await runLimited(jobs,3,async job=>{try{const blob=await v95DriveDownload(job.p.drive_file_id,exportDriveToken);const name=job.p.file_name||`${job.display}#${job.cat}.jpg`;folder.file(name,blob);downloaded++;}catch(e){failed++;missingLines.push(`${job.display}: gagal mengunduh ${job.cat} (${e.message})`);}});
  const dateFile=v95DateDisplay(date).replaceAll('/','-');
  zip.file(`List_Customer_${dateFile}.txt`,listLines.join('\r\n'));
  const surveyWb=v95SurveyRowsToSheet(surveySheetRows);const surveyBytes=XLSX.write(surveyWb,{bookType:'xlsx',type:'array',compression:true});
  zip.file(`Rekap_Hasil_Survey_${dateFile}.xlsx`,surveyBytes);
  const surveyText=[['Customer','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)','Toko Bermasalah'],...surveySheetRows.map(x=>[x.display,v95SurveyEntryValue(x.entry,'store_category'),v95SurveyEntryValue(x.entry,'road_type'),v95SurveyEntryValue(x.entry,'location_type'),v95SurveyEntryValue(x.entry,'number_code'),v95SurveyEntryValue(x.entry,'store_problem_reason')])].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
  zip.file(`Rekap_Hasil_Survey_${dateFile}.csv`,surveyText);
  zip.file(`Rekap_Export_${dateFile}.txt`,[`Tanggal survey: ${v95DateDisplay(date)}`,`Jumlah customer: ${codes.length}`,`Jumlah hasil Input Survey: ${surveySheetRows.filter(x=>x.entry).length}`,`Jumlah foto berhasil diunduh: ${downloaded}`,`Jumlah foto gagal: ${failed}`,'','Rekap survey tersedia dalam XLSX dan CSV.','Foto kategori belum tersedia / gagal:',...(missingLines.length?missingLines:['Semua foto kategori tersedia.'])].join('\r\n'));
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Survey_Langganan_${dateFile}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);toast(`ZIP selesai: ${v95FormatNumber(codes.length)} customer, ${v95FormatNumber(surveySheetRows.filter(x=>x.entry).length)} hasil survey, ${v95FormatNumber(downloaded)} foto.`);
}
function v95SurveyDownloadTemplate(){const data=[['Kode Customer','Tanggal Survey','Keterangan'],['22112233','03/12/2026','Survey dari web pusat']];const ws=XLSX.utils.aoa_to_sheet(data);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Tanggal Survey');XLSX.writeFile(wb,'Template_Import_Tanggal_Survey.xlsx');}

// Android-friendly Field Survey module. Uses the same active-customer SQL rules,
// customer_photos cloud storage, Drive folder settings, and survey date history as V95.
const V95_FIELD_SURVEY_CATEGORY_OPTIONS = Array.from(new Set(["MT 300", "MT 500", "MT 750", "MT 1jt", "MT 2jt", "Apotek", "Jamu", "Toko Bangunan 1", "Toko Bangunan 2", "Lampu 1", "Lampu 2", "Furniture 1", "Furniture 2", "Perabot", "Elektronik 1", "Elektronik 2", "Konter 1", "Konter 100", "Konter 300", "Foto", "Mainan", "FC 1", "FC 2", "ATK 1", "ATK 2", "Fashion 1", "Fashion 2", "Plastik", "Rombong 1", "Rombong 2", "Trader", "Madura", "Madura 2", "Koperasi", "Warung Sayur", "Warung Kelontong", "Kelontong 100", "Kelontong 200", "Kelontong 300", "Kelontong 500", "Grosir Swalayan 500", "Grosir Swalayan 750", "Grosir Swalayan 1jt", "Grosir Swalayan 5jt", "Grosir Swalayan 10jt", "Grosir Mix 500", "Grosir Mix 750", "Grosir Mix 1jt", "Grosir Mix 2jt", "Grosir Mix 5jt", "Grosir Mix 10jt", "Grosir Makanan 500", "Grosir Makanan 750", "Grosir Makanan 1jt", "Grosir Makanan 2jt", "Grosir Makanan 5jt", "Grosir Minuman 500", "Grosir Minuman 750", "Grosir Minuman 1jt", "Grosir Minuman 2jt", "Grosir Minuman 5jt", "Rumah Makan PR", "Rumah Makan BR", "Rumah Makan MIX", "Tutup"]));
const V95_FIELD_SURVEY_ROAD_OPTIONS = ['Jalan Kaki/Jalan Motor','1 Mobil','2 Mobil'];
const V95_FIELD_SURVEY_PROBLEM_OPTIONS = ['Tutup Permanen','Bangkrut','Alih Usaha','Toko Kecewa','Tidak Mau Update KTP','Tidak Potensi','Tidak Potensi Satu Divisi','Toko Kasus','Fiktif','Blacklist','LTT'];
const V95_FIELD_SURVEY_LOCATION_OPTIONS = [
 'SPBU','Pemukiman','Apartemen','Perkantoran','Pabrik','Sekolah','Universitas',
 'Tempat Ibadah','Rumah Sakit','Pasar','Mall','Tempat Wisata','Tempat Olahraga',
 'Hotel','Pusat Kuliner','Lokalisasi','Food Court','Airport','Terminal Bus',
 'Pelabuhan','Stasiun Kereta','Rest Area','Pantai'
];
let v95FieldActiveCustomers = [];
let v95FieldActiveAreas = [];
// Latest survey date per customer, cached per authenticated Supabase account.
let v95FieldSurveyStatusByCustomer = new Map();
let v95FieldSurveyStatusLoaded = false;
let v95FieldSurveyStatusUpdatedAt = 0;
let v95FieldSurveyStatusLoadPromise = null;
let v95FieldSelectedCustomer = null;

function v95FieldSurveyStatusStorageKey(){
 return `CustomerStudioV95:surveyStatus:${String(v95Session?.user?.id||'anonymous')}`;
}
function v95FieldSurveyStatusPaintState(message=''){
 const select=document.getElementById('v95FieldSurveyStatusFilter');
 const hint=document.getElementById('v95FieldSurveyStatusHint');
 // Keep the dropdown interactive while the first status query is loading.
 // A disabled select looked like an empty control whenever Supabase/RLS was slow.
 if(select){select.disabled=false;select.setAttribute('aria-busy',v95FieldSurveyStatusLoaded?'false':'true');}
 if(hint)hint.textContent=message||(v95FieldSurveyStatusLoaded
  ?`Status berdasarkan tanggal terakhir survey · ${v95FormatNumber(v95FieldSurveyStatusByCustomer.size)} customer memiliki tanggal survey.`
  :'Pilihan status tersedia. Sedang mengambil tanggal survey; hasil filter akan diterapkan setelah data siap.');
}
function v95FieldRestoreSurveyStatusCache(){
 if(v95FieldSurveyStatusLoaded)return true;
 try{
  const raw=localStorage.getItem(v95FieldSurveyStatusStorageKey());
  if(!raw)return false;
  const cached=JSON.parse(raw);
  if(!cached||!Array.isArray(cached.rows))return false;
  v95FieldSurveyStatusByCustomer=new Map(cached.rows.filter(x=>Array.isArray(x)&&x.length>=2&&x[0]&&x[1]).map(x=>[String(x[0]),String(x[1])]));
  v95FieldSurveyStatusUpdatedAt=Number(cached.savedAt)||0;
  v95FieldSurveyStatusLoaded=true;
  v95FieldSurveyStatusPaintState();
  return true;
 }catch(e){console.warn('Cache status survey tidak dapat dibaca:',e.message||e);return false;}
}
function v95FieldPersistSurveyStatusCache(){
 try{
  localStorage.setItem(v95FieldSurveyStatusStorageKey(),JSON.stringify({savedAt:v95FieldSurveyStatusUpdatedAt||Date.now(),rows:[...v95FieldSurveyStatusByCustomer.entries()]}));
 }catch(e){console.warn('Cache status survey tidak dapat disimpan:',e.message||e);}
}
function v95FieldApplySurveyHistoryRows(historyRows){
 const latest=new Map();
 for(const row of historyRows||[]){
  const code=String(row.customer_code||'').trim();
  const date=v95SurveyParseDate(row.survey_date);
  if(!code||!date)continue;
  const previous=latest.get(code);
  if(!previous||date>previous)latest.set(code,date);
 }
 v95FieldSurveyStatusByCustomer=latest;
 v95FieldSurveyStatusLoaded=true;
 v95FieldSurveyStatusUpdatedAt=Date.now();
 v95FieldPersistSurveyStatusCache();
 v95FieldSurveyStatusPaintState();
}
function v95FieldSetSurveyStatusForCustomer(code,date){
 const key=String(code||'').trim(),normalized=v95SurveyParseDate(date);
 if(!key)return;
 if(normalized){
  const old=v95FieldSurveyStatusByCustomer.get(key)||'';
  if(!old||normalized>old)v95FieldSurveyStatusByCustomer.set(key,normalized);
 }
 // Do not mark an incomplete one-customer map as authoritative. When no
 // complete cache exists yet, keep the filter disabled until the full history
 // query finishes successfully.
 if(v95FieldSurveyStatusLoaded){
  v95FieldSurveyStatusUpdatedAt=Date.now();
  v95FieldPersistSurveyStatusCache();
  v95FieldSurveyStatusPaintState();
  if(document.getElementById('v95FieldSurveyCustomerResults'))v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
 }else{
  v95FieldSurveyStatusPaintState('Menunggu daftar tanggal survey lengkap dari Supabase…');
 }
}
async function v95FieldLoadSurveyStatusMap(force=false){
 v95FieldRestoreSurveyStatusCache();
 const cacheFresh=v95FieldSurveyStatusLoaded&&Date.now()-v95FieldSurveyStatusUpdatedAt<5*60*1000;
 if(!force&&cacheFresh)return true;
 if(v95FieldSurveyStatusLoadPromise)return v95FieldSurveyStatusLoadPromise;
 if(!v95Client||!v95Session||!v95CloudReady){v95FieldSurveyStatusPaintState('Belum terhubung ke Supabase; status survey belum dapat diperbarui.');return v95FieldSurveyStatusLoaded;}
 v95FieldSurveyStatusLoadPromise=(async()=>{
  try{
   v95FieldSurveyStatusPaintState(v95FieldSurveyStatusLoaded?'Memperbarui tanggal terakhir survey…':'Mengambil tanggal terakhir survey dari Supabase…');
   // The history table contains imported central-survey dates; the entries
   // table contains structured Input Survey records. Merge both so either
   // source marks the customer as surveyed.
   const [historyResult,entryResult]=await Promise.allSettled([
    v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date'),
    v95FetchAllSupabaseRows('customer_survey_entries','customer_code,survey_date',q=>q.order('id',{ascending:true}))
   ]);
   const historyRows=historyResult.status==='fulfilled'?historyResult.value:[];
   const entryRows=entryResult.status==='fulfilled'?entryResult.value:[];
   if(historyResult.status==='rejected'&&entryResult.status==='rejected'){
    throw new Error(`Riwayat: ${historyResult.reason?.message||historyResult.reason}; Input Survey: ${entryResult.reason?.message||entryResult.reason}`);
   }
   v95FieldApplySurveyHistoryRows([...historyRows,...entryRows]);
   const partial=historyResult.status==='rejected'||entryResult.status==='rejected';
   if(partial)v95FieldSurveyStatusPaintState('Sebagian sumber tanggal survey belum terbaca. Filter memakai data yang berhasil dimuat; periksa izin/tabel Supabase.');
   if(document.getElementById('inputSurveyPage')?.classList.contains('active'))v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
   return true;
  }catch(e){
   console.warn('Gagal memuat status survey customer:',e.message||e);
   v95FieldSurveyStatusPaintState(v95FieldSurveyStatusLoaded
    ?'Memakai cache tanggal survey terakhir; pembaruan Supabase tertunda.'
    :'Gagal memuat tanggal survey. Periksa koneksi lalu klik Perbarui daftar.');
   return false;
  }finally{v95FieldSurveyStatusLoadPromise=null;}
 })();
 return v95FieldSurveyStatusLoadPromise;
}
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
function v95FieldDraftStorageKey(){
 const uid=String(v95Session?.user?.id||'anonymous');
 return `CustomerStudioV95:surveyLastValues:${uid}`;
}
function v95FieldRememberLastUsedValues(){
 try{
  const values={
   store_category:document.getElementById('v95FieldStoreCategory')?.value||'',
   road_type:document.getElementById('v95FieldRoadType')?.value||'',
   location_type:document.getElementById('v95FieldLocation')?.value||'',
   number_code:document.getElementById('v95FieldNumberCode')?.value||'',
   store_problem_reason:document.getElementById('v95FieldProblemReason')?.value||''
  };
  localStorage.setItem(v95FieldDraftStorageKey(),JSON.stringify(values));
 }catch(e){console.warn('Draft survey tidak dapat disimpan di browser:',e.message||e);}
}
function v95FieldApplyLastUsedValues(){
 try{
  const raw=localStorage.getItem(v95FieldDraftStorageKey());if(!raw)return;
  const v=JSON.parse(raw)||{};
  const set=(id,value)=>{const el=document.getElementById(id);if(el&&value!==undefined&&value!==null)el.value=String(value);};
  set('v95FieldStoreCategory',v.store_category);
  set('v95FieldRoadType',v.road_type);
  set('v95FieldLocation',v.location_type);
  set('v95FieldNumberCode',String(v.number_code||'').replace(/[^0-9]/g,'').slice(0,6));
  set('v95FieldProblemReason',v.store_problem_reason);
 }catch(e){console.warn('Draft survey terakhir tidak dapat dibaca:',e.message||e);}
}
function v95FieldSurveySignature(){
 return JSON.stringify({
  customer:v95FieldSelectedCustomer?.customer_code||'',
  category:document.getElementById('v95FieldStoreCategory')?.value||'',
  road:document.getElementById('v95FieldRoadType')?.value||'',
  location:document.getElementById('v95FieldLocation')?.value||'',
  number:document.getElementById('v95FieldNumberCode')?.value||'',
  problem:document.getElementById('v95FieldProblemReason')?.value||'',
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
 const raw=v95FieldActiveQuery(),map=new Map(),areaIndex=new Map();
 for(const r of raw){
  const code=String(r.customer_code||'').trim();if(!code)continue;
  let x=map.get(code);
  if(!x){
   let label=String(r.customer_label||code).trim();
   label=label.replace(new RegExp('^'+code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[-\\s]*','i'),'').trim()||code;
   x={customer_code:code,customer_label:label,depos:new Set(),divisions:new Set(),kecamatans:new Set(),kelurahans:new Set(),coverage:[],_coverageKeys:new Set(),lat:null,lon:null};
   map.set(code,x);
  }
  const depo=String(r.depo||'').trim();
  const kecamatan=String(r.kecamatan||'').trim();
  const kelurahan=String(r.kelurahan||'').trim();
  if(depo)x.depos.add(depo);
  if(r.divisi)x.divisions.add(String(r.divisi).trim());
  if(kecamatan)x.kecamatans.add(kecamatan);
  if(kelurahan)x.kelurahans.add(kelurahan);
  // Keep the actual Depo-Kecamatan-Kelurahan relationship for cascading filters.
  const normArea=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleUpperCase('id-ID');
  const areaKey=JSON.stringify([normArea(depo),normArea(kecamatan),normArea(kelurahan)]);
  if(!x._coverageKeys.has(areaKey)){
   x._coverageKeys.add(areaKey);
   const coverageRow={depo,kecamatan,kelurahan};
   x.coverage.push(coverageRow);
   if(depo){
    const globalKey=JSON.stringify([normArea(depo),normArea(kecamatan),normArea(kelurahan)]);
    if(!areaIndex.has(globalKey))areaIndex.set(globalKey,coverageRow);
   }
  }
  if(x.lat===null||x.lon===null){const point=v95FieldParseCoordinates(r.gps_lat,r.gps_lon,r.gps);if(point){x.lat=point.lat;x.lon=point.lon;}}
 }
 v95FieldActiveAreas=[...areaIndex.values()].sort((a,b)=>
  (a.depo||'').localeCompare(b.depo||'','id')||
  (a.kecamatan||'').localeCompare(b.kecamatan||'','id')||
  (a.kelurahan||'').localeCompare(b.kelurahan||'','id'));
 return [...map.values()].map(x=>({
  customer_code:x.customer_code,customer_label:x.customer_label,
  depo:[...x.depos].join(', '),divisi:[...x.divisions].join(', '),
  depos:[...x.depos].sort((a,b)=>a.localeCompare(b,'id')),
  divisions:[...x.divisions].sort((a,b)=>a.localeCompare(b,'id')),
  kecamatan:[...x.kecamatans].join(', '),kelurahan:[...x.kelurahans].join(', '),
  kecamatans:[...x.kecamatans].sort((a,b)=>a.localeCompare(b,'id')),
  kelurahans:[...x.kelurahans].sort((a,b)=>a.localeCompare(b,'id')),
  coverage:x.coverage,lat:x.lat,lon:x.lon
 }));
}
async function v95FieldRefreshCustomers(){
 const count=document.getElementById('v95FieldSurveyActiveCount'),info=document.getElementById('v95FieldSurveySearchInfo');
 const results=document.getElementById('v95FieldSurveyCustomerResults');
 if(!db||!v95CloudReady){if(info)info.textContent='Menunggu database Supabase selesai dimuat.';if(results)results.innerHTML='<div class="notice">Database belum siap.</div>';return;}
 if(count)count.textContent='Memuat…';
 if(results)results.innerHTML='<div class="muted small">Mengambil customer aktif dari database…</div>';
 try{
  v95FieldRestoreSurveyStatusCache();
  v95FieldActiveCustomers=v95FieldBuildUniqueCustomers();
  v95FieldPopulateFilters();
  if(count)count.textContent=v95FormatNumber(v95FieldActiveCustomers.length);
  if(info)info.textContent=`Daftar terbaru dari database: status customer Aktif · DA Aktif di Master Sales · HP/Rute 1–6 · ${v95FormatNumber(v95FieldActiveCustomers.length)} kode customer unik.`;
  v95FieldSurveyStatusPaintState();
  v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
  // Load cloud survey dates in the background; cached status is usable immediately.
  v95FieldLoadSurveyStatusMap(false).catch(e=>console.warn('Status survey:',e.message||e));
 }catch(e){
  if(count)count.textContent='—';
  if(info)info.textContent='Gagal membaca daftar customer aktif: '+(e.message||e);
  if(results)results.innerHTML=`<div class="notice">Gagal mengambil customer: ${v95Esc(e.message||e)}</div>`;
 }
}
function v95FieldFillOneFilter(id,values,placeholder){
 const el=document.getElementById(id);if(!el)return;
 const previous=el.value;
 const clean=[...new Set(values.filter(Boolean).map(x=>String(x).trim()))].sort((a,b)=>a.localeCompare(b,'id'));
 el.innerHTML=`<option value="">${placeholder}</option>`+clean.map(x=>`<option value="${v95Esc(x)}">${v95Esc(x)}</option>`).join('');
 if(clean.includes(previous))el.value=previous;
}
function v95FieldAreaRows(customer){
 // Never synthesize a Depo × Kecamatan × Kelurahan Cartesian product.
 // Each row must come from the same active assignment/DA relation in SQLite.
 return Array.isArray(customer.coverage)?customer.coverage:[];
}
function v95FieldNormAreaValue(value){return String(value??'').trim().replace(/\s+/g,' ').toLocaleUpperCase('id-ID');}
function v95FieldUpdateCascadingFilters(){
 const depo=document.getElementById('v95FieldFilterDepo')?.value||'';
 const kecEl=document.getElementById('v95FieldFilterKecamatan');
 const kelEl=document.getElementById('v95FieldFilterKelurahan');
 const areas=v95FieldActiveAreas.length?v95FieldActiveAreas:v95FieldActiveCustomers.flatMap(x=>v95FieldAreaRows(x));
 const depoKey=v95FieldNormAreaValue(depo);
 const byDepo=areas.filter(a=>!depoKey||v95FieldNormAreaValue(a.depo)===depoKey);
 v95FieldFillOneFilter('v95FieldFilterKecamatan',byDepo.map(a=>a.kecamatan),'Semua Kecamatan');
 const kecamatan=kecEl?.value||'';
 const kecKey=v95FieldNormAreaValue(kecamatan);
 const byArea=byDepo.filter(a=>!kecKey||v95FieldNormAreaValue(a.kecamatan)===kecKey);
 v95FieldFillOneFilter('v95FieldFilterKelurahan',byArea.map(a=>a.kelurahan),'Semua Kelurahan');
}
function v95FieldOnDepoChange(){
 const kec=document.getElementById('v95FieldFilterKecamatan');
 const kel=document.getElementById('v95FieldFilterKelurahan');
 if(kec)kec.value='';if(kel)kel.value='';
 v95FieldUpdateCascadingFilters();
 v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
}
function v95FieldOnKecamatanChange(){
 const kel=document.getElementById('v95FieldFilterKelurahan');if(kel)kel.value='';
 v95FieldUpdateCascadingFilters();
 v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
}
function v95FieldPopulateFilters(){
 const areas=v95FieldActiveAreas.length?v95FieldActiveAreas:v95FieldActiveCustomers.flatMap(x=>v95FieldAreaRows(x));
 v95FieldFillOneFilter('v95FieldFilterDepo',areas.map(a=>a.depo),'Semua Depo');
 v95FieldUpdateCascadingFilters();
}
function v95FieldSelectedFilterValues(){
 return {depo:document.getElementById('v95FieldFilterDepo')?.value||'',kecamatan:document.getElementById('v95FieldFilterKecamatan')?.value||'',kelurahan:document.getElementById('v95FieldFilterKelurahan')?.value||''};
}
function v95FieldHaversineKm(a,b){
 const rad=x=>x*Math.PI/180,dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon);
 const q=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(q),Math.sqrt(1-q));
}
function v95FieldFilteredCustomers(searchText=''){
 const q=String(searchText||'').trim().toLowerCase(),f=v95FieldSelectedFilterValues();
 const statusFilter=document.getElementById('v95FieldSurveyStatusFilter')?.value||'all';
 let list=v95FieldActiveCustomers.filter(x=>{
  const lastSurveyDate=v95FieldSurveyStatusByCustomer.get(String(x.customer_code))||'';
  if(statusFilter==='surveyed'&&!lastSurveyDate)return false;
  if(statusFilter==='unsurveyed'&&lastSurveyDate)return false;
  const areas=v95FieldAreaRows(x);
  const matching=areas.filter(a=>(!f.depo||v95FieldNormAreaValue(a.depo)===v95FieldNormAreaValue(f.depo))&&(!f.kecamatan||v95FieldNormAreaValue(a.kecamatan)===v95FieldNormAreaValue(f.kecamatan))&&(!f.kelurahan||v95FieldNormAreaValue(a.kelurahan)===v95FieldNormAreaValue(f.kelurahan)));
  if(!matching.length)return false;
  const matchedText=matching.flatMap(a=>[a.depo,a.kecamatan,a.kelurahan]);
  const textMatch=!q||[x.customer_code,x.customer_label,x.divisi,...matchedText].some(v=>String(v||'').toLowerCase().includes(q));
  if(!textMatch)return false;
  x._matchedCoverage=matching;
  return true;
 });
 if(v95FieldPhoneGps)list=list.map(x=>({...x,distanceKm:x.lat===null?null:v95FieldHaversineKm(v95FieldPhoneGps,{lat:x.lat,lon:x.lon})})).sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
 return list;
}
let v95FieldMapRenderToken=0;
let v95FieldMapRenderTimer=null;
function v95FieldRenderCustomerResults(searchText=''){
 const host=document.getElementById('v95FieldSurveyCustomerResults');if(!host)return;
 // Keep this value in the render function's own scope. The filtered-customer
 // helper has a separate local variable and it is not visible here.
 const statusValues=window.v95MultiFilterValues?window.v95MultiFilterValues('v95FieldSurveyStatusFilter'):[],statusFilter=statusValues.length===1?statusValues[0]:'all';
 const list=v95FieldFilteredCustomers(searchText),shown=list.slice(0,40);
 host.innerHTML=shown.length?shown.map(x=>{
  const matched=x._matchedCoverage?.length?x._matchedCoverage:v95FieldAreaRows(x);
  const depLabel=[...new Set(matched.map(a=>a.depo).filter(Boolean))].join(', ')||x.depo||'-';
  const areaLabel=[...new Set(matched.map(a=>[a.kecamatan,a.kelurahan].filter(Boolean).join(' · ')))].filter(Boolean).slice(0,2).join(' / ')||'-';
  return `<button type="button" class="v95-field-customer-choice" data-v95-field-customer="${v95Esc(x.customer_code)}">
  <b>${v95Esc(x.customer_code)} · ${v95Esc(x.customer_label)}</b>
  <span>${v95Esc(depLabel)} · ${v95Esc(x.divisi||'-')}</span>
  <span class="v95-field-area">${v95Esc(areaLabel)}</span>
  <span class="v95-field-distance">${!v95FieldSurveyStatusLoaded?'Memuat status survey…':v95FieldSurveyStatusByCustomer.get(String(x.customer_code))?`Sudah survey · terakhir ${v95Esc(v95DateDisplay(v95FieldSurveyStatusByCustomer.get(String(x.customer_code))))}`:'Belum survey'}</span>
  ${x.distanceKm!==undefined&&x.distanceKm!==null?`<span class="v95-field-distance">${x.distanceKm.toFixed(2)} km dari GPS HP</span>`:''}
 </button>`;
 }).join(''):`<div class="notice">${String(searchText||'').trim()||Object.values(v95FieldSelectedFilterValues()).some(v=>Array.isArray(v)?v.length>0:!!v)?'Customer tidak ditemukan sesuai pencarian/filter.':'Tidak ada customer aktif.'}</div>`;
 if(list.length>40)host.innerHTML+=`<div class="hint" style="grid-column:1/-1">Menampilkan 40 dari ${v95FormatNumber(list.length)} hasil. Persempit filter atau pencarian.</div>`;
 const info=document.getElementById('v95FieldSurveySearchInfo');
 if(info){
  const statusLabel=statusFilter==='surveyed'?' · Filter: Sudah Survey':statusFilter==='unsurveyed'?' · Filter: Belum Survey':'';
  info.textContent=`${v95FormatNumber(list.length)} customer cocok dari ${v95FormatNumber(v95FieldActiveCustomers.length)} customer aktif unik.${statusLabel}${v95FieldPhoneGps?' · Diurutkan berdasarkan jarak GPS HP.':''}`;
 }
 // Keep the map aligned with the exact same customer set as the results list.
 const wrap=document.getElementById('v95FieldSurveyMapWrap'),button=document.getElementById('v95FieldToggleMap');
 if(wrap&&!wrap.hidden&&wrap.dataset.userHidden!=='1'){
  if(button)button.textContent='⌖ Sembunyikan Peta Titik Toko';
  v95FieldMapRenderToken++;
  clearTimeout(v95FieldMapRenderTimer);
  const mapSnapshot=list.slice();
  v95FieldMapRenderTimer=setTimeout(()=>v95FieldRenderMap(mapSnapshot),220);
 }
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
function v95FieldRenderMap(filteredList=null){
 const wrap=document.getElementById('v95FieldSurveyMapWrap');if(!wrap||wrap.hidden)return;
 if(!v95FieldEnsureMap()){
  const info=document.getElementById('v95FieldSurveyMapInfo');if(info)info.textContent='Peta belum siap: pustaka Leaflet belum termuat.';
  return;
 }
 const token=++v95FieldMapRenderToken;
 v95FieldMapMarkers.clearLayers();
 const source=filteredList||v95FieldFilteredCustomers(document.getElementById('v95FieldSurveySearch')?.value||'');
 const allGpsPoints=source.filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon));
 const points=allGpsPoints.slice(0,3000);
 const missingGps=source.length-allGpsPoints.length, cappedGps=allGpsPoints.length-points.length;
 const bounds=[];
 const info=document.getElementById('v95FieldSurveyMapInfo');
 if(info)info.textContent=`Menyiapkan ${points.length.toLocaleString('id-ID')} titik GPS toko…`;
 let index=0;
 const chunkSize=100;
 function addMarkerChunk(){
  if(token!==v95FieldMapRenderToken)return;
  const stop=Math.min(index+chunkSize,points.length),chunk=L.layerGroup();
  for(;index<stop;index++){
   const x=points[index],matched=x._matchedCoverage?.length?x._matchedCoverage:v95FieldAreaRows(x),areaText=[...new Set(matched.map(a=>[a.depo,a.kecamatan,a.kelurahan].filter(Boolean).join(' · ')))].slice(0,3).join('<br>'),popup=`<b>${v95Esc(x.customer_code)} · ${v95Esc(x.customer_label)}</b><br>${areaText||v95Esc(x.depo||'-')}<br><button type="button" onclick="v95FieldChooseCustomer('${v95Esc(x.customer_code)}')">Pilih customer</button>`;
   // Standard Leaflet location pin, matching the main Peta Persebaran module.
   const marker=L.marker([x.lat,x.lon],{title:`${x.customer_code}-${x.customer_label}`,alt:`Lokasi ${x.customer_code} · ${x.customer_label}`})
    .bindTooltip(`${v95Esc(x.customer_code)}-${v95Esc(x.customer_label||'')}`,{permanent:true,direction:'right',offset:[9,-10],className:'v95-survey-customer-label',opacity:.98})
    .bindPopup(popup);
   chunk.addLayer(marker);bounds.push([x.lat,x.lon]);
  }
  if(chunk.getLayers().length)v95FieldMapMarkers.addLayer(chunk);
  if(index<points.length){requestAnimationFrame(addMarkerChunk);return;}
  if(v95FieldPhoneGps){
   const phoneMarker=L.circleMarker([v95FieldPhoneGps.lat,v95FieldPhoneGps.lon],{radius:9,color:'#1463ff',fillColor:'#3d8bff',fillOpacity:.9,weight:3}).bindPopup('Lokasi GPS HP');
   v95FieldMapMarkers.addLayer(phoneMarker);bounds.push([v95FieldPhoneGps.lat,v95FieldPhoneGps.lon]);
  }
  if(bounds.length){if(bounds.length===1)v95FieldMap.setView(bounds[0],15);else v95FieldMap.fitBounds(bounds,{padding:[42,42],maxZoom:13});}
  else v95FieldMap.setView([-7.45,109.25],10);
  if(info)info.textContent=`${points.length.toLocaleString('id-ID')} titik toko ditampilkan dari ${source.length.toLocaleString('id-ID')} customer hasil filter.${missingGps?`${missingGps.toLocaleString('id-ID')} toko belum memiliki koordinat GPS.`:''}${cappedGps?` Peta dibatasi maksimal 3.000 titik agar tetap ringan (${cappedGps.toLocaleString('id-ID')} titik tidak ditampilkan).`:''}`;
  setTimeout(()=>v95FieldMap?.invalidateSize(true),80);
 }
 requestAnimationFrame(addMarkerChunk);
}
function v95FieldToggleMap(){
 const wrap=document.getElementById('v95FieldSurveyMapWrap'),button=document.getElementById('v95FieldToggleMap');if(!wrap)return;
 wrap.hidden=!wrap.hidden;wrap.dataset.userHidden=wrap.hidden?'1':'0';
 if(wrap.hidden)v95FieldMapRenderToken++;
 if(button)button.textContent=wrap.hidden?'⌖ Tampilkan Peta Titik Toko':'⌖ Sembunyikan Peta Titik Toko';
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
 // Keep the last survey values as defaults for the next customer.
 // If this customer already has a saved entry for the selected date, that record
 // will replace these defaults inside v95FieldLoadTodayEntry(). GPS is per-store
 // and is deliberately reset on each customer selection.
 v95FieldApplyLastUsedValues();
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
   document.getElementById('v95FieldProblemReason').value=String(data.store_problem_reason||'');
   v95FieldRememberLastUsedValues();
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
 const problem=document.getElementById('v95FieldProblemReason').value;
 const date=v95SurveyParseDate(document.getElementById('v95FieldSurveyDate').value);
 if(!v95FieldSelectedCustomer)throw new Error('Pilih customer aktif terlebih dahulu.');
 if(!V95_FIELD_SURVEY_CATEGORY_OPTIONS.includes(category))throw new Error('Pilih kategori toko.');
 if(!V95_FIELD_SURVEY_ROAD_OPTIONS.includes(road))throw new Error('Pilih tipe jalan.');
 if(!V95_FIELD_SURVEY_LOCATION_OPTIONS.includes(location))throw new Error('Pilih lokasi.');
 if(!/^[0-9]{6}$/.test(number))throw new Error('Input angka harus tepat 6 digit. Angka 0 di depan tetap diperbolehkan.');
 if(problem&&!V95_FIELD_SURVEY_PROBLEM_OPTIONS.includes(problem))throw new Error('Pilihan Toko Bermasalah tidak valid.');
 if(!date)throw new Error('Tanggal survey tidak valid.');
 return {
  customer_code:v95FieldSelectedCustomer.customer_code,survey_date:date,
  store_category:category,road_type:road,location_type:location,number_code:number,
  store_problem_reason:problem||null,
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
  const record={owner_id:v95DataOwnerId(),...data,updated_at:new Date().toISOString()};
  const {error}=await v95Client.from('customer_survey_entries').upsert(record,{onConflict:'owner_id,customer_code,survey_date'});
  if(error)throw new Error('Penyimpanan data survey gagal: '+error.message);
  const gpsNote=data.survey_lat!==null?`; GPS: ${data.survey_lat},${data.survey_lon}`:'';
  const problemNote=data.store_problem_reason?`; Toko bermasalah: ${data.store_problem_reason}`:'';
  const note=`Kategori toko: ${data.store_category}; Tipe jalan: ${data.road_type}; Lokasi: ${data.location_type}; Angka: ${data.number_code}${problemNote}${gpsNote}`;
  v95FieldRememberLastUsedValues();
  await v95UpsertSurveyRecord(data.customer_code,data.survey_date,'Input Survey Android',note,'');
  v95FieldSavedSignature=v95FieldSurveySignature();
  v95FieldSetPhotoCardsEnabled(true);
  v95FieldSetStatus(`Survey tersimpan di Supabase · ${v95DateDisplay(data.survey_date)}. Foto dapat diunggah sekarang.`);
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
   <input class="v95-field-photo-input" type="file" accept="image/*" capture="environment" id="v95FieldFile_${cat}_camera" data-v95-field-file="${cat}" data-v95-field-type="${type}" data-v95-field-source="camera">
   <input class="v95-field-photo-input" type="file" accept="image/*" id="v95FieldFile_${cat}_gallery" data-v95-field-file="${cat}" data-v95-field-type="${type}" data-v95-field-source="gallery">
   <div class="v95-field-photo-actions">
    <button type="button" class="primary v95-field-upload" data-v95-field-photo-trigger="${cat}" data-v95-field-source="camera" disabled>📷 Kamera</button>
    <button type="button" class="v95-field-upload" data-v95-field-photo-trigger="${cat}" data-v95-field-source="gallery" disabled>▣ Galeri</button>
   </div>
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
 el('v95FieldFilterDepo').addEventListener('change',v95FieldOnDepoChange);
 el('v95FieldFilterKecamatan').addEventListener('change',v95FieldOnKecamatanChange);
 el('v95FieldFilterKelurahan').addEventListener('change',()=>v95FieldRenderCustomerResults(el('v95FieldSurveySearch').value));
 el('v95FieldSurveyStatusFilter').addEventListener('change',async()=>{
  if(!v95FieldSurveyStatusLoaded){
   const wanted=el('v95FieldSurveyStatusFilter').value;
   const ok=await v95FieldLoadSurveyStatusMap(true);
   if(!ok){el('v95FieldSurveyStatusFilter').value='all';v95FieldRenderCustomerResults(el('v95FieldSurveySearch').value);alert('Tanggal terakhir survey belum berhasil dimuat. Periksa koneksi Supabase, lalu klik Perbarui daftar.');return;}
   el('v95FieldSurveyStatusFilter').value=wanted;
  }
  v95FieldRenderCustomerResults(el('v95FieldSurveySearch').value);
 });
 el('v95FieldToggleMap').addEventListener('click',v95FieldToggleMap);
 el('v95FieldUseGpsForNearby').addEventListener('click',()=>v95FieldCaptureGps('nearby'));
 el('v95FieldCaptureSurveyGps').addEventListener('click',()=>v95FieldCaptureGps('survey'));
 el('v95FieldSurveyCustomerResults').addEventListener('click',e=>{
  const b=e.target.closest('[data-v95-field-customer]');if(b)v95FieldChooseCustomer(b.dataset.v95FieldCustomer).catch(err=>alert(err.message));
 });
 el('v95FieldSurveyRefreshCustomers').addEventListener('click',()=>{v95FieldRefreshCustomers().catch(e=>alert(e.message));v95FieldLoadSurveyStatusMap(true).catch(e=>console.warn(e));v95ScheduleBackgroundSync(50,'survey-refresh');});
 el('v95FieldSurveySave').addEventListener('click',()=>v95FieldSaveSurvey());
 ['v95FieldStoreCategory','v95FieldRoadType','v95FieldLocation','v95FieldNumberCode','v95FieldSurveyDate','v95FieldProblemReason'].forEach(id=>{
  el(id).addEventListener('input',()=>{v95FieldRememberLastUsedValues();v95FieldUpdateFormDirty();});
  el(id).addEventListener('change',()=>{v95FieldRememberLastUsedValues();v95FieldUpdateFormDirty();});
 });
 el('v95FieldSurveyDate').addEventListener('change',()=>{if(v95FieldSelectedCustomer)v95FieldLoadTodayEntry();});
 el('v95FieldNumberCode').addEventListener('input',e=>{e.target.value=e.target.value.replace(/[^0-9]/g,'').slice(0,6);});
 const cards=el('v95FieldSurveyPhotoCards');
 cards.addEventListener('click',e=>{
  const b=e.target.closest('[data-v95-field-photo-trigger]');if(!b)return;
  if(!v95FieldSelectedCustomer)return;
  if(v95FieldSavedSignature!==v95FieldSurveySignature())return alert('Simpan data survey terlebih dahulu.');
  const cat=b.dataset.v95FieldPhotoTrigger,source=b.dataset.v95FieldSource||'gallery',input=el(`v95FieldFile_${cat}_${source}`),state=el('v95FieldPhotoState_'+cat);
  if(!input)return;
  if(v95GoogleTokenIsValid()){input.click();return;}
  if(state)state.textContent='Meminta izin Google Drive…';
  v95RequestGoogleTokenFromGesture().then(()=>{
   if(state)state.textContent='Izin siap. Tekan tombol Kamera atau Galeri yang dipilih tadi.';
   v95FieldRenderPhotos().catch(()=>{});
  }).catch(err=>{
   if(state)state.textContent='Izin gagal: '+(err.message||err);
   alert('Google Drive belum mendapat izin: '+(err.message||err));
  });
 });
 cards.addEventListener('change',async e=>{
  const input=e.target.closest('[data-v95-field-file]');if(!input||!input.files?.[0])return;
  const cat=input.dataset.v95FieldFile,type=input.dataset.v95FieldType;
  const buttons=cards.querySelectorAll(`[data-v95-field-photo-trigger="${cat}"]`),state=el('v95FieldPhotoState_'+cat);
  buttons.forEach(b=>b.disabled=true);if(state)state.textContent='Mengunggah…';
  try{
   if(type==='STORE')await v95UploadPhoto(v95FieldSelectedCustomer.customer_code,'STORE',cat,input.files[0]);
   else await v95UploadIdentityPhoto(v95FieldSelectedCustomer.customer_code,cat,input.files[0]);
   if(state)state.textContent='Upload berhasil.';
   await v95FieldRenderPhotos();
   toast(`Foto ${cat} berhasil diunggah dan terhubung ke Data Customer.`);
  }catch(err){
   if(state)state.textContent='Gagal: '+(err.message||err);
   alert(`Upload ${cat} gagal: `+(err.message||err));
  }finally{buttons.forEach(b=>b.disabled=false);input.value='';}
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
  el('v95SurveyRefreshDates').addEventListener('click',()=>v95SurveyRefreshDates(true).catch(e=>alert('Gagal memuat tanggal survey: '+(e.message||e))));
  el('v95SurveyIndexLegacyDriveBtn')?.addEventListener('click',()=>v95SurveyIndexLegacyDrivePhotos().catch(e=>console.error('Indeks foto lama:',e)));
  el('v95SurveyChooseLegacyDriveFolder')?.addEventListener('click',async()=>{
    try{await v95RequestGoogleTokenFromGesture();await v95ChooseDriveFolder('STORE');}
    catch(e){const status=el('v95SurveyIndexLegacyDriveStatus');if(status)status.textContent='Gagal memilih folder: '+(e.message||e);alert('Gagal memilih folder Google Drive: '+(e.message||e));}
  });
  el('v95SurveyExportDate').addEventListener('change',()=>v95SurveyPreviewExport().catch(e=>alert(e.message)));
  el('v95SurveyExportPreview').addEventListener('click',e=>{
    const edit=e.target.closest('[data-v95-survey-edit]'),del=e.target.closest('[data-v95-survey-delete]');
    if(edit){v95SurveyOpenEntryEditor(edit.dataset.v95SurveyEdit);return;}
    if(del)v95SurveyDeleteRow(del.dataset.v95SurveyDelete).catch(err=>alert('Hapus data gagal: '+(err.message||err)));
  });
  el('v95SurveyExportZip').addEventListener('click',()=>v95SurveyExportZip().catch(e=>alert('Export ZIP gagal: '+e.message)));
}

// Bulk import structured Input Survey from Excel/CSV.
let v95BulkSurveyWorkbook=null,v95BulkSurveyMatrix=[],v95BulkSurveyHeaderIndex=0,v95BulkSurveyFileName='';
let v95BulkSurveyLastPreview=[];
const V95_BULK_SURVEY_COLS=[
  ['code','Kode Customer',true],['date','Tanggal Survey',true],['category','Kategori Toko',true],
  ['road','Tipe Jalan',true],['location','Lokasi',true],['number','Input Angka (6 digit)',true],['problem','Toko Bermasalah',false]
];
function v95BulkSurveyReadRows(sheetName){
  if(!v95BulkSurveyWorkbook)return[];
  const ws=v95BulkSurveyWorkbook.Sheets[sheetName||v95BulkSurveyWorkbook.SheetNames[0]];
  return ws?XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:false}):[];
}
function v95BulkSurveyHeaderKind(value){
  const h=v95SurveyNormalizeHeader(value);
  if(v95SurveyGuessCodeHeader(value))return'code';
  if(v95SurveyGuessDateHeader(value))return'date';
  if(['kategori toko','kategori','store category','store_category'].includes(h)||/kategori.*toko/.test(h))return'category';
  if(['tipe jalan','jenis jalan','road type','road_type'].includes(h)||/(tipe|jenis).*jalan/.test(h))return'road';
  if(['lokasi','lokasi toko','location','location type','location_type'].includes(h)||/^lokasi/.test(h))return'location';
  if(['input angka','angka','input angka 6 digit','nomor angka','number code','number_code','kode angka'].includes(h)||/(input|kode|nomor).*angka/.test(h))return'number';
  if(['toko bermasalah','masalah toko','alasan masalah','problem reason','store problem reason','store_problem_reason'].includes(h)||/(toko|store).*(masalah|problem)/.test(h))return'problem';
  return'';
}
function v95BulkSurveyDetectHeader(){
  let best={index:0,score:-1};
  for(let i=0;i<Math.min(30,v95BulkSurveyMatrix.length);i++){
    const kinds=new Set((v95BulkSurveyMatrix[i]||[]).map(v95BulkSurveyHeaderKind).filter(Boolean));
    const score=['code','date','category','road','location','number'].filter(k=>kinds.has(k)).length*2+(kinds.has('problem')?1:0);
    if(score>best.score)best={index:i,score};
    if(score>=12)break;
  }
  return best.index;
}
function v95BulkSurveyBuildOptions(){
  const headers=v95BulkSurveyMatrix[v95BulkSurveyHeaderIndex]||[];
  const guessed={};headers.forEach((h,i)=>{const k=v95BulkSurveyHeaderKind(h);if(k&&guessed[k]===undefined)guessed[k]=i;});
  for(const [key,label,required] of V95_BULK_SURVEY_COLS){
    const el=document.getElementById('v95BulkSurvey'+key[0].toUpperCase()+key.slice(1)+'Col');if(!el)continue;
    el.innerHTML=(required?'<option value="">Pilih kolom</option>':'<option value="">Tidak ada / kosong</option>')+
      headers.map((h,i)=>`<option value="${i}">${v95Esc(String(h||'Kolom '+(i+1)))}</option>`).join('');
    el.disabled=false;el.value=guessed[key]===undefined?'':String(guessed[key]);
  }
  v95BulkSurveyPreview();
}
function v95BulkSurveyCanonical(value,options){
  const raw=String(value??'').trim();if(!raw)return'';
  const norm=v95SurveyNormalizeHeader(raw);
  return options.find(x=>v95SurveyNormalizeHeader(x)===norm)||'';
}
function v95BulkSurveyNormalizeRoad(value){
  const n=v95SurveyNormalizeHeader(value);
  if(['jalan kaki jalan motor','jalan kaki','jalan motor','kaki motor'].includes(n))return'Jalan Kaki/Jalan Motor';
  if(['1 mobil','satu mobil','mobil 1'].includes(n))return'1 Mobil';
  if(['2 mobil','dua mobil','mobil 2'].includes(n))return'2 Mobil';
  return v95BulkSurveyCanonical(value,V95_FIELD_SURVEY_ROAD_OPTIONS);
}
function v95BulkSurveyNormalizeNumber(value){
  let s=String(value??'').trim();if(!s)return'';
  if(/^\d+\.0+$/.test(s))s=s.replace(/\.0+$/,'');
  if(!/^\d+$/.test(s))return'';
  if(s.length>6)return'';
  return s.padStart(6,'0');
}
function v95BulkSurveyMapping(){
  const get=k=>{const el=document.getElementById('v95BulkSurvey'+k[0].toUpperCase()+k.slice(1)+'Col');return el&&el.value!==''?Number(el.value):-1;};
  return Object.fromEntries(V95_BULK_SURVEY_COLS.map(([key])=>[key,get(key)]));
}
function v95BulkSurveyEvaluate(){
  const map=v95BulkSurveyMapping(),required=V95_BULK_SURVEY_COLS.filter(x=>x[2]).map(x=>x[0]);
  const missing=required.filter(k=>map[k]<0);
  if(missing.length)return{records:[],stats:{empty:0,invalid:0,unknown:0,duplicate:0,padded:0},missing};
  const known=new Set(rows('SELECT customer_code FROM customers').map(x=>String(x.customer_code||'').trim()));
  const out=new Map();const stats={empty:0,invalid:0,unknown:0,duplicate:0,padded:0};
  for(let i=v95BulkSurveyHeaderIndex+1;i<v95BulkSurveyMatrix.length;i++){
    const row=v95BulkSurveyMatrix[i]||[];if(!row.some(v=>String(v??'').trim())){stats.empty++;continue;}
    const code=v95SurveyExtractCode(row[map.code]);const date=v95SurveyParseDate(row[map.date]);
    if(!code||!date){stats.invalid++;continue;}
    if(!known.has(code)){stats.unknown++;continue;}
    const category=v95BulkSurveyCanonical(row[map.category],V95_FIELD_SURVEY_CATEGORY_OPTIONS);
    const road=v95BulkSurveyNormalizeRoad(row[map.road]);
    const location=v95BulkSurveyCanonical(row[map.location],V95_FIELD_SURVEY_LOCATION_OPTIONS);
    const rawNumber=String(row[map.number]??'').trim();const number=v95BulkSurveyNormalizeNumber(row[map.number]);
    const problemRaw=map.problem>=0?String(row[map.problem]??'').trim():'';
    let problem='';
    if(problemRaw&&!['tidak ada','tidak ada tidak bermasalah','tidak bermasalah','-','—'].includes(v95SurveyNormalizeHeader(problemRaw))){
      problem=v95BulkSurveyCanonical(problemRaw,V95_FIELD_SURVEY_PROBLEM_OPTIONS);
      if(!problem){stats.invalid++;continue;}
    }
    if(!category||!road||!location||!number){stats.invalid++;continue;}
    if(number!==rawNumber.replace(/\.0+$/,''))stats.padded++;
    const key=code+'|'+date;
    if(out.has(key))stats.duplicate++;
    out.set(key,{owner_id:v95DataOwnerId(),customer_code:code,survey_date:date,store_category:category,road_type:road,location_type:location,number_code:number,store_problem_reason:problem||null,updated_at:new Date().toISOString()});
  }
  return{records:[...out.values()],stats,missing:[]};
}
function v95BulkSurveyPreview(){
  const host=document.getElementById('v95BulkSurveyPreview'),button=document.getElementById('v95BulkSurveyImportBtn');if(!host)return;
  if(!v95BulkSurveyMatrix.length){host.textContent='Pilih file Excel untuk membaca sheet dan memetakan kolom.';if(button)button.disabled=true;return;}
  const result=v95BulkSurveyEvaluate();const {records,stats,missing}=result;
  if(missing.length){host.innerHTML='Pilih kolom wajib: '+missing.map(k=>v95Esc(V95_BULK_SURVEY_COLS.find(x=>x[0]===k)?.[1]||k)).join(', ');if(button)button.disabled=true;return;}
  v95BulkSurveyLastPreview=records;
  const samples=records.slice(0,6);
  host.innerHTML=`Header baris ${v95BulkSurveyHeaderIndex+1} · <b>${v95FormatNumber(records.length)}</b> baris valid unik. Kosong: ${v95FormatNumber(stats.empty)} · tidak valid: ${v95FormatNumber(stats.invalid)} · kode tidak ditemukan: ${v95FormatNumber(stats.unknown)} · duplikat dalam Excel: ${v95FormatNumber(stats.duplicate)} · angka dipulihkan menjadi 6 digit: ${v95FormatNumber(stats.padded)}.`+
    `<div class="tablewrap" style="margin-top:8px"><table><thead><tr><th>Customer</th><th>Tanggal</th><th>Kategori</th><th>Tipe Jalan</th><th>Lokasi</th><th>Angka</th><th>Toko Bermasalah</th></tr></thead><tbody>${samples.map(x=>`<tr><td>${v95Esc(x.customer_code)}</td><td>${v95Esc(v95DateDisplay(x.survey_date))}</td><td>${v95Esc(x.store_category)}</td><td>${v95Esc(x.road_type)}</td><td>${v95Esc(x.location_type)}</td><td>${v95Esc(x.number_code)}</td><td>${v95Esc(x.store_problem_reason||'—')}</td></tr>`).join('')}</tbody></table></div>`+
    `<small class="hint">Import akan memperbarui hasil untuk kombinasi customer + tanggal yang sama. Baris yang tidak valid atau customer tidak ditemukan tidak akan diimport.</small>`;
  if(button)button.disabled=!records.length;
}
async function v95BulkSurveyOnFile(file){
  if(!file)return;
  if(!window.XLSX)throw new Error('Library Excel belum siap. Periksa koneksi internet dan muat ulang halaman.');
  v95BulkSurveyFileName=file.name;
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  v95BulkSurveyWorkbook=['xlsx','xls'].includes(ext)
    ?XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false,raw:false})
    :XLSX.read(await file.text(),{type:'string',raw:false});
  const sheet=document.getElementById('v95BulkSurveySheet');
  sheet.innerHTML=v95BulkSurveyWorkbook.SheetNames.map(n=>`<option value="${v95Esc(n)}">${v95Esc(n)}</option>`).join('');sheet.disabled=false;
  v95BulkSurveyMatrix=v95BulkSurveyReadRows(sheet.value);v95BulkSurveyHeaderIndex=v95BulkSurveyDetectHeader();
  const header=document.getElementById('v95BulkSurveyHeader');
  header.innerHTML=v95BulkSurveyMatrix.slice(0,30).map((r,i)=>`<option value="${i}">Baris ${i+1}</option>`).join('');header.disabled=false;header.value=String(v95BulkSurveyHeaderIndex);
  v95BulkSurveyBuildOptions();
}
async function v95BulkSurveyImport(){
  if(!v95CloudReady||!v95Client||!v95Session)throw new Error('Login Supabase terlebih dahulu.');
  const result=v95BulkSurveyEvaluate();if(result.missing.length)throw new Error('Pilih seluruh kolom wajib terlebih dahulu.');
  const records=result.records;if(!records.length)throw new Error('Tidak ada baris survey valid untuk diimport.');
  const button=document.getElementById('v95BulkSurveyImportBtn'),status=document.getElementById('v95BulkSurveyResult');
  if(!confirm(`Import ${records.length.toLocaleString('id-ID')} hasil survey dari ${v95BulkSurveyFileName}?\n\nJika customer dan tanggal yang sama sudah ada, data Input Survey akan diperbarui. Foto dan data customer tidak diubah.`))return;
  button.disabled=true;button.textContent='Mengimport…';let saved=0,historySaved=0;
  try{
    for(let i=0;i<records.length;i+=100){
      const batch=records.slice(i,i+100);
      const {error}=await v95Client.from('customer_survey_entries').upsert(batch,{onConflict:'owner_id,customer_code,survey_date'});
      if(error)throw new Error(`Gagal menyimpan hasil survey pada batch ${Math.floor(i/100)+1}: ${error.message}`);
      saved+=batch.length;
      if(status)status.textContent=`Menyimpan hasil Input Survey… ${v95FormatNumber(saved)} / ${v95FormatNumber(records.length)}.`;
    }
    // Maintain survey-date history so dates and the Survey Langganan export list stay in sync.
    const historyRows=records.map(r=>({
      owner_id:r.owner_id,customer_code:r.customer_code,survey_date:r.survey_date,
      survey_source:'Import Excel',source_file:v95BulkSurveyFileName,
      notes:`Kategori toko: ${r.store_category}; Tipe jalan: ${r.road_type}; Lokasi: ${r.location_type}; Angka: ${r.number_code}${r.store_problem_reason?'; Toko bermasalah: '+r.store_problem_reason:''}`,
      updated_at:new Date().toISOString()
    }));
    for(let i=0;i<historyRows.length;i+=100){
      const batch=historyRows.slice(i,i+100);
      const {error}=await v95Client.from('customer_survey_history').upsert(batch,{onConflict:'owner_id,customer_code,survey_date'});
      if(error)throw new Error(`Hasil Input Survey sudah tersimpan, tetapi riwayat tanggal gagal pada batch ${Math.floor(i/100)+1}: ${error.message}`);
      historySaved+=batch.length;
    }
    const s=result.stats;
    if(status)status.textContent=`Import selesai. Hasil survey: ${v95FormatNumber(saved)}; tanggal riwayat: ${v95FormatNumber(historySaved)}; baris kosong: ${v95FormatNumber(s.empty)}; tidak valid: ${v95FormatNumber(s.invalid)}; customer tidak ditemukan: ${v95FormatNumber(s.unknown)}; duplikat Excel digabung: ${v95FormatNumber(s.duplicate)}; angka dipulihkan 6 digit: ${v95FormatNumber(s.padded)}.`;
    await v95FieldLoadSurveyStatusMap(true).catch(e=>console.warn('Refresh status survey:',e));
    await v95SurveyRefreshDates();v95DashboardCache.at=0;dashboard();
    toast(`Import hasil survey selesai: ${v95FormatNumber(saved)} customer/tanggal.`);
  }catch(e){
    if(status)status.textContent='Import berhenti: '+(e.message||e);
    throw e;
  }finally{button.disabled=false;button.textContent='Import Hasil Survey';}
}
function v95BulkSurveyDownloadTemplate(){
  const data=[
    ['Kode Customer','Tanggal Survey','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)','Toko Bermasalah'],
    ['22000447','25/11/2026','Kelontong 300','2 Mobil','Pemukiman','011000',''],
    ['22081086','25/11/2026','Koperasi','Jalan Kaki/Jalan Motor','Pasar','010000','Tidak Potensi']
  ];
  const ws=XLSX.utils.aoa_to_sheet(data);ws['!cols']=[{wch:18},{wch:16},{wch:22},{wch:26},{wch:20},{wch:22},{wch:28}];
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Input Survey');XLSX.writeFile(wb,'Template_Import_Hasil_Survey_V95.xlsx');
}
function v95BindBulkSurveyImport(){
  const el=id=>document.getElementById(id);if(!el('v95BulkSurveyFile'))return;
  el('v95BulkSurveyFile').addEventListener('change',e=>{const file=e.target.files?.[0];if(file)v95BulkSurveyOnFile(file).catch(err=>{el('v95BulkSurveyPreview').textContent='Gagal membaca Excel: '+(err.message||err);});});
  el('v95BulkSurveySheet').addEventListener('change',()=>{v95BulkSurveyMatrix=v95BulkSurveyReadRows(el('v95BulkSurveySheet').value);v95BulkSurveyHeaderIndex=v95BulkSurveyDetectHeader();el('v95BulkSurveyHeader').value=String(v95BulkSurveyHeaderIndex);v95BulkSurveyBuildOptions();});
  el('v95BulkSurveyHeader').addEventListener('change',()=>{v95BulkSurveyHeaderIndex=Number(el('v95BulkSurveyHeader').value)||0;v95BulkSurveyBuildOptions();});
  V95_BULK_SURVEY_COLS.forEach(([key])=>el('v95BulkSurvey'+key[0].toUpperCase()+key.slice(1)+'Col').addEventListener('change',v95BulkSurveyPreview));
  el('v95BulkSurveyImportBtn').addEventListener('click',()=>v95BulkSurveyImport().catch(err=>alert('Import hasil survey gagal: '+(err.message||err))));
  el('v95BulkSurveyTemplateBtn').addEventListener('click',v95BulkSurveyDownloadTemplate);
  el('v95BulkSurveyClearBtn').addEventListener('click',()=>{
    el('v95BulkSurveyFile').value='';el('v95BulkSurveyPreview').textContent='Pilih file Excel untuk membaca sheet dan memetakan kolom.';el('v95BulkSurveyResult').textContent='';
    el('v95BulkSurveyImportBtn').disabled=true;v95BulkSurveyWorkbook=null;v95BulkSurveyMatrix=[];v95BulkSurveyLastPreview=[];
    ['Sheet','Header','CodeCol','DateCol','CategoryCol','RoadCol','LocationCol','NumberCol','ProblemCol'].forEach(x=>{const node=el('v95BulkSurvey'+x);if(node){node.innerHTML='<option value="">Pilih file dahulu</option>';node.disabled=true;}});
  });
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
v95BindBulkSurveyImport();
v95FieldBind();

init();



/* V95 Data Customer performance patch — progressive 100-row rendering.
   Keeps the existing SQLite + IndexedDB data model and the linked-area filter logic. */
(function v95InstallCustomerProgressive100(){
  if(window.__v95CustomerProgressive100Installed)return;
  window.__v95CustomerProgressive100Installed=true;
  window.__v95CustomerHasMore=false;
  window.__v95CustomerFiltersReady=false;
  window.__v95CustomerFilterInitPending=false;
  window.__v95CustomerIndexBuildQueued=false;
  pageSize=50;
  const sizeEl=document.getElementById('pageSize');
  if(sizeEl)sizeEl.value='50';

  function activeFilterLabels(){
    return ['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus']
      .filter(id=>document.getElementById(id)?.value)
      .map(id=>document.getElementById(id).selectedOptions?.[0]?.text||'')
      .filter(Boolean);
  }

  // Render only the requested page plus one look-ahead row; do not run three
  // full COUNT/DISTINCT queries or a full-table window aggregate on page open.
  function v95LoadCustomersFast(){
    if(!db)return;
    const host=document.getElementById('customerRows');
    const info=document.getElementById('customerInfo');
    const summary=document.getElementById('filterSummary');
    const prev=document.getElementById('prevPage');
    const next=document.getElementById('nextPage');
    try{
      const spec=customerWhere();
      const sql=`SELECT
        c.customer_code,c.customer_label,
        COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,
        COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,
        a.da_code,
        COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da,'') AS nama_da,
        COALESCE(NULLIF(trim(a.depo),''),s.depo,'') AS depo,
        COALESCE(NULLIF(trim(a.divisi),''),s.divisi,'') AS divisi,
        a.hp,a.minggu,c.gps
      FROM assignments a
      JOIN customers c ON c.customer_code=a.customer_code
      LEFT JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE
      ${spec.where}
      ORDER BY
        CASE upper(trim(COALESCE(NULLIF(trim(a.depo),''),s.depo,'')))
          WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,
        COALESCE(NULLIF(trim(a.depo),''),s.depo,'') COLLATE NOCASE,
        CASE upper(trim(COALESCE(NULLIF(trim(a.divisi),''),s.divisi,'')))
          WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,
        COALESCE(s.display_order,2147483647),a.da_code,
        CASE WHEN trim(COALESCE(a.hp,'')) GLOB '[0-9]*' THEN CAST(trim(a.hp) AS INTEGER) ELSE 999 END,
        a.hp,
        CASE WHEN trim(COALESCE(a.minggu,'')) GLOB '[0-9]*' THEN CAST(trim(a.minggu) AS INTEGER) ELSE 999 END,
        a.minggu,
        COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') COLLATE NOCASE,
        c.customer_code
      LIMIT ? OFFSET ?`;
      const got=rows(sql,[...spec.params,pageSize+1,page*pageSize]);
      window.__v95CustomerHasMore=got.length>pageSize;
      const visible=got.slice(0,pageSize);
      if(!visible.length){
        host.innerHTML='<tr><td colspan="11" class="muted">Tidak ada data sesuai filter.</td></tr>';
      }else{
        // Append in small DOM batches so the browser can paint between chunks.
        host.innerHTML='';
        const token=(window.__v95CustomerRenderToken||0)+1;
        window.__v95CustomerRenderToken=token;
        let offset=0;
        const appendChunk=()=>{
          if(token!==window.__v95CustomerRenderToken)return;
          const part=visible.slice(offset,offset+25);
          host.insertAdjacentHTML('beforeend',part.map(r=>`<tr>
            <td><a class="link" onclick="showCustomer('${esc(r.customer_code)}')">${esc(r.customer_code)}</a></td>
            <td>${esc(String(r.customer_label||'').replace(r.customer_code+'-',''))}</td>
            <td>${esc(v95CustomerDistrictDisplay(r.kecamatan))}</td><td>${esc(r.kelurahan)}</td>
            <td>${esc(r.da_code)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.depo)}</td>
            <td>${esc(r.divisi)}</td><td>${esc(r.hp)}</td><td>${esc(r.minggu)}</td>
            <td>${r.gps?`<a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.gps)}">Buka peta</a>`:'-'}</td>
          </tr>`).join(''));
          offset+=part.length;
          if(offset<visible.length)requestAnimationFrame(appendChunk);
        };
        requestAnimationFrame(appendChunk);
      }
      const start=visible.length?page*pageSize+1:0;
      const end=page*pageSize+visible.length;
      if(info)info.textContent=visible.length
        ?`Menampilkan ${start.toLocaleString('id-ID')}–${end.toLocaleString('id-ID')} · ${pageSize} baris per halaman${window.__v95CustomerHasMore?' · data berikutnya tersedia':''}`
        :'Tidak ada baris pada halaman ini.';
      const labels=activeFilterLabels();
      if(summary)summary.textContent=`Tampilan cepat · ${pageSize} baris per halaman${labels.length?' · '+labels.join(' · '):' · Tanpa filter'}${document.getElementById('q')?.value.trim()?' · kata: '+document.getElementById('q').value.trim():''}`;
      if(prev)prev.disabled=page===0;
      if(next)next.disabled=!window.__v95CustomerHasMore;
      lastCustomerQuery=JSON.stringify(spec);
    }catch(error){
      console.error('Data Customer progressive load:',error);
      if(host)host.innerHTML=`<tr><td colspan="11" style="color:#b42318">Gagal memuat Data Customer: ${esc(error.message||String(error))}</td></tr>`;
      if(info)info.textContent='Pemuatan data gagal.';
      if(summary)summary.textContent='Periksa Console jika masalah berlanjut.';
      if(prev)prev.disabled=true;if(next)next.disabled=true;
    }
  }
  window.loadCustomers=v95LoadCustomersFast;


})();


// V95 Data Customer Lite: never calculate Area Cover / regional dropdowns during page entry.
// Region options are built only when the relevant select receives focus and are cached.
(function v95InstallCustomerLazyRegionalFilters(){
  if (window.__v95CustomerLazyRegionalV1) return;
  window.__v95CustomerLazyRegionalV1 = true;

  const districtCache = new Map();
  const daCache = new Map();
  const byId = id => document.getElementById(id);
  const clean = v => String(v ?? '').trim();

  function customerState(){
    const values=id=>window.v95MultiFilterValues?window.v95MultiFilterValues(id):((clean(byId(id)?.value))?[clean(byId(id).value)]:[]);
    return {depo:values('fDepo'),divisi:values('fDiv'),team:values('fTeam'),da:values('fDA'),kecamatan:values('fKecamatan')};
  }
  function stateKey(state, fields){ return JSON.stringify(fields.map(k => state[k] || '')); }
  function setOptions(id, label, list, selected=[]){
    const el=byId(id);if(!el)return;
    const previous=window.v95MultiFilterValues?window.v95MultiFilterValues(id):((clean(el.value))?[clean(el.value)]:[]);
    const opts=[`<option value="">${esc(label)}</option>`];
    for(const row of list||[]){const v=String(row.v??'');if(v)opts.push(`<option value="${esc(v)}">${esc(row.label||v)}</option>`);}
    el.innerHTML=opts.join('');
    const offered=new Set((list||[]).map(x=>String(x.v??'')));
    const wanted=Array.isArray(selected)?selected:(selected?[String(selected)]:previous);
    const keep=(wanted.length?wanted:previous).filter(v=>offered.has(String(v)));
    if(window.v95SetMultiFilterValues)window.v95SetMultiFilterValues(id,keep,false);
    else el.value=keep[0]||'';
  }
  function keepOnlyPlaceholder(id, label, keepValue=false){
    const el=byId(id); if(!el) return;
    const previous=keepValue?el.value:'';
    const opts=[`<option value="">${esc(label)}</option>`];
    if(previous) opts.push(`<option value="${esc(previous)}">${esc(previous)}</option>`);
    el.innerHTML=opts.join('');
    el.value=previous;
    el.disabled=false;
  }
  function invalidateRegions(clearSelections=true){
    districtCache.clear(); daCache.clear();
    keepOnlyPlaceholder('fKecamatan','Semua Kecamatan',!clearSelections);
    if(clearSelections){
      const kec=byId('fKecamatan');
      if(kec)kec.value='';
    }
  }
  function addDistrict(map, raw){
    const label = typeof v95CustomerDistrictDisplay === 'function'
      ? v95CustomerDistrictDisplay(raw) : clean(raw);
    if(!label) return;
    const key = typeof v95NormCustomerDistrict === 'function'
      ? v95NormCustomerDistrict(label) : label.toUpperCase();
    if(!key) return;
    const codeMatch=label.match(/^(\d+)-/);
    const score=codeMatch ? (codeMatch[1].length===2?0:1) : 2;
    const old=map.get(key);
    if(!old || score<old.score) map.set(key,{v:label,label,score});
  }
  function assignmentScopeWhere(state, alias='a', includeDA=true){
    const clauses=[],params=[];
    for(const [key,col] of [['depo','depo'],['divisi','divisi'],['team','team'],...(includeDA?[['da','da_code']]:[])]){
      const selected=Array.isArray(state[key])?state[key]:(state[key]?[state[key]]:[]);
      if(selected.length){clauses.push(`upper(trim(COALESCE(${alias}.${col},''))) IN (${selected.map(()=>"upper(trim(?))").join(',')})`);params.push(...selected);}
    }
    return {sql:clauses.length?' AND '+clauses.join(' AND '):'',params};
  }
  function actualDistrictOptions(state){
    const map=new Map();
    const scope=assignmentScopeWhere(state,'a',true);
    const districtExpr="COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')";
    const rowsOut=rows(`SELECT DISTINCT ${districtExpr} v
      FROM customers c
      JOIN assignments a ON a.customer_code=c.customer_code
      WHERE ${districtExpr}<>''${scope.sql}
      ORDER BY v COLLATE NOCASE`,scope.params);
    for(const row of rowsOut)addDistrict(map,row.v);
    return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'id'));
  }
  function districtOptionsFor(state){
    const map=new Map();
    if((state.da||[]).length){
      // Read only selected DA/Depo Area Cover rows; do not aggregate the whole table.
      let coverRows=[];const depots=state.depo||[];
      if(depots.length){coverRows=rows(`SELECT depo,kecamatan1,kecamatan2,cover_ab2,cover_ab3,team_ot_ab2,team_ot_ab3,pilot_ab4 FROM area_cover WHERE upper(trim(COALESCE(depo,''))) IN (${depots.map(()=> 'upper(trim(?))').join(',')})`,depots);}
      else{coverRows=rows('SELECT depo,kecamatan1,kecamatan2,cover_ab2,cover_ab3,team_ot_ab2,team_ot_ab3,pilot_ab4 FROM area_cover');}
      const scope=assignmentScopeWhere({...state,da:[]},'a',false);
      const daRows=rows(`SELECT DISTINCT a.divisi,a.team FROM assignments a WHERE upper(trim(COALESCE(a.da_code,''))) IN (${state.da.map(()=> 'upper(trim(?))').join(',')})${scope.sql}`,[...state.da,...scope.params]);
      const fieldSet=new Set();
      if(daRows.length){
        for(const d of daRows){
          const cols=(typeof v95CustomerCoverFields==='function')
            ? v95CustomerCoverFields((state.divisi||[])[0]||d.divisi,(state.team||[])[0]||d.team)
            : ['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
          cols.forEach(x=>fieldSet.add(x));
        }
      }else{
        (typeof v95CustomerCoverFields==='function'
          ? v95CustomerCoverFields((state.divisi||[])[0],(state.team||[])[0])
          : ['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4']).forEach(x=>fieldSet.add(x));
      }
      const matched=coverRows.filter(r=>[...fieldSet].some(f=>
        typeof v95CustomerCoverCellHasDA==='function'
          ? state.da.some(da=>v95CustomerCoverCellHasDA(r[f],da))
          : state.da.some(da=>String(r[f]||'').split(/[,;\s]+/).includes(da))
      ));
      for(const r of matched){addDistrict(map,r.kecamatan1);addDistrict(map,r.kecamatan2);}
    }
    // No selected DA, or Area Cover has no matching mapping: use actual customer districts.
    if(!map.size) return actualDistrictOptions(state);
    return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'id'));
  }
  // DA filter references Master Sales directly. Do not aggregate hundreds of
  // thousands of customer assignments just to open the DA picker.
  function daOptionsFor(state){
    const clauses=[],params=[];
    for(const [key,col] of [['depo','depo'],['divisi','divisi'],['team','team']]){
      const selected=Array.isArray(state[key])?state[key]:(state[key]?[state[key]]:[]);
      if(selected.length){
        clauses.push(`upper(trim(COALESCE(s.${col},''))) IN (${selected.map(()=> 'upper(trim(?))').join(',')})`);
        params.push(...selected);
      }
    }
    const where=clauses.length?'WHERE '+clauses.join(' AND '):'';
    const list=rows(`SELECT s.da_code v,
        COALESCE(MAX(NULLIF(trim(s.nama_da),'')),'') nama_da,
        COALESCE(MIN(s.display_order),2147483647) ord
      FROM sales s
      ${where}${where?' AND':'WHERE'} s.da_code IS NOT NULL AND trim(s.da_code)<>''
      GROUP BY s.da_code
      ORDER BY ord,s.da_code`,params);
    return list.map(r=>({v:r.v,label:r.v+' — '+(r.nama_da||'')}));
  }

  function loadLazyOptions(id){
    if(!db)return;
    const state=customerState();
    if(id==='fKecamatan'){
      const key=stateKey(state,['depo','divisi','team','da']);
      let list=districtCache.get(key);
      if(!list){
        const el=byId(id); if(el)el.disabled=true;
        try{list=districtOptionsFor(state);districtCache.set(key,list);if(districtCache.size>24)districtCache.clear();}
        catch(err){console.warn('Filter Kecamatan:',err);list=[];}
        finally{if(el)el.disabled=false;}
      }
      setOptions('fKecamatan','Semua Kecamatan',list,state.kecamatan);
    }else if(id==='fDA' && (state.kecamatan||[]).length){
      const key=stateKey(state,['depo','divisi','team']);
      let list=daCache.get(key);
      if(!list){list=daOptionsFor(state);daCache.set(key,list);if(daCache.size>24)daCache.clear();}
      setOptions('fDA','Semua DA',list,state.da);
    }
  }

  const basicLoaded = new Set();
  function prepareCustomerFilterPlaceholders(){
    const labels={fDepo:'Semua Depo',fDiv:'Semua Divisi',fTeam:'Semua Tim',fDA:'Semua DA',fHp:'Semua Rute/HP',fMinggu:'Semua Pekan/Minggu'};
    for(const [id,label] of Object.entries(labels)){
      const el=byId(id);if(el&&!el.options.length)el.innerHTML=`<option value="">${esc(label)}</option>`;
    }
    const kel=byId('fKelurahan');if(kel){kel.value='';kel.disabled=true;kel.style.display='none';}
  }
  function loadBasicCustomerFilter(id){
    if(!db)return;
    const el=byId(id);if(!el)return;
    const state=customerState();
    if(id==='fDA'&&(state.kecamatan||[]).length){loadLazyOptions('fDA');basicLoaded.add(id);return;}
    if(basicLoaded.has(id)&&el.options.length>1)return;
    try{
      if(id==='fDepo'){
        fill('fDepo',"SELECT DISTINCT depo v FROM assignments WHERE depo IS NOT NULL AND trim(depo)<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,depo COLLATE NOCASE",'Semua Depo');
      }else if(id==='fDiv'){
        fill('fDiv',"SELECT DISTINCT divisi v FROM assignments WHERE divisi IS NOT NULL AND trim(divisi)<>'' ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,divisi",'Semua Divisi');
      }else if(id==='fTeam'){
        fill('fTeam',"SELECT DISTINCT team v FROM assignments WHERE team IS NOT NULL AND trim(team)<>'' ORDER BY team COLLATE NOCASE",'Semua Tim');
      }else if(id==='fHp'){
        fill('fHp',"SELECT DISTINCT hp v FROM assignments WHERE hp IS NOT NULL AND trim(hp)<>'' ORDER BY CAST(trim(hp) AS INTEGER),hp",'Semua Rute/HP');
      }else if(id==='fMinggu'){
        fill('fMinggu',"SELECT DISTINCT minggu v FROM assignments WHERE minggu IS NOT NULL AND trim(minggu)<>'' ORDER BY minggu",'Semua Pekan/Minggu');
      }else if(id==='fDA'){
        const list=daOptionsFor(state);
        setOptions('fDA','Semua DA',list,state.da);
      }
      basicLoaded.add(id);
    }catch(err){console.warn('Muat filter '+id+':',err);}
  }
  function refreshRouteFilters(){
    try{refreshRouteWeekFilters('fDepo','fDiv','fTeam','fDA','fHp','fMinggu');basicLoaded.add('fHp');basicLoaded.add('fMinggu');}
    catch(err){console.warn('Refresh filter rute/pekan:',err);}
  }
  function renderCustomerPage(){
    const title=byId('pageTitle'); if(title)title.textContent='Data Customer';
    document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id==='customers'));
    document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('active',x.dataset.page==='customers'));
    prepareCustomerFilterPlaceholders();
    // Do not display a loading label or run regional SQL just because the page opened.
    keepOnlyPlaceholder('fKecamatan','Semua Kecamatan',true);
    const hiddenKel=byId('fKelurahan');if(hiddenKel){hiddenKel.value='';hiddenKel.disabled=true;hiddenKel.style.display='none';}
    page=0;
    if(byId('pageSize')){pageSize=50;byId('pageSize').value='50';}
    if(typeof window.loadCustomers==='function')window.loadCustomers();
  }

  // Replace only the Data Customer entry path. Other V95 pages retain their previous handlers.
  const oldSetPage=window.setPage;
  if(typeof oldSetPage==='function'){
    window.setPage=function(p){
      if(p==='customers' && db){renderCustomerPage();return;}
      return oldSetPage.apply(this,arguments);
    };
  }

  // Cascade work happens only after a user changes a filter, never while opening the page.
  const selectIds=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus'];
  selectIds.forEach(id=>{
    const el=byId(id); if(!el)return;
    if(['fDepo','fDiv','fTeam','fDA','fHp','fMinggu'].includes(id))el.addEventListener('focus',()=>loadBasicCustomerFilter(id),true);
    if(id==='fKecamatan')el.addEventListener('focus',()=>loadLazyOptions('fKecamatan'),true);
    el.addEventListener('change',e=>{
      e.stopImmediatePropagation();
      page=0;
      const stateBefore=customerState();
      if(['fDepo','fDiv','fTeam'].includes(id)){
        try{refreshScopedFilters('fDepo','fDiv','fTeam','fDA','assignments');basicLoaded.add('fDiv');basicLoaded.add('fTeam');basicLoaded.add('fDA');}catch(err){console.warn('Refresh filter dasar:',err);}
        invalidateRegions(true);
        refreshRouteFilters();
      }else if(id==='fDA'){
        invalidateRegions(true);
        refreshRouteFilters();
      }else if(id==='fKecamatan'){
        if((stateBefore.kecamatan||[]).length){
          const key=stateKey(stateBefore,['depo','divisi','team','kecamatan']);
          try{
            const list=daOptionsFor(stateBefore);daCache.set(key,list);
            setOptions('fDA','Semua DA',list,stateBefore.da);
          }catch(err){console.warn('Filter DA mengikuti kecamatan:',err);}
        }else{daCache.clear();}
      }else if(id==='fHp'){
        refreshRouteFilters();
      }
      if(typeof window.loadCustomers==='function')window.loadCustomers();
    },true);
  });

  const reset=byId('resetFilters');
  if(reset)reset.onclick=()=>{
    ['q','fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus'].forEach(id=>{const el=byId(id);if(el)el.value='';});
    const hiddenKel=byId('fKelurahan');if(hiddenKel)hiddenKel.value='';
    basicLoaded.clear();
    for(const [id,label] of Object.entries({fDepo:'Semua Depo',fDiv:'Semua Divisi',fTeam:'Semua Tim',fDA:'Semua DA',fHp:'Semua Rute/HP',fMinggu:'Semua Pekan/Minggu'})){const el=byId(id);if(el)el.innerHTML=`<option value="">${esc(label)}</option>`;}
    invalidateRegions(true);
    page=0;
    if(typeof window.loadCustomers==='function')window.loadCustomers();
    toast('Semua filter telah direset');
  };
  const prev=byId('prevPage'),next=byId('nextPage'),size=byId('pageSize');
  if(prev)prev.onclick=()=>{page=Math.max(0,page-1);if(typeof window.loadCustomers==='function')window.loadCustomers();};
  if(next)next.onclick=()=>{if(window.__v95CustomerHasMore){page++;if(typeof window.loadCustomers==='function')window.loadCustomers();}};
  if(size)size.onchange=()=>{pageSize=Math.max(25,Math.min(200,Number(size.value)||50));page=0;if(typeof window.loadCustomers==='function')window.loadCustomers();};

  // Expose a manual invalidation hook for any V95 action that changes assignments/area cover.
  window.v95InvalidateCustomerRegionCache=()=>{invalidateRegions(true);basicLoaded.clear();};
})();


/* V95 dedicated KTP/NPWP update tool.
   Uses the same customer_photos metadata, v95UploadIdentityPhoto() uploader,
   and Google Drive Foto Toko folder as the existing customer photo workflow. */
(function v95InstallKtpUpdateTool(){
  if(window.__v95KtpUpdateToolInstalled)return;
  window.__v95KtpUpdateToolInstalled=true;
  let selected=null,searchTimer=null,objectUrls=[];
  const byId=id=>document.getElementById(id);
  const escText=value=>typeof v95Esc==='function'?v95Esc(value):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cleanLabel=(row)=>{
    const code=String(row?.customer_code||'').trim();
    let label=String(row?.customer_label||code).trim();
    if(code)label=label.replace(new RegExp('^'+code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[-\\s]*','i'),'').trim();
    return label||code;
  };
  function setInfo(message,isError=false){const el=byId('v95KtpUpdateStatus');if(el){el.textContent=message||'';el.style.color=isError?'var(--danger,#b42318)':'var(--muted)';}}
  function clearUrls(){for(const u of objectUrls){try{URL.revokeObjectURL(u)}catch(_){}}objectUrls=[];}
  function searchCustomers(query){
    const host=byId('v95KtpUpdateResults'),info=byId('v95KtpUpdateSearchInfo');
    if(!host||!info)return;
    const q=String(query||'').trim();
    if(!db||!v95CloudReady){host.innerHTML='';info.textContent='Database belum siap. Login dan tunggu sinkronisasi lokal selesai.';return;}
    if(q.length<2){host.innerHTML='';info.textContent='Masukkan minimal 2 karakter untuk mencari seluruh master customer.';return;}
    try{
      const like='%'+q+'%',prefix=q+'%';
      const found=rows(`SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat
        FROM customers
        WHERE upper(customer_code) LIKE upper(?)
          OR upper(customer_label) LIKE upper(?)
          OR upper(COALESCE(alamat,'')) LIKE upper(?)
        ORDER BY CASE WHEN upper(trim(customer_code))=upper(trim(?)) THEN 0
          WHEN upper(customer_code) LIKE upper(?) THEN 1
          WHEN upper(customer_label) LIKE upper(?) THEN 2 ELSE 3 END,
          customer_label COLLATE NOCASE,customer_code
        LIMIT 30`,[like,like,like,q,prefix,prefix]);
      if(!found.length){host.innerHTML='<div class="notice" style="grid-column:1/-1">Customer tidak ditemukan. Periksa kembali kode atau nama toko.</div>';info.textContent='0 customer ditemukan.';return;}
      host.innerHTML=found.map(row=>`<button type="button" class="v95-ktp-customer-result" data-v95-ktp-customer="${escText(row.customer_code)}">
        <b>${escText(row.customer_code)} — ${escText(cleanLabel(row))}</b>
        <small>${escText(row.status_customer||'Status tidak tersedia')}${row.kecamatan?' · '+escText(row.kecamatan):''}${row.kelurahan?' · '+escText(row.kelurahan):''}</small>
      </button>`).join('');
      info.textContent=`Menampilkan ${found.length} hasil teratas (maksimal 30). Pilih customer yang benar.`;
    }catch(err){host.innerHTML=`<div class="notice" style="grid-column:1/-1">Pencarian gagal: ${escText(err.message||err)}</div>`;info.textContent='Gagal mencari customer.';}
  }
  function cardMarkup(cat,title){
    return `<article class="v95-ktp-doc-card" data-v95-ktp-card="${cat}">
      <b>${title}</b>
      <div class="v95-ktp-doc-preview" id="v95KtpPreviewWrap_${cat}"><span id="v95KtpPreviewText_${cat}">Memuat status dokumen…</span><img id="v95KtpPreview_${cat}" alt="${title}" data-v95-ktp-preview="${cat}"></div>
      <div class="v95-ktp-doc-file" id="v95KtpFileName_${cat}">Belum diunggah</div>
      <input class="v95-ktp-doc-input" type="file" accept="image/*" capture="environment" id="v95KtpFile_${cat}_camera" data-v95-ktp-file="${cat}" data-v95-ktp-source="camera">
      <input class="v95-ktp-doc-input" type="file" accept="image/*" id="v95KtpFile_${cat}_gallery" data-v95-ktp-file="${cat}" data-v95-ktp-source="gallery">
      <div class="v95-ktp-doc-actions">
       <button type="button" class="primary" data-v95-ktp-trigger="${cat}" data-v95-ktp-trigger-source="camera">📷 Kamera</button>
       <button type="button" data-v95-ktp-trigger="${cat}" data-v95-ktp-trigger-source="gallery">▣ Galeri</button>
      </div>
      <span class="v95-ktp-doc-status" id="v95KtpDocStatus_${cat}" aria-live="polite"></span>
    </article>`;
  }
  async function loadDocs(){
    if(!selected||!v95Client||!v95Session||!v95CloudReady)return;
    const code=String(selected.customer_code);
    const cards=byId('v95KtpUpdateCards');if(!cards)return;
    clearUrls();
    cards.innerHTML=cardMarkup('KTP','Foto KTP')+cardMarkup('NPWP','Foto NPWP');
    setInfo('Memeriksa dokumen yang sudah tersimpan…');
    try{
      const {data,error}=await v95Client.from('customer_photos')
        .select('id,category,photo_type,drive_file_id,file_name,captured_at,is_latest')
        .eq('customer_code',code).eq('photo_type','IDENTITY')
        .in('category',['KTP','NPWP']).order('captured_at',{ascending:false});
      if(error)throw error;
      for(const cat of ['KTP','NPWP']){
        const list=(data||[]).filter(x=>x.category===cat);
        const latest=list.find(x=>x.is_latest)||list[0];
        const fileName=byId('v95KtpFileName_'+cat),text=byId('v95KtpPreviewText_'+cat),img=byId('v95KtpPreview_'+cat);
        if(!latest){if(fileName)fileName.textContent='Belum ada dokumen tersimpan';if(text)text.textContent='Belum ada foto '+cat;continue;}
        if(fileName)fileName.textContent=`${latest.file_name||'File tersimpan'} · ${typeof v95PhotoDate==='function'?v95PhotoDate(latest.captured_at):latest.captured_at||''}`;
        if(text)text.textContent='Dokumen sudah tersimpan. Tekan pratinjau untuk memuat foto.';
        const preview=byId('v95KtpPreviewWrap_'+cat);
        if(preview){preview.dataset.driveFileId=latest.drive_file_id||'';preview.dataset.fileName=latest.file_name||cat;preview.style.cursor='pointer';preview.title='Klik untuk melihat foto';}
      }
      setInfo('Dokumen tersambung ke Data Customer. File terbaru ditandai sebagai dokumen utama.');
    }catch(err){setInfo('Gagal membaca dokumen tersimpan: '+(err.message||err),true);}
  }
  async function selectCustomer(code){
    const row=rows('SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat FROM customers WHERE customer_code=?',[String(code)])[0];
    if(!row){setInfo('Data customer tidak ditemukan di database lokal.',true);return;}
    selected=row;
    const label=cleanLabel(row);
    byId('v95KtpUpdateCustomerName').textContent=`${row.customer_code} — ${label}`;
    byId('v95KtpUpdateCustomerMeta').textContent=[row.status_customer,row.kecamatan,row.kelurahan].filter(Boolean).join(' · ');
    byId('v95KtpUpdateSelected').hidden=false;
    byId('v95KtpUpdateResults').innerHTML='';
    byId('v95KtpUpdateSearchInfo').textContent='Customer terpilih. Unggah foto KTP dan/atau NPWP di bawah ini.';
    await loadDocs();
  }
  async function preview(cat){
    const wrap=byId('v95KtpPreviewWrap_'+cat),text=byId('v95KtpPreviewText_'+cat),img=byId('v95KtpPreview_'+cat);
    const id=wrap?.dataset.driveFileId,name=wrap?.dataset.fileName||cat;
    if(!id){if(text)text.textContent='Belum ada dokumen untuk ditampilkan.';return;}
    try{
      if(!v95GoogleTokenIsValid()){
        if(text)text.textContent='Meminta izin Google Drive…';
        await v95RequestGoogleTokenFromGesture();
      }
      if(text)text.textContent='Memuat foto dari Google Drive…';
      const blob=v95DriveBlobCache.get(id)||await v95DriveDownload(id);
      v95DriveBlobCache.set(id,blob);
      const url=URL.createObjectURL(blob);objectUrls.push(url);
      img.onload=()=>{img.style.display='block';if(text)text.style.display='none';};
      img.onerror=()=>{img.style.display='none';if(text){text.style.display='block';text.textContent='Pratinjau gagal ditampilkan.';}};
      img.src=url;
    }catch(err){if(text){text.style.display='block';text.textContent='Gagal memuat: '+(err.message||err);}}
  }
  function bind(){
    const root=byId('v95KtpUpdateTool');if(!root||root.dataset.bound)return;
    root.dataset.bound='1';
    const search=byId('v95KtpUpdateSearch');
    search?.addEventListener('input',e=>{
      clearTimeout(searchTimer);
      const q=e.target.value;
      searchTimer=setTimeout(()=>searchCustomers(q),180);
    });
    byId('v95KtpUpdateResults')?.addEventListener('click',e=>{
      const button=e.target.closest('[data-v95-ktp-customer]');if(!button)return;
      selectCustomer(button.dataset.v95KtpCustomer).catch(err=>setInfo(err.message||err,true));
    });
    byId('v95KtpUpdateChangeCustomer')?.addEventListener('click',()=>{
      selected=null;clearUrls();byId('v95KtpUpdateSelected').hidden=true;
      byId('v95KtpUpdateSearch').value='';byId('v95KtpUpdateResults').innerHTML='';
      byId('v95KtpUpdateSearch').focus();byId('v95KtpUpdateSearchInfo').textContent='Cari customer lain. Masukkan minimal 2 karakter.';
    });
    byId('v95KtpUpdateCards')?.addEventListener('click',e=>{
      const trigger=e.target.closest('[data-v95-ktp-trigger]');
      if(trigger){
        if(!selected)return;
        const cat=trigger.dataset.v95KtpTrigger,source=trigger.dataset.v95KtpTriggerSource||'gallery';
        const input=byId(`v95KtpFile_${cat}_${source}`),state=byId('v95KtpDocStatus_'+cat);
        if(!input)return;
        if(v95GoogleTokenIsValid()){input.click();return;}
        if(state)state.textContent='Meminta izin Google Drive…';
        v95RequestGoogleTokenFromGesture().then(()=>{if(state)state.textContent='Google Drive siap. Tekan tombol '+(source==='camera'?'Kamera':'Galeri')+' sekali lagi.';})
          .catch(err=>{if(state)state.textContent='Izin Google gagal: '+(err.message||err);alert('Google Drive belum mendapat izin: '+(err.message||err));});
        return;
      }
      const wrap=e.target.closest('[data-drive-file-id]');if(wrap){const cat=wrap.id.replace('v95KtpPreviewWrap_','');preview(cat).catch(()=>{});}
    });
    byId('v95KtpUpdateCards')?.addEventListener('change',async e=>{
      const input=e.target.closest('[data-v95-ktp-file]');if(!input||!input.files?.[0]||!selected)return;
      const code=String(selected.customer_code),cat=input.dataset.v95KtpFile;
      const buttons=root.querySelectorAll(`[data-v95-ktp-trigger="${cat}"]`),state=byId('v95KtpDocStatus_'+cat);
      buttons.forEach(x=>x.disabled=true);if(state)state.textContent='Mengompres dan mengunggah '+cat+' ke Google Drive…';
      try{
        const name=await v95UploadIdentityPhoto(code,cat,input.files[0]);
        if(state)state.textContent='Berhasil diperbarui: '+name;
        await loadDocs();
        setInfo(`${cat} berhasil diunggah. Dokumen sudah terhubung ke Data Customer ${code}.`);
        if(typeof toast==='function')toast(`${cat} berhasil diperbarui untuk ${code}.`);
      }catch(err){
        if(state)state.textContent='Gagal: '+(err.message||err);
        alert(`Upload ${cat} gagal: `+(err.message||err));
      }finally{buttons.forEach(x=>x.disabled=false);input.value='';}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();


/* V95 Tool Usulan Toko Bermasalah.
   Photo goes to a dedicated Drive folder and proposal details are recorded in
   customer_problem_proposals. Does not alter survey history or customer_photos. */
(function v95InstallProblemProposalTool(){
  // V3 must still initialize when an earlier V2 installer already ran.
  // The previous guard returned before exporting the search/select APIs used
  // by the standalone V3 listener, leaving the input permanently idle.
  if(window.__v95ProblemProposalToolInstalledV3 &&
     typeof window.CDS_V95ProblemProposalSearchV3==='function' &&
     typeof window.CDS_V95ProblemProposalSelectV3==='function')return;
  window.__v95ProblemProposalToolInstalledV3=true;
  const problemReasonOptions=Array.isArray(window.CDS_V95_PROBLEM_REASON_OPTIONS)?window.CDS_V95_PROBLEM_REASON_OPTIONS:["Tutup Permanen","Bangkrut","Alih Usaha","Toko Kecewa","Tidak Mau Update KTP","Tidak Potensi","Tidak Potensi Satu Divisi","Toko Kasus","Fiktif","Blacklist","LTT"];
  let selected=null,selectedFile=null,searchTimer=null,previewUrl='',searchSequence=0,proposalHistory=[],historyLoadError='',historyLoading=false,submitting=false,selectionSequence=0,historyPhotoUrls=[],proposalCategoryChoice='';
  const byId=id=>document.getElementById(id);
  const escText=value=>typeof v95Esc==='function'?v95Esc(value):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cleanLabel=row=>{
    const code=String(row?.customer_code||'').trim();
    let label=String(row?.customer_label||code).trim();
    if(code&&label.toLowerCase().startsWith(code.toLowerCase()))label=label.slice(code.length).replace(/^[-\\s]+/,'').trim();
    return label||code;
  };
  function setInfo(message,isError=false){const el=byId('v95ProblemSubmitStatus');if(el){el.textContent=message||'';el.style.color=isError?'var(--danger,#b42318)':'var(--muted)';}}
  const historyRules=window.CDS_V95_PROBLEM_PROPOSAL_HISTORY_RULES||{
    findDuplicate:function(list,da){const key=String(da||'').trim().toUpperCase();return (list||[]).find(x=>String(x.proposed_da_code||'').trim().toUpperCase()===key)||null;},
    syntheticCustomer:function(code,list){return {customer_code:code,customer_label:list&&list[0]&&list[0].customer_label||code,status_customer:'Pernah diusulkan',kecamatan:'',kelurahan:'',alamat:''};},
    previousDaCodes:function(list){return Array.from(new Set((list||[]).map(x=>String(x.proposed_da_code||'').trim()).filter(Boolean)));},
    prepareCustomerCategoryChoice:function(history,incoming,codes,choice){const list=Array.isArray(history)?history:[];const first=list.slice().sort((a,b)=>(Date.parse(a.created_at)||Infinity)-(Date.parse(b.created_at)||Infinity)).find(x=>String(x.problem_reason||'').trim());const firstCategory=String(first&&first.problem_reason||'').trim();const noPot=x=>['tidak potensi','tidak potensi satu divisi'].includes(String(x||'').trim().toLowerCase());const conflict=!!firstCategory&&!!incoming&&firstCategory!==incoming&&!(noPot(firstCategory)&&noPot(incoming));const all=new Set(list.map(x=>String(x.proposed_da_code||'').trim().toUpperCase()).filter(Boolean));(Array.isArray(codes)?codes:[codes]).forEach(x=>{if(String(x||'').trim())all.add(String(x).trim().toUpperCase());});const selected=conflict?(choice==='first'?firstCategory:choice==='new'?incoming:''):(firstCategory||incoming);let category=selected;if(noPot(category))category=all.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';return {firstCategory,incomingCategory:incoming,conflict,requiresChoice:conflict&&choice!=='first'&&choice!=='new',category,daCount:all.size,locked:false};}
  };
  function proposalOwnerId(){
    const value=typeof v95DataOwnerId==='function'?v95DataOwnerId():(v95Session&&v95Session.user?v95Session.user.id:'');
    return String(value||'').trim();
  }
  async function fetchProposalHistory(code){
    if(!v95Client||!v95Session)throw new Error('Sesi akun cloud belum siap untuk membaca riwayat usulan.');
    const customerCode=String(code||'').trim();
    if(!customerCode)throw new Error('Kode customer kosong; riwayat tidak dapat diperiksa.');
    /*
      The database's duplicate guard is for a customer + DA pair. Read every
      row for this customer that the current session is allowed to see, rather
      than filtering by owner_id and accidentally hiding an existing pair
      written under a previous owner scope. Row-level security still applies.
    */
    const history=[];let offset=0;
    for(;;){
      const result=await v95Client.from('customer_problem_proposals')
        .select('id,customer_code,customer_label,proposed_da_code,proposed_da_name,problem_reason,other_reason,created_at,updated_at,photo_drive_file_id,photo_file_name')
        .eq('customer_code',customerCode)
        .order('created_at',{ascending:false}).range(offset,offset+499);
      if(result.error)throw new Error(result.error.message||'Gagal membaca riwayat usulan customer.');
      const page=Array.isArray(result.data)?result.data:[];history.push(...page);offset+=page.length;
      if(page.length<500)break;
    }
    return history;
  }
  function prepareProposalCategory(history,incomingCategory,additionalDaCodes,choice){
    return historyRules.prepareCustomerCategoryChoice(history,incomingCategory,additionalDaCodes,choice);
  }
  function ensureProposalCategoryChoicePanel(){
    ensureProposalHistoryPanel();
    const historyPanel=byId('v95ProblemExistingHistory');
    if(!historyPanel)return null;
    let panel=byId('v95ProblemCategoryChoice');
    if(!panel){
      historyPanel.insertAdjacentHTML('afterend','<div id="v95ProblemCategoryChoice" aria-live="polite" hidden></div>');
      panel=byId('v95ProblemCategoryChoice');
    }
    if(panel&&!byId('v95ProblemCategoryChoiceStyle')){
      const style=document.createElement('style');style.id='v95ProblemCategoryChoiceStyle';
      style.textContent='#v95ProblemCategoryChoice{margin:8px 0 12px;padding:11px 13px;border:1px solid #f0c36d;background:#fffaf0;border-radius:9px;color:#7c4a03;font-size:12px}#v95ProblemCategoryChoice label{display:grid;gap:6px;font-weight:700}#v95ProblemCategoryChoice select{width:100%;margin-top:4px}#v95ProblemCategoryChoice small{display:block;margin-top:6px;color:#6b5a3c}';
      document.head.appendChild(style);
    }
    return panel;
  }
  function updateProposalCategoryFromHistory(){
    const select=byId('v95ProblemReason');
    if(!select)return null;
    const daCode=String(byId('v95ProblemDA')&&byId('v95ProblemDA').value||'').trim();
    const decision=prepareProposalCategory(proposalHistory,select.value,daCode?[daCode]:[],proposalCategoryChoice);
    const panel=ensureProposalCategoryChoicePanel();
    if(panel){
      if(decision.conflict){
        panel.hidden=false;
        panel.innerHTML='<b>Keterangan customer sebelumnya: '+escText(decision.firstCategory)+'.</b><label>Bagaimana menyamakan seluruh laporan customer ini?<select id="v95ProblemCategoryChoiceSelect"><option value="">Pilih cara penyelarasan…</option><option value="first">Gunakan keterangan pertama: '+escText(decision.firstCategory)+'</option><option value="new">Gunakan keterangan usulan baru: '+escText(decision.incomingCategory)+'</option></select></label><small>Pilihan ini akan diterapkan ke semua baris DA, termasuk riwayat yang sudah tersimpan.</small>';
        const choice=byId('v95ProblemCategoryChoiceSelect');if(choice)choice.value=proposalCategoryChoice;
      }else{
        panel.hidden=true;panel.innerHTML='';proposalCategoryChoice='';
      }
    }
    select.disabled=false;
    return decision;
  }
  function ensureProposalHistoryPanel(){
    const selectedPanel=byId('v95ProblemSelected');
    if(!selectedPanel||byId('v95ProblemExistingHistory'))return;
    const form=selectedPanel.querySelector('.v95-problem-form-grid');
    if(!form)return;
    form.insertAdjacentHTML('beforebegin','<div id="v95ProblemExistingHistory" class="v95-problem-existing-history" aria-live="polite"><b>Riwayat usulan customer</b><div class="v95-problem-history-content">Memeriksa riwayat usulan sebelumnya…</div></div>');
    if(!byId('v95ProblemExistingHistoryStyle')){
      const style=document.createElement('style');style.id='v95ProblemExistingHistoryStyle';
      style.textContent=[
        '#v95ProblemExistingHistory{margin:10px 0 14px;padding:11px 13px;border:1px solid #bfdbfe;background:#eff6ff;border-radius:10px;color:#1e3a8a;font-size:12px}',
        '#v95ProblemExistingHistory .v95-problem-history-content{margin-top:7px;display:grid;gap:6px}',
        '#v95ProblemExistingHistory .v95-problem-history-item{display:grid;grid-template-columns:minmax(110px,150px) minmax(0,1fr);gap:8px;padding:7px 8px;background:#fff;border:1px solid #dbeafe;border-radius:7px}',
        '#v95ProblemExistingHistory .v95-problem-history-da{font-weight:800;color:#1d4ed8}',
        '#v95ProblemExistingHistory .v95-problem-history-meta{color:#475569}',
        '#v95ProblemExistingHistory .v95-problem-history-empty{color:#475569}',
        '#v95ProblemExistingHistory .v95-problem-history-photo{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:7px}',
        '#v95ProblemExistingHistory .v95-problem-history-photo button{font-size:11px;padding:6px 9px}',
        '#v95ProblemExistingHistory .v95-problem-history-photo img{display:block;max-width:180px;max-height:150px;object-fit:contain;border:1px solid #dbeafe;border-radius:7px;background:#fff}',
        '#v95ProblemExistingHistory .v95-problem-history-photo img[hidden]{display:none}',
        '#v95ProblemExistingHistory .v95-problem-history-photo-status{font-size:11px;color:#475569}',
        '@media(max-width:600px){#v95ProblemExistingHistory .v95-problem-history-item{grid-template-columns:1fr}}'
      ].join('');
      document.head.appendChild(style);
    }
  }
  function renderProposalHistory(){
    ensureProposalHistoryPanel();
    const panel=byId('v95ProblemExistingHistory');
    const body=panel&&panel.querySelector('.v95-problem-history-content');
    if(!body)return;
    clearHistoryPhotoPreviews();
    if(historyLoading){body.textContent='Memeriksa riwayat usulan sebelumnya…';return;}
    if(historyLoadError){body.textContent='Riwayat belum dapat dibaca: '+historyLoadError+'. Pengiriman ditahan sampai pemeriksaan berhasil.';return;}
    if(!proposalHistory.length){body.innerHTML='<div class="v95-problem-history-empty">Belum ada riwayat usulan untuk customer ini.</div>';return;}
    const customerCode=String(selected&&selected.customer_code||'');
    body.innerHTML=proposalHistory.map(function(record,index){
      const date=record.created_at?new Date(record.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'Tanggal tidak tersedia';
      const photo=record.photo_drive_file_id
        ?'<div class="v95-problem-history-photo"><button type="button" data-v95-problem-history-photo data-customer-code="'+escText(customerCode)+'" data-file-id="'+escText(record.photo_drive_file_id)+'">Lihat Foto Usulan</button><img alt="Foto usulan customer '+escText(customerCode)+'" hidden><small class="v95-problem-history-photo-status">'+escText(record.photo_file_name||'Foto tersimpan di Google Drive')+'</small></div>'
        :'<small class="v95-problem-history-meta">Tidak ada foto pada usulan ini.</small>';
      return '<div class="v95-problem-history-item" data-history-index="'+index+'"><div><div class="v95-problem-history-da">DA '+escText(record.proposed_da_code||'—')+'</div><small class="v95-problem-history-meta">'+escText(date)+'</small></div><div><b>'+escText(record.problem_reason||'Tanpa keterangan')+'</b>'+
        (record.other_reason?'<div class="v95-problem-history-meta">'+escText(record.other_reason)+'</div>':'')+
        (record.proposed_da_name?'<small class="v95-problem-history-meta">'+escText(record.proposed_da_name)+'</small>':'')+photo+'</div></div>';
    }).join('')+'<div class="v95-problem-history-empty">Riwayat dan foto di atas hanya milik customer '+escText(customerCode)+'. Usulan dari DA berbeda tetap diperbolehkan. DA yang sudah pernah mengusulkan customer ini tidak dapat mengirim ulang.</div>';
    const canAutoPreview=typeof v95GoogleTokenIsValid==='function'&&v95GoogleTokenIsValid()&&typeof v95GoogleDriveReadScopeInSession==='function'&&v95GoogleDriveReadScopeInSession();
    if(canAutoPreview){
      Array.from(body.querySelectorAll('[data-v95-problem-history-photo]')).slice(0,3).forEach(button=>loadProposalHistoryPhoto(button));
    }
  }
  function currentDaDuplicate(){
    const da=String(byId('v95ProblemDA')&&byId('v95ProblemDA').value||'').trim();
    return da?historyRules.findDuplicate(proposalHistory,da):null;
  }
  function updateProposalDuplicateNotice(){
    const categoryDecision=updateProposalCategoryFromHistory();
    const button=byId('v95ProblemSubmit');
    if(historyLoading||historyLoadError){
      if(button)button.disabled=true;
      if(historyLoadError)setInfo('Riwayat usulan belum dapat diverifikasi. Pengajuan ditahan agar tidak terjadi input dobel.',true);
      return;
    }
    if(categoryDecision&&categoryDecision.requiresChoice){if(button)button.disabled=true;setInfo('Pilih penyelarasan: gunakan keterangan pertama atau keterangan usulan baru.',true);return;}
    const duplicate=currentDaDuplicate();
    if(duplicate){
      if(button)button.disabled=true;
      const date=duplicate.created_at?new Date(duplicate.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'tanggal sebelumnya';
      setInfo('Data sudah diinput oleh DA '+duplicate.proposed_da_code+' pada '+date+'. Pilih DA berbeda untuk mengajukan customer ini.',true);
      return;
    }
    if(button&&!submitting)button.disabled=false;
    if(proposalHistory.length){
      setInfo('Customer pernah diusulkan oleh DA '+historyRules.previousDaCodes(proposalHistory).join(', ')+'. Pengajuan oleh DA berbeda diperbolehkan.');
    }
  }
  async function refreshProposalHistory(code,request=selectionSequence){
    historyLoading=true;historyLoadError='';renderProposalHistory();updateProposalDuplicateNotice();
    try{
      const history=await fetchProposalHistory(code);
      if(request!==selectionSequence)return [];
      proposalHistory=history;
    }catch(error){
      if(request!==selectionSequence)return [];
      historyLoadError=error.message||String(error);proposalHistory=[];
    }finally{
      if(request===selectionSequence){historyLoading=false;renderProposalHistory();updateProposalDuplicateNotice();}
    }
    if(request!==selectionSequence)return [];
    if(historyLoadError)throw new Error(historyLoadError);
    return proposalHistory;
  }

  function clearPreview(){if(previewUrl){try{URL.revokeObjectURL(previewUrl)}catch(_){}previewUrl='';}const img=byId('v95ProblemPhotoImage'),placeholder=byId('v95ProblemPhotoPlaceholder');if(img){img.removeAttribute('src');img.style.display='none';}if(placeholder){placeholder.textContent='Belum ada foto yang dipilih';placeholder.style.display='block';}}
  function setPhoto(file){
    selectedFile=file||null;clearPreview();
    const name=byId('v95ProblemPhotoName');
    if(!file){if(name)name.textContent='Pilih satu foto toko.';return;}
    if(!String(file.type||'').startsWith('image/')){selectedFile=null;if(name)name.textContent='File harus berupa gambar.';setInfo('Pilih file gambar JPG, PNG, atau format foto yang didukung.',true);return;}
    if(file.size>20*1024*1024){selectedFile=null;if(name)name.textContent='Ukuran foto melebihi 20 MB.';setInfo('Ukuran file terlalu besar. Pilih foto maksimal 20 MB.',true);return;}
    if(name)name.textContent=`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`;
    previewUrl=URL.createObjectURL(file);const img=byId('v95ProblemPhotoImage'),placeholder=byId('v95ProblemPhotoPlaceholder');
    if(img){img.src=previewUrl;img.style.display='block';}if(placeholder)placeholder.style.display='none';
    setInfo('Foto siap diunggah.');
  }
  function clearHistoryPhotoPreviews(){
    for(const url of historyPhotoUrls){try{URL.revokeObjectURL(url);}catch(_){}}
    historyPhotoUrls=[];
  }
  function resetProposalDraft(){
    proposalCategoryChoice='';
    const choicePanel=byId('v95ProblemCategoryChoice');if(choicePanel){choicePanel.hidden=true;choicePanel.innerHTML='';}
    const reason=byId('v95ProblemReason');if(reason){reason.value='';reason.disabled=false;}
    const other=byId('v95ProblemOtherReason');if(other)other.value='';
    const da=byId('v95ProblemDA');if(da)da.value='';
    const camera=byId('v95ProblemPhotoCamera');if(camera)camera.value='';
    const gallery=byId('v95ProblemPhotoGallery');if(gallery)gallery.value='';
    setPhoto(null);
    const submit=byId('v95ProblemSubmit');if(submit)submit.disabled=true;
    setInfo('');
  }
  async function loadProposalHistoryPhoto(button){
    if(!button||!button.isConnected)return;
    const customerCode=String(button.dataset.customerCode||'');
    const fileId=String(button.dataset.fileId||'');
    if(!fileId||!selected||String(selected.customer_code||'')!==customerCode)return;
    const request=selectionSequence;
    const row=button.closest('.v95-problem-history-photo');
    const image=row&&row.querySelector('img');
    const note=row&&row.querySelector('.v95-problem-history-photo-status');
    if(!image)return;
    button.disabled=true;
    if(note)note.textContent='Memuat foto dari Google Drive…';
    try{
      if(typeof v95DriveDownload!=='function')throw new Error('Fungsi pembaca Google Drive belum siap.');
      const blob=await v95DriveDownload(fileId);
      if(request!==selectionSequence||!selected||String(selected.customer_code||'')!==customerCode||!button.isConnected)return;
      const url=URL.createObjectURL(blob);
      historyPhotoUrls.push(url);
      image.src=url;image.hidden=false;
      if(note)note.textContent='Foto milik customer '+customerCode+'.';
      button.textContent='Muat Ulang Foto';
    }catch(error){
      if(request!==selectionSequence||!button.isConnected)return;
      if(note)note.textContent='Foto tidak dapat dimuat: '+(error.message||String(error));
    }finally{
      if(button.isConnected)button.disabled=false;
    }
  }
  async function searchCustomers(query){
    const host=byId('v95ProblemSearchResults'),info=byId('v95ProblemSearchInfo');
    if(!host||!info)return;
    const q=String(query||'').trim(),request=++searchSequence;
    const canSearchLocal=typeof db!=='undefined'&&!!db&&typeof rows==='function';
    const canSearchCloud=!!(v95Client&&v95Session);
    if(!canSearchLocal&&!canSearchCloud){
      host.innerHTML='';
      info.textContent='Database belum siap. Login dan tunggu koneksi data aktif.';
      return;
    }
    if(q.length<2){host.innerHTML='';info.textContent='Masukkan minimal 2 karakter untuk mencari customer.';return;}
    info.textContent='Mencari master customer dan riwayat usulan…';
    host.innerHTML='<div class="notice" style="grid-column:1/-1">Mencari master customer dan riwayat usulan…</div>';
    try{
      const like='%'+q+'%',prefix=q+'%';
      const found=canSearchLocal?rows('SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat FROM customers WHERE upper(customer_code) LIKE upper(?) OR upper(customer_label) LIKE upper(?) OR upper(COALESCE(alamat,\'\')) LIKE upper(?) ORDER BY CASE WHEN upper(trim(customer_code))=upper(trim(?)) THEN 0 WHEN upper(customer_code) LIKE upper(?) THEN 1 WHEN upper(customer_label) LIKE upper(?) THEN 2 ELSE 3 END,customer_label COLLATE NOCASE,customer_code LIMIT 30',[like,like,like,q,prefix,prefix]):[];
      let history=[],historyError='';
      if(/^\d{8}$/.test(q)&&canSearchCloud){
        try{history=await fetchProposalHistory(q);}
        catch(error){historyError=error.message||String(error);}
      }
      if(request!==searchSequence)return;
      const merged=found.slice();
      if(!merged.some(x=>String(x.customer_code)===q)&&history.length){
        merged.unshift(historyRules.syntheticCustomer(q,history));
      }
      if(!merged.length){
        host.innerHTML='<div class="notice" style="grid-column:1/-1">'+
          (historyError?'Riwayat usulan cloud gagal dibaca: '+escText(historyError):'Customer dan riwayat usulannya tidak ditemukan. Periksa kembali kode customer.')+'</div>';
        info.textContent=historyError?'Pencarian belum lengkap karena riwayat cloud gagal dibaca.':'0 customer ditemukan.';
        return;
      }
      const prior=history.length?'<small style="display:block;color:#1d4ed8;font-weight:700">Riwayat usulan: DA '+historyRules.previousDaCodes(history).map(escText).join(', ')+'</small>':'';
      host.innerHTML=merged.map(function(row){
        const isExact=String(row.customer_code)===q;
        return '<button type="button" class="v95-ktp-customer-result" data-v95-problem-customer="'+escText(row.customer_code)+'"><b>'+escText(row.customer_code)+' — '+escText(cleanLabel(row))+'</b><small>'+escText(row.status_customer||'Status tidak tersedia')+(row.kecamatan?' · '+escText(row.kecamatan):'')+(row.kelurahan?' · '+escText(row.kelurahan):'')+'</small>'+(isExact?prior:'')+'</button>';
      }).join('');
      info.textContent=historyError
        ?'Master customer ditemukan, tetapi riwayat cloud gagal dibaca: '+historyError
        :'Menampilkan '+merged.length+' hasil. Riwayat DA sebelumnya ditampilkan bila tersedia.';
    }catch(err){
      if(request!==searchSequence)return;
      host.innerHTML='<div class="notice">Pencarian gagal: '+escText(err.message||err)+'</div>';
      info.textContent='Gagal mencari customer.';
    }
  }
  function fillProposalDAOptions(selectedCode=''){
    const select=byId('v95ProblemDA');if(!select)return;
    try{
      if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
      const active=rows(`SELECT da_code,nama_da,depo,area,team,divisi,urut,display_order FROM sales
        WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
        ORDER BY COALESCE(display_order,2147483647),da_code`);
      select.innerHTML='<option value="">Pilih DA aktif untuk usulan…</option>'+active.map(x=>{const code=String(x.da_code||'');const label=[code,x.nama_da||'',x.depo||'',x.divisi||''].filter(Boolean).join(' · ');return `<option value="${escText(code)}">${escText(label)}</option>`;}).join('');
      if(selectedCode&&active.some(x=>String(x.da_code).toUpperCase()===String(selectedCode).toUpperCase()))select.value=String(selectedCode);
      if(!active.length)select.innerHTML='<option value="">Tidak ada DA aktif di master sales</option>';
    }catch(e){select.innerHTML='<option value="">Gagal memuat DA aktif</option>';console.warn('DA aktif untuk usulan:',e);}
  }
  async function selectCustomer(code){
    const customerCode=String(code||'').trim();
    const request=++selectionSequence;
    clearHistoryPhotoPreviews();
    resetProposalDraft();
    const localRow=(typeof db!=='undefined'&&db&&typeof rows==='function')?(rows('SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat FROM customers WHERE customer_code=?',[customerCode])[0]||null):null;
    selected=localRow||{customer_code:customerCode,customer_label:customerCode,status_customer:'Pernah diusulkan',kecamatan:'',kelurahan:'',alamat:''};
    proposalHistory=[];historyLoadError='';historyLoading=true;
    byId('v95ProblemSelected').hidden=false;
    byId('v95ProblemCustomerName').textContent=customerCode+' — '+cleanLabel(selected);
    byId('v95ProblemCustomerMeta').textContent=[selected.status_customer,selected.kecamatan,selected.kelurahan].filter(Boolean).join(' · ');
    byId('v95ProblemSearchResults').innerHTML='';
    byId('v95ProblemSearchInfo').textContent='Customer dipilih. Memeriksa riwayat usulan sebelumnya…';
    ensureProposalHistoryPanel();renderProposalHistory();updateProposalDuplicateNotice();
    const currentDa=(typeof db!=='undefined'&&db&&typeof rows==='function')?(rows('SELECT da_code FROM assignments WHERE customer_code=? ORDER BY assignment_id LIMIT 1',[customerCode])[0]?.da_code||''):'';
    fillProposalDAOptions(currentDa);
    try{
      await refreshProposalHistory(customerCode,request);
      if(request!==selectionSequence)return;
      if(!localRow&&!proposalHistory.length){
        selected=null;
        byId('v95ProblemSelected').hidden=true;
        setInfo('Customer tidak ditemukan di master lokal maupun riwayat usulan cloud.',true);
        return;
      }
      if(!localRow&&proposalHistory.length){
        selected=historyRules.syntheticCustomer(customerCode,proposalHistory);
        byId('v95ProblemCustomerName').textContent=customerCode+' — '+cleanLabel(selected);
        byId('v95ProblemCustomerMeta').textContent='Customer ditemukan dari riwayat usulan cloud.';
      }
    }catch(error){
      if(request!==selectionSequence)return;
      if(!localRow){
        selected=null;
        byId('v95ProblemSelected').hidden=true;
        setInfo('Customer ditemukan pada daftar usulan, tetapi riwayat cloud belum dapat dibaca: '+(error.message||error),true);
        return;
      }
    }
    if(request!==selectionSequence)return;
    byId('v95ProblemSearchInfo').textContent='Riwayat dan foto usulan yang tampil hanya untuk customer '+customerCode+'.';
    updateProposalDuplicateNotice();
  }
  async function ensureProblemFolder(token){
    const saved=await v95GetSetting('drive_folder_problem_store');if(saved)return saved;
    const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!root)throw new Error('Folder utama Google Drive belum disetel pada v95-config.js.');
    const folder=await v95DriveFindOrCreateFolder(token,root,'Toko Bermasalah');
    await v95SaveSetting('drive_folder_problem_store',folder);return folder;
  }
  async function submitProposal(){
    if(submitting)return;
    if(!selected){setInfo('Pilih customer terlebih dahulu.',true);return;}
    if(!v95Client||!v95Session||!v95CloudReady){setInfo('Login database cloud terlebih dahulu.',true);return;}
    const reason=String(byId('v95ProblemReason')?.value||'').trim();
    const other=String(byId('v95ProblemOtherReason')?.value||'').trim();
    const proposedDaCode=String(byId('v95ProblemDA')?.value||'').trim();
    const proposedDa=proposedDaCode?rows("SELECT da_code,nama_da,depo,area,team,divisi,urut,status_da FROM sales WHERE da_code=? COLLATE NOCASE AND COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'",[proposedDaCode])[0]:null;
    if(!proposedDa){setInfo('Pilih Kode DA Usulan dari daftar DA aktif.',true);byId('v95ProblemDA')?.focus();return;}
    if(!problemReasonOptions.includes(reason)){setInfo('Pilih Keterangan toko bermasalah.',true);byId('v95ProblemReason')?.focus();return;}
    const code=String(selected.customer_code||'').trim();
    if(!/^[A-Za-z0-9_-]+$/.test(code)){setInfo('Kode customer tidak sesuai format.',true);return;}

    submitting=true;
    const button=byId('v95ProblemSubmit');if(button)button.disabled=true;
    let uploaded=null,activeToken='',savedToCloud=false;
    try{
      // Always recheck the cloud immediately before upload; history in the UI
      // is informational, while this request is the authoritative duplicate guard.
      setInfo('Memeriksa riwayat customer dan DA usulan…');
      let latestHistory;
      try{latestHistory=await fetchProposalHistory(code);}
      catch(error){throw new Error('Riwayat belum dapat diverifikasi. Pengiriman ditahan untuk menghindari input dobel: '+(error.message||error));}
      proposalHistory=latestHistory;historyLoadError='';historyLoading=false;
      renderProposalHistory();updateProposalDuplicateNotice();
      const duplicate=historyRules.findDuplicate(latestHistory,proposedDaCode);
      if(duplicate){
        updateProposalDuplicateNotice();
        return;
      }
      const categoryDecision=prepareProposalCategory(latestHistory,reason,[proposedDaCode],proposalCategoryChoice);
      if(categoryDecision.requiresChoice)throw new Error('Pilih apakah seluruh keterangan mengikuti keterangan pertama atau keterangan usulan baru.');
      const resolvedReason=categoryDecision.category||reason;
      if(!selectedFile)throw new Error('Pilih foto toko terlebih dahulu.');

      // OAuth and Drive upload start only after the duplicate check passed.
      const tokenPromise=v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture();
      setInfo('Menghubungkan Google Drive…');
      const token=await tokenPromise;activeToken=token;
      setInfo('Menyiapkan folder Toko Bermasalah…');
      const folderId=await ensureProblemFolder(token);
      setInfo('Mengompres foto toko…');
      const blob=await v95CompressImage(selectedFile);
      const fileName=code+'.jpg';
      setInfo('Mengunggah '+fileName+' ke Google Drive…');
      uploaded=await v95DriveUpload(token,folderId,fileName,blob);
      setInfo('Menyimpan detail usulan ke database cloud…');
      const now=new Date().toISOString();
      const payload={
        owner_id:proposalOwnerId(),
        customer_code:code,
        customer_label:cleanLabel(selected),
        proposed_da_code:String(proposedDa.da_code),
        proposed_da_name:String(proposedDa.nama_da||''),
        problem_reason:resolvedReason,
        other_reason:other||null,
        photo_drive_file_id:uploaded.id,
        photo_file_name:fileName,
        drive_folder_id:folderId,
        created_at:now,
        updated_at:now
      };
      const result=await v95Client.from('customer_problem_proposals').insert(payload);
      if(result.error){
        if(/duplicate|unique|23505/i.test([result.error.message,result.error.details,result.error.hint,result.error.constraint].filter(Boolean).join(' '))){
          const databaseErrorText=[result.error.message,result.error.details,result.error.hint,result.error.constraint].filter(Boolean).join(' | ');
          if(/customer_problem_proposals_pkey/i.test(databaseErrorText)){
            const primaryKeyColumn=(databaseErrorText.match(/Key \(([^)]+)\)=/i)||[])[1]||'tidak disebutkan oleh database';
            throw new Error('Benturan PRIMARY KEY pada tabel customer_problem_proposals (kolom: '+primaryKeyColumn+'). Ini bukan bukti bahwa customer '+code+' dan DA '+proposedDaCode+' pernah diinput. Kemungkinan sequence/auto-number primary key tidak sinkron setelah impor atau pemindahan database. Jalankan skrip read-only sql/diagnose_customer_problem_proposals_primary_key.sql di SQL Editor PostgreSQL dan kirimkan hasil ketiga query sebelum mengubah sequence/database. Detail database: '+databaseErrorText);
          }
          let conflictHistory=[];
          let historyReadError='';
          try{conflictHistory=await fetchProposalHistory(code);}
          catch(historyError){historyReadError=historyError.message||String(historyError);}
          if(conflictHistory.length){
            proposalHistory=conflictHistory;historyLoadError='';historyLoading=false;renderProposalHistory();
            const existing=historyRules.findDuplicate(conflictHistory,proposedDaCode);
            if(existing){
              const date=existing.created_at?new Date(existing.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'tanggal sebelumnya';
              throw new Error('Customer '+code+' sudah pernah diusulkan oleh DA '+String(existing.proposed_da_code||'').trim()+' pada '+date+'. Riwayat sudah diperbarui; pilih DA berbeda.');
            }
          }
          const constraint=result.error.constraint||result.error.code||'aturan unik database';
          throw new Error('Database menolak usulan karena benturan '+constraint+', tetapi riwayat yang dapat dibaca tidak menemukan pasangan customer '+code+' dan DA '+proposedDaCode+'.'+(historyReadError?' Riwayat gagal dibaca: '+historyReadError+'.':' Periksa kemungkinan record lama berada di luar akses akun atau format kode yang berbeda.')+' Detail: '+databaseErrorText);
        }
        throw new Error(result.error.message||'Gagal menyimpan data usulan.');
      }
      savedToCloud=true;uploaded=null;
      let categorySyncWarning='';
      const categorySync=await v95Client.from('customer_problem_proposals').update({problem_reason:resolvedReason}).eq('customer_code',code);
      if(categorySync.error)categorySyncWarning=' Keterangan baru tersimpan, tetapi penyamaan keterangan pada riwayat lama gagal: '+(categorySync.error.message||'kesalahan database')+'.';
      byId('v95ProblemReason').value='';byId('v95ProblemReason').disabled=false;
      byId('v95ProblemOtherReason').value='';
      setPhoto(null);
      byId('v95ProblemPhotoCamera').value='';
      byId('v95ProblemPhotoGallery').value='';
      let refreshWarning=categorySyncWarning;
      try{
        proposalHistory=await fetchProposalHistory(code);
        historyLoadError='';
      }catch(error){
        historyLoadError=error.message||String(error);
        refreshWarning=' Data tersimpan, tetapi riwayat terbaru belum dapat dimuat ulang.';
      }
      historyLoading=false;
      renderProposalHistory();
      const duplicateNow=currentDaDuplicate();
      if(button)button.disabled=!!historyLoadError||!!duplicateNow;
      setInfo('Usulan '+code+' berhasil disimpan. Foto tersimpan di Drive/Toko Bermasalah/'+fileName+'.'+refreshWarning);
      if(typeof toast==='function')toast('Usulan toko bermasalah '+code+' berhasil disimpan.');
    }catch(err){
      if(uploaded?.id&&!savedToCloud){
        try{await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(uploaded.id),{method:'DELETE',headers:{Authorization:'Bearer '+(activeToken||(v95GoogleTokenIsValid()?v95GoogleAccessToken:''))}});}catch(_){}
      }
      setInfo('Usulan belum tersimpan: '+(err.message||err),true);
    }finally{
      submitting=false;
      if(button)button.disabled=!!historyLoadError||!!currentDaDuplicate();
    }
  }
  function bind(){
    const root=byId('v95ProblemProposalTool');if(!root||root.dataset.problemProposalBoundV2)return;root.dataset.problemProposalBoundV2='1';
    root.addEventListener('click',event=>{
      const photoButton=event.target.closest('[data-v95-problem-history-photo]');
      if(photoButton){event.preventDefault();loadProposalHistoryPhoto(photoButton);}
    });
    root.addEventListener('change',event=>{
      if(event.target.id==='v95ProblemCategoryChoiceSelect'){proposalCategoryChoice=event.target.value;updateProposalDuplicateNotice();}
      else if(event.target.id==='v95ProblemReason'){proposalCategoryChoice='';updateProposalDuplicateNotice();}
    });
    byId('v95ProblemDA')?.addEventListener('change',updateProposalDuplicateNotice);
    byId('v95ProblemChangeCustomer')?.addEventListener('click',()=>{selectionSequence++;selected=null;proposalHistory=[];historyLoadError='';historyLoading=false;clearHistoryPhotoPreviews();resetProposalDraft();byId('v95ProblemSelected').hidden=true;byId('v95ProblemSearch').value='';byId('v95ProblemSearchResults').innerHTML='';byId('v95ProblemSearchInfo').textContent='Masukkan minimal 2 karakter untuk mencari customer.';byId('v95ProblemSearch').focus();});
    window.CDS_V95EnsureProblemReasonOptions?.();
    root.querySelectorAll('[data-v95-problem-pick]').forEach(b=>b.addEventListener('click',()=>{const src=b.dataset.v95ProblemPick;const input=byId(src==='camera'?'v95ProblemPhotoCamera':'v95ProblemPhotoGallery');input?.click();}));
    byId('v95ProblemPhotoCamera')?.addEventListener('change',e=>{if(e.target.files?.[0]){byId('v95ProblemPhotoGallery').value='';setPhoto(e.target.files[0]);}});
    byId('v95ProblemPhotoGallery')?.addEventListener('change',e=>{if(e.target.files?.[0]){byId('v95ProblemPhotoCamera').value='';setPhoto(e.target.files[0]);}});
    byId('v95ProblemClearPhoto')?.addEventListener('click',()=>{setPhoto(null);byId('v95ProblemPhotoCamera').value='';byId('v95ProblemPhotoGallery').value='';});
    byId('v95ProblemSubmit')?.addEventListener('click',submitProposal);
  }
  // Public bridge used by the isolated V3 event bootstrap.
  // Search/selection logic remains here so it can reuse the local SQLite
  // customer snapshot, tenant owner scope, and existing form validation.
  window.CDS_V95ProblemProposalSearchV3=function(query){return searchCustomers(query);};
  window.CDS_V95ProblemProposalSelectV3=function(code){return selectCustomer(code);};
  window.CDS_V95ProblemProposalToolReadyV3=true;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();


/* V95: Rekap Usulan Toko Bermasalah — DA aktif, edit/hapus, Excel LL Update + foto ZIP. */
(function v95InstallProblemProposalRekap(){
  if(window.__v95ProblemProposalRekapV1)return;
  window.__v95ProblemProposalRekapV1=true;
  const $=id=>document.getElementById(id);
  const esc=v=>typeof v95Esc==='function'?v95Esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const problemOptions=typeof V95_FIELD_SURVEY_PROBLEM_OPTIONS!=='undefined'&&Array.isArray(V95_FIELD_SURVEY_PROBLEM_OPTIONS)?V95_FIELD_SURVEY_PROBLEM_OPTIONS:['Tutup Permanen','Bangkrut','Alih Usaha','Toko Kecewa','Tidak Mau Update KTP','Tidak Potensi','Tidak Potensi Satu Divisi','Toko Kasus','Fiktif','Blacklist','LTT'];
  let allRows=[],filteredRows=[],editing=null,activeDaCache=null,photoPreviewUrl='',loading=false;
  const LL_HEADERS=['Customer','Nama Customer','Alamat','Kecamatan','Kelurahan','LK','NUK','HP','Minggu','DA','Kd DA','DEPO','AREA','TEAM','URUT','Titik GPS','HB','No. Identitas','Status Customer','Tipe Rute','DIV'];
  const LL_WIDTHS=[14,28,34,20,23,13,12,8,12,27,13,15,19,18,9,22,10,22,16,13,10];
  function status(message,error=false){const el=$('v95ProblemRekapStatus');if(el){el.textContent=message||'';el.style.color=error?'#b42318':'';}}
  function localDateText(value){if(!value)return'—';const d=new Date(value);if(!Number.isFinite(d.getTime()))return String(value);return d.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});}
  function localDateKey(value){if(!value)return'';const d=new Date(value);if(!Number.isFinite(d.getTime()))return String(value).slice(0,10);const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}
  function activeDAs(){
    if(activeDaCache)return activeDaCache;
    if(!db)throw new Error('Database SQLite belum dibuka.');
    if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
    activeDaCache=rows(`SELECT da_code,nama_da,depo,area,team,divisi,urut,status_da,display_order FROM sales
      WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
      ORDER BY COALESCE(display_order,2147483647),da_code`);
    return activeDaCache;
  }
  function daLabel(x){return [x.da_code,x.nama_da,x.depo,x.divisi].filter(Boolean).join(' · ');}
  function setSelectOptions(select,selected=''){
    const list=activeDAs();select.innerHTML='<option value="">Pilih DA aktif…</option>'+list.map(x=>`<option value="${esc(x.da_code)}">${esc(daLabel(x))}</option>`).join('');
    if(selected&&list.some(x=>String(x.da_code).toUpperCase()===String(selected).toUpperCase()))select.value=String(selected);
  }
  function getFiltered(){
    const q=String($('v95ProblemRekapSearch')?.value||'').trim().toLowerCase();
    const from=$('v95ProblemRekapFrom')?.value||'',to=$('v95ProblemRekapTo')?.value||'';
    return allRows.filter(r=>{
      const date=localDateKey(r.created_at);
      if(from&&date<from)return false;if(to&&date>to)return false;
      if(q&&!([r.customer_code,r.customer_label,r.proposed_da_code,r.proposed_da_name,r.problem_reason,r.other_reason].some(x=>String(x||'').toLowerCase().includes(q))))return false;
      return true;
    });
  }
  function render(){
    filteredRows=getFiltered();const host=$('v95ProblemRekapTable'),btn=$('v95ProblemRekapExport');if(btn)btn.disabled=!filteredRows.length;
    if(!host)return;
    if(!filteredRows.length){host.innerHTML='<div class="hint" style="padding:12px">Tidak ada usulan yang cocok dengan filter.</div>';return;}
    host.innerHTML=`<table><thead><tr><th>No</th><th>Tanggal</th><th>Customer</th><th>Kode DA Usulan</th><th>Nama DA</th><th>Keterangan</th><th>Alasan lainnya</th><th>Foto</th><th>Aksi</th></tr></thead><tbody>${filteredRows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(localDateText(r.created_at))}</td><td><b>${esc(r.customer_code)}</b><br>${esc(r.customer_label||'')}</td><td>${esc(r.proposed_da_code||'—')}</td><td>${esc(r.proposed_da_name||'—')}</td><td>${esc(r.problem_reason||'—')}</td><td>${esc(r.other_reason||'—')}</td><td>${esc(r.photo_file_name||`${r.customer_code}.jpg`)}</td><td><div class="v95-problem-rekap-actions"><button type="button" data-v95-problem-edit="${esc(r.id)}">Edit</button><button type="button" class="danger" data-v95-problem-delete="${esc(r.id)}">Hapus</button></div></td></tr>`).join('')}</tbody></table>`;
  }
  async function load(){
    if(loading)return;
    if(!v95Client||!v95CloudReady||!v95Session){status('Sesi database belum siap. Muat ulang setelah status Turso Online.',true);return;}
    const tenantOwner=String(v95DataOwnerId()||'').trim();
    if(!tenantOwner){status('Identitas pemilik data belum siap. Periksa sesi login dan hak akses akun.',true);return;}
    const button=$('v95ProblemRekapLoad');if(button)button.disabled=true;
    loading=true;
    status('Mengambil rekap usulan dari database cloud untuk pemilik data aktif…');
    try{
      const result=[];let from=0;
      for(;;){
        const {data,error}=await v95Client.from('customer_problem_proposals')
          .select('id,owner_id,customer_code,customer_label,proposed_da_code,proposed_da_name,problem_reason,other_reason,photo_drive_file_id,photo_file_name,drive_folder_id,created_at,updated_at')
          .eq('owner_id',tenantOwner)
          .order('created_at',{ascending:false})
          .range(from,from+999);
        if(error){
          if(/proposed_da_code|column/i.test(error.message||''))throw new Error('Kolom Kode DA Usulan belum tersedia. Jalankan V95_Tool_Usulan_Toko_Bermasalah_DA_Rekap_Migration.sql satu kali.');
          throw new Error('Gagal membaca customer_problem_proposals: '+(error.message||'kesalahan database tidak diketahui.'));
        }
        if(!data?.length)break;
        result.push(...data);from+=data.length;
        if(data.length<1000)break;
      }
      allRows=result;render();
      status(result.length
        ?`${result.length.toLocaleString('id-ID')} usulan ditemukan pada pemilik data aktif. ${filteredRows.length.toLocaleString('id-ID')} sesuai filter.`
        :'0 usulan ditemukan pada pemilik data aktif. Tidak ada record yang dihapus oleh proses Muat Rekap. Jika sebelumnya pernah ada, periksa akun Owner yang digunakan dan status migrasi tabel customer_problem_proposals.');
    }catch(e){
      // Keep the last successful result on screen; a temporary network or
      // permission failure must not be mistaken for an empty/deleted archive.
      status('Rekap tidak dapat dimuat: '+(e.message||String(e)),true);
    }finally{
      loading=false;if(button)button.disabled=false;
    }
  }
  function openEditor(id){
    const record=allRows.find(x=>String(x.id)===String(id));if(!record)return;
    if(!db){alert('Buka database SQLite terlebih dahulu untuk memuat daftar DA aktif.');return;}
    try{
      editing=record;activeDaCache=null;setSelectOptions($('v95ProblemProposalEditDA'),record.proposed_da_code||'');
      $('v95ProblemProposalEditReason').innerHTML='<option value="">Pilih keterangan…</option>'+problemOptions.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
      $('v95ProblemProposalEditReason').value=record.problem_reason||'';$('v95ProblemProposalEditOther').value=record.other_reason||'';
      $('v95ProblemProposalEditCustomer').textContent=`${record.customer_code} — ${record.customer_label||''}`;
      $('v95ProblemProposalEditPhoto').value='';$('v95ProblemProposalEditPhotoName').textContent=`Foto saat ini: ${record.photo_file_name||record.customer_code+'.jpg'}. Pilih file hanya jika ingin mengganti foto.`;
      $('v95ProblemProposalEditStatus').textContent='Perubahan disimpan ke Supabase; foto pengganti akan memperbarui file di Google Drive.';
      $('v95ProblemProposalEditModal').classList.add('show');
    }catch(e){alert('Gagal membuka edit usulan: '+(e.message||e));}
  }
  function closeEditor(){editing=null;$('v95ProblemProposalEditModal')?.classList.remove('show');}
  async function saveEdit(e){
    e.preventDefault();if(!editing)return;
    const daCode=String($('v95ProblemProposalEditDA').value||'').trim(),reason=String($('v95ProblemProposalEditReason').value||'').trim(),other=String($('v95ProblemProposalEditOther').value||'').trim(),photo=$('v95ProblemProposalEditPhoto').files?.[0]||null;
    const da=activeDAs().find(x=>String(x.da_code).toUpperCase()===daCode.toUpperCase());
    if(!da){$('v95ProblemProposalEditStatus').textContent='Pilih Kode DA Usulan yang masih aktif.';return;}
    if(!problemOptions.includes(reason)){$('v95ProblemProposalEditStatus').textContent='Pilih Keterangan toko bermasalah.';return;}
    const save=$('v95ProblemProposalEditSave');save.disabled=true;$('v95ProblemProposalEditStatus').textContent='Menyimpan perubahan…';
    try{
      let newPhotoId=editing.photo_drive_file_id||'';let token='';
      if(photo){
        if(!String(photo.type||'').startsWith('image/'))throw new Error('File pengganti harus berupa foto.');
        if(photo.size>20*1024*1024)throw new Error('Ukuran foto maksimal 20 MB.');
        token=v95GoogleTokenIsValid()?v95GoogleAccessToken:await v95RequestGoogleTokenFromGesture();
        const blob=await v95CompressImage(photo);const fileName=`${editing.customer_code}.jpg`;
        if(newPhotoId){
          const response=await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(newPhotoId)}?uploadType=media`,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'image/jpeg'},body:blob});
          if(!response.ok){let msg='';try{msg=(await response.json()).error?.message||''}catch(_){}throw new Error(msg||`Gagal memperbarui foto Google Drive (${response.status}).`);}
        }else{
          let folder=editing.drive_folder_id||'';
          if(!folder){const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!root)throw new Error('Folder Drive utama belum disetel.');folder=await v95DriveFindOrCreateFolder(token,root,'Toko Bermasalah');}
          const up=await v95DriveUpload(token,folder,fileName,blob);newPhotoId=up.id;editing.drive_folder_id=folder;
        }
      }
      const update={proposed_da_code:String(da.da_code),proposed_da_name:String(da.nama_da||''),problem_reason:reason,other_reason:other||null,updated_at:new Date().toISOString()};
      if(photo){update.photo_drive_file_id=newPhotoId;update.photo_file_name=`${editing.customer_code}.jpg`;}
      if(!v95Client||!v95Session)throw new Error('Sesi Supabase tidak tersedia.');
      const {error}=await v95Client.from('customer_problem_proposals').update(update).eq('id',editing.id).eq('owner_id',v95DataOwnerId());
      if(error)throw new Error(error.message||'Gagal menyimpan perubahan.');
      if(photo&&editing.photo_drive_file_id&&newPhotoId!==editing.photo_drive_file_id){try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(editing.photo_drive_file_id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}}
      closeEditor();toast('Usulan toko bermasalah berhasil diperbarui.');await load();
    }catch(err){$('v95ProblemProposalEditStatus').textContent='Gagal menyimpan: '+(err.message||err);}
    finally{save.disabled=false;}
  }
  async function deleteRow(id){
    const r=allRows.find(x=>String(x.id)===String(id));if(!r)return;
    if(!confirm(`Hapus usulan ${r.customer_code} — ${r.customer_label||''} beserta foto Google Drive-nya? Data customer dan hasil Input Survey tidak dihapus.`))return;
    try{
      // Start Drive OAuth immediately from the delete-button gesture. If it fails,
      // keep the Supabase row intact instead of deleting only half the record.
      const tokenPromise=r.photo_drive_file_id?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture()):Promise.resolve('');
      const token=await tokenPromise;
      const {error}=await v95Client.from('customer_problem_proposals').delete().eq('id',r.id).eq('owner_id',v95DataOwnerId());
      if(error)throw new Error(error.message||'Gagal menghapus usulan.');
      let warning='';
      if(r.photo_drive_file_id){
        const resp=await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(r.photo_drive_file_id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});
        if(!resp.ok&&resp.status!==404){let msg='';try{msg=(await resp.json()).error?.message||''}catch(_){}warning=' Data usulan terhapus, tetapi foto Google Drive belum terhapus: '+(msg||resp.status);}
      }
      toast('Usulan dihapus.'+warning);await load();
    }catch(e){alert('Hapus usulan gagal: '+(e.message||e));}
  }
  function addWorkbookRows(ws,headers,rowsData,widths){
    ws.columns=headers.map((header,i)=>({header,key:'c'+i,width:widths[i]||18}));
    const numericColumns=new Set([5,7,14,16]); // LK, HP, URUT, HB follow the numeric types in LL Update.xlsx.
    rowsData.forEach(r=>ws.addRow(r.map((v,i)=>{if(v==null||v==='')return'';if(numericColumns.has(i)&&Number.isFinite(Number(v)))return Number(v);return String(v);})));
    if(ws.name==='LL Update'){ws.getColumn(6).numFmt='#,##0';ws.getColumn(8).numFmt='0';ws.getColumn(15).numFmt='0';ws.getColumn(17).numFmt='#,##0';}
    const h=ws.getRow(1);h.height=24;h.font={bold:true,color:{argb:'FF000000'}};h.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFC000'}};h.alignment={vertical:'middle',horizontal:'center',wrapText:true};
    ws.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,rowsData.length+1),column:headers.length}};ws.views=[{state:'frozen',ySplit:1}];
    ws.eachRow((row,rowNumber)=>{if(rowNumber>1){row.height=20;row.alignment={vertical:'middle',wrapText:false};}});
  }
  function customerAssignmentsFor(codes,proposalRows){
    const customers=new Map(),assignments=new Map(),sales=new Map();
    for(let i=0;i<codes.length;i+=400){const batch=codes.slice(i,i+400),ph=batch.map(()=>'?').join(',');
      rows(`SELECT * FROM customers WHERE customer_code IN (${ph})`,batch).forEach(x=>customers.set(String(x.customer_code),x));
      rows(`SELECT * FROM assignments WHERE customer_code IN (${ph}) ORDER BY assignment_id`,batch).forEach(x=>{const k=String(x.customer_code);if(!assignments.has(k))assignments.set(k,[]);assignments.get(k).push(x);});
    }
    const daCodes=[...new Set(proposalRows.map(x=>String(x.proposed_da_code||'').trim()).filter(Boolean))];
    for(let i=0;i<daCodes.length;i+=400){const batch=daCodes.slice(i,i+400),ph=batch.map(()=>'?').join(',');rows(`SELECT * FROM sales WHERE da_code IN (${ph})`,batch).forEach(x=>sales.set(String(x.da_code).toUpperCase(),x));}
    return {customers,assignments,sales};
  }
  function llRow(p,maps){
    const code=String(p.customer_code||''),c=maps.customers.get(code)||{},alist=maps.assignments.get(code)||[];
    const a=alist.find(x=>String(x.da_code||'').toUpperCase()===String(p.proposed_da_code||'').toUpperCase())||alist[0]||{};
    const da=maps.sales.get(String(p.proposed_da_code||'').toUpperCase())||{};
    let name=String(c.customer_label||p.customer_label||code);if(name.toLowerCase().startsWith(code.toLowerCase()))name=name.slice(code.length).replace(/^[-\s]+/,'').trim();
    let daName=String(da.nama_da||p.proposed_da_name||'');if(daName&&!daName.toUpperCase().startsWith(String(p.proposed_da_code||'').toUpperCase()))daName=`${p.proposed_da_code}-${daName}`;
    let gps=c.gps||a.gps||'';try{if(typeof formatGpsForExport==='function')gps=formatGpsForExport(gps);}catch(_){}
    return [code,name,a.alamat||c.alamat||'',a.kecamatan||c.kecamatan||'',a.kelurahan||c.kelurahan||'',a.lk??c.lk??'',a.nuk??c.nuk??'',a.hp??'',a.minggu??'',daName,p.proposed_da_code||'',da.depo||a.depo||'',da.area||a.area||'',da.team||a.team||'',da.urut||a.urut||'',gps,a.hb??'',c.no_identitas||'',c.status_customer||a.status_customer||'',a.tipe_rute||'',da.divisi||a.divisi||''];
  }
  async function exportZip(){
    if(!filteredRows.length){alert('Tidak ada usulan untuk diekspor.');return;}
    if(!db){alert('Buka database SQLite sebelum export agar 21 kolom LL Update dapat diisi.');return;}
    if(!window.ExcelJS||!window.JSZip){alert('Library Excel/ZIP belum termuat. Periksa koneksi lalu refresh.');return;}
    const btn=$('v95ProblemRekapExport');btn.disabled=true;status('Menyiapkan workbook LL Update dan foto dari Google Drive…');
    try{
      const list=filteredRows.slice().sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
      const codes=[...new Set(list.map(x=>String(x.customer_code)))];const maps=customerAssignmentsFor(codes,list);
      const uniquePhotos=new Map();for(const p of list){const code=String(p.customer_code);if(p.photo_drive_file_id){const prior=uniquePhotos.get(code);const t=new Date(p.updated_at||p.created_at||0).getTime()||0;const pt=prior?(new Date(prior.updated_at||prior.created_at||0).getTime()||0):0;if(!prior||t>=pt)uniquePhotos.set(code,p);}}
      // Request Drive scope before the first awaited workbook/network operation.
      const hasPhotos=uniquePhotos.size>0;const driveTokenPromise=hasPhotos?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture()):Promise.resolve('');
      const driveToken=await driveTokenPromise;
      const wb=new ExcelJS.Workbook();wb.creator='CustomerStudio V95';wb.subject='Rekap Usulan Toko Bermasalah';wb.title='LL Update - Toko Bermasalah';wb.created=new Date();
      const ws=wb.addWorksheet('LL Update');addWorkbookRows(ws,LL_HEADERS,list.map(p=>llRow(p,maps)),LL_WIDTHS);
      const detail=wb.addWorksheet('Rekap Usulan');
      const detailHeaders=['Tanggal Usulan','Customer','Nama Customer','Kode DA Usulan','Nama DA Usulan','Keterangan','Alasan Lainnya','Foto'];
      const detailRows=list.map(p=>[localDateText(p.created_at),p.customer_code,p.customer_label||'',p.proposed_da_code||'',p.proposed_da_name||'',p.problem_reason||'',p.other_reason||'',`${p.customer_code}.jpg`]);
      addWorkbookRows(detail,detailHeaders,detailRows,[22,14,28,16,28,28,42,20]);
      const xlsx=await wb.xlsx.writeBuffer();
      const zip=new JSZip();zip.file('LL_Update_Toko_Bermasalah.xlsx',xlsx);const photosFolder=zip.folder('Foto Toko Bermasalah');const missing=[];let saved=0;
      const jobs=[...uniquePhotos.entries()];let next=0;
      const workers=Array.from({length:Math.min(3,jobs.length)},async()=>{while(next<jobs.length){const [code,p]=jobs[next++];try{const blob=await v95DriveDownload(p.photo_drive_file_id,driveToken);photosFolder.file(`${code}.jpg`,blob);saved++;}catch(e){missing.push(`${code}.jpg — ${e.message||e}`);}}});await Promise.all(workers);
      const dateStamp=new Date().toISOString().slice(0,10).replaceAll('-','');
      zip.file('README.txt',[`Rekap Usulan Toko Bermasalah`,`Jumlah baris usulan: ${list.length}`,`Jumlah foto customer unik: ${uniquePhotos.size}`,`Foto berhasil dimasukkan: ${saved}`,`Foto gagal: ${missing.length}`,'','Workbook: LL_Update_Toko_Bermasalah.xlsx','Sheet LL Update berisi 21 kolom mengikuti workbook LL Update.xlsx.','Sheet Rekap Usulan berisi rincian keterangan, alasan, DA usulan, tanggal, dan nama file foto.','Foto disimpan pada folder Foto Toko Bermasalah dengan nama kode_customer.jpg.'].join('\r\n'));
      if(missing.length)zip.file('Foto_Gagal.txt',missing.join('\r\n'));
      status('Membuat ZIP…');const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Usulan_Toko_Bermasalah_${dateStamp}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      status(`Export selesai: ${list.length} baris, ${saved} foto berhasil, ${missing.length} foto gagal.`);toast(`ZIP usulan toko bermasalah berhasil dibuat (${saved} foto).`);
    }catch(e){status('Export gagal: '+(e.message||e),true);alert('Export gagal: '+(e.message||e));}
    finally{btn.disabled=!filteredRows.length;}
  }
  function bind(){
    const panel=$('v95ProblemProposalRekapPanel');if(!panel||panel.dataset.v95Bound)return;panel.dataset.v95Bound='1';
    $('v95ProblemRekapLoad')?.addEventListener('click',load);$('v95ProblemRekapExport')?.addEventListener('click',exportZip);
    ['v95ProblemRekapSearch','v95ProblemRekapFrom','v95ProblemRekapTo'].forEach(id=>$(id)?.addEventListener('input',render));
    $('v95ProblemRekapTable')?.addEventListener('click',e=>{const edit=e.target.closest('[data-v95-problem-edit]'),del=e.target.closest('[data-v95-problem-delete]');if(edit)openEditor(edit.dataset.v95ProblemEdit);if(del)deleteRow(del.dataset.v95ProblemDelete);});
    $('v95ProblemProposalEditClose')?.addEventListener('click',closeEditor);$('v95ProblemProposalEditCancel')?.addEventListener('click',closeEditor);
    $('v95ProblemProposalEditForm')?.addEventListener('submit',saveEdit);
    $('v95ProblemProposalEditPhoto')?.addEventListener('change',e=>{$('v95ProblemProposalEditPhotoName').textContent=e.target.files?.[0]?`Foto pengganti: ${e.target.files[0].name}`:`Foto lama tetap digunakan.`;});
    const oldSetPage=window.setPage;if(typeof oldSetPage==='function'&&!window.__v95ProblemRekapSetPageWrapped){window.__v95ProblemRekapSetPageWrapped=true;window.setPage=function(page,...args){const result=oldSetPage.apply(this,[page,...args]);if(page==='surveyLangganan')setTimeout(()=>load(),100);return result;};}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
  window.v95LoadProblemProposalRekap=load;
})();


/* V95 Input Survey: keep additional tools behind compact launch buttons. */
(function v95InitInputSurveyToolButtons(){
  if(window.__v95InputSurveyToolButtonsV1)return;
  window.__v95InputSurveyToolButtonsV1=true;
  const $=id=>document.getElementById(id);
  let activeTool=null;
  function setLauncherState(id,expanded){
    document.querySelectorAll('[data-v95-open-tool]').forEach(btn=>{
      const isCurrent=btn.dataset.v95OpenTool===id;
      if(isCurrent)btn.setAttribute('aria-expanded',expanded?'true':'false');
    });
  }
  function closeTool(id){
    const target=id?$(id):activeTool;
    if(!target)return;
    target.classList.remove('v95-tool-popup-open');
    target.setAttribute('aria-hidden','true');
    setLauncherState(target.id,false);
    if(activeTool===target)activeTool=null;
    const backdrop=$('v95InputSurveyToolsBackdrop');
    if(!activeTool){
      if(backdrop)backdrop.hidden=true;
      document.body.classList.remove('v95-tools-modal-open');
    }
  }
  function openTool(id,trigger){
    const target=$(id);
    if(!target)return;
    if(activeTool&&activeTool!==target)closeTool(activeTool.id);
    activeTool=target;
    target.classList.add('v95-tool-popup-open');
    target.setAttribute('aria-hidden','false');
    const backdrop=$('v95InputSurveyToolsBackdrop');
    if(backdrop)backdrop.hidden=false;
    document.body.classList.add('v95-tools-modal-open');
    setLauncherState(id,true);
    const firstInput=target.querySelector('input[type="search"]');
    if(firstInput)setTimeout(()=>{try{firstInput.focus({preventScroll:true});}catch(_){firstInput.focus();}},60);
    else target.querySelector('button:not([data-v95-close-tool])')?.focus({preventScroll:true});
  }
  // Public opener used by other modules (e.g. the Problem Proposal recap).
  // Unlike HTMLElement.click(), this works even when the normal launcher is not visible.
  window.CDS_V95OpenInputSurveyTool=function(id){
    if(!$(id))return false;
    openTool(id,null);
    return true;
  };
  function bind(){
    document.querySelectorAll('[data-v95-open-tool]').forEach(btn=>{
      if(btn.dataset.v95ToolButtonBound)return;
      btn.dataset.v95ToolButtonBound='1';
      btn.addEventListener('click',()=>openTool(btn.dataset.v95OpenTool,btn));
    });
    document.querySelectorAll('[data-v95-close-tool]').forEach(btn=>{
      if(btn.dataset.v95ToolCloseBound)return;
      btn.dataset.v95ToolCloseBound='1';
      btn.addEventListener('click',()=>closeTool(btn.dataset.v95CloseTool));
    });
    const backdrop=$('v95InputSurveyToolsBackdrop');
    if(backdrop&&!backdrop.dataset.bound){backdrop.dataset.bound='1';backdrop.addEventListener('click',()=>closeTool());}
    if(!window.__v95InputSurveyToolEscapeBound){
      window.__v95InputSurveyToolEscapeBound=true;
      document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeTool)closeTool();});
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();


/* V95 Input Data Langganan Baru (LB) + Survey Langganan recap/export. */
(function v95InstallLbEntryModule(){
  if(window.__v95LbEntryModuleInstalled)return;
  window.__v95LbEntryModuleInstalled=true;
  const $=id=>document.getElementById(id);
  const PHOTO_CATS=['LRR','KTP','NPWP','SPC'];
  const PHOTO_META={LRR:{title:'Foto Toko',tag:'LRR'},KTP:{title:'Foto KTP',tag:'KTP'},NPWP:{title:'Foto NPWP',tag:'NPWP'},SPC:{title:'Foto Spesimen',tag:'SPC'}};
  const selectedFiles={LRR:null,KTP:null,NPWP:null,SPC:null};
  const previewUrls={LRR:'',KTP:'',NPWP:'',SPC:''};
  let lbCurrentRows=[];
  let lbDistrictCache=null;
  let lbDaCache=null;
  let lbIsSaving=false;
  const esc=value=>typeof v95Esc==='function'?v95Esc(value):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function jakartaDateKey(){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;
  }
  function dateLabel(value){return typeof v95DateDisplay==='function'?v95DateDisplay(value):String(value||'');}
  function setStatus(message,error=false){const node=$('v95LbSubmitStatus');if(node){node.textContent=message||'';node.style.color=error?'var(--danger,#b42318)':'var(--muted)';}}
  function setRekapStatus(message,error=false){const node=$('v95LbRekapSummary');if(node){node.textContent=message||'';node.style.color=error?'var(--danger,#b42318)':'';}}
  function safeDistrict(raw){
    let label=String(raw??'').trim().replace(/\s+/g,' ');if(!label)return null;
    if(typeof v95CustomerDistrictDisplay==='function')label=v95CustomerDistrictDisplay(label);
    const m=label.match(/^(\d+)\s*[-.]\s*(.+)$/);if(!m)return null;
    let code=m[1];const name=m[2].trim().replace(/\s+/g,' ');
    if(/^0\d{2}$/.test(code))code=code.slice(1);
    if(/^\d$/.test(code))code=code.padStart(2,'0');
    if(!/^\d{2}$/.test(code)||!name)return null;
    return {code,name,label:`${code}-${name}`};
  }
  function getDistricts(){
    if(lbDistrictCache)return lbDistrictCache;
    if(!db)throw new Error('Database SQLite belum dibuka. Buka database terlebih dahulu.');
    const map=new Map();
    const source=rows('SELECT kecamatan1,kecamatan2 FROM area_cover');
    source.forEach(row=>['kecamatan1','kecamatan2'].forEach(key=>{
      const part=safeDistrict(row[key]);if(!part)return;
      const mapKey=part.code+'|'+part.name.toUpperCase();if(!map.has(mapKey))map.set(mapKey,part);
    }));
    lbDistrictCache=[...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'id'));
    return lbDistrictCache;
  }
  function getActiveDAs(){
    if(lbDaCache)return lbDaCache;
    if(!db)throw new Error('Database SQLite belum dibuka. Buka database terlebih dahulu.');
    if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
    lbDaCache=rows(`SELECT da_code,nama_da,depo,area,team,divisi,status_da,display_order FROM sales
      WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
      ORDER BY COALESCE(display_order,2147483647),da_code`);
    return lbDaCache;
  }
  function fillDaOptions(){
    const daSelect=$('v95LbDA');if(!daSelect)return;
    const depo=String($('v95LbDepot')?.value||'').trim().toUpperCase();
    if(!['2612-CLC','2613-PWK'].includes(depo)){daSelect.innerHTML='<option value="">Pilih Depo terlebih dahulu…</option>';return;}
    try{
      const das=getActiveDAs().filter(x=>String(x.depo||'').trim().toUpperCase()===depo);
      daSelect.innerHTML='<option value="">Pilih DA aktif…</option>'+das.map(x=>`<option value="${esc(x.da_code)}">${esc([x.da_code,x.nama_da,x.divisi].filter(Boolean).join(' · '))}</option>`).join('');
      if(!das.length)daSelect.innerHTML=`<option value="">Tidak ada DA aktif untuk ${esc(depo)}</option>`;
    }catch(e){daSelect.innerHTML='<option value="">Gagal memuat DA aktif</option>';setStatus(e.message||String(e),true);}
  }
  function fillMasterOptions(){
    const districtSelect=$('v95LbDistrict'),daSelect=$('v95LbDA');if(!districtSelect||!daSelect)return;
    try{
      const districts=getDistricts();
      districtSelect.innerHTML='<option value="">Pilih kecamatan dari Area Cover…</option>'+districts.map(x=>`<option value="${esc(x.code+'|'+x.name)}">${esc(x.label)}</option>`).join('');
      if(!districts.length)districtSelect.innerHTML='<option value="">Area Cover belum memiliki kecamatan berkode 2 digit</option>';
    }catch(e){districtSelect.innerHTML='<option value="">Gagal memuat Area Cover</option>';setStatus(e.message||String(e),true);}
    fillDaOptions();
  }
  function clearPreview(cat){
    if(previewUrls[cat]){try{URL.revokeObjectURL(previewUrls[cat]);}catch(_){}previewUrls[cat]='';}
    const img=$('v95LbPreview'+cat),placeholder=$('v95LbPlaceholder'+cat);if(img){img.removeAttribute('src');img.style.display='none';}if(placeholder){placeholder.style.display='block';placeholder.textContent='Belum ada foto';}
    const name=$('v95LbName'+cat);if(name)name.textContent='Belum dipilih';
  }
  function setPhoto(cat,file){
    selectedFiles[cat]=null;clearPreview(cat);
    if(!file)return;
    if(!String(file.type||'').startsWith('image/')){setStatus(`${PHOTO_META[cat].title}: file harus berupa gambar.`,true);return;}
    if(file.size>20*1024*1024){setStatus(`${PHOTO_META[cat].title}: ukuran maksimal 20 MB.`,true);return;}
    selectedFiles[cat]=file;
    const name=$('v95LbName'+cat);if(name)name.textContent=`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`;
    const url=URL.createObjectURL(file);previewUrls[cat]=url;const img=$('v95LbPreview'+cat),placeholder=$('v95LbPlaceholder'+cat);if(img){img.src=url;img.style.display='block';}if(placeholder)placeholder.style.display='none';
    setStatus(`${PHOTO_META[cat].title} siap diunggah.`);
  }
  function resetForm(){
    $('v95LbEntryForm')?.reset();if($('v95LbDate'))$('v95LbDate').value=jakartaDateKey();
    PHOTO_CATS.forEach(cat=>{selectedFiles[cat]=null;clearPreview(cat);['Camera','Gallery'].forEach(which=>{const input=$('v95Lb'+which+cat);if(input)input.value='';});});
    setStatus('Form siap untuk input Langganan Baru berikutnya. Alamat dan foto bersifat opsional.');
  }
  async function ensureLbFolder(token){
    let folder=await v95GetSetting('drive_folder_lb');if(folder)return folder;
    const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!root)throw new Error('Folder utama Google Drive belum disetel pada v95-config.js.');
    folder=await v95DriveFindOrCreateFolder(token,root,'Foto LB');await v95SaveSetting('drive_folder_lb',folder);return folder;
  }
  function makePhotoName(shopName,category){return `Foto ${v95SafeName(shopName)}#${category}.jpg`;}
  async function submitForm(e){
    e?.preventDefault?.();if(lbIsSaving)return;
    const depo=String($('v95LbDepot')?.value||'').trim().toUpperCase(),shopName=String($('v95LbShopName')?.value||'').trim(),address=String($('v95LbAddress')?.value||'').trim(),districtValue=String($('v95LbDistrict')?.value||''),daCode=String($('v95LbDA')?.value||'').trim(),entryDate=String($('v95LbDate')?.value||'').trim();
    const districtParts=districtValue.split('|'),districtCode=districtParts[0]||'',districtName=districtParts.slice(1).join('|');
    if(!['2612-CLC','2613-PWK'].includes(depo)||!shopName||!/^\d{2}$/.test(districtCode)||!districtName||!daCode||!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)){setStatus('Lengkapi Depo, Nama Toko, Kecamatan, DA aktif, dan Tanggal. Alamat dan foto boleh dikosongkan.',true);return;}
    if(!v95Client||!v95Session||!v95CloudReady){setStatus('Login Supabase terlebih dahulu.',true);return;}
    if(!db){setStatus('Database SQLite belum dibuka.',true);return;}
    const da=getActiveDAs().find(x=>String(x.da_code).toUpperCase()===daCode.toUpperCase()&&String(x.depo||'').trim().toUpperCase()===depo);if(!da){setStatus('DA yang dipilih tidak aktif atau tidak termasuk Depo terpilih. Muat ulang daftar DA.',true);lbDaCache=null;return;}
    lbIsSaving=true;const btn=$('v95LbSubmit');if(btn)btn.disabled=true;
    const uploaded=[];let token='';
    try{
      const photos={LRR:null,KTP:null,NPWP:null,SPC:null};
      const selectedCategories=PHOTO_CATS.filter(cat=>selectedFiles[cat]);
      let folderId=null;
      if(selectedCategories.length){
        // Minta akses Google Drive hanya jika pengguna memilih setidaknya satu foto.
        // Jika tidak ada foto, data LB tetap dapat disimpan tanpa OAuth Drive.
        const tokenPromise=v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture();
        setStatus('Menghubungkan Google Drive…');token=await tokenPromise;
        folderId=await ensureLbFolder(token);
        for(const cat of selectedCategories){
          const file=selectedFiles[cat];
          setStatus(`Mengompres ${PHOTO_META[cat].title}…`);const blob=await v95CompressImage(file);
          const fileName=makePhotoName(shopName,cat);setStatus(`Mengunggah ${fileName} ke Google Drive…`);
          const result=await v95DriveUpload(token,folderId,fileName,blob);uploaded.push(result.id);
          photos[cat]={drive_file_id:result.id,file_name:fileName};
        }
      }
      const daName=String(da.nama_da||'');
      const payload={owner_id:v95DataOwnerId(),depo,shop_name:shopName,address:address||null,district_code:districtCode,district_name:districtName,district_label:`${districtCode}-${districtName}`,da_code:String(da.da_code),da_name:daName,entry_date:entryDate,
        photo_lrr_drive_file_id:photos.LRR?.drive_file_id||null,photo_lrr_file_name:photos.LRR?.file_name||null,
        photo_ktp_drive_file_id:photos.KTP?.drive_file_id||null,photo_ktp_file_name:photos.KTP?.file_name||null,
        photo_npwp_drive_file_id:photos.NPWP?.drive_file_id||null,photo_npwp_file_name:photos.NPWP?.file_name||null,
        photo_spc_drive_file_id:photos.SPC?.drive_file_id||null,photo_spc_file_name:photos.SPC?.file_name||null,
        drive_folder_id:folderId||null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      setStatus('Menyimpan data Langganan Baru ke Supabase…');
      const {data,error}=await v95Client.from('customer_lb_entries').insert(payload).select('id').single();
      if(error)throw new Error(error.message||'Gagal menyimpan data LB.');
      setStatus(`Data LB ${shopName} berhasil disimpan${data?.id?' · ID '+data.id:''}. Foto pilihan tersimpan di Google Drive/Foto LB.`);
      if(typeof toast==='function')toast(`Data Langganan Baru ${shopName} berhasil disimpan.`);
      resetForm();
      setStatus(`Data LB ${shopName} berhasil disimpan. Form siap untuk input berikutnya.`);
      if(typeof window.v95LoadLbDates==='function')await window.v95LoadLbDates(true);
    }catch(err){
      for(const id of uploaded){try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}}
      setStatus('Gagal menyimpan data LB: '+(err.message||err),true);
      console.error('Input Data LB:',err);
    }finally{lbIsSaving=false;if(btn)btn.disabled=false;}
  }
  async function fetchLbRows(date){
    if(!v95Client||!v95Session||!v95CloudReady)throw new Error('Login Supabase terlebih dahulu.');
    if(!date) return [];
    const all=[];let from=0;
    for(;;){
      const {data,error}=await v95Client.from('customer_lb_entries')
        .select('id,owner_id,depo,shop_name,address,district_code,district_name,district_label,da_code,da_name,entry_date,ste_visited,ste_visit_date,photo_lrr_drive_file_id,photo_lrr_file_name,photo_ktp_drive_file_id,photo_ktp_file_name,photo_npwp_drive_file_id,photo_npwp_file_name,photo_spc_drive_file_id,photo_spc_file_name,drive_folder_id,created_at,updated_at')
        .eq('owner_id',v95DataOwnerId()).eq('entry_date',date).order('created_at',{ascending:false}).range(from,from+499);
      if(error){if(/does not exist|schema cache|could not find the table/i.test(error.message||''))throw new Error('Tabel customer_lb_entries belum tersedia. Jalankan V95_LB_Entry_Migration.sql satu kali di Supabase.');throw new Error(error.message||'Gagal mengambil rekap LB.');}
      if(!data?.length)break;all.push(...data);from+=data.length;if(data.length<500)break;
    }
    return all;
  }
  async function loadDates(selectDefault=true){
    const select=$('v95LbExportDate');if(!select)return;
    if(!v95Client||!v95Session||!v95CloudReady){select.innerHTML='<option value="">Login Supabase dahulu</option>';setRekapStatus('Login Supabase terlebih dahulu untuk melihat data LB.',true);return;}
    const old=select.value;setRekapStatus('Mengambil daftar tanggal input LB…');
    try{
      const dateSet=new Set();let from=0;
      for(;;){const {data,error}=await v95Client.from('customer_lb_entries').select('entry_date').eq('owner_id',v95DataOwnerId()).order('entry_date',{ascending:false}).range(from,from+999);if(error){if(/does not exist|schema cache|could not find the table/i.test(error.message||''))throw new Error('Tabel customer_lb_entries belum tersedia. Jalankan V95_LB_Entry_Migration.sql satu kali di Supabase.');throw new Error(error.message||'Gagal mengambil tanggal LB.');}if(!data?.length)break;data.forEach(x=>{if(x.entry_date)dateSet.add(String(x.entry_date));});from+=data.length;if(data.length<1000)break;}
      const dates=[...dateSet].sort((a,b)=>b.localeCompare(a));select.innerHTML='<option value="">Pilih tanggal input LB…</option>'+dates.map(d=>`<option value="${esc(d)}">${esc(dateLabel(d))}</option>`).join('');
      if(old&&dateSet.has(old))select.value=old;else if(selectDefault&&dates.length)select.value=dates[0];
      if(select.value)await loadRekap();else{lbCurrentRows=[];$('v95LbRekapTable').innerHTML='';setRekapStatus('Belum ada data Langganan Baru yang tersimpan.');$('v95LbExportZip').disabled=true;}
    }catch(e){select.innerHTML='<option value="">Gagal memuat tanggal LB</option>';setRekapStatus(e.message||String(e),true);}
  }
  async function loadRekap(){
    const date=$('v95LbExportDate')?.value||'';if(!date){lbCurrentRows=[];$('v95LbRekapTable').innerHTML='';$('v95LbExportZip').disabled=true;setRekapStatus('Pilih tanggal input LB terlebih dahulu.');return;}
    const btn=$('v95LbLoadRekap');if(btn)btn.disabled=true;setRekapStatus('Mengambil rekap Langganan Baru…');
    try{
      lbCurrentRows=await fetchLbRows(date);renderRekap();
      const photoCount=lbCurrentRows.reduce((sum,r)=>sum+PHOTO_CATS.filter(cat=>r['photo_'+cat.toLowerCase()+'_drive_file_id']).length,0);
      const steCount=lbCurrentRows.filter(r=>!!r.ste_visited||!!r.ste_visit_date).length;
      setRekapStatus(`${lbCurrentRows.length.toLocaleString('id-ID')} data LB pada ${dateLabel(date)} · ${photoCount.toLocaleString('id-ID')} foto terdaftar · ${steCount.toLocaleString('id-ID')} sudah dikunjungi STE.`);
    }catch(e){setRekapStatus(e.message||String(e),true);$('v95LbRekapTable').innerHTML='';$('v95LbExportZip').disabled=true;}
    finally{if(btn)btn.disabled=false;}
  }
  function renderRekap(){
    const host=$('v95LbRekapTable'),btn=$('v95LbExportZip');if(!host)return;if(btn)btn.disabled=!lbCurrentRows.length;
    if(!lbCurrentRows.length){host.innerHTML='<div class="hint" style="padding:12px">Belum ada data LB pada tanggal yang dipilih.</div>';return;}
    host.innerHTML=`<table><thead><tr><th>No</th><th>Tanggal</th><th>Depo</th><th>Nama Toko</th><th>Alamat</th><th>Kecamatan</th><th>Kode DA</th><th>Nama DA</th><th>Foto</th><th>Sudah Dikunjungi STE</th><th>Tanggal Kunjung STE</th></tr></thead><tbody>${lbCurrentRows.map((r,i)=>{
      const photoStatus=PHOTO_CATS.map(cat=>{const field='photo_'+cat.toLowerCase()+'_drive_file_id';return `${cat}: ${r[field]?'✓':'—'}`;}).join(' · ');
      const steVisited=!!r.ste_visited||!!r.ste_visit_date;
      return `<tr><td>${i+1}</td><td>${esc(dateLabel(r.entry_date))}</td><td>${esc(r.depo||'')}</td><td><b>${esc(r.shop_name)}</b></td><td>${esc(r.address||'—')}</td><td>${esc(r.district_label||`${r.district_code||''}-${r.district_name||''}`)}</td><td>${esc(r.da_code)}</td><td>${esc(r.da_name||'')}</td><td>${esc(photoStatus)}</td><td><label class="v95-lb-ste-check"><input type="checkbox" data-v95-lb-ste-check="${esc(r.id)}" ${steVisited?'checked':''}> <span>${steVisited?'Sudah':'Belum'}</span></label></td><td><input class="v95-lb-ste-date" type="date" data-v95-lb-ste-date="${esc(r.id)}" value="${esc(r.ste_visit_date||'')}" aria-label="Tanggal kunjung STE untuk ${esc(r.shop_name)}"></td></tr>`;
    }).join('')}</tbody></table>`;
  }
  async function saveSteVisit(id,patch){
    const row=lbCurrentRows.find(r=>String(r.id)===String(id));if(!row)return;
    if(!v95Client||!v95Session||!v95CloudReady){setRekapStatus('Login Supabase terlebih dahulu untuk menyimpan status kunjungan STE.',true);renderRekap();return;}
    if(row.__steSaving)return;row.__steSaving=true;
    const normalized={...patch,updated_at:new Date().toISOString()};
    try{
      const {error}=await v95Client.from('customer_lb_entries').update(normalized).eq('id',row.id).eq('owner_id',v95DataOwnerId());
      if(error)throw new Error(error.message||'Gagal menyimpan status STE.');
      Object.assign(row,patch);
      const check=!!row.ste_visited||!!row.ste_visit_date;
      row.ste_visited=check;
      renderRekap();
      const steCount=lbCurrentRows.filter(r=>!!r.ste_visited||!!r.ste_visit_date).length;
      const photoCount=lbCurrentRows.reduce((sum,r)=>sum+PHOTO_CATS.filter(cat=>r['photo_'+cat.toLowerCase()+'_drive_file_id']).length,0);
      setRekapStatus(`${lbCurrentRows.length.toLocaleString('id-ID')} data LB · ${photoCount.toLocaleString('id-ID')} foto terdaftar · ${steCount.toLocaleString('id-ID')} sudah dikunjungi STE. Status kunjungan tersimpan.`);
    }catch(e){setRekapStatus('Gagal menyimpan status STE: '+(e.message||e),true);renderRekap();}
    finally{row.__steSaving=false;}
  }
  function zipUniqueName(folder,name,seen){let base=String(name||'Foto.jpg'),candidate=base,n=2;while(seen.has(candidate.toLowerCase())){const dot=candidate.toLowerCase().lastIndexOf('.');candidate=dot>0?`${base.slice(0,dot)}_${n}${base.slice(dot)}`:`${base}_${n}`;n++;}seen.add(candidate.toLowerCase());return candidate;}
  async function exportZip(){
    const date=$('v95LbExportDate')?.value||'';if(!date){alert('Pilih tanggal input LB terlebih dahulu.');return;}if(!window.JSZip||!window.ExcelJS){alert('Library Excel/ZIP belum termuat. Muat ulang halaman dan periksa koneksi internet.');return;}
    if(!lbCurrentRows.length)await loadRekap();if(!lbCurrentRows.length)return;
    const list=lbCurrentRows.slice();const hasPhotos=list.some(r=>PHOTO_CATS.some(cat=>r['photo_'+cat.toLowerCase()+'_drive_file_id']));
    // Start Drive token request immediately in the Export button gesture.
    const tokenPromise=hasPhotos?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture()):Promise.resolve('');
    const button=$('v95LbExportZip');if(button)button.disabled=true;setRekapStatus('Menyiapkan workbook Excel dan ZIP foto…');
    try{
      const token=await tokenPromise;
      const wb=new ExcelJS.Workbook();wb.creator='CustomerStudio V95';wb.subject='Data Langganan Baru';wb.title=`Data LB ${dateLabel(date)}`;wb.created=new Date();
      const ws=wb.addWorksheet('Data LB');
      ws.columns=[
        {header:'Tanggal Input LB',key:'date',width:16},{header:'Depo',key:'depo',width:16},{header:'Nama Toko',key:'shop',width:30},{header:'Alamat',key:'address',width:42},
        {header:'Kecamatan',key:'district',width:24},{header:'Kode DA',key:'da',width:16},{header:'Nama DA',key:'daName',width:28},
        {header:'Sudah Dikunjungi STE',key:'steVisited',width:22},{header:'Tanggal Kunjung STE',key:'steDate',width:20},
        {header:'Foto Toko',key:'lrr',width:34},{header:'Foto KTP',key:'ktp',width:34},{header:'Foto NPWP',key:'npwp',width:34},{header:'Foto Spesimen',key:'spc',width:34}
      ];
      ws.addRows(list.map(r=>({date:new Date(`${r.entry_date}T00:00:00+07:00`),depo:r.depo||'',shop:r.shop_name,address:r.address||'',district:r.district_label||`${r.district_code}-${r.district_name}`,da:r.da_code,daName:r.da_name||'',steVisited:(r.ste_visited||r.ste_visit_date)?'Sudah':'Belum',steDate:r.ste_visit_date?new Date(`${r.ste_visit_date}T00:00:00+07:00`):'',lrr:r.photo_lrr_file_name||'',ktp:r.photo_ktp_file_name||'',npwp:r.photo_npwp_file_name||'',spc:r.photo_spc_file_name||''})));
      ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1F4E78'}};ws.getRow(1).alignment={vertical:'middle',horizontal:'center',wrapText:true};ws.getRow(1).height=26;
      ws.getColumn(1).numFmt='dd/mm/yyyy';ws.getColumn(9).numFmt='dd/mm/yyyy';ws.views=[{state:'frozen',ySplit:1}];ws.autoFilter={from:'A1',to:'M1'};
      ws.eachRow((row,rowNumber)=>{if(rowNumber>1){row.alignment={vertical:'top',wrapText:true};row.height=30;}});
      const workbookBuffer=await wb.xlsx.writeBuffer();const zip=new JSZip();zip.file(`Data_LB_${date.replaceAll('-','')}.xlsx`,workbookBuffer);const photoFolder=zip.folder('Foto LB');const failures=[],seen=new Set();let saved=0;
      const jobs=[];for(const r of list){for(const cat of PHOTO_CATS){const id=r['photo_'+cat.toLowerCase()+'_drive_file_id'];if(!id)continue;jobs.push({r,cat,id,name:r['photo_'+cat.toLowerCase()+'_file_name']||makePhotoName(r.shop_name,cat)});}}
      let next=0;const workers=Array.from({length:Math.min(3,jobs.length)},async()=>{while(next<jobs.length){const job=jobs[next++];try{const blob=await v95DriveDownload(job.id,token);const name=zipUniqueName(photoFolder,job.name,seen);photoFolder.file(name,blob);saved++;}catch(e){failures.push(`${job.name}: ${e.message||e}`);}}});await Promise.all(workers);
      const missingPhotos=list.flatMap(r=>PHOTO_CATS.filter(cat=>!r['photo_'+cat.toLowerCase()+'_drive_file_id']).map(cat=>`${r.shop_name}: belum ada ${cat}`));
      zip.file('README.txt',[`Data Langganan Baru (LB)`,`Tanggal: ${dateLabel(date)}`,`Jumlah data: ${list.length}`,`Sudah dikunjungi STE: ${list.filter(r=>r.ste_visited||r.ste_visit_date).length}`,`Belum dikunjungi STE: ${list.filter(r=>!r.ste_visited&&!r.ste_visit_date).length}`,`Jumlah foto berhasil diunduh: ${saved}`,`Foto gagal diunduh: ${failures.length}`,`Foto belum tersedia: ${missingPhotos.length}`,'','Workbook Data_LB berisi ringkasan data dan nama file foto.','Folder Foto LB berisi foto yang berhasil diunduh dari Google Drive.'].join('\r\n'));
      if(failures.length)zip.file('Foto_Gagal.txt',failures.join('\r\n'));if(missingPhotos.length)zip.file('Foto_Belum_Tersedia.txt',missingPhotos.join('\r\n'));
      setRekapStatus('Membuat ZIP…');const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Data_LB_${date.replaceAll('-','')}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      setRekapStatus(`Export selesai: ${list.length} data LB · ${saved} foto berhasil dimasukkan · ${failures.length} foto gagal.`);if(typeof toast==='function')toast(`Export Data LB ${dateLabel(date)} berhasil dibuat.`);
    }catch(e){setRekapStatus('Export ZIP gagal: '+(e.message||e),true);alert('Export Data LB gagal: '+(e.message||e));}
    finally{if(button)button.disabled=!lbCurrentRows.length;}
  }
  function bind(){
    const form=$('v95LbEntryForm');if(form&&!form.dataset.bound){form.dataset.bound='1';form.addEventListener('submit',submitForm);}
    if($('v95LbDate'))$('v95LbDate').value=jakartaDateKey();
    const depotSelect=$('v95LbDepot');if(depotSelect&&!depotSelect.dataset.bound){depotSelect.dataset.bound='1';depotSelect.addEventListener('change',()=>{const daSelect=$('v95LbDA');if(daSelect)daSelect.value='';fillDaOptions();});}
    document.querySelectorAll('[data-v95-open-tool="v95LbEntryTool"]').forEach(btn=>{if(btn.dataset.lbMasterBound)return;btn.dataset.lbMasterBound='1';btn.addEventListener('click',()=>setTimeout(fillMasterOptions,30));});
    document.querySelectorAll('[data-v95-lb-pick]').forEach(btn=>{if(btn.dataset.bound)return;btn.dataset.bound='1';btn.addEventListener('click',()=>{const [cat,which]=btn.dataset.v95LbPick.split('-');$('v95Lb'+(which==='camera'?'Camera':'Gallery')+cat)?.click();});});
    PHOTO_CATS.forEach(cat=>['Camera','Gallery'].forEach(which=>{const input=$('v95Lb'+which+cat);if(input&&!input.dataset.bound){input.dataset.bound='1';input.addEventListener('change',e=>{const file=e.target.files?.[0]||null;if(file){$('v95Lb'+(which==='camera'?'Gallery':'Camera')+cat).value='';setPhoto(cat,file);}});}}));
    const rekapHost=$('v95LbRekapTable');if(rekapHost&&!rekapHost.dataset.steBound){rekapHost.dataset.steBound='1';rekapHost.addEventListener('change',e=>{
      const check=e.target.closest('[data-v95-lb-ste-check]');
      const date=e.target.closest('[data-v95-lb-ste-date]');
      if(check){const row=lbCurrentRows.find(r=>String(r.id)===String(check.dataset.v95LbSteCheck));if(!row)return;const checked=!!check.checked;saveSteVisit(row.id,checked?{ste_visited:true,ste_visit_date:row.ste_visit_date||jakartaDateKey()}:{ste_visited:false,ste_visit_date:null});return;}
      if(date){const value=String(date.value||'').trim();saveSteVisit(date.dataset.v95LbSteDate,{ste_visited:!!value,ste_visit_date:value||null});}
    });}
    $('v95LbRefreshDates')?.addEventListener('click',()=>loadDates(true));$('v95LbLoadRekap')?.addEventListener('click',loadRekap);$('v95LbExportDate')?.addEventListener('change',loadRekap);$('v95LbExportZip')?.addEventListener('click',exportZip);
    const oldSetPage=window.setPage;if(typeof oldSetPage==='function'&&!window.__v95LbSetPageWrapped){window.__v95LbSetPageWrapped=true;window.setPage=function(page,...args){const result=oldSetPage.apply(this,[page,...args]);if(page==='surveyLangganan')setTimeout(()=>loadDates(true),120);return result;};}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
  window.v95LoadLbDates=loadDates;window.v95LoadLbRekap=loadRekap;
})();


/* V95 Survey Langganan compact utility buttons + survey input timestamp. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  function closeSurveyUtilityPanels(){
    document.querySelectorAll('#surveyLangganan .v95-survey-utility-panel.is-open').forEach(panel=>{
      panel.classList.remove('is-open');panel.setAttribute('aria-hidden','true');
    });
    const backdrop=$('v95SurveyUtilityBackdrop');if(backdrop){backdrop.classList.remove('is-open');backdrop.setAttribute('aria-hidden','true');}
  }
  function openSurveyUtilityPanel(id){
    const panel=$(id);if(!panel)return;
    closeSurveyUtilityPanels();
    panel.classList.add('is-open');panel.setAttribute('aria-hidden','false');
    const backdrop=$('v95SurveyUtilityBackdrop');if(backdrop){backdrop.classList.add('is-open');backdrop.setAttribute('aria-hidden','false');}
    const close=panel.querySelector('[data-v95-survey-utility-close]');if(close)close.focus();
  }
  function bindSurveyUtilityButtons(){
    const page=$('surveyLangganan');if(!page||page.dataset.v95UtilityBound==='1')return;
    page.dataset.v95UtilityBound='1';
    page.addEventListener('click',e=>{
      const opener=e.target.closest('[data-v95-survey-utility-open]');
      if(opener){e.preventDefault();openSurveyUtilityPanel(opener.dataset.v95SurveyUtilityOpen);return;}
      if(e.target.closest('[data-v95-survey-utility-close]')){e.preventDefault();closeSurveyUtilityPanels();return;}
    });
    $('v95SurveyUtilityBackdrop')?.addEventListener('click',closeSurveyUtilityPanels);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&page.querySelector('.v95-survey-utility-panel.is-open'))closeSurveyUtilityPanels();});
    // Keep the normal survey export table visible; only the five utility panels are modal.
  }
  function surveyInputTimestamp(entry,history){
    return entry?.created_at||entry?.updated_at||history?.created_at||history?.updated_at||'';
  }
  function surveyInputTimestampMs(value){
    if(!value)return 0;const n=new Date(value).getTime();return Number.isFinite(n)?n:0;
  }
  function surveyInputTimestampText(value){
    if(!value)return '—';const d=new Date(value);if(!Number.isFinite(d.getTime()))return String(value);
    return new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
  }
  function surveySortByInputTime(items){
    return items.sort((a,b)=>surveyInputTimestampMs(b.inputAt)-surveyInputTimestampMs(a.inputAt)||String(a.code||'').localeCompare(String(b.code||''),'id'));
  }
  function surveyRowsToSheetWithTimestamp(rowsPreview){
    const aoa=[['No','Tanggal & Jam Input','Customer','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)','Toko Bermasalah']];
    rowsPreview.forEach((x,i)=>aoa.push([i+1,surveyInputTimestampText(x.inputAt),x.display,v95SurveyEntryValue(x.entry,'store_category'),v95SurveyEntryValue(x.entry,'road_type'),v95SurveyEntryValue(x.entry,'location_type'),v95SurveyEntryValue(x.entry,'number_code'),v95SurveyEntryValue(x.entry,'store_problem_reason')]));
    const ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=[{wch:7},{wch:22},{wch:38},{wch:24},{wch:24},{wch:22},{wch:24},{wch:30}];ws['!autofilter']={ref:`A1:H${Math.max(1,aoa.length)}`};
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hasil Survey');return wb;
  }
  window.v95SurveyRowsToSheet=surveyRowsToSheetWithTimestamp;
  window.v95SurveyPreviewExport=async function(){
    const date=$('v95SurveyExportDate')?.value||'',summary=$('v95SurveyExportSummary'),host=$('v95SurveyExportPreview'),button=$('v95SurveyExportZip');
    if(!date){v95SurveyPreviewRows=[];if(summary)summary.textContent='Belum ada tanggal survey yang dipilih.';if(host)host.innerHTML='';if(button)button.disabled=true;return;}
    const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date,created_at,updated_at',q=>q.eq('survey_date',date));
    const historyByCode=new Map();surveys.forEach(x=>{const code=String(x.customer_code);if(!historyByCode.has(code)||surveyInputTimestampMs(x.created_at)>surveyInputTimestampMs(historyByCode.get(code).created_at))historyByCode.set(code,x);});
    const codes=[...new Set(surveys.map(x=>String(x.customer_code)))];
    const [photos,surveyEntryMap]=await Promise.all([
      (async()=>{const all=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);if(!batch.length)continue;const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);all.push(...(data||[]));}return all;})(),
      v95SurveyGetInputEntries(date,codes)
    ]);
    const byCode=new Map();photos.forEach(p=>{if(!byCode.has(p.customer_code))byCode.set(p.customer_code,new Set());byCode.get(p.customer_code).add(p.category);});
    const labelMap=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);const names=rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch);names.forEach(x=>labelMap.set(x.customer_code,x.customer_label));}
    const rowsPreview=surveySortByInputTime(codes.map(code=>{
      const entry=surveyEntryMap.get(code)||null,history=historyByCode.get(code)||null;
      const label=String(labelMap.get(code)||code),display=label.startsWith(code)?label:`${code}-${label}`;
      const cats=byCode.get(code)||new Set();
      return {code,display,date,entry,history,inputAt:surveyInputTimestamp(entry,history),available:[...cats],missing:V95_STORE_CATEGORIES.filter(c=>!cats.has(c))};
    }));
    v95SurveyPreviewRows=rowsPreview;
    const inputCount=rowsPreview.filter(x=>x.entry).length;
    if(summary)summary.innerHTML=`Tanggal <b>${v95Esc(v95DateDisplay(date))}</b> · <b>${v95FormatNumber(codes.length)}</b> customer · <b>${v95FormatNumber(inputCount)}</b> memiliki hasil Input Survey · ${v95FormatNumber(rowsPreview.filter(x=>!x.missing.length).length)} customer memiliki empat kategori foto lengkap. Urutan: waktu input terbaru.`;
    if(host)host.innerHTML=`<table><thead><tr><th>No</th><th>Tanggal &amp; Jam Input</th><th>Customer</th><th>Kategori Toko</th><th>Tipe Jalan</th><th>Lokasi</th><th>Input Angka (6 digit)</th><th>Foto tersedia</th><th>Foto kurang</th><th>Toko Bermasalah</th><th>Aksi</th></tr></thead><tbody>${rowsPreview.slice(0,100).map((x,i)=>`<tr><td>${i+1}</td><td>${v95Esc(surveyInputTimestampText(x.inputAt))}</td><td>${v95Esc(x.display)}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'store_category'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'road_type'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'location_type'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'number_code'))}</td><td>${v95Esc(x.available.join(', ')||'—')}</td><td>${v95Esc(x.missing.join(', ')||'—')}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'store_problem_reason'))}</td><td><div class="v95-survey-row-actions"><button type="button" data-v95-survey-edit="${i}">${x.entry?'Edit':'Isi'}</button><button type="button" class="danger" data-v95-survey-delete="${i}">Hapus</button></div></td></tr>`).join('')}</tbody></table>${rowsPreview.length>100?`<div class="hint" style="padding:8px">Preview 100 dari ${v95FormatNumber(rowsPreview.length)} customer.</div>`:''}`;
    v95EnsureSurveyActionColumnLast(host);if(button)button.disabled=!codes.length;
  };
  window.v95SurveyExportZip=async function(){
    const date=$('v95SurveyExportDate')?.value;if(!date)return alert('Pilih tanggal survey.');if(!window.JSZip)return alert('Library ZIP belum termuat. Muat ulang halaman dan periksa koneksi internet.');
    const exportDriveToken=v95GoogleTokenIsValid()?v95GoogleAccessToken:await v95RequestGoogleTokenFromGesture();
    const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date,created_at,updated_at',q=>q.eq('survey_date',date));
    const historyByCode=new Map();surveys.forEach(x=>{const code=String(x.customer_code);if(!historyByCode.has(code)||surveyInputTimestampMs(x.created_at)>surveyInputTimestampMs(historyByCode.get(code).created_at))historyByCode.set(code,x);});
    const codes=[...new Set(surveys.map(x=>String(x.customer_code)))];if(!codes.length)return alert('Tidak ada customer pada tanggal survey ini.');
    const [allPhotos,surveyEntryMap]=await Promise.all([
      (async()=>{const all=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);all.push(...(data||[]));}return all;})(),
      v95SurveyGetInputEntries(date,codes)
    ]);
    const photoMap=new Map();allPhotos.forEach(p=>{if(!photoMap.has(p.customer_code))photoMap.set(p.customer_code,new Map());photoMap.get(p.customer_code).set(p.category,p);});
    const names=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch).forEach(x=>names.set(x.customer_code,x.customer_label));}
    const zip=new JSZip(),folder=zip.folder('Foto Toko'),listLines=[],missingLines=[];let downloaded=0,failed=0;
    async function runLimited(items,limit,task){let next=0;const workers=Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;await task(items[i],i);}});await Promise.all(workers);}
    const jobs=[],surveySheetRows=[];
    for(const code of codes){
      const label=String(names.get(code)||code),display=label.startsWith(code)?label:`${code}-${label}`;
      const entry=surveyEntryMap.get(code)||null,history=historyByCode.get(code)||null;
      const itemMap=photoMap.get(code)||new Map(),missing=V95_STORE_CATEGORIES.filter(cat=>!itemMap.has(cat));
      surveySheetRows.push({code,display,entry,history,inputAt:surveyInputTimestamp(entry,history)});
      if(missing.length)missingLines.push(`${display}: kurang ${missing.join(', ')}`);
      for(const cat of V95_STORE_CATEGORIES){const p=itemMap.get(cat);if(p)jobs.push({code,display,cat,p});}
    }
    surveySortByInputTime(surveySheetRows);
    surveySheetRows.forEach((x,i)=>listLines.push(`${i+1} | ${surveyInputTimestampText(x.inputAt)} | ${x.display}`));
    await runLimited(jobs,3,async job=>{try{const blob=await v95DriveDownload(job.p.drive_file_id,exportDriveToken);const name=job.p.file_name||`${job.display}#${job.cat}.jpg`;folder.file(name,blob);downloaded++;}catch(e){failed++;missingLines.push(`${job.display}: gagal mengunduh ${job.cat} (${e.message})`);}});
    const dateFile=v95DateDisplay(date).replaceAll('/','-');
    zip.file(`List_Customer_${dateFile}.txt`,listLines.join('\r\n'));
    const surveyWb=surveyRowsToSheetWithTimestamp(surveySheetRows),surveyBytes=XLSX.write(surveyWb,{bookType:'xlsx',type:'array',compression:true});zip.file(`Rekap_Hasil_Survey_${dateFile}.xlsx`,surveyBytes);
    const surveyText=[['No','Tanggal & Jam Input','Customer','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)','Toko Bermasalah'],...surveySheetRows.map((x,i)=>[i+1,surveyInputTimestampText(x.inputAt),x.display,v95SurveyEntryValue(x.entry,'store_category'),v95SurveyEntryValue(x.entry,'road_type'),v95SurveyEntryValue(x.entry,'location_type'),v95SurveyEntryValue(x.entry,'number_code'),v95SurveyEntryValue(x.entry,'store_problem_reason')])].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
    zip.file(`Rekap_Hasil_Survey_${dateFile}.csv`,surveyText);
    zip.file(`Rekap_Export_${dateFile}.txt`,[`Tanggal survey: ${v95DateDisplay(date)}`,`Jumlah customer: ${codes.length}`,`Urutan: tanggal dan jam input terbaru`, `Jumlah hasil Input Survey: ${surveySheetRows.filter(x=>x.entry).length}`,`Jumlah foto berhasil diunduh: ${downloaded}`,`Jumlah foto gagal: ${failed}`,'','Rekap survey tersedia dalam XLSX dan CSV.','Foto kategori belum tersedia / gagal:',...(missingLines.length?missingLines:['Semua foto kategori tersedia.'])].join('\r\n'));
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Survey_Langganan_${dateFile}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);toast(`ZIP selesai: ${v95FormatNumber(codes.length)} customer, ${v95FormatNumber(surveySheetRows.filter(x=>x.entry).length)} hasil survey, ${v95FormatNumber(downloaded)} foto.`);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindSurveyUtilityButtons,{once:true});else bindSurveyUtilityButtons();
})();
/* V95 My Maps Generator: do not execute broad database filters when page opens. */
(function v95MyMapsLazyOpen(){
  if(window.__v95MyMapsLazyOpenInstalled)return;
  window.__v95MyMapsLazyOpenInstalled=true;

  const $mm=id=>document.getElementById(id);
  const escMM=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mmRows=(sql,params=[])=>{
    // `db` is declared with top-level `let` in index.html, so it is a global lexical binding, not window.db.
    if(typeof db==='undefined'||!db)return [];
    const st=db.prepare(sql);st.bind(params);const out=[];
    try{while(st.step())out.push(st.getAsObject());}finally{st.free();}
    return out;
  };
  const mmNorm=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' ');
  // My Maps filters are Excel-style multi-selects. Never read .value directly:
  // the compatibility layer encodes multiple selections into a marker string.
  const mmSelected=id=>{
    const getter=window.v95MultiFilterValues;
    if(typeof getter==='function')return getter(id).map(v=>String(v??'').trim()).filter(Boolean);
    const value=$mm(id)?.value||'';
    return value&&!String(value).startsWith('__V95_MULTI_FILTER__')?[String(value)]:[];
  };
  const mmConditions=(includeHp=false)=>{
    const clauses=[],params=[];
    for(const [id,col] of [['mmDepo','depo'],['mmDiv','divisi'],['mmDA','da_code']]){
      const selected=mmSelected(id);
      if(selected.length){clauses.push(`upper(trim(COALESCE(a.${col},''))) IN (${selected.map(()=>'upper(trim(?))').join(',')})`);params.push(...selected);}
    }
    if(includeHp){
      const selected=mmSelected('mmHp');
      if(selected.length){clauses.push(`upper(trim(COALESCE(a.hp,''))) IN (${selected.map(()=>'upper(trim(?))').join(',')})`);params.push(...selected);}
    }
    return {clauses,params};
  };
  function mmOptions(id,label,items){
    const el=$mm(id);if(!el)return;
    const old=mmSelected(id);
    el.innerHTML=`<option value="">${label}</option>`+items.map(x=>`<option value="${escMM(x.v)}">${escMM(x.label||x.v)}</option>`).join('');
    const valid=new Set(items.map(x=>String(x.v)));
    const keep=old.filter(v=>valid.has(v));
    if(typeof window.v95SetMultiFilterValues==='function')window.v95SetMultiFilterValues(id,keep,false);
    else if(keep.length===1)el.value=keep[0];
    else el.value='';
    el.dataset.mmLoaded='1';
  }
  function mmPlaceholder(id,label){
    const el=$mm(id);if(!el)return;
    el.innerHTML=`<option value="">${label}</option>`;el.value='';el.dataset.mmLoaded='0';
  }
  function mmResetChildren(changedId){
    const children=changedId==='mmDepo'?['mmDiv','mmDA','mmHp','mmMinggu']:
      changedId==='mmDiv'?['mmDA','mmHp','mmMinggu']:
      changedId==='mmDA'?['mmHp','mmMinggu']:
      changedId==='mmHp'?['mmMinggu']:[];
    const labels={mmDiv:'Klik untuk memuat Divisi',mmDA:'Klik untuk memuat DA',mmHp:'Klik untuk memuat Rute/HP',mmMinggu:'Klik untuk memuat Pekan/Minggu'};
    children.forEach(id=>mmPlaceholder(id,labels[id]));
  }
  function mmLoadFilter(id){
    // Read the application's SQLite handle through its lexical binding.
    if(typeof db==='undefined'||!db)return;
    const el=$mm(id);if(!el||el.dataset.mmLoaded==='1')return;
    try{
      if(id==='mmDepo'){
        const list=mmRows(`SELECT DISTINCT trim(depo) v FROM assignments WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,trim(depo) COLLATE NOCASE`);
        mmOptions(id,'Semua Depo',list);return;
      }
      if(id==='mmDiv'){
        const where=[],params=[],depots=mmSelected('mmDepo');
        if(depots.length){where.push(`upper(trim(COALESCE(depo,''))) IN (${depots.map(()=>'upper(trim(?))').join(',')})`);params.push(...depots);}
        where.push(`upper(trim(COALESCE(divisi,''))) IN ('AB2','AB3','AB4','SPC BB','HGT')`);
        const list=mmRows(`SELECT DISTINCT trim(divisi) v FROM assignments WHERE ${where.join(' AND ')} ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END`,params);
        mmOptions(id,'Semua Divisi aktif',list);return;
      }
      if(id==='mmDA'){
        const {clauses,params}=mmConditions(false);clauses.push(`upper(trim(COALESCE(a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB','HGT')`);
        const where=clauses.length?'WHERE '+clauses.join(' AND '):'';
        const list=mmRows(`SELECT a.da_code v,COALESCE(MAX(NULLIF(trim(s.nama_da),'')),MAX(NULLIF(trim(a.nama_da),'')),'') nama_da,COALESCE(MIN(s.display_order),2147483647) sort_order,COALESCE(MIN(s.rowid),2147483647) sales_row FROM assignments a LEFT JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE ${where} AND trim(COALESCE(a.da_code,''))<>'' GROUP BY a.da_code ORDER BY sort_order,sales_row,a.da_code`,params);
        mmOptions(id,'Semua DA',list.map(x=>({v:x.v,label:`${x.v} — ${x.nama_da||''}`})));return;
      }
      if(id==='mmHp'){
        const {clauses,params}=mmConditions(false);clauses.push(`CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6`);clauses.push(`trim(COALESCE(a.hp,''))<>''`);
        const list=mmRows(`SELECT DISTINCT trim(a.hp) v FROM assignments a WHERE ${clauses.join(' AND ')} ORDER BY CAST(trim(a.hp) AS INTEGER),trim(a.hp)`,params);
        mmOptions(id,'Semua Rute/HP',list);return;
      }
      if(id==='mmMinggu'){
        const {clauses,params}=mmConditions(true);clauses.push(`trim(COALESCE(a.minggu,''))<>''`);
        const list=mmRows(`SELECT DISTINCT trim(a.minggu) v FROM assignments a WHERE ${clauses.join(' AND ')} ORDER BY trim(a.minggu)`,params);
        mmOptions(id,'Semua Pekan/Minggu',list);return;
      }
    }catch(err){
      console.warn('My Maps filter load failed:',id,err);
      el.dataset.mmLoaded='0';
      const labels={mmDepo:'Gagal memuat Depo · klik untuk mencoba lagi',mmDiv:'Gagal memuat Divisi · klik untuk mencoba lagi',mmDA:'Gagal memuat DA · klik untuk mencoba lagi',mmHp:'Gagal memuat Rute/HP · klik untuk mencoba lagi',mmMinggu:'Gagal memuat Pekan · klik untuk mencoba lagi'};
      mmPlaceholder(id,labels[id]||'Gagal memuat · klik untuk mencoba lagi');
      if(typeof window.toast==='function')window.toast('Gagal memuat filter My Maps: '+(err.message||err));
    }
  }
  function prepareMyMapsFilters(){
    const placeholders={mmDepo:'Klik untuk memuat Depo',mmDiv:'Klik untuk memuat Divisi',mmDA:'Klik untuk memuat DA',mmHp:'Klik untuk memuat Rute/HP',mmMinggu:'Klik untuk memuat Pekan/Minggu'};
    Object.entries(placeholders).forEach(([id,label])=>{const el=$mm(id);if(el&&!el.dataset.mmLoaded)mmPlaceholder(id,label);});
  }

  // My Maps must not call the legacy setPage branch that populates every app-wide filter.
  const previousSetPage=window.setPage;
  window.setPage=function(page,...args){
    if(page==='myMapsPage'){
      const titles={myMapsPage:'My Maps Generator'};
      if($mm('pageTitle'))$mm('pageTitle').textContent=titles[page];
      document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===page));
      document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('active',x.dataset.page===page));
      prepareMyMapsFilters();
      return;
    }
    return typeof previousSetPage==='function'?previousSetPage.apply(this,[page,...args]):undefined;
  };
  // Replace the old navigation callback which eagerly loaded all My Maps filters.
  document.querySelectorAll('.nav button').forEach(btn=>{btn.onclick=()=>window.setPage(btn.dataset.page);});
  window.fillMyMapsFilters=prepareMyMapsFilters;

  const filterIds=['mmDepo','mmDiv','mmDA','mmHp','mmMinggu'];
  filterIds.forEach(id=>{
    const el=$mm(id);if(!el||el.dataset.mmLazyBound)return;el.dataset.mmLazyBound='1';
    const load=()=>mmLoadFilter(id);
    el.addEventListener('focus',load,true);
    el.addEventListener('pointerdown',load,true);
    el.addEventListener('mousedown',load,true);
    el.addEventListener('change',event=>{
      event.stopImmediatePropagation();
      mmResetChildren(id);
    },true);
  });
  prepareMyMapsFilters();
})();

/* ---------------- V95 OFFLINE ENTRY + SQLITE BACKUP / RESTORE ----------------
   Installed in the single active V95 bundle. Do not load a second cloud bridge.
*/
(function v95InstallOfflineMode(){
  'use strict';
  const ACCESS_KEY_PREFIX='cdsV95OfflineAccess:';
  const ACCESS_MAX_AGE=30*24*60*60*1000;
  const LEGACY_MODULES=['dashboard','customers','importPage','sales','routeRecap','cover','mapPage','myMapsPage','moveRoutePage','pecahWilayah','trafficPage','masterAspPage','masterKecamatanPage','routePlannerPage','lpdPage','dwkPage','inputSurveyPage','surveyLangganan','about'];
  let offlineModeActive=false;
  const safeJson=raw=>{try{return raw?JSON.parse(raw):null}catch(_){return null}};
  const accessKey=id=>ACCESS_KEY_PREFIX+String(id||'');
  const cacheOwner=()=>{try{return String(localStorage.getItem('cdsV95CacheOwner')||'')}catch(_){return ''}};
  function legacyVerifiedAt(){
    try{const stamp=Date.parse(localStorage.getItem('cdsV95CacheUpdatedAt')||'');const age=Date.now()-stamp;return Number.isFinite(stamp)&&age>=0&&age<=ACCESS_MAX_AGE?stamp:0;}
    catch(_){return 0;}
  }
  function storedSupabaseSession(){
    try{
      const ref=new URL(V95_CFG.SUPABASE_URL).hostname.split('.')[0];
      const record=safeJson(localStorage.getItem('sb-'+ref+'-auth-token'));
      const session=record?.currentSession||record?.session||record;
      return session?.user?.id?session:null;
    }catch(_){return null;}
  }
  async function getLocalSession(){
    try{const result=await v95Client?.auth?.getSession?.();if(result?.data?.session?.user?.id)return result.data.session;}catch(_){}
    return storedSupabaseSession();
  }
  async function ensureManualCloudBridge(session,userId){
    if(window.CDS_V95_TEST_MODE)return false;
    const expectedUser=String(userId||session?.user?.id||'');
    if(!expectedUser||!V95_CFG.SUPABASE_URL||!V95_CFG.SUPABASE_PUBLISHABLE_KEY||!V95_CFG.TURSO_WORKER_URL)return false;
    try{
      if(!v95Client?.auth?.getSession){
        if(!window.supabase?.createClient)throw new Error('Library autentikasi belum termuat.');
        // Re-create only the lightweight auth + Worker bridge. No database
        // baseline, realtime subscription, or background sync is started here.
        const authClient=window.supabase.createClient(
          V95_CFG.SUPABASE_URL,V95_CFG.SUPABASE_PUBLISHABLE_KEY,
          {auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:v95AuthAwareFetch}}
        );
        v95Client=v95CreateTursoSupabaseBridge(authClient,V95_CFG.TURSO_WORKER_URL);
      }
      let current=null;
      const currentResult=await v95Client.auth.getSession();
      if(!currentResult?.error)current=currentResult?.data?.session||null;
      if(String(current?.user?.id||'')!==expectedUser){
        const supplied=session||storedSupabaseSession();
        if(String(supplied?.user?.id||'')!==expectedUser||!supplied?.access_token||!supplied?.refresh_token){
          throw new Error('Sesi cloud akun ini tidak tersedia pada browser.');
        }
        const restored=await v95Client.auth.setSession({
          access_token:supplied.access_token,refresh_token:supplied.refresh_token
        });
        if(restored?.error)throw restored.error;
        current=restored?.data?.session||null;
      }
      if(String(current?.user?.id||'')!==expectedUser||!current?.access_token){
        throw new Error('Sesi autentikasi cloud belum dapat dipulihkan.');
      }
      v95Session=current;
      try{v95BindSupabaseAuthLifecycle()}catch(_){}
      return true;
    }catch(error){
      console.warn('V95 offline manual cloud session:',error?.message||error);
      return false;
    }
  }
  function readCachedAccess(id){
    const record=safeJson(localStorage.getItem(accessKey(id)));
    if(!record)return {exists:false,profile:null,verifiedAt:0};
    if(String(record.user_id||'')!==String(id||'')||String(record.profile?.user_id||'')!==String(id||''))return {exists:true,profile:null,verifiedAt:0,invalid:true};
    const verifiedAt=Number(record.verified_at||0),age=Date.now()-verifiedAt;
    if(!Number.isFinite(age)||age<0||age>ACCESS_MAX_AGE||record.profile?.is_active!==true)return {exists:true,profile:null,verifiedAt:0,expired:true};
    return {exists:true,profile:record.profile,verifiedAt};
  }
  function buildLegacyProfile(session,id,verifiedAt){
    const meta=session?.user?.app_metadata||{};
    const claimed=Array.isArray(meta.allowed_modules)?meta.allowed_modules.map(String):[];
    const modules=claimed.length?claimed.filter(name=>name!=='userAccessPage'&&LEGACY_MODULES.includes(name)):LEGACY_MODULES.slice();
    if(!modules.length)return null;
    return {user_id:id,owner_id:String(meta.owner_id||id),email:String(session?.user?.email||''),display_name:String(session?.user?.user_metadata?.full_name||session?.user?.email||'Pengguna'),role:'USER',allowed_modules:modules,is_active:true,offline_legacy:true,offline_verified_at:verifiedAt};
  }
  function setHint(message){const hint=document.getElementById('v95OfflineOpenHint');if(hint)hint.textContent=message;}
  function v95OfflineManualCloudReady(){
    const expectedUser=String(window.CDS_V95_OFFLINE_PROFILE?.user_id||v95ActiveAccess?.user_id||'');
    return !!(db&&v95Client?.auth?.getSession&&v95Session?.user?.id
      &&(!expectedUser||String(v95Session.user.id)===expectedUser)
      &&!window.CDS_V95_TEST_MODE);
  }
  function v95RefreshOfflineManualControls(){
    // Keep both controls clickable whenever a real offline account session and
    // local DB exist. The click handler can recreate the lightweight bridge;
    // a missing bridge must not silently grey out the manual retry controls.
    const canStart=!!(db&&v95Session?.user?.id&&!window.CDS_V95_TEST_MODE);
    const bridgeReady=v95OfflineManualCloudReady();
    const busy=offlinePushInProgress||offlinePullInProgress;
    const syncButton=document.getElementById('v95SyncNow');
    const refreshButton=document.getElementById('v95RefreshData');
    const unavailable=window.CDS_V95_TEST_MODE
      ?'Mode Uji Lokal aktif: akses cloud memang dinonaktifkan.'
      :'Sesi lokal belum siap. Login dengan akun ini terlebih dahulu.';
    if(syncButton){
      syncButton.disabled=!canStart||busy;
      syncButton.title=busy?'Proses cloud sedang berjalan.'
        :bridgeReady?'Kirim antrean perubahan lokal ke Turso secara manual.'
        :canStart?'Klik untuk memulihkan sesi cloud lalu menyinkronkan antrean lokal.':unavailable;
    }
    if(refreshButton){
      refreshButton.disabled=!canStart||busy;
      refreshButton.title=busy?'Proses cloud sedang berjalan.'
        :bridgeReady?'Periksa perubahan cloud secara manual dan bertahap.'
        :canStart?'Klik untuk memulihkan sesi cloud lalu memeriksa update.':unavailable;
    }
    return bridgeReady;
  }
  window.v95RefreshOfflineManualControls=v95RefreshOfflineManualControls;

  function paintOffline(pending){
    document.documentElement.dataset.v95Mode='offline';
    let banner=document.getElementById('v95OfflineBanner');
    if(!banner){
      banner=document.createElement('div');banner.id='v95OfflineBanner';
      banner.style.cssText='position:sticky;top:0;z-index:9998;padding:7px 12px;text-align:center;background:#fff2cc;color:#744b00;border-bottom:1px solid #e5c56c;font:600 12px/1.4 system-ui,sans-serif';
      const label=document.createElement('span');label.textContent='MODE OFFLINE · database inti lokal · layanan yang masih bergantung pada cloud tidak tersedia';
      const back=document.createElement('button');back.type='button';back.textContent='Kembali ke Mode Online';back.style.cssText='margin-left:12px;padding:5px 10px;border:1px solid #9a7b35;border-radius:7px;background:#fff;color:#5b4510;font-weight:700;cursor:pointer';
      back.addEventListener('click',()=>{
        const ok=confirm('Kembali ke Mode Online? Perubahan lokal tetap disimpan di IndexedDB dan akan diproses melalui sinkronisasi setelah aplikasi berhasil terhubung kembali. Lanjutkan?');
        if(ok){back.disabled=true;back.textContent='Membuka Mode Online…';location.reload();}
      });
      banner.append(label,back);document.body.prepend(banner);
    }
    banner.hidden=false;
    const status=document.getElementById('dbStatus');if(status)status.textContent='MODE OFFLINE · SQLite lokal aktif · '+Number(pending||0).toLocaleString('id-ID')+' perubahan menunggu sinkronisasi';
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Database inti berjalan pada SQLite lokal dan tersimpan ke IndexedDB. Akses Worker/Turso dan Supabase REST ditahan; fitur tambahan yang belum memiliki tabel lokal (misalnya arsip survey/foto dan beberapa form cloud) belum dapat digunakan Offline. Gunakan “Kembali ke Mode Online” untuk menyambungkan kembali.';
    const syncButton=document.getElementById('v95SyncNow');
    if(syncButton){
      syncButton.onclick=async()=>{
        try{await v95SyncAllPendingChanges();}
        catch(error){v95SetCloudStatus('Mode Offline · sinkronisasi tertunda · '+(error.message||String(error)),false);alert('Sinkronisasi belum tuntas: '+(error.message||error));}
      };
    }
    const refreshButton=document.getElementById('v95RefreshData');
    if(refreshButton){
      refreshButton.onclick=()=>v95RefreshCloudDatabase().catch(error=>alert('Pembaruan database gagal: '+(error.message||error)));
    }
    v95RefreshOfflineManualControls();
    const deviceButton=document.getElementById('v95DeviceOfflineButton');if(deviceButton){deviceButton.disabled=true;deviceButton.textContent='Mode Offline Aktif';deviceButton.title='Mode Offline hanya berlaku di browser/perangkat ini';}
    const backup=document.getElementById('backupBtn');if(backup)backup.disabled=!db;
    const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=!db;
  }
  const originalCanUseCloudActions=v95CanUseCloudActions;
  const originalSyncChanges=v95SyncChanges;
  const originalSyncAll=v95SyncAllPendingChanges;
  const originalPullChanges=v95PullCloudChanges;
  const originalRunBackgroundSync=v95RunBackgroundSync;
  const originalIntegrityAudit=v95RunIntegrityAudit;
  const originalScheduleBackgroundSync=v95ScheduleBackgroundSync;
  const originalStartRealtimeSync=v95StartRealtimeSync;
  const originalRefreshCloudDatabase=v95RefreshCloudDatabase;
  const originalRetryTursoBaseline=v95RetryTursoBaseline;
  const originalWindowFetch=window.fetch.bind(window);
  let offlineNetworkGuardInstalled=false;
  let offlinePushInProgress=false;
  let offlinePullInProgress=false;
  let offlinePullUiRefreshPending=false;
  function installOfflineNetworkGuard(){
    if(offlineNetworkGuardInstalled)return;
    offlineNetworkGuardInstalled=true;
    window.fetch=function(input,init){
      let url='';
      try{url=new URL((typeof Request!=='undefined'&&input instanceof Request)?input.url:String(input),window.location.href).href;}catch(_){url=String(input||'');}
      const lower=url.toLowerCase();
      let workerBase=String(V95_CFG.TURSO_WORKER_URL||'').toLowerCase();
      let supabaseBase=String(V95_CFG.SUPABASE_URL||'').toLowerCase();
      if(workerBase.endsWith('/'))workerBase=workerBase.slice(0,-1);
      if(supabaseBase.endsWith('/'))supabaseBase=supabaseBase.slice(0,-1);
      const isWorker=!!workerBase&&lower.startsWith(workerBase);
      const isSupabaseRest=!!supabaseBase&&lower.startsWith(supabaseBase+'/rest/v1/');
      const workerPath=isWorker?lower.slice(workerBase.length).split('?')[0]:'';
      const workerMethod=String(init?.method||(typeof Request!=='undefined'&&input instanceof Request?input.method:'GET')).toUpperCase();
      const allowedOfflineSurveyPush=offlineModeActive&&offlinePushInProgress&&workerMethod==='POST'
        &&/^\/v1\/data\/[a-z0-9_-]+\/(bulk-upsert|bulk-delete-filter)$/.test(workerPath);
      const allowedOfflinePhotoMetadataPush=offlineModeActive&&offlinePushInProgress&&workerMethod==='POST'
        &&/^\/v1\/data\/customer_photos\/(insert|bulk-update)$/.test(workerPath);
      const allowedOfflinePush=allowedOfflineSurveyPush||allowedOfflinePhotoMetadataPush;
      // Manual update checks may read only bounded V95 data-search routes.
      // All other Worker calls and every direct Supabase REST call stay blocked.
      const searchRouteMatch=workerPath.match(/^\/v1\/data\/([a-z0-9_-]+)\/search$/);
      const allowedPullTable=!!searchRouteMatch&&(searchRouteMatch[1]==='v95_sync_changes'
        ||Object.prototype.hasOwnProperty.call(V95_TABLES,searchRouteMatch[1]));
      const allowedOfflineDateSummary=offlineModeActive&&offlinePullInProgress&&workerMethod==='POST'
        &&workerPath==='/v1/data/move_route_history/dates';
      const allowedOfflineSurveyDateSummary=offlineModeActive&&offlinePullInProgress&&workerMethod==='POST'
        &&workerPath==='/v1/data/customer_survey_history/dates';
      const allowedOfflinePull=offlineModeActive&&offlinePullInProgress&&workerMethod==='POST'
        &&(allowedPullTable||allowedOfflineDateSummary||allowedOfflineSurveyDateSummary);
      if(offlineModeActive&&((isWorker&&!(allowedOfflinePush||allowedOfflinePull))||isSupabaseRest)){
        window.CDS_V95_OFFLINE_BLOCKED_REQUESTS=Number(window.CDS_V95_OFFLINE_BLOCKED_REQUESTS||0)+1;
        const message='Permintaan database cloud ditahan karena Mode Offline aktif. Data operasional lokal tidak diubah.';
        return Promise.resolve(new Response(JSON.stringify({error:message,message,code:'V95_OFFLINE_BLOCKED'}),{status:503,headers:{'Content-Type':'application/json'}}));
      }
      return originalWindowFetch(input,init);
    };
  }
  // One explicit, read-only history operation may run while Offline Mode is active.
  // All other cloud reads remain blocked unless a supported manual action opens this gate.
  window.v95WithManualOfflineRead=async function(readTask){
    if(typeof readTask!=='function')throw new Error('Aksi baca offline tidak valid.');
    if(!offlineModeActive)return readTask();
    if(window.CDS_V95_TEST_MODE)throw new Error('Mode Uji Coba tidak diizinkan membaca database cloud.');
    if(!db)throw new Error('Database lokal belum siap.');
    if(!await ensureManualCloudBridge(v95Session,window.CDS_V95_OFFLINE_PROFILE?.user_id||v95Session?.user?.id)){
      throw new Error('Sesi cloud belum siap. Keluar dari Mode Offline, login online dengan akun yang sama, lalu buka Mode Offline kembali.');
    }
    if(offlinePushInProgress)throw new Error('Sinkronisasi lokal sedang berjalan. Coba lagi setelah selesai.');
    if(offlinePullInProgress)return readTask();
    offlinePullInProgress=true;
    const syncButton=document.getElementById('v95SyncNow');
    const refreshButton=document.getElementById('v95RefreshData');
    if(syncButton)syncButton.disabled=true;
    if(refreshButton)refreshButton.disabled=true;
    try{return await readTask();}
    finally{
      offlinePullInProgress=false;
      v95RefreshOfflineManualControls();
    }
  };
  window.v95FetchMoveRouteHistoryDates=async function(){
    if(!db||!v95Client||!v95Session)throw new Error('Sesi Turso atau database lokal belum siap.');
    if(offlineModeActive&&!offlinePullInProgress)throw new Error('Mode Offline: gunakan Periksa update atau Muat ulang riwayat untuk membaca daftar tanggal.');
    const auth=await v95Client.auth.getSession();
    if(auth.error)throw new Error('Memeriksa sesi untuk daftar tanggal: '+auth.error.message);
    const token=auth.data?.session?.access_token||v95Session?.access_token||'';
    if(!token)throw new Error('Token login tidak tersedia untuk membaca daftar tanggal.');
    const base=String(V95_CFG.TURSO_WORKER_URL||'').replace(/\/+$/,'');
    if(!base)throw new Error('Alamat Worker Turso belum dikonfigurasi.');
    const response=await window.fetch(base+'/v1/data/move_route_history/dates',{
      method:'POST',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:'{}'
    });
    let payload={};try{payload=await response.json()}catch(_){}
    if(!response.ok)throw new Error(payload.error||('Worker HTTP '+response.status));
    if(!Array.isArray(payload.data))throw new Error('Worker mengembalikan daftar tanggal yang tidak valid.');
    return payload.data;
  };
  window.v95FetchSurveyHistoryDates=async function(){
    if(window.CDS_V95_TEST_MODE)throw new Error('Mode Uji Lokal tidak diizinkan membaca cloud.');
    if(!db||!v95Client||!v95Session)throw new Error('Sesi cloud atau database lokal belum siap.');
    if(offlineModeActive&&!offlinePullInProgress)throw new Error('Mode Offline: gunakan tombol Muat tanggal untuk memeriksa ringkasan tanggal survey.');
    const auth=await v95Client.auth.getSession();
    if(auth.error)throw new Error('Memeriksa sesi untuk tanggal survey: '+auth.error.message);
    const token=auth.data?.session?.access_token||v95Session?.access_token||'';
    if(!token)throw new Error('Token login tidak tersedia untuk membaca tanggal survey.');
    const base=String(V95_CFG.TURSO_WORKER_URL||'').replace(/\/+$/,'');
    if(!base)throw new Error('Alamat Worker Turso belum dikonfigurasi.');
    const response=await window.fetch(base+'/v1/data/customer_survey_history/dates',{
      method:'POST',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:'{}'
    });
    let payload={};try{payload=await response.json()}catch(_){}
    if(!response.ok)throw new Error(payload.error||('Worker HTTP '+response.status));
    if(!Array.isArray(payload.data))throw new Error('Worker mengembalikan ringkasan tanggal survey yang tidak valid.');
    return payload.data;
  };
  v95CanUseCloudActions=function(){
    if(offlineModeActive)return v95OfflineManualCloudReady();
    return originalCanUseCloudActions.apply(this,arguments);
  };
  const originalSetCloudStatus=v95SetCloudStatus;
  v95SetCloudStatus=function(message,good){
    originalSetCloudStatus.apply(this,arguments);
    if(offlineModeActive){
      v95RefreshOfflineManualControls();
    }
  };
  v95SyncChanges=async function(){
    if(offlineModeActive&&!offlinePushInProgress)return {offline:true,applied:0};
    return originalSyncChanges.apply(this,arguments);
  };
  v95SyncAllPendingChanges=async function(){
    if(window.CDS_V95_TEST_MODE)throw new Error('Mode Uji Coba tidak diizinkan mengirim sinkronisasi.');
    if(!offlineModeActive)return originalSyncAll.apply(this,arguments);
    if(!db)throw new Error('Database lokal belum siap untuk sinkronisasi.');
    if(!await ensureManualCloudBridge(v95Session,window.CDS_V95_OFFLINE_PROFILE?.user_id||v95Session?.user?.id)){
      throw new Error('Sesi cloud belum siap. Keluar dari Mode Offline, login online dengan akun yang sama, lalu buka Mode Offline kembali.');
    }
    if(offlinePushInProgress)throw new Error('Sinkronisasi sedang berjalan.');
    offlinePushInProgress=true;
    try{
      const result=await originalSyncAll.apply(this,arguments);
      // Keep the offline push gate open while posting only the two survey
      // tables through their tenant-scoped bulk-upsert endpoints.
      const surveySync=typeof window.v95FieldSyncOfflineSurveyQueue==='function'
        ?await window.v95FieldSyncOfflineSurveyQueue():{synced:0,pending:0};
      const pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      const surveyPending=Number(surveySync.pending||0);
      v95SetCloudStatus('Mode Offline · sinkronisasi selesai · '+pending.toLocaleString('id-ID')+' perubahan database dan '+surveyPending.toLocaleString('id-ID')+' survey masih menunggu.',pending===0&&surveyPending===0);
      return result;
    }catch(error){
      v95SetCloudStatus('Mode Offline · sinkronisasi tertunda · '+(error.message||String(error)),false);
      throw error;
    }finally{
      offlinePushInProgress=false;
      v95RefreshOfflineManualControls();
    }
  };
  // Background pulls remain blocked in Offline Mode. Only the explicit
  // Periksa update button below may invoke the bounded cloud change feed.
  v95PullCloudChanges=async function(afterId,options){if(offlineModeActive)return {available:false,applied:0,cursor:afterId||0,hasMore:false,offline:true};return originalPullChanges.apply(this,arguments)};
  v95RunBackgroundSync=async function(){if(offlineModeActive)return {available:false,applied:0,offline:true};return originalRunBackgroundSync.apply(this,arguments)};
  v95RunIntegrityAudit=async function(){if(offlineModeActive)return {skipped:true,offline:true};return originalIntegrityAudit.apply(this,arguments)};
  v95ScheduleBackgroundSync=function(){if(offlineModeActive)return;return originalScheduleBackgroundSync.apply(this,arguments)};
  v95StartRealtimeSync=function(){if(offlineModeActive)return;return originalStartRealtimeSync.apply(this,arguments)};
  v95RefreshCloudDatabase=async function(){
    if(!offlineModeActive)return originalRefreshCloudDatabase.apply(this,arguments);
    if(window.CDS_V95_TEST_MODE)throw new Error('Mode Uji Coba tidak diizinkan memeriksa atau mengambil update cloud.');
    if(!db)throw new Error('Database lokal belum siap untuk memeriksa update.');
    if(!await ensureManualCloudBridge(v95Session,window.CDS_V95_OFFLINE_PROFILE?.user_id||v95Session?.user?.id)){
      throw new Error('Sesi cloud belum siap. Keluar dari Mode Offline, login online dengan akun yang sama, lalu buka Mode Offline kembali.');
    }
    if(offlinePushInProgress||offlinePullInProgress)throw new Error('Proses sinkronisasi lain masih berjalan. Tunggu sampai selesai.');
    if(!v95TursoCacheVerified(v95Session))throw new Error('Baseline cache Turso belum diverifikasi. Untuk menjaga RU dan mencegah unduhan ulang seluruh database, buka Mode Online saat koneksi tersedia lalu jalankan Periksa update.');
    const button=document.getElementById('v95RefreshData');
    const canUseManualCloud=v95OfflineManualCloudReady();
    offlinePullInProgress=true;
    if(button){button.disabled=true;button.textContent='↻ Memeriksa update…';}
    const syncButton=document.getElementById('v95SyncNow');if(syncButton)syncButton.disabled=true;
    try{
      if(navigator.onLine===false)throw new Error('Browser belum terhubung ke internet. Data tetap lokal; coba lagi setelah koneksi tersedia.');
      v95SetCloudStatus('Mode Offline · memeriksa perubahan cloud secara bertahap…',false);
      const cursor=typeof v95GetWorkingCloudCursor==='function'?v95GetWorkingCloudCursor():0;
      // One click reads at most 100 change-feed events. It does not push the
      // local queue, run a full baseline download, or start background sync.
      const result=await originalPullChanges(cursor,{batchSize:100});
      if(!result.available)throw new Error('Log perubahan Turso belum tersedia atau belum dapat dibaca melalui Worker.');
      if(Number(result.applied||0)>0)offlinePullUiRefreshPending=true;
      if(document.getElementById('moveRoutePage')?.classList.contains('active')
          &&typeof window.mvRefreshHistoryDateOptions==='function'){
        try{await window.mvRefreshHistoryDateOptions(true);}
        catch(dateError){
          console.warn('Memperbarui daftar tanggal riwayat:',dateError.message||dateError);
          if(typeof toast==='function')toast('Perubahan cloud diperiksa, tetapi daftar tanggal belum diperbarui: '+(dateError.message||dateError));
        }
      }
      if(!result.hasMore&&offlinePullUiRefreshPending){
        const active=document.querySelector('.page.active')?.id;
        if(document.getElementById('dashboard')?.classList.contains('active')){
          try{dashboard();}catch(e){console.warn('Refresh dashboard setelah update offline:',e.message||e);}
        }else if(active==='moveRoutePage'&&typeof window.mvLoadHistory==='function'){
          try{window.mvLoadHistory();}catch(e){console.warn('Refresh riwayat pindah rute:',e.message||e);}
        }else if(['customers','sales','cover','routeRecap'].includes(active)){
          try{setPage(active);}catch(e){console.warn('Refresh modul setelah update offline:',e.message||e);}
        }else if(active==='inputSurveyPage'&&typeof v95FieldOpenPage==='function'){
          try{v95FieldOpenPage();}catch(e){console.warn('Refresh Input Survey setelah update offline:',e.message||e);}
        }
        offlinePullUiRefreshPending=false;
      }
      const applied=Number(result.applied||0),fetched=Number(result.fetched||0);
      const status=result.hasMore
        ?'Mode Offline · '+fetched.toLocaleString('id-ID')+' perubahan diperiksa · masih ada perubahan lain; tekan Periksa update lagi.'
        :applied
          ?'Mode Offline · '+applied.toLocaleString('id-ID')+' perubahan cloud diterapkan · data lokal sudah diperbarui.'
          :'Mode Offline · data lokal sudah terbaru; tidak ada perubahan cloud baru.';
      v95SetCloudStatus(status,true);
      if(typeof toast==='function')toast(result.hasMore
        ?fetched.toLocaleString('id-ID')+' perubahan diperiksa. Masih ada data lain; tekan Periksa update lagi.'
        :applied?applied.toLocaleString('id-ID')+' perubahan cloud diterapkan.':'Data lokal sudah terbaru.');
      return result;
    }catch(error){
      v95SetCloudStatus('Mode Offline · Periksa update gagal · '+(error.message||String(error)),false);
      throw error;
    }finally{
      offlinePullInProgress=false;
      if(button)button.textContent='↻ Periksa update';
      v95RefreshOfflineManualControls();
    }
  };
  v95RetryTursoBaseline=async function(){if(offlineModeActive)throw new Error('Mode Offline aktif. Baseline Turso tidak dijalankan agar database lokal tetap aman.');return originalRetryTursoBaseline.apply(this,arguments)};

  async function openOfflineMode(button){
    const control=button||document.getElementById('v95OfflineOpenButton');
    const oldText=control?.textContent||'Buka Mode Offline · Database terakhir di komputer ini';
    if(control){control.disabled=true;control.textContent='Memeriksa database lokal…';}
    setHint('Memeriksa sesi akun, masa verifikasi, pemilik cache, dan snapshot IndexedDB…');
    v95SetAuthStatus('Perintah Mode Offline diterima. Memeriksa database lokal…');
    let candidate=null;
    try{
      if(typeof SQL==='undefined'||!SQL?.Database)throw new Error('Mesin SQLite belum siap. Muat ulang halaman dan coba kembali; database lokal tidak diubah.');
      if(typeof idbGet!=='function')throw new Error('Fungsi IndexedDB belum siap. Database lokal tidak diubah.');
      const session=await getLocalSession(),userId=String(session?.user?.id||'');
      if(!userId)throw new Error('Sesi Supabase lokal tidak ditemukan. Perangkat ini harus pernah login online dengan akun yang sama.');
      if(!cacheOwner()||cacheOwner()!==userId)throw new Error('Penanda pemilik database lokal tidak cocok dengan sesi akun ini. Cache tidak dibuka silang akun.');
      const savedAccess=readCachedAccess(userId);
      let profile=null,verifiedAt=0;
      if(savedAccess.exists){
        if(!savedAccess.profile)throw new Error(savedAccess.expired?'Verifikasi akses lokal sudah lebih dari 30 hari. Login online saat layanan pulih.':'Profil akses lokal tidak valid. Login online saat layanan pulih.');
        profile=savedAccess.profile;verifiedAt=savedAccess.verifiedAt;
      }else{
        verifiedAt=legacyVerifiedAt();
        if(!verifiedAt)throw new Error('Cache belum memiliki verifikasi akses dalam 30 hari terakhir. Login online diperlukan sebelum Mode Offline dapat digunakan.');
        profile=buildLegacyProfile(session,userId,verifiedAt);
        if(!profile)throw new Error('Tidak ada modul operasional yang dapat dipulihkan untuk akun ini.');
      }
      if(profile.is_active!==true||String(profile.user_id||'')!==userId)throw new Error('Profil akses lokal tidak aktif atau bukan milik akun ini.');
      v95Session=session;v95ActiveAccess=profile;v95ActiveOwnerId=String(profile.owner_id||userId);
      // Normal Offline Mode keeps a lightweight, manually used auth bridge.
      // Temporary Trial Mode deliberately remains isolated from all cloud access.
      if(!window.CDS_V95_TEST_MODE)await ensureManualCloudBridge(session,userId);
      // Persist the current in-memory database before restoring it as this device's offline snapshot.
      if(db&&!offlineModeActive)await v95OriginalPersist();
      const restored=await v95TryRestoreLocalCache(session);
      if(!restored)throw new Error('Database IndexedDB belum dapat dipulihkan: '+(v95CacheRestoreReason||'snapshot lokal tidak tersedia.'));
      candidate=restored.database;
      const queueUpgraded=v95InstallChangeQueue(candidate);
      const previousDb=db;
      db=candidate;
      if(restored.schemaUpgraded||queueUpgraded){
        try{await v95OriginalPersist();}catch(error){db=previousDb;throw error;}
      }
      if(previousDb&&previousDb!==candidate){try{previousDb.close()}catch(_){}}
      candidate=null;
      offlineModeActive=true;window.CDS_V95_OFFLINE_MODE=true;window.CDS_V95_OFFLINE_PROFILE=profile;
      window.CDS_V95_OFFLINE_BLOCKED_REQUESTS=0;
      installOfflineNetworkGuard();
      v95CloudReady=false;v95Hydrating=true;window.v95RoutePlannerStandaloneOnly=false;
      afterOpen();
      v95Hydrating=false;v95CloudReady=true;
      v95ShowAuthWall(false);
      const form=document.getElementById('v95LoginForm');if(form)form.style.display='block';
      const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
      window.v95ApplyUserAccessUi?.(profile);
      const pending=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue")[0]?.n||0);
      paintOffline(pending);
      const verifiedLabel=new Date(verifiedAt).toLocaleString('id-ID');
      v95SetAuthStatus('Mode Offline aktif · akses terakhir diverifikasi '+verifiedLabel+'.');
      setHint('Database lokal berhasil dibuka ('+(db.export().byteLength/1048576).toFixed(1)+' MB). Data baru disimpan di komputer ini; sinkronisasi cloud ditahan.');
      try{if(navigator.storage?.persist)await navigator.storage.persist()}catch(_){}
      if(typeof dashboard==='function'&&document.getElementById('dashboard')?.classList.contains('active')){
        try{const result=dashboard();if(result&&typeof result.catch==='function')result.catch(e=>console.warn('Dashboard offline:',e.message||e));}catch(error){console.warn('Dashboard offline:',error.message||error);}
      }
      return {offline:true,profile,verifiedAt};
    }catch(error){
      try{candidate?.close()}catch(_){}
      const message=error?.message||String(error);
      setHint('Mode Offline gagal dibuka: '+message+'. Database lokal tidak dihapus atau dikosongkan.');
      v95SetAuthStatus('Mode Offline belum dapat dibuka: '+message,true);
      console.warn('V95 offline entry failed:',error);
      return {offline:false,error:message};
    }finally{if(control){control.disabled=false;control.textContent=oldText;}}
  }
  window.v95OpenOfflineMode=openOfflineMode;
  async function refreshOfflineEntry(){
    const hint=document.getElementById('v95OfflineOpenHint');if(!hint)return;
    try{
      const session=await getLocalSession(),userId=String(session?.user?.id||'');
      if(!userId){hint.textContent='Mode Offline menunggu sesi akun yang pernah login di komputer dan browser ini.';return;}
      if(cacheOwner()!==userId){hint.textContent='Sesi akun ditemukan, tetapi pemilik database lokal berbeda atau belum tercatat. Database tidak dibuka silang akun.';return;}
      const savedAccess=readCachedAccess(userId),legacyTime=savedAccess.exists?0:legacyVerifiedAt();
      if(savedAccess.exists&&!savedAccess.profile){hint.textContent='Profil akses lokal kedaluwarsa atau tidak valid. Hubungkan internet dan login kembali; database tidak diubah.';return;}
      if(!savedAccess.profile&&!legacyTime){hint.textContent='Sesi akun ditemukan, tetapi verifikasi akses lokal lebih dari 30 hari atau belum pernah dicatat. Login online diperlukan.';return;}
      const saved=await idbGet(),size=saved?(saved.byteLength||saved.length||saved.buffer?.byteLength||0):0;
      if(!size){hint.textContent='Sesi akun cocok, tetapi snapshot SQLite belum ditemukan di IndexedDB komputer ini.';return;}
      const stamp=savedAccess.verifiedAt||legacyTime;
      hint.textContent='Database lokal ditemukan ('+(size/1048576).toFixed(1)+' MB) · verifikasi '+new Date(stamp).toLocaleString('id-ID')+'. Tekan tombol untuk membukanya tanpa koneksi cloud.';
    }catch(error){hint.textContent='Pemeriksaan database lokal gagal: '+(error.message||String(error))+'. Database tidak diubah.';}
  }
  window.v95RefreshOfflineEntry=refreshOfflineEntry;
  refreshOfflineEntry().catch(()=>{});

  function downloadBytes(bytes,fileName){
    const blob=new Blob([bytes],{type:'application/x-sqlite3'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');
    anchor.href=url;anchor.download=fileName;anchor.style.display='none';document.body.appendChild(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function backupLocalDatabase(){
    if(!db)throw new Error('Database SQLite belum terbuka.');
    const button=document.getElementById('backupBtn'),oldText=button?.textContent||'Backup SQLite';
    if(button){button.disabled=true;button.textContent='Menyiapkan backup…';}
    try{
      if(typeof SQL==='undefined'||!SQL?.Database)throw new Error('Mesin SQLite belum siap.');
      await v95OriginalPersist();
      const bytes=db.export(),checkDb=new SQL.Database(bytes);
      try{
        const integrity=rowsFromDb(checkDb,'PRAGMA integrity_check');
        if(!integrity.length||integrity.some(row=>String(row.integrity_check||Object.values(row)[0]||'').toLowerCase()!=='ok'))throw new Error('Pemeriksaan integritas SQLite gagal. Backup tidak diunduh.');
        const names=rowsFromDb(checkDb,"SELECT name FROM sqlite_master WHERE type='table'").map(row=>row.name);
        const missing=['customers','assignments','sales','area_cover'].filter(name=>!names.includes(name));
        if(missing.length)throw new Error('Tabel inti tidak ditemukan: '+missing.join(', '));
        const counts={};for(const table of ['customers','assignments','sales','area_cover'])counts[table]=Number(rowsFromDb(checkDb,'SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0);
        const p=n=>String(n).padStart(2,'0'),date=new Date(),stamp=date.getFullYear()+p(date.getMonth()+1)+p(date.getDate())+'_'+p(date.getHours())+p(date.getMinutes())+p(date.getSeconds());
        downloadBytes(bytes,'CustomerStudio_V95_Backup_'+stamp+'.sqlite');
        if(typeof toast==='function')toast('Backup SQLite berhasil · '+(bytes.byteLength/1048576).toFixed(2)+' MB');
        const status=document.getElementById('dbStatus');if(status)status.textContent=(offlineModeActive?'MODE OFFLINE · ':'')+'Backup berhasil · Customer '+counts.customers.toLocaleString('id-ID')+' · Assignments '+counts.assignments.toLocaleString('id-ID')+' · Sales '+counts.sales.toLocaleString('id-ID');
      }finally{checkDb.close();}
    }finally{if(button){button.disabled=!db;button.textContent=oldText;}}
  }
  const backupButton=document.getElementById('backupBtn');
  if(backupButton){backupButton.textContent='Backup SQLite (.sqlite)';backupButton.title='Unduh salinan database SQLite aktif setelah pemeriksaan integritas.';backupButton.onclick=()=>backupLocalDatabase().catch(error=>alert('Backup gagal: '+(error.message||error)));}
  const restoreButton=document.getElementById('restoreBtn'),restoreInput=document.getElementById('restoreFile');
  if(restoreButton){
    restoreButton.style.display='inline-flex';restoreButton.removeAttribute('tabindex');restoreButton.removeAttribute('aria-hidden');restoreButton.textContent='Pulihkan Backup';
    restoreButton.onclick=()=>restoreInput?.click();
  }
  if(restoreInput)restoreInput.onchange=async event=>{
    const file=event.target.files?.[0];if(!file)return;let candidate=null;
    try{
      if(typeof SQL==='undefined'||!SQL?.Database)throw new Error('Mesin SQLite belum siap.');
      candidate=new SQL.Database(new Uint8Array(await file.arrayBuffer()));
      const integrity=rowsFromDb(candidate,'PRAGMA integrity_check');
      if(!integrity.length||integrity.some(row=>String(row.integrity_check||Object.values(row)[0]||'').toLowerCase()!=='ok'))throw new Error('File tidak lolos pemeriksaan integritas SQLite.');
      const names=rowsFromDb(candidate,"SELECT name FROM sqlite_master WHERE type='table'").map(row=>row.name),missing=['customers','assignments','sales','area_cover'].filter(name=>!names.includes(name));
      if(missing.length)throw new Error('Tabel inti tidak ditemukan: '+missing.join(', '));
      if(!confirm('Pulihkan '+file.name+' ke browser ini? Database lokal yang aktif akan diganti. Buat backup terkini terlebih dahulu.')){candidate.close();candidate=null;return;}
      if(typeof v95EnsureLocalSchema==='function')v95EnsureLocalSchema(candidate);
      if(typeof v95InstallChangeQueue==='function')v95InstallChangeQueue(candidate);
      const previousDb=db;db=candidate;
      try{
        await v95OriginalPersist();afterOpen();
        if(previousDb&&previousDb!==candidate){try{previousDb.close()}catch(_){}}
        candidate=null;
        const pendingAfterRestore=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue")[0]?.n||0);
        if(offlineModeActive){
          paintOffline(pendingAfterRestore);
        }else{
          const status=document.getElementById('dbStatus');
          if(status)status.textContent='Backup dipulihkan lokal · '+pendingAfterRestore.toLocaleString('id-ID')+' perubahan menunggu pemeriksaan sebelum sinkronisasi';
        }
        // Never push a restored backup automatically. It may be older than the
        // cloud database; keep its queue intact until the user reviews and starts sync.
        if(typeof toast==='function')toast('Backup berhasil dipulihkan ke IndexedDB. Sinkronisasi otomatis ditahan agar data cloud tidak tertimpa backup lama.');
      }catch(error){db=previousDb;throw error;}
    }catch(error){alert('Pemulihan gagal: '+(error.message||error)+'\nDatabase aktif tidak diganti bila validasi gagal.');}
    finally{try{candidate?.close()}catch(_){}event.target.value='';}
  };
  const card=backupButton?.closest('.card');
  if(card){const note=card.querySelector('p');if(note)note.textContent='Backup berisi database SQLite aktif dan dapat dipulihkan ke browser ini. Foto yang tersimpan di Google Drive tidak termasuk file database.';}
})();



/* V95 Input Survey offline-first storage.
   Survey entry rows are held in the same local SQLite/IndexedDB database as the
   customer cache. They are pushed through the existing Worker bulk-upsert
   routes only from the explicit Sync action. Photo bytes remain Google Drive
   assets and are deliberately unavailable while offline. */
(function v95InstallInputSurveyOffline(){
  'use strict';
  const TABLE='v95_offline_survey_entries';
  const TEST=()=>!!window.CDS_V95_TEST_MODE;
  const OFFLINE=()=>!!window.CDS_V95_OFFLINE_MODE||TEST();
  const originalSave=typeof v95FieldSaveSurvey==='function'?v95FieldSaveSurvey:null;
  const originalLoadToday=typeof v95FieldLoadTodayEntry==='function'?v95FieldLoadTodayEntry:null;
  const originalLoadStatus=typeof v95FieldLoadSurveyStatusMap==='function'?v95FieldLoadSurveyStatusMap:null;
  const originalRefreshCustomers=typeof v95FieldRefreshCustomers==='function'?v95FieldRefreshCustomers:null;
  const originalOpenPage=typeof v95FieldOpenPage==='function'?v95FieldOpenPage:null;
  const originalChooseCustomer=typeof v95FieldChooseCustomer==='function'?v95FieldChooseCustomer:null;

  function ensureStore(){
    if(!db)throw new Error('Database SQLite lokal belum siap.');
    db.exec(
      'CREATE TABLE IF NOT EXISTS '+TABLE+' ('+
      'owner_id TEXT NOT NULL,'+
      'customer_code TEXT NOT NULL,'+
      'survey_date TEXT NOT NULL,'+
      'store_category TEXT NOT NULL,'+
      'road_type TEXT NOT NULL,'+
      'location_type TEXT NOT NULL,'+
      'number_code TEXT NOT NULL,'+
      'store_problem_reason TEXT,'+
      'survey_lat REAL,'+
      'survey_lon REAL,'+
      'gps_accuracy_m REAL,'+
      'gps_captured_at TEXT,'+
      'updated_at TEXT NOT NULL,'+
      'sync_status INTEGER NOT NULL DEFAULT 0,'+
      'PRIMARY KEY(owner_id,customer_code,survey_date))'
    );
    db.exec('CREATE INDEX IF NOT EXISTS idx_v95_offline_survey_date ON '+TABLE+'(owner_id,survey_date)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_v95_offline_survey_customer ON '+TABLE+'(owner_id,customer_code,survey_date)');
  }
  function ownerId(){
    const value=String(
      (typeof v95DataOwnerId==='function'?v95DataOwnerId():'')||
      window.CDS_V95_OFFLINE_PROFILE?.owner_id||
      v95Session?.user?.id||(TEST()?'__V95_TEMPORARY_TEST__':'')
    ).trim();
    if(!value)throw new Error('Pemilik data survey tidak ditemukan. Masuk kembali dengan akun yang benar.');
    return value;
  }
  function readLocal(code,date){
    ensureStore();
    return rows('SELECT * FROM '+TABLE+' WHERE owner_id=? AND customer_code=? AND survey_date=?',[ownerId(),String(code),String(date)])[0]||null;
  }
  function writeLocal(data,status){
    ensureStore();
    const uid=ownerId(),now=new Date().toISOString();
    const sql='INSERT INTO '+TABLE+'(owner_id,customer_code,survey_date,store_category,road_type,location_type,number_code,store_problem_reason,survey_lat,survey_lon,gps_accuracy_m,gps_captured_at,updated_at,sync_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) '+
      'ON CONFLICT(owner_id,customer_code,survey_date) DO UPDATE SET '+
      'store_category=excluded.store_category,road_type=excluded.road_type,location_type=excluded.location_type,number_code=excluded.number_code,store_problem_reason=excluded.store_problem_reason,survey_lat=excluded.survey_lat,survey_lon=excluded.survey_lon,gps_accuracy_m=excluded.gps_accuracy_m,gps_captured_at=excluded.gps_captured_at,updated_at=excluded.updated_at,sync_status=excluded.sync_status';
    const stmt=db.prepare(sql);
    try{
      stmt.run([
        uid,String(data.customer_code),String(data.survey_date),
        String(data.store_category||''),String(data.road_type||''),String(data.location_type||''),
        String(data.number_code||''),data.store_problem_reason||null,
        data.survey_lat==null?null:Number(data.survey_lat),
        data.survey_lon==null?null:Number(data.survey_lon),
        data.gps_accuracy_m==null?null:Number(data.gps_accuracy_m),
        data.gps_captured_at||null,now,Number(status)
      ]);
    }finally{stmt.free();}
    return readLocal(data.customer_code,data.survey_date);
  }
  async function persistLocal(){
    if(!TEST()&&typeof persist==='function')await persist();
  }
  function buildHistoryNote(data){
    const gps=data.survey_lat!==null&&data.survey_lat!==undefined?'; GPS: '+data.survey_lat+','+data.survey_lon:'';
    const problem=data.store_problem_reason?'; Toko bermasalah: '+data.store_problem_reason:'';
    return 'Kategori toko: '+data.store_category+'; Tipe jalan: '+data.road_type+'; Lokasi: '+data.location_type+'; Angka: '+data.number_code+problem+gps;
  }
  function applyEntry(data){
    if(!data)return false;
    const set=(id,value)=>{const el=document.getElementById(id);if(el)el.value=value==null?'':String(value);};
    set('v95FieldStoreCategory',data.store_category);
    set('v95FieldRoadType',data.road_type);
    set('v95FieldLocation',data.location_type);
    set('v95FieldNumberCode',data.number_code);
    set('v95FieldProblemReason',data.store_problem_reason);
    if(data.survey_lat!=null&&data.survey_lon!=null){
      v95FieldSurveyGps={lat:Number(data.survey_lat),lon:Number(data.survey_lon),accuracy:Number(data.gps_accuracy_m||0),capturedAt:data.gps_captured_at||data.updated_at||''};
      const status=document.getElementById('v95FieldSurveyGpsStatus');
      if(status)status.textContent='GPS survey tersimpan: '+v95FieldSurveyGps.lat.toFixed(6)+', '+v95FieldSurveyGps.lon.toFixed(6)+' · akurasi ±'+Math.round(v95FieldSurveyGps.accuracy)+' m';
    }else{
      v95FieldSurveyGps=null;
      const status=document.getElementById('v95FieldSurveyGpsStatus');
      if(status)status.textContent='GPS belum diambil untuk survey ini.';
    }
    v95FieldRememberLastUsedValues();
    v95FieldSavedSignature=v95FieldSurveySignature();
    v95FieldSetPhotoCardsEnabled(false);
    v95FieldSetStatus('Data survey tanggal ini sudah tersimpan di database lokal. Foto Google Drive memerlukan Mode Online.');
    return true;
  }
  function localLatestByCustomer(){
    ensureStore();
    return rows('SELECT customer_code,MAX(survey_date) AS survey_date FROM '+TABLE+' WHERE owner_id=? GROUP BY customer_code',[ownerId()]);
  }
  function mergeLocalSurveyStatus(){
    if(!db)return false;
    try{
      const local=localLatestByCustomer();
      if(!(v95FieldSurveyStatusByCustomer instanceof Map))v95FieldSurveyStatusByCustomer=new Map();
      for(const row of local){
        const code=String(row.customer_code||''),date=v95SurveyParseDate(row.survey_date);
        if(!code||!date)continue;
        const prior=v95FieldSurveyStatusByCustomer.get(code)||'';
        if(!prior||date>prior)v95FieldSurveyStatusByCustomer.set(code,date);
      }
      v95FieldSurveyStatusLoaded=true;
      v95FieldSurveyStatusUpdatedAt=Date.now();
      if(!TEST()&&typeof v95FieldPersistSurveyStatusCache==='function')v95FieldPersistSurveyStatusCache();
      if(typeof v95FieldSurveyStatusPaintState==='function')v95FieldSurveyStatusPaintState();
      return true;
    }catch(error){
      console.warn('Status survey lokal:',error.message||error);
      return false;
    }
  }
  function pendingCount(){
    try{return Number(rows('SELECT COUNT(*) AS n FROM '+TABLE+' WHERE owner_id=? AND sync_status=0',[ownerId()])[0]?.n||0);}
    catch(_){return 0;}
  }

  window.v95FieldSyncOfflineSurveyQueue=async function(){
    if(TEST())throw new Error('Mode Uji Lokal tidak diizinkan mengirim data survey ke cloud.');
    if(navigator.onLine===false)throw new Error('Tidak ada koneksi internet. Hasil survey tetap tersimpan lokal dan belum disinkronkan.');
    if(!db||!v95Client||!v95Session)throw new Error('Sesi akun untuk sinkronisasi survey belum siap.');
    const uid=ownerId();
    ensureStore();
    const queued=rows('SELECT * FROM '+TABLE+' WHERE owner_id=? AND sync_status=0 ORDER BY updated_at,customer_code,survey_date',[uid]);
    if(!queued.length)return {synced:0,pending:0};
    let synced=0;
    for(let offset=0;offset<queued.length;offset+=100){
      const batch=queued.slice(offset,offset+100);
      const entries=batch.map(x=>({
        owner_id:uid,customer_code:String(x.customer_code),survey_date:String(x.survey_date),
        store_category:x.store_category,road_type:x.road_type,location_type:x.location_type,
        number_code:String(x.number_code),store_problem_reason:x.store_problem_reason||null,
        survey_lat:x.survey_lat==null?null:Number(x.survey_lat),
        survey_lon:x.survey_lon==null?null:Number(x.survey_lon),
        gps_accuracy_m:x.gps_accuracy_m==null?null:Number(x.gps_accuracy_m),
        gps_captured_at:x.gps_captured_at||null,updated_at:x.updated_at
      }));
      const entryResult=await v95Client.from('customer_survey_entries').upsert(entries,{onConflict:'owner_id,customer_code,survey_date'});
      if(entryResult.error)throw new Error('Sinkronisasi hasil Input Survey gagal: '+entryResult.error.message);
      const history=batch.map(x=>({
        owner_id:uid,customer_code:String(x.customer_code),survey_date:String(x.survey_date),
        survey_source:'Input Survey Android',notes:buildHistoryNote(x),source_file:null,updated_at:x.updated_at
      }));
      const historyResult=await v95Client.from('customer_survey_history').upsert(history,{onConflict:'owner_id,customer_code,survey_date'});
      if(historyResult.error)throw new Error('Hasil Input Survey terkirim, tetapi riwayat tanggal gagal disinkronkan: '+historyResult.error.message);
      db.run('BEGIN');
      try{
        for(const x of batch){
          db.run('UPDATE '+TABLE+' SET sync_status=1 WHERE owner_id=? AND customer_code=? AND survey_date=?',[uid,x.customer_code,x.survey_date]);
        }
        db.run('COMMIT');
      }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
      synced+=batch.length;
      await persistLocal();
    }
    const remaining=pendingCount();
    const msg='Survey lokal tersinkron: '+synced.toLocaleString('id-ID')+' record'+(remaining?' · '+remaining.toLocaleString('id-ID')+' masih menunggu.':' · antrean kosong.');
    if(typeof v95SetCloudStatus==='function')v95SetCloudStatus('Mode '+(window.CDS_V95_OFFLINE_MODE?'Offline':'Online')+' · '+msg,true);
    if(typeof v95FieldSetStatus==='function'&&document.getElementById('v95FieldSurveySaveStatus'))v95FieldSetStatus(msg);
    if(typeof toast==='function')toast(msg);
    return {synced,pending:remaining};
  };

  if(typeof originalLoadToday==='function'){
    v95FieldLoadTodayEntry=async function(){
      if(!v95FieldSelectedCustomer)return;
      const date=document.getElementById('v95FieldSurveyDate')?.value||'';
      const local=readLocal(v95FieldSelectedCustomer.customer_code,date);
      if(local&&(OFFLINE()||Number(local.sync_status)===0)){
        applyEntry(local);
        return;
      }
      if(OFFLINE()){
        v95FieldSavedSignature='';
        v95FieldSetPhotoCardsEnabled(false);
        v95FieldSetStatus('Belum ada hasil survey tersimpan untuk customer dan tanggal ini. Isi formulir lalu tekan Simpan Data Survey.');
        return;
      }
      await originalLoadToday();
      if(v95FieldSavedSignature===v95FieldSurveySignature()){
        try{
          const data=v95FieldValidateSurvey();
          writeLocal(data,1);
          await persistLocal();
        }catch(error){console.warn('Cache lokal hasil survey:',error.message||error);}
      }
    };
  }

  if(typeof originalLoadStatus==='function'){
    v95FieldLoadSurveyStatusMap=async function(force=false){
      if(OFFLINE()){
        if(TEST())v95FieldSurveyStatusByCustomer=new Map();
        else{try{v95FieldRestoreSurveyStatusCache();}catch(_){}}
        const ok=mergeLocalSurveyStatus();
        return ok||!!v95FieldSurveyStatusLoaded;
      }
      const result=await originalLoadStatus(force);
      mergeLocalSurveyStatus();
      return result;
    };
  }

  if(typeof originalRefreshCustomers==='function'){
    v95FieldRefreshCustomers=async function(){
      if(OFFLINE()&&db){
        const ready=v95CloudReady;
        v95CloudReady=true;
        try{return await originalRefreshCustomers.apply(this,arguments);}
        finally{v95CloudReady=ready;}
      }
      return originalRefreshCustomers.apply(this,arguments);
    };
  }

  if(typeof originalOpenPage==='function'){
    v95FieldOpenPage=function(){
      if(OFFLINE()&&db){
        ensureStore();
        v95FieldRefreshCustomers().catch(error=>console.warn('Refresh customer Input Survey lokal:',error.message||error));
        return;
      }
      return originalOpenPage.apply(this,arguments);
    };
  }

  if(typeof originalChooseCustomer==='function'){
    v95FieldChooseCustomer=async function(code){
      if(!OFFLINE())return originalChooseCustomer.apply(this,arguments);
      const selected=v95FieldActiveCustomers.find(x=>x.customer_code===String(code));
      if(!selected)return;
      ensureStore();
      v95FieldSelectedCustomer=selected;
      v95FieldSavedSignature='';
      v95FieldSurveyGps=null;
      const gpsStatus=document.getElementById('v95FieldSurveyGpsStatus');
      if(gpsStatus)gpsStatus.textContent='Belum diambil. Gunakan GPS HP Android saat berada di lokasi toko.';
      const search=document.getElementById('v95FieldSurveySearch');
      if(search)search.value=selected.customer_code+' - '+selected.customer_label;
      const suggestions=document.getElementById('v95FieldSurveyCustomerResults');
      if(suggestions)suggestions.innerHTML='';
      const badge=document.getElementById('v95FieldSurveySelected');
      if(badge)badge.innerHTML='<b>'+v95Esc(selected.customer_code)+' · '+v95Esc(selected.customer_label)+'</b><span>'+v95Esc(selected.depo||'-')+' · '+v95Esc(selected.divisi||'-')+'</span><span>'+v95Esc(selected.kecamatan||'-')+' · '+v95Esc(selected.kelurahan||'-')+'</span>'+(selected.lat!==null&&selected.lon!==null?'<span>GPS toko: '+selected.lat.toFixed(6)+', '+selected.lon.toFixed(6)+'</span>':'<span>Koordinat toko belum tersedia pada database.</span>');
      const form=document.getElementById('v95FieldSurveyFormPanel');
      const photos=document.getElementById('v95FieldSurveyPhotosPanel');
      if(form)form.hidden=false;
      if(photos)photos.hidden=false;
      v95FieldApplyLastUsedValues();
      document.getElementById('v95FieldSurveyDate').value=v95FieldLocalToday();
      v95FieldSetStatus('Mode Offline: isi data survey. Data akan disimpan di database lokal perangkat ini.');
      v95FieldRenderPhotoCardShell();
      v95FieldClearPhotoUrls();
      v95FieldSetPhotoCardsEnabled(false);
      const photoStatus=document.getElementById('v95FieldSurveyPhotoStatus');
      if(photoStatus)photoStatus.textContent='Upload foto KTP/NPWP dan foto toko memerlukan Mode Online karena file disimpan ke Google Drive.';
      await v95FieldLoadTodayEntry();
    };
  }

  if(originalSave){
    v95FieldSaveSurvey=async function(){
      const button=document.getElementById('v95FieldSurveySave');
      let data;
      try{
        data=v95FieldValidateSurvey();
        if(button){button.disabled=true;button.textContent='Menyimpan lokal…';}
        const localOnly=OFFLINE()||navigator.onLine===false;
        if(localOnly){
          writeLocal(data,TEST()?2:0);
          await persistLocal();
          v95FieldRememberLastUsedValues();
          v95FieldSavedSignature=v95FieldSurveySignature();
          v95FieldSetPhotoCardsEnabled(false);
          const photoNote=document.getElementById('v95FieldSurveyPhotoStatus');
          if(photoNote)photoNote.textContent='Upload foto KTP/NPWP dan foto toko memerlukan Mode Online karena file disimpan ke Google Drive.';
          const pending=TEST()?0:pendingCount();
          v95FieldSetStatus(TEST()
            ?'Mode Uji Sementara: survey tersimpan di memori sementara dan tidak akan disimpan setelah aplikasi ditutup.'
            :'Survey tersimpan di SQLite/IndexedDB lokal · '+pending.toLocaleString('id-ID')+' record menunggu sinkronisasi. Foto Google Drive menyusul saat Online.');
          v95FieldSetSurveyStatusForCustomer(data.customer_code,data.survey_date);
          const info=document.getElementById('v95FieldSurveySearchInfo');
          if(info&&!TEST())info.textContent=String(info.textContent||'')+' · Antrean survey lokal: '+pending.toLocaleString('id-ID')+' menunggu sinkronisasi.';
          if(typeof toast==='function')toast('Data survey tersimpan lokal.');
          return;
        }
        if(!v95CloudReady||!v95Session||!v95Client)throw new Error('Koneksi cloud belum siap. Aktifkan Mode Offline untuk menyimpan data secara lokal.');
        const record={owner_id:ownerId(),...data,updated_at:new Date().toISOString()};
        const entryResult=await v95Client.from('customer_survey_entries').upsert(record,{onConflict:'owner_id,customer_code,survey_date'});
        if(entryResult.error)throw new Error(entryResult.error.message);
        await v95UpsertSurveyRecord(data.customer_code,data.survey_date,'Input Survey Android',buildHistoryNote(data),'');
        writeLocal(data,1);
        await persistLocal();
        v95FieldRememberLastUsedValues();
        v95FieldSavedSignature=v95FieldSurveySignature();
        v95FieldSetPhotoCardsEnabled(true);
        v95FieldSetStatus('Survey tersimpan di cloud dan cache lokal · '+v95DateDisplay(data.survey_date)+'. Foto dapat diunggah sekarang.');
        v95FieldSetSurveyStatusForCustomer(data.customer_code,data.survey_date);
        v95DashboardCache.at=0;
        if(typeof toast==='function')toast('Data survey tersimpan.');
      }catch(error){
        if(data&&db){
          try{
            writeLocal(data,TEST()?2:0);
            await persistLocal();
            v95FieldSavedSignature=v95FieldSurveySignature();
            v95FieldSetPhotoCardsEnabled(false);
            const pending=TEST()?0:pendingCount();
            v95FieldSetStatus('Cloud belum berhasil menyimpan. Data aman di SQLite/IndexedDB lokal · '+pending.toLocaleString('id-ID')+' menunggu sinkronisasi. '+(error.message||error),true);
            if(typeof toast==='function')toast('Survey disimpan lokal; sinkronkan saat cloud tersedia.');
            return;
          }catch(localError){console.error('Fallback simpan survey lokal:',localError);}
        }
        v95FieldSetStatus(error.message||String(error),true);
        alert('Penyimpanan data survey gagal: '+(error.message||error));
      }finally{
        if(button){button.disabled=false;button.textContent='Simpan Data Survey';}
      }
    };
  }

  if(typeof v95SyncAllPendingChanges==='function'){
    const previousSyncAll=v95SyncAllPendingChanges;
    v95SyncAllPendingChanges=async function(){
      if(!window.CDS_V95_OFFLINE_MODE){
        const result=await previousSyncAll.apply(this,arguments);
        if(!TEST())await window.v95FieldSyncOfflineSurveyQueue();
        return result;
      }
      return previousSyncAll.apply(this,arguments);
    };
    window.v95SyncAllPendingChanges=v95SyncAllPendingChanges;
  }
  window.v95FieldOfflineSurveyPendingCount=pendingCount;
  const footer=document.querySelector('#inputSurveyPage .v95-field-survey-footer span');
  if(footer)footer.textContent='Hasil Input Survey disimpan di SQLite lokal saat Offline dan masuk antrean Sinkronkan. Foto KTP/NPWP dan foto toko disimpan ke Google Drive saat Online.';
})();



/* V95 Offline Drive bridge: the Internet remains available for Google Drive,
   maps, GPS and CDN resources. Only database traffic is held locally until
   the user explicitly synchronizes metadata through the Worker. */
(function v95InstallOfflineDriveForSurvey(){
  'use strict';
  const PHOTO_TABLE='v95_offline_survey_photos';
  const TEST=()=>!!window.CDS_V95_TEST_MODE;
  const OFFLINE=()=>!!window.CDS_V95_OFFLINE_MODE||TEST();
  const previousRender=typeof v95FieldRenderPhotos==='function'?v95FieldRenderPhotos:null;
  const previousUpload=typeof v95UploadPhoto==='function'?v95UploadPhoto:null;
  const previousIdentityUpload=typeof v95UploadIdentityPhoto==='function'?v95UploadIdentityPhoto:null;
  const previousChoose=typeof v95FieldChooseCustomer==='function'?v95FieldChooseCustomer:null;

  function owner(){
    const value=String((typeof v95DataOwnerId==='function'?v95DataOwnerId():'')||
      window.CDS_V95_OFFLINE_PROFILE?.owner_id||v95Session?.user?.id||'').trim();
    if(!value)throw new Error('Pemilik metadata foto tidak ditemukan.');
    return value;
  }
  function ensurePhotoStore(){
    if(!db)throw new Error('Database SQLite lokal belum siap.');
    db.exec(
      'CREATE TABLE IF NOT EXISTS '+PHOTO_TABLE+' ('+
      'id INTEGER PRIMARY KEY AUTOINCREMENT,'+
      'owner_id TEXT NOT NULL,customer_code TEXT NOT NULL,photo_type TEXT NOT NULL,'+
      'category TEXT,drive_file_id TEXT NOT NULL UNIQUE,file_name TEXT NOT NULL,'+
      'mime_type TEXT,file_size_bytes INTEGER,captured_at TEXT NOT NULL,notes TEXT,'+
      'is_latest INTEGER NOT NULL DEFAULT 1,sync_status INTEGER NOT NULL DEFAULT 1)'
    );
    db.exec('CREATE INDEX IF NOT EXISTS idx_v95_offline_photo_customer ON '+PHOTO_TABLE+'(owner_id,customer_code,captured_at)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_v95_offline_photo_queue ON '+PHOTO_TABLE+'(owner_id,sync_status,captured_at)');
  }
  function photoRows(code){
    ensurePhotoStore();
    return rows('SELECT * FROM '+PHOTO_TABLE+' WHERE owner_id=? AND customer_code=? ORDER BY captured_at DESC,id DESC',[owner(),String(code)]);
  }
  function driveFoldersCacheKey(){
    return 'CustomerStudioV95:offlineDriveFolders:'+owner();
  }
  async function offlineDriveFolders(token){
    let cached=null;
    try{cached=JSON.parse(localStorage.getItem(driveFoldersCacheKey())||'null');}catch(_){}
    if(cached?.store&&cached?.visit)return cached;
    const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();
    if(!root)throw new Error('Folder utama Google Drive belum diatur pada konfigurasi aplikasi.');
    const [store,visit]=await Promise.all([
      v95DriveFindOrCreateFolder(token,root,'Foto Toko'),
      v95DriveFindOrCreateFolder(token,root,'Foto Kunjungan')
    ]);
    const result={store,visit};
    try{localStorage.setItem(driveFoldersCacheKey(),JSON.stringify(result));}catch(_){}
    return result;
  }
  function savePhotoMetadata(meta,syncStatus){
    ensurePhotoStore();
    const uid=owner();
    if(meta.is_latest){
      db.run("UPDATE "+PHOTO_TABLE+" SET is_latest=0 WHERE owner_id=? AND customer_code=? AND photo_type=? AND IFNULL(category,'')=IFNULL(?,'')",
        [uid,meta.customer_code,meta.photo_type,meta.category||null]);
    }
    const stmt=db.prepare(
      'INSERT INTO '+PHOTO_TABLE+'(owner_id,customer_code,photo_type,category,drive_file_id,file_name,mime_type,file_size_bytes,captured_at,notes,is_latest,sync_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) '+
      'ON CONFLICT(drive_file_id) DO UPDATE SET owner_id=excluded.owner_id,customer_code=excluded.customer_code,photo_type=excluded.photo_type,category=excluded.category,file_name=excluded.file_name,mime_type=excluded.mime_type,file_size_bytes=excluded.file_size_bytes,captured_at=excluded.captured_at,notes=excluded.notes,is_latest=excluded.is_latest,sync_status=MIN('+PHOTO_TABLE+'.sync_status,excluded.sync_status)'
    );
    try{
      stmt.run([uid,meta.customer_code,meta.photo_type,meta.category||null,meta.drive_file_id,meta.file_name,
        meta.mime_type||'image/jpeg',Number(meta.file_size_bytes||0),meta.captured_at,meta.notes||null,
        meta.is_latest?1:0,Number(syncStatus)]);
    }finally{stmt.free();}
  }
  function driveFileCategory(name){
    const value=String(name||'').toUpperCase();
    for(const cat of ['LRR','DLM','CHL','PJG','KTP','NPWP']){
      if(value.endsWith('#'+cat+'.JPG')||value.endsWith('#'+cat))return cat;
    }
    return null;
  }
  async function listDriveCustomerFiles(token,folderId,code){
    const slash=String.fromCharCode(92);
    const safeCode=String(code).split("'").join(slash+"'"),
      q="'"+folderId+"' in parents and name contains '"+safeCode+"' and trashed=false";
    const params=new URLSearchParams({
      q,pageSize:'1000',orderBy:'createdTime desc',
      fields:'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,parents)',
      supportsAllDrives:'true',includeItemsFromAllDrives:'true'
    });
    const response=await fetch('https://www.googleapis.com/drive/v3/files?'+params.toString(),{
      headers:{Authorization:'Bearer '+token}
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.error?.message||'Gagal membaca daftar foto Google Drive.');
    return result.files||[];
  }
  function cacheDriveFiles(code,files){
    const grouped=new Map();
    for(const file of (files||[])){
      const cat=driveFileCategory(file.name);
      if(!cat||!file.id)continue;
      const type=(cat==='KTP'||cat==='NPWP')?'IDENTITY':'STORE';
      const key=type+'|'+cat;
      if(!grouped.has(key))grouped.set(key,[]);
      grouped.get(key).push(file);
    }
    for(const [key,list] of grouped){
      list.sort((a,b)=>String(b.createdTime||b.modifiedTime||'').localeCompare(String(a.createdTime||a.modifiedTime||'')));
      list.forEach((file,index)=>{
        const parts=key.split('|'),type=parts[0],cat=parts[1];
        const old=photoRows(code).find(x=>String(x.drive_file_id)===String(file.id));
        savePhotoMetadata({
          customer_code:String(code),photo_type:type,category:cat,drive_file_id:String(file.id),
          file_name:String(file.name||''),mime_type:String(file.mimeType||'image/jpeg'),
          file_size_bytes:Number(file.size||0),
          captured_at:String(file.createdTime||file.modifiedTime||new Date().toISOString()),
          notes:old?.notes||null,is_latest:index===0
        },old?Number(old.sync_status):1);
      });
    }
  }
  function paintCards(records,token,message){
    v95FieldClearPhotoUrls();
    const categories=[['LRR','STORE'],['DLM','STORE'],['CHL','STORE'],['PJG','STORE'],['KTP','IDENTITY'],['NPWP','IDENTITY']];
    for(const [cat,type] of categories){
      const matches=(records||[]).filter(x=>String(x.photo_type)===type&&String(x.category||'')===cat);
      const item=matches.find(x=>Number(x.is_latest)===1)||matches[0]||null;
      const img=document.getElementById('v95FieldThumb_'+cat),
        name=document.getElementById('v95FieldPhotoName_'+cat),
        label=document.getElementById('v95FieldThumbText_'+cat);
      if(!img||!name||!label)continue;
      if(!item){
        img.style.display='none';label.style.display='flex';label.textContent='Belum ada foto';name.textContent='Belum diunggah';continue;
      }
      name.textContent=item.file_name||'Foto tersimpan di Google Drive';
      if(!token){
        img.style.display='none';label.style.display='flex';label.textContent='Izin Google Drive diperlukan';continue;
      }
      const cached=v95DriveBlobCache.get(item.drive_file_id);
      const load=cached?Promise.resolve(cached):v95DriveDownload(item.drive_file_id);
      load.then(blob=>{
        v95DriveBlobCache.set(item.drive_file_id,blob);
        const url=URL.createObjectURL(blob);v95FieldPhotoObjectUrls.push(url);
        img.onload=()=>{img.style.display='block';label.style.display='none';};
        img.onerror=()=>{img.style.display='none';label.style.display='flex';label.textContent='Preview gagal ditampilkan';};
        img.src=url;
      }).catch(error=>{
        img.style.display='none';label.style.display='flex';label.textContent='Gagal membuka foto: '+(error.message||error);
      });
    }
    const note=document.getElementById('v95FieldSurveyPhotoStatus');
    if(note)note.textContent=message||'File foto diakses langsung dari Google Drive. Metadata berada di database lokal.';
  }
  async function renderOfflinePhotos(){
    if(!v95FieldSelectedCustomer)return;
    ensurePhotoStore();
    const code=String(v95FieldSelectedCustomer.customer_code);
    let token='';
    try{
      if(v95GoogleTokenIsValid()&&v95GoogleDriveReadScopeInSession())token=v95GoogleAccessToken;
      else if(v95GoogleDriveReadScopeInSession())token=await v95RequestGoogleDriveReadTokenFromGesture();
      else token=v95GoogleTokenIsValid()?v95GoogleAccessToken:await v95RequestGoogleTokenFromGesture();
    }catch(error){
      paintCards(photoRows(code),null,'Izin Google Drive belum diberikan. Data survey tetap tersedia lokal.');
      return;
    }
    try{
      const folders=await offlineDriveFolders(token);
      const files=await listDriveCustomerFiles(token,folders.store,code);
      cacheDriveFiles(code,files);
      const records=photoRows(code);
      await persist();
      paintCards(records,token,files.length
        ?'Mode Offline: file dibaca langsung dari Google Drive melalui internet; metadata disimpan di SQLite lokal.'
        :'Belum ada foto untuk customer ini di Google Drive.');
    }catch(error){
      paintCards(photoRows(code),token,'Google Drive belum dapat diperbarui: '+(error.message||error)+' · memakai cache foto lokal bila tersedia.');
    }
  }
  async function uploadOfflineStorePhoto(code,category,file){
    if(TEST())throw new Error('Mode Uji Sementara tidak diizinkan mengunggah foto permanen.');
    if(navigator.onLine===false)throw new Error('Internet belum tersedia. Data survey tetap tersimpan lokal; upload foto dapat dicoba lagi setelah internet pulih.');
    const cat=String(category||'').toUpperCase();
    if(!['LRR','DLM','CHL','PJG'].includes(cat))throw new Error('Kategori foto toko tidak valid.');
    const token=await v95GetGoogleToken(),folders=await offlineDriveFolders(token),folderId=folders.store;
    const customer=v95FieldSelectedCustomer||v95FieldActiveCustomers.find(x=>x.customer_code===String(code))||{};
    const label=v95SafeName(String(customer.customer_label||code));
    const blob=await v95CompressImage(file),date=new Date();
    const existing=await listDriveCustomerFiles(token,folderId,code);
    const existingCategories=existing.map(x=>driveFileCategory(x.name)).filter(Boolean);
    const categories=v95StorePhotoUploadTargets(cat,existingCategories);
    const saved=[];
    for(const targetCat of categories){
      const name=String(code)+'-'+label+'#'+targetCat+'.jpg';
      let uploaded=null;
      try{
        uploaded=await v95DriveUpload(token,folderId,name,blob);
        savePhotoMetadata({
          customer_code:String(code),photo_type:'STORE',category:targetCat,drive_file_id:String(uploaded.id),
          file_name:name,mime_type:uploaded.mimeType||'image/jpeg',file_size_bytes:Number(uploaded.size||blob.size),
          captured_at:uploaded.createdTime||date.toISOString(),notes:null,is_latest:true
        },0);
        saved.push(name);
      }catch(error){
        if(uploaded?.id){try{await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(uploaded.id),{method:'DELETE',headers:{Authorization:'Bearer '+token}})}catch(_){}}
        throw error;
      }
    }
    await persist();
    await renderOfflinePhotos();
    if(typeof toast==='function')toast('Foto '+saved.join(' + ')+' tersimpan di Google Drive; metadata mengantre secara lokal.');
    return saved.join(' + ');
  }
  async function uploadOfflineIdentityPhoto(code,category,file){
    if(TEST())throw new Error('Mode Uji Sementara tidak diizinkan mengunggah foto permanen.');
    if(navigator.onLine===false)throw new Error('Internet belum tersedia. Upload foto memerlukan koneksi internet.');
    if(!['KTP','NPWP'].includes(category))throw new Error('Kategori identitas tidak valid.');
    const token=await v95GetGoogleToken(),folders=await offlineDriveFolders(token);
    const customer=v95FieldSelectedCustomer||v95FieldActiveCustomers.find(x=>x.customer_code===String(code))||{};
    const label=v95SafeName(String(customer.customer_label||code));
    const blob=await v95CompressImage(file),name=String(code)+'-'+label+'#'+category+'.jpg';
    let uploaded=null;
    try{
      uploaded=await v95DriveUpload(token,folders.store,name,blob);
      savePhotoMetadata({
        customer_code:String(code),photo_type:'IDENTITY',category,drive_file_id:String(uploaded.id),
        file_name:name,mime_type:uploaded.mimeType||'image/jpeg',file_size_bytes:Number(uploaded.size||blob.size),
        captured_at:uploaded.createdTime||new Date().toISOString(),notes:null,is_latest:true
      },0);
      await persist();
    }catch(error){
      if(uploaded?.id){try{await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(uploaded.id),{method:'DELETE',headers:{Authorization:'Bearer '+token}})}catch(_){}}
      throw error;
    }
    await renderOfflinePhotos();
    if(typeof toast==='function')toast('Foto '+category+' tersimpan di Google Drive; metadata mengantre secara lokal.');
    return name;
  }

  window.v95FieldSyncOfflinePhotoQueue=async function(){
    if(TEST())throw new Error('Mode Uji Sementara tidak diizinkan menyinkronkan metadata foto.');
    if(navigator.onLine===false)throw new Error('Internet belum tersedia. Metadata foto tetap mengantre di database lokal.');
    ensurePhotoStore();
    const uid=owner(),queue=rows('SELECT * FROM '+PHOTO_TABLE+' WHERE owner_id=? AND sync_status=0 ORDER BY captured_at,id',[uid]);
    let synced=0;
    for(const item of queue){
      if(item.is_latest){
        const update=await v95Client.from('customer_photos').update({is_latest:false})
          .eq('owner_id',uid).eq('customer_code',item.customer_code)
          .eq('photo_type',item.photo_type).eq('category',item.category).eq('is_latest',true);
        if(update.error)throw new Error('Gagal memperbarui metadata foto lama '+item.file_name+': '+update.error.message);
      }
      const meta={
        owner_id:uid,customer_code:item.customer_code,photo_type:item.photo_type,category:item.category||null,
        drive_file_id:item.drive_file_id,file_name:item.file_name,mime_type:item.mime_type||'image/jpeg',
        file_size_bytes:Number(item.file_size_bytes||0),captured_at:item.captured_at,
        notes:item.notes||null,is_latest:Number(item.is_latest)===1
      };
      const insert=await v95Client.from('customer_photos').insert(meta);
      if(insert.error)throw new Error('Gagal menyinkronkan metadata foto '+item.file_name+': '+insert.error.message);
      db.run('UPDATE '+PHOTO_TABLE+' SET sync_status=1 WHERE owner_id=? AND drive_file_id=?',[uid,item.drive_file_id]);
      synced++;
      await persist();
    }
    return {synced,pending:Number(rows('SELECT COUNT(*) AS n FROM '+PHOTO_TABLE+' WHERE owner_id=? AND sync_status=0',[uid])[0]?.n||0)};
  };

  const previousSurveyQueue=window.v95FieldSyncOfflineSurveyQueue;
  if(typeof previousSurveyQueue==='function'){
    window.v95FieldSyncOfflineSurveyQueue=async function(){
      const survey=await previousSurveyQueue();
      const photos=await window.v95FieldSyncOfflinePhotoQueue();
      return {...(survey||{}),photosSynced:photos.synced,photosPending:photos.pending};
    };
  }
  if(typeof previousRender==='function'){
    v95FieldRenderPhotos=async function(){
      if(OFFLINE())return renderOfflinePhotos();
      const result=await previousRender.apply(this,arguments);
      try{
        ensurePhotoStore();
        for(const item of (v95FieldPhotoMetadata||[])){
          savePhotoMetadata({
            customer_code:String(item.customer_code),photo_type:String(item.photo_type),
            category:item.category||null,drive_file_id:String(item.drive_file_id),file_name:String(item.file_name||''),
            mime_type:String(item.mime_type||'image/jpeg'),file_size_bytes:Number(item.file_size_bytes||0),
            captured_at:String(item.captured_at||new Date().toISOString()),notes:item.notes||null,is_latest:!!item.is_latest
          },1);
        }
        await persist();
      }catch(error){console.warn('Cache metadata foto lokal:',error.message||error);}
      return result;
    };
  }
  if(typeof previousUpload==='function'){
    v95UploadPhoto=async function(code,type,categoryOverride=null,fileOverride=null){
      if(OFFLINE())return uploadOfflineStorePhoto(code,categoryOverride,fileOverride);
      return previousUpload.apply(this,arguments);
    };
  }
  if(typeof previousIdentityUpload==='function'){
    v95UploadIdentityPhoto=async function(code,category,fileOverride=null){
      if(OFFLINE())return uploadOfflineIdentityPhoto(code,category,fileOverride);
      return previousIdentityUpload.apply(this,arguments);
    };
  }
  if(typeof previousChoose==='function'){
    v95FieldChooseCustomer=async function(code){
      if(!OFFLINE()||TEST())return previousChoose.apply(this,arguments);
      // Ask Google OAuth during the customer-selection gesture. This opens no database connection.
      let driveToken=null;
      try{
        // Request both read and write Drive scopes in one user gesture so
        // existing thumbnails and new uploads work without a second popup.
        driveToken=v95GoogleDriveReadScopeInSession()
          ?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture())
          :v95RequestGoogleDriveReadTokenFromGesture();
      }catch(error){console.warn('Izin Google Drive:',error.message||error);}
      const result=await previousChoose.apply(this,arguments);
      if(driveToken){try{await driveToken;}catch(error){console.warn('Izin Drive:',error.message||error);}}
      await renderOfflinePhotos();
      const note=document.getElementById('v95FieldSurveyPhotoStatus');
      if(note)note.textContent='Mode Offline: internet tetap digunakan untuk Google Drive. File foto disimpan di Drive; metadata tetap di SQLite lokal sampai Sinkronkan.';
      return result;
    };
  }
  window.v95OfflineDrivePhotosEnabled=true;
})();

