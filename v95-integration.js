/* CustomerStudio V95 cloud bridge.
   Turso is the canonical database; SQLite WASM / IndexedDB is the local offline cache and query engine.
   Google Drive stores private image files. Never add secret/service_role credentials here.
*/
'use strict';
const V95_CFG = window.CDS_V95_CONFIG || {};
window.CDS_V95_TURSO_STATUS = V95_CFG.TURSO_WORKER_URL ? 'checking' : 'not-configured';
function v95SetTursoConnectionState(state){
  if(!V95_CFG.TURSO_WORKER_URL)return;
  window.CDS_V95_TURSO_STATUS=state;
  try{window.v95RefreshDatabaseStatusUi?.();}catch(error){console.warn('Render status Turso:',error.message||error);}
}
let v95CardThumbUrls = [];
const v95DriveBlobCache = new Map();
let v95GoogleIdentityLoadPromise = null;
let v95GoogleTokenRequestPromise = null;
const V95_TABLES = {"area_cover":{"pk":"id","order":["id"]},"assignments":{"pk":"assignment_id","order":["assignment_id"]},"customers":{"pk":"customer_code","order":["customer_code"]},"lpd_records":{"pk":"id","order":["id"]},"master_kecamatan":{"pk":"id","order":["province","county","district"]},"move_route_history":{"pk":"id","order":["id"]},"pw_area_adjustment_approval":{"pk":"id","order":["id"]},"pw_area_history":{"pk":"id","order":["id"]},"pw_area_map":{"pk":"id","order":["id"]},"pw_exclusions":{"pk":"id","order":["id"]},"pw_pw_review":{"pk":"id","order":["id"]},"pw_range_settings":{"pk":"setting_key","order":["setting_key"]},"pw_records":{"pk":"id","order":["id"]},"pw_runs":{"pk":"id","order":["id"]},"pw_uploads":{"pk":"id","order":["id"]},"sales":{"pk":"da_code","order":["display_order","da_code"]},"sales_name_update_log":{"pk":"id","order":["id"]},"traffic_asp":{"pk":"id","order":["depo","display_order","asp_code"]},"traffic_asp_area":{"pk":"id","order":["depo","source_order","district_label"]},"traffic_asp_area_tobe":{"pk":"id","order":["depo","source_order","district_label"]},"traffic_asp_tobe":{"pk":"id","order":["depo","display_order","asp_code"]},"traffic_da_cover":{"pk":"id","order":["depo","divisi","da_code","source_order"]},"traffic_dbll_sample":{"pk":"id","order":["depo","route_asis","week_asis","customer_code"]},"traffic_plan_dbll_source":{"pk":"plan_id","order":["plan_id"]},"traffic_plan_items":{"pk":"id","order":["plan_id","scenario","week_code","route_no","sort_no"]},"traffic_plans":{"pk":"id","order":["depo","updated_at","created_at"]}};
const V95_SQLITE_SCHEMA = "CREATE TABLE area_cover(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kecamatan1 TEXT,kecamatan2 TEXT,kode_kec TEXT,podes TEXT,cover_ab2 TEXT,cover_ab3 TEXT,team_ot_ab2 TEXT,team_ot_ab3 TEXT,pilot_ab4 TEXT);\nCREATE TABLE assignments(assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,customer_label TEXT NOT NULL,da_code TEXT NOT NULL,hp TEXT,hb TEXT,minggu TEXT,depo TEXT,area TEXT,team TEXT,divisi TEXT,nama_da TEXT,urut TEXT,status_customer TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL,customer_sort_order INTEGER NOT NULL DEFAULT 2147483647);\nCREATE TABLE customers(customer_code TEXT PRIMARY KEY,customer_label TEXT NOT NULL,status_customer TEXT,no_identitas TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);\nCREATE TABLE lpd_records(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  divkd_customer TEXT,kd_customer TEXT,nama_customer TEXT,tgl_faktur TEXT,\n  nomor_faktur TEXT,nama_da TEXT,kd_da TEXT,divisi TEXT,da_asal TEXT,\n  nama_employee TEXT,tgl_jt TEXT,nilai_faktur TEXT,tgl_bayar TEXT,\n  nilai_pembayaran TEXT,saldo TEXT,intagih TEXT,incancelbayar TEXT,\n  source_file TEXT,imported_at TEXT\n , source_site TEXT, source_depot TEXT, report_date TEXT);\nCREATE TABLE move_route_history(\n  id INTEGER PRIMARY KEY AUTOINCREMENT, process_date TEXT NOT NULL, created_at TEXT NOT NULL,\n  customer_code TEXT NOT NULL, target_da TEXT NOT NULL, target_route TEXT NOT NULL, target_week TEXT NOT NULL,\n  result_json TEXT NOT NULL\n );\nCREATE TABLE pw_area_adjustment_approval(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  assignment_id INTEGER NOT NULL,\n  map_id INTEGER NOT NULL,\n  customer_code TEXT NOT NULL,\n  divisi TEXT NOT NULL,\n  depo TEXT,\n  team TEXT,\n  kecamatan TEXT,\n  da_asis TEXT,\n  da_tobe TEXT,\n  approval_status TEXT NOT NULL DEFAULT 'PENDING',\n  approval_ref TEXT,\n  updated_at TEXT\n );\nCREATE TABLE pw_area_history(id INTEGER PRIMARY KEY AUTOINCREMENT,applied_at TEXT,action TEXT,map_id INTEGER,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe_before TEXT,da_tobe TEXT,bp TEXT);\nCREATE TABLE pw_area_map(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,applied_da_tobe TEXT,bp TEXT,ll_value TEXT,active INTEGER DEFAULT 1,source_order INTEGER,updated_at TEXT, kemendagri TEXT);\nCREATE TABLE pw_exclusions(id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,divisi TEXT NOT NULL,active INTEGER DEFAULT 1,note TEXT,created_at TEXT,updated_at TEXT);\nCREATE TABLE pw_pw_review(id INTEGER PRIMARY KEY AUTOINCREMENT,run_id INTEGER,map_id INTEGER,customer_code TEXT,customer_label TEXT,divisi TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,week_asis TEXT,decision TEXT DEFAULT 'PW',exception_scope TEXT DEFAULT 'SEMENTARA',note TEXT,created_at TEXT,updated_at TEXT);\nCREATE TABLE pw_range_settings(setting_key TEXT PRIMARY KEY,b1 INTEGER,b2 INTEGER,b3 INTEGER,updated_at TEXT);\nCREATE TABLE pw_records(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,upload_id INTEGER,source_row INTEGER,customer_code TEXT,customer_label TEXT,customer_tobe_code TEXT,customer_tobe_label TEXT,divisi TEXT,depo TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,rute_tobe TEXT,pekan_tobe TEXT,reason TEXT,status TEXT,raw_json TEXT);\nCREATE TABLE pw_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT,run_type TEXT,total_candidates INTEGER DEFAULT 0,summary TEXT);\nCREATE TABLE pw_uploads(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,source_name TEXT,sheet_name TEXT,imported_at TEXT,row_count INTEGER DEFAULT 0);\nCREATE TABLE sales(da_code TEXT PRIMARY KEY,depo TEXT,area TEXT,team TEXT,urut TEXT,divisi TEXT,nama_da TEXT,display_order INTEGER, status_da TEXT DEFAULT '');\nCREATE TABLE sales_name_update_log(\n   id INTEGER PRIMARY KEY AUTOINCREMENT,da_code TEXT,old_name TEXT,new_name TEXT,\n   employee_code TEXT,source_file TEXT,report_date TEXT,updated_at TEXT\n  );\nCREATE TABLE master_kecamatan(id TEXT PRIMARY KEY,province TEXT,county TEXT,district TEXT,kemendagri TEXT,podes TEXT,depo_cover TEXT,village_count INTEGER,village_list TEXT,source_file TEXT,source_rows INTEGER,updated_at TEXT);\nCREATE TABLE traffic_asp(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);\nCREATE TABLE traffic_asp_area(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT);\nCREATE TABLE traffic_asp_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);\nCREATE TABLE traffic_asp_area_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT,kemendagri TEXT);\nCREATE TABLE traffic_da_cover(id TEXT PRIMARY KEY,depo TEXT,divisi TEXT,da_label TEXT,da_code TEXT,district_label TEXT,district_key TEXT,source_order INTEGER,updated_at TEXT);\nCREATE TABLE traffic_dbll_sample(id TEXT PRIMARY KEY,owner_id TEXT,depo TEXT,customer_code TEXT,customer_label TEXT,district_label TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,route_tobe TEXT,week_asis TEXT,week_tobe TEXT);\nCREATE TABLE traffic_plan_dbll_source(plan_id TEXT PRIMARY KEY,owner_id TEXT,source_file TEXT,rows_json TEXT NOT NULL,row_count INTEGER DEFAULT 0,imported_at TEXT);\nCREATE TABLE traffic_plans(id TEXT PRIMARY KEY,depo TEXT,plan_name TEXT,period_label TEXT,source_mode TEXT DEFAULT 'DUAL',target_min_da INTEGER DEFAULT 3,target_max_da INTEGER DEFAULT 4,km_same_district REAL DEFAULT 5,km_different_district REAL DEFAULT 10,status TEXT DEFAULT 'DRAFT',created_at TEXT,updated_at TEXT,reference_signature TEXT);\nCREATE TABLE traffic_plan_items(id TEXT PRIMARY KEY,plan_id TEXT NOT NULL,scenario TEXT NOT NULL,week_code TEXT NOT NULL,route_no INTEGER NOT NULL,asp_code TEXT,da_code TEXT NOT NULL,da_name TEXT,district_list TEXT,customer_count INTEGER DEFAULT 0,division_list TEXT,team_list TEXT,asp_candidates TEXT,asis_da TEXT,asis_route TEXT,asis_week TEXT,tobe_da TEXT,tobe_route TEXT,tobe_week TEXT,tobe_asp_code TEXT,locked INTEGER DEFAULT 0,sort_no INTEGER DEFAULT 0,notes TEXT,updated_at TEXT);\nCREATE INDEX idx_master_kecamatan_district ON master_kecamatan(district,county);\nCREATE INDEX idx_master_kecamatan_depo ON master_kecamatan(depo_cover,county,district);\nCREATE UNIQUE INDEX idx_master_kecamatan_kemendagri ON master_kecamatan(kemendagri) WHERE COALESCE(TRIM(kemendagri),'')<>'';\nCREATE INDEX idx_traffic_asp_depo ON traffic_asp(depo,active,display_order);\nCREATE INDEX idx_traffic_area_lookup ON traffic_asp_area(depo,district_key,asp_code);\nCREATE INDEX idx_traffic_asp_tobe_depo ON traffic_asp_tobe(depo,active,display_order);\nCREATE INDEX idx_traffic_area_tobe_lookup ON traffic_asp_area_tobe(depo,district_key,asp_code);\nCREATE INDEX idx_traffic_da_cover_lookup ON traffic_da_cover(depo,divisi,da_code,district_key);\nCREATE INDEX idx_traffic_plan_depo ON traffic_plans(depo,updated_at);\nCREATE INDEX idx_traffic_items_plan ON traffic_plan_items(plan_id,scenario,week_code,route_no,asp_code,sort_no);\nCREATE INDEX idx_traffic_items_da ON traffic_plan_items(plan_id,da_code,week_code,route_no);\nCREATE INDEX idx_traffic_dbll_sample_lookup ON traffic_dbll_sample(depo,route_asis,week_asis,customer_code);\nCREATE INDEX idx_traffic_dbll_source_plan ON traffic_plan_dbll_source(plan_id);\nCREATE INDEX idx_assign_customer ON assignments(customer_code);\nCREATE INDEX idx_assign_da ON assignments(da_code);\nCREATE INDEX idx_assign_depo_div ON assignments(depo,divisi);\nCREATE INDEX idx_assignments_pw_customer_div ON assignments(customer_code,divisi);\nCREATE INDEX idx_assignments_pw_route_summary ON assignments(depo,divisi,team,da_code,hp,minggu,kecamatan,customer_code);\nCREATE INDEX idx_assignments_pw_scope ON assignments(depo,divisi,team,hp,da_code,kecamatan,minggu);\nCREATE INDEX idx_customer_kec ON customers(kecamatan);\nCREATE INDEX idx_lpd_customer ON lpd_records(kd_customer);\nCREATE INDEX idx_lpd_customer_div_invoice ON lpd_records(kd_customer,divisi,tgl_faktur,nomor_faktur);\nCREATE INDEX idx_lpd_da ON lpd_records(kd_da);\nCREATE INDEX idx_lpd_da_asal ON lpd_records(da_asal);\nCREATE INDEX idx_lpd_depo_date ON lpd_records(source_depot,tgl_faktur);\nCREATE INDEX idx_lpd_division ON lpd_records(divisi);\nCREATE INDEX idx_lpd_invoice ON lpd_records(nomor_faktur);\nCREATE INDEX idx_lpd_site_invoice ON lpd_records(source_site,nomor_faktur);\nCREATE INDEX idx_pw_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id,customer_code,divisi,da_tobe,approval_status);\nCREATE INDEX idx_pw_area_active_scope ON pw_area_map(active,depo,divisi,team,kec2,id);\nCREATE UNIQUE INDEX idx_pw_area_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id);\nCREATE INDEX idx_pw_area_approval_status ON pw_area_adjustment_approval(approval_status,customer_code,divisi);\nCREATE INDEX idx_pw_area_key ON pw_area_map(divisi,team,kec2);\nCREATE UNIQUE INDEX idx_pw_exclusions_key ON pw_exclusions(customer_code,divisi);\nCREATE INDEX idx_pw_records_customer ON pw_records(customer_code,divisi);\nCREATE INDEX idx_pw_records_lookup_customer_latest ON pw_records(module,customer_code,id DESC);\nCREATE INDEX idx_pw_records_lookup_latest ON pw_records(module,customer_code,divisi,id DESC);\nCREATE INDEX idx_pw_records_module ON pw_records(module);\nCREATE INDEX idx_pw_review_run ON pw_pw_review(run_id,decision);\nCREATE INDEX idx_sales_pw_da_order ON sales(da_code,display_order);";
let v95Client = null;
let v95Session = null;
let v95CloudReady = false;
let v95AccessProfile = null;
let v95StandaloneRoutePlannerOnly = false;

// Expose the authenticated context to the separate per-user access module.
window.v95GetAccessContext = () => ({
  client: v95Client,
  session: v95Session,
  access: v95AccessProfile,
  owner_id: v95AccessProfile?.owner_id || "",
  ownerId: v95AccessProfile?.owner_id || "",
  profile: v95AccessProfile
});
window.v95GetSupabaseClient = () => v95Client;

async function v95LoadCurrentAccess(session) {
  if (!v95Client || !session) throw new Error('Sesi Supabase belum siap untuk memeriksa hak akses.');
  const { data, error } = await v95Client.rpc('v95_get_my_access');
  if (error) throw new Error('Gagal memeriksa hak akses pengguna: ' + error.message);
  const raw = Array.isArray(data) ? data[0] : data;
  if (!raw || raw.is_active !== true) {
    try { await v95Client.auth.signOut(); } catch (_) {}
    v95Session = null;
    throw new Error('Akun belum terdaftar, tidak aktif, atau belum diberi hak akses oleh Owner/Admin.');
  }
  let rawModules = raw.allowed_modules;
  if (typeof rawModules === 'string') {
    try { rawModules = JSON.parse(rawModules); }
    catch (_) { rawModules = rawModules.split(/[;,]/).map(x => x.trim()).filter(Boolean); }
  }
  if (!Array.isArray(rawModules)) rawModules = [];
  if(V95_CFG.TURSO_WORKER_URL)v95SetTursoConnectionState('online');
  v95AccessProfile = {
    ...raw,
    user_id: raw.user_id || session.user?.id || '',
    email: raw.email || session.user?.email || '',
    role: String(raw.role || 'USER').toUpperCase(),
    allowed_modules: rawModules.map(x => String(x).trim()).filter(Boolean)
  };
  return v95AccessProfile;
}
function v95IsRoutePlannerOnly(profile) {
  const role = String(profile?.role || 'USER').toUpperCase();
  const modules = Array.isArray(profile?.allowed_modules)
    ? [...new Set(profile.allowed_modules.map(x => String(x).trim()).filter(Boolean))]
    : [];
  // OWNER is the only role that always has every module. A restricted ADMIN
  // or USER with only Route Planner does not need the customer database either.
  return role !== 'OWNER'
    && modules.includes('routePlannerPage')
    && modules.every(module => module === 'routePlannerPage' || module === 'about');
}
function v95IsUserWithoutModules(profile) {
  return String(profile?.role || 'USER').toUpperCase() === 'USER'
    && (!Array.isArray(profile?.allowed_modules) || profile.allowed_modules.length === 0);
}
function v95EnterNoDatabaseMode(profile) {
  if (db) { try { db.close(); } catch (_) {} db = null; }
  v95Hydrating = false;
  v95CloudReady = false;
  v95StandaloneRoutePlannerOnly = v95IsRoutePlannerOnly(profile);
  window.v95RoutePlannerStandaloneOnly = v95StandaloneRoutePlannerOnly;
  if (v95StandaloneRoutePlannerOnly) {
    window.v95RoutePlannerSetStandaloneMode?.(true);
  }
  v95ShowAuthWall(false);
  const progress = document.getElementById('v95LoadProgress');
  if (progress) progress.style.display = 'none';
  const signOut = document.getElementById('v95SignOut');
  if (signOut) signOut.disabled = false;
  const sync = document.getElementById('v95SyncNow');
  if (sync) sync.disabled = true;
  const refresh = document.getElementById('v95RefreshData');
  if (refresh) refresh.disabled = true;
  const backup = document.getElementById('backupBtn');
  if (backup) backup.disabled = true;
  const exportCustomer = document.getElementById('exportCustomer');
  if (exportCustomer) exportCustomer.disabled = true;
  const dbStatus = document.getElementById('dbStatus');
  if (dbStatus) dbStatus.textContent = v95StandaloneRoutePlannerOnly
    ? 'Mode Route Planner mandiri · database customer/assignments tidak dimuat'
    : 'Belum ada modul yang diizinkan · database tidak dimuat';
  const details = document.getElementById('dbDetails');
  if (details) details.innerHTML = v95StandaloneRoutePlannerOnly
    ? '<p><b>Mode akses:</b> Route Planner ASP saja</p><p><b>Sumber data:</b> Import workbook Excel asli</p><p><b>Database CustomerStudio:</b> Tidak dibuka pada sesi ini.</p>'
    : '<p>Akun ini belum memiliki modul yang diizinkan. Database tidak dimuat.</p>';
  const runtime = document.getElementById('runtimeStatus');
  if (runtime) runtime.textContent = v95StandaloneRoutePlannerOnly
    ? 'Akun Route Planner mandiri. Pilih workbook Excel asli; database customer dan assignments tidak diunduh.'
    : 'Akun belum memiliki akses modul. Hubungi Owner/Admin CustomerStudio.';
  window.v95ApplyUserAccessUi?.(profile);
  const landing = v95StandaloneRoutePlannerOnly ? 'routePlannerPage' : 'noAccessPage';
  if (document.querySelector('.page.active')?.id !== landing) window.setPage?.(landing);
  v95SetAuthStatus(v95StandaloneRoutePlannerOnly
    ? 'Login berhasil. Mode Route Planner mandiri aktif; database CustomerStudio dilewati.'
    : 'Login berhasil, tetapi akun ini belum memiliki modul yang diizinkan.');
}
let v95Hydrating = false;
let v95SyncPromise = null;
let v95SyncStopRequested = false;
let v95QueueCleanupPromise = null;
let v95QueueCleanupCancelRequested = false;
let v95QueueCleanupProgress = {active:false,scanned:0,total:0,safeCancelled:0,retained:0,message:'Belum ada pemeriksaan antrean.'};
// Live progress for the local change queue. This is presentation state only;
// queue rows remain the durable source of truth in SQLite/IndexedDB.
let v95SyncProgressState = {
  active:false,status:'idle',total:0,processed:0,remaining:0,
  table_name:'',operation:'',stage:'Belum ada sinkronisasi aktif.',
  started_at:null,updated_at:Date.now(),completed_at:null,error:''
};
function v95PublishSyncProgress(patch={}){
  v95SyncProgressState={...v95SyncProgressState,...patch,updated_at:Date.now()};
  try{
    window.dispatchEvent(new CustomEvent('v95:sync-progress',{detail:{...v95SyncProgressState}}));
  }catch(_){}
}
window.v95GetSyncProgressSnapshot=()=>({...v95SyncProgressState});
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
  const refresh=document.getElementById('v95RefreshData');
  if(refresh)refresh.disabled=!v95CloudReady;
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

// Startup mode controls are part of the V95 core. The login screen's inline
// buttons call these globals; without them the optional-chained handlers fail
// silently and the credential form remains hidden.
window.v95AuthReady = false;
window.v95PendingStartupSession = null;
window.v95ChooseStartupMode = function(mode){
  const chooser=document.getElementById('v95StartupModeChooser');
  const offlineOptions=document.getElementById('v95OfflineManualOptions');
  const loginForm=document.getElementById('v95LoginForm');
  const loginButton=document.getElementById('v95LoginButton');
  if(mode==='normal'){
    if(offlineOptions)offlineOptions.style.display='none';
    if(loginForm)loginForm.style.display='none';
    // Reuse an existing authenticated session only after the user explicitly
    // chooses Online. Never auto-enter cloud mode during application startup.
    if(window.v95PendingStartupSession){
      if(chooser)chooser.style.display='none';
      v95ShowAuthWall(true);
      v95SetAuthStatus('Membuka mode online menggunakan sesi login tersimpan…');
      const session=window.v95PendingStartupSession;
      Promise.resolve().then(()=>v95BootSession(session)).then(()=>{
        window.v95PendingStartupSession=null;
      }).catch(error=>{
        if(chooser)chooser.style.display='block';
        v95ShowAuthWall(true);
        v95SetAuthStatus('Mode online gagal dibuka: '+(error.message||error)+'. Anda dapat memilih kembali atau mencoba login.',true);
      });
      return;
    }
    if(chooser)chooser.style.display='none';
    if(loginForm)loginForm.style.display='block';
    if(loginButton)loginButton.disabled=!window.v95AuthReady;
    v95SetAuthStatus(window.v95AuthReady
      ?'Masukkan email dan password akun Supabase untuk masuk.'
      :'Menyiapkan autentikasi. Form login akan aktif setelah pemeriksaan aplikasi selesai.');
    document.getElementById('v95LoginEmail')?.focus();
    return;
  }
  if(mode==='offline'){
    if(chooser)chooser.style.display='none';
    if(loginForm)loginForm.style.display='none';
    if(offlineOptions)offlineOptions.style.display='block';
    v95SetAuthStatus('Pilih Offline Normal atau Mode Uji Coba sementara.');
    return;
  }
  if(mode==='back'){
    if(chooser)chooser.style.display='block';
    if(offlineOptions)offlineOptions.style.display='none';
    if(loginForm)loginForm.style.display='none';
    v95SetAuthStatus('Silakan pilih mode penggunaan.');
  }
};
window.v95OpenSelectedOfflineMode = function(){
  const button=document.getElementById('v95OfflineOpenButton');
  if(typeof window.v95OpenOfflineMode==='function')return window.v95OpenOfflineMode(button);
  v95SetAuthStatus('Fungsi Mode Offline belum siap. Muat ulang halaman; database lokal tidak diubah.',true);
};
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
  let lastKey=null,loaded=0;
  try{
    for(;;){
      let query=v95Client.from(table).select(cols.join(','));
      // Use the primary key as a stable cursor. OFFSET pagination makes SQLite
      // revisit all preceding rows on every page and can multiply Rows Read.
      if(lastKey!==null)query=query.gt(meta.pk,lastKey);
      // Keyset pagination is only complete when every page has a stable order.
      // assignment_id is the table primary key, so ascending order can use its
      // primary-key range scan instead of sorting by a non-indexed business field.
      query=query.order(meta.pk,{ascending:true});
      const {data,error}=await query.range(0,4999);
      if(error){
        // The Worker deliberately denies tables outside this user's module grants.
        // Keep the shared SQLite schema, but leave inaccessible module tables empty.
        if(Number(error.status)===403){
          console.info('V95: tabel dilewati karena modul tidak diizinkan:',table);
          break;
        }
        throw new Error(`${table}: ${error.message}`);
      }
      if(!data||!data.length)break;
      nextDb.run('BEGIN');
      try{
        for(const row of data)statement.run(cols.map(c=>row[c]===undefined?null:row[c]));
        nextDb.run('COMMIT');
      }catch(e){try{nextDb.run('ROLLBACK')}catch(_){}throw e;}
      loaded+=data.length;
      lastKey=data[data.length-1]?.[meta.pk];
      if(lastKey===null||lastKey===undefined)throw new Error(`${table}: cursor primary key tidak tersedia.`);
      v95SetLoadProgress(Math.min(92,4+Math.round((index/total)*88)),`Mengambil ${table}: ${loaded.toLocaleString('id-ID')} baris…`);
      await new Promise(resolve=>setTimeout(resolve,0));
      if(data.length<5000)break;
    }
  }finally{statement.free();}
  return loaded;
}
let v95AutoPersistTimer = null;
let v95LocalTransactionOpen = false;
let v95PendingWrite = false;
function v95ScheduleAutoPersist(statement){
  if(window.__v95RestoringBackup)return;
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
  const assignmentUpdateTrigger=triggerRows.find(x=>String(x.name)==='v95q_assignments_u');
  const needsTriggerUpgrade=localVersion!=='4'||triggerRows.length!==expectedTriggers||triggerRows.some(x=>!String(x.sql||'').includes('revision'))||(assignmentUpdateTrigger&&String(assignmentUpdateTrigger.sql||'').includes('customer_sort_order'));
  if(needsTriggerUpgrade){
    for(const t of triggerRows)targetDb.run(`DROP TRIGGER IF EXISTS "${String(t.name).replace(/"/g,'""')}"`);
    for(const [table,meta] of Object.entries(V95_TABLES)){
      const pk=meta.pk,ti='"'+table+'"',pi='"'+pk+'"';
      const trigger='v95q_'+table.replace(/[^a-z0-9_]/gi,'_');
      targetDb.run(`CREATE TRIGGER "${trigger}_i" AFTER INSERT ON ${ti} BEGIN
        INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(NEW.${pi}),'U',1)
        ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U',revision=_v95_change_queue.revision+1; END;`);
      if(table==='assignments'){
        const updateColumns=rowsFromDb(targetDb,'PRAGMA table_info("assignments")').map(x=>String(x.name)).filter(name=>name!=='customer_sort_order');
        const updateOf=updateColumns.map(name=>'"'+name.replace(/"/g,'""')+'"').join(',');
        targetDb.run(`CREATE TRIGGER "${trigger}_u" AFTER UPDATE OF ${updateOf} ON ${ti} BEGIN
          INSERT INTO _v95_change_queue(table_name,pk_json,op,revision)
          SELECT '${table}',json_quote(OLD.${pi}),'D',1 WHERE OLD.${pi} IS NOT NEW.${pi}
          ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D',revision=_v95_change_queue.revision+1;
          INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(NEW.${pi}),'U',1)
          ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U',revision=_v95_change_queue.revision+1; END;`);
      }else{
        targetDb.run(`CREATE TRIGGER "${trigger}_u" AFTER UPDATE ON ${ti} BEGIN
          INSERT INTO _v95_change_queue(table_name,pk_json,op,revision)
          SELECT '${table}',json_quote(OLD.${pi}),'D',1 WHERE OLD.${pi} IS NOT NEW.${pi}
          ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D',revision=_v95_change_queue.revision+1;
          INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(NEW.${pi}),'U',1)
          ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U',revision=_v95_change_queue.revision+1; END;`);
      }
      targetDb.run(`CREATE TRIGGER "${trigger}_d" AFTER DELETE ON ${ti} BEGIN
        INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES('${table}',json_quote(OLD.${pi}),'D',1)
        ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D',revision=_v95_change_queue.revision+1; END;`);
    }
    targetDb.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('change_queue_version','4')");
    changed=true;
  }
  v95InstallAutoPersistHooks(targetDb);
  return changed;
}

window.v95BeginDatabaseRestore=function(){
  if(v95SyncPromise||v95DeltaSyncPromise||v95LocalTransactionOpen){
    throw new Error('Ada proses sinkronisasi/transaksi database yang masih berjalan. Tunggu selesai, lalu ulangi pemulihan.');
  }
  if(v95AutoPersistTimer){clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;}
  if(v95BackgroundSyncTimer){clearTimeout(v95BackgroundSyncTimer);v95BackgroundSyncTimer=null;}
  window.__v95RestoringBackup=true;
  return true;
};
window.v95EndDatabaseRestore=function(){
  window.__v95RestoringBackup=false;
};

window.v95MergePendingChangesIntoDatabase=function(targetDb,sourceDb){
  if(!targetDb)throw new Error('Database tujuan pemulihan tidak tersedia.');
  const hasQueue=database=>rowsFromDb(database,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name='_v95_change_queue'").length>0;
  const readQueue=database=>hasQueue(database)
    ?rowsFromDb(database,"SELECT table_name,pk_json,op,COALESCE(revision,1) AS revision FROM _v95_change_queue")
    :[];
  const backupPending=readQueue(targetDb);
  const currentPending=sourceDb?readQueue(sourceDb):[];
  const combined=new Map();
  const keyOf=item=>String(item.table_name)+'\\u0000'+String(item.pk_json);
  const addQueueItem=(item,source)=>{
    const table=String(item.table_name||'');
    const meta=V95_TABLES[table];
    if(!meta)throw new Error('Antrean backup memuat tabel yang tidak dikenal: '+(table||'(kosong)')+'. Gunakan backup dari versi CustomerStudio yang kompatibel.');
    if(!['U','D'].includes(String(item.op)))throw new Error('Operasi antrean backup tidak valid pada tabel '+table+'.');
    let pkValue;
    try{pkValue=JSON.parse(String(item.pk_json));}catch(_){throw new Error('Primary key antrean backup tidak valid pada tabel '+table+'.');}
    if(pkValue===null||pkValue===undefined)throw new Error('Primary key antrean backup kosong pada tabel '+table+'.');
    const normalized={table_name:table,pk_json:String(item.pk_json),op:String(item.op),revision:Math.max(1,Number(item.revision)||1),pkValue};
    const key=keyOf(normalized);
    const existing=combined.get(key);
    // The active browser's pending revision is newer than the revision in an
    // older backup. It wins for the same table/primary key.
    if(!existing||source==='current')combined.set(key,normalized);
  };
  for(const item of backupPending)addQueueItem(item,'backup');
  for(const item of currentPending)addQueueItem(item,'current');

  const currentByTable=new Map();
  for(const item of currentPending){
    if(!currentByTable.has(item.table_name))currentByTable.set(item.table_name,[]);
    currentByTable.get(item.table_name).push(item);
  }
  const quoteName=name=>'"'+String(name).replace(/"/g,'""')+'"';
  let copiedUpserts=0,appliedDeletes=0,missingCurrentRows=0;
  targetDb.run('BEGIN');
  try{
    for(const [table,items] of currentByTable){
      const meta=V95_TABLES[table],pk=meta.pk;
      const targetTables=new Set(rowsFromDb(targetDb,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>String(x.name)));
      if(!targetTables.has(table))throw new Error('Tabel '+table+' tidak tersedia pada backup setelah migrasi skema.');
      const sourceTables=new Set(rowsFromDb(sourceDb,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>String(x.name)));
      if(!sourceTables.has(table))throw new Error('Tabel '+table+' tidak tersedia pada database aktif.');
      const deleteKeys=items.filter(x=>String(x.op)==='D').map(x=>JSON.parse(String(x.pk_json)));
      for(let offset=0;offset<deleteKeys.length;offset+=400){
        const batch=deleteKeys.slice(offset,offset+400);
        if(!batch.length)continue;
        targetDb.run('DELETE FROM '+quoteName(table)+' WHERE '+quoteName(pk)+' IN ('+batch.map(()=>'?').join(',')+')',batch);
        appliedDeletes+=batch.length;
      }
      const updateItems=items.filter(x=>String(x.op)!=='D');
      const updateKeys=updateItems.map(x=>JSON.parse(String(x.pk_json)));
      const sourceColumns=new Set(rowsFromDb(sourceDb,'PRAGMA table_info('+quoteName(table)+')').map(x=>String(x.name)));
      const targetColumns=rowsFromDb(targetDb,'PRAGMA table_info('+quoteName(table)+')').map(x=>String(x.name)).filter(name=>sourceColumns.has(name));
      if(!targetColumns.includes(pk))throw new Error('Primary key '+pk+' tidak tersedia pada tabel '+table+' di backup.');
      const write=targetColumns.length
        ?targetDb.prepare('INSERT OR REPLACE INTO '+quoteName(table)+' ('+targetColumns.map(quoteName).join(',')+') VALUES ('+targetColumns.map(()=>'?').join(',')+')')
        :null;
      try{
        for(let offset=0;offset<updateKeys.length;offset+=300){
          const batch=updateKeys.slice(offset,offset+300);
          if(!batch.length)continue;
          const records=rowsFromDb(sourceDb,'SELECT * FROM '+quoteName(table)+' WHERE '+quoteName(pk)+' IN ('+batch.map(()=>'?').join(',')+')',batch);
          const found=new Set(records.map(row=>String(row[pk])));
          const missing=batch.filter(key=>!found.has(String(key)));
          for(const key of missing){
            targetDb.run('DELETE FROM '+quoteName(table)+' WHERE '+quoteName(pk)+'=?',[key]);
            const queueKey=keyOf({table_name:table,pk_json:JSON.stringify(key)});
            const queued=combined.get(queueKey);
            if(queued)queued.op='D';
            missingCurrentRows++;
          }
          for(const row of records){
            write.run(targetColumns.map(column=>row[column]===undefined?null:row[column]));
            copiedUpserts++;
          }
        }
      }finally{write?.free();}
    }
    // Replace the backup's queue with the union of backup-pending and current
    // pending changes. Keep the backup cursor/meta, and prefer current revisions
    // for duplicate keys. This avoids losing unsent work from either database.
    targetDb.run('DELETE FROM _v95_change_queue');
    const queueInsert=targetDb.prepare('INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES(?,?,?,?)');
    try{
      for(const item of combined.values())queueInsert.run([item.table_name,item.pk_json,item.op,item.revision]);
    }finally{queueInsert.free();}
    targetDb.run('COMMIT');
  }catch(error){
    try{targetDb.run('ROLLBACK');}catch(_){}
    throw error;
  }
  return {backup_pending:backupPending.length,current_pending:currentPending.length,combined_pending:combined.size,copied_upserts:copiedUpserts,applied_deletes:appliedDeletes,missing_current_rows:missingCurrentRows};
};

function v95Chunks(arr,size){const out=[];for(let i=0;i<arr.length;i+=size)out.push(arr.slice(i,i+size));return out;}
async function v95UploadCustomerBatchWithRetry(batch,attempts=3){
  let lastError=null;
  for(let attempt=1;attempt<=attempts;attempt++){
    const result=await v95Client.from('customers').upsert(batch,{onConflict:V95_TABLES.customers.pk});
    if(!result.error)return result;
    lastError=result.error;
    const status=Number(lastError.status||0);
    const message=String(lastError.message||lastError);
    const transient=status===0||status===408||status===429||status===502||status===503||status===504||
      /failed to fetch|load failed|networkerror|timeout|timed out|connection reset|temporarily unavailable/i.test(message);
    if(!transient||attempt===attempts)break;
    const waitMs=500*Math.pow(2,attempt-1);
    console.warn('CustomerStudio: retry upsert customer batch',attempt,'/',attempts,'status',status,'after',waitMs,'ms');
    await new Promise(resolve=>setTimeout(resolve,waitMs));
  }
  throw new Error('customers upsert gagal setelah '+attempts+' percobaan: '+(lastError?.message||String(lastError||'unknown error')));
}

function v95IsTransientSyncUploadError(error){
  const status=Number(error?.status||0);
  const message=String(error?.message||error||'');
  return status===0||status===408||status===425||status===429||status===500||status===502||status===503||status===504||
    /failed to fetch|load failed|networkerror|timeout|timed out|connection reset|connection terminated|server closed the connection|temporarily unavailable|upstream.*(error|timeout)|worker.*(error|timeout)/i.test(message);
}
async function v95UploadSyncBatchWithRetry(table,batch,meta,attempts=3,maxSplitDepth=2){
  const send=async(rowsToSend,depth)=>{
    let lastError=null;
    for(let attempt=1;attempt<=attempts;attempt++){
      const result=await v95Client.from(table).upsert(rowsToSend,{onConflict:meta.pk});
      if(!result.error)return;
      lastError=result.error;
      if(!v95IsTransientSyncUploadError(lastError)||attempt===attempts)break;
      const waitMs=400*Math.pow(2,attempt-1);
      console.warn('CustomerStudio: retry upsert',table,'batch',rowsToSend.length,attempt,'/',attempts,'status',lastError.status||0,'after',waitMs,'ms');
      await new Promise(resolve=>setTimeout(resolve,waitMs));
    }
    // A lost response or oversized/slow request can leave the remote outcome
    // uncertain. Upsert by the stable primary key is idempotent, so split the
    // exact same rows and retry smaller requests; do not acknowledge the parent
    // batch until every child request has returned success.
    if(v95IsTransientSyncUploadError(lastError)&&rowsToSend.length>1&&depth<maxSplitDepth){
      const middle=Math.ceil(rowsToSend.length/2);
      console.warn('CustomerStudio: split failed sync batch',table,rowsToSend.length,'into',middle,'and',rowsToSend.length-middle);
      await send(rowsToSend.slice(0,middle),depth+1);
      await send(rowsToSend.slice(middle),depth+1);
      return;
    }
    throw new Error(table+' upsert gagal setelah '+attempts+' percobaan pada batch '+rowsToSend.length+' baris'+(depth?' (pecahan '+depth+')':'')+': '+(lastError?.message||String(lastError||'unknown error')));
  };
  await send(batch,0);
}
async function v95RunManualSync(){
  if(window.__v95RestoringBackup){alert('Pemulihan backup sedang berlangsung. Sinkronisasi dapat dilanjutkan setelah pemulihan selesai.');return;}
  const button=document.getElementById('v95SyncNow');
  if(!db){alert('Database lokal belum siap. Tunggu sampai CustomerStudio selesai memuat data.');return;}
  if(!v95Client||!v95Session){alert('Sesi login belum siap. Silakan login kembali.');return;}
  if(!v95CloudReady||v95Hydrating){alert('Koneksi database cloud belum siap. Periksa status koneksi sebelum sinkronisasi.');return;}
  if(v95SyncPromise){
    if(button){button.disabled=true;button.textContent='↥ Menunggu sinkronisasi…';}
    try{await v95SyncPromise;}catch(e){alert('Sinkronisasi belum berhasil: '+(e.message||e));}
    finally{if(button){button.textContent='↥ Sinkronkan';button.disabled=!v95CloudReady;}}
    return;
  }
  const originalText=button?.textContent||'↥ Sinkronkan';
  if(button){button.disabled=true;button.textContent='↥ Menyinkronkan…';}
  try{
    // Persist the current local SQLite snapshot before reading its change queue.
    await v95OriginalPersist();
    const before=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    const syncResult=await v95SyncChanges();
    if(syncResult?.pausedAssignments){
      if(typeof toast==='function')toast(syncResult.message);
      else alert(syncResult.message);
      return;
    }
    if(syncResult?.paused){if(typeof toast==='function')toast(syncResult.message||'Antrean dijeda.');else alert(syncResult.message||'Antrean dijeda.');return;}
    const remaining=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    if(remaining>0)throw new Error(remaining.toLocaleString('id-ID')+' perubahan masih menunggu sinkronisasi.');
    if(typeof toast==='function')toast(before
      ?before.toLocaleString('id-ID')+' perubahan berhasil disinkronkan ke TiDB.'
      :'Tidak ada perubahan lokal. Database sudah tersinkron.');
    else alert(before
      ?before.toLocaleString('id-ID')+' perubahan berhasil disinkronkan ke TiDB.'
      :'Tidak ada perubahan lokal. Database sudah tersinkron.');
  }catch(e){
    const message='Sinkronisasi belum berhasil: '+(e.message||String(e));
    if(typeof v95SetCloudStatus==='function')v95SetCloudStatus('Belum tersinkron · '+(e.message||e),false);
    alert(message);
  }finally{
    if(button){button.textContent=originalText;button.disabled=!v95CloudReady;}
  }
}
window.v95RunManualSync=v95RunManualSync;


function v95IsSyncQueuePaused(){
  if(v95SyncStopRequested)return true;
  try{return String(rows("SELECT value FROM _v95_local_meta WHERE key='sync_queue_paused' LIMIT 1")[0]?.value||'')==='1';}
  catch(_){return false;}
}
function v95PublishQueueCleanupProgress(patch={}){
  v95QueueCleanupProgress={...v95QueueCleanupProgress,...patch,updated_at:Date.now()};
  try{window.dispatchEvent(new CustomEvent('v95:queue-cleanup-progress',{detail:{...v95QueueCleanupProgress}}));}catch(_){}
}
window.v95GetQueueCleanupProgress=()=>({...v95QueueCleanupProgress});
window.v95GetSyncQueueControlState=()=>({
  paused:v95IsSyncQueuePaused(),
  active:!!v95SyncPromise,
  cleanupActive:!!v95QueueCleanupPromise
});
window.v95SetSyncQueuePaused=async function(paused){
  if(!db)throw new Error('Database lokal belum siap.');
  const next=!!paused;
  if(!next&&v95QueueCleanupPromise)throw new Error('Pemeriksaan antrean masih berjalan. Hentikan pemeriksaan terlebih dahulu.');
  db.run("CREATE TABLE IF NOT EXISTS _v95_local_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)");
  db.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('sync_queue_paused',?)",[next?'1':'0']);
  v95SyncStopRequested=next;
  await v95OriginalPersist();
  const state={paused:next,active:!!v95SyncPromise,cleanupActive:!!v95QueueCleanupPromise};
  try{window.dispatchEvent(new CustomEvent('v95:sync-queue-control',{detail:state}));}catch(_){}
  if(!next)v95ScheduleBackgroundSync(700,'manual-queue-resume');
  return state;
};
function v95AssignmentQueueMatchesCloud(local,remote,columns){
  if(!local||!remote)return false;
  for(const column of columns){
    const left=local[column],right=remote[column];
    if(left==null||right==null){if(left==null&&right==null)continue;return false;}
    if(String(left)!==String(right))return false;
  }
  return true;
}
window.v95StopQueueCleanup=function(){
  if(!v95QueueCleanupPromise)return false;
  v95QueueCleanupCancelRequested=true;
  v95PublishQueueCleanupProgress({message:'Menghentikan pemeriksaan setelah batch berjalan selesai…'});
  return true;
};
window.v95CancelSortOnlyAssignmentQueue=async function(){
  if(v95QueueCleanupPromise)return v95QueueCleanupPromise;
  if(!db||!v95Client||!v95Session||!v95CloudReady)throw new Error('Database lokal dan koneksi TiDB harus siap untuk memeriksa antrean.');
  if(v95SyncPromise)throw new Error('Sinkronisasi sedang berjalan. Hentikan antrean terlebih dahulu.');
  v95QueueCleanupCancelRequested=false;
  v95QueueCleanupProgress={active:true,scanned:0,total:0,safeCancelled:0,retained:0,message:'Menyiapkan pemeriksaan antrean Assignment…'};
  v95QueueCleanupPromise=Promise.resolve().then(async()=>{
    const pk=V95_TABLES.assignments.pk;
    const columns=rows('PRAGMA table_info("assignments")').map(x=>String(x.name)).filter(x=>x!== 'customer_sort_order');
    if(!columns.includes(pk))throw new Error('Kolom kunci Assignment tidak ditemukan.');
    const total=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name='assignments'")[0]?.n||0);
    const maxId=Number(rows("SELECT COALESCE(MAX(id),0) AS id FROM _v95_change_queue WHERE table_name='assignments'")[0]?.id||0);
    let cursor=0,scanned=0,safeCancelled=0,retained=0,stopped=false;
    v95PublishQueueCleanupProgress({active:true,scanned:0,total,safeCancelled:0,retained:0,message:'Memeriksa kesamaan Assignment lokal dengan TiDB. Tidak ada data Assignment yang diubah.'});
    const batchSize=500;
    try{
      while(cursor<maxId){
        if(v95QueueCleanupCancelRequested){stopped=true;break;}
        const batch=rows(
          "SELECT id,pk_json,op,COALESCE(revision,1) AS revision FROM _v95_change_queue WHERE table_name='assignments' AND id>? AND id<=? ORDER BY id LIMIT ?",
          [cursor,maxId,batchSize]
        );
        if(!batch.length)break;
        cursor=Number(batch[batch.length-1].id)||cursor;
        const updateItems=batch.filter(item=>String(item.op||'').toUpperCase()==='U');
        const keyed=updateItems.map(item=>({item,key:JSON.parse(String(item.pk_json))})).filter(x=>x.key!==null&&['string','number'].includes(typeof x.key));
        let safeItems=[];
        if(keyed.length){
          const keys=keyed.map(x=>x.key);
          const localRows=rows(
            'SELECT * FROM "assignments" WHERE "'+pk+'" IN ('+keys.map(()=>'?').join(',')+')',
            keys
          );
          const localByKey=new Map(localRows.map(row=>[String(row[pk]),row]));
          const query=v95Client.from('assignments').select(columns.join(',')).in(pk,keys).range(0,keys.length-1);
          const response=await query;
          if(response.error)throw new Error('Verifikasi TiDB gagal: '+response.error.message);
          const remoteRows=Array.isArray(response.data)?response.data:[];
          const remoteByKey=new Map(remoteRows.map(row=>[String(row[pk]),row]));
          for(const entry of keyed){
            const key=String(entry.key);
            if(v95AssignmentQueueMatchesCloud(localByKey.get(key),remoteByKey.get(key),columns))safeItems.push(entry.item);
          }
        }
        if(safeItems.length){
          db.run('BEGIN');
          const remove=db.prepare("DELETE FROM _v95_change_queue WHERE id=? AND revision=? AND table_name='assignments' AND op='U'");
          try{
            let removedInBatch=0;
            for(const item of safeItems){
              remove.run([item.id,item.revision]);
              removedInBatch+=Number(db.getRowsModified()||0);
            }
            db.run('COMMIT');
            safeCancelled+=removedInBatch;
            retained+=batch.length-removedInBatch;
          }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
          finally{remove.free();}
        }
        scanned+=batch.length;
        v95PublishQueueCleanupProgress({
          active:true,scanned,total,safeCancelled,retained,
          message:'Memeriksa '+scanned.toLocaleString('id-ID')+' / '+total.toLocaleString('id-ID')+
            ' · aman dibatalkan '+safeCancelled.toLocaleString('id-ID')+
            ' · dipertahankan '+retained.toLocaleString('id-ID')
        });
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      await v95OriginalPersist();
      const remaining=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name='assignments'")[0]?.n||0);
      const message=(stopped?'Pemeriksaan dihentikan. ':'Pemeriksaan selesai. ')+
        safeCancelled.toLocaleString('id-ID')+' antrean yang terbukti hanya berbeda pada urutan lokal dibatalkan; '+
        remaining.toLocaleString('id-ID')+' antrean Assignment tersisa dan tetap dipertahankan.';
      const result={scanned,total,safeCancelled,retained,remaining,stopped,message};
      v95PublishQueueCleanupProgress({active:false,...result,message});
      try{window.dispatchEvent(new CustomEvent('v95:local-queue-updated'));}catch(_){}
      return result;
    }catch(error){
      try{await v95OriginalPersist();}catch(persistError){console.error('Simpan progres pembatalan antrean:',persistError);}
      const remaining=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name='assignments'")[0]?.n||0);
      v95PublishQueueCleanupProgress({active:false,scanned,total,safeCancelled,retained,remaining,error:String(error.message||error),message:'Pemeriksaan berhenti karena gagal memverifikasi TiDB. Entri yang belum terbukti tetap dipertahankan.'});
      try{window.dispatchEvent(new CustomEvent('v95:local-queue-updated'));}catch(_){}
      throw error;
    }
  });
  try{return await v95QueueCleanupPromise;}
  finally{v95QueueCleanupPromise=null;v95QueueCleanupCancelRequested=false;try{window.dispatchEvent(new CustomEvent('v95:sync-queue-control',{detail:window.v95GetSyncQueueControlState()}));}catch(_){}}
};

async function v95SyncChanges(){
  if(window.__v95RestoringBackup)throw new Error('Sinkronisasi dijeda sementara selama pemulihan backup.');
  if(!db||!v95Client||!v95Session||!v95CloudReady)return;
  if(v95QueueCleanupPromise)return {paused:true,reason:'assignment-queue-verification',message:'Pemeriksaan antrean Assignment sedang berjalan. Sinkronisasi ditahan.'};
  if(v95IsSyncQueuePaused()){
    const totalPending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    const message='Antrean sinkronisasi dihentikan sementara oleh pengguna. Tidak ada antrean yang dihapus.';
    v95PublishSyncProgress({active:false,status:'paused',total:totalPending,processed:0,remaining:totalPending,stage:'Antrean dijeda oleh pengguna.',completed_at:Date.now(),error:message});
    return {paused:true,reason:'user-paused',message,totalPending};
  }
  if(v95SyncPromise)return v95SyncPromise;
  let pushCompleted=false;
  v95SyncPromise=(async()=>{
    const pendingAssignments=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name='assignments'")[0]?.n||0);
    const protectAssignmentBacklog=pendingAssignments>100000;
    const totalPending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
    // A large Assignment backlog must not block the small, explicitly scoped
    // LPD import. While protected, only LPD records are eligible for upload.
    // Other tables and all Assignment revisions remain untouched in SQLite.
    const snapshot=protectAssignmentBacklog
      ?rows("SELECT id,table_name,pk_json,op,COALESCE(revision,1) AS revision FROM _v95_change_queue WHERE table_name='lpd_records' ORDER BY id LIMIT 5000")
      :rows('SELECT id,table_name,pk_json,op,COALESCE(revision,1) AS revision FROM _v95_change_queue ORDER BY id');
    if(!snapshot.length){
      if(protectAssignmentBacklog){
        const message='Sinkronisasi selain LPD ditahan: '+pendingAssignments.toLocaleString('id-ID')+
          ' perubahan Assignment melewati batas pengaman 100.000. Tidak ada antrean yang dihapus. Impor LPD dapat disinkronkan secara terpisah.';
        v95PublishSyncProgress({
          active:false,status:'paused',total:totalPending,processed:0,remaining:totalPending,
          table_name:'assignments',operation:'U',stage:'Assignment dijeda aman · tidak ada antrean LPD yang perlu dikirim.',
          completed_at:Date.now(),error:message
        });
        v95SetCloudStatus(message,false);
        return {paused:true,reason:'assignment-queue-protection',pendingAssignments,totalPending,pendingLpd:0,message};
      }
      v95PublishSyncProgress({active:false,status:'idle',total:0,processed:0,remaining:0,table_name:'',operation:'',stage:'Tidak ada perubahan lokal yang menunggu.',completed_at:Date.now(),error:''});
      v95SetCloudStatus('Turso Online · semua perubahan lokal sudah tersinkron',true);
      return;
    }
    v95PublishSyncProgress({active:true,status:'running',total:snapshot.length,processed:0,remaining:snapshot.length,table_name:'',operation:'',stage:protectAssignmentBacklog?'Mengirim antrean LPD saja · Assignment tetap dijeda aman…':'Menyiapkan antrean sinkronisasi…',started_at:Date.now(),completed_at:null});
    v95SetCloudStatus(protectAssignmentBacklog
      ?`Mengirim ${snapshot.length.toLocaleString('id-ID')} perubahan LPD · ${pendingAssignments.toLocaleString('id-ID')} Assignment tetap dijeda…`
      :`Mengirim ${snapshot.length.toLocaleString('id-ID')} perubahan…`,false);
    const pkOf=item=>String(JSON.parse(item.pk_json));
    let queueProgressDirty=false,acknowledgedItems=0;
    // Queue revisions are acknowledged in SQLite after each successful cloud
    // batch, but the full WASM database is exported to IndexedDB only once at
    // the end (or on failure). Exporting a 100+ MB database for every tiny
    // customer batch made large queues effectively stall.
    const persistQueueProgress=async()=>{
      if(!queueProgressDirty)return;
      await v95OriginalPersist();
      queueProgressDirty=false;
    };
    const acknowledge=async(items)=>{
      if(!items.length)return;
      db.run('BEGIN');
      try{
        for(const item of items)db.run('DELETE FROM _v95_change_queue WHERE id=? AND revision=?',[item.id,item.revision]);
        db.run('COMMIT');
      }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
      queueProgressDirty=true;
      acknowledgedItems+=items.length;
      const acknowledgedTable=String(items[0]?.table_name||v95SyncProgressState.table_name||'');
      const acknowledgedOperation=String(items[0]?.op||v95SyncProgressState.operation||'');
      v95PublishSyncProgress({
        active:true,status:'running',processed:acknowledgedItems,
        remaining:Math.max(0,snapshot.length-acknowledgedItems),
        table_name:acknowledgedTable,operation:acknowledgedOperation,
        stage:'Batch berhasil · progres antrean lokal diperbarui.'
      });
      v95SetCloudStatus(`Batch tersinkron · ${acknowledgedItems.toLocaleString('id-ID')} revisi diproses dari ${snapshot.length.toLocaleString('id-ID')} · antrean tersimpan aman`,false);
    };
    try{
      const groups=new Map();
      for(const item of snapshot){if(!groups.has(item.table_name))groups.set(item.table_name,[]);groups.get(item.table_name).push(item);}
      syncTables: for(const [table,items] of groups){
        if(v95IsSyncQueuePaused())break syncTables;
        v95PublishSyncProgress({active:true,status:'running',table_name:table,operation:'',stage:'Memproses tabel '+table+'…'});
        const meta=V95_TABLES[table];
        if(!meta)throw new Error(`Tabel perubahan tidak dikenal: ${table}`);
        const deleteItems=items.filter(x=>x.op==='D');
        if(deleteItems.length)v95PublishSyncProgress({active:true,status:'running',table_name:table,operation:'D',stage:'Mengirim penghapusan '+table+'…'});
        const deleteKeys=[...new Set(deleteItems.map(pkOf))];
        for(const keyBatch of v95Chunks(deleteKeys,100)){
          if(v95IsSyncQueuePaused())break syncTables;
          if(!keyBatch.length)continue;
          const {error}=await v95Client.from(table).delete().in(meta.pk,keyBatch);
          if(error)throw new Error(`${table} delete: ${error.message}`);
          await acknowledge(deleteItems.filter(x=>keyBatch.includes(pkOf(x))));
        }
        const updateItems=items.filter(x=>x.op!=='D');
        if(updateItems.length)v95PublishSyncProgress({active:true,status:'running',table_name:table,operation:'U',stage:'Mengirim tambah/ubah '+table+'…'});
        const updateKeys=[...new Set(updateItems.map(pkOf))];
        for(const keyBatch of v95Chunks(updateKeys,120)){
          if(v95IsSyncQueuePaused())break syncTables;
          if(!keyBatch.length)continue;
          const records=rows(`SELECT * FROM "${table}" WHERE "${meta.pk}" IN (${keyBatch.map(()=>'?').join(',')})`,keyBatch);
          const found=new Set(records.map(r=>String(r[meta.pk])));
          const vanished=keyBatch.filter(k=>!found.has(String(k)));
          if(vanished.length){
            const {error}=await v95Client.from(table).delete().in(meta.pk,vanished);
            if(error)throw new Error(`${table} cleanup: ${error.message}`);
            await acknowledge(updateItems.filter(x=>vanished.includes(pkOf(x))));
          }
          const payload=records.map(r=>({...r,owner_id:(v95AccessProfile?.owner_id||v95Session.user.id)}));
          // Assignment payloads contain many columns and the Worker performs
          // tenant checks plus row writes before acknowledging the request.
          // Keep each request bounded; fall back to smaller idempotent pieces
          // after transient fetch/Worker failures. Customers retain their tuned
          // batch of 50; other tables keep the existing 100-row limit.
          const uploadBatchSize=table==='customers'?50:table==='assignments'?25:100;
          for(const batch of v95Chunks(payload,uploadBatchSize)){
            if(v95IsSyncQueuePaused())break syncTables;
            if(table==='customers')await v95UploadCustomerBatchWithRetry(batch,3);
            else await v95UploadSyncBatchWithRetry(table,batch,meta,3,2);
            const successfulKeys=new Set(batch.map(r=>String(r[meta.pk])));
            await acknowledge(updateItems.filter(x=>successfulKeys.has(pkOf(x))));
          }
        }
      }
      if(v95IsSyncQueuePaused()){
        await persistQueueProgress();
        const remainingAfterPause=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
        const message='Antrean dihentikan pada batas batch. '+acknowledgedItems.toLocaleString('id-ID')+
          ' revisi yang sudah berhasil tetap tersimpan; '+remainingAfterPause.toLocaleString('id-ID')+' revisi tersisa dan tidak dihapus.';
        v95PublishSyncProgress({active:false,status:'paused',total:snapshot.length,processed:acknowledgedItems,remaining:remainingAfterPause,stage:'Antrean dijeda dengan aman setelah batch selesai.',completed_at:Date.now(),error:message});
        v95SetCloudStatus(message,false);
        return {paused:true,reason:'user-paused',processed:acknowledgedItems,remaining:remainingAfterPause,message};
      }
      await persistQueueProgress();
      const remaining=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      if(protectAssignmentBacklog){
        const remainingLpd=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name='lpd_records'")[0]?.n||0);
        const remainingAssignments=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name='assignments'")[0]?.n||0);
        const remainingOther=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue WHERE table_name NOT IN ('assignments','lpd_records')")[0]?.n||0);
        const remainingTotal=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
        const message='Sinkronisasi LPD '+acknowledgedItems.toLocaleString('id-ID')+' revisi selesai. '+
          (remainingLpd?remainingLpd.toLocaleString('id-ID')+' revisi LPD masih menunggu batch berikutnya. ':'')+
          remainingAssignments.toLocaleString('id-ID')+' revisi Assignment dan '+
          remainingOther.toLocaleString('id-ID')+' revisi tabel lain tetap ditahan agar kuota Hyperdrive terlindungi. Tidak ada antrean yang dihapus.';
        // Do not schedule a tight retry loop for the protected Assignment queue.
        // The next manual/background cycle can continue another LPD batch.
        v95PublishSyncProgress({
          active:false,status:'paused',total:totalPending,
          processed:acknowledgedItems,remaining:remainingTotal,
          table_name:remainingLpd?'lpd_records':'assignments',operation:'',
          stage:remainingLpd?'Batch LPD selesai · batch berikutnya menunggu siklus sinkronisasi berikutnya.':'LPD tersinkron · Assignment tetap dijeda aman.',
          completed_at:Date.now(),error:message
        });
        v95SetCloudStatus(message,false);
        return {paused:true,pausedAssignments:true,reason:'assignment-queue-protection',
          syncedTable:'lpd_records',processed:acknowledgedItems,pendingAssignments:remainingAssignments,
          pendingLpd:remainingLpd,pendingOther:remainingOther,totalPending:remainingTotal,message};
      }
      if(remaining)throw new Error(remaining.toLocaleString('id-ID')+' perubahan masih menunggu sinkronisasi.');
      pushCompleted=true;
      v95PublishSyncProgress({active:false,status:'complete',total:snapshot.length,processed:acknowledgedItems,remaining:0,table_name:'',operation:'',stage:'Semua revisi berhasil disinkronkan dan progres tersimpan.',completed_at:Date.now(),error:''});
      v95SetCloudStatus('Turso Online · semua perubahan lokal sudah tersinkron',true);
    }catch(e){
      // Save acknowledged progress once if a later batch fails. If persistence
      // itself fails, cloud upserts/deletes are idempotent and the old queue
      // snapshot remains available for a safe retry on the next run.
      try{await persistQueueProgress();}catch(persistError){console.error('Simpan progres antrean:',persistError.message||persistError);}
      // Successful batches stay acknowledged; failed and not-yet-sent revisions remain queued.
      const queueRemaining=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      v95PublishSyncProgress({active:false,status:'error',total:snapshot.length,processed:acknowledgedItems,remaining:queueRemaining,table_name:v95SyncProgressState.table_name,operation:v95SyncProgressState.operation,stage:'Sinkronisasi berhenti · perubahan yang belum berhasil tetap berada di antrean.',completed_at:Date.now(),error:e?.message||String(e)});
      v95SetCloudStatus('Belum tersinkron · '+(e.message||String(e)),false);
      console.error('V95 cloud sync failed:',e);
      throw e;
    }
  })();
  try{return await v95SyncPromise;}finally{
    v95SyncPromise=null;
    if(pushCompleted&&v95CloudReady&&db){
      const remaining=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
      if(remaining)v95ScheduleBackgroundSync(350,'new-local-edits-after-push');
    }
  }
}
window.v95PrepareCustomerSort = async function(){
  // Sorting metadata must never flush the normal Assignment change queue.
  // Pending customer edits are handled only by the user's explicit sync action.
  if(!db || !v95CloudReady || !v95Client || !v95Session){
    throw new Error('Database TiDB belum siap. Urutan tetap dapat disimpan lokal.');
  }
  return true;
};
window.v95PersistLocalOnly = async function(){
  if(!db)return false;
  if(v95AutoPersistTimer){clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;}
  await v95OriginalPersist();
  return true;
};
persist=async function(){
  if(!db)return;
  if(v95AutoPersistTimer){clearTimeout(v95AutoPersistTimer);v95AutoPersistTimer=null;}
  await v95OriginalPersist();
  if(v95CloudReady&&!v95Hydrating&&!window.__v95RestoringBackup){
    try{await v95SyncChanges();}catch(e){console.warn('Perubahan tetap tersimpan lokal dan masuk antrean cloud:',e.message||e);}
  }
};
function v95SetOnlineReady(session, assignmentCount, fromCache){
  v95Hydrating=false;
  v95CloudReady=true;
  try{localStorage.setItem('cdsV95CacheOwner',String(session?.user?.id||''));}catch(e){console.warn('Cache owner marker:',e.message||e);}
  try{localStorage.setItem('cdsV95CacheUpdatedAt',new Date().toISOString());}catch(e){}
  v95ShowAuthWall(false);
  const signOut=document.getElementById('v95SignOut');if(signOut)signOut.disabled=false;
  const refresh=document.getElementById('v95RefreshData');if(refresh)refresh.disabled=false;
  const syncButton=document.getElementById('v95SyncNow');
  if(syncButton){
    syncButton.onclick=()=>v95RunManualSync();
    syncButton.disabled=false;
  }
  v95SetCloudStatus(fromCache
    ?`IndexedDB aktif · ${Number(assignmentCount||0).toLocaleString('id-ID')} penugasan · cek cloud berjalan di latar belakang`
    :'Baseline Turso selesai · cache lokal tersimpan',true);
  const runtime=document.getElementById('runtimeStatus');
  if(runtime)runtime.textContent=fromCache
    ?'Aplikasi dibuka dari IndexedDB. Pemeriksaan perubahan Turso berjalan melalui polling saat aplikasi aktif.'
    :'Data awal diambil dari Turso dan disimpan ke IndexedDB untuk pembukaan berikutnya.';
  v95StartRealtimeSync();
  const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
  const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=!db;
  const about=document.getElementById('dbDetails');
  if(about){
    const tag='<p><b>Sumber utama:</b> Turso Cloud</p><p><b>Cache browser:</b> SQLite WASM / IndexedDB</p>';
    if(!about.innerHTML.includes('Cache browser'))about.innerHTML+=tag;
  }
  // Paint the dashboard explicitly after IndexedDB/Supabase is ready.
  // Do not rely only on requestIdleCallback: Android may keep the page busy for a long time.
  const dashboardPage=document.getElementById('dashboard');
  if(dashboardPage?.classList.contains('active')){
    const renderReadyDashboard=()=>{
      if(!db||!v95CloudReady||!dashboardPage.classList.contains('active'))return;
      try{
        const rendered=dashboard();
        if(rendered&&typeof rendered.catch==='function')rendered.catch(error=>console.warn('Dashboard startup:',error));
      }catch(error){console.warn('Dashboard startup:',error);}
    };
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(renderReadyDashboard);
    else setTimeout(renderReadyDashboard,80);
  }
  // These are intentionally non-blocking. Neither is allowed to delay database readiness.
  v95PreloadGoogleIdentity().catch(e=>console.warn('Google Identity preload:',e.message||e));
  v95AutoConnectDrive().catch(e=>console.warn('Drive auto-connect:',e.message||e));
}
function v95EnsureQueryIndexes(candidate){
  candidate.exec(`
    CREATE INDEX IF NOT EXISTS idx_assign_customer ON assignments(customer_code);
    CREATE INDEX IF NOT EXISTS idx_assign_da ON assignments(da_code);
    CREATE INDEX IF NOT EXISTS idx_assign_depo_div ON assignments(depo,divisi);
    CREATE INDEX IF NOT EXISTS idx_assign_route_week ON assignments(hp,minggu,divisi,da_code,depo);
    CREATE INDEX IF NOT EXISTS idx_assign_hp_numeric ON assignments(CAST(trim(COALESCE(hp,'')) AS INTEGER),customer_code,da_code);
    CREATE INDEX IF NOT EXISTS idx_assign_customer_sort ON assignments(customer_sort_order,assignment_id);
    CREATE INDEX IF NOT EXISTS idx_customer_kec ON customers(kecamatan);
  `);
}
function v95EnsureLocalSchema(candidate){
  const before=Number(rowsFromDb(candidate,"SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table','index')")[0]?.n||0);
  let schemaChanged=false;
  const safeSchema=V95_SQLITE_SCHEMA
    .replace(/\bCREATE\s+TABLE\s+/gi,'CREATE TABLE IF NOT EXISTS ')
    .replace(/\bCREATE\s+UNIQUE\s+INDEX\s+/gi,'CREATE UNIQUE INDEX IF NOT EXISTS ')
    .replace(/\bCREATE\s+INDEX\s+/gi,'CREATE INDEX IF NOT EXISTS ');
  candidate.exec(safeSchema);
  const assignmentColumns=rowsFromDb(candidate,'PRAGMA table_info("assignments")').map(x=>String(x.name));
  if(!assignmentColumns.includes('customer_sort_order')){
    candidate.run('ALTER TABLE assignments ADD COLUMN customer_sort_order INTEGER NOT NULL DEFAULT 2147483647');
    candidate.run('UPDATE assignments SET customer_sort_order=assignment_id');
    schemaChanged=true;
  }else{
    candidate.run('UPDATE assignments SET customer_sort_order=assignment_id WHERE customer_sort_order IS NULL');
  }
  v95EnsureQueryIndexes(candidate);
  // Older IndexedDB caches already have these DB LL tables but without the
  // cloud tenant column. Add it in place; preserve every imported DB LL row.
  for(const table of ['traffic_dbll_sample','traffic_plan_dbll_source']){
    const exists=rowsFromDb(candidate,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name=?",[table]).length>0;
    if(!exists)continue;
    const cols=rowsFromDb(candidate,'PRAGMA table_info("'+table+'")').map(x=>String(x.name));
    if(!cols.includes('owner_id')){
      candidate.run('ALTER TABLE "'+table+'" ADD COLUMN owner_id TEXT');
      schemaChanged=true;
    }
  }
  const after=Number(rowsFromDb(candidate,"SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table','index')")[0]?.n||0);
  return schemaChanged||after>before;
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
    console.warn('Cache lokal belum kompatibel; baseline Supabase Auth diperlukan:',e.message||e);
    return null;
  }
}

const V95_CLOUD_CURSOR_PREFIX='cdsV95CloudCursor:';
let v95DeltaSyncPromise=null;
let v95ApplyingCloud=false;
let v95RealtimeChannel=null;
let v95BackgroundSyncTimer=null;
let v95BackgroundPollTimer=null;
let v95CloudDeltaAvailable=null;
let v95CacheRestoreReason='';
function v95CloudCursorKey(){return V95_CLOUD_CURSOR_PREFIX+String(v95Session?.user?.id||'');}
function v95GetLocalCloudCursor(){
  try{const raw=localStorage.getItem(v95CloudCursorKey());return raw===null?null:Math.max(0,Number(raw)||0);}catch(_){return null;}
}
function v95SaveLocalCloudCursor(value){
  try{localStorage.setItem(v95CloudCursorKey(),String(Math.max(0,Number(value)||0)));}catch(e){console.warn('Simpan cursor sinkronisasi:',e.message||e);}
}
function v95IsMissingSyncTable(error){
  const m=String(error?.message||error||'').toLowerCase();
  return m.includes('v95_sync_changes')&&(m.includes('does not exist')||m.includes('schema cache')||m.includes('could not find'));
}
async function v95ReadCloudHighWater(){
  if(!v95Client||!v95Session)return null;
  const {data,error}=await v95Client.from('v95_sync_changes').select('id').eq('owner_id',v95AccessProfile?.owner_id||v95Session.user.id).order('id',{ascending:false}).limit(1);
  if(error){if(v95IsMissingSyncTable(error)){v95CloudDeltaAvailable=false;return null;}throw new Error('Membaca penanda sinkronisasi: '+error.message);}
  v95CloudDeltaAvailable=true;
  return Number(data?.[0]?.id||0);
}
function v95SqlitePkValue(table,value){
  const numeric=['area_cover','assignments','lpd_records','move_route_history','pw_area_adjustment_approval','pw_area_history','pw_area_map','pw_exclusions','pw_pw_review','pw_records','pw_runs','pw_uploads','sales_name_update_log'];
  return numeric.includes(table)?Number(value):String(value);
}
async function v95PullCloudChanges(afterId=null){
  if(!v95Client||!v95Session||!db)return {available:false,applied:0,cursor:afterId||0};
  let cursor=Math.max(0,Number(afterId)||0),readCursor=cursor;
  const latest=new Map();
  let externalChanged=false;
  let dashboardRelevantChanged=false;
  let masterAspChanged=false;
  let customerSortSyncId=0;
  let customerDataPurgeSyncId=0;
  const externalTables=new Set(['customer_photos','customer_survey_history','customer_survey_entries','app_settings','traffic_asp_tobe','traffic_asp_area_tobe']);
  for(;;){
    let query=v95Client.from('v95_sync_changes').select('id,table_name,pk_value,operation').eq('owner_id',v95AccessProfile?.owner_id||v95Session.user.id).gt('id',readCursor).order('id',{ascending:true}).limit(1000);
    const {data,error}=await query;
    if(error){if(v95IsMissingSyncTable(error)){v95CloudDeltaAvailable=false;return {available:false,applied:0,cursor};}throw new Error('Mengambil perubahan cloud: '+error.message);}
    if(!data?.length)break;
    for(const ev of data){
      const id=Number(ev.id)||readCursor;
      readCursor=Math.max(readCursor,id);
      const table=String(ev.table_name||''),pk=String(ev.pk_value??'');
      if(table==='customer_data_purge'){customerDataPurgeSyncId=Math.max(customerDataPurgeSyncId,id);continue;}
      if(!pk)continue;
      if(table==='customer_sort_order'){
        customerSortSyncId=Math.max(customerSortSyncId,id);
        continue;
      }
      if(!V95_TABLES[table]){
        if(externalTables.has(table))externalChanged=true;
        if(table==='customer_photos'||table==='customer_survey_history')dashboardRelevantChanged=true;
        if(table==='traffic_asp_tobe'||table==='traffic_asp_area_tobe')masterAspChanged=true;
        continue;
      }
      if(table==='assignments'||table==='customers'||table==='sales')dashboardRelevantChanged=true;
      latest.set(table+'|'+pk,{id,table,pk,operation:ev.operation==='D'?'D':'U'});
    }
    if(data.length<1000)break;
  }
  if(readCursor===cursor){v95CloudDeltaAvailable=true;return {available:true,applied:0,externalChanged:false,dashboardRelevantChanged:false,masterAspChanged:false,customerSortChanged:false,customerSortSyncId:0,cursor};}
  if(customerDataPurgeSyncId){
    // The purge marker is authoritative for both tables. Ignore older row-level
    // deltas, clear local pending edits, and preserve newer post-purge rows.
    for(const [key,event] of latest){
      if((event.table==='assignments'||event.table==='customers')&&event.id<customerDataPurgeSyncId)latest.delete(key);
    }
    v95ApplyingCloud=true;
    try{
      db.run('BEGIN');
      try{
        db.run('DELETE FROM assignments');
        db.run('DELETE FROM customers');
        db.run("DELETE FROM _v95_change_queue WHERE table_name IN ('assignments','customers')");
        db.run('COMMIT');
      }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
    }finally{v95ApplyingCloud=false;}
    dashboardRelevantChanged=true;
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
  let applied=customerDataPurgeSyncId?1:0;
  for(const [table,events] of groups){
    const meta=V95_TABLES[table],cols=rows(`PRAGMA table_info("${table}")`).map(x=>x.name);
    for(const batch of v95Chunks(events,80)){
      const updateKeys=batch.filter(x=>x.operation!=='D').map(x=>v95SqlitePkValue(table,x.pk));
      let remoteRows=[];
      if(updateKeys.length){
        const {data,error}=await v95Client.from(table).select('*').in(meta.pk,updateKeys);
        if(error)throw new Error(`Mengambil perubahan ${table}: ${error.message}`);
        remoteRows=data||[];
      }
      const rowMap=new Map(remoteRows.map(r=>[String(r[meta.pk]),r]));
      v95ApplyingCloud=true;
      try{
        db.run('BEGIN');
        try{
          for(const ev of batch){
            const key=v95SqlitePkValue(table,ev.pk),remote=rowMap.get(String(ev.pk));
            const pendingNow=rows('SELECT 1 AS yes FROM _v95_change_queue WHERE table_name=? AND pk_json=? LIMIT 1',[table,JSON.stringify(key)]).length>0;
            if(pendingNow)continue;
            if(ev.operation==='D'||!remote){
              db.run(`DELETE FROM "${table}" WHERE "${meta.pk}"=?`,[key]);
            }else{
              const values=cols.map(c=>remote[c]===undefined?null:remote[c]);
              db.run(`INSERT OR REPLACE INTO "${table}" (${cols.map(c=>'"'+c+'"').join(',')}) VALUES (${cols.map(()=>'?').join(',')})`,values);
            }
            // SQLite triggers mark a remote-applied row as local. Remove only this
            // exact event; rows that already had a local pending edit were skipped.
            db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,JSON.stringify(key)]);
            applied++;
          }
          db.run('COMMIT');
        }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
      }finally{v95ApplyingCloud=false;}
    }
  }
  // Persist changed SQLite rows before advancing the cursor. If the browser
  // closes during export/write, the next launch can safely replay the same delta.
  if(applied)await v95OriginalPersist();
  v95CloudDeltaAvailable=true;
  const localSortSyncId=Number(rows("SELECT value FROM _v95_local_meta WHERE key='customer_sort_sync_id'")[0]?.value||0);
  const customerSortChanged=customerSortSyncId>localSortSyncId;
  if(customerSortChanged){
    db.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('customer_sort_sync_pending_id',?)",[String(customerSortSyncId)]);
    // Persist the pending marker before advancing the cloud cursor. If local
    // persistence fails, the same cloud event will be replayed next time.
    await v95OriginalPersist();
  }
  v95SaveLocalCloudCursor(readCursor);
  return {available:true,applied,externalChanged,dashboardRelevantChanged,masterAspChanged,customerSortChanged,customerSortSyncId,cursor:readCursor};
}
const V95_MODULE_BACKFILL_TABLES=[
  'master_kecamatan',
  'traffic_asp','traffic_asp_area','traffic_asp_tobe','traffic_asp_area_tobe',
  'traffic_da_cover','traffic_dbll_sample','traffic_plan_dbll_source',
  'traffic_plans','traffic_plan_items'
];
function v95ModuleBackfillMarker(table){return 'turso_module_backfill_v1:'+table;}
function v95GetQueueOperation(table,pk){
  return rows('SELECT op FROM _v95_change_queue WHERE table_name=? AND pk_json=? LIMIT 1',[table,JSON.stringify(pk)])[0]?.op||'';
}
function v95QueueLocalRow(table,pk,operation='U'){
  db.run(
    "INSERT INTO _v95_change_queue(table_name,pk_json,op,revision) VALUES(?,?,?,1) "+
    "ON CONFLICT(table_name,pk_json) DO UPDATE SET op=excluded.op,revision=_v95_change_queue.revision+1",
    [table,JSON.stringify(pk),operation]
  );
}
function v95RowUpdatedAt(row){
  return Date.parse(row?.updated_at||row?.imported_at||row?.created_at||'')||0;
}
function v95RowsEqualForCloud(table,local,remote){
  const columns=rows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
  return columns.every(column=>String(local?.[column]??'')===String(remote?.[column]??''));
}
async function v95BackfillNewModuleTables(){
  if(!db||!v95Client||!v95Session||!v95CloudReady)return {tables:0,downloaded:0,queued:0,skipped:0};
  const owner=String(v95AccessProfile?.owner_id||v95Session.user.id);
  let tables=0,downloaded=0,queued=0,skipped=0,localOnlyKept=0,changed=false;
  for(const table of V95_MODULE_BACKFILL_TABLES){
    const marker=v95ModuleBackfillMarker(table);
    if(rows('SELECT 1 AS yes FROM _v95_local_meta WHERE key=? AND value=? LIMIT 1',[marker,'1']).length)continue;
    const meta=V95_TABLES[table];
    if(!meta)continue;
    const localColumns=rows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
    if(!localColumns.includes(meta.pk))continue;
    const cloudIds=new Set();
    let lastKey=null,tableFetched=0;
    try{
      for(;;){
        let query=v95Client.from(table).select('*').eq('owner_id',owner);
        // Keyset pagination avoids re-scanning all previously returned rows.
        if(lastKey!==null)query=query.gt(meta.pk,lastKey);
        const {data,error}=await query.order(meta.pk,{ascending:true}).range(0,199);
        if(error){
          if(Number(error.status)===403){skipped++;throw Object.assign(new Error('Akses modul belum diberikan'),{code:'MODULE_FORBIDDEN'});}
          throw new Error(table+': '+error.message);
        }
        const batch=Array.isArray(data)?data:[];
        if(!batch.length)break;
        db.run('BEGIN');
        try{
          for(const remote of batch){
            const pk=remote[meta.pk];
            const key=String(pk);
            cloudIds.add(key);
            const queueOp=v95GetQueueOperation(table,pk);
            if(queueOp){continue;}
            const local=rows('SELECT * FROM "'+table+'" WHERE "'+meta.pk+'"=? LIMIT 1',[pk])[0];
            if(local&&v95RowsEqualForCloud(table,local,remote))continue;
            if(local&&v95RowUpdatedAt(local)>v95RowUpdatedAt(remote)){
              v95QueueLocalRow(table,pk,'U');
              queued++;continue;
            }
            const values=localColumns.map(column=>remote[column]===undefined?null:remote[column]);
            db.run(
              'INSERT OR REPLACE INTO "'+table+'" ('+localColumns.map(c=>'"'+c+'"').join(',')+') VALUES ('+localColumns.map(()=>'?').join(',')+')',
              values
            );
            db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,JSON.stringify(pk)]);
            downloaded++;changed=true;
          }
          db.run('COMMIT');
        }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
        tableFetched+=batch.length;
        lastKey=batch[batch.length-1]?.[meta.pk];
        if(lastKey===null||lastKey===undefined)throw new Error(table+': cursor primary key tidak tersedia.');
        if(batch.length<200)break;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }catch(error){
      if(error?.code==='MODULE_FORBIDDEN')continue;
      console.warn('[V95] Backfill Turso tertunda untuk '+table+':',error.message||error);
      continue;
    }

    // Preserve local-only rows from an older cache, but do not automatically
    // resurrect a row that may have been deleted in Turso before this browser's
    // sync cursor was initialized. A user can resolve such a local-only record
    // explicitly through its module after reviewing the cloud state.
    const localRowsForTable=rows('SELECT "'+meta.pk+'" AS pk FROM "'+table+'"');
    for(const item of localRowsForTable){
      const pk=item.pk,key=String(pk);
      if(!cloudIds.has(key)&&!v95GetQueueOperation(table,pk))localOnlyKept++;
    }
    db.run('INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES(?,?)',[marker,'1']);
    tables++;
    console.info('[V95] Turso module backfill:',table,'cloud rows',tableFetched);
  }
  if(changed)await v95OriginalPersist();
  if(queued){
    try{await v95SyncChanges();}
    catch(error){console.warn('[V95] Baris modul lokal tetap dalam antrean Turso:',error.message||error);}
  }
  if(changed||tables)await v95OriginalPersist();
  return {tables,downloaded,queued,skipped,localOnlyKept};
}
async function v95RunBackgroundSync(reason='startup'){
  if(window.__v95RestoringBackup)return {available:false,applied:0,restore_in_progress:true};
  if(!v95CloudReady||!v95Session||!v95Client||!db)return {available:false,applied:0};
  if(v95DeltaSyncPromise)return v95DeltaSyncPromise;
  v95DeltaSyncPromise=(async()=>{
    let queuePushResult=null;
    try{
      // A manual "Periksa update" is a pull/check operation. Do not let a
      // large outbound local queue block it; the separate Sinkronkan button owns
      // uploads. Automatic/background cycles still push before pulling, subject
      // to the same Assignment queue protection guard.
      if(reason!=='manual')queuePushResult=await v95SyncChanges();
      let cursor=v95GetLocalCloudCursor();
      if(cursor===null){
        cursor=await v95ReadCloudHighWater();
        if(cursor===null)cursor=0;
        v95SaveLocalCloudCursor(cursor);
      }
      const result=await v95PullCloudChanges(cursor);
      if(!result.available){
        v95SetCloudStatus('Turso terhubung, tetapi log sinkronisasi belum tersedia pada database ini.',false);
        return result;
      }
      const backfill=await v95BackfillNewModuleTables();
      if(backfill.tables||backfill.downloaded||backfill.queued||backfill.localOnlyKept){
        console.info('[V95] Hasil backfill tabel modul Turso:',backfill);
        if(backfill.localOnlyKept)console.warn('[V95] Ada baris modul lokal yang tidak ditemukan di Turso; data dipertahankan lokal dan tidak otomatis diunggah untuk mencegah menghidupkan kembali data yang mungkin telah dihapus di cloud.');
        if(backfill.downloaded||backfill.queued){
          const active=document.querySelector('.page.active')?.id;
          if(['masterKecamatanPage','masterAspPage','trafficPage','routePlannerPage'].includes(active)){
            try{setPage(active);}catch(error){console.warn('Refresh halaman modul setelah backfill:',error.message||error);}
          }
        }
      }
      const status=queuePushResult?.paused
        ?queuePushResult.message
        :result.applied
          ?`Turso Online · ${result.applied.toLocaleString('id-ID')} perubahan cloud diterapkan`
          :result.externalChanged?'Turso Online · metadata foto/survey diperbarui':'Turso Online · cache lokal tersinkron';
      v95SetCloudStatus(status,!queuePushResult?.paused);
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent=result.applied
        ?`${result.applied.toLocaleString('id-ID')} perubahan terbaru Turso diterapkan ke cache IndexedDB.`
        :'Cache IndexedDB sudah diperiksa; tidak ada perubahan cloud baru.';
      if(result.dashboardRelevantChanged)v95DashboardCache.at=0;
      if(result.masterAspChanged){
        try{await window.v95MasterAspReloadFromCloud?.();}catch(error){console.warn('Refresh Master ASP dari Turso:',error.message||error);}
      }
      if(result.applied){window.__v95BaseFiltersReady=false;}
      if((result.applied||result.externalChanged)&&document.getElementById('dashboard')?.classList.contains('active')){
        try{dashboard();}catch(e){console.warn('Refresh dashboard setelah sync:',e.message||e);}
      }
      if(result.applied){
        const active=document.querySelector('.page.active')?.id;
        if(['customers','sales','cover','routeRecap','lpdPage','masterKecamatanPage','masterAspPage','trafficPage','routePlannerPage'].includes(active)){
          try{setPage(active);}catch(e){console.warn('Refresh modul setelah sinkronisasi:',e.message||e);}
        }else if(active==='inputSurveyPage'){
          try{v95FieldOpenPage();}catch(e){console.warn('Refresh Input Survey setelah sinkronisasi:',e.message||e);}
        }
      }
      return result;
    }catch(e){
      v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda: '+(e.message||String(e)),false);
      console.warn('V95 background sync tertunda:',e.message||e);
      return {available:false,applied:0,error:e};
    }
  })();
  try{return await v95DeltaSyncPromise;}finally{v95DeltaSyncPromise=null;}
}
function v95ScheduleBackgroundSync(delay=900,reason='scheduled'){
  if(window.__v95RestoringBackup)return;
  if(v95BackgroundSyncTimer)clearTimeout(v95BackgroundSyncTimer);
  v95BackgroundSyncTimer=setTimeout(()=>{
    v95BackgroundSyncTimer=null;
    const run=()=>v95RunBackgroundSync(reason);
    if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:4000});else run();
  },delay);
}
function v95StartRealtimeSync(){
  if(V95_CFG.TURSO_WORKER_URL){
    if(v95RealtimeChannel){
      try{v95Client?.removeChannel(v95RealtimeChannel)?.catch?.(()=>{});}catch(_){}
      v95RealtimeChannel=null;
    }
    // The Worker bridge currently uses authenticated polling; do not present
    // a stub Realtime channel as a live subscription.
    return;
  }
  if(!v95Client||!v95Session||!v95CloudReady||!v95Client.channel)return;
  try{
    if(v95RealtimeChannel){v95Client.removeChannel(v95RealtimeChannel).catch(()=>{});v95RealtimeChannel=null;}
    v95RealtimeChannel=v95Client.channel('v95-sync-'+v95Session.user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'v95_sync_changes',filter:'owner_id=eq.'+v95Session.user.id},()=>v95ScheduleBackgroundSync(350,'realtime'))
      .subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('Realtime V95 tidak tersedia; sinkronisasi tetap berjalan saat aplikasi dibuka/aktif.');});
  }catch(e){console.warn('Realtime V95:',e.message||e);}
}
if(!window.__v95SyncLifecycleBound){
  window.__v95SyncLifecycleBound=true;
  window.addEventListener('online',()=>v95ScheduleBackgroundSync(300,'online'));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&v95CloudReady)v95ScheduleBackgroundSync(250,'visible');});
  // Backup polling every five minutes. IndexedDB remains the primary local source;
  // the cursor index keeps each cloud check proportional to the pending changes. Realtime remains the fast path.
  v95BackgroundPollTimer=setInterval(()=>{
    if(v95CloudReady&&navigator.onLine&&!document.hidden)v95ScheduleBackgroundSync(0,'periodic');
  },300000);
}

async function v95FetchFullRemoteDatabase(){
  const nextDb=new SQL.Database();
  try{
    nextDb.exec(V95_SQLITE_SCHEMA);
    const names=rowsFromDb(nextDb,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
    const needed=Object.keys(V95_TABLES);
    const missing=needed.filter(t=>!names.includes(t));
    if(missing.length)throw new Error('Skema lokal tidak lengkap: '+missing.join(', '));
    let total=0;
    for(let i=0;i<needed.length;i++){
      const loaded=await v95LoadRemoteTable(nextDb,needed[i],i,needed.length);
      total+=loaded;
    }
    // Build local query indexes after bulk loading, before Dashboard can query
    // hundreds of thousands of assignments on Android's main thread.
    v95EnsureQueryIndexes(nextDb);
    return {database:nextDb,total};
  }catch(e){try{nextDb.close()}catch(_){}throw e;}
}
function v95CopyLocalOnlyTables(sourceDb,targetDb){
  const shared=new Set([...Object.keys(V95_TABLES),'_v95_change_queue','_v95_local_meta']);
  const quoteName=name=>'"'+String(name).replace(/"/g,'""')+'"';
  const tables=rowsFromDb(sourceDb,"SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  let copiedTables=0,copiedRows=0;
  for(const table of tables){
    const name=String(table.name||'');
    if(!name||shared.has(name)||!table.sql)continue;
    const exists=rowsFromDb(targetDb,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name=?",[name]).length>0;
    if(exists)continue;
    targetDb.exec(table.sql);
    const columns=rowsFromDb(sourceDb,'PRAGMA table_info('+quoteName(name)+')').map(x=>String(x.name));
    if(columns.length){
      const read=sourceDb.prepare('SELECT * FROM '+quoteName(name));
      const write=targetDb.prepare('INSERT OR REPLACE INTO '+quoteName(name)+' ('+columns.map(quoteName).join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
      try{
        while(read.step()){
          const row=read.getAsObject();
          write.run(columns.map(col=>row[col]===undefined?null:row[col]));
          copiedRows++;
        }
      }finally{read.free();write.free();}
    }
    const indexes=rowsFromDb(sourceDb,"SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL",[name]);
    for(const index of indexes)if(index.sql)targetDb.exec(index.sql);
    const triggers=rowsFromDb(sourceDb,"SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name=? AND sql IS NOT NULL",[name]);
    for(const trigger of triggers){
      if(trigger.sql&&!String(trigger.name||'').startsWith('v95q_'))targetDb.exec(trigger.sql);
    }
    copiedTables++;
  }
  return {tables:copiedTables,rows:copiedRows};
}

function v95MergeLegacyModuleRows(sourceDb,targetDb){
  const candidates=['master_kecamatan','traffic_asp','traffic_asp_area','traffic_asp_tobe','traffic_asp_area_tobe','traffic_da_cover','traffic_dbll_sample','traffic_plan_dbll_source','traffic_plans','traffic_plan_items'];
  const quoteName=name=>'"'+String(name).replace(/"/g,'""')+'"';
  let mergedTables=0,mergedRows=0,cloudPreferred=0;
  for(const table of candidates){
    const sourceExists=rowsFromDb(sourceDb,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name=?",[table]).length>0;
    const targetExists=rowsFromDb(targetDb,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name=?",[table]).length>0;
    if(!sourceExists||!targetExists)continue;
    const pk=V95_TABLES[table]?.pk;
    if(!pk)continue;
    const sourceColumns=rowsFromDb(sourceDb,'PRAGMA table_info('+quoteName(table)+')').map(x=>String(x.name));
    const targetColumns=rowsFromDb(targetDb,'PRAGMA table_info('+quoteName(table)+')').map(x=>String(x.name));
    const columns=sourceColumns.filter(c=>targetColumns.includes(c));
    if(!columns.includes(pk))continue;
    const read=sourceDb.prepare('SELECT * FROM '+quoteName(table));
    const write=targetDb.prepare('INSERT OR REPLACE INTO '+quoteName(table)+' ('+columns.map(quoteName).join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
    let tableMerged=0;
    try{
      while(read.step()){
        const local=read.getAsObject();
        const existing=rowsFromDb(targetDb,'SELECT * FROM '+quoteName(table)+' WHERE '+quoteName(pk)+'=? LIMIT 1',[local[pk]])[0];
        let shouldMerge=!existing;
        if(existing){
          const changed=columns.some(col=>String(local[col]??'')!==String(existing[col]??''));
          if(changed){
            const localTime=Date.parse(local.updated_at||local.created_at||local.imported_at||'')||0;
            const cloudTime=Date.parse(existing.updated_at||existing.created_at||'')||0;
            if(localTime>cloudTime)shouldMerge=true;
            else cloudPreferred++; // equal or missing timestamps: preserve the current cloud value
          }
        }
        if(shouldMerge){
          write.run(columns.map(col=>local[col]===undefined?null:local[col]));
          tableMerged++;
          mergedRows++;
        }
      }
    }finally{read.free();write.free();}
    if(tableMerged)mergedTables++;
  }
  return {tables:mergedTables,rows:mergedRows,cloudPreferred};
}

function v95TursoCacheBackendKey(session){
  return 'cdsV95CacheBackend:'+String(session?.user?.id||'');
}
function v95MarkTursoCacheBackend(session){
  if(!V95_CFG.TURSO_WORKER_URL)return;
  try{localStorage.setItem(v95TursoCacheBackendKey(session),'turso-worker-v1');}catch(e){console.warn('Simpan penanda backend cache:',e.message||e);}
}
async function v95EnsureSqlEngine(){
  if(SQL)return SQL;
  if(!window.initSqlJs)throw new Error('SQLite WASM belum termuat. Periksa koneksi CDN sql.js lalu muat ulang aplikasi.');
  // Match the WASM binary to the sql.js version loaded by index.html (1.16.0).
  SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+f});
  return SQL;
}
async function v95BootSession(session){
  await v95EnsureSqlEngine();
  v95Session=session;
  v95AccessProfile=null;
  v95CloudReady=false;
  v95Hydrating=true;
  v95StandaloneRoutePlannerOnly=false;
  window.v95RoutePlannerStandaloneOnly=false;
  v95ShowAuthWall(true);
  document.getElementById('v95LoginForm').style.display='none';
  document.getElementById('v95LoadProgress').style.display='block';
  if(db){try{db.close()}catch(_){}db=null;}
  try{
    const profile=await v95LoadCurrentAccess(session);
    const routePlannerOnly=v95IsRoutePlannerOnly(profile);
    const noAllowedModules=v95IsUserWithoutModules(profile);
    console.info('[CustomerStudio V95] startup access decision:',{
      role:profile.role,allowed_modules:profile.allowed_modules,routePlannerOnly,noAllowedModules
    });
    if(routePlannerOnly||noAllowedModules){v95EnterNoDatabaseMode(profile);return;}

    const cached=await v95TryRestoreLocalCache(session);
    const backendKey=v95TursoCacheBackendKey(session);
    let cacheBackendReady=!V95_CFG.TURSO_WORKER_URL;
    try{cacheBackendReady=cacheBackendReady||localStorage.getItem(backendKey)==='turso-worker-v1';}catch(_){}
    
    if(cached&&cacheBackendReady){
      db=cached.database;
      const queueUpgraded=v95InstallChangeQueue(db);
      v95SetLoadProgress(65,'Membuka cache lokal: '+cached.assignmentCount.toLocaleString('id-ID')+' penugasan…');
      afterOpen();
      if(cached.schemaUpgraded||queueUpgraded){
        v95SetLoadProgress(82,'Menyimpan peningkatan cache lokal…');
        await v95OriginalPersist();
      }
      v95Hydrating=false;
      v95CloudReady=true;
      v95SetOnlineReady(session,cached.assignmentCount,true);
      window.v95ApplyUserAccessUi?.(profile);
      v95ScheduleBackgroundSync(700,'cache-open');
      return;
    }

    // One-time safe switch from a legacy Supabase cache to the Turso backend.
    // Preserve its pending local changes first; then replace the snapshot from Turso.
    if(cached&&!cacheBackendReady){
      const legacyDb=cached.database;
      db=legacyDb;
      v95InstallChangeQueue(db);
      v95SetLoadProgress(8,'Menyiapkan perpindahan cache lama ke Turso…');
      try{
        v95Hydrating=false;
        v95CloudReady=true;
        const pending=Number(rows('SELECT COUNT(*) AS n FROM _v95_change_queue')[0]?.n||0);
        if(pending){
          v95SetLoadProgress(12,'Mengirim '+pending.toLocaleString('id-ID')+' perubahan lokal yang belum tersinkron…');
          await v95SyncChanges();
        }
        v95Hydrating=true;
        v95CloudReady=false;
        const baselineCursor=await v95ReadCloudHighWater();
        v95SetLoadProgress(18,'Menyelaraskan seluruh database dari Turso untuk pertama kali…');
        const fresh=await v95FetchFullRemoteDatabase();
        const localOnly=v95CopyLocalOnlyTables(legacyDb,fresh.database);
        db=fresh.database;
        v95InstallChangeQueue(db);
        const moduleMerge=v95MergeLegacyModuleRows(legacyDb,db);
        v95SetLoadProgress(93,'Baseline Turso diterima: '+fresh.total.toLocaleString('id-ID')+' baris · '+localOnly.tables+' tabel lokal dipertahankan · '+moduleMerge.rows+' perubahan modul lokal dijaga. Menyiapkan Dashboard…');
        afterOpen();
        await v95OriginalPersist();
        try{legacyDb.close();}catch(_){}
        v95MarkTursoCacheBackend(session);
        v95Hydrating=false;
        v95CloudReady=true;
        const assignmentCount=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
        v95SetOnlineReady(session,assignmentCount,false);
        window.v95ApplyUserAccessUi?.(profile);
        if(baselineCursor!==null){
          try{
            const delta=await v95PullCloudChanges(baselineCursor);
            if(delta.available)v95SaveLocalCloudCursor(delta.cursor);
          }catch(e){
            console.warn('Perubahan selama baseline Turso akan diambil ulang:',e.message||e);
            v95ScheduleBackgroundSync(1200,'turso-baseline-retry');
          }
        }
        if(moduleMerge.rows)v95ScheduleBackgroundSync(700,'legacy-module-table-migration');
        return;
      }catch(migrationError){
        if(db&&db!==legacyDb){try{db.close()}catch(_){}}
        db=legacyDb;
        v95Hydrating=false;
        v95CloudReady=true;
        try{afterOpen();}catch(_){}
        v95SetOnlineReady(session,cached.assignmentCount,true);
        window.v95ApplyUserAccessUi?.(profile);
        v95SetCloudStatus('Cache lama tetap aman · penyelarasan awal Turso tertunda: '+(migrationError.message||migrationError),false);
        console.warn('Perpindahan backend Turso ditunda; cache lama dipertahankan:',migrationError);
        return;
      }
    }

    // No compatible cache exists: first-use full snapshot from the current cloud backend.
    v95SetLoadProgress(4,(v95CacheRestoreReason?'Cache lokal dilewati: '+v95CacheRestoreReason+'. ':'Cache lokal belum tersedia. ')+'Mengambil database awal dari Turso…');
    let baselineCursor=null;
    try{baselineCursor=await v95ReadCloudHighWater();}
    catch(e){console.warn('Penanda sinkronisasi Turso belum dapat dibaca:',e.message||e);}
    const fresh=await v95FetchFullRemoteDatabase();
    db=fresh.database;
    v95InstallChangeQueue(db);
    v95SetLoadProgress(93,'Data awal Turso diterima: '+fresh.total.toLocaleString('id-ID')+' baris. Menyiapkan Dashboard…');
    afterOpen();
    await v95OriginalPersist();
    v95MarkTursoCacheBackend(session);
    v95Hydrating=false;
    v95CloudReady=true;
    const assignmentCount=Number(rows('SELECT COUNT(*) AS n FROM assignments')[0]?.n||0);
    v95SetOnlineReady(session,assignmentCount,false);
    window.v95ApplyUserAccessUi?.(profile);
    if(baselineCursor!==null){
      try{
        const delta=await v95PullCloudChanges(baselineCursor);
        if(delta.available)v95SaveLocalCloudCursor(delta.cursor);
      }catch(e){
        console.warn('Perubahan saat baseline Turso akan disinkronkan ulang:',e.message||e);
        v95ScheduleBackgroundSync(1200,'baseline-retry');
      }
    }
  }catch(e){
    v95Hydrating=false;v95CloudReady=false;
    try{db?.close()}catch(_){}db=null;
    document.getElementById('v95LoginForm').style.display='block';
    document.getElementById('v95LoadProgress').style.display='none';
    v95SetAuthStatus('Gagal menyiapkan database: '+(e.message||String(e))+'\\nCache lokal lama tetap dipertahankan jika tersedia.',true);
    console.error('V95 Turso boot failed:',e);
    throw e;
  }
}
async function v95CountRemoteRows(table){
  const meta=V95_TABLES[table];
  const {count,error}=await v95Client.from(table).select(meta.pk,{count:'exact',head:true});
  if(error)throw new Error('Menghitung '+table+' di TiDB: '+error.message);
  if(count===null||count===undefined)throw new Error('TiDB tidak mengembalikan jumlah baris '+table+'.');
  return Number(count)||0;
}
async function v95ReconcileMasterTable(table,remoteCount){
  const meta=V95_TABLES[table];
  const localBefore=Number(rows('SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0);
  if(localBefore===remoteCount)return {table,remote:remoteCount,before:localBefore,after:localBefore,loaded:0,preserved:0,changed:false};
  // Never delete local-only rows automatically. If local count is already
  // higher than TiDB, preserve it and report the discrepancy for investigation.
  if(localBefore>remoteCount)return {table,remote:remoteCount,before:localBefore,after:localBefore,loaded:0,preserved:0,changed:false,localAhead:true};
  const columns=rows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
  const statement=db.prepare('INSERT OR REPLACE INTO "'+table+'" ('+columns.map(c=>'"'+c.replace(/"/g,'""')+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
  let lastKey=null,loaded=0,merged=0,preserved=0;
  try{
    for(;;){
      let query=v95Client.from(table).select(columns.join(','));
      if(lastKey!==null)query=query.gt(meta.pk,lastKey);
      // Both master tables use a primary-key cursor and explicit ascending order.
      query=query.order(meta.pk,{ascending:true});
      const {data,error}=await query.range(0,4999);
      if(error)throw new Error('Mengunduh '+table+' dari TiDB: '+error.message);
      if(!data||!data.length)break;
      // Never replace a row with a cloud copy while this device has a pending
      // local upsert/delete for that same primary key.
      const pending=new Set(rows('SELECT pk_json FROM _v95_change_queue WHERE table_name=?',[table]).map(x=>String(x.pk_json)));
      const appliedKeys=[];
      db.run('BEGIN');
      try{
        for(const row of data){
          const key=row[meta.pk];
          if(key===null||key===undefined)throw new Error(table+': primary key kosong dalam snapshot TiDB.');
          const keyJson=JSON.stringify(key);
          if(pending.has(keyJson)){preserved++;continue;}
          statement.run(columns.map(c=>row[c]===undefined?null:row[c]));
          appliedKeys.push(keyJson);
          merged++;
        }
        // INSERT OR REPLACE fires the local change-queue triggers. Remove only
        // the synthetic revision=1 entries created by this cloud snapshot.
        // Existing pending revisions were skipped and are never acknowledged.
        for(const keyBatch of v95Chunks(appliedKeys,100)){
          db.run("DELETE FROM _v95_change_queue WHERE table_name=? AND revision=1 AND pk_json IN ("+keyBatch.map(()=>'?').join(',')+")",[table,...keyBatch]);
        }
        db.run('COMMIT');
      }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
      loaded+=data.length;
      lastKey=data[data.length-1]?.[meta.pk];
      if(lastKey===null||lastKey===undefined)throw new Error(table+': cursor primary key tidak tersedia.');
      const runtime=document.getElementById('runtimeStatus');
      if(runtime)runtime.textContent='Melengkapi '+table+' dari TiDB: '+loaded.toLocaleString('id-ID')+' / '+remoteCount.toLocaleString('id-ID')+' baris…';
      await new Promise(resolve=>setTimeout(resolve,0));
      if(data.length<5000)break;
    }
  }finally{statement.free();}
  if(loaded!==remoteCount){
    throw new Error('Snapshot '+table+' belum konsisten: TiDB melaporkan '+remoteCount.toLocaleString('id-ID')+' baris, tetapi terbaca '+loaded.toLocaleString('id-ID')+'. Data yang sudah diterima dipertahankan; periksa update dapat diulang.');
  }
  const remoteAfter=await v95CountRemoteRows(table);
  if(remoteAfter!==loaded){
    throw new Error('Data '+table+' berubah saat snapshot berjalan. Terbaca '+loaded.toLocaleString('id-ID')+' baris; jumlah terbaru TiDB '+remoteAfter.toLocaleString('id-ID')+'. Ulangi Periksa update.');
  }
  const localAfter=Number(rows('SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0);
  return {table,remote:remoteCount,before:localBefore,after:localAfter,loaded,preserved,changed:true};
}
async function v95ReconcileMasterSnapshots(){
  // Capture the cloud change-log high-water mark before reading the full
  // snapshot. Changes made while pages are downloading are pulled afterward.
  let snapshotCursor=null;
  try{snapshotCursor=await v95ReadCloudHighWater();}catch(error){console.warn('High-water snapshot master tidak tersedia:',error.message||error);}
  const tables=['customers','assignments'];
  const counts={};
  for(const table of tables){
    counts[table]={remote:await v95CountRemoteRows(table),local:Number(rows('SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0)};
  }
  const repaired=[];
  let masterChanged=false;
  for(const table of tables){
    if(counts[table].remote!==counts[table].local){
      const result=await v95ReconcileMasterTable(table,counts[table].remote);
      repaired.push(result);
      masterChanged=masterChanged||!!result.changed;
    }
  }
  // Apply changes that landed during the paged snapshot without replacing
  // rows that were edited locally while the reconciliation was running.
  // v95PullCloudChanges persists its own applied delta; persist the master
  // snapshot only when it actually added/updated rows.
  if(snapshotCursor!==null){
    try{await v95PullCloudChanges(snapshotCursor);}
    catch(error){console.warn('Delta setelah snapshot master tertunda:',error.message||error); }
  }
  if(masterChanged)await v95OriginalPersist();
  const final={};
  for(const table of tables){
    final[table]=Number(rows('SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0);
  }
  return {checked:true,initial:counts,final,repaired};
}
async function v95RefreshCloudDatabase(){
  if(!v95CloudReady||!v95Session||!v95Client||!db)throw new Error('Database belum siap. Login kembali.');
  const button=document.getElementById('v95RefreshData');
  if(button){button.disabled=true;button.textContent='Menghubungi TiDB…';}
  v95SetCloudStatus('Memeriksa perubahan dan kelengkapan master Customer/Assignment di TiDB…',false);
  try{
    const delta=await v95RunBackgroundSync('manual');
    const master=await v95ReconcileMasterSnapshots();
    const details=[
      'Customer '+master.final.customers.toLocaleString('id-ID'),
      'Assignment '+master.final.assignments.toLocaleString('id-ID')
    ];
    const repaired=master.repaired.filter(x=>x.changed);
    const localAhead=master.repaired.filter(x=>x.localAhead);
    const suffix=repaired.length
      ?' · snapshot dilengkapi: '+repaired.map(x=>x.table+' '+x.loaded.toLocaleString('id-ID')+' baris').join(', ')
      :localAhead.length
        ?' · '+localAhead.map(x=>x.table+' lokal lebih banyak daripada TiDB; baris lokal tidak dihapus otomatis').join(', ')
        :' · jumlah master sudah sesuai';
    if(master.repaired.some(x=>x.preserved>0))details.push('Perubahan lokal tertunda '+master.repaired.reduce((sum,x)=>sum+x.preserved,0).toLocaleString('id-ID')+' baris dipertahankan');
    const deltaNote=delta.applied?' · '+delta.applied.toLocaleString('id-ID')+' perubahan delta diterapkan':'';
    toast('Pemeriksaan selesai: '+details.join(' · ')+suffix+deltaNote);
    v95SetCloudStatus('TiDB diperiksa · Customer '+master.final.customers.toLocaleString('id-ID')+' · Assignment '+master.final.assignments.toLocaleString('id-ID'),true);
  }finally{
    if(button){button.disabled=!v95CloudReady;button.textContent='↻ Periksa update';}
  }
}

window.v95GetLocalQueueSnapshot = function(){
  const snapshot={ready:!!db,mode:window.CDS_V95_OFFLINE_MODE?'offline':(v95CloudReady?'online':'not-ready'),queue_total:0,queue_upserts:0,queue_deletes:0,queue_paused:v95IsSyncQueuePaused(),queue_by_table:[],sync_progress:window.v95GetSyncProgressSnapshot?.()||{active:false,status:'idle',total:0,processed:0,remaining:0}};
  if(!db)return snapshot;
  try{
    const result=db.exec("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN op='D' THEN 1 ELSE 0 END),0) AS deletes, COALESCE(SUM(CASE WHEN op<>'D' THEN 1 ELSE 0 END),0) AS upserts FROM _v95_change_queue");
    const values=result?.[0]?.values?.[0]||[0,0,0];
    snapshot.queue_total=Number(values[0]||0);
    snapshot.queue_deletes=Number(values[1]||0);
    snapshot.queue_upserts=Number(values[2]||0);
    const grouped=db.exec("SELECT table_name, op, COUNT(*) AS total FROM _v95_change_queue GROUP BY table_name, op ORDER BY total DESC LIMIT 30");
    snapshot.queue_by_table=(grouped?.[0]?.values||[]).map(row=>({table_name:String(row[0]||""),operation:String(row[1]||""),total:Number(row[2]||0)}));
  }catch(error){snapshot.queue_error=String(error.message||error);}
  return snapshot;
};
window.v95GetLocalMonitoringSnapshot = function(){
  const snapshot=window.v95GetLocalQueueSnapshot();
  snapshot.local_db_bytes=0;
  if(!db)return snapshot;
  try{
    const pageCount=Number(db.exec("PRAGMA page_count")?.[0]?.values?.[0]?.[0]||0);
    const pageSize=Number(db.exec("PRAGMA page_size")?.[0]?.values?.[0]?.[0]||0);
    snapshot.local_db_bytes=pageCount*pageSize;
  }catch(_){}
  return snapshot;
};

function v95CreateTursoSupabaseBridge(authClient, workerUrl) {
  const base = String(workerUrl || "").replace(/\/+$/, "");
  if (!base) return authClient;

  async function request(path, method = "POST", body = null) {
    let phase = "memeriksa sesi login";
    let token = "";
    const endpoint = base + path;
    try {
      const { data: sessionData, error: sessionError } = await authClient.auth.getSession();
      if (sessionError) throw sessionError;
      token = sessionData?.session?.access_token || "";
      if (!token) throw new Error("Sesi login Supabase tidak tersedia.");

      phase = "menghubungi Cloudflare Worker";
      const sendRequest = async bearerToken => {
        const response = await fetch(endpoint, {
          method,
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          headers: {
            Authorization: "Bearer " + bearerToken,
            "Content-Type": "application/json"
          },
          ...(body === null ? {} : { body: JSON.stringify(body) })
        });
        let payload = {};
        try { payload = await response.json(); } catch (_) {}
        return {response,payload};
      };

      let result = await sendRequest(token);
      // A stored Supabase session can outlive its access token while the app is
      // in the startup chooser / background. The Worker verifies the access
      // token directly and does not refresh it, so refresh once here and retry
      // the exact request before declaring the user logged out.
      if (result.response.status === 401 &&
          /sesi supabase tidak valid atau sudah kedaluwarsa|token login tidak ditemukan/i.test(String(result.payload?.error || ""))) {
        phase = "memperbarui sesi Supabase";
        const {data:refreshData,error:refreshError} = await authClient.auth.refreshSession();
        const refreshedSession = refreshData?.session;
        const refreshedToken = refreshedSession?.access_token || "";
        if (refreshError || !refreshedToken) {
          const reason = refreshError?.message || "Refresh token tidak tersedia atau sudah kedaluwarsa.";
          throw new Error("Sesi online kedaluwarsa dan tidak dapat diperbarui otomatis. " + reason + " Silakan login ulang. Database lokal tidak dihapus.");
        }
        token = refreshedToken;
        v95Session = refreshedSession;
        window.v95PendingStartupSession = refreshedSession;
        phase = "mengulangi pemeriksaan Cloudflare Worker dengan sesi baru";
        result = await sendRequest(token);
      }

      const {response,payload} = result;
      if (!response.ok) {
        if(response.status===401)v95SetTursoConnectionState('auth-required');
        else if(response.status>=500)v95SetTursoConnectionState('offline');
        const error = new Error(payload.error || ("Worker HTTP " + response.status));
        error.status = response.status;
        error.code = payload.code || "WORKER_ERROR";
        error.endpoint = endpoint;
        return { data: null, error, count: payload.count ?? null, status: response.status };
      }
      v95SetTursoConnectionState('online');
      return { data: payload, error: null, count: payload.count ?? null, status: response.status };
    } catch (error) {
      v95SetTursoConnectionState('offline');
      let detail = "";
      const message = error?.message || String(error);
      // A browser TypeError such as "Failed to fetch" hides whether the Worker,
      // CORS preflight, or upstream DB is unavailable. Probe /health using the
      // same cross-origin Authorization + JSON headers so its preflight follows
      // the same CORS policy as the failed data request.
      if (phase === "menghubungi Cloudflare Worker" && /failed to fetch|load failed|networkerror/i.test(message)) {
        try {
          const probe = await fetch(base + "/health", {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: "no-store",
            headers: {
              Authorization: "Bearer " + token,
              "Content-Type": "application/json"
            }
          });
          let health = {};
          try { health = await probe.json(); } catch (_) {}
          detail = probe.ok
            ? ("Pemeriksaan Worker berhasil (HTTP " + probe.status + ", database " + (health.database || "tidak disebutkan") + ").")
            : ("Worker dapat dijangkau tetapi pemeriksaan kesehatan gagal (HTTP " + probe.status + "): " + (health.detail || health.error || "tanpa detail") + ".");
        } catch (probeError) {
          detail = "Pemeriksaan Worker /health juga gagal dijangkau; periksa koneksi jaringan, DNS, atau CORS Worker.";
        }
      }
      const diagnostic = [message, "Tahap: " + phase + ".", "Endpoint: " + endpoint + ".", detail, "Browser online: " + (navigator.onLine ? "ya" : "tidak") + "."].filter(Boolean).join(" ");
      return {
        data: null,
        error: { message: diagnostic, code: error?.code || "NETWORK_ERROR", status: error?.status || 0, endpoint },
        count: null,
        status: 0
      };
    }
  }

  window.v95RequestMonitoringSummary = async function(){
    const result=await request("/v1/monitoring/summary","GET");
    if(result.error)throw new Error(result.error.message||"Monitoring TiDB gagal dimuat.");
    return result.data;
  };

  window.v95PurgeCustomerDataCloud = async function(){
    const result=await request("/v1/data/customer-data/purge","POST",{});
    if(result.error)throw new Error(result.error.message||"Penghapusan database cloud gagal.");
    const data=result.data?.data;
    if(!data?.verified||Number(data.remaining)!==0)throw new Error("Cloud belum mengonfirmasi seluruh data Customer dan Penugasan terhapus.");
    return data;
  };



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
      this.limitValue = Math.max(1, Math.min(5000, Number(value) || 100));
      return this;
    }
    range(from, to) {
      const start = Math.max(0, Number(from) || 0);
      const end = Math.max(start, Number(to) || start);
      this.offsetValue = start;
      this.limitValue = Math.max(1, Math.min(5000, end - start + 1));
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

async function v95Init(){
  try{
    // Authentication must not wait for the SQLite/WASM download. Users need
    // to be able to submit credentials even when the local database engine CDN
    // is slow or unavailable; SQLite is initialized after a session is obtained.
    const missing=v95ConfigCheck();
    if(missing.length){v95ShowAuthWall(true);v95SetAuthStatus('Konfigurasi belum lengkap: '+missing.join(', ')+'. Isi file v95-config.js terlebih dahulu.',true);return;}
    if(!window.supabase?.createClient)throw new Error('Supabase JS library belum termuat.');
    const v95AuthClient=window.supabase.createClient(V95_CFG.SUPABASE_URL,V95_CFG.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    v95Client=V95_CFG.TURSO_WORKER_URL
      ?v95CreateTursoSupabaseBridge(v95AuthClient,V95_CFG.TURSO_WORKER_URL)
      :v95AuthClient;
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
    window.v95AuthReady=true;
    const readyLoginButton=document.getElementById('v95LoginButton');
    if(readyLoginButton)readyLoginButton.disabled=false;
    const readyLoginForm=document.getElementById('v95LoginForm');
    if(readyLoginForm && readyLoginForm.style.display!=='none')v95SetAuthStatus('Masukkan email dan password akun Supabase untuk masuk.');
        document.getElementById('v95SyncNow').onclick=()=>v95RunManualSync();
    const refreshButton=document.getElementById('v95RefreshData');
    if(refreshButton)refreshButton.onclick=()=>v95RefreshCloudDatabase().catch(e=>alert('Pembaruan database gagal: '+(e.message||e)));
    document.getElementById('v95SignOut').onclick=async()=>{if(!confirm('Keluar dari CustomerStudio V95? Perubahan yang belum tersinkron akan tetap berada di cache browser ini.'))return;if(v95RealtimeChannel){try{await v95Client.removeChannel(v95RealtimeChannel)}catch(_){}v95RealtimeChannel=null;}await v95Client.auth.signOut();v95CloudReady=false;v95Session=null;v95AccessProfile=null;v95StandaloneRoutePlannerOnly=false;window.v95RoutePlannerStandaloneOnly=false;window.v95RoutePlannerSetStandaloneMode?.(false);window.v95ApplyUserAccessUi?.(null);v95ShowAuthWall(true);document.getElementById('v95LoginForm').style.display='block';document.getElementById('v95LoadProgress').style.display='none';v95SetAuthStatus('Kamu sudah keluar. Masuk kembali untuk membuka cache lokal.');};
    const {data,error}=await v95Client.auth.getSession();if(error)throw error;
    // Always show the startup-mode chooser first, even when Supabase has a
    // persisted session. The session is retained for the user's Online choice.
    window.v95PendingStartupSession=data.session||null;
    const chooser=document.getElementById('v95StartupModeChooser');
    const offlineOptions=document.getElementById('v95OfflineManualOptions');
    const loginForm=document.getElementById('v95LoginForm');
    if(chooser)chooser.style.display='block';
    if(offlineOptions)offlineOptions.style.display='none';
    if(loginForm)loginForm.style.display='none';
    v95ShowAuthWall(true);
    v95SetAuthStatus(data.session
      ?'Sesi login tersimpan ditemukan. Pilih Login Normal untuk masuk online, atau Mode Offline / Manual untuk memakai database lokal.'
      :'Silakan pilih Login Normal atau Mode Offline / Manual.');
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
function v95GoogleTokenIsValid(){
  return !!(v95GoogleAccessToken&&Date.now()<v95GoogleTokenExpires-60000);
}
// IMPORTANT: call this synchronously from a real click (customer detail or upload card).
// Google Identity Services opens the OAuth popup inside this user-gesture call stack.
function v95RequestGoogleTokenFromGesture(){
  if(v95GoogleTokenIsValid())return Promise.resolve(v95GoogleAccessToken);
  if(v95GoogleTokenRequestPromise)return v95GoogleTokenRequestPromise;
  if(!window.google?.accounts?.oauth2){
    return Promise.reject(new Error('Layanan izin Google belum siap. Muat ulang halaman, lalu buka detail customer kembali.'));
  }
  v95GoogleTokenRequestPromise=new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:V95_CFG.GOOGLE_CLIENT_ID,
      scope:'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
      include_granted_scopes:true,
      callback:resp=>{
        v95GoogleTokenRequestPromise=null;
        if(resp.error){reject(new Error(resp.error_description||resp.error));return;}
        v95GoogleAccessToken=resp.access_token;
        v95GoogleTokenExpires=Date.now()+(Number(resp.expires_in||3600)*1000);
        sessionStorage.setItem('v95GoogleDriveReadConsentV2','1');
        resolve(v95GoogleAccessToken);
      },
      error_callback:err=>{
        v95GoogleTokenRequestPromise=null;
        reject(new Error(err.message||'Google OAuth gagal.'));
      }
    });
    const alreadyConsented=sessionStorage.getItem('v95GoogleDriveReadConsentV2')==='1';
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
  const row={setting_key:key,setting_value:value,owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),updated_at:new Date().toISOString()};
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
      await v95ShowFolderStatus();toast('Folder Google Drive berhasil disimpan ke Turso.');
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
      const meta={owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),customer_code:code,photo_type:type,category:isStore?targetCat:null,drive_file_id:uploaded.id,file_name:fileName,mime_type:'image/jpeg',file_size_bytes:compressed.size,captured_at:photoDate.toISOString(),notes:isStore?null:(document.getElementById('v95VisitNotes')?.value||'').trim(),is_latest:isStore};
      const {data:insertedRows,error:insertError}=await v95Client.from('customer_photos').insert(meta).select('*');
      if(insertError)throw insertError;
      v95FieldRecentPhotoRows.push(...((insertedRows&&insertedRows.length)?insertedRows:[{...meta,drive_file_id:uploaded.id}]));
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
    try{await v95UpsertSurveyRecord(code,photoDate.toISOString().slice(0,10),'Foto Kunjungan','Tanggal kunjungan otomatis dari unggahan foto kunjungan.','');}
    catch(e){mirrorWarning=(mirrorWarning?mirrorWarning+' · ':'')+'Foto kunjungan tersimpan, tetapi tanggal kunjungan gagal dicatat: '+e.message;}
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
  const visitActions=panel.querySelector('.v95-visit-photo-source-actions');
  if(visitActions&&!visitActions.dataset.bound){
    visitActions.dataset.bound='1';
    visitActions.addEventListener('click',e=>{
      const trigger=e.target.closest('[data-v95-visit-photo-trigger]');if(!trigger)return;
      e.preventDefault();
      const kind=trigger.dataset.v95VisitPhotoTrigger;
      const input=visitActions.querySelector(`[data-v95-visit-file="${kind}"]`);
      const status=document.getElementById('v95VisitPhotoStatus');
      if(!input)return;
      if(v95GoogleTokenIsValid()){input.click();return;}
      if(status)status.textContent='Meminta izin baca dan unggah Google Drive…';
      v95RequestGoogleTokenFromGesture().then(()=>{
        if(status)status.textContent='Google Drive siap. Klik tombol kamera/galeri sekali lagi.';
        v95RenderCustomerPhotos(code).catch(err=>console.warn(err));
      }).catch(err=>{if(status)status.textContent='Izin Google gagal: '+(err.message||err);alert('Google Drive belum mendapat izin: '+(err.message||err));});
    });
    visitActions.addEventListener('change',async e=>{
      const input=e.target.closest('[data-v95-visit-file]');if(!input||!input.files?.[0])return;
      const status=document.getElementById('v95VisitPhotoStatus');
      const triggers=visitActions.querySelectorAll('[data-v95-visit-photo-trigger]');
      triggers.forEach(x=>x.disabled=true);
      if(status)status.textContent='Mengunggah foto kunjungan dan menyimpan tanggal…';
      try{
        const name=await v95UploadPhoto(code,'VISIT',null,input.files[0]);
        if(status)status.textContent='Foto dan tanggal kunjungan berhasil disimpan.';
        toast('Foto kunjungan disimpan: '+name);
      }catch(err){
        if(status)status.textContent='Gagal menyimpan foto/tanggal kunjungan: '+(err.message||err);
        alert('Upload foto kunjungan gagal: '+(err.message||err));
      }finally{triggers.forEach(x=>x.disabled=false);input.value='';}
    });
  }
  document.getElementById('v95ClosePhotoPreview').onclick=()=>{document.getElementById('v95PhotoPreview').classList.remove('show');if(v95PreviewUrl)URL.revokeObjectURL(v95PreviewUrl);v95PreviewUrl='';};
  panel.addEventListener('click',e=>{const b=e.target.closest('[data-v95-view]');if(!b)return;const fileId=b.dataset.v95View,fileName=b.dataset.v95Name||'Foto customer';if(v95GoogleTokenIsValid()){v95PreviewDrivePhoto(fileId,fileName);return;}v95RequestGoogleTokenFromGesture().then(()=>v95PreviewDrivePhoto(fileId,fileName)).catch(err=>alert('Izin baca Google Drive gagal: '+(err.message||err)));});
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
  const all=[];
  const cursorTable=table==='customer_photos'||table==='customer_survey_history';
  const requested=String(columns||'*').split(',').map(x=>x.trim()).filter(Boolean);
  const selectColumns=!cursorTable||columns==='*'?columns:[...new Set([...requested,'id'])].join(',');
  let lastId=null,offset=0;
  for(;;){
    let q=v95Client.from(table).select(selectColumns);
    if(configure)q=configure(q);
    if(cursorTable){
      if(lastId!==null)q=q.gt('id',lastId);
      q=q.order('id',{ascending:true}).range(0,999);
    }else{
      q=q.range(offset,offset+999);
    }
    const {data,error}=await q;
    if(error)throw new Error(`${table}: ${error.message}`);
    if(!data?.length)break;
    if(cursorTable){
      lastId=data[data.length-1]?.id;
      if(lastId===null||lastId===undefined)throw new Error(`${table}: cursor id tidak tersedia.`);
      if(columns!=='*'&&!requested.includes('id'))all.push(...data.map(row=>{const copy={...row};delete copy.id;return copy;}));
      else all.push(...data);
    }else{
      all.push(...data);
      offset+=data.length;
    }
    if(data.length<1000)break;
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  return all;
}

function v95WaitForDashboardIdle(quietMs=850,maxWaitMs=10000){
  return new Promise(resolve=>{
    let quietTimer=null,hardTimer=null,finished=false;
    const done=()=>{
      if(finished)return;finished=true;
      clearTimeout(quietTimer);clearTimeout(hardTimer);
      window.removeEventListener('scroll',onActivity);
      window.removeEventListener('touchstart',onActivity);
      window.removeEventListener('touchmove',onActivity);
      window.removeEventListener('wheel',onActivity);
      resolve(!!document.getElementById('dashboard')?.classList.contains('active'));
    };
    const onActivity=()=>{
      clearTimeout(quietTimer);
      quietTimer=setTimeout(done,quietMs);
    };
    window.addEventListener('scroll',onActivity,{passive:true});
    window.addEventListener('touchstart',onActivity,{passive:true});
    window.addEventListener('touchmove',onActivity,{passive:true});
    window.addEventListener('wheel',onActivity,{passive:true});
    onActivity();
    hardTimer=setTimeout(done,maxWaitMs);
  });
}
let v95ActiveDashboardPromise=null;
async function v95RenderActiveDashboard(force=false){
  if(!db||!v95Client||!v95Session)return;
  if(v95ActiveDashboardPromise)return v95ActiveDashboardPromise;
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');
  if(!host||!divHost||!quality)return;
  const dashboardStorageKey='cdsV95ActiveDashboard:'+String(v95Session?.user?.id||'');
  if(!v95DashboardCache.value){
    try{
      const cached=JSON.parse(localStorage.getItem(dashboardStorageKey)||'null');
      if(cached?.value){v95DashboardCache={at:Number(cached.at)||0,value:cached.value};v95PaintActiveDashboard(cached.value);}
    }catch(e){}
  }
  if(!force&&v95DashboardCache.value&&Date.now()-v95DashboardCache.at<24*60*60*1000){
    v95PaintActiveDashboard(v95DashboardCache.value);return;
  }
  if(!v95DashboardCache.value){
    host.innerHTML='<div class="muted" style="padding:12px">Menghitung rekap customer aktif di SQLite…</div>';
    divHost.innerHTML='<div class="muted" style="padding:12px">Menyiapkan rekap divisi…</div>';
  }
  const ownerId=String(v95Session?.user?.id||'');
  const dbRef=db;
  const task=(async()=>{
    try{
      // Let Android finish scroll/touch gestures before the grouped SQLite read.
      const dashboardStillVisible=await v95WaitForDashboardIdle(850,10000);
      if(!dashboardStillVisible||!db||db!==dbRef||String(v95Session?.user?.id||'')!==ownerId)return;

      // Aggregate in SQLite. The old implementation materialized every DISTINCT
      // customer/depo/division join row into JavaScript before counting.
      const summaryRows=rows(`
        WITH eligible AS (
          SELECT c.customer_code,
            COALESCE(c.no_identitas,'') AS no_identitas,
            upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo_value,
            upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi_value
          FROM assignments a
          JOIN customers c ON c.customer_code=a.customer_code
          JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
          WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
           AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
           AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
           AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
             OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))
          GROUP BY c.customer_code,depo_value,divisi_value
        ),
        unique_customers AS (
          SELECT customer_code,MAX(no_identitas) AS no_identitas
          FROM eligible GROUP BY customer_code
        )
        SELECT 'DEPO_DIV' AS kind,depo_value AS label,divisi_value AS detail,COUNT(DISTINCT customer_code) AS amount,'' AS extra
          FROM eligible GROUP BY depo_value,divisi_value
        UNION ALL
        SELECT 'DEPO_TOTAL',depo_value,'',COUNT(DISTINCT customer_code),''
          FROM eligible GROUP BY depo_value
        UNION ALL
        SELECT 'DIVISION','',divisi_value,COUNT(DISTINCT customer_code),''
          FROM eligible GROUP BY divisi_value
        UNION ALL
        SELECT 'TOTAL','','',COUNT(*),''
          FROM unique_customers
        UNION ALL
        SELECT 'MISSING_ID','','',COUNT(*),''
          FROM unique_customers
          WHERE trim(COALESCE(no_identitas,''))='' OR trim(no_identitas)='0'
      `);

      const depoDiv=new Map(),depoTotals=new Map(),divisionTotals=new Map();
      let totalUnique=0,missingId=0;
      for(const row of summaryRows){
        const amount=Number(row.amount)||0;
        if(row.kind==='DEPO_DIV'){
          if(!depoDiv.has(row.label))depoDiv.set(row.label,{});
          depoDiv.get(row.label)[row.detail]=amount;
        }else if(row.kind==='DEPO_TOTAL'){
          depoTotals.set(row.label,amount);
        }else if(row.kind==='DIVISION'){
          divisionTotals.set(row.detail,amount);
        }else if(row.kind==='TOTAL'){
          totalUnique=amount;
        }else if(row.kind==='MISSING_ID'){
          missingId=amount;
        }
      }
      const depOrder=['2612-CLC','2613-PWK','2443-PWK'];
      const depoRows=[...depoTotals.entries()]
        .sort((a,b)=>{
          const ia=depOrder.indexOf(a[0]),ib=depOrder.indexOf(b[0]);
          return (ia<0?99:ia)-(ib<0?99:ib)||a[0].localeCompare(b[0]);
        })
        .map(([depo,total])=>({depo,AB2:depoDiv.get(depo)?.AB2||0,AB3:depoDiv.get(depo)?.AB3||0,AB4:depoDiv.get(depo)?.AB4||0,'SPC BB':depoDiv.get(depo)?.['SPC BB']||0,AB23:depoDiv.get(depo)?.AB23||0,total}));
      const divRows=V95_ACTIVE_DIVISIONS.map(divisi=>({divisi,total:divisionTotals.get(divisi)||0})).filter(x=>x.total>0);

      const payload={depoRows,divRows,totalUnique,missingId,noPhoto:null,noSurvey:null,noPhotoOrSurvey:null,incomplete:null};
      if(db!==dbRef||String(v95Session?.user?.id||'')!==ownerId)return;
      // Paint actual active-customer totals before waiting for cloud photo/survey pages.
      v95PaintActiveDashboard(payload);
      const foot=document.getElementById('v95ActiveDashboardFoot');
      if(foot)foot.textContent='Rekap customer aktif dihitung langsung oleh SQLite. Kelengkapan foto dan tanggal survey sedang diperbarui dari Supabase…';

      // Photo/survey completeness is secondary. It must not hold back the
      // active customer totals or the top-level Dashboard.
      // Load one code per unique active customer only after the aggregate tables
      // have rendered. This keeps the first SQLite result small on Android.
      await new Promise(resolve=>setTimeout(resolve,250));
      if(db!==dbRef||String(v95Session?.user?.id||'')!==ownerId)return;
      const activeCodes=rows(`
        SELECT c.customer_code
        FROM assignments a
        JOIN customers c ON c.customer_code=a.customer_code
        JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
        WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
         AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
         AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
         AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
           OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))
        GROUP BY c.customer_code
      `).map(row=>String(row.customer_code));
      const customers=new Set(activeCodes);
      const [photoRows,surveyRows]=await Promise.all([
        v95FetchAllSupabaseRows('customer_photos','customer_code,photo_type,category,is_latest',q=>q.eq('photo_type','STORE').eq('is_latest',true)),
        v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date')
      ]);
      const photosByCustomer=new Map();
      for(const item of photoRows){
        const code=String(item.customer_code||'');
        if(!photosByCustomer.has(code))photosByCustomer.set(code,new Set());
        if(V95_STORE_CATEGORIES.includes(item.category))photosByCustomer.get(code).add(item.category);
      }
      const surveyed=new Set(surveyRows.map(x=>String(x.customer_code)));
      let noPhoto=0,noSurvey=0,noPhotoOrSurvey=0,incomplete=0;
      for(const code of customers){
        const cats=photosByCustomer.get(code)||new Set();
        const hasAny=cats.size>0,hasAll=V95_STORE_CATEGORIES.every(x=>cats.has(x)),hasSurvey=surveyed.has(code);
        if(!hasAny)noPhoto++;
        if(!hasSurvey)noSurvey++;
        if(!hasAny||!hasSurvey)noPhotoOrSurvey++;
        if(!hasAll)incomplete++;
      }
      const completePayload={...payload,noPhoto,noSurvey,noPhotoOrSurvey,incomplete};
      if(db!==dbRef||String(v95Session?.user?.id||'')!==ownerId)return;
      v95DashboardCache={at:Date.now(),value:completePayload};
      try{localStorage.setItem(dashboardStorageKey,JSON.stringify(v95DashboardCache));}catch(e){}
      v95PaintActiveDashboard(completePayload);
    }catch(e){
      console.warn('Active dashboard summary:',e);
      const foot=document.getElementById('v95ActiveDashboardFoot');
      if(foot)foot.textContent='Rekap customer aktif tersedia dari SQLite; pembaruan kualitas foto/survey tertunda.';
      if(!v95DashboardCache.value&&host)host.innerHTML='<div class="notice" style="margin:8px">Gagal membuat rekap: '+v95Esc(e.message||e)+'</div>';
    }
  })();
  v95ActiveDashboardPromise=task;
  try{return await task;}finally{if(v95ActiveDashboardPromise===task)v95ActiveDashboardPromise=null;}
}
function v95PaintActiveDashboard(x){
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
  host.innerHTML=`<table><thead><tr><th>Depo</th><th>AB2</th><th>AB3</th><th>AB4</th><th>SPC BB</th><th>AB23</th><th>Total customer unik</th></tr></thead><tbody>${x.depoRows.map(r=>`<tr><td>${v95Esc(r.depo)}</td>${V95_ACTIVE_DIVISIONS.map(d=>`<td>${v95FormatNumber(r[d])}</td>`).join('')}<td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')||'<tr><td colspan="7">Tidak ada data customer aktif.</td></tr>'}</tbody></table>`;
  divHost.innerHTML=`<table><thead><tr><th>Divisi</th><th>Customer aktif unik</th></tr></thead><tbody>${x.divRows.map(r=>`<tr><td>${v95Esc(r.divisi)}</td><td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')}</tbody></table><div class="notice" style="margin-top:8px"><b>Total single counting seluruh depo/divisi: ${v95FormatNumber(x.totalUnique)} customer.</b> Customer yang muncul pada lebih dari satu divisi hanya dihitung satu kali pada total gabungan.</div>`;
  const metrics=[['Customer aktif unik',x.totalUnique],['No. Identitas kosong',x.missingId],['Belum ada foto toko',x.noPhoto],['Belum disurvei',x.noSurvey],['Belum ada foto ATAU belum disurvei',x.noPhotoOrSurvey],['Foto toko belum lengkap',x.incomplete]];
  quality.innerHTML=metrics.map(([label,n])=>`<div class="card"><div class="kpi-label">${label}</div><div class="metric">${n===null||n===undefined?'Memuat…':v95FormatNumber(n)}</div></div>`).join('');
  const foot=document.getElementById('v95ActiveDashboardFoot');if(foot)foot.textContent='Aktif = Customer status AKTIF + DA status aktif sesuai Master Sales + HP/Rute 1–6. Divisi AB23 hanya Depo 2443-PWK. Foto dan tanggal survey diambil dari Supabase / Google Drive.';
}
const v95DashboardBeforeRelease=dashboard;
let v95ActiveDashboardTimer=null;
function v95ScheduleActiveDashboardWhenReady(attempt=0){
  if(!document.getElementById('dashboard')?.classList.contains('active'))return;
  if(db&&v95Client&&v95Session&&v95CloudReady){
    v95ActiveDashboardTimer=null;
    v95RenderActiveDashboard().catch(e=>console.warn('Rekap customer aktif:',e));
    return;
  }
  // afterOpen() may invoke Dashboard before v95BootSession finishes the cloud
  // baseline/cache restore. Retry only while this Dashboard is still visible.
  if(attempt<40){
    v95ActiveDashboardTimer=setTimeout(()=>{
      v95ActiveDashboardTimer=null;
      v95ScheduleActiveDashboardWhenReady(attempt+1);
    },250);
  }
}
dashboard=function(){
  const primary=v95DashboardBeforeRelease();
  if(v95ActiveDashboardTimer)clearTimeout(v95ActiveDashboardTimer);
  const startEnrichment=()=>v95ScheduleActiveDashboardWhenReady(0);
  if(primary&&typeof primary.then==='function')primary.then(startEnrichment,startEnrichment);
  else startEnrichment();
  return primary;
};

async function v95UpsertSurveyRecord(code,date,source='Input manual',notes='',sourceFile=''){
  const normalized=v95SurveyParseDate(date);if(!normalized)throw new Error('Tanggal survey tidak valid.');
  const record={owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),customer_code:String(code),survey_date:normalized,survey_source:source,notes:notes||null,source_file:sourceFile||null,updated_at:new Date().toISOString()};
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
  await v95RenderSurveyForCustomer(code);v95DashboardCache.at=0;dashboard();toast('Tanggal kunjungan berhasil diperbarui.');
}
async function v95SaveManualSurveyDate(code){
  const input=document.getElementById('v95ManualSurveyDate');const date=v95SurveyParseDate(input?.value);
  if(!date)return alert('Pilih tanggal survey.');
  try{
    const history=await v95GetSurveyHistory(code);
    if(history.length){await v95UpdateSurveyRecord(history[0].id,code,date);}
    else{await v95UpsertSurveyRecord(code,date,'Kunjungan manual','Tanggal kunjungan diisi dari detail customer.');}
    await v95RenderSurveyForCustomer(code);v95DashboardCache.at=0;dashboard();toast('Tanggal terakhir kunjungan berhasil disimpan.');
  }catch(e){alert('Gagal menyimpan tanggal kunjungan: '+e.message);}
}
window.v95SaveManualSurveyDate=v95SaveManualSurveyDate;
window.v95UpdateSurveyRecord=v95UpdateSurveyRecord;
async function v95RenderSurveyForCustomer(code){
  const dateInput=document.getElementById('v95ManualSurveyDate'),lastLabel=document.getElementById('v95ManualSurveyStatus'),historyHost=document.getElementById('v95CustomerSurveyHistory');
  if(!dateInput&&!historyHost)return;
  try{
    const records=await v95GetSurveyHistory(code);const latest=records[0];
    if(dateInput)dateInput.value=latest?.survey_date||'';
    if(lastLabel)lastLabel.textContent=latest?`Terakhir dikunjungi: ${latest.survey_date} · ${latest.survey_source||'Kunjungan'}`:'Belum ada tanggal kunjungan.';
    if(historyHost)historyHost.innerHTML=records.length?records.map(r=>`<div class="v95-survey-history-row"><input type="date" value="${v95Esc(r.survey_date)}" aria-label="Tanggal kunjungan ${v95Esc(r.survey_date)}"><span class="small muted">${v95Esc(r.survey_source||'Kunjungan')}${r.notes?' · '+v95Esc(r.notes):''}</span><button type="button" class="tiny" onclick="v95UpdateSurveyRecord(${Number(r.id)},'${v95Esc(code)}',this.parentElement.querySelector('input').value)">Simpan</button></div>`).join(''):'<span class="muted small">Belum ada riwayat tanggal survey.</span>';
  }catch(e){if(lastLabel)lastLabel.textContent='Gagal memuat tanggal kunjungan: '+e.message;if(historyHost)historyHost.textContent='Riwayat kunjungan belum dapat dimuat: '+e.message;}
}

function v95EnsureCustomerSurveyIdentityUI(code){
  const detail=document.getElementById('detailContent');if(!detail)return;
  const photoPanel=document.getElementById('v95CustomerPhotoPanel');if(!photoPanel)return;
  let surveyPanel=document.getElementById('v95SurveyIdentityPanel');
  if(!surveyPanel){
    photoPanel.insertAdjacentHTML('afterend',`<section class="v95-identity-panel" id="v95SurveyIdentityPanel">
      <div class="sectiontitle"><h3>Tanggal Terakhir Kunjungan</h3><span class="pill">Database cloud</span></div>
      <div class="v95-manual-survey-row"><input type="date" class="v95-survey-date-field" id="v95ManualSurveyDate"><button type="button" class="primary" id="v95SaveManualSurveyDate">Simpan Tanggal Kunjungan</button><span class="hint" id="v95ManualSurveyStatus">Memuat tanggal kunjungan…</span></div>
      <details class="v95-photo-history" open style="margin-top:10px"><summary>Riwayat Tanggal Kunjungan</summary><div id="v95CustomerSurveyHistory" class="v95-photo-history-list"></div></details>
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
    const meta={owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),customer_code:code,photo_type:'IDENTITY',category,drive_file_id:uploaded.id,file_name:name,mime_type:'image/jpeg',file_size_bytes:blob.size,captured_at:new Date().toISOString(),notes:null,is_latest:true};
    const {data:insertedRows,error:insertError}=await v95Client.from('customer_photos').insert(meta).select('*');if(insertError)throw insertError;
    v95FieldRecentPhotoRows.push(...((insertedRows&&insertedRows.length)?insertedRows:[{...meta,drive_file_id:uploaded.id}]));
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
  if(!v95CloudReady)throw new Error('Login ke Turso terlebih dahulu.');
  const ci=Number(document.getElementById('v95SurveyCodeCol').value),di=Number(document.getElementById('v95SurveyDateCol').value);if(!(ci>=0&&di>=0&&ci!==di))throw new Error('Pilih kolom kode customer dan tanggal survey.');
  const button=document.getElementById('v95SurveyImportBtn'),status=document.getElementById('v95SurveyImportResult');
  if(button?.dataset.importing==='1')return;
  if(button){button.dataset.importing='1';button.disabled=true;button.textContent='Menyimpan…';}
  try{
    const known=new Set(rows('SELECT customer_code FROM customers').map(x=>String(x.customer_code)));
    const out=new Map();let invalid=0,notFound=0,empty=0;
    for(const row of v95SurveyMatrix.slice(v95SurveyHeaderIndex+1)){
      const code=v95SurveyExtractCode(row[ci]);if(!code){empty++;continue;}const date=v95SurveyParseDate(row[di]);if(!date){invalid++;continue;}if(!known.has(code)){notFound++;continue;}
      const key=code+'|'+date;out.set(key,{owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),customer_code:code,survey_date:date,survey_source:'Import web pusat',notes:'Diimpor dari hasil tarikan web pusat',source_file:v95SurveyImportName,updated_at:new Date().toISOString()});
    }
    const records=[...out.values()];if(!records.length)throw new Error(`Tidak ada baris valid. Kosong: ${empty}; tanggal invalid: ${invalid}; kode tidak ditemukan: ${notFound}.`);
    // Worker/database gateway accepts at most 100 row objects per request.
    // Retry transient network/Worker failures; an upsert retry is safe even when
    // the previous response was lost after the database committed the batch.
    const batchSize=100;let saved=0;
    for(let i=0;i<records.length;i+=batchSize){
      const batch=records.slice(i,i+batchSize);
      const batchNo=Math.floor(i/batchSize)+1;
      let batchError=null;
      for(let attempt=0;attempt<=4;attempt++){
        const result=await v95Client.from('customer_survey_history').upsert(batch,{onConflict:'owner_id,customer_code,survey_date'});
        batchError=result.error||null;
        if(!batchError)break;
        const statusCode=Number(batchError.status||0);
        const retryable=statusCode===0||statusCode===408||statusCode===425||statusCode===429||statusCode>=500
          ||/failed to fetch|load failed|networkerror|timeout|temporar/i.test(String(batchError.message||''));
        if(!retryable||attempt===4)break;
        const waitMs=Math.min(12000,1000*Math.pow(2,attempt));
        if(status)status.textContent=`Koneksi batch ${batchNo} terputus. Mencoba ulang ${attempt+1}/4 dalam ${Math.ceil(waitMs/1000)} detik… (tersimpan ${saved.toLocaleString('id-ID')} / ${records.length.toLocaleString('id-ID')})`;
        await new Promise(resolve=>setTimeout(resolve,waitMs));
      }
      if(batchError)throw new Error(`Import berhenti setelah ${saved.toLocaleString('id-ID')} dari ${records.length.toLocaleString('id-ID')} record tersimpan (batch ${batchNo}, setelah percobaan ulang): ${batchError.message}`);
      saved+=batch.length;
      if(status)status.textContent=`Menyimpan ${saved.toLocaleString('id-ID')} / ${records.length.toLocaleString('id-ID')} tanggal survey…`;
    }
    if(status)status.textContent=`Selesai: ${saved.toLocaleString('id-ID')} tanggal survey. Kosong: ${empty}; tanggal invalid: ${invalid}; kode tidak ditemukan: ${notFound}.`;
    toast(`Import tanggal survey selesai: ${saved.toLocaleString('id-ID')} record.`);
    // Refresh derived views once, after the final successful batch—not after each batch.
    await v95SurveyRefreshDates();v95DashboardCache.at=0;dashboard();
  }finally{
    if(button){delete button.dataset.importing;button.disabled=false;button.textContent='Import / Isi Tanggal Survey';}
  }
}
async function v95SurveyRefreshDates(){
  const select=document.getElementById('v95SurveyExportDate');if(!select)return;
  const rowsSurvey=await v95FetchAllSupabaseRows('customer_survey_history','survey_date');const counts=new Map();rowsSurvey.forEach(r=>{if(r.survey_date)counts.set(r.survey_date,(counts.get(r.survey_date)||0)+1)});
  const prev=select.value;const list=[...counts.entries()].sort((a,b)=>b[0].localeCompare(a[0]));select.innerHTML='<option value="">Pilih tanggal survey</option>'+list.map(([d,n])=>`<option value="${v95Esc(d)}">${v95Esc(d)} · ${v95FormatNumber(n)} record survey</option>`).join('');if(list.some(x=>x[0]===prev))select.value=prev;else select.value=list[0]?.[0]||'';await v95SurveyPreviewExport();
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
function v95SurveyFormatTimestamp(value){
  if(!value)return '—';
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return '—';
  return new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date);
}
function v95SurveyRowsToSheet(rowsPreview){
  const aoa=[['Customer','Waktu Input Survey (WIB)','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)']];
  rowsPreview.forEach(x=>aoa.push([x.display,x.inputTimestamp,v95SurveyEntryValue(x.entry,'store_category'),v95SurveyEntryValue(x.entry,'road_type'),v95SurveyEntryValue(x.entry,'location_type'),v95SurveyEntryValue(x.entry,'number_code')]));
  const ws=XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols']=[{wch:38},{wch:27},{wch:24},{wch:24},{wch:22},{wch:24}];
  ws['!autofilter']={ref:`A1:F${Math.max(1,aoa.length)}`};
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hasil Survey');
  return wb;
}
async function v95SurveyPreviewExport(){
  const date=document.getElementById('v95SurveyExportDate')?.value||'',summary=document.getElementById('v95SurveyExportSummary'),host=document.getElementById('v95SurveyExportPreview'),button=document.getElementById('v95SurveyExportZip');if(!date){v95SurveyPreviewRows=[];if(summary)summary.textContent='Belum ada tanggal survey yang dipilih.';if(host)host.innerHTML='';if(button)button.disabled=true;return;}
  const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date,created_at,updated_at',q=>q.eq('survey_date',date));const codes=[...new Set(surveys.map(x=>String(x.customer_code)))];const historyByCode=new Map(surveys.map(x=>[String(x.customer_code),x]));
  const [photos,surveyEntryMap]=await Promise.all([
    (async()=>{const all=[];for(let i=0;i<codes.length;i+=300){const batch=codes.slice(i,i+300);if(!batch.length)continue;const {data,error}=await v95Client.from('customer_photos').select('customer_code,category,file_name,drive_file_id').eq('photo_type','STORE').eq('is_latest',true).in('customer_code',batch);if(error)throw new Error(error.message);all.push(...(data||[]));}return all;})(),
    v95SurveyGetInputEntries(date,codes)
  ]);
  const byCode=new Map();photos.forEach(p=>{if(!byCode.has(p.customer_code))byCode.set(p.customer_code,new Set());byCode.get(p.customer_code).add(p.category)});
  const labelMap=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);const names=rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch);names.forEach(x=>labelMap.set(x.customer_code,x.customer_label));}
  const rowsPreview=codes.map(code=>{const label=String(labelMap.get(code)||code);const display=label.startsWith(code)?label:`${code}-${label}`;const cats=byCode.get(code)||new Set();const entry=surveyEntryMap.get(code)||null;const history=historyByCode.get(code)||null;const inputAt=entry?.created_at||history?.created_at||history?.updated_at||'';const inputTimestamp=v95SurveyFormatTimestamp(inputAt);return {code,display,date,entry,history,inputAt,inputTimestamp,available:[...cats],missing:V95_STORE_CATEGORIES.filter(c=>!cats.has(c))};}).sort((a,b)=>{const ta=Date.parse(a.inputAt)||0,tb=Date.parse(b.inputAt)||0;return tb-ta||String(a.code).localeCompare(String(b.code),'id');});
  v95SurveyPreviewRows=rowsPreview;
  const inputCount=rowsPreview.filter(x=>x.entry).length;
  summary.innerHTML=`Tanggal <b>${v95Esc(date)}</b> · <b>${v95FormatNumber(codes.length)}</b> customer · <b>${v95FormatNumber(inputCount)}</b> memiliki hasil Input Survey · ${v95FormatNumber(rowsPreview.filter(x=>!x.missing.length).length)} customer memiliki empat kategori foto lengkap.`;
  host.innerHTML=`<table><thead><tr><th>No</th><th>Customer</th><th>Waktu Input Survey (WIB)</th><th>Kategori Toko</th><th>Tipe Jalan</th><th>Lokasi</th><th>Input Angka (6 digit)</th><th>Foto tersedia</th><th>Foto kurang</th><th>Aksi</th></tr></thead><tbody>${rowsPreview.slice(0,100).map((x,i)=>`<tr><td>${i+1}</td><td>${v95Esc(x.display)}</td><td>${v95Esc(x.inputTimestamp)}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'store_category'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'road_type'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'location_type'))}</td><td>${v95Esc(v95SurveyEntryValue(x.entry,'number_code'))}</td><td>${v95Esc(x.available.join(', ')||'—')}</td><td>${v95Esc(x.missing.join(', ')||'—')}</td><td><div class="v95-survey-row-actions"><button type="button" data-v95-survey-edit="${i}">${x.entry?'Edit':'Isi'}</button><button type="button" class="danger" data-v95-survey-delete="${i}">Hapus</button></div></td></tr>`).join('')}</tbody></table>${rowsPreview.length>100?`<div class="hint" style="padding:8px">Preview 100 dari ${v95FormatNumber(rowsPreview.length)} customer.</div>`:''}`;
  button.disabled=!codes.length;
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
    #v95SurveyEntryEditModal .v95-survey-edit-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:18px}
    #v95SurveyEntryEditModal .v95-survey-edit-actions button{padding:10px 14px}
    .v95-survey-row-actions{display:flex;gap:5px;white-space:nowrap}
    .v95-survey-row-actions button{padding:5px 9px;font-size:11px;border:1px solid var(--line,#d9deea);border-radius:7px;background:#edf2ff;color:#294dc2}
    .v95-survey-row-actions button.danger{background:#fff0f0;color:#a52828;border-color:#f3caca}
    @media(max-width:760px){#v95SurveyEntryEditModal .v95-survey-edit-grid{grid-template-columns:1fr}}
  `;
  document.head.appendChild(style);
  modal=document.createElement('div');
  modal.id='v95SurveyEntryEditModal';
  modal.className='modal';
  modal.innerHTML=`<div class="modalbox" style="max-width:680px"><div class="modalhead"><div><h2 id="v95SurveyEntryEditTitle">Edit Hasil Input Survey</h2><div id="v95SurveyEntryEditCustomer" class="hint"></div></div><button type="button" id="v95SurveyEntryEditClose">Tutup</button></div><form id="v95SurveyEntryEditForm"><div class="v95-survey-edit-grid"><label>Kategori Toko<select id="v95SurveyEditCategory" required></select></label><label>Tipe Jalan<select id="v95SurveyEditRoad" required></select></label><label>Lokasi<select id="v95SurveyEditLocation" required></select></label><label>Input Angka (6 digit)<input id="v95SurveyEditNumber" type="text" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}" placeholder="Contoh: 011000" required></label></div><div class="v95-survey-edit-note" id="v95SurveyEntryEditStatus">Perubahan akan disimpan ke Turso.</div><div class="v95-survey-edit-actions"><button type="button" id="v95SurveyEntryEditCancel">Batal</button><button type="submit" class="primary" id="v95SurveyEntryEditSave">Simpan Perubahan</button></div></form></div>`;
  document.body.appendChild(modal);
  const close=()=>modal.classList.remove('show');
  modal.addEventListener('click',e=>{if(e.target===modal)close();});
  document.getElementById('v95SurveyEntryEditClose').onclick=close;
  document.getElementById('v95SurveyEntryEditCancel').onclick=close;
  document.getElementById('v95SurveyEditNumber').addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,6);});
  document.getElementById('v95SurveyEntryEditForm').addEventListener('submit',v95SurveySaveEntryFromModal);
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
  document.getElementById('v95SurveyEntryEditCustomer').textContent=`${row.display} · Tanggal survey ${row.date}`;
  const categories=Array.isArray(V95_FIELD_SURVEY_CATEGORY_OPTIONS)?V95_FIELD_SURVEY_CATEGORY_OPTIONS:[];
  const roads=Array.isArray(V95_FIELD_SURVEY_ROAD_OPTIONS)?V95_FIELD_SURVEY_ROAD_OPTIONS:[];
  const locations=Array.isArray(V95_FIELD_SURVEY_LOCATION_OPTIONS)?V95_FIELD_SURVEY_LOCATION_OPTIONS:[];
  v95SurveyFillEditSelect('v95SurveyEditCategory',categories,entry.store_category,'Pilih kategori toko');
  v95SurveyFillEditSelect('v95SurveyEditRoad',roads,entry.road_type,'Pilih tipe jalan');
  v95SurveyFillEditSelect('v95SurveyEditLocation',locations,entry.location_type,'Pilih lokasi');
  document.getElementById('v95SurveyEditNumber').value=String(entry.number_code||'').replace(/\D/g,'').slice(0,6);
  document.getElementById('v95SurveyEntryEditStatus').textContent=row.entry?'Edit data survey untuk customer dan tanggal ini.':'Belum ada hasil Input Survey. Simpan formulir ini untuk membuat hasil survey baru.';
  document.getElementById('v95SurveyEntryEditForm').dataset.index=String(index);
  const save=document.getElementById('v95SurveyEntryEditSave');save.disabled=false;save.textContent='Simpan Perubahan';
  modal.classList.add('show');
}
async function v95SurveySaveEntryFromModal(event){
  event.preventDefault();
  if(!v95CloudReady||!v95Client||!v95Session)throw new Error('Login Supabase terlebih dahulu.');
  const form=event.currentTarget,index=Number(form.dataset.index),row=v95SurveyPreviewRows[index];if(!row)return;
  const store_category=document.getElementById('v95SurveyEditCategory').value;
  const road_type=document.getElementById('v95SurveyEditRoad').value;
  const location_type=document.getElementById('v95SurveyEditLocation').value;
  const number_code=document.getElementById('v95SurveyEditNumber').value.trim();
  if(!store_category||!road_type||!location_type)throw new Error('Lengkapi kategori toko, tipe jalan, dan lokasi.');
  if(!/^\d{6}$/.test(number_code))throw new Error('Input angka harus tepat 6 digit.');
  const save=document.getElementById('v95SurveyEntryEditSave'),status=document.getElementById('v95SurveyEntryEditStatus');
  save.disabled=true;save.textContent='Menyimpan…';status.textContent='Menyimpan perubahan ke Turso…';
  try{
    const payload={store_category,road_type,location_type,number_code,updated_at:new Date().toISOString()};
    if(row.entry){
      const {error}=await v95Client.from('customer_survey_entries').update(payload)
        .eq('owner_id',v95AccessProfile?.owner_id||v95Session.user.id).eq('customer_code',row.code).eq('survey_date',row.date);
      if(error)throw new Error('Gagal memperbarui hasil Input Survey: '+error.message);
    }else{
      const {error}=await v95Client.from('customer_survey_entries').insert({
        owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),customer_code:row.code,survey_date:row.date,...payload
      });
      if(error)throw new Error('Gagal membuat hasil Input Survey: '+error.message);
    }
    const note=`Kategori toko: ${store_category}; Tipe jalan: ${road_type}; Lokasi: ${location_type}; Angka: ${number_code}`;
    const {error:historyError}=await v95Client.from('customer_survey_history').update({notes:note,updated_at:new Date().toISOString()})
      .eq('owner_id',v95AccessProfile?.owner_id||v95Session.user.id).eq('customer_code',row.code).eq('survey_date',row.date);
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
  const message=`Hapus ${row.display} dari rekap tanggal ${row.date}?\n\nHasil Input Survey dan catatan tanggal survey untuk baris ini akan dihapus. Foto toko di Google Drive dan data customer TIDAK dihapus.`;
  if(!confirm(message))return;
  if(!v95CloudReady||!v95Client||!v95Session)throw new Error('Login Supabase terlebih dahulu.');
  try{
    // Delete the structured survey first, then remove the history row that feeds this date's export list.
    const {error:entryError}=await v95Client.from('customer_survey_entries').delete()
      .eq('owner_id',v95AccessProfile?.owner_id||v95Session.user.id).eq('customer_code',row.code).eq('survey_date',row.date);
    if(entryError)throw new Error('Gagal menghapus hasil Input Survey: '+entryError.message);
    const {error:historyError}=await v95Client.from('customer_survey_history').delete()
      .eq('owner_id',v95AccessProfile?.owner_id||v95Session.user.id).eq('customer_code',row.code).eq('survey_date',row.date);
    if(historyError)throw new Error('Hasil Input Survey terhapus, tetapi catatan tanggal survey belum terhapus: '+historyError.message);
    v95DashboardCache.at=0;
    await v95SurveyRefreshDates();
    toast(`${row.display} dihapus dari rekap tanggal ${row.date}. Foto toko tetap tersimpan.`);
  }catch(e){alert('Hapus data gagal: '+(e.message||e));}
}
async function v95SurveyExportZip(){
  const date=document.getElementById('v95SurveyExportDate').value;if(!date)return alert('Pilih tanggal survey.');if(!window.JSZip)return alert('Library ZIP belum termuat. Muat ulang halaman dan periksa koneksi internet.');
  const surveys=await v95FetchAllSupabaseRows('customer_survey_history','customer_code,survey_date',q=>q.eq('survey_date',date));const codes=[...new Set(surveys.map(x=>String(x.customer_code)))].sort();if(!codes.length)return alert('Tidak ada customer pada tanggal survey ini.');
  const [allPhotos,surveyEntryMap]=await Promise.all([
    (async()=>{
      const all=[],pageSize=500;
      for(let i=0;i<codes.length;i+=200){
        const batch=codes.slice(i,i+200);let offset=0;
        while(true){
          const {data,error}=await v95Client.from('customer_photos')
            .select('customer_code,category,file_name,drive_file_id,captured_at,is_latest')
            .eq('photo_type','STORE').in('customer_code',batch)
            .order('captured_at',{ascending:false})
            .range(offset,offset+pageSize-1);
          if(error)throw new Error(error.message);
          const rowsPage=data||[];all.push(...rowsPage);
          if(rowsPage.length<pageSize)break;
          offset+=pageSize;
        }
      }
      return all;
    })(),
    v95SurveyGetInputEntries(date,codes)
  ]);
  // Include all STORE photo history, not only rows flagged is_latest=true.
  // Older uploads and migrated records can lack a correct latest flag; use the
  // newest captured_at row as fallback, while preferring an explicit latest row.
  const photoMap=new Map();
  for(const photo of allPhotos){
    const code=String(photo.customer_code||'').trim();
    const cat=String(photo.category||'').trim().toUpperCase();
    if(!code||!V95_STORE_CATEGORIES.includes(cat)||!photo.drive_file_id)continue;
    if(!photoMap.has(code))photoMap.set(code,new Map());
    const byCategory=photoMap.get(code),existing=byCategory.get(cat);
    if(!existing||(photo.is_latest===true&&existing.is_latest!==true))byCategory.set(cat,photo);
  }
  const names=new Map();for(let i=0;i<codes.length;i+=700){const batch=codes.slice(i,i+700);rows(`SELECT customer_code,customer_label FROM customers WHERE customer_code IN (${batch.map(()=>'?').join(',')})`,batch).forEach(x=>names.set(x.customer_code,x.customer_label));}
  const zip=new JSZip(),folder=zip.folder('Foto Toko'),listLines=[],missingLines=[];let downloaded=0,failed=0;
  const usedPhotoNames=new Set();
  function safePhotoZipName(rawName,fallback){
    let base=String(rawName||fallback||'foto').replace(/[\\/:*?"<>|\u0000-\u001F]/g,'-').trim();
    base=base.replace(/\.(?:jpeg|jpg|png|webp|heic|heif)$/i,'').replace(/[. ]+$/,'').trim();
    if(!base)base='foto';
    let name=base+'.jpg',n=2;
    while(usedPhotoNames.has(name.toLowerCase()))name=base+' ('+(n++)+').jpg';
    usedPhotoNames.add(name.toLowerCase());
    return name;
  }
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
  await runLimited(jobs,3,async job=>{
    try{
      if(!job.p.drive_file_id)throw new Error('ID file Google Drive kosong pada metadata foto.');
      const source=await v95DriveDownload(job.p.drive_file_id);
      if(!source||!source.size)throw new Error('File Google Drive kosong.');
      if(typeof window.v95PreparePhotoForJpgExport!=='function')throw new Error('Modul konversi JPG/EXIF belum termuat. Muat ulang aplikasi.');
      const blob=await window.v95PreparePhotoForJpgExport(source,new Date());
      if(!blob||!blob.size)throw new Error('Hasil konversi JPG kosong.');
      const signature=new Uint8Array(await blob.slice(0,3).arrayBuffer());
      if(signature.length<3||signature[0]!==0xFF||signature[1]!==0xD8||signature[2]!==0xFF)throw new Error('Hasil tidak memiliki header JPEG yang valid.');
      const name=safePhotoZipName(job.p.file_name||`${job.display}#${job.cat}.jpg`,`${job.code}#${job.cat}.jpg`);
      // ArrayBuffer is accepted by all supported JSZip builds and avoids
      // browser-specific Blob handling differences during ZIP generation.
      const bytes=await blob.arrayBuffer();
      folder.file(name,bytes,{binary:true,createFolders:false});
      downloaded++;
    }catch(e){
      failed++;
      missingLines.push(`${job.display}: gagal ${job.cat} (Drive ID: ${job.p.drive_file_id||'kosong'}) — ${e.message||e}`);
    }
  });
  zip.file(`List_Customer_${date}.txt`,listLines.join('\r\n'));
  const surveyWb=v95SurveyRowsToSheet(surveySheetRows);const surveyBytes=XLSX.write(surveyWb,{bookType:'xlsx',type:'array',compression:true});
  zip.file(`Rekap_Hasil_Survey_${date}.xlsx`,surveyBytes);
  const surveyText=[['Customer','Waktu Input Survey (WIB)','Kategori Toko','Tipe Jalan','Lokasi','Input Angka (6 digit)'],...surveySheetRows.map(x=>[x.display,x.inputTimestamp,v95SurveyEntryValue(x.entry,'store_category'),v95SurveyEntryValue(x.entry,'road_type'),v95SurveyEntryValue(x.entry,'location_type'),v95SurveyEntryValue(x.entry,'number_code')])].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
  zip.file(`Rekap_Hasil_Survey_${date}.csv`,surveyText);
  zip.file(`Rekap_Export_${date}.txt`,[`Tanggal survey: ${date}`,`Jumlah customer: ${codes.length}`,`Jumlah hasil Input Survey: ${surveySheetRows.filter(x=>x.entry).length}`,`Baris metadata foto ditemukan: ${allPhotos.length}`,`Jumlah foto kategori yang diproses: ${jobs.length}`,`Jumlah foto berhasil dimasukkan ke ZIP: ${downloaded}`,`Jumlah foto gagal: ${failed}`,'',`Folder foto: Foto Toko/`,'Rekap survey tersedia dalam XLSX dan CSV.','Foto kategori belum tersedia / gagal:',...(missingLines.length?missingLines:['Semua foto kategori tersedia.'])].join('\r\n'));
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Survey_Langganan_${date}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);toast(`ZIP selesai: ${v95FormatNumber(codes.length)} customer, ${v95FormatNumber(surveySheetRows.filter(x=>x.entry).length)} hasil survey, ${v95FormatNumber(downloaded)}/${v95FormatNumber(jobs.length)} foto berhasil, ${v95FormatNumber(failed)} gagal.`);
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
let v95FieldActiveAreas = [];
let v95FieldSelectedCustomer = null;
let v95FieldSavedSignature = '';
let v95FieldPhotoObjectUrls = [];
let v95FieldPhotoMetadata = [];
let v95FieldRecentPhotoRows = []; // immediate upload fallback until metadata is visible in the read query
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
 let list=v95FieldActiveCustomers.filter(x=>{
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
 const list=v95FieldFilteredCustomers(searchText),shown=list.slice(0,40);
 host.innerHTML=shown.length?shown.map(x=>{
  const matched=x._matchedCoverage?.length?x._matchedCoverage:v95FieldAreaRows(x);
  const depLabel=[...new Set(matched.map(a=>a.depo).filter(Boolean))].join(', ')||x.depo||'-';
  const areaLabel=[...new Set(matched.map(a=>[a.kecamatan,a.kelurahan].filter(Boolean).join(' · ')))].filter(Boolean).slice(0,2).join(' / ')||'-';
  return `<button type="button" class="v95-field-customer-choice" data-v95-field-customer="${v95Esc(x.customer_code)}">
  <b>${v95Esc(x.customer_code)} · ${v95Esc(x.customer_label)}</b>
  <span>${v95Esc(depLabel)} · ${v95Esc(x.divisi||'-')}</span>
  <span class="v95-field-area">${v95Esc(areaLabel)}</span>
  ${x.distanceKm!==undefined&&x.distanceKm!==null?`<span class="v95-field-distance">${x.distanceKm.toFixed(2)} km dari GPS HP</span>`:''}
 </button>`;
 }).join(''):`<div class="notice">${String(searchText||'').trim()||Object.values(v95FieldSelectedFilterValues()).some(Boolean)?'Customer tidak ditemukan sesuai pencarian/filter.':'Tidak ada customer aktif.'}</div>`;
 if(list.length>40)host.innerHTML+=`<div class="hint" style="grid-column:1/-1">Menampilkan 40 dari ${v95FormatNumber(list.length)} hasil. Persempit filter atau pencarian.</div>`;
 const info=document.getElementById('v95FieldSurveySearchInfo');
 if(info)info.textContent=`${v95FormatNumber(list.length)} customer cocok dari ${v95FormatNumber(v95FieldActiveCustomers.length)} customer aktif unik.${v95FieldPhoneGps?' Diurutkan berdasarkan jarak GPS HP.':''}`;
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
   const marker=L.marker([x.lat,x.lon],{title:`${x.customer_code} · ${x.customer_label}`,alt:`Lokasi ${x.customer_code}`}).bindPopup(popup);
   chunk.addLayer(marker);bounds.push([x.lat,x.lon]);
  }
  if(chunk.getLayers().length)v95FieldMapMarkers.addLayer(chunk);
  if(index<points.length){requestAnimationFrame(addMarkerChunk);return;}
  if(v95FieldPhoneGps){
   const phoneMarker=L.circleMarker([v95FieldPhoneGps.lat,v95FieldPhoneGps.lon],{radius:9,color:'#1463ff',fillColor:'#3d8bff',fillOpacity:.9,weight:3}).bindPopup('Lokasi GPS HP');
   v95FieldMapMarkers.addLayer(phoneMarker);bounds.push([v95FieldPhoneGps.lat,v95FieldPhoneGps.lon]);
  }
  if(bounds.length){if(bounds.length===1)v95FieldMap.setView(bounds[0],15);else v95FieldMap.fitBounds(bounds,{padding:[20,20],maxZoom:14});}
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
function v95FieldSurveyCarryStorageKey(){
 const owner=String(v95AccessProfile?.owner_id||v95Session?.user?.id||'').trim();
 return owner?'v95-field-survey-carry-v1:'+owner:null;
}
function v95FieldReadSurveyCarry(){
 const key=v95FieldSurveyCarryStorageKey();if(!key)return null;
 try{
  const value=JSON.parse(localStorage.getItem(key)||'null');
  if(!value||typeof value!=='object')return null;
  return {
   store_category:V95_FIELD_SURVEY_CATEGORY_OPTIONS.includes(value.store_category)?value.store_category:'',
   road_type:V95_FIELD_SURVEY_ROAD_OPTIONS.includes(value.road_type)?value.road_type:'',
   location_type:V95_FIELD_SURVEY_LOCATION_OPTIONS.includes(value.location_type)?value.location_type:'',
   number_code:/^[0-9]{6}$/.test(String(value.number_code||''))?String(value.number_code):''
  };
 }catch(e){console.warn('Acuan survey sebelumnya tidak dapat dibaca:',e);return null;}
}
function v95FieldSaveSurveyCarry(data){
 const key=v95FieldSurveyCarryStorageKey();if(!key||!data)return;
 try{
  localStorage.setItem(key,JSON.stringify({
   store_category:data.store_category||'',
   road_type:data.road_type||'',
   location_type:data.location_type||'',
   number_code:String(data.number_code||''),
   saved_at:new Date().toISOString()
  }));
 }catch(e){console.warn('Acuan survey sebelumnya tidak dapat disimpan:',e);}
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
 // Isi nilai awal dari survey terakhir yang berhasil disimpan pada perangkat/akun ini.
 // Survey customer dan tanggal yang sudah ada tetap dimuat setelah ini dan akan menimpa nilai acuan.
 const carry=v95FieldReadSurveyCarry();
 document.getElementById('v95FieldStoreCategory').value=carry?.store_category||'';
 document.getElementById('v95FieldRoadType').value=carry?.road_type||'';
 document.getElementById('v95FieldLocation').value=carry?.location_type||'';
 document.getElementById('v95FieldNumberCode').value=carry?.number_code||'';
 document.getElementById('v95FieldSurveyDate').value=v95FieldLocalToday();
 v95FieldSetStatus(carry?'Nilai awal menggunakan hasil survey terakhir sebagai acuan. Periksa dan sesuaikan untuk toko ini.':'Isi data survey, lalu simpan sebelum mengunggah foto.');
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
  const record={owner_id:(v95AccessProfile?.owner_id||v95Session.user.id),...data,updated_at:new Date().toISOString()};
  const {error}=await v95Client.from('customer_survey_entries').upsert(record,{onConflict:'owner_id,customer_code,survey_date'});
  if(error)throw new Error('Penyimpanan data survey gagal: '+error.message);
  // Simpan acuan hanya setelah data utama berhasil tersimpan; GPS dan tanggal tidak dibawa ke toko berikutnya.
  v95FieldSaveSurveyCarry(data);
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
   <input type="file" accept="image/*" capture="environment" id="v95FieldCamera_${cat}" data-v95-field-file="${cat}" data-v95-field-source="camera" data-v95-field-type="${type}">
   <input type="file" accept="image/*" id="v95FieldGallery_${cat}" data-v95-field-file="${cat}" data-v95-field-source="gallery" data-v95-field-type="${type}">
   <div class="v95-field-photo-actions">
    <button type="button" class="primary v95-field-upload" data-v95-field-photo-trigger="${cat}" data-v95-field-photo-source="gallery" disabled>▣ Galeri</button>
    <button type="button" class="v95-field-upload" data-v95-field-photo-trigger="${cat}" data-v95-field-photo-source="camera" disabled>📷 Kamera</button>
   </div>
   <span class="v95-field-photo-state" id="v95FieldPhotoState_${cat}"></span>
  </article>`).join('');
}
async function v95FieldRenderPhotos(){
 if(!v95FieldSelectedCustomer)return;
 const code=v95FieldSelectedCustomer.customer_code;
 v95FieldClearPhotoUrls();
 const cats=[['LRR','STORE'],['DLM','STORE'],['CHL','STORE'],['PJG','STORE'],['KTP','IDENTITY'],['NPWP','IDENTITY']];
 try{
  let data=null,lastError=null;
  // Supabase insert can become visible a moment after the upload returns.
  for(let attempt=0;attempt<4;attempt++){
   const result=await v95Client.from('customer_photos').select('*').eq('customer_code',code).order('captured_at',{ascending:false});
   if(result.error){lastError=result.error;break;}
   data=result.data||[];
   const hasAllExpected=cats.every(([cat,type])=>data.some(x=>x.photo_type===type&&x.category===cat));
   if(hasAllExpected||attempt===3)break;
   await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)));
  }
  if(lastError)throw lastError;
  const merged=new Map();
  for(const row of [...(data||[]),...v95FieldRecentPhotoRows.filter(x=>String(x.customer_code)===String(code))]){const key=String(row.drive_file_id||row.id||'');if(key)merged.set(key,row);}
  v95FieldPhotoMetadata=[...merged.values()];
  await Promise.all(cats.map(async([cat,type])=>{
   const latest=v95FieldPhotoMetadata.find(x=>x.photo_type===type&&x.category===cat&&x.is_latest)
    ||v95FieldPhotoMetadata.find(x=>x.photo_type===type&&x.category===cat);
   const img=document.getElementById('v95FieldThumb_'+cat);
   const text=document.getElementById('v95FieldThumbText_'+cat);
   const name=document.getElementById('v95FieldPhotoName_'+cat);
   if(!img||!text||!name)return;
   img.onload=null;img.onerror=null;
   if(!latest){
    img.removeAttribute('src');img.style.display='none';
    text.style.display='flex';text.textContent='Belum ada foto';
    name.textContent='Belum diunggah';return;
   }
   name.textContent=latest.file_name||'Foto tersimpan';
   if(!v95GoogleTokenIsValid()){
    img.removeAttribute('src');img.style.display='none';
    text.style.display='flex';text.textContent='Izin Google Drive diperlukan untuk menampilkan foto';return;
   }
   try{
    const blob=v95DriveBlobCache.get(latest.drive_file_id)||await v95DriveDownload(latest.drive_file_id);
    if(!(blob instanceof Blob)||!blob.size)throw new Error('File foto kosong.');
    v95DriveBlobCache.set(latest.drive_file_id,blob);
    text.style.display='flex';text.textContent='Menyiapkan pratinjau foto…';
    const dataUrl=window.v95PreparePhotoPreviewDataUrl
      ?await window.v95PreparePhotoPreviewDataUrl(blob)
      :await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(reader.error||new Error('Gagal membaca file foto.'));reader.readAsDataURL(blob);});
    if(!dataUrl.startsWith('data:image/'))throw new Error('File dari Google Drive bukan gambar yang dapat ditampilkan.');
    await new Promise((resolve,reject)=>{
     let settled=false;
     const finish=(fn,value)=>{if(settled)return;settled=true;img.onload=null;img.onerror=null;fn(value);};
     img.onload=()=>{if(img.naturalWidth>0){img.style.display='block';text.style.display='none';finish(resolve);}else finish(reject,new Error('File gambar memiliki ukuran tidak valid.'));};
     img.onerror=()=>finish(reject,new Error('JPEG tidak dapat didekode oleh browser; file tersimpan tetapi format gambar perlu diperbaiki.'));
     img.src=dataUrl;
     if(img.complete&&img.naturalWidth>0){img.style.display='block';text.style.display='none';finish(resolve);}
    });
   }catch(e){
    img.style.display='none';text.style.display='flex';
    text.textContent='Preview gagal: '+(e.message||'format foto tidak terbaca');
   }
  }));
 }catch(e){
  const host=document.getElementById('v95FieldSurveyPhotoCards');
  if(host)host.insertAdjacentHTML('afterbegin','<div class="notice" style="grid-column:1/-1">Gagal membaca metadata foto: '+v95Esc(e.message||e)+'</div>');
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
 el('v95FieldToggleMap').addEventListener('click',v95FieldToggleMap);
 el('v95FieldUseGpsForNearby').addEventListener('click',()=>v95FieldCaptureGps('nearby'));
 el('v95FieldCaptureSurveyGps').addEventListener('click',()=>v95FieldCaptureGps('survey'));
 el('v95FieldSurveyCustomerResults').addEventListener('click',e=>{
  const b=e.target.closest('[data-v95-field-customer]');if(b)v95FieldChooseCustomer(b.dataset.v95FieldCustomer).catch(err=>alert(err.message));
 });
 el('v95FieldSurveyRefreshCustomers').addEventListener('click',()=>{v95FieldRefreshCustomers().catch(e=>alert(e.message));v95ScheduleBackgroundSync(50,'survey-refresh');});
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
  const cat=b.dataset.v95FieldPhotoTrigger,source=b.dataset.v95FieldPhotoSource||'gallery';
  const input=el('v95Field'+(source==='camera'?'Camera':'Gallery')+'_'+cat),state=el('v95FieldPhotoState_'+cat);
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
  const b=cards.querySelector(`[data-v95-field-photo-trigger="${cat}"][data-v95-field-photo-source="${input.dataset.v95FieldSource||'gallery'}"]`),state=el('v95FieldPhotoState_'+cat);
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
  el('v95SurveyExportPreview').addEventListener('click',e=>{
    const edit=e.target.closest('[data-v95-survey-edit]'),del=e.target.closest('[data-v95-survey-delete]');
    if(edit){v95SurveyOpenEntryEditor(edit.dataset.v95SurveyEdit);return;}
    if(del)v95SurveyDeleteRow(del.dataset.v95SurveyDelete).catch(err=>alert('Hapus data gagal: '+(err.message||err)));
  });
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

// Start the actual auth/cloud boot. The index.html init() is only a status placeholder.
v95Init();


/* ---------------- V95 OFFLINE MODE + SQLITE BACKUP ---------------- */
(function v95InstallOfflineBackup(){
  'use strict';
  const KEY_PREFIX='cdsV95OfflineAccess:';
  const ACCESS_MAX_AGE=30*24*60*60*1000;
  let offlineMode=false;
  const json=raw=>{try{return raw?JSON.parse(raw):null}catch(_){return null}};
  const cacheOwner=()=>{try{return String(localStorage.getItem('cdsV95CacheOwner')||'')}catch(_){return ''}};
  const accessKey=id=>KEY_PREFIX+String(id||'');
  function cachedAccess(id){
    const rec=json(localStorage.getItem(accessKey(id)));
    if(!rec||!rec.profile||String(rec.user_id||'')!==String(id||''))return null;
    const age=Date.now()-Number(rec.verified_at||0);
    if(!Number.isFinite(age)||age<0||age>ACCESS_MAX_AGE||rec.profile.is_active!==true)return null;
    return rec;
  }
  // V95 versions before the offline feature already wrote these two markers
  // only after Supabase access verification and successful database startup.
  // They let a previously-authorized device enter a limited legacy offline path
  // even though its exact module list was not persisted by those older builds.
  function legacyVerifiedAt(){
    try{
      const stamp=Date.parse(localStorage.getItem('cdsV95CacheUpdatedAt')||'');
      const age=Date.now()-stamp;
      return Number.isFinite(stamp)&&age>=0&&age<=ACCESS_MAX_AGE?stamp:0;
    }catch(_){return 0}
  }
  const LEGACY_OFFLINE_MODULES=[
    'dashboard','customers','importPage','sales','routeRecap','cover','mapPage',
    'myMapsPage','moveRoutePage','pecahWilayah','trafficPage','masterAspPage',
    'masterKecamatanPage','routePlannerPage','lpdPage','dwkPage','inputSurveyPage',
    'surveyLangganan','about'
  ];
  function localOwnerId(candidate,fallback){
    for(const table of ['traffic_dbll_sample','traffic_plan_dbll_source','traffic_plans']){
      try{
        const exists=rowsFromDb(candidate,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name=?",[table]).length>0;
        if(!exists)continue;
        const columns=rowsFromDb(candidate,'PRAGMA table_info("'+table+'")').map(x=>String(x.name));
        if(!columns.includes('owner_id'))continue;
        const found=rowsFromDb(candidate,'SELECT owner_id FROM "'+table+'" WHERE trim(COALESCE(owner_id,\'\'))<>\'\' LIMIT 1');
        if(found[0]?.owner_id)return String(found[0].owner_id);
      }catch(_){}
    }
    return String(fallback||'');
  }
  function buildLegacyOfflineProfile(session,candidate,id){
    const verifiedAt=legacyVerifiedAt();
    if(!verifiedAt||cacheOwner()!==id)return null;
    const meta=session?.user?.app_metadata||{};
    const claimed=Array.isArray(meta.allowed_modules)?meta.allowed_modules.map(String):[];
    const allowed=claimed.length
      ?claimed.filter(name=>name!=='userAccessPage'&&LEGACY_OFFLINE_MODULES.includes(name))
      :LEGACY_OFFLINE_MODULES.slice();
    if(!allowed.length)return null;
    return {
      user_id:id,
      email:String(session?.user?.email||''),
      display_name:String(session?.user?.user_metadata?.full_name||session?.user?.email||'Pengguna'),
      owner_id:String(meta.owner_id||localOwnerId(candidate,id)),
      role:'OFFLINE',
      allowed_modules:allowed,
      is_active:true,
      offline_legacy:true,
      offline_verified_at:verifiedAt
    };
  }
  function storedSupabaseSession(){
    try{
      const ref=new URL(V95_CFG.SUPABASE_URL).hostname.split('.')[0];
      const rec=json(localStorage.getItem('sb-'+ref+'-auth-token'));
      const session=rec?.currentSession||rec?.session||rec;
      return session?.user?.id?session:null;
    }catch(_){return null}
  }
  async function getLocalSession(){
    try{
      const res=await v95Client?.auth?.getSession?.();
      if(res?.data?.session?.user?.id)return res.data.session;
    }catch(_){}
    return storedSupabaseSession();
  }

  const loadAccessBeforeOffline=v95LoadCurrentAccess;
  v95LoadCurrentAccess=async function(session){
    const profile=await loadAccessBeforeOffline(session);
    const id=String(session?.user?.id||profile?.user_id||'');
    if(id){
      const safeProfile={
        user_id:id,email:String(profile.email||session?.user?.email||''),
        owner_id:String(profile.owner_id||id),role:String(profile.role||'USER').toUpperCase(),
        allowed_modules:Array.isArray(profile.allowed_modules)?profile.allowed_modules.map(String):[],
        is_active:profile.is_active===true
      };
      try{localStorage.setItem(accessKey(id),JSON.stringify({user_id:id,verified_at:Date.now(),profile:safeProfile}))}catch(e){console.warn('Simpan profil akses offline:',e)}
    }
    return profile;
  };

  function paintOffline(pending){
    document.documentElement.dataset.v95Mode='offline';
    let banner=document.getElementById('v95OfflineBanner');
    if(!banner){
      banner=document.createElement('div');banner.id='v95OfflineBanner';
      banner.style.cssText='position:sticky;top:0;z-index:9998;padding:7px 12px;text-align:center;background:#fff2cc;color:#744b00;border-bottom:1px solid #e5c56c;font:600 12px/1.4 system-ui,sans-serif';
      banner.textContent='MODE OFFLINE · perubahan disimpan di komputer ini';document.body.prepend(banner);
    }
    banner.hidden=false;
    const status=document.getElementById('dbStatus');
    if(status)status.textContent='MODE OFFLINE · SQLite lokal aktif · '+Number(pending||0).toLocaleString('id-ID')+' perubahan menunggu sinkronisasi';
    const runtime=document.getElementById('runtimeStatus');
    if(runtime)runtime.textContent='Data dibaca dan disimpan di komputer ini. Sinkronisasi cloud dilanjutkan setelah koneksi kembali dan akses Supabase berhasil diverifikasi.';
    for(const id of ['v95SyncNow','v95RefreshData']){const b=document.getElementById(id);if(b)b.disabled=true}
    const backup=document.getElementById('backupBtn');if(backup)backup.disabled=!db;
    const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=!db;
  }
  function clearOfflinePaint(){
    document.documentElement.dataset.v95Mode='online';
    const banner=document.getElementById('v95OfflineBanner');if(banner)banner.hidden=true;
  }
  async function openOffline(session){
    const id=String(session?.user?.id||'');
    if(!id)throw new Error('Sesi Supabase lokal tidak ditemukan. Login online pada komputer ini terlebih dahulu.');
    if(cacheOwner()!==id)throw new Error('Cache lokal tidak cocok dengan akun Supabase yang tersimpan.');
    const access=cachedAccess(id);
    const verifiedAt=access?.verified_at||legacyVerifiedAt();
    if(!verifiedAt)throw new Error('Verifikasi akses lokal sudah lebih dari 30 hari. Hubungkan internet dan login saat Supabase kembali tersedia.');
    const cached=await v95TryRestoreLocalCache(session);
    if(!cached)throw new Error('Database IndexedDB tidak dapat dibuka: '+(v95CacheRestoreReason||'snapshot lokal tidak tersedia.'));
    const profile=access?.profile||buildLegacyOfflineProfile(session,cached.database,id);
    if(!profile)throw new Error('Profil akses offline tidak tersedia untuk akun ini.');
    if(v95IsRoutePlannerOnly(profile)||v95IsUserWithoutModules(profile))throw new Error('Akun ini tidak memiliki akses ke database CustomerStudio.');
    if(db){try{db.close()}catch(_){}}
    db=cached.database;v95Session=session;v95AccessProfile=profile;
    v95Hydrating=true;v95CloudReady=false;v95StandaloneRoutePlannerOnly=false;
    window.v95RoutePlannerStandaloneOnly=false;
    const queueUpgraded=v95InstallChangeQueue(db);
    if(cached.schemaUpgraded||queueUpgraded)await v95OriginalPersist();
    const pending=Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue")[0]?.n||0);
    afterOpen();v95Hydrating=false;v95CloudReady=true;offlineMode=true;
    window.CDS_V95_OFFLINE_MODE=true;v95ShowAuthWall(false);
    const form=document.getElementById('v95LoginForm');if(form)form.style.display='block';
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    window.v95ApplyUserAccessUi?.(profile);
    paintOffline(pending);
    v95SetAuthStatus(profile.offline_legacy
      ?'Mode Offline aktif · akses perangkat terakhir diverifikasi '+new Date(profile.offline_verified_at).toLocaleString('id-ID')+'. Daftar modul lama tidak tersimpan; Manajemen User tetap dikunci.'
      :'Mode Offline aktif · verifikasi Supabase terakhir: '+new Date(access.verified_at).toLocaleString('id-ID')+'.');
    try{if(navigator.storage?.persist)await navigator.storage.persist()}catch(_){}
  }

  const syncBeforeOffline=v95SyncChanges;
  v95SyncChanges=async function(...args){if(offlineMode)return {offline:true,applied:0};return syncBeforeOffline(...args)};
  const scheduleBeforeOffline=v95ScheduleBackgroundSync;
  v95ScheduleBackgroundSync=function(...args){if(offlineMode)return;return scheduleBeforeOffline(...args)};
  const pullBeforeOffline=v95PullCloudChanges;
  v95PullCloudChanges=async function(...args){if(offlineMode)return {available:false,applied:0,cursor:0};return pullBeforeOffline(...args)};
  const refreshBeforeOffline=v95RefreshCloudDatabase;
  v95RefreshCloudDatabase=async function(...args){if(offlineMode)throw new Error('Mode Offline aktif. Periksa update setelah koneksi dan verifikasi Supabase kembali.');return refreshBeforeOffline(...args)};

  async function backupLocalDatabase(){
    if(!db)throw new Error('Database SQLite belum terbuka.');
    const button=document.getElementById('backupBtn'),oldText=button?.textContent||'Backup SQLite';
    if(button){button.disabled=true;button.textContent='Menyiapkan backup…'}
    try{
      await v95OriginalPersist();
      const bytes=db.export(),checkDb=new SQL.Database(bytes);
      let integrity=[];
      try{integrity=rowsFromDb(checkDb,'PRAGMA integrity_check')}catch(e){checkDb.close();throw e}
      if(!integrity.length||integrity.some(r=>String(r.integrity_check||Object.values(r)[0]||'').toLowerCase()!=='ok')){checkDb.close();throw new Error('Pemeriksaan integritas gagal. Backup tidak diunduh.')}
      const counts={};
      for(const table of ['customers','assignments','sales','area_cover'])counts[table]=Number(rowsFromDb(checkDb,'SELECT COUNT(*) AS n FROM "'+table+'"')[0]?.n||0);
      checkDb.close();
      const p=n=>String(n).padStart(2,'0'),d=new Date();
      const stamp=d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'_'+p(d.getHours())+p(d.getMinutes())+p(d.getSeconds());
      download(new Blob([bytes],{type:'application/x-sqlite3'}),'CustomerStudio_V95_Backup_'+stamp+'.sqlite');
      toast('Backup SQLite berhasil · '+(bytes.byteLength/1048576).toFixed(2)+' MB');
      const status=document.getElementById('dbStatus');
      if(status)status.textContent=(offlineMode?'MODE OFFLINE · ':'')+'Backup berhasil · Customer '+counts.customers.toLocaleString('id-ID')+' · Assignments '+counts.assignments.toLocaleString('id-ID')+' · Sales '+counts.sales.toLocaleString('id-ID');
    }finally{if(button){button.disabled=!db;button.textContent=oldText}}
  }
  const backupButton=document.getElementById('backupBtn');
  if(backupButton){
    backupButton.textContent='Backup SQLite (.sqlite)';
    backupButton.title='Unduh database SQLite aktif dari browser ini.';
    backupButton.onclick=()=>backupLocalDatabase().catch(e=>alert('Backup gagal: '+(e.message||e)));
  }
  const restoreButton=document.getElementById('restoreBtn'),restoreInput=document.getElementById('restoreFile');
  if(restoreButton){
    restoreButton.style.display='inline-flex';restoreButton.removeAttribute('tabindex');restoreButton.removeAttribute('aria-hidden');
    restoreButton.textContent='Pulihkan Backup';restoreButton.onclick=()=>restoreInput?.click();
  }
  if(restoreInput)restoreInput.onchange=async e=>{
    const file=e.target.files?.[0];if(!file)return;
    let candidate=null;
    try{
      candidate=new SQL.Database(new Uint8Array(await file.arrayBuffer()));
      const checks=rowsFromDb(candidate,'PRAGMA integrity_check');
      if(!checks.length||checks.some(r=>String(r.integrity_check||Object.values(r)[0]||'').toLowerCase()!=='ok'))throw new Error('File tidak lolos integrity_check.');
      const names=rowsFromDb(candidate,"SELECT name FROM sqlite_master WHERE type='table'").map(r=>r.name);
      const missing=['customers','assignments','sales','area_cover'].filter(t=>!names.includes(t));
      if(missing.length)throw new Error('Tabel inti tidak ditemukan: '+missing.join(', '));
      if(!confirm('Pulihkan '+file.name+'? Database lokal aktif akan diganti. Buat backup terkini terlebih dahulu.')){candidate.close();candidate=null;return}
      if(typeof v95EnsureLocalSchema==='function')v95EnsureLocalSchema(candidate);
      if(typeof v95InstallChangeQueue==='function')v95InstallChangeQueue(candidate);
      if(db){try{db.close()}catch(_){}}
      db=candidate;candidate=null;await persist();afterOpen();
      toast('Backup berhasil dipulihkan ke IndexedDB.');
      paintOffline(Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue")[0]?.n||0));
    }catch(error){alert('Pemulihan gagal: '+(error.message||error)+'\nDatabase aktif tidak diganti bila validasi gagal.')}
    finally{try{candidate?.close()}catch(_){}e.target.value=''}
  };
  const card=backupButton?.closest('.card');
  if(card){
    const hint=card.querySelector('.sectiontitle .hint');if(hint)hint.textContent='SQLite lokal · IndexedDB · backup dan pemulihan';
    const note=card.querySelector('p');if(note)note.textContent='Backup berisi database SQLite aktif. Foto yang tersimpan di Google Drive tidak termasuk file database.';
  }

  async function getCurrentOfflineSession(){
    // Password login passes the active Supabase session into the boot routine.
    // Supabase storage lookup can be momentarily behind that in-memory session.
    try{return await getLocalSession()||v95Session||null}catch(_){return v95Session||null}
  }
  const offlineWrap=document.getElementById('v95OfflineOpenWrap');
  const offlineButton=document.getElementById('v95OfflineOpenButton');
  const offlineHint=document.getElementById('v95OfflineOpenHint');
  if(offlineWrap)offlineWrap.style.display='block';
  window.v95OpenOfflineMode=async function(button){
    const control=button||offlineButton;
    if(control){control.disabled=true;control.textContent='Memeriksa database lokal…';}
    if(offlineHint)offlineHint.textContent='Memeriksa sesi Supabase, pemilik cache, dan snapshot SQLite…';
    v95SetAuthStatus('Perintah Mode Offline diterima. Memeriksa sesi dan database lokal…');
    try{
      const session=await getCurrentOfflineSession();
      if(!session)throw new Error('Sesi Supabase belum ditemukan. Login dahulu dengan akun yang biasa dipakai di komputer ini.');
      await openOffline(session);
    }catch(e){
      const message=e?.message||String(e);
      if(offlineHint)offlineHint.textContent='Mode Offline gagal dibuka: '+message+'. Database lokal tidak dihapus.';
      v95SetAuthStatus('Mode Offline belum dapat dibuka: '+message,true);
      try{await refreshOfflineButton()}catch(_){}
    }finally{
      if(control){control.disabled=false;control.textContent='Buka Mode Offline · Database terakhir di komputer ini';}
    }
  };
  async function refreshOfflineButton(){
    if(offlineWrap)offlineWrap.style.display='block';
    try{
      const session=await getCurrentOfflineSession();
      const id=String(session?.user?.id||'');
      const owner=cacheOwner(),ownerMatches=!!id&&owner===id;
      const record=id?cachedAccess(id):null;
      const legacyAt=legacyVerifiedAt();
      const stamp=record?.verified_at||legacyAt;
      let saved=null,dbError='';
      if(ownerMatches&&typeof idbGet==='function'){
        try{saved=await idbGet()}catch(e){dbError=e.message||String(e)}
      }
      const bytes=saved?(saved.byteLength||saved.length||saved.buffer?.byteLength||0):0;
      const hasDb=bytes>0;
      if(offlineHint){
        if(!id)offlineHint.textContent='Tombol siap. Login dengan akun Supabase yang sama di browser ini, kemudian tekan tombol offline setelah pesan error tampil.';
        else if(!ownerMatches)offlineHint.textContent='Sesi ditemukan, tetapi cache tersimpan untuk akun berbeda atau belum memiliki penanda akun. Database tidak akan dibuka silang akun.';
        else if(!hasDb)offlineHint.textContent=dbError?'IndexedDB gagal dibaca: '+dbError:'Akun cocok, tetapi snapshot SQLite belum ditemukan di IndexedDB.';
        else if(!stamp)offlineHint.textContent='Snapshot SQLite ditemukan ('+(bytes/1048576).toFixed(1)+' MB), tetapi waktu verifikasi terakhir tidak ditemukan atau sudah lebih dari 30 hari.';
        else offlineHint.textContent='Database lokal ditemukan ('+(bytes/1048576).toFixed(1)+' MB) dan cocok dengan akun ini. Verifikasi terakhir '+new Date(stamp).toLocaleString('id-ID')+'. Tekan tombol untuk membukanya.';
      }
    }catch(error){
      if(offlineHint)offlineHint.textContent='Pemeriksaan lokal gagal: '+(error.message||String(error))+'. Database tidak diubah.';
    }
  }
  window.v95RefreshOfflineEntry=refreshOfflineButton;
  refreshOfflineButton().catch(()=>{});

  // A cloud access RPC can fail before the normal UI is made ready.
  // Re-check the local eligibility button after that failure, including after
  // a fresh password sign-in that has just written the Supabase session.
  const v95BootSessionBeforeOfflineFallback=v95BootSession;
  v95BootSession=async function(session){
    try{return await v95BootSessionBeforeOfflineFallback(session)}
    catch(error){
      try{await refreshOfflineButton()}catch(_){}
      throw error;
    }
  };

  window.addEventListener('online',async()=>{
    if(!offlineMode||!v95Session)return;
    const session=await getLocalSession()||v95Session;
    try{
      await v95OriginalPersist();offlineMode=false;window.CDS_V95_OFFLINE_MODE=false;
      await v95BootSession(session);clearOfflinePaint();
      v95SetAuthStatus('Koneksi kembali. Supabase diverifikasi dan sinkronisasi cloud dilanjutkan.');
    }catch(error){
      offlineMode=true;window.CDS_V95_OFFLINE_MODE=true;
      if(!db){try{await openOffline(session)}catch(restoreError){v95SetAuthStatus('Belum dapat tersambung ke cloud: '+(error.message||error)+'. Cache lokal: '+(restoreError.message||restoreError),true)}}
      else paintOffline(Number(rows("SELECT COUNT(*) AS n FROM _v95_change_queue")[0]?.n||0));
    }
  });

  if('serviceWorker'in navigator&&location.protocol==='https:'){
    navigator.serviceWorker.register('./v95-offline-sw.js?v=20261229-lpd-sync-v63',{scope:'./'}).catch(e=>console.warn('V95 offline app shell:',e));
  }
})();
