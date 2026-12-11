/* CustomerStudio V95 — Trafik Kiriman V20.12.32
   DB LL includes all active AB2/AB3/AB4 assignments, starts ASIS from resolved
   Pecah Wilayah TOBE coordinates, and derives DB LL TOBE from Traffic TOBE switches.
   DB LL view pages 50 rows at a time; export and schedule aggregation retain all rows. */
(function installV95TrafficModule(){
  'use strict';
  if(window.__v95TrafficModuleInstalled)return;
  window.__v95TrafficModuleInstalled=true;
  window.__v95TrafficModuleVersion='20.12.32';
  const $=id=>document.getElementById(id);
  const esc=s=>typeof window.v95Esc==='function'?window.v95Esc(s):String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=s=>String(s??'').trim().toUpperCase().replace(/\s+/g,' ');
  const keyDistrict=s=>{
    let v=norm(s).replace(/^\d+\s*[-.]\s*/,'').replace(/^KEC(?:AMATAN)?\s+/,'').replace(/[.,]/g,' ').replace(/\s+/g,' ').trim();
    return v;
  };
  const mkId=()=>window.crypto?.randomUUID?crypto.randomUUID():('trf-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12));
  const ownerScope=()=>{try{return String((typeof v95Session!=='undefined'&&v95Session?.user?.id)||localStorage.getItem('cdsV95CacheOwner')||'local').trim();}catch(_){return 'local';}};
  const refId=(...parts)=>[ownerScope(),...parts].join('|');
  const nowIso=()=>new Date().toISOString();
  const fmt=n=>Number(n||0).toLocaleString('id-ID');
  const localRows=(sql,params=[])=>rows(sql,params);
  const trafficItemColumns=['id','plan_id','scenario','week_code','route_no','asp_code','da_code','da_name','district_list','customer_count','division_list','team_list','asp_candidates','asis_da','asis_route','asis_week','tobe_da','tobe_route','tobe_week','tobe_asp_code','locked','sort_no','notes','updated_at'];
  function cloneTrafficItem(x){const out={};for(const k of trafficItemColumns)out[k]=x?.[k]??null;return out;}
  function writeTrafficItem(x){
    const cols=trafficItemColumns;
    db.run(`INSERT OR REPLACE INTO traffic_plan_items(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,cols.map(k=>x?.[k]??null));
  }
  function shiftScopeKey(da,week){return `${String(da||'').trim()}|${normalizeWeek(week)}`;}
  function shiftScopeSet(rows){return new Set((rows||[]).map(x=>shiftScopeKey(x.da_code,x.week_code)));}
  function manualChangesInScopes(scopes,items=currentItems){
    return (items||[]).filter(x=>isManualRouteSwitchChange(x)&&scopes.has(shiftScopeKey(x.tobe_da||x.da_code,x.tobe_week||x.week_code)));
  }
  function createShiftHistoryRecord(kind,beforeRows,scopes,beforeChanges,stamp=nowIso()){
    const id=mkId();
    const snapshot={version:1,kind,rows:(beforeRows||[]).map(cloneTrafficItem),scopes:[...scopes],changes:(beforeChanges||[]).map(cloneTrafficItem)};
    const item={id,plan_id:currentPlanId,scenario:'SHIFT_HISTORY',week_code:'*',route_no:0,asp_code:'',da_code:'',da_name:kind==='AUTO'?'Pergeseran otomatis':'Pergeseran manual',district_list:'',customer_count:0,division_list:'',team_list:'',asp_candidates:JSON.stringify(snapshot),asis_da:'',asis_route:'',asis_week:'',tobe_da:'',tobe_route:'',tobe_week:'',tobe_asp_code:'',locked:0,sort_no:Math.max(0,...currentItems.map(x=>Number(x.sort_no)||0))+1,notes:`SHIFT_HISTORY|${kind}`,updated_at:stamp};
    writeTrafficItem(item);currentItems.push(item);return item;
  }
  function readShiftSnapshot(history){
    try{const x=JSON.parse(history?.asp_candidates||'{}');return x&&x.version===1?x:null;}catch(_){return null;}
  }
  function restoreShiftSnapshotInTransaction(history){
    const snap=readShiftSnapshot(history);if(!snap)throw new Error('Snapshot Undo tidak valid. Pergeseran tidak diubah.');
    const scopes=new Set(snap.scopes||[]);
    const existing=localRows("SELECT * FROM traffic_plan_items WHERE plan_id=? AND scenario='CHANGE'",[currentPlanId]);
    for(const x of existing){if(scopes.has(shiftScopeKey(x.tobe_da||x.da_code,x.tobe_week||x.week_code)))db.run('DELETE FROM traffic_plan_items WHERE id=?',[x.id]);}
    for(const x of (snap.rows||[]))writeTrafficItem(x);
    for(const x of (snap.changes||[]))writeTrafficItem(x);
    db.run('DELETE FROM traffic_plan_items WHERE id=?',[history.id]);
  }
  let currentPlanId='';
  let currentPlan=null;
  let currentItems=[];
  let currentDbllRows=[]; // Normalized customer-level source rows for the selected simulation.
  let currentDbllSourceFile='';
  let pendingExcelDbllRows=null;
  let pendingExcelDbllInfo=null;
  let currentRefs={aspTobe:[],areasTobe:[]};
  let isBusy=false;
  let activeTab='areaTobe';
  let dbllPage=0;
  const dbllPageSize=50;

  function ensurePecahStoreForTraffic(){
    if(!db)throw new Error('Database CustomerStudio belum siap.');
    // Prefer the canonical V95 schema initializer. It creates/upgrades the
    // DA-KEC store and adds asp_cover to older local SQLite databases.
    if(typeof window.v95EnsurePecahStore==='function'){
      window.v95EnsurePecahStore();
      return;
    }
    // Compatibility fallback for installations that only replaced this JS.
    const cols=localRows('PRAGMA table_info(pw_area_map)').map(x=>x.name);
    if(!cols.length)throw new Error('Tabel DA-KEC V95 belum tersedia. Buka modul Pecah Wilayah sekali, lalu muat ulang Trafik Kiriman.');
    if(!cols.includes('asp_cover'))db.run('ALTER TABLE pw_area_map ADD COLUMN asp_cover TEXT');
  }
  function ensureTrafficLocalTables(){
    if(!db)throw new Error('Database CustomerStudio belum siap.');
    ensurePecahStoreForTraffic();
    db.exec(`CREATE TABLE IF NOT EXISTS traffic_asp(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_area(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_area_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT,kemendagri TEXT);
      CREATE TABLE IF NOT EXISTS traffic_dbll_sample(id TEXT PRIMARY KEY,depo TEXT,customer_code TEXT,customer_label TEXT,district_label TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,route_tobe TEXT,week_asis TEXT,week_tobe TEXT);
      CREATE TABLE IF NOT EXISTS traffic_plan_dbll_source(plan_id TEXT PRIMARY KEY,source_file TEXT,rows_json TEXT NOT NULL,row_count INTEGER DEFAULT 0,imported_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_da_cover(id TEXT PRIMARY KEY,depo TEXT,divisi TEXT,da_label TEXT,da_code TEXT,district_label TEXT,district_key TEXT,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_plans(id TEXT PRIMARY KEY,depo TEXT,plan_name TEXT,period_label TEXT,source_mode TEXT DEFAULT 'DUAL',target_min_da INTEGER DEFAULT 3,target_max_da INTEGER DEFAULT 4,km_same_district REAL DEFAULT 5,km_different_district REAL DEFAULT 10,status TEXT DEFAULT 'DRAFT',created_at TEXT,updated_at TEXT,reference_signature TEXT);
      CREATE TABLE IF NOT EXISTS traffic_plan_items(id TEXT PRIMARY KEY,plan_id TEXT NOT NULL,scenario TEXT NOT NULL,week_code TEXT NOT NULL,route_no INTEGER NOT NULL,asp_code TEXT,da_code TEXT NOT NULL,da_name TEXT,district_list TEXT,customer_count INTEGER DEFAULT 0,division_list TEXT,team_list TEXT,asp_candidates TEXT,asis_da TEXT,asis_route TEXT,asis_week TEXT,tobe_da TEXT,tobe_route TEXT,tobe_week TEXT,tobe_asp_code TEXT,locked INTEGER DEFAULT 0,sort_no INTEGER DEFAULT 0,notes TEXT,updated_at TEXT);
      CREATE INDEX IF NOT EXISTS idx_traffic_asp_depo ON traffic_asp(depo,active,display_order);
      CREATE INDEX IF NOT EXISTS idx_traffic_area_lookup ON traffic_asp_area(depo,district_key,asp_code);
      CREATE INDEX IF NOT EXISTS idx_traffic_asp_tobe_depo ON traffic_asp_tobe(depo,active,display_order);
      CREATE INDEX IF NOT EXISTS idx_traffic_area_tobe_lookup ON traffic_asp_area_tobe(depo,district_key,asp_code);
      CREATE INDEX IF NOT EXISTS idx_traffic_dbll_lookup ON traffic_dbll_sample(depo,route_asis,week_asis,customer_code);
      CREATE INDEX IF NOT EXISTS idx_traffic_da_cover_lookup ON traffic_da_cover(depo,divisi,da_code,district_key);
      CREATE INDEX IF NOT EXISTS idx_traffic_plan_depo ON traffic_plans(depo,updated_at);
      CREATE INDEX IF NOT EXISTS idx_traffic_items_plan ON traffic_plan_items(plan_id,scenario,week_code,route_no,asp_code,sort_no);
      CREATE INDEX IF NOT EXISTS idx_traffic_items_da ON traffic_plan_items(plan_id,da_code,week_code,route_no);`);
    const areaTobeCols=localRows('PRAGMA table_info(traffic_asp_area_tobe)').map(x=>String(x.name));
    if(!areaTobeCols.includes('kemendagri'))db.run('ALTER TABLE traffic_asp_area_tobe ADD COLUMN kemendagri TEXT');
    const planCols=localRows('PRAGMA table_info(traffic_plans)').map(x=>x.name);
    if(!planCols.includes('reference_signature'))db.run('ALTER TABLE traffic_plans ADD COLUMN reference_signature TEXT');
  }
  function setStatus(msg,isError=false){const n=$('v95TrafficStatus');if(n){n.textContent=`V20.12.32 · ${msg||''}`;n.dataset.moduleVersion='20.12.32';n.style.color=isError?'var(--danger,#b42318)':'var(--muted)';}}
  function setBusy(flag,label){isBusy=!!flag;['v95TrafficBuild','v95TrafficExport','v95TrafficSave','v95TrafficDeletePlan','v95TrafficAutoShift','v95TrafficUndoShift','v95TrafficClearShifts'].forEach(id=>{const b=$(id);if(b)b.disabled=isBusy;});if(!isBusy){const hasShifts=currentItems.some(isManualRouteSwitchChange),hasHistory=currentItems.some(x=>x.scenario==='SHIFT_HISTORY');const undo=$('v95TrafficUndoShift'),clear=$('v95TrafficClearShifts'),auto=$('v95TrafficAutoShift');if(undo)undo.disabled=!(hasShifts||hasHistory);if(clear)clear.disabled=!(hasShifts||hasHistory);if(auto)auto.disabled=!(currentPlanId&&currentItems.some(x=>x.scenario==='TOBE'));const del=$('v95TrafficDeletePlan');if(del)del.disabled=!currentPlanId;}if(label)setStatus(label);}
  function setTab(name){
    activeTab=name;
    document.querySelectorAll('[data-v95-traffic-tab]').forEach(b=>b.classList.toggle('active',b.dataset.v95TrafficTab===name));
    document.querySelectorAll('[data-v95-traffic-panel]').forEach(p=>p.hidden=p.dataset.v95TrafficPanel!==name);
    if(name==='areaTobe')renderAreaTobe();
    if(name==='detail')renderDetail();
    if(name==='asis')renderSchedule('ASIS');
    if(name==='tobe')renderSchedule('TOBE');
    if(name==='changes')renderChanges();
    if(name==='dbll')renderDbll();
  }
  function depotOptions(){
    const fromAssignments=localRows("SELECT DISTINCT trim(depo) AS depo FROM assignments WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo").map(x=>x.depo);
    const fromRefs=[...localRows("SELECT DISTINCT trim(depo) AS depo FROM traffic_asp_tobe WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo"),...localRows("SELECT DISTINCT trim(depo) AS depo FROM traffic_asp WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo")].map(x=>x.depo);
    return [...new Set([...fromAssignments,...fromRefs,'2612-CLC','2613-PWK'])].filter(Boolean);
  }
  function fillDepots(){
    const el=$('v95TrafficDepot');if(!el)return;
    const old=el.value;
    el.innerHTML=depotOptions().map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');
    el.value=old&&[...el.options].some(x=>x.value===old)?old:(el.querySelector('option[value="2612-CLC"]')?'2612-CLC':el.options[0]?.value||'');
  }
  function currentDepot(){return String($('v95TrafficDepot')?.value||'').trim();}
  function referenceSignature(){
    ensurePecahStoreForTraffic();
    const depo=currentDepot();
    const read=(sql,params=[])=>{try{return localRows(sql,params);}catch(_){return [];}};
    const data={
      depo,
      aspTobe:read('SELECT asp_code,asp_name,nopol,vehicle_type,active,display_order FROM traffic_asp_tobe WHERE depo=? ORDER BY display_order,asp_code',[depo]),
      areaTobe:read('SELECT asp_code,district_key,podes,kemendagri,kine,distance_km FROM traffic_asp_area_tobe WHERE depo=? ORDER BY source_order,asp_code,district_key',[depo]),
      daKecTobe:read('SELECT id,divisi,team,kec1,kec2,da_asis,da_tobe,asp_cover,active FROM pw_area_map WHERE upper(trim(depo))=upper(trim(?)) ORDER BY id',[depo])
    };
    // Persist a compact deterministic digest of the active target-area and DA-KEC references.
    const raw=JSON.stringify(data);let h1=2166136261,h2=2246822519;
    for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);h1=Math.imul(h1^c,16777619);h2=Math.imul(h2^c,3266489917);}
    return `v3:${raw.length}:${(h1>>>0).toString(16)}:${(h2>>>0).toString(16)}`;
  }
  function refDirtyKey(depo=currentDepot()){return `v95TrafficRefsDirty:${ownerScope()}:${String(depo||'*').trim()}`;}
  function refsAreDirty(depo=currentDepot()){try{return localStorage.getItem(refDirtyKey(depo))==='1'||localStorage.getItem(refDirtyKey('*'))==='1';}catch(_){return false;}}
  function clearRefsDirty(depo=currentDepot()){try{localStorage.removeItem(refDirtyKey(depo));localStorage.removeItem(refDirtyKey('*'));}catch(_){}}
  function markRefsDirty(message='Referensi DA/ASP TOBE berubah. Bangun ulang simulasi sebelum menyimpan atau export.',depo=currentDepot()){
    const scope=String(depo||'*').trim();try{localStorage.setItem(refDirtyKey(scope),'1');}catch(_){}
    if(db&&$('v95TrafficModule')?.dataset.ready&&(!scope||scope==='*'||scope===currentDepot())){
      loadRefs();currentPlanId='';currentPlan=null;currentItems=[];currentDbllRows=[];currentDbllSourceFile='';dbllPage=0;loadPlans();renderAllTabsAndSummary();updateDbllSourceUi();setStatus(message);
    }
  }
  function planReferencesCurrent(plan){return !!(plan&&plan.reference_signature&&!refsAreDirty()&&plan.reference_signature===referenceSignature());}

  function periodDefault(){const d=new Date(),months=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];return `${months[d.getMonth()]} ${d.getFullYear()}`;}
  function normalizeWeek(v){const s=String(v||'').replace(/\s/g,'').replace(/[–—]/g,'-');if(['1-3','2-4','1-2-3-4'].includes(s))return s;return s;}
  function weekSlots(v){const w=normalizeWeek(v);if(w==='1-2-3-4')return ['1-3','2-4'];if(w==='1-3'||w==='2-4')return [w];return [];}
  function divTeamActiveSql(alias='a'){
    // Trafik scope: all active HP 1-6 assignments in these three divisions.
    return `upper(trim(COALESCE(${alias}.divisi,''))) IN ('AB2','AB3','AB4') AND CAST(trim(COALESCE(${alias}.hp,'')) AS INTEGER) BETWEEN 1 AND 6`;
  }
  function aggregateCustomerRows(records,bulk=false){
    const grouped=(kind)=>{
      const map=new Map(),daKey=kind==='ASIS'?'da_asis':'da_tobe',routeKey=kind==='ASIS'?'route_asis':'route_tobe',weekKey=kind==='ASIS'?'week_asis':'week_tobe';
      for(const r of records){
        const da=String(r[daKey]||'').trim(),route=String(r[routeKey]||'').trim(),week=normalizeWeek(r[weekKey]);
        if(!da||Number(route)<1||Number(route)>6||!week)continue;
        const district=String(r.district_label||'').trim(),key=[da,route,week,district].join('|');
        if(!map.has(key))map.set(key,{da_code:da,da_name:String(kind==='ASIS'?(r.da_name_asis||da):(r.da_name_tobe||da)),route_no:Number(route),week_code:week,district_label:district,divisiSet:new Set(),teamSet:new Set(),customers:new Set(),asp_cover:String(kind==='TOBE'?(r.asp_cover||''):'').trim()});
        const x=map.get(key);if(r.divisi)x.divisiSet.add(String(r.divisi));if(r.team)x.teamSet.add(String(r.team));if(r.customer_code)x.customers.add(String(r.customer_code));
        if(kind==='TOBE'&&r.asp_cover&&!x.asp_cover)x.asp_cover=String(r.asp_cover).trim();
      }
      return [...map.values()].map(x=>({da_code:x.da_code,da_name:x.da_name,route_no:x.route_no,week_code:x.week_code,district_label:x.district_label,divisi:[...x.divisiSet].join(','),team:[...x.teamSet].join(','),customer_count:x.customers.size,asp_cover:x.asp_cover}));
    };
    const changes=records.filter(r=>String(r.da_asis)!==String(r.da_tobe)||Number(r.route_asis)!==Number(r.route_tobe)||normalizeWeek(r.week_asis)!==normalizeWeek(r.week_tobe)).map(r=>({da_asis:r.da_asis,route_asis:r.route_asis,week_asis:r.week_asis,da_tobe:r.da_tobe,route_tobe:r.route_tobe,week_tobe:r.week_tobe,district_label:r.district_label,divisi:r.divisi,team:r.team,customer_count:1}));
    return {asis:grouped('ASIS'),tobe:grouped('TOBE'),changes,compareRows:records,bulk};
  }
  let trafficQueryIndexDb=null;
  function ensureTrafficQueryIndexes(){
    const target=db;if(!target)throw new Error('Database CustomerStudio belum siap.');
    if(trafficQueryIndexDb===target)return;
    // These are local SQLite indexes only. They support the live DB LL CTEs;
    // none of them is a TEMP data cache; simulation never reads detail-view cache tables.
    target.exec(`
      CREATE INDEX IF NOT EXISTS idx_assignments_traffic_source_expr
        ON assignments(trim(COALESCE(depo,'')),upper(trim(COALESCE(divisi,''))),CAST(trim(COALESCE(hp,'')) AS INTEGER),customer_code,assignment_id);
      CREATE INDEX IF NOT EXISTS idx_pw_records_latest_expr
        ON pw_records(module,customer_code,upper(trim(divisi)),id DESC);
      CREATE INDEX IF NOT EXISTS idx_pw_area_latest_expr
        ON pw_area_map(active,upper(trim(divisi)),upper(trim(team)),upper(trim(depo)),upper(trim(substr(kec2,instr(kec2,'-')+1))),id DESC);
      CREATE INDEX IF NOT EXISTS idx_sales_pw_da_expr ON sales(upper(trim(da_code)),display_order);
      CREATE INDEX IF NOT EXISTS idx_customers_customer_code_traffic ON customers(customer_code);
    `);
    if(db!==target)throw new Error('Database berubah saat indeks simulasi Trafik disiapkan. Ulangi simulasi.');
    trafficQueryIndexDb=target;
  }
  function ensureTrafficTempLookupsReady(){
    ensurePecahStoreForTraffic();
    // V20.6 deliberately avoids TEMP lookup/cache tables. The live query reads
    // source tables directly and is independent of the Pecah Wilayah detail UI.
    const requiredBase=['assignments','customers','sales','pw_records','pw_area_map','pw_area_adjustment_approval'];
    const existing=new Set(localRows("SELECT name FROM sqlite_master WHERE type='table'").map(x=>String(x.name)));
    const missing=requiredBase.filter(name=>!existing.has(name));
    if(missing.length)throw new Error(`Tabel sumber untuk simulasi Trafik belum tersedia (${missing.join(', ')}). Muat ulang database V95 sebelum mencoba lagi.`);
    ensureTrafficQueryIndexes();
  }
  async function queryTrafficDbllRows(depo,includeSpcBB=false,includeHGT=false){
    ensureTrafficTempLookupsReady();
    const routePlannerDivisions=includeHGT?"'AB2','AB3','AB4','SPC BB','HGT'":(includeSpcBB?"'AB2','AB3','AB4','SPC BB'":"'AB2','AB3','AB4'");
    const areaLookupEnabled=!!(typeof pwAreaDaLookupEnabled!=='undefined'&&pwAreaDaLookupEnabled);
    const targetExpr=`CASE
      WHEN NULLIF(trim(COALESCE(rkp.da_tobe,'')),'') IS NOT NULL THEN trim(rkp.da_tobe)
      WHEN m.id IS NOT NULL AND (${areaLookupEnabled?'1=1':"COALESCE(ap.approval_status,'')='ACC'"})
        THEN COALESCE(NULLIF(trim(m.da_tobe),''),a.da_code)
      ELSE a.da_code END`;
    // DB LL ASIS is anchored to Pecah Wilayah's resolved DA TOBE / RUTE TOBE / PEKAN TOBE.
    // Traffic TOBE starts from that baseline and is changed only by the Traffic schedule switches.
    return localRows(`WITH rkp_latest AS (
      SELECT r.*,upper(trim(r.divisi)) AS divkey
      FROM pw_records r
      JOIN (
        SELECT customer_code,upper(trim(divisi)) divkey,MAX(id) max_id
        FROM pw_records WHERE module='naikturun'
        GROUP BY customer_code,upper(trim(divisi))
      ) x ON x.max_id=r.id
    ), area_latest AS (
      SELECT m.*,
        upper(trim(m.divisi)) divkey,
        upper(trim(m.team)) teamkey,
        upper(trim(m.depo)) depokey,
        upper(trim(substr(m.kec2,instr(m.kec2,'-')+1))) keckey
      FROM pw_area_map m
      JOIN (
        SELECT MAX(id) max_id FROM pw_area_map WHERE active=1
        GROUP BY upper(trim(divisi)),upper(trim(team)),upper(trim(depo)),
          upper(trim(substr(kec2,instr(kec2,'-')+1)))
      ) x ON x.max_id=m.id
    ), resolved AS (
      SELECT a.assignment_id,a.customer_code,COALESCE(NULLIF(trim(c.customer_label),''),a.customer_label) customer_label,
        COALESCE(NULLIF(trim(a.alamat),''),c.alamat,'') alamat,
        COALESCE(NULLIF(trim(a.kecamatan),''),c.kecamatan,'') district_label,
        COALESCE(NULLIF(trim(a.kelurahan),''),c.kelurahan,'') kelurahan,
        COALESCE(NULLIF(trim(a.lk),''),c.lk,'') lk,
        COALESCE(NULLIF(trim(a.nuk),''),c.nuk,'') nuk,
        COALESCE(NULLIF(trim(a.hp),''),'') hp_original,COALESCE(NULLIF(trim(a.minggu),''),'') week_original,
        a.da_code da_original,COALESCE(NULLIF(trim(a.nama_da),''),'') da_name_original,
        a.urut,a.gps,a.hb,c.no_identitas,COALESCE(NULLIF(trim(a.status_customer),''),c.status_customer,'') status_customer,
        COALESCE(NULLIF(trim(a.tipe_rute),''),c.tipe_rute,'') tipe_rute,
        a.depo,a.area,a.team,COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(sdiv.divisi),''),'') divisi,
        ${targetExpr} resolved_da_tobe,
        COALESCE(NULLIF(trim(rkp.rute_tobe),''),a.hp) resolved_route_tobe,
        COALESCE(NULLIF(trim(rkp.pekan_tobe),''),a.minggu) resolved_week_tobe,
        COALESCE(m.asp_cover,'') asp_cover,
        CASE WHEN rkp.id IS NOT NULL THEN 'Naik Turun'
             WHEN m.id IS NOT NULL AND trim(COALESCE(m.da_tobe,''))<>trim(COALESCE(a.da_code,''))
               AND ${areaLookupEnabled?'1=1':"COALESCE(ap.approval_status,'')='ACC'"} THEN 'Perubahan Area'
             ELSE '' END sumber_proses
      FROM assignments a
      LEFT JOIN customers c ON c.customer_code=a.customer_code
      LEFT JOIN sales sdiv ON upper(trim(sdiv.da_code))=upper(trim(a.da_code))
      LEFT JOIN rkp_latest rkp ON rkp.customer_code=a.customer_code AND rkp.divkey=upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(sdiv.divisi),''),'')))
      LEFT JOIN area_latest m ON m.divkey=upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(sdiv.divisi),''),''))) AND m.teamkey=upper(trim(a.team))
        AND m.depokey=upper(trim(a.depo))
        AND m.keckey=upper(trim(substr(a.kecamatan,instr(a.kecamatan,'-')+1)))
      LEFT JOIN pw_area_adjustment_approval ap ON ap.assignment_id=a.assignment_id AND ap.map_id=m.id
        AND ap.customer_code=a.customer_code AND upper(trim(ap.divisi))=upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(sdiv.divisi),''),'')))
        AND trim(COALESCE(ap.da_tobe,''))=trim(COALESCE(m.da_tobe,''))
      WHERE trim(COALESCE(a.depo,''))=?
        AND upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(sdiv.divisi),''),''))) IN (${routePlannerDivisions})
        AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
    )
    SELECT r.assignment_id,r.customer_code,r.customer_label,r.alamat,r.district_label,r.kelurahan,r.lk,r.nuk,
      r.resolved_route_tobe rute_asis,r.resolved_week_tobe pekan_asis,r.resolved_da_tobe da_asis,
      COALESCE(NULLIF(trim(sa.nama_da),''),CASE WHEN trim(r.resolved_da_tobe)=trim(r.da_original) THEN r.da_name_original ELSE '' END) da_name_asis,
      CASE WHEN COALESCE(trim(sa.nama_da),'')<>'' THEN trim(r.resolved_da_tobe)||'-'||trim(sa.nama_da)
           ELSE trim(COALESCE(r.resolved_da_tobe,'')) END da_tobe_label,
      r.urut,r.gps,r.hb,r.no_identitas,r.status_customer,r.tipe_rute,r.depo,r.area,r.team,r.divisi,
      r.resolved_da_tobe da_tobe,r.resolved_route_tobe rute_tobe,r.resolved_week_tobe pekan_tobe,
      r.asp_cover,r.sumber_proses,
      r.resolved_da_tobe||'-'||COALESCE(NULLIF(trim(sa.nama_da),''),CASE WHEN trim(r.resolved_da_tobe)=trim(r.da_original) THEN r.da_name_original ELSE '' END,'') da_asis_label
    FROM resolved r
    LEFT JOIN sales sa ON upper(trim(sa.da_code))=upper(trim(r.resolved_da_tobe))
    ORDER BY CASE upper(trim(r.divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 9 END,
      r.team,r.resolved_da_tobe,CAST(trim(r.resolved_route_tobe) AS INTEGER),r.resolved_week_tobe,r.district_label,r.customer_code,r.assignment_id`,[depo]);
  }
  function excelHeaderKey(value){
    return String(value??'').replace(/^\uFEFF/,'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,'');
  }
  function excelCellText(value){
    if(value===null||value===undefined)return '';
    if(typeof value==='number'&&Number.isFinite(value))return String(value).replace(/\.0+$/,'');
    return String(value).trim().replace(/\.0$/,'');
  }
  function excelDaCode(value,fallback=''){
    const raw=excelCellText(value);
    const match=raw.match(/^(\d{3,})/);
    if(!match)return raw||fallback;
    return match[1].length===3?'221'+match[1]:match[1];
  }
  function excelRouteNo(value){
    const match=excelCellText(value).match(/\d+/);
    return match?Number(match[0]):0;
  }
  function excelWeekCode(value){
    let raw=excelCellText(value).toUpperCase().replace(/^PEKAN\s*/,'').replace(/^P\s*/,'');
    raw=raw.replace(/[–—−]/g,'-').replace(/\s+/g,'');
    const match=raw.match(/1-2-3-4|1-3|2-4/);
    return match?normalizeWeek(match[0]):normalizeWeek(raw);
  }
  function excelDaName(label,code){
    let value=excelCellText(label);
    if(code&&value.toUpperCase().startsWith(String(code).toUpperCase()))value=value.slice(String(code).length).replace(/^\s*[-–—·:]\s*/,'').trim();
    return value;
  }
  async function readExcelDbllSource(file){
    if(!file)throw new Error('Pilih workbook Excel terlebih dahulu.');
    if(!window.XLSX?.read||!window.XLSX?.utils?.sheet_to_json)throw new Error('Library Excel belum siap. Muat ulang halaman dan coba kembali.');
    const workbook=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});
    const sheetName=(workbook.SheetNames||[]).find(name=>excelHeaderKey(name)==='DBLL');
    if(!sheetName)throw new Error('Sheet DB LL tidak ditemukan. Aplikasi hanya membaca sheet bernama DB LL; sheet lainnya tidak digunakan.');
    const matrix=XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,defval:'',raw:false});
    const required=['CUSTOMER','NAMACUSTOMER','KECAMATAN','R','P','KDDA','DEPO','DIV','DATOBE','RTOBE','PTOBE'];
    let headerRow=-1,headerMap=null;
    for(let i=0;i<matrix.length;i++){
      const map=new Map();(matrix[i]||[]).forEach((value,index)=>{const key=excelHeaderKey(value);if(key&&!map.has(key))map.set(key,index);});
      if(required.every(key=>map.has(key))){headerRow=i;headerMap=map;break;}
    }
    if(headerRow<0)throw new Error('Header sheet DB LL tidak dikenali. Dibutuhkan kolom Customer, Nama Customer, Kecamatan, R, P, Kd DA, Depo, DIV, DA TOBE, R TOBE, dan P TOBE.');
    const at=key=>headerMap.has(key)?headerMap.get(key):-1;
    const cell=(row,key)=>{const index=at(key);return index>=0?excelCellText(row?.[index]):'';};
    const salesMap=new Map();
    try{for(const x of localRows('SELECT da_code,nama_da FROM sales'))salesMap.set(String(x.da_code||'').trim().toUpperCase(),String(x.nama_da||'').trim());}catch(_){}
    const aspCoverMap=new Map();
    try{
      const refs=localRows('SELECT depo,divisi,team,kec1,kec2,asp_cover,id FROM pw_area_map WHERE active=1 ORDER BY id');
      for(const x of refs){
        const district=keyDistrict(x.kec2||x.kec1);
        if(!district||!String(x.asp_cover||'').trim())continue;
        const key=[norm(x.depo),norm(x.divisi),norm(x.team),district].join('|');
        aspCoverMap.set(key,String(x.asp_cover).trim());
      }
    }catch(_){}
    const rows=[],depots=new Set(),divisions=new Set();let skippedDivision=0,skippedInvalid=0,sourceDataRows=0;
    for(let i=headerRow+1;i<matrix.length;i++){
      const row=matrix[i]||[];
      const code=cell(row,'CUSTOMER');
      if(!code)continue;
      sourceDataRows++;
      const divisi=cell(row,'DIV').toUpperCase();
      if(!['AB2','AB3','AB4'].includes(divisi)){skippedDivision++;continue;}
      const depo=cell(row,'DEPO'),district=cell(row,'KECAMATAN');
      const daLabel=cell(row,'DA'),daAsis=excelDaCode(cell(row,'KDDA'),excelDaCode(daLabel));
      const daTobe=excelDaCode(cell(row,'DATOBE'),daAsis);
      const routeAsis=excelRouteNo(cell(row,'R')),routeTobe=excelRouteNo(cell(row,'RTOBE'))||routeAsis;
      const weekAsis=excelWeekCode(cell(row,'P')),weekTobe=excelWeekCode(cell(row,'PTOBE'))||weekAsis;
      if(!depo||!district||!daAsis||routeAsis<1||routeAsis>6||routeTobe<1||routeTobe>6||!weekSlots(weekAsis).length||!weekSlots(weekTobe).length){skippedInvalid++;continue;}
      const daNameAsis=salesMap.get(daAsis.toUpperCase())||excelDaName(daLabel,daAsis)||daAsis;
      const tobeLabel=cell(row,'DATOBE');
      const daNameTobe=salesMap.get(daTobe.toUpperCase())||excelDaName(tobeLabel,daTobe)||(daTobe===daAsis?daNameAsis:daTobe);
      const aspCover=aspCoverMap.get([norm(depo),norm(divisi),norm(cell(row,'TEAM')),keyDistrict(district)].join('|'))||'';
      rows.push({
        assignment_id:null,customer_code:code,customer_label:cell(row,'NAMACUSTOMER')||code,
        alamat:cell(row,'ALAMAT'),district_label:district,kelurahan:cell(row,'KELURAHAN'),lk:cell(row,'LK'),nuk:cell(row,'NUK'),
        rute_asis:String(routeAsis),pekan_asis:weekAsis,da_asis:daAsis,da_name_asis:daNameAsis,da_asis_label:daAsis+(daNameAsis?'-'+daNameAsis:''),
        da_tobe:daTobe,rute_tobe:String(routeTobe),pekan_tobe:weekTobe,da_name_tobe:daNameTobe,da_tobe_label:daTobe+(daNameTobe?'-'+daNameTobe:''),
        urut:cell(row,'URUT'),gps:cell(row,'TITIKGPS'),gps_lat:null,gps_lon:null,hb:cell(row,'HB'),
        no_identitas:cell(row,'NOIDENTITAS'),status_customer:cell(row,'STATUSCUSTOMER'),tipe_rute:cell(row,'TIPERUTE'),
        depo,area:cell(row,'AREA'),team:cell(row,'TEAM'),divisi,asp_cover:aspCover,sumber_proses:''
      });
      depots.add(depo);divisions.add(divisi);
    }
    if(!rows.length)throw new Error('Sheet DB LL ditemukan, tetapi tidak ada baris customer valid untuk Divisi AB2/AB3/AB4 dan Rute 1–6. Periksa kolom DA/R/P dan Depo.');
    return {rows,fileName:file.name||'DB LL Excel',headerRow:headerRow+1,depots:[...depots].sort(),divisions:[...divisions].sort(),sourceDataRows,skippedDivision,skippedInvalid};
  }
  async function queryTrafficDetail(depo,excelRows=null){
    const dbllRows=excelRows?excelRows.filter(x=>norm(x.depo)===norm(depo)):await queryTrafficDbllRows(depo);
    if(!dbllRows.length)throw new Error(`Sumber DB LL tidak menghasilkan customer untuk ${depo} pada Rute 1–6.`);
    const records=dbllRows.map(d=>({
      customer_code:d.customer_code,customer_label:d.customer_label,district_label:d.district_label,
      divisi:d.divisi,team:d.team,da_asis:d.da_asis,da_tobe:d.da_tobe,
      route_asis:d.rute_asis,route_tobe:d.rute_tobe,week_asis:d.pekan_asis,week_tobe:d.pekan_tobe,
      asp_cover:d.asp_cover,da_name_asis:d.da_name_asis,da_name_tobe:d.da_name_tobe||d.da_tobe
    }));
    return {...aggregateCustomerRows(records,!!(typeof pwAreaDaLookupEnabled!=='undefined'&&pwAreaDaLookupEnabled)),dbllRows};
  }
  function dbllTobeDisplay(row,key){
    // TOBE is a complete coordinate set: unchanged fields inherit their ASIS values.
    if(key==='da')return row?.da_tobe_label||row?.da_tobe||row?.da_asis_label||row?.da_asis||'';
    if(key==='route')return row?.rute_tobe||row?.rute_asis||'';
    if(key==='week')return row?.pekan_tobe||row?.pekan_asis||'';
    return '';
  }
  function dbllStatus(row){
    const tags=[];
    if(String(row.da_asis||'').trim()!==String(row.da_tobe||'').trim())tags.push('PW');
    if(Number(row.rute_asis||0)!==Number(row.rute_tobe||0)||normalizeWeek(row.pekan_asis)!==normalizeWeek(row.pekan_tobe))tags.push('PR');
    return tags.join('+')||'Tetap';
  }
  function scheduleKeysFromDbll(rows,scenario){
    const keys=new Set();
    for(const r of rows||[]){
      const da=String(scenario==='ASIS'?r.da_asis:r.da_tobe||'').trim();
      const route=Number(scenario==='ASIS'?r.rute_asis:r.rute_tobe);
      const week=scenario==='ASIS'?r.pekan_asis:r.pekan_tobe;
      if(!da||route<1||route>6)continue;
      for(const w of weekSlots(week))keys.add([da,route,w].join('|'));
    }
    return keys;
  }
  function assertScheduleMatchesDbll(rows,groups,scenario){
    const expected=scheduleKeysFromDbll(rows,scenario);
    const actual=new Set((groups||[]).map(x=>[String(x.da_code),Number(x.route_no),x.week_code].join('|')));
    const missing=[...expected].filter(x=>!actual.has(x));
    const extra=[...actual].filter(x=>!expected.has(x));
    if(missing.length||extra.length){
      throw new Error(`Susunan ${scenario} tidak cocok dengan DB LL (kombinasi hilang ${missing.length}, tambahan ${extra.length}). Simulasi dihentikan agar jadwal tidak menampilkan rute yang berbeda dari DA/R/P per customer.`);
    }
    return expected.size;
  }
  function dbllChangeKey(da,route,week,district){return [String(da||''),String(route||''),normalizeWeek(week),keyDistrict(district)].join('|');}
  // PERUBAHAN is an audit of explicit drag/drop route switches only.
  // Legacy V12 CHANGE rows generated from automatic ASIS/TOBE comparisons
  // and ASP-only assignment differences are intentionally excluded.
  function isManualRouteSwitchChange(item){
    return !!(item&&item.scenario==='CHANGE'&&/Rute berubah \(switch manual\)/i.test(String(item.notes||'')));
  }
  function splitDistricts(value){return String(value||'').split(/,\s*/).map(x=>x.trim()).filter(Boolean);}
  function applyCurrentChangesToDbll(sourceRows,items=currentItems){
    const rows=(sourceRows||[]).map(x=>({...x}));
    const index=new Map();
    for(const c of (items||[]).filter(isManualRouteSwitchChange)){
      const districts=splitDistricts(c.district_list);
      for(const district of districts){
        const key=dbllChangeKey(c.asis_da,c.asis_route,c.asis_week,district);
        if(!index.has(key))index.set(key,[]);
        index.get(key).push(c);
      }
    }
    let conflicts=0;
    for(const row of rows){
      // Manual switch origin is the live TOBE slot immediately before the
      // drag, not necessarily the original ASIS slot (RKP/DA-KEC may already
      // have changed DA/R/P). Match DB LL on its pre-manual TOBE coordinates.
      const list=index.get(dbllChangeKey(row.da_tobe||row.da_asis,row.rute_tobe||row.rute_asis,row.pekan_tobe||row.pekan_asis,row.district_label))||[];
      if(!list.length)continue;
      let chosen=null;
      const sameOrigin=list.filter(c=>String(c.asis_da||'')===String(row.da_tobe||row.da_asis||'')&&
        String(c.asis_route||'')===String(row.rute_tobe||row.rute_asis||'')&&
        normalizeWeek(c.asis_week)===normalizeWeek(row.pekan_tobe||row.pekan_asis));
      if(sameOrigin.length===1)chosen=sameOrigin[0];
      if(!chosen){conflicts++;row._dbll_conflict=true;continue;}
      row.da_tobe=String(chosen.tobe_da||row.da_tobe||'');
      row.rute_tobe=String(chosen.tobe_route||row.rute_tobe||row.rute_asis||'');
      row.pekan_tobe=String(chosen.tobe_week||row.pekan_tobe||row.pekan_asis||'');
      row.asp_tobe_code=String(chosen.tobe_asp_code||'');
    }
    for(const row of rows)row.keterangan=dbllStatus(row);
    return {rows,conflicts};
  }
  function dbllToAoa(sourceRows,items=currentItems){
    const applied=applyCurrentChangesToDbll(sourceRows,items);
    const aoa=[['Customer','Nama Customer','Alamat','Kecamatan','Kelurahan','LK','NUK','R','P','DA','Kd DA','DEPO','AREA','TEAM','URUT','Titik GPS','HB','No. Identitas','Status Customer','Tipe Rute','DIV','DA TOBE','R TOBE','P TOBE','KETERANGAN']];
    for(const x of applied.rows){
      aoa.push([
        x.customer_code||'',x.customer_label||'',x.alamat||'',x.district_label||'',x.kelurahan||'',x.lk??'',x.nuk||'',
        x.rute_asis||'',x.pekan_asis||'',x.da_asis_label||x.da_asis||'',x.da_asis||'',x.depo||'',x.area||'',x.team||'',
        x.urut??'',x.gps||'',x.hb??'',x.no_identitas||'',x.status_customer||'',x.tipe_rute||'',x.divisi||'',
        dbllTobeDisplay(x,'da'),dbllTobeDisplay(x,'route'),dbllTobeDisplay(x,'week'),x.keterangan||'Tetap'
      ]);
    }
    return {aoa,rows:applied.rows,conflicts:applied.conflicts};
  }
  async function renderDbll(){
    const host=$('v95TrafficDbllTable');if(!host)return;
    try{
      host.innerHTML='<div class="empty">Memuat rincian customer dari sumber DB LL terpilih…</div>';
      if(!currentDbllRows.length){
        if(currentPlan?.source_mode==='EXCEL_DBLL')throw new Error('Data Excel DB LL untuk simulasi tersimpan tidak ditemukan. Bangun ulang simulasi dengan file Excel DB LL.');
        if($('v95TrafficDbllSource')?.value==='EXCEL_DBLL'){
          if(!pendingExcelDbllRows?.length)throw new Error('Import file Excel yang memiliki sheet DB LL terlebih dahulu.');
          currentDbllRows=pendingExcelDbllRows.filter(x=>norm(x.depo)===norm(currentDepot()));
        }else currentDbllRows=await queryTrafficDbllRows(currentDepot());
      }
      const useExcelSource=currentPlan?.source_mode==='EXCEL_DBLL'||(!currentPlan&&$('v95TrafficDbllSource')?.value==='EXCEL_DBLL');
      const sourceLabel=useExcelSource?'Import Excel · sheet DB LL':'Database CustomerStudio';
      const applied=applyCurrentChangesToDbll(currentDbllRows,currentItems);
      const list=applied.rows;
      const changed=list.filter(x=>x.keterangan!=='Tetap');
      const routeChanged=list.filter(x=>String(x.rute_asis)!==String(x.rute_tobe)||normalizeWeek(x.pekan_asis)!==normalizeWeek(x.pekan_tobe));
      const pageCount=Math.max(1,Math.ceil(list.length/dbllPageSize));
      dbllPage=Math.max(0,Math.min(dbllPage,pageCount-1));
      const start=dbllPage*dbllPageSize,shown=list.slice(start,start+dbllPageSize);
      const from=list.length?start+1:0,to=Math.min(start+dbllPageSize,list.length);
      host.innerHTML=`<div class="v95-traffic-workload"><span class="pill">${fmt(list.length)} customer DB LL · ${esc(sourceLabel)}</span><span class="pill">${fmt(changed.length)} berubah karena switch manual</span><span class="pill">${fmt(routeChanged.length)} berbeda rute/pekan dari baseline</span></div>${applied.conflicts?`<div class="notice">Ada ${fmt(applied.conflicts)} baris dengan mapping perubahan ganda yang belum dapat dipastikan. Baris tersebut mempertahankan nilai TOBE sumber.</div>`:''}<div class="v95-traffic-note">Kolom ASIS memakai Kd DA/R/P dari sumber yang dipilih. Kolom TOBE selalu menampilkan hasil TOBE; bagian yang tidak berubah mengikuti nilai ASIS. Switch manual berikutnya hanya mengubah skenario Trafik TOBE. Ditampilkan ${fmt(from)}–${fmt(to)} dari ${fmt(list.length)} customer; 50 baris per halaman. Export Excel tetap memuat seluruh customer.</div><div class="tablewrap"><table><thead><tr><th>Customer</th><th>Nama</th><th>Kecamatan</th><th>DA ASIS</th><th>R ASIS</th><th>P ASIS</th><th>DA TOBE</th><th>R TOBE</th><th>P TOBE</th><th>Keterangan</th></tr></thead><tbody>${shown.map(x=>`<tr><td>${esc(x.customer_code)}</td><td>${esc(x.customer_label)}</td><td>${esc(x.district_label)}</td><td>${esc(x.da_asis)}</td><td>${esc(x.rute_asis)}</td><td>${esc(x.pekan_asis)}</td><td>${esc(dbllTobeDisplay(x,'da'))}</td><td><b>${esc(dbllTobeDisplay(x,'route'))}</b></td><td>${esc(dbllTobeDisplay(x,'week'))}</td><td>${esc(x.keterangan)}</td></tr>`).join('')||'<tr><td colspan="10" class="empty">Tidak ada customer aktif AB2/AB3/AB4 pada depo ini.</td></tr>'}</tbody></table></div><div class="v95-traffic-dbll-pager"><span>Halaman ${fmt(dbllPage+1)} dari ${fmt(pageCount)} · ${fmt(from)}–${fmt(to)} / ${fmt(list.length)}</span><div><button type="button" data-v95-traffic-dbll-page="prev" ${dbllPage===0?'disabled':''}>‹ Sebelumnya</button><button type="button" data-v95-traffic-dbll-page="next" ${dbllPage>=pageCount-1?'disabled':''}>Berikutnya ›</button></div></div>`;
    }catch(e){host.innerHTML=`<div class="empty">DB LL gagal dimuat: ${esc(e.message||e)}</div>`;}
  }
  function scheduleDistrictsForDisplay(group){
    // Presentation-only district cap. Keep group.districts complete for ASP coverage scoring.
    // AB4 and OT teams show only the busiest district; BINTANG shows the top two.
    const isAb4=[...(group.divisionSet||[])].some(v=>/^AB4$/i.test(String(v).trim()));
    const isOt=[...(group.teamSet||[])].some(v=>/\bOT\b/i.test(String(v)));
    const isBintang=[...(group.teamSet||[])].some(v=>/\bBINTANG\b/i.test(String(v)));
    const limit=(isAb4||isOt)?1:(isBintang?2:Infinity);
    return Number.isFinite(limit)?group.districts.slice(0,limit):group.districts;
  }
  function groupRouteRows(raw,scenario,aspRows,planOptions,aspMetadata=[]){
    const grouped=new Map();
    for(const r of raw){
      const weeks=weekSlots(r.week_code);
      for(const w of weeks){
        const key=[r.da_code,r.route_no,w].join('|');
        if(!grouped.has(key))grouped.set(key,{scenario,da_code:String(r.da_code),da_name:String(r.da_name||r.da_code),route_no:Number(r.route_no),week_code:w,districtMap:new Map(),divisionSet:new Set(),teamSet:new Set(),customer_count:0,aspCoverSet:new Set()});
        const g=grouped.get(key),district=String(r.district_label||'').trim();
        if(scenario==='TOBE'&&String(r.asp_cover||'').trim())g.aspCoverSet.add(String(r.asp_cover).trim());
        const dkey=keyDistrict(district)||norm(district);
        if(dkey){const old=g.districtMap.get(dkey);if(old)old.count+=Number(r.customer_count||0);else g.districtMap.set(dkey,{label:district,key:dkey,count:Number(r.customer_count||0)});}
        g.customer_count+=Number(r.customer_count||0);
        if(r.divisi)String(r.divisi).split(',').map(x=>x.trim()).filter(Boolean).forEach(x=>g.divisionSet.add(x));if(r.team)String(r.team).split(',').map(x=>x.trim()).filter(Boolean).forEach(x=>g.teamSet.add(x));
      }
    }
    const out=[...grouped.values()];
    for(const g of out){
      g.asp_cover_conflict=g.aspCoverSet.size>1;
      g.asp_cover=g.aspCoverSet.size===1?[...g.aspCoverSet][0]:'';
      delete g.aspCoverSet;
    }
    assignAsp(out,aspRows,planOptions,scenario,aspMetadata);
    return out;
  }
  function assignAsp(groups,aspAreaRows,opts,scenario='ASIS',aspMetadata=[]){
    const load=new Map();
    const minTarget=Math.max(1,Number(opts?.min||3));
    const maxTarget=Math.max(minTarget,Number(opts?.max||4));
    const prepared=[];
    // Prepare all eligible ASP candidates before assignment. This reserves DA
    // with only one viable coverage option before balancing the flexible DA.
    for(const g of groups){
      const scores=new Map();
      for(const d of g.districtMap.values()){
        const byAsp=new Map();
        for(const a of aspAreaRows){
          if(a.district_key!==d.key)continue;
          const km=Number(a.distance_km||0);
          const prev=byAsp.get(a.asp_code);
          if(!prev||km<prev.km)byAsp.set(a.asp_code,{km,name:a.asp_name||a.asp_code});
        }
        for(const [code,area] of byAsp){
          const old=scores.get(code)||{score:0,kmWeighted:0,kmWeight:0,name:area.name,districts:0};
          // Weighted by active-customer count in each covered district.
          old.score+=Number(d.count||0);
          old.kmWeighted+=area.km*Number(d.count||0);
          old.kmWeight+=Number(d.count||0);
          old.districts+=1;
          scores.set(code,old);
        }
      }
      const candidates=[...scores.entries()].map(([code,v])=>({
        code,score:v.score,coverPct:g.customer_count?Math.min(1,v.score/g.customer_count):0,
        km:v.kmWeight?v.kmWeighted/v.kmWeight:999,name:v.name,districts:v.districts
      })).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.km-b.km||a.code.localeCompare(b.code));
      const forcedCode=scenario==='TOBE'?String(g.asp_cover||'').trim():'';
      const forcedMeta=forcedCode?aspMetadata.find(x=>x.asp_code===forcedCode):null;
      const best=candidates[0]?.score||0;
      // Keep alternatives only when their coverage is close to the best one.
      // This enables balancing without sending a DA to an unrelated ASP area.
      const viable=best?candidates.filter(x=>x.score>=best*0.85):[];
      prepared.push({g,candidates,viable,best,forcedCode,forcedMeta});
    }
    prepared.sort((a,b)=>a.viable.length-b.viable.length||b.g.customer_count-a.g.customer_count||a.g.route_no-b.g.route_no||a.g.da_code.localeCompare(b.g.da_code));
    for(const item of prepared){
      const {g,candidates,viable,best,forcedCode,forcedMeta}=item;
      const weekKey=`${g.week_code}|${g.route_no}`;
      const ranked=viable.slice().sort((a,b)=>{
        const la=load.get(`${a.code}|${weekKey}`)||0,lb=load.get(`${b.code}|${weekKey}`)||0;
        // Balance the number of DA per ASP/day first; use coverage and distance
        // as tie-breakers. Do not force an assignment when no coverage exists.
        return la-lb||b.score-a.score||a.km-b.km||a.code.localeCompare(b.code);
      });
      // If all viable candidates have reached the target maximum, continue to
      // balance among them rather than moving the DA outside its area coverage.
      const forcedCandidate=candidates.find(x=>x.code===forcedCode);
      const selected=forcedCode&&forcedMeta?{...(forcedCandidate||{code:forcedCode,score:0,coverPct:0,km:999,name:forcedMeta.asp_name||forcedCode,districts:0}),code:forcedCode,name:forcedMeta.asp_name||forcedCode}:(!forcedCode?ranked[0]||null:null);
      g.asp_candidates=candidates.map(x=>({...x,load:load.get(`${x.code}|${weekKey}`)||0,eligible:viable.some(v=>v.code===x.code)}));
      if(forcedCode&&!forcedMeta)g.asp_candidates.push({code:forcedCode,score:0,coverPct:0,km:0,name:forcedCode,eligible:false,forced_missing:true});
      g.asp_code=selected?.code||'';
      if(g.asp_code){const k=`${g.asp_code}|${weekKey}`;load.set(k,(load.get(k)||0)+1);}
      g.districts=[...g.districtMap.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'id'));
      g.division_list=[...g.divisionSet].sort().join(', ');
      g.team_list=[...g.teamSet].sort().join(', ');
      // Display cap only; never prune the complete district list used for ASP coverage.
      const districtsForSchedule=scheduleDistrictsForDisplay(g);
      g.district_list=districtsForSchedule.map(x=>x.label).join(', ');
      g.district_list_count=g.districts.length;
      g.district_display_count=districtsForSchedule.length;
      const notes=[];
      if(g.asp_cover_conflict)notes.push('ASP Cover pada kecamatan DA ini berbeda-beda; gunakan penetapan manual di jadwal atau samakan ASP Cover di DA-KEC.');
      if(forcedCode&&!forcedMeta)notes.push(`ASP Cover ${forcedCode} belum terdaftar pada Area ASP TOBE.`);
      else if(forcedCode&&forcedMeta){notes.push(`ASP Cover ${forcedCode} dari DA-KEC diprioritaskan.`);if(!forcedCandidate)notes.push(`Kecamatan belum tercatat pada referensi Area ASP TOBE ${forcedCode}; penetapan DA-KEC tetap diikuti.`);else if(forcedCandidate.score<g.customer_count)notes.push(`Cakupan Area ASP ${Math.round(forcedCandidate.coverPct*100)}% dari customer rute.`);}
      else if(!selected)notes.push('Tidak ditemukan ASP yang mencakup kecamatan rute ini.');
      else if(selected.score<g.customer_count)notes.push(`Cakupan ASP ${Math.round(selected.coverPct*100)}% dari customer rute.`);
      g.notes=notes.join(' ');
    }
    // Workload warning is calculated after every DA has been assigned so an
    // early row is not incorrectly marked below target before later rows land.
    for(const g of groups){
      if(!g.asp_code)continue;
      const weekKey=`${g.week_code}|${g.route_no}`;
      const total=load.get(`${g.asp_code}|${weekKey}`)||0;
      if(total>maxTarget)g.notes=[g.notes,`Beban ${total} DA melebihi target ${maxTarget}; kandidat area alternatif terbatas.`].filter(Boolean).join(' ');
      else if(total<minTarget)g.notes=[g.notes,`Beban ${total} DA masih di bawah target minimal ${minTarget}.`].filter(Boolean).join(' ');
    }
    // Keep deterministic display order after priority-based assignment.
    groups.sort((a,b)=>a.route_no-b.route_no||a.week_code.localeCompare(b.week_code)||a.asp_code.localeCompare(b.asp_code)||a.da_code.localeCompare(b.da_code));
  }

  function aspRefsFor(_scenario){return currentRefs.aspTobe;}
  function aspRef(code,scenario='TOBE'){return aspRefsFor(scenario).find(x=>x.asp_code===code)||localRows('SELECT * FROM traffic_asp_tobe WHERE depo=? AND asp_code=?',[currentDepot(),code])[0]||{};}
  function areaRows(scenario='ASIS'){const table=scenario==='TOBE'?'traffic_asp_area_tobe':'traffic_asp_area',meta=scenario==='TOBE'?'traffic_asp_tobe':'traffic_asp';return localRows(`SELECT a.*,COALESCE(m.asp_name,a.asp_code) asp_name FROM ${table} a LEFT JOIN ${meta} m ON m.depo=a.depo AND m.asp_code=a.asp_code WHERE a.depo=? ORDER BY a.source_order,a.asp_code,a.district_label`,[currentDepot()]);}
  function seedTobeRefsFromAsis(depo){
    // V20.12.21: Master ASP is now the authoritative source of ASP TOBE and cover.
    // Keep the legacy ASIS fallback only for installations that do not load the Master ASP module.
    if(window.__v95MasterAspInstalled)return;
    const hasRoster=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_tobe WHERE depo=?',[depo])[0]?.n||0);
    const hasArea=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||0);
    if(hasRoster||hasArea)return;
    const meta=localRows('SELECT * FROM traffic_asp WHERE depo=? AND active=1 ORDER BY display_order,asp_code',[depo]);
    const areas=localRows('SELECT * FROM traffic_asp_area WHERE depo=? ORDER BY source_order,asp_code,district_label',[depo]);
    const stamp=nowIso();
    for(const a of meta)db.run('INSERT OR IGNORE INTO traffic_asp_tobe(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE',a.asp_code),a.asp_code,a.asp_name,a.nopol,a.vehicle_type,depo,1,a.display_order,stamp]);
    if(!hasArea){let n=0;for(const a of areas)db.run('INSERT OR IGNORE INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE-AREA',a.asp_code,a.district_key,a.podes,n++),a.asp_code,depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km,a.source_order,stamp]);}
  }
  function loadRefs(){
    const depo=currentDepot();
    seedTobeRefsFromAsis(depo);
    currentRefs={aspTobe:localRows('SELECT * FROM traffic_asp_tobe WHERE depo=? AND active=1 ORDER BY display_order,asp_code',[depo]),areasTobe:areaRows('TOBE')};
    renderCounts();
  }
  function renderCounts(){
    const set=(id,value)=>{const el=$(id);if(el)el.textContent=fmt(value);};
    set('v95TrafficAspCount',currentRefs.aspTobe.length);
    set('v95TrafficAreaCount',currentRefs.areasTobe.length);
    set('v95TrafficCoverCount',0);
  }
  function kineForPlate(nopol){return String(nopol||'').toUpperCase().replace(/[^A-Z0-9]/g,'')+'KINE';}
  // Administrative district map for the selected depot. Geometry is loaded only
  // from the existing local Central Java GeoJSON assets and only for covered districts.
  let areaTobeAdminMap=null;
  let areaTobeAdminMapToken=0;
  const areaTobeGeoFileCache=new Map();
  const areaTobeMapPalette=['#2563eb','#16a34a','#e59a15','#9333ea','#0891b2','#e11d48','#0f766e','#7c3aed','#c2410c','#4f46e5'];

  function areaMapDistrictToken(value){
    return keyDistrict(value).replace(/[^A-Z0-9]/g,'');
  }
  function areaMapDigits(value){
    return String(value??'').replace(/\D/g,'');
  }
  function areaMapCountyCodeFromMaster(row){
    const raw=String(row?.county||'').trim();
    const pref=raw.match(/^(\d{2})\s*[-.]/);
    if(pref)return '33.'+pref[1];
    const code=areaMapDigits(row?.kemendagri);
    if(code.length>=6&&code.slice(0,2)==='33')return '33.'+code.slice(2,4);
    return '';
  }
  function areaMapMasterRows(){
    try{
      return localRows("SELECT province,county,district,kemendagri,podes FROM master_kecamatan WHERE COALESCE(TRIM(district),'')<>''");
    }catch(_){return [];}
  }
  function areaMapResolveDistrict(area,indexDistricts,masterByCode,masterByName){
    const token=areaMapDistrictToken(area.district_label||area.district_key);
    if(!token)return {error:'Nama kecamatan kosong'};
    const storedCode=areaMapDigits(area.kemendagri);
    let master=storedCode?masterByCode.get(storedCode):null;
    if(!master){
      let masterMatches=(masterByName.get(token)||[]).slice();
      const podes=areaMapDigits(area.podes);
      if(podes){
        const byPodes=masterMatches.filter(x=>areaMapDigits(x.podes)===podes);
        if(byPodes.length===1)masterMatches=byPodes;
      }
      if(masterMatches.length===1)master=masterMatches[0];
    }
    const districtCode=storedCode||areaMapDigits(master?.kemendagri);
    let candidates=indexDistricts.filter(x=>areaMapDistrictToken(x.key||x.name)===token);
    if(districtCode){
      const exact=candidates.filter(x=>areaMapDigits(x.district_code)===districtCode);
      if(exact.length===1)return {item:exact[0],master,token};
      const globalExact=indexDistricts.filter(x=>areaMapDigits(x.district_code)===districtCode);
      if(globalExact.length===1)return {item:globalExact[0],master,token};
    }
    const countyCode=areaMapCountyCodeFromMaster(master);
    if(countyCode){
      const inCounty=candidates.filter(x=>String(x.county_code||'').trim()===countyCode);
      if(inCounty.length===1)return {item:inCounty[0],master,token};
    }
    if(candidates.length===1)return {item:candidates[0],master,token};
    if(candidates.length>1)return {error:'Nama kecamatan memiliki lebih dari satu kandidat GeoJSON; kode Kemendagri belum cukup untuk memastikan lokasi.'};
    return {error:'Kecamatan tidak ditemukan pada indeks GeoJSON Jawa Tengah.'};
  }
  async function areaMapLoadGeoFile(fileName){
    if(areaTobeGeoFileCache.has(fileName))return areaTobeGeoFileCache.get(fileName);
    const promise=(async()=>{
      const api=window.v95JatengGeoApi;
      if(typeof api?.readJsonFromBases!=='function'||typeof api?.getBaseCandidates!=='function')
        throw new Error('Jembatan GeoJSON Jawa Tengah belum diekspos oleh aplikasi utama V95.');
      const bases=[api.getResolvedBaseUrl?.(),...api.getBaseCandidates()].filter(Boolean);
      const result=await api.readJsonFromBases(fileName,bases);
      const data=result.data;
      if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))
        throw new Error('File bukan GeoJSON FeatureCollection yang valid.');
      return data;
    })().catch(error=>{
      areaTobeGeoFileCache.delete(fileName);
      throw error;
    });
    areaTobeGeoFileCache.set(fileName,promise);
    return promise;
  }
  async function renderAreaTobeAdminMap(areas,metas){
    const host=$('v95TrafficAreaAdminMap');
    const info=$('v95TrafficAreaAdminMapInfo');
    const token=++areaTobeAdminMapToken;
    if(areaTobeAdminMap){try{areaTobeAdminMap.remove();}catch(_){}areaTobeAdminMap=null;}
    if(!host)return;
    if(!areas.length){
      host.innerHTML='<div class="v95-traffic-admin-map-empty">Belum ada kecamatan cover untuk Depo ini.</div>';
      if(info)info.textContent='Tambahkan kecamatan cover melalui Master ASP untuk menampilkan peta.';
      return;
    }
    if(typeof L==='undefined'||typeof L.map!=='function'){
      host.innerHTML='<div class="v95-traffic-admin-map-empty">Library peta Leaflet belum berhasil dimuat.</div>';
      if(info)info.textContent='Periksa pemuatan Leaflet, lalu muat ulang halaman.';
      return;
    }
    host.innerHTML='<div class="v95-traffic-admin-map-loading">Memuat batas administrasi kecamatan garapan Depo…</div>';
    if(info)info.textContent='Membaca indeks kecamatan dan GeoJSON lokal.';
    try{
      const geoApi=window.v95JatengGeoApi;
      if(typeof geoApi?.loadManifest!=='function'||typeof geoApi?.loadDistrictIndex!=='function')
        throw new Error('Layanan GeoJSON Jawa Tengah belum diekspos oleh aplikasi utama.');
      await geoApi.loadManifest();
      const loadedIndex=await geoApi.loadDistrictIndex();
      const indexDistricts=loadedIndex?.index?.districts||[];
      if(!indexDistricts.length)throw new Error('Indeks kecamatan GeoJSON kosong atau tidak valid.');

      const masters=areaMapMasterRows();
      const masterByCode=new Map(),masterByName=new Map();
      for(const m of masters){
        const code=areaMapDigits(m.kemendagri),name=areaMapDistrictToken(m.district);
        if(code)masterByCode.set(code,m);
        if(name){if(!masterByName.has(name))masterByName.set(name,[]);masterByName.get(name).push(m);}
      }
      const mapAspRows=metas.slice();
      for(const area of areas){
        if(!mapAspRows.some(x=>x.asp_code===area.asp_code))
          mapAspRows.push({asp_code:area.asp_code,asp_name:area.asp_name||area.asp_code});
      }
      const aspMeta=new Map(mapAspRows.map((m,i)=>[m.asp_code,{...m,color:areaTobeMapPalette[i%areaTobeMapPalette.length]}]));
      const resolved=[],unmatched=[];
      for(const area of areas){
        const match=areaMapResolveDistrict(area,indexDistricts,masterByCode,masterByName);
        if(!match.item){unmatched.push({name:area.district_label||area.district_key,reason:match.error||'Tidak dapat dipastikan'});continue;}
        resolved.push({area,item:match.item,token:match.token});
      }
      if(!resolved.length){
        if(token!==areaTobeAdminMapToken)return;
        host.innerHTML='<div class="v95-traffic-admin-map-empty">Tidak ada kecamatan yang dapat dicocokkan dengan GeoJSON.</div>';
        if(info)info.textContent=unmatched.slice(0,8).map(x=>x.name+': '+x.reason).join(' · ');
        return;
      }

      const files=[...new Set(resolved.map(x=>String(x.item.file||'')).filter(Boolean))];
      const fileData=new Map(),fileErrors=[];
      let cursor=0;
      const worker=async()=>{
        while(cursor<files.length){
          const fileName=files[cursor++];
          try{fileData.set(fileName,await areaMapLoadGeoFile(fileName));}
          catch(error){fileErrors.push(fileName+': '+String(error?.message||error));}
        }
      };
      await Promise.all(Array.from({length:Math.min(3,files.length)},()=>worker()));
      if(token!==areaTobeAdminMapToken||$('v95TrafficAreaAdminMap')!==host)return;

      const features=[];
      for(const record of resolved){
        const geo=fileData.get(record.item.file);
        if(!geo)continue;
        const wantedCode=areaMapDigits(record.item.district_code);
        const found=(geo.features||[]).find(feature=>{
          const props=feature.properties||{};
          const featureCode=areaMapDigits(props.kode_kec||props.KODE_KEC);
          if(wantedCode&&featureCode)return featureCode===wantedCode;
          const sameName=areaMapDistrictToken(props.wadmkc||props.WADMKC)===record.token;
          const sameCounty=String(props.kode_kk||props.KODE_KK||'').trim()===String(record.item.county_code||'').trim();
          return sameName&&sameCounty;
        });
        if(!found?.geometry){unmatched.push({name:record.area.district_label||record.item.name,reason:'Batas poligon tidak ditemukan pada file '+record.item.file});continue;}
        const asp=aspMeta.get(record.area.asp_code)||{asp_name:record.area.asp_code,color:'#64748b'};
        features.push({
          type:'Feature',
          geometry:found.geometry,
          properties:{
            ...(found.properties||{}),
            _trafficDistrict:String(record.item.name||record.area.district_label||''),
            _trafficPodes:String(record.area.podes||'0'),
            _trafficAspCode:String(record.area.asp_code||''),
            _trafficAspName:String(asp.asp_name||record.area.asp_code||''),
            _trafficAreaId:String(record.area.id||''),
            _trafficColor:asp.color,
            _trafficKm:Number(record.area.distance_km||0)
          }
        });
      }
      if(token!==areaTobeAdminMapToken||$('v95TrafficAreaAdminMap')!==host)return;
      if(!features.length){
        host.innerHTML='<div class="v95-traffic-admin-map-empty">GeoJSON berhasil dicari, tetapi tidak ada poligon kecamatan yang cocok.</div>';
        if(info)info.textContent=[...unmatched.slice(0,5).map(x=>x.name+': '+x.reason),...fileErrors.slice(0,2)].join(' · ');
        return;
      }

      host.innerHTML='';
      const map=L.map(host,{preferCanvas:true,scrollWheelZoom:false,zoomControl:true,attributionControl:false});
      areaTobeAdminMap=map;
      map.getContainer().style.background='#ffffff';
      map.getContainer().style.backgroundImage='none';
      const featureCollection={type:'FeatureCollection',features};
      const layer=L.geoJSON(featureCollection,{
        style:feature=>({
          color:'#ffffff',weight:1.6,opacity:1,
          fillColor:feature.properties?._trafficColor||'#64748b',
          fillOpacity:.58
        }),
        onEachFeature:(feature,polygon)=>{
          const p=feature.properties||{};
          const district=p._trafficDistrict||p.wadmkc||'Kecamatan';
          polygon.bindTooltip(esc(district),{
            permanent:true,direction:'center',className:'v95-traffic-admin-label',opacity:.96
          });
          const areaId=String(p._trafficAreaId||'');
          const currentAsp=String(p._trafficAspCode||'');
          const currentAspKnown=metas.some(m=>String(m.asp_code)===currentAsp);
          const aspOptions=metas.map(m=>'<option value="'+esc(m.asp_code)+'" '+(String(m.asp_code)===currentAsp?'selected':'')+'>'+esc(m.asp_name||m.asp_code)+'</option>').join('');
          const currentFallback=!currentAspKnown&&currentAsp?'<option value="'+esc(currentAsp)+'" selected>'+esc(p._trafficAspName||currentAsp)+' · tidak aktif</option>':'';
          polygon.bindPopup(
            '<div class="v95-traffic-map-popup">'+
            '<b class="v95-traffic-map-popup-title">'+esc(district)+'</b>'+
            '<div class="v95-traffic-map-popup-row"><span>ASP Cover</span><strong>'+esc(p._trafficAspName||p._trafficAspCode||'—')+'</strong></div>'+
            '<div class="v95-traffic-map-popup-row"><span>PODES</span><strong>'+esc(p._trafficPodes||'0')+'</strong></div>'+
            '<div class="v95-traffic-map-popup-row"><span>KM</span><strong>'+fmt(p._trafficKm)+'</strong></div>'+
            '<label class="v95-traffic-map-popup-label" for="v95TrafficMapAsp-'+esc(areaId)+'">Ubah ASP Cover</label>'+
            '<select id="v95TrafficMapAsp-'+esc(areaId)+'" data-v95-traffic-map-asp="'+esc(areaId)+'">'+currentFallback+aspOptions+'</select>'+
            '<small>Pilih ASP untuk menyimpan penugasan dan memperbarui tabel Area ASP TOBE serta DA-KEC.</small>'+
            '</div>',
            {minWidth:230,maxWidth:290}
          );
          polygon.on('mouseover',()=>polygon.setStyle({weight:2.7,fillOpacity:.82}));
          polygon.on('mouseout',()=>layer.resetStyle(polygon));
        }
      }).addTo(map);
      const bounds=layer.getBounds();
      if(bounds.isValid())map.fitBounds(bounds,{padding:[24,24],maxZoom:11});
      const usedCodes=[...new Set(features.map(x=>x.properties._trafficAspCode))];
      const usedMetas=mapAspRows.filter(x=>usedCodes.includes(x.asp_code));
      const Legend=L.control({position:'topright'});
      Legend.onAdd=()=>{
        const box=L.DomUtil.create('div','v95-traffic-admin-legend');
        box.innerHTML='<b>ASP Cover</b>'+usedMetas.map(m=>{
          const asp=aspMeta.get(m.asp_code);
          return '<div><i style="background:'+asp.color+'"></i><span>'+esc(m.asp_name||m.asp_code)+'</span></div>';
        }).join('');
        L.DomEvent.disableClickPropagation(box);
        return box;
      };
      Legend.addTo(map);
      map.on('popupopen',event=>{
        const popupEl=event.popup?.getElement();
        const select=popupEl?.querySelector('[data-v95-traffic-map-asp]');
        if(!select||select.dataset.bound==='1')return;
        select.dataset.bound='1';
        select.addEventListener('change',()=>{
          const areaId=select.dataset.v95TrafficMapAsp;
          const nextAsp=String(select.value||'').trim();
          if(!areaId||!nextAsp)return;
          select.disabled=true;
          moveAreaTobe(areaId,nextAsp).catch(error=>{
            setStatus(error?.message||String(error),true);
            renderAreaTobe();
          }).finally(()=>{
            if(select.isConnected)select.disabled=false;
          });
        });
      });
      const depot=currentDepot();
      if(info){
        const warning=unmatched.length?' · '+unmatched.length+' tidak termuat':'';
        const fileWarning=fileErrors.length?' · '+fileErrors.length+' file GeoJSON gagal dibaca':'';
        info.textContent='Depo '+depot+': '+features.length+' dari '+areas.length+' kecamatan ditampilkan · '+usedMetas.length+' ASP Cover'+warning+fileWarning+'. Hanya kecamatan garapan Depo ini yang ditampilkan.';
      }
      const boundsToFit=bounds;
      setTimeout(()=>{
        if(token!==areaTobeAdminMapToken||areaTobeAdminMap!==map)return;
        map.invalidateSize(true);
        if(boundsToFit.isValid())map.fitBounds(boundsToFit,{padding:[24,24],maxZoom:11});
      },180);
      if(unmatched.length)console.warn('[Trafik Kiriman] Kecamatan Area ASP tanpa poligon GeoJSON:',unmatched);
      if(fileErrors.length)console.warn('[Trafik Kiriman] File GeoJSON gagal dimuat:',fileErrors);
    }catch(error){
      if(token!==areaTobeAdminMapToken)return;
      host.innerHTML='<div class="v95-traffic-admin-map-empty">Peta administrasi belum dapat dimuat: '+esc(error?.message||error)+'</div>';
      if(info)info.textContent='Daftar ASP dan Kecamatan Cover tetap tersedia di bawah peta.';
      console.warn('[Trafik Kiriman] Peta Area ASP TOBE:',error);
    }
  }

  function renderAreaTobe(){
    const host=$('v95TrafficAreaTobeTable');if(!host)return;
    const metas=currentRefs.aspTobe,areas=currentRefs.areasTobe;
    const intro='<div class="v95-traffic-note v95-traffic-area-intro">Roster ASP dan Kecamatan Cover dikelola dari menu <b>Master ASP</b>. Penugasan ASP pada tabel Kecamatan Cover / Area ASP TOBE menjadi sumber utama untuk warna peta dan kolom ASP Cover pada DA-KEC & Perubahan Area.</div>';
    const rosterTable=metas.length
      ? '<table><thead><tr><th>ASP TOBE</th><th>Nama ASP</th><th>Depo</th><th>Nopol</th><th>Kendaraan</th><th>KINE</th><th>Jumlah Kecamatan</th><th>Status</th></tr></thead><tbody>'+
        metas.map(a=>'<tr><td><b>'+esc(a.asp_code)+'</b></td><td>'+esc(a.asp_name||'')+'</td><td>'+esc(a.depo||'')+'</td><td>'+esc(a.nopol||'')+'</td><td>'+esc(a.vehicle_type||'')+'</td><td><code>'+esc(kineForPlate(a.nopol))+'</code></td><td>'+fmt(areas.filter(x=>x.asp_code===a.asp_code).length)+'</td><td>TOBE</td></tr>').join('')+
        '</tbody></table>'
      : '<div class="empty">Belum ada roster ASP TOBE. Buka menu Master ASP untuk memulihkan atau mengimpor roster.</div>';
    const areaTable=areas.length
      ? '<table><thead><tr><th>ASP Cover</th><th>Kecamatan</th><th>PODES</th><th>KINE otomatis</th><th>KM</th></tr></thead><tbody>'+
        areas.map(a=>{
          const meta=metas.find(m=>m.asp_code===a.asp_code)||{};
          return '<tr><td><select data-v95-traffic-move-area="'+esc(a.id)+'">'+
            metas.map(m=>'<option value="'+esc(m.asp_code)+'" '+(m.asp_code===a.asp_code?'selected':'')+'>'+esc(m.asp_name||m.asp_code)+'</option>').join('')+
            '</select></td><td>'+esc(a.district_label)+'</td><td>'+esc(a.podes||'')+'</td><td><code>'+esc(kineForPlate(meta.nopol||''))+'</code></td><td>'+fmt(a.distance_km)+'</td></tr>';
        }).join('')+'</tbody></table>'
      : '<div class="empty">Belum ada kecamatan pada Area ASP TOBE. Kelola dan impor melalui menu Master ASP.</div>';
    host.innerHTML=
      intro+
      '<div class="v95-traffic-area-top-grid">'+
        '<section class="v95-traffic-area-section v95-traffic-area-roster">'+
          '<div class="v95-traffic-area-section-head"><b>Daftar ASP TOBE</b><span>'+metas.length+' ASP · Depo '+esc(currentDepot())+'</span></div>'+
          '<div class="v95-traffic-area-roster-scroll">'+rosterTable+'</div>'+
        '</section>'+
        '<section class="v95-traffic-area-section v95-traffic-area-map-section">'+
          '<div class="v95-traffic-admin-map-head"><div><b>Peta Administrasi Kecamatan</b><span id="v95TrafficAreaAdminMapDepot"></span></div><span class="pill">GeoJSON Jawa Tengah</span></div>'+
          '<div id="v95TrafficAreaAdminMap" class="v95-traffic-admin-map"><div class="v95-traffic-admin-map-loading">Menyiapkan peta administrasi…</div></div>'+
          '<div id="v95TrafficAreaAdminMapInfo" class="v95-traffic-admin-map-info">Klik kecamatan untuk melihat detail dan mengubah ASP Cover.</div>'+
        '</section>'+
      '</div>'+
      '<section class="v95-traffic-area-section v95-traffic-area-cover">'+
        '<div class="v95-traffic-area-section-head"><b>Kecamatan Cover / Area ASP TOBE</b><span>'+areas.length+' kecamatan</span></div>'+
        '<div class="v95-traffic-area-cover-scroll">'+areaTable+'</div>'+
      '</section>';
    const mapDepot=$('v95TrafficAreaAdminMapDepot');
    if(mapDepot)mapDepot.textContent='Depo '+currentDepot()+' · warna mengikuti ASP Cover';
    renderAreaTobeAdminMap(areas,metas);
  }
  function renderDetail(){
    const host=$('v95TrafficDetailTable');if(!host)return;
    const list=currentItems.filter(x=>x.scenario==='ASIS').sort((a,b)=>a.route_no-b.route_no||a.week_code.localeCompare(b.week_code)||a.asp_code.localeCompare(b.asp_code)||a.da_code.localeCompare(b.da_code));
    const loadMap=new Map();for(const x of list){const k=[x.asp_code,x.route_no,x.week_code].join('|');loadMap.set(k,(loadMap.get(k)||0)+1);}
    host.innerHTML=list.length?`<table><thead><tr><th>Rute / Pekan</th><th>DA</th><th>Divisi / Tim</th><th>Kecamatan</th><th>Customer Aktif</th><th>ASP rekomendasi / koreksi</th><th>Status beban</th><th>Catatan</th></tr></thead><tbody>${list.map(x=>{const same=loadMap.get([x.asp_code,x.route_no,x.week_code].join('|'))||0;const target=Number($('v95TrafficTargetMin')?.value||3),max=Number($('v95TrafficTargetMax')?.value||4);const state=same<target?'Kurang DA':same>max?'Melebihi target':'Sesuai target';const cands=JSON.parse(x.asp_candidates||'[]').filter(c=>c&&!c._trafficMeta);return `<tr><td><b>${x.route_no}.${esc(x.week_code)}</b></td><td>${esc(x.da_code)} · ${esc(x.da_name)}</td><td>${esc([x.division_list,x.team_list].filter(Boolean).join(' / '))}</td><td>${esc(x.district_list||'')}</td><td>${fmt(x.customer_count)}</td><td><select data-v95-traffic-asp-change="${esc(x.id)}" data-v95-traffic-scenario="ASIS"><option value="">Belum ditentukan</option>${currentRefs.aspTobe.map(a=>`<option value="${esc(a.asp_code)}" ${a.asp_code===x.asp_code?'selected':''}>${esc(a.asp_code)} · ${esc(a.asp_name)}</option>`).join('')}</select> ${cands.length>1?`<small class="hint">${cands.length} kandidat area</small>`:''}</td><td><span class="pill">${state}</span></td><td>${esc(x.notes||'—')}</td></tr>`}).join('')}</tbody></table>`:'<div class="empty">Belum ada detail rute. Isi Area ASP TOBE, lalu klik Bangun Simulasi.</div>';
  }
  function routeRows(scenario,week){
    return currentItems.filter(x=>x.scenario===scenario&&x.week_code===week&&x.route_no>=1&&x.route_no<=6);
  }
  function estimateKm(rowsForDay,sameKm,diffKm){
    const districts=[...new Set(rowsForDay.flatMap(x=>String(x.district_list||'').split(',').map(s=>keyDistrict(s)).filter(Boolean)))];
    return districts.length?Number(sameKm||5)+Math.max(0,districts.length-1)*Number(diffKm||10):0;
  }
  function renderChanges(){
    const host=$('v95TrafficChangesTable');if(!host)return;
    const list=currentItems.filter(isManualRouteSwitchChange).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));
    const routeRowsChanged=list.filter(x=>Number(x.asis_route)!==Number(x.tobe_route)||normalizeWeek(x.asis_week)!==normalizeWeek(x.tobe_week));
    const historyCount=currentItems.filter(x=>x.scenario==='SHIFT_HISTORY').length;
    const hasLegacy=list.length>0;
    const controls=`<div class="v95-traffic-actions v95-traffic-shift-tools"><button type="button" id="v95TrafficUndoShift" ${historyCount||hasLegacy?'':'disabled'}>↶ Undo pergeseran terakhir</button><button type="button" id="v95TrafficClearShifts" ${hasLegacy||historyCount?'':'disabled'}>Hapus semua pergeseran</button><span class="hint">Riwayat tersimpan: ${fmt(historyCount)} aksi · Switch manual: ${fmt(list.length)} slot</span></div>`;
    host.innerHTML=`${controls}${list.length?`<div class="v95-traffic-workload"><span class="pill">${fmt(list.length)} slot switch manual</span><span class="pill">${fmt(routeRowsChanged.length)} slot berpindah rute/pekan</span></div><div class="v95-traffic-note">Daftar ini hanya mencatat switch yang dilakukan melalui drag/drop atau tombol Pergeseran Otomatis pada TRAFIK TOBE. Undo membatalkan aksi terakhir. Hapus semua pergeseran mengembalikan jadwal TOBE ke kondisi sebelum seluruh switch manual/otomatis; baseline ASIS dari Pecah Wilayah tidak berubah.</div><div class="tablewrap"><table><thead><tr><th>DA</th><th>Kecamatan</th><th>Rute sebelum</th><th>ASP sebelum</th><th>Rute sesudah</th><th>ASP sesudah</th><th>Customer</th><th>Keterangan</th></tr></thead><tbody>${list.map(x=>`<tr><td><b>${esc(x.da_code||x.asis_da)}</b></td><td>${esc(x.district_list)}</td><td>${esc(x.asis_route)}.${esc(x.asis_week)}</td><td>${esc(x.asp_code||'—')}</td><td><b>${esc(x.tobe_route)}.${esc(x.tobe_week)}</b></td><td>${esc(x.tobe_asp_code||'—')}</td><td>${fmt(x.customer_count)}</td><td>${esc(x.notes||'Switch manual')}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Belum ada pergeseran. Gunakan tombol Pergeseran Otomatis atau drag jadwal DA pada TRAFIK TOBE.</div>'}`;
  }



  function loadPlans(){
    const el=$('v95TrafficPlanSelect');if(!el)return [];
    const list=localRows('SELECT id,plan_name,period_label,created_at,updated_at,reference_signature FROM traffic_plans WHERE depo=? ORDER BY COALESCE(updated_at,created_at) DESC,created_at DESC',[currentDepot()]);
    el.innerHTML='<option value="">Pilih simulasi tersimpan…</option>'+list.map(x=>`<option value="${esc(x.id)}">${esc(x.plan_name||'Trafik')} · ${esc(x.period_label||'')}</option>`).join('');
    if(currentPlanId)el.value=currentPlanId;
    const del=$('v95TrafficDeletePlan');if(del)del.disabled=!currentPlanId||!list.some(x=>String(x.id)===String(currentPlanId));
    return list;
  }
  function restorePlanForCurrentDepot(){
    const saved=currentPlanId?localRows('SELECT id,reference_signature FROM traffic_plans WHERE id=? AND depo=?',[currentPlanId,currentDepot()])[0]:null;
    const list=loadPlans();
    const candidates=saved?[saved,...list.filter(x=>x.id!==saved.id)]:list;
    const fresh=candidates.find(x=>planReferencesCurrent(x));
    if(fresh){loadPlan(fresh.id);return true;}
    if(candidates.length){currentPlanId='';currentPlan=null;currentItems=[];currentDbllRows=[];currentDbllSourceFile='';renderAllTabsAndSummary();updateDbllSourceUi();setStatus('Simulasi tersimpan memakai referensi DA/ASP yang berbeda atau versi lama. Bangun ulang simulasi agar mengikuti kondisi DA-KEC dan Area ASP TOBE terbaru.');}
    return false;
  }

  function loadPlan(id){
    const p=localRows('SELECT * FROM traffic_plans WHERE id=?',[id])[0];if(!p)throw new Error('Simulasi tidak ditemukan.');
    currentPlan=p;currentPlanId=id;const deletePlanButton=$('v95TrafficDeletePlan');if(deletePlanButton)deletePlanButton.disabled=false;currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[id]);currentDbllRows=[];currentDbllSourceFile='';
    if(p.source_mode==='EXCEL_DBLL'){
      const savedSource=localRows('SELECT source_file,rows_json FROM traffic_plan_dbll_source WHERE plan_id=? LIMIT 1',[id])[0];
      if(savedSource){try{currentDbllRows=JSON.parse(savedSource.rows_json||'[]');currentDbllSourceFile=String(savedSource.source_file||'');}catch(e){currentDbllRows=[];console.warn('Data DB LL Excel tersimpan tidak dapat dibaca:',e.message||e);}}
    }
    dbllPage=0;
    $('v95TrafficPlanName').value=p.plan_name||'';$('v95TrafficPeriod').value=p.period_label||'';$('v95TrafficTargetMin').value=p.target_min_da||3;$('v95TrafficTargetMax').value=p.target_max_da||4;$('v95TrafficKmSame').value=p.km_same_district||5;$('v95TrafficKmDifferent').value=p.km_different_district||10;
    if($('v95TrafficDbllSource'))$('v95TrafficDbllSource').value=p.source_mode==='EXCEL_DBLL'?'EXCEL_DBLL':'LIVE';updateDbllSourceUi();
    renderAllTabs();if(activeTab==='dbll')renderDbll();setStatus(planReferencesCurrent(p)?`Simulasi ${p.plan_name} berhasil dimuat · ${fmt(currentItems.length)} baris detail.`:`Simulasi ${p.plan_name} adalah arsip dengan referensi lama. Untuk jadwal terbaru, bangun ulang simulasi sebelum simpan/export.`);
  }
  async function deleteCurrentPlan(){
    if(!db)throw new Error('Database CustomerStudio belum siap.');
    const selected=String($('v95TrafficPlanSelect')?.value||currentPlanId||'').trim();
    if(!selected)throw new Error('Pilih simulasi Trafik tersimpan yang akan dihapus.');
    const plan=localRows('SELECT id,depo,plan_name,period_label FROM traffic_plans WHERE id=? AND depo=?',[selected,currentDepot()])[0];
    if(!plan)throw new Error('Simulasi tidak ditemukan pada depo yang sedang dipilih.');
    const count=Number(localRows('SELECT COUNT(*) n FROM traffic_plan_items WHERE plan_id=?',[selected])[0]?.n||0);
    if(!confirm(`Hapus simulasi Trafik tersimpan ini?\n\n${plan.plan_name||'Trafik'} · ${plan.depo} · ${plan.period_label||''}\n${fmt(count)} baris detail akan dihapus.\n\nSimulasi lain, Area ASP, DA-KEC, Customer, dan Master Sales tidak akan dihapus.`))return false;
    db.run('BEGIN');
    try{
      db.run('DELETE FROM traffic_plan_items WHERE plan_id=?',[selected]);
      db.run('DELETE FROM traffic_plan_dbll_source WHERE plan_id=?',[selected]);
      db.run('DELETE FROM traffic_plans WHERE id=? AND depo=?',[selected,currentDepot()]);
      const left=Number(localRows('SELECT COUNT(*) n FROM traffic_plans WHERE id=? AND depo=?',[selected,currentDepot()])[0]?.n||0);
      if(left)throw new Error('Simulasi gagal dihapus dari database aktif.');
      db.run('COMMIT');
    }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
    await persist();
    if(String(currentPlanId)===selected){currentPlanId='';currentPlan=null;currentItems=[];currentDbllRows=[];currentDbllSourceFile='';dbllPage=0;}
    if($('v95TrafficPlanSelect'))$('v95TrafficPlanSelect').value='';
    loadPlans();renderAllTabsAndSummary();
    setStatus(`Simulasi ${plan.plan_name||'Trafik'} pada ${plan.depo} berhasil dihapus. Simulasi lain dan referensi tetap tersimpan.`);
    return true;
  }

  function updateSummary(){
    const host=$('v95TrafficSummary');if(!host)return;
    const asis=currentItems.filter(x=>x.scenario==='ASIS'),tobe=currentItems.filter(x=>x.scenario==='TOBE'),changes=currentItems.filter(isManualRouteSwitchChange);
    host.innerHTML=`<div class="v95-traffic-kpi"><div><b>${fmt(currentRefs.aspTobe.length)}</b><small>ASP TOBE</small></div><div><b>${fmt(new Set(asis.map(x=>x.da_code)).size)}</b><small>DA ASIS</small></div><div><b>${fmt(asis.reduce((a,x)=>a+x.customer_count,0))}</b><small>Customer Aktif</small></div><div><b>${fmt(tobe.length)}</b><small>Kelompok Rute TOBE</small></div><div><b>${fmt(changes.length)}</b><small>Perubahan</small></div></div>`;
  }
  function storePlanRows(planId,groups,changes,aspRefs,options){
    const stamp=nowIso(),all=[];
    const toStored=(g,scenario,aspField)=>({id:mkId(),plan_id:planId,scenario,week_code:g.week_code,route_no:g.route_no,asp_code:g.asp_code||'',da_code:g.da_code,da_name:g.da_name,district_list:g.district_list,customer_count:g.customer_count,division_list:g.division_list,team_list:g.team_list,asp_candidates:JSON.stringify([...(g.asp_candidates||[]),{_trafficMeta:true,fullDistricts:(g.districts||[]).map(d=>d.label).filter(Boolean)}]),asis_da:scenario==='ASIS'?g.da_code:'',asis_route:scenario==='ASIS'?String(g.route_no):'',asis_week:scenario==='ASIS'?g.week_code:'',tobe_da:scenario==='TOBE'?g.da_code:'',tobe_route:scenario==='TOBE'?String(g.route_no):'',tobe_week:scenario==='TOBE'?g.week_code:'',tobe_asp_code:scenario==='CHANGE'?g.tobe_asp_code:'',locked:0,sort_no:all.length+1,notes:g.notes||'',updated_at:stamp});
    for(const g of groups.asis)all.push(toStored(g,'ASIS','asp_code'));
    for(const g of groups.tobe)all.push(toStored(g,'TOBE','tobe_asp_code'));
    for(const g of changes){all.push({id:mkId(),plan_id:planId,scenario:'CHANGE',week_code:weekSlots(g.week_asis)[0]||g.week_asis,route_no:Number(g.route_asis)||1,asp_code:g.asp_code||'',da_code:g.da_asis,da_name:g.da_asis,district_list:g.district_list,customer_count:g.customer_count,division_list:'',team_list:'',asp_candidates:'[]',asis_da:g.da_asis,asis_route:g.route_asis,asis_week:g.week_asis,tobe_da:g.da_tobe,tobe_route:g.route_tobe,tobe_week:g.week_tobe,tobe_asp_code:g.tobe_asp_code||'',locked:0,sort_no:all.length+1,notes:g.reason||'',updated_at:stamp});}
    db.run('BEGIN');
    try{
      db.run('INSERT INTO traffic_plans(id,depo,plan_name,period_label,source_mode,target_min_da,target_max_da,km_same_district,km_different_district,status,created_at,updated_at,reference_signature) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[
        planId,currentDepot(),options.name,options.period,options.sourceMode||'LIVE',options.min,options.max,options.sameKm,options.diffKm,'DRAFT',stamp,stamp,options.referenceSignature||referenceSignature()]);
      for(const x of all)db.run(`INSERT INTO traffic_plan_items(id,plan_id,scenario,week_code,route_no,asp_code,da_code,da_name,district_list,customer_count,division_list,team_list,asp_candidates,asis_da,asis_route,asis_week,tobe_da,tobe_route,tobe_week,tobe_asp_code,locked,sort_no,notes,updated_at)
        VALUES(${Array(24).fill('?').join(',')})`,[
          x.id,x.plan_id,x.scenario,x.week_code,x.route_no,x.asp_code,x.da_code,x.da_name,x.district_list,x.customer_count,x.division_list,x.team_list,x.asp_candidates,x.asis_da,x.asis_route,x.asis_week,x.tobe_da,x.tobe_route,x.tobe_week,x.tobe_asp_code,x.locked,x.sort_no,x.notes,x.updated_at]);
      if(options.sourceMode==='EXCEL_DBLL'){
        const sourceRows=Array.isArray(options.dbllRows)?options.dbllRows:[];
        if(!sourceRows.length)throw new Error('Sumber Excel DB LL kosong. Tidak ada data customer yang dapat disimpan bersama simulasi.');
        db.run('INSERT OR REPLACE INTO traffic_plan_dbll_source(plan_id,source_file,rows_json,row_count,imported_at) VALUES(?,?,?,?,?)',[planId,String(options.sourceFile||'DB LL Excel'),JSON.stringify(sourceRows),sourceRows.length,stamp]);
      }else db.run('DELETE FROM traffic_plan_dbll_source WHERE plan_id=?',[planId]);
      db.run('COMMIT');
    }catch(e){db.run('ROLLBACK');throw e;}
    return all;
  }
  async function addAspTobe(){
    const code=String($('v95TrafficNewAspCode')?.value||'').trim().toUpperCase(),name=String($('v95TrafficNewAspName')?.value||'').trim(),plate=String($('v95TrafficNewAspPlate')?.value||'').trim(),vehicle=String($('v95TrafficNewAspVehicle')?.value||'').trim(),depo=currentDepot();
    if(!/^ASP\s*\d+$/i.test(code))throw new Error('Kode ASP TOBE gunakan format ASP6, ASP7, dan seterusnya.');
    if(!name)throw new Error('Nama ASP wajib diisi.');
    const exists=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_tobe WHERE depo=? AND upper(trim(asp_code))=upper(trim(?))',[depo,code])[0]?.n||0);if(exists)throw new Error(`Kode ${code} sudah ada pada Area ASP TOBE.`);
    const order=Number(localRows('SELECT COALESCE(MAX(display_order),0)+1 n FROM traffic_asp_tobe WHERE depo=?',[depo])[0]?.n||1),stamp=nowIso();
    db.run('INSERT INTO traffic_asp_tobe(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE',code),code,name,plate,vehicle,depo,1,order,stamp]);
    await persist();loadRefs();renderAreaTobe();markRefsDirty(`ASP TOBE ${code} berhasil ditambahkan. Tambahkan kecamatan cover-nya atau pilih pada kolom ASP Cover di DA-KEC, lalu bangun ulang simulasi.`,depo);
  }
  async function addAreaTobe(){
    const depo=currentDepot(),asp=String($('v95TrafficAreaAspTobe')?.value||'').trim(),district=String($('v95TrafficAreaDistrictTobe')?.value||'').trim(),podes=String($('v95TrafficAreaPodesTobe')?.value||'').trim(),km=Number($('v95TrafficAreaKmTobe')?.value||0);
    if(!asp||!district)throw new Error('Pilih ASP TOBE dan isi kecamatan.');
    const meta=aspRef(asp,'TOBE');if(!meta?.nopol)throw new Error('Nopol ASP belum diisi di Master ASP.');
    const kine=kineForPlate(meta.nopol);
    const key=keyDistrict(district),exists=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=? AND district_key=?',[depo,key])[0]?.n||0);if(exists)throw new Error(`Kecamatan ${district} sudah tercatat pada Area ASP TOBE. Edit cover yang sudah ada melalui Master ASP.`);
    const n=Number(localRows('SELECT COALESCE(MAX(source_order),0)+1 n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||1);
    db.run('INSERT INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE-AREA',asp,key,n),asp,depo,district,key,podes,kine,km,n,nowIso()]);
    window.v95SyncTrafficAspCoverToDaKec?.(depo);
    await persist();loadRefs();renderAreaTobe();markRefsDirty(`Area kecamatan ${district} ditambahkan ke ${asp} TOBE. DA-KEC ASP Cover ikut disamakan. Bangun ulang simulasi untuk menerapkan perubahan.`,depo);
  }
  async function moveAreaTobe(id,aspCode){
    const depo=currentDepot(),row=localRows('SELECT * FROM traffic_asp_area_tobe WHERE id=? AND depo=?',[id,depo])[0];
    if(!row)throw new Error('Baris Area ASP TOBE tidak ditemukan.');
    const target=aspRefsFor('TOBE').find(x=>x.asp_code===aspCode);if(!target)throw new Error('ASP TOBE tujuan belum terdaftar.');
    const exists=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=? AND district_key=? AND id<>?',[depo,row.district_key,id])[0]?.n||0);
    if(exists)throw new Error(`Kecamatan ${row.district_label} sudah ada pada ${aspCode}.`);
    db.run('UPDATE traffic_asp_area_tobe SET asp_code=?,kine=?,updated_at=? WHERE id=? AND depo=?',[aspCode,kineForPlate(target.nopol),nowIso(),id,depo]);
    window.v95SyncTrafficAspCoverToDaKec?.(depo);
    await persist();loadRefs();renderAreaTobe();markRefsDirty(`Area ${row.district_label} dipindahkan dari ${row.asp_code} ke ${aspCode}. DA-KEC ASP Cover ikut disamakan. Bangun ulang simulasi untuk menerapkan perubahan.`,depo);
  }
  async function deleteAreaTobe(id){
    const depo=currentDepot();db.run('DELETE FROM traffic_asp_area_tobe WHERE id=? AND depo=?',[id,depo]);window.v95SyncTrafficAspCoverToDaKec?.(depo);await persist();loadRefs();renderAreaTobe();markRefsDirty('Area ASP TOBE dihapus; ASP Cover DA-KEC pada kecamatan ini dikosongkan. Bangun ulang simulasi untuk menerapkan perubahan.',depo);
  }
  async function buildSimulation(){
    if(!db)throw new Error('Buka database customer terlebih dahulu.');
    ensureTrafficLocalTables();
    const depo=currentDepot();if(!depo)throw new Error('Pilih depo terlebih dahulu.');
    loadRefs();
    if(!currentRefs.aspTobe.length)throw new Error('Area ASP TOBE belum diisi. Tambahkan minimal satu ASP beserta nama supirnya.');
    if(!currentRefs.areasTobe.length)throw new Error('Area ASP TOBE belum memiliki kecamatan cover. Tambahkan kecamatan untuk setiap ASP sebelum membangun simulasi.');
    const sourceMode=$('v95TrafficDbllSource')?.value==='EXCEL_DBLL'?'EXCEL_DBLL':'LIVE';
    let excelRows=null,sourceFile='';
    if(sourceMode==='EXCEL_DBLL'){
      const available=pendingExcelDbllRows?.length?pendingExcelDbllRows:(currentPlan?.source_mode==='EXCEL_DBLL'&&currentDbllRows.length?currentDbllRows:null);
      if(!available)throw new Error('Pilih file Excel yang memiliki sheet DB LL terlebih dahulu.');
      excelRows=available.filter(x=>norm(x.depo)===norm(depo));
      if(!excelRows.length)throw new Error(`File DB LL tidak memiliki baris customer untuk Depo ${depo}. Pilih Depo yang tersedia pada file atau import workbook yang sesuai.`);
      sourceFile=pendingExcelDbllInfo?.fileName||currentDbllSourceFile||'DB LL Excel';
    }
    const options={name:String($('v95TrafficPlanName').value||`Trafik ${periodDefault()}`).trim(),period:String($('v95TrafficPeriod').value||periodDefault()).trim(),min:Number($('v95TrafficTargetMin').value||3),max:Number($('v95TrafficTargetMax').value||4),sameKm:Number($('v95TrafficKmSame').value||5),diffKm:Number($('v95TrafficKmDifferent').value||10),sourceMode,sourceFile};
    if(options.min<1||options.max<options.min)throw new Error('Target jumlah DA per ASP tidak valid.');
    setBusy(true,sourceMode==='EXCEL_DBLL'?'Membaca customer dari sheet DB LL Excel…':'Menyiapkan referensi Trafik dari CustomerStudio…');await new Promise(r=>setTimeout(r,40));
    try{
      const raw=await queryTrafficDetail(depo,excelRows);
      currentDbllRows=raw.dbllRows||[];currentDbllSourceFile=sourceMode==='EXCEL_DBLL'?sourceFile:'';dbllPage=0;
      if(!raw.asis.length)throw new Error(`Tidak ditemukan customer pada ${depo} dengan aturan Detail Pecah Wilayah (Rute 1–6).`);
      const areasTobe=currentRefs.areasTobe;
      setStatus(`Menyusun rute ASIS… ${fmt(raw.asis.length)} kombinasi DA/rute/kecamatan.`);await new Promise(r=>setTimeout(r,40));
      const asis=groupRouteRows(raw.asis,'ASIS',areasTobe,options,currentRefs.aspTobe);
      assertScheduleMatchesDbll(raw.dbllRows,asis,'ASIS');
      setStatus(`Menyusun rute TOBE… ${fmt(raw.tobe.length)} kombinasi DA/rute/kecamatan.`);await new Promise(r=>setTimeout(r,40));
      const tobe=groupRouteRows(raw.tobe,'TOBE',areasTobe,options,currentRefs.aspTobe);
      assertScheduleMatchesDbll(raw.dbllRows,tobe,'TOBE');
      // Initial simulation is a baseline, not a change event.
      // PERUBAHAN rows are created only by an explicit same-DA drag/drop switch on TRAFIK TOBE.
      const changes=[];
      const planId=mkId();
      options.dbllRows=raw.dbllRows||[];
      const stored=storePlanRows(planId,{asis,tobe},changes,currentRefs.aspTobe,options);
      await persist();clearRefsDirty();currentPlanId=planId;currentPlan=localRows('SELECT * FROM traffic_plans WHERE id=?',[planId])[0];currentItems=stored;
      renderAllTabsAndSummary();loadPlans();$('v95TrafficPlanSelect').value=planId;
      const routeChangedRows=(raw.dbllRows||[]).filter(r=>String(r.rute_asis)!==String(r.rute_tobe)||normalizeWeek(r.pekan_asis)!==normalizeWeek(r.pekan_tobe)).length;
      const daChangedRows=(raw.dbllRows||[]).filter(r=>String(r.da_asis)!==String(r.da_tobe)).length;
      const routeHint=routeChangedRows
        ?`${fmt(routeChangedRows)} customer memiliki R TOBE/P TOBE berbeda pada sumber ${sourceMode==='EXCEL_DBLL'?'Excel DB LL':'CustomerStudio'}. Ini ditampilkan di DB LL dan membentuk TRAFIK TOBE, tetapi belum menjadi catatan switch manual.`
        :'Belum ada perbedaan R/P pada sumber DB LL. Tab PERUBAHAN akan terisi hanya setelah kamu melakukan switch rute manual di TRAFIK TOBE.';
      setStatus(`Simulasi selesai dari ${sourceMode==='EXCEL_DBLL'?'Import Excel · sheet DB LL':'CustomerStudio'}: ${fmt(asis.length)} kelompok TRAFIK, ${fmt(tobe.length)} kelompok TRAFIK TOBE. DB LL: ${fmt(routeChangedRows)} customer memiliki R/P berbeda (PR), ${fmt(daChangedRows)} berubah DA (PW). PERUBAHAN manual: 0. ${routeHint}`);
      if(activeTab==='dbll')renderDbll();
      try{if(typeof v95ScheduleBackgroundSync==='function')v95ScheduleBackgroundSync(100,'traffic-plan-build');}catch(_){}
    }finally{setBusy(false);}
  }
  async function updateAsp(itemId,scenario,aspCode){
    const row=currentItems.find(x=>x.id===itemId);if(!row)return;
    const stamp=nowIso();
    db.run('UPDATE traffic_plan_items SET asp_code=?,locked=1,updated_at=? WHERE id=?',[aspCode,stamp,itemId]);
    row.asp_code=aspCode;row.locked=1;
    if(scenario==='ASIS'){
      const linked=currentItems.filter(x=>isManualRouteSwitchChange(x)&&x.asis_da===row.da_code&&Number(x.asis_route)===Number(row.route_no)&&weekSlots(x.asis_week).includes(row.week_code));
      for(const x of linked){db.run('UPDATE traffic_plan_items SET asp_code=?,updated_at=? WHERE id=?',[aspCode,stamp,x.id]);x.asp_code=aspCode;}
    }else if(scenario==='TOBE'){
      const linked=currentItems.filter(x=>isManualRouteSwitchChange(x)&&x.tobe_da===row.da_code&&Number(x.tobe_route)===Number(row.route_no)&&weekSlots(x.tobe_week).includes(row.week_code));
      for(const x of linked){db.run('UPDATE traffic_plan_items SET tobe_asp_code=?,updated_at=? WHERE id=?',[aspCode,stamp,x.id]);x.tobe_asp_code=aspCode;}
    }
    await persist();renderSchedule(scenario);renderDetail();renderChanges();setStatus(`ASP untuk ${row.da_code} diperbarui menjadi ${aspCode||'Belum ditetapkan'}.`);
  }
  function describeChangeItem(x,manualRoute=false){
    const reasons=[];
    if(String(x.asis_da)!==String(x.tobe_da))reasons.push(`DA berubah (${x.asis_da} → ${x.tobe_da})`);
    if(Number(x.asis_route)!==Number(x.tobe_route))reasons.push(manualRoute?'Rute berubah (switch manual)':'Rute berubah');
    const sameWeek=normalizeWeek(x.asis_week)===normalizeWeek(x.tobe_week);
    if(!sameWeek)reasons.push('Pekan berubah');
    if(String(x.asp_code||'')!==String(x.tobe_asp_code||''))reasons.push(`ASP berubah (${x.asp_code||'belum ditetapkan'} → ${x.tobe_asp_code||'belum ditetapkan'})`);
    return reasons.length?[sameWeek?'Pekan Sama':'Pekan Berubah',...reasons].join(' · '):'';
  }
  function persistChangeItem(x,stamp){
    x.notes=describeChangeItem(x,true);x.updated_at=stamp;
    db.run('UPDATE traffic_plan_items SET tobe_route=?,tobe_week=?,tobe_asp_code=?,notes=?,updated_at=? WHERE id=?',[
      String(x.tobe_route),String(x.tobe_week),String(x.tobe_asp_code||''),x.notes,stamp,x.id
    ]);
  }
  function getChangeRowsForTobeSlot(daCode,routeNo,weekCode){
    return currentItems.filter(x=>isManualRouteSwitchChange(x)&&String(x.tobe_da)===String(daCode)&&
      Number(x.tobe_route)===Number(routeNo)&&
      (normalizeWeek(x.tobe_week)===normalizeWeek(weekCode)||weekSlots(x.tobe_week).includes(weekCode)));
  }
  function createManualChangeForMovedSlot(row,fromRoute,toRoute,newAsp,stamp){
    // Record the actual TOBE slot immediately before and after this drag/drop.
    // This remains accurate even when the initial TOBE slot already came from RKP.
    const asis=currentItems.find(x=>x.scenario==='ASIS'&&String(x.da_code)===String(row.da_code)&&
      x.week_code===row.week_code&&Number(x.route_no)===Number(fromRoute))||
      currentItems.find(x=>x.scenario==='ASIS'&&String(x.da_code)===String(row.da_code)&&x.week_code===row.week_code)||null;
    const fullDistricts=(()=>{try{const meta=JSON.parse(row.asp_candidates||'[]').find(x=>x&&x._trafficMeta);return meta?.fullDistricts?.length?meta.fullDistricts.join(', '):(row.district_list||asis?.district_list||'');}catch(_){return row.district_list||asis?.district_list||'';}})();
    const change={
      id:mkId(),plan_id:currentPlanId,scenario:'CHANGE',week_code:row.week_code,route_no:Number(fromRoute),
      asp_code:String(row.asp_code||asis?.asp_code||''),da_code:row.da_code,da_name:row.da_name||asis?.da_name||row.da_code,
      district_list:fullDistricts,customer_count:Number(row.customer_count||asis?.customer_count||0),
      division_list:row.division_list||asis?.division_list||'',team_list:row.team_list||asis?.team_list||'',asp_candidates:'[]',
      asis_da:row.da_code,asis_route:String(fromRoute),asis_week:row.week_code,
      tobe_da:row.da_code,tobe_route:String(toRoute),tobe_week:row.week_code,tobe_asp_code:String(newAsp||''),
      change_type:'RUTE/PEKAN · SWITCH MANUAL',locked:0,sort_no:Math.max(0,...currentItems.map(x=>Number(x.sort_no)||0))+1,notes:'',updated_at:stamp
    };
    change.notes=describeChangeItem(change,true);
    if(!change.notes||!isManualRouteSwitchChange(change))return;
    change.change_type='RUTE/PEKAN · SWITCH MANUAL';
    db.run(`INSERT INTO traffic_plan_items(id,plan_id,scenario,week_code,route_no,asp_code,da_code,da_name,district_list,customer_count,division_list,team_list,asp_candidates,asis_da,asis_route,asis_week,tobe_da,tobe_route,tobe_week,tobe_asp_code,locked,sort_no,notes,updated_at)
      VALUES(${Array(24).fill('?').join(',')})`,[
      change.id,change.plan_id,change.scenario,change.week_code,change.route_no,change.asp_code,change.da_code,change.da_name,
      change.district_list,change.customer_count,change.division_list,change.team_list,change.asp_candidates,change.asis_da,
      change.asis_route,change.asis_week,change.tobe_da,change.tobe_route,change.tobe_week,change.tobe_asp_code,
      change.locked,change.sort_no,change.notes,change.updated_at
    ]);
    currentItems.push(change);
  }
  function applyChangeRowsForMovedSlot(rows,row,fromRoute,toRoute,newAsp,stamp){
    if(!rows.length){createManualChangeForMovedSlot(row,fromRoute,toRoute,newAsp,stamp);return;}
    for(const x of rows.slice()){
      x.tobe_route=String(toRoute);
      x.tobe_asp_code=String(newAsp||'');
      const note=describeChangeItem(x,true);
      const routeStillSwitched=Number(x.asis_route)!==Number(x.tobe_route)||normalizeWeek(x.asis_week)!==normalizeWeek(x.tobe_week);
      // The audit records route switches only. If the slot returns to its
      // pre-switch route, remove it even if ASP recalculation differs.
      if(!routeStillSwitched||!note){
        db.run('DELETE FROM traffic_plan_items WHERE id=?',[x.id]);
        currentItems=currentItems.filter(y=>y.id!==x.id);
      }else persistChangeItem(x,stamp);
    }
  }
  function buildTobeRouteLoadFromItems(items,excludeIds){
    const excluded=new Set(excludeIds||[]),load=new Map();
    for(const x of items||[]){
      if(x.scenario!=='TOBE'||excluded.has(x.id)||!x.asp_code)continue;
      const key=[x.asp_code,x.week_code,x.route_no].join('|');
      load.set(key,(load.get(key)||0)+1);
    }
    return load;
  }
  function buildTobeRouteLoad(excludeIds){return buildTobeRouteLoadFromItems(currentItems,excludeIds);}
  function resolveAspForMovedItem(row,targetRoute,load){
    const forced=String(row.notes||'').match(/ASP Cover\s+(.+?)\s+dari DA-KEC diprioritaskan/i);
    if(forced)return {code:forced[1].trim(),detail:'ASP Cover DA-KEC'};
    let candidates=[];
    try{candidates=Array.isArray(row.asp_candidates)?row.asp_candidates:JSON.parse(row.asp_candidates||'[]');}catch(_){candidates=[];}
    const active=new Set(currentRefs.aspTobe.map(x=>String(x.asp_code)));
    const viable=candidates.filter(c=>c&&c.code&&c.eligible!==false&&!c.forced_missing&&active.has(String(c.code))&&Number(c.score||0)>0);
    viable.sort((a,b)=>{
      const la=load.get([a.code,row.week_code,targetRoute].join('|'))||0;
      const lb=load.get([b.code,row.week_code,targetRoute].join('|'))||0;
      return la-lb||Number(b.score||0)-Number(a.score||0)||Number(a.km||999)-Number(b.km||999)||String(a.code).localeCompare(String(b.code));
    });
    if(viable.length){const chosen=viable[0];return {code:String(chosen.code),detail:`cakupan ${Math.round(Number(chosen.coverPct||0)*100)}%`};}
    // Older saved plans may not contain candidate metadata. Preserve their
    // known ASP instead of silently assigning a DA outside its covered area.
    if(!Array.isArray(candidates)||!candidates.length){
      const existing=String(row.asp_code||'');
      if(existing&&active.has(existing))return {code:existing,detail:'ASP tersimpan (kandidat area tidak tersedia)'};
    }
    return {code:'',detail:'tidak ada ASP TOBE dengan cakupan kecamatan yang sesuai'};
  }
  function notesAfterAutoAsp(row,aspResult){
    const old=String(row.notes||'').split(/(?<=[.!])\s+/).map(x=>x.trim()).filter(Boolean)
      .filter(x=>!/^Beban \d+ DA (?:melebihi target|masih di bawah target)/i.test(x))
      .filter(x=>!/^ASP otomatis disesuaikan/i.test(x));
    old.push(aspResult.code
      ?`ASP otomatis disesuaikan ke ${aspResult.code} berdasarkan Area ASP TOBE (${aspResult.detail}).`
      :`ASP belum dapat ditentukan otomatis: ${aspResult.detail}. Silakan pilih ASP pada jadwal TOBE.`);
    return old.join(' ');
  }
  function findSameDaTargetSlot(source,targetRoute,targetWeek,items=currentItems){
    if(!source)return null;
    const matches=(items||[]).filter(x=>x.scenario==='TOBE'&&x.id!==source.id&&
      String(x.da_code)===String(source.da_code)&&
      Number(x.route_no)===Number(targetRoute)&&
      String(x.week_code)===String(targetWeek));
    return matches.length===1?matches[0]:null;
  }
  function executeSameDaSwapInTransaction(source,target,opStamp){
    const fromSource=Number(source.route_no),fromTarget=Number(target.route_no);
    if(String(source.da_code)!==String(target.da_code)||String(source.week_code)!==String(target.week_code))throw new Error('Pergeseran hanya boleh menukar jadwal DA yang sama pada pekan yang sama.');
    if(fromSource===fromTarget)throw new Error('Rute asal dan tujuan sama.');
    const excluded=[source.id,target.id],load=buildTobeRouteLoad(excluded);
    const sourceAsp=resolveAspForMovedItem(source,fromTarget,load);
    if(sourceAsp.code)load.set([sourceAsp.code,source.week_code,fromTarget].join('|'),(load.get([sourceAsp.code,source.week_code,fromTarget].join('|'))||0)+1);
    const targetAsp=resolveAspForMovedItem(target,fromSource,load);
    const sourceNotes=notesAfterAutoAsp(source,sourceAsp),targetNotes=notesAfterAutoAsp(target,targetAsp);
    const sourceChanges=getChangeRowsForTobeSlot(source.da_code,fromSource,source.week_code);
    const targetChanges=getChangeRowsForTobeSlot(target.da_code,fromTarget,target.week_code);
    db.run('UPDATE traffic_plan_items SET route_no=?,tobe_route=?,asp_code=?,locked=1,notes=?,updated_at=? WHERE id=?',
      [fromTarget,String(fromTarget),sourceAsp.code,sourceNotes,opStamp,source.id]);
    db.run('UPDATE traffic_plan_items SET route_no=?,tobe_route=?,asp_code=?,locked=1,notes=?,updated_at=? WHERE id=?',
      [fromSource,String(fromSource),targetAsp.code,targetNotes,opStamp,target.id]);
    source.route_no=fromTarget;source.tobe_route=String(fromTarget);source.asp_code=sourceAsp.code;source.notes=sourceNotes;source.locked=1;source.updated_at=opStamp;
    target.route_no=fromSource;target.tobe_route=String(fromSource);target.asp_code=targetAsp.code;target.notes=targetNotes;target.locked=1;target.updated_at=opStamp;
    applyChangeRowsForMovedSlot(sourceChanges,source,fromSource,fromTarget,sourceAsp.code,opStamp);
    applyChangeRowsForMovedSlot(targetChanges,target,fromTarget,fromSource,targetAsp.code,opStamp);
    return {da:source.da_code,week:source.week_code,from:fromSource,to:fromTarget,sourceAsp:sourceAsp.code,targetAsp:targetAsp.code};
  }
  function takeShiftSnapshot(affectedRows,scopeRows,stamp,kind){
    const rowMap=new Map((affectedRows||[]).map(x=>[x.id,cloneTrafficItem(x)]));
    const scopes=shiftScopeSet(scopeRows||affectedRows||[]);
    const beforeChanges=manualChangesInScopes(scopes,currentItems).map(cloneTrafficItem);
    return createShiftHistoryRecord(kind,[...rowMap.values()],scopes,beforeChanges,stamp);
  }
  async function swapSameDaRoutes(sourceId,targetRoute,targetWeek){
    if(!currentPlanId)throw new Error('Bangun atau pilih simulasi terlebih dahulu.');
    if(!planReferencesCurrent(currentPlan))throw new Error('Referensi DA-KEC atau Area ASP TOBE sudah berubah. Bangun ulang simulasi sebelum switch.');
    const source=currentItems.find(x=>x.id===sourceId&&x.scenario==='TOBE');
    if(!source)throw new Error('Jadwal DA yang akan dipindahkan tidak ditemukan pada Trafik TOBE.');
    const fromSource=Number(source.route_no),fromTarget=Number(targetRoute);
    const week=String(targetWeek||source.week_code);
    if(week!==String(source.week_code))throw new Error('Switch hanya dapat dilakukan pada pekan yang sama.');
    if(!Number.isInteger(fromTarget)||fromTarget<1||fromTarget>6)throw new Error('Kolom tujuan bukan rute kiriman yang valid.');
    if(fromSource===fromTarget)return;
    // Drop on a route column finds exactly one same-DA counterpart anywhere in the ASP tables.
    const target=findSameDaTargetSlot(source,fromTarget,week);
    if(!target){
      const count=currentItems.filter(x=>x.scenario==='TOBE'&&String(x.da_code)===String(source.da_code)&&Number(x.route_no)===fromTarget&&String(x.week_code)===week).length;
      if(count>1)throw new Error(`DA ${source.da_code} memiliki lebih dari satu slot pada R${fromTarget}.${week}; switch dibatalkan agar tidak membuat rute ganda.`);
      throw new Error(`Tidak ditemukan pasangan DA ${source.da_code} pada R${fromTarget}.${week}. Switch dibatalkan agar tidak ada rute kosong atau ganda.`);
    }
    const stamp=nowIso(),scopeRows=[source,target],historyRows=[source,target];
    db.run('BEGIN');
    try{
      takeShiftSnapshot(historyRows,scopeRows,stamp,'MANUAL');
      const result=executeSameDaSwapInTransaction(source,target,stamp);
      db.run('COMMIT');
      await persist();
      renderSchedule('TOBE');renderDetail();renderChanges();updateSummary();if(activeTab==='dbll')renderDbll();
      setStatus(`Switch DA ${result.da} berhasil: R${result.from}.${result.week} ↔ R${result.to}.${result.week}. ASP dihitung ulang: ${result.sourceAsp||'belum ditentukan'} dan ${result.targetAsp||'belum ditentukan'}. Undo tersedia di tab PERUBAHAN.`);
    }catch(e){try{db.run('ROLLBACK')}catch(_){}currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[currentPlanId]);throw e;}
  }
  function autoShiftBalanceScore(items,minTarget,maxTarget){
    const groups=new Map();
    for(const x of (items||[]).filter(i=>i.scenario==='TOBE'&&i.route_no>=1&&i.route_no<=6)){
      const key=[x.week_code,x.route_no].join('|');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);
    }
    let score=0;
    for(const rowsForRoute of groups.values()){
      const eligible=new Set();
      for(const row of rowsForRoute){
        let candidates=[];try{candidates=Array.isArray(row.asp_candidates)?row.asp_candidates:JSON.parse(row.asp_candidates||'[]');}catch(_){candidates=[];}
        for(const c of candidates){if(c&&c.code&&c.eligible!==false&&!c.forced_missing)eligible.add(String(c.code));}
        if(row.asp_code)eligible.add(String(row.asp_code));
      }
      const codes=[...eligible];
      if(!codes.length){score+=rowsForRoute.length*12;continue;}
      const counts=new Map(codes.map(code=>[code,0]));
      for(const row of rowsForRoute){if(row.asp_code)counts.set(String(row.asp_code),(counts.get(String(row.asp_code))||0)+1);else score+=18;}
      const ideal=rowsForRoute.length/codes.length;
      const enoughForMinimum=rowsForRoute.length>=codes.length*minTarget;
      for(const code of codes){
        const n=counts.get(code)||0,d=n-ideal;
        score+=d*d*1.5;
        if(n>maxTarget)score+=(n-maxTarget)*(n-maxTarget)*10;
        if(enoughForMinimum&&n<minTarget)score+=(minTarget-n)*(minTarget-n)*0.35;
      }
    }
    return score;
  }
  function planAutomaticShifts(week){
    const initial=currentItems.filter(x=>x.scenario==='TOBE').map(x=>({...x}));
    const working=initial.map(x=>({...x}));
    const minTarget=Math.max(1,Number($('v95TrafficTargetMin')?.value||3));
    const maxTarget=Math.max(minTarget,Number($('v95TrafficTargetMax')?.value||4));
    let score=autoShiftBalanceScore(working,minTarget,maxTarget);
    const steps=[],maxSteps=60;
    for(let iteration=0;iteration<maxSteps;iteration++){
      const byDa=new Map();
      for(const x of working){if(x.scenario!=='TOBE'||x.week_code!==week||Number(x.locked||0))continue;const key=String(x.da_code);if(!byDa.has(key))byDa.set(key,[]);byDa.get(key).push(x);}
      let best=null,bestScore=score-0.001;
      for(const slots of byDa.values()){
        slots.sort((a,b)=>Number(a.route_no)-Number(b.route_no));
        for(let i=0;i<slots.length;i++)for(let j=i+1;j<slots.length;j++){
          const a=slots[i],b=slots[j];if(Number(a.route_no)===Number(b.route_no))continue;
          const load=buildTobeRouteLoadFromItems(working,[a.id,b.id]);
          const aspA=resolveAspForMovedItem(a,Number(b.route_no),load);if(!aspA.code)continue;
          load.set([aspA.code,a.week_code,b.route_no].join('|'),(load.get([aspA.code,a.week_code,b.route_no].join('|'))||0)+1);
          const aspB=resolveAspForMovedItem(b,Number(a.route_no),load);if(!aspB.code)continue;
          const trial=working.map(x=>x.id===a.id?{...x,route_no:Number(b.route_no),tobe_route:String(b.route_no),asp_code:aspA.code}:x.id===b.id?{...x,route_no:Number(a.route_no),tobe_route:String(a.route_no),asp_code:aspB.code}:x);
          const candidateScore=autoShiftBalanceScore(trial,minTarget,maxTarget);
          if(candidateScore<bestScore){bestScore=candidateScore;best={aId:a.id,bId:b.id,fromA:Number(a.route_no),fromB:Number(b.route_no),score:candidateScore};}
        }
      }
      if(!best)break;
      const a=working.find(x=>x.id===best.aId),b=working.find(x=>x.id===best.bId);if(!a||!b)break;
      const oldRoute=a.route_no;a.route_no=b.route_no;a.tobe_route=String(b.route_no);b.route_no=oldRoute;b.tobe_route=String(oldRoute);
      // Recompute the assignment in the virtual model after the route pair swap.
      const load=buildTobeRouteLoadFromItems(working,[a.id,b.id]);
      const aspA=resolveAspForMovedItem(a,Number(a.route_no),load);
      if(aspA.code)load.set([aspA.code,a.week_code,a.route_no].join('|'),(load.get([aspA.code,a.week_code,a.route_no].join('|'))||0)+1);
      const aspB=resolveAspForMovedItem(b,Number(b.route_no),load);
      a.asp_code=aspA.code;b.asp_code=aspB.code;
      a.locked=1;b.locked=1;
      steps.push({aId:a.id,bId:b.id,fromA:best.fromA,fromB:best.fromB});
      score=autoShiftBalanceScore(working,minTarget,maxTarget);
    }
    return {steps,initialScore:autoShiftBalanceScore(initial,minTarget,maxTarget),finalScore:score,working};
  }
  async function runAutomaticShifts(){
    if(!currentPlanId)throw new Error('Bangun atau pilih simulasi terlebih dahulu.');
    if(!planReferencesCurrent(currentPlan))throw new Error('Referensi DA-KEC atau Area ASP TOBE sudah berubah. Bangun ulang simulasi sebelum pergeseran otomatis.');
    const week=$('v95TrafficWeekView')?.value||'1-3';
    const plan=planAutomaticShifts(week);
    if(!plan.steps.length){setStatus(`Tidak ditemukan pertukaran rute DA yang sama pada Pekan ${week} yang dapat memperbaiki keseimbangan beban ASP. Tidak ada data yang diubah.`);return;}
    const affectedIds=new Set(plan.steps.flatMap(x=>[x.aId,x.bId]));
    const beforeRows=currentItems.filter(x=>x.scenario==='TOBE'&&affectedIds.has(x.id));
    const scopeRows=beforeRows;
    const stamp=nowIso();let applied=0;
    db.run('BEGIN');
    try{
      takeShiftSnapshot(beforeRows,scopeRows,stamp,'AUTO');
      for(const step of plan.steps){
        const a=currentItems.find(x=>x.id===step.aId&&x.scenario==='TOBE');
        const b=currentItems.find(x=>x.id===step.bId&&x.scenario==='TOBE');
        if(!a||!b||Number(a.route_no)!==step.fromA||Number(b.route_no)!==step.fromB)continue;
        executeSameDaSwapInTransaction(a,b,stamp);applied++;
      }
      if(!applied)throw new Error('Tidak ada pergeseran yang dapat diterapkan; data jadwal tetap seperti semula.');
      db.run('COMMIT');
    }catch(e){try{db.run('ROLLBACK')}catch(_){}currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[currentPlanId]);throw e;}
    await persist();
    renderSchedule('TOBE');renderDetail();renderChanges();updateSummary();if(activeTab==='dbll')renderDbll();
    setStatus(`Pergeseran otomatis selesai untuk Pekan ${week}: ${fmt(applied)} pertukaran pasangan DA yang sama. Pemerataan beban ASP membaik berdasarkan target ${minTargetForStatus()}–${maxTargetForStatus()} DA/ASP/hari. Satu aksi dapat dibatalkan dengan Undo.`);
  }
  function minTargetForStatus(){return Math.max(1,Number($('v95TrafficTargetMin')?.value||3));}
  function maxTargetForStatus(){return Math.max(minTargetForStatus(),Number($('v95TrafficTargetMax')?.value||4));}
  async function undoLastShift(silent=false){
    if(!currentPlanId)throw new Error('Bangun atau pilih simulasi terlebih dahulu.');
    const history=currentItems.filter(x=>x.scenario==='SHIFT_HISTORY').sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''))||Number(b.sort_no||0)-Number(a.sort_no||0))[0];
    if(history){
      db.run('BEGIN');
      try{restoreShiftSnapshotInTransaction(history);db.run('COMMIT');}catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
      currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[currentPlanId]);
      await persist();
      renderSchedule('TOBE');renderDetail();renderChanges();updateSummary();if(activeTab==='dbll')renderDbll();
      if(!silent)setStatus(`Undo berhasil. Aksi ${history.da_name||'pergeseran'} dibatalkan; jadwal dikembalikan ke kondisi sebelum aksi tersebut.`);
      return true;
    }
    // Compatibility path for manual switches created before the undo stack existed.
    const legacy=currentItems.filter(isManualRouteSwitchChange).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));
    if(!legacy.length){if(!silent)setStatus('Tidak ada pergeseran yang dapat di-undo.');return false;}
    const stamp=String(legacy[0].updated_at||''),batch=legacy.filter(x=>String(x.updated_at||'')===stamp);
    const beforeTobe=currentItems.filter(x=>x.scenario==='TOBE').map(x=>({...x}));
    db.run('BEGIN');
    try{
      const updates=new Map();
      for(const c of batch){
        const row=beforeTobe.find(x=>String(x.da_code)===String(c.tobe_da||c.da_code)&&String(x.week_code)===String(c.tobe_week||c.week_code)&&Number(x.route_no)===Number(c.tobe_route));
        if(row&&!updates.has(row.id)){const next={...row,route_no:Number(c.asis_route),tobe_route:String(c.asis_route),asp_code:String(c.asp_code||''),locked:0,notes:'',updated_at:nowIso()};updates.set(row.id,next);}
        db.run('DELETE FROM traffic_plan_items WHERE id=?',[c.id]);
      }
      for(const row of updates.values())writeTrafficItem(row);
      db.run('COMMIT');
    }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
    currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[currentPlanId]);
    await persist();renderSchedule('TOBE');renderDetail();renderChanges();updateSummary();if(activeTab==='dbll')renderDbll();
    if(!silent)setStatus(`Undo kompatibilitas berhasil untuk ${fmt(batch.length)} catatan switch lama.`);
    return true;
  }
  async function clearAllShifts(){
    if(!currentPlanId)throw new Error('Bangun atau pilih simulasi terlebih dahulu.');
    const hasHistory=currentItems.some(x=>x.scenario==='SHIFT_HISTORY'),hasChanges=currentItems.some(isManualRouteSwitchChange);
    if(!hasHistory&&!hasChanges){setStatus('Tidak ada pergeseran manual/otomatis yang perlu dihapus.');return;}
    if(!confirm('Hapus seluruh pergeseran pada Trafik TOBE? Semua rute dan ASP akan dikembalikan ke kondisi sebelum switch pertama. Baseline ASIS Pecah Wilayah tidak berubah.'))return;
    db.run('BEGIN');
    try{
      let live=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,updated_at DESC',[currentPlanId]);
      const histories=live.filter(x=>x.scenario==='SHIFT_HISTORY').sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''))||Number(b.sort_no||0)-Number(a.sort_no||0));
      // Roll back action snapshots newest-to-oldest, preserving the exact state before the first shift.
      for(const h of histories){
        const snap=readShiftSnapshot(h);if(!snap)continue;
        const scopes=new Set(snap.scopes||[]);
        const nowChanges=localRows("SELECT * FROM traffic_plan_items WHERE plan_id=? AND scenario='CHANGE'",[currentPlanId]);
        for(const c of nowChanges){if(scopes.has(shiftScopeKey(c.tobe_da||c.da_code,c.tobe_week||c.week_code)))db.run('DELETE FROM traffic_plan_items WHERE id=?',[c.id]);}
        for(const row of (snap.rows||[]))writeTrafficItem(row);
        for(const c of (snap.changes||[]))writeTrafficItem(c);
        db.run('DELETE FROM traffic_plan_items WHERE id=?',[h.id]);
      }
      // Legacy V13/V14/V15 switches without snapshots: restore their TOBE rows to recorded pre-switch slots.
      live=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,updated_at DESC',[currentPlanId]);
      const legacy=live.filter(isManualRouteSwitchChange);
      const beforeTobe=live.filter(x=>x.scenario==='TOBE').map(x=>({...x}));
      const restoreMap=new Map();
      for(const c of legacy){
        const row=beforeTobe.find(x=>String(x.da_code)===String(c.tobe_da||c.da_code)&&String(x.week_code)===String(c.tobe_week||c.week_code)&&Number(x.route_no)===Number(c.tobe_route));
        if(row&&!restoreMap.has(row.id))restoreMap.set(row.id,{...row,route_no:Number(c.asis_route),tobe_route:String(c.asis_route),asp_code:String(c.asp_code||''),locked:0,notes:'',updated_at:nowIso()});
        db.run('DELETE FROM traffic_plan_items WHERE id=?',[c.id]);
      }
      for(const row of restoreMap.values())writeTrafficItem(row);
      db.run("DELETE FROM traffic_plan_items WHERE plan_id=? AND scenario='SHIFT_HISTORY'",[currentPlanId]);
      db.run('COMMIT');
    }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e;}
    currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[currentPlanId]);
    await persist();renderSchedule('TOBE');renderDetail();renderChanges();updateSummary();if(activeTab==='dbll')renderDbll();
    setStatus('Semua pergeseran berhasil dihapus. Trafik TOBE kembali ke baseline sebelum switch manual/otomatis.');
  }
  function renderEditableSchedule(scenario){
    const wk=$('v95TrafficWeekView')?.value||'1-3';const host=$(scenario==='ASIS'?'v95TrafficAsisTable':'v95TrafficTobeTable');if(!host)return;
    const list=routeRows(scenario,wk);const aspList=aspRefsFor(scenario).slice();if(list.some(x=>!x.asp_code)&&!aspList.some(x=>!x.asp_code))aspList.push({asp_code:'',asp_name:'Belum ditentukan',nopol:'',vehicle_type:''});
    const dayNames=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    const targetAttrs=(day)=>scenario==='TOBE'?`data-v95-traffic-day-target="${day}" data-v95-traffic-day-week="${esc(wk)}" title="Drop di kolom ini untuk menukar rute DA yang sama"`:'';
    let out='<div class="tablewrap"><table class="v95-traffic-schedule"><thead><tr><th>Nama ASP / Kendaraan</th><th>ASP</th>'+[1,2,3,4,5,6].map((d)=>`<th ${targetAttrs(d)}>R${d} · ${dayNames[d-1]}</th>`).join('')+'</tr></thead><tbody>';
    for(const asp of aspList){
      const byDay=[1,2,3,4,5,6].map(day=>list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day).sort((a,b)=>b.customer_count-a.customer_count||a.da_code.localeCompare(b.da_code)));
      const max=Math.max(1,...byDay.map(a=>a.length));
      for(let ix=0;ix<max;ix++){
        out+=`<tr><td>${ix===0?`<b>${esc(asp.asp_name)}</b><div class="hint">${esc(asp.nopol)} · ${esc(asp.vehicle_type)}</div>`:''}</td><td>${ix===0?esc(asp.asp_code):''}</td>`;
        byDay.forEach((day,dayIndex)=>{
          const routeNo=dayIndex+1,x=day[ix],drop=targetAttrs(routeNo);
          if(!x){out+=`<td class="v95-traffic-day-slot ${scenario==='TOBE'?'v95-traffic-day-dropzone':''}" ${drop}></td>`;return;}
          const opts=aspList.map(a=>`<option value="${esc(a.asp_code)}" ${a.asp_code===x.asp_code?'selected':''}>${esc(a.asp_code)} · ${esc(a.asp_name)}</option>`).join('');
          const drag=scenario==='TOBE';
          const dragAttrs=drag?`data-v95-traffic-drag-source="${esc(x.id)}"`:'';
          const handle=drag?`<span class="v95-traffic-drag-handle" data-v95-traffic-drag-handle="${esc(x.id)}" title="Pegangan drag; lepaskan pada kolom rute tujuan" aria-label="Seret jadwal DA">⠿</span>`:'';
          out+=`<td class="${drag?'v95-traffic-day-dropzone':''}" ${drop}><div class="v95-traffic-dayitem ${drag?'v95-traffic-draggable':''}" ${dragAttrs}>${handle}<b>${esc(x.da_code)}</b> · ${esc(x.da_name)}<small>${esc(x.district_list)}</small><small>${fmt(x.customer_count)} customer</small>${x.notes?`<small class="v95-traffic-item-note">${esc(x.notes)}</small>`:''}<select data-v95-traffic-asp-change="${esc(x.id)}" data-v95-traffic-scenario="${scenario}"><option value="">Belum ditentukan</option>${opts}</select></div></td>`;
        });
        out+='</tr>';
      }
    }
    out+='</tbody></table></div>';
    const stats=[];for(const asp of aspList){for(let day=1;day<=6;day++){const n=list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day).length;if(!n)continue;const min=Number($('v95TrafficTargetMin').value||3),max=Number($('v95TrafficTargetMax').value||4);const km=estimateKm(list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day),$('v95TrafficKmSame').value,$('v95TrafficKmDifferent').value);stats.push(`<span class="pill">${esc(asp.asp_code)} R${day}: ${n} DA · ±${fmt(km)} km · ${n<min?'Kurang':n>max?'Padat':'Sesuai'}</span>`);}}
    const autoTools=scenario==='TOBE'?`<div class="v95-traffic-actions v95-traffic-auto-tools"><button type="button" id="v95TrafficAutoShift" class="primary" ${!currentPlanId||!list.length?'disabled':''}>Pergeseran Otomatis</button><span class="hint">Menyeimbangkan jumlah DA per ASP/hari untuk Pekan ${esc(wk)} dengan menukar rute antar-slot DA yang sama. Target ${fmt($('v95TrafficTargetMin')?.value||3)}–${fmt($('v95TrafficTargetMax')?.value||4)} DA/ASP/hari.</span></div>`:'';
    host.innerHTML=`${autoTools}${scenario==='TOBE'?'<div class="v95-traffic-note">Cara switch manual: seret kartu DA (atau ikon ⠿) ke kolom rute tujuan. Pergeseran otomatis menggunakan prinsip yang sama: hanya menukar dua slot milik DA yang sama dalam pekan yang sama. ASP kedua slot dihitung ulang berdasarkan Area ASP TOBE dan kecamatan masing-masing. Tidak ada slot kosong atau DA ganda. Undo dan Hapus Pergeseran tersedia di tab PERUBAHAN.</div>':''}<div class="v95-traffic-workload">${stats.join(' ')||'Belum ada susunan untuk pekan ini.'}</div>${out}`;
  }
  function renderExportSummary(){const p=currentPlan;if(!p)return;}
  function renderAllTabs(){renderAreaTobe();renderDetail();renderEditableSchedule('ASIS');renderEditableSchedule('TOBE');renderChanges();updateSummary();}
  function renderAllTabsAndSummary(){renderAllTabs();}
  function renderSchedule(scenario){renderEditableSchedule(scenario);}
  function exportScheduleSheet(wb,name,scenario){
    const aspList=aspRefsFor(scenario).slice();
    const allItems=currentItems.filter(x=>x.scenario===scenario&&x.route_no>=1&&x.route_no<=6);
    if(allItems.some(x=>!x.asp_code)&&!aspList.some(x=>!x.asp_code))aspList.push({asp_code:'',asp_name:'Belum ditentukan',nopol:'',vehicle_type:''});
    const dayNames=['SENIN','SELASA','RABU','KAMIS','JUMAT','SABTU'];
    const aoa=[['TRAFIK KIRIMAN '+currentDepot()],['PERIODE '+(currentPlan?.period_label||$('v95TrafficPeriod').value||'')],
      ['Asumsi kecamatan beda',Number($('v95TrafficKmDifferent').value||10),'Km','Asumsi kecamatan sama',Number($('v95TrafficKmSame').value||5),'Km']];
    for(const week of ['1-3','2-4']){
      const items=allItems.filter(x=>x.week_code===week);
      aoa.push([], [`PEKAN ${week==='1-3'?'1':'2'} · ${week}`]);
      const head=['NAMA ASP','NOPOL','ASP','JENIS/KENDARAAN'];
      dayNames.forEach(d=>head.push(`${d} · ${week}`, '', ''));
      const second=['','','',''];for(let i=0;i<6;i++)second.push('DA','KECAMATAN','RUTE');
      aoa.push(head,second);
      for(const asp of aspList){
        const dayRows=[1,2,3,4,5,6].map(d=>items.filter(x=>x.asp_code===asp.asp_code&&x.route_no===d).sort((a,b)=>b.customer_count-a.customer_count||a.da_code.localeCompare(b.da_code)));
        const count=Math.max(1,...dayRows.map(x=>x.length));
        for(let ix=0;ix<count;ix++){
          const row=[asp.asp_name,asp.nopol,asp.asp_code,asp.vehicle_type];
          for(const day of dayRows){const x=day[ix];row.push(x?.da_code||'',x?.district_list||'',x?`${x.route_no}.${week}`:'');}
          aoa.push(row);
        }
        aoa.push([]);
      }
    }
    const ws=XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols']=[{wch:20},{wch:15},{wch:10},{wch:16},...Array.from({length:18},(_,i)=>({wch:i%3===1?29:12}))];
    XLSX.utils.book_append_sheet(wb,ws,name);
  }
  async function exportWorkbook(){
    if(!currentPlanId||!currentItems.length)throw new Error('Belum ada simulasi tersimpan untuk diekspor.');
    if(!planReferencesCurrent(currentPlan))throw new Error('Referensi DA-KEC atau Area ASP telah berubah. Bangun ulang simulasi sebelum export.');
    const wb=XLSX.utils.book_new();
    let sourceDbll=currentDbllRows;
    if(!sourceDbll.length){
      if(currentPlan?.source_mode==='EXCEL_DBLL'){
        const savedSource=localRows('SELECT rows_json FROM traffic_plan_dbll_source WHERE plan_id=? LIMIT 1',[currentPlanId])[0];
        try{sourceDbll=savedSource?JSON.parse(savedSource.rows_json||'[]'):[];}catch(_){sourceDbll=[];}
        if(!sourceDbll.length)throw new Error('Data Excel DB LL yang digunakan simulasi ini tidak ditemukan. Export dibatalkan agar tidak mengganti sumber dengan database CustomerStudio.');
      }else sourceDbll=await queryTrafficDbllRows(currentDepot());
    }
    const dbll=dbllToAoa(sourceDbll,currentItems);
    const wsDbll=XLSX.utils.aoa_to_sheet(dbll.aoa);
    wsDbll['!cols']=[{wch:13},{wch:28},{wch:38},{wch:22},{wch:24},{wch:13},{wch:12},{wch:8},{wch:12},{wch:34},{wch:13},{wch:13},{wch:24},{wch:22},{wch:9},{wch:22},{wch:8},{wch:20},{wch:14},{wch:12},{wch:10},{wch:13},{wch:10},{wch:12},{wch:13}];
    wsDbll['!autofilter']={ref:`A1:Y${dbll.aoa.length}`};
    XLSX.utils.book_append_sheet(wb,wsDbll,'DB LL');
    const rekap=[['Kd DA','DA','HP','Minggu','Kecamatan','Count of Kecamatan','ASP','Nama ASP','Customer Aktif']];
    for(const x of currentItems.filter(i=>i.scenario==='ASIS'))rekap.push([x.da_code,x.da_name,x.route_no,x.week_code,x.district_list,x.customer_count,x.asp_code,aspRef(x.asp_code).asp_name||'',x.customer_count]);
    const wsRekap=XLSX.utils.aoa_to_sheet(rekap);wsRekap['!cols']=[{wch:13},{wch:30},{wch:8},{wch:12},{wch:40},{wch:16},{wch:10},{wch:20},{wch:18}];XLSX.utils.book_append_sheet(wb,wsRekap,'REKAP');
    exportScheduleSheet(wb,'TRAFIK','ASIS');exportScheduleSheet(wb,'TRAFIK TOBE','TOBE');
    const changeRows=[['KODE DA','KECAMATAN','RUTE ASIS','RUTE TOBE','Keterangan']];
    for(const x of currentItems.filter(isManualRouteSwitchChange)){
      const reason=String(x.notes||'').replace(/ · /g,'; ');
      changeRows.push([x.asis_da,x.district_list,`${x.asis_route}.${x.asis_week}`,`${x.tobe_route}.${x.tobe_week}`,reason]);
    }
    const wsChanges=XLSX.utils.aoa_to_sheet(changeRows);
    wsChanges['!cols']=[{wch:14},{wch:34},{wch:14},{wch:14},{wch:48}];
    XLSX.utils.book_append_sheet(wb,wsChanges,'PERUBAHAN');
    const areaTobe=[['KECAMATAN','PODES','ASP TOBE','NAMA ASP','NOPOL','KENDARAAN','KINE','KM'],...currentRefs.areasTobe.map(x=>{const a=aspRef(x.asp_code,'TOBE');return [x.district_label,x.podes,x.asp_code,a.asp_name||'',a.nopol||'',a.vehicle_type||'',x.kine,x.distance_km];})];
    const wsArea=XLSX.utils.aoa_to_sheet(areaTobe);wsArea['!cols']=[{wch:28},{wch:12},{wch:12},{wch:22},{wch:16},{wch:18},{wch:18},{wch:10}];
    XLSX.utils.book_append_sheet(wb,wsArea,'AREA ASP TOBE');
    XLSX.writeFile(wb,`Trafik_Kiriman_${currentDepot()}_${String(currentPlan.period_label||'').replace(/\s+/g,'_')}.xlsx`,{compression:true});
  }
  function updateDbllSourceUi(){
    const excel=$('v95TrafficDbllSource')?.value==='EXCEL_DBLL';
    const fileWrap=$('v95TrafficDbllFileWrap');if(fileWrap)fileWrap.style.display=excel?'flex':'none';
    const info=$('v95TrafficDbllFileStatus');if(!info)return;
    if(excel&&pendingExcelDbllInfo){
      const p=pendingExcelDbllInfo;info.textContent=`DB LL siap · ${fmt(p.rows)} customer valid · Depo: ${p.depots.join(', ')} · ${p.fileName}. Sheet Excel lainnya diabaikan.`;
    }else if(excel&&currentPlan?.source_mode==='EXCEL_DBLL'&&currentDbllRows.length){
      info.textContent=`Memakai DB LL yang disimpan bersama simulasi ${currentDbllSourceFile||currentPlan.plan_name||''} · ${fmt(currentDbllRows.length)} customer. Pilih file baru untuk mengganti sumber.`;
    }else if(excel){
      info.textContent='Pilih workbook Excel. Aplikasi hanya membaca sheet DB LL, tidak mengambil AREA TRAFIK, TRAFIK, atau sheet lainnya.';
    }else{
      info.textContent='CustomerStudio: mengambil data customer dari database aplikasi dan aturan Pecah Wilayah yang sudah diterapkan.';
    }
  }
  function appendExcelDepots(depots){
    const select=$('v95TrafficDepot');if(!select)return;
    const existing=new Set([...select.options].map(x=>norm(x.value)));
    for(const depo of depots||[])if(depo&&!existing.has(norm(depo))){const option=document.createElement('option');option.value=depo;option.textContent=depo;select.appendChild(option);existing.add(norm(depo));}
    if((depots||[]).length===1)select.value=depots[0];
  }
  async function importExcelDbllFile(file){
    setBusy(true,'Memeriksa workbook dan membaca sheet DB LL saja…');
    try{
      const parsed=await readExcelDbllSource(file);
      if($('v95TrafficDbllSource'))$('v95TrafficDbllSource').value='EXCEL_DBLL';
      if(!currentPlan)currentDbllRows=[];
      pendingExcelDbllRows=parsed.rows;
      pendingExcelDbllInfo={fileName:parsed.fileName,rows:parsed.rows.length,depots:parsed.depots,divisions:parsed.divisions,skippedDivision:parsed.skippedDivision,skippedInvalid:parsed.skippedInvalid};
      appendExcelDepots(parsed.depots);updateDbllSourceUi();
      setStatus(`Sheet DB LL berhasil dibaca: ${fmt(parsed.rows.length)} customer valid · ${parsed.depots.length} Depo · ${parsed.divisions.join(', ')}. ${fmt(parsed.skippedDivision)} baris divisi lain dan ${fmt(parsed.skippedInvalid)} baris tidak lengkap dilewati. Sheet lain tidak digunakan.`);
    }catch(e){
      pendingExcelDbllRows=null;pendingExcelDbllInfo=null;updateDbllSourceUi();
      const info=$('v95TrafficDbllFileStatus');if(info)info.textContent='Gagal membaca DB LL: '+(e.message||e);
      throw e;
    }finally{setBusy(false);}
  }

  function bind(){
    const host=$('v95TrafficModule');if(!host||host.dataset.bound)return;host.dataset.bound='1';
    $('v95TrafficDbllSource')?.addEventListener('change',()=>{if(!currentPlan)currentDbllRows=[];updateDbllSourceUi();if(activeTab==='dbll')renderDbll();});
    $('v95TrafficDbllFile')?.addEventListener('change',e=>{const f=e.target.files?.[0];if(f)importExcelDbllFile(f).catch(err=>setStatus(err.message||String(err),true));});
    updateDbllSourceUi();
    let pointerDrag=null;
    const dropColumnFromPoint=(x,y)=>{
      const el=document.elementFromPoint(x,y);
      return el?.closest?.('[data-v95-traffic-day-target]')||null;
    };
    const sourceRow=id=>currentItems.find(x=>x.id===id&&x.scenario==='TOBE');
    const canDropOnColumn=(sourceId,column)=>{
      if(!sourceId||!column)return false;
      const source=sourceRow(sourceId);if(!source)return false;
      const targetRoute=Number(column.dataset.v95TrafficDayTarget),targetWeek=String(column.dataset.v95TrafficDayWeek||'');
      if(!Number.isInteger(targetRoute)||targetRoute<1||targetRoute>6||targetRoute===Number(source.route_no)||targetWeek!==String(source.week_code))return false;
      return currentItems.filter(x=>x.scenario==='TOBE'&&x.id!==source.id&&
        String(x.da_code)===String(source.da_code)&&Number(x.route_no)===targetRoute&&String(x.week_code)===targetWeek).length===1;
    };
    const clearDragStyles=()=>host.querySelectorAll('.v95-traffic-is-dragging,.v95-traffic-drop-target').forEach(el=>el.classList.remove('v95-traffic-is-dragging','v95-traffic-drop-target'));
    const finishSwap=(sourceId,targetRoute,targetWeek)=>{
      pointerDrag=null;clearDragStyles();
      if(sourceId&&targetRoute)swapSameDaRoutes(sourceId,targetRoute,targetWeek).catch(err=>{setStatus(err.message||String(err),true);renderSchedule('TOBE');});
    };
    // Use Pointer Events for mouse, pen and touch. This avoids the fragile
    // HTML5 dragstart/drop behavior inside horizontally-scrolling schedule tables.
    host.addEventListener('pointerdown',e=>{
      const handle=e.target.closest('[data-v95-traffic-drag-handle]');
      const card=e.target.closest('[data-v95-traffic-drag-source]');
      // Touch/pen starts from the grip so vertical page scrolling stays usable.
      if(e.pointerType!=='mouse'&&!handle)return;
      if(e.target.closest('select,option,input,button'))return;
      const sourceId=handle?.dataset.v95TrafficDragHandle||card?.dataset.v95TrafficDragSource||'';
      if(!sourceId)return;
      const node=handle||card;
      pointerDrag={sourceId,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,active:false,targetRoute:0,targetWeek:''};
      try{node.setPointerCapture(e.pointerId);}catch(_){}
    });
    host.addEventListener('pointermove',e=>{
      if(!pointerDrag||pointerDrag.pointerId!==e.pointerId)return;
      if(!pointerDrag.active&&Math.hypot(e.clientX-pointerDrag.startX,e.clientY-pointerDrag.startY)>6){
        pointerDrag.active=true;
        host.querySelector(`[data-v95-traffic-drag-source="${pointerDrag.sourceId}"]`)?.classList.add('v95-traffic-is-dragging');
      }
      if(!pointerDrag.active)return;
      e.preventDefault();
      const column=dropColumnFromPoint(e.clientX,e.clientY);
      host.querySelectorAll('.v95-traffic-drop-target').forEach(el=>el.classList.remove('v95-traffic-drop-target'));
      if(canDropOnColumn(pointerDrag.sourceId,column)){
        column.classList.add('v95-traffic-drop-target');
        pointerDrag.targetRoute=Number(column.dataset.v95TrafficDayTarget);
        pointerDrag.targetWeek=String(column.dataset.v95TrafficDayWeek||'');
      }else{pointerDrag.targetRoute=0;pointerDrag.targetWeek='';}
    },{passive:false});
    host.addEventListener('pointerup',e=>{
      if(!pointerDrag||pointerDrag.pointerId!==e.pointerId)return;
      const state={...pointerDrag};
      const column=dropColumnFromPoint(e.clientX,e.clientY);
      const valid=canDropOnColumn(state.sourceId,column);
      const targetRoute=valid?Number(column.dataset.v95TrafficDayTarget):0;
      const targetWeek=valid?String(column.dataset.v95TrafficDayWeek||''):'';
      pointerDrag=null;clearDragStyles();
      if(state.active&&targetRoute)finishSwap(state.sourceId,targetRoute,targetWeek);
    });
    host.addEventListener('pointercancel',()=>{pointerDrag=null;clearDragStyles();});
    host.addEventListener('click',e=>{
      const dbllPager=e.target.closest('[data-v95-traffic-dbll-page]');
      if(dbllPager){if(dbllPager.disabled)return;dbllPage=Math.max(0,dbllPage+(dbllPager.dataset.v95TrafficDbllPage==='next'?1:-1));renderDbll();return;}
      const tab=e.target.closest('[data-v95-traffic-tab]');if(tab){setTab(tab.dataset.v95TrafficTab);return;}
    });
    host.addEventListener('change',e=>{
      const b=e.target.closest('[data-v95-traffic-asp-change]');if(b){updateAsp(b.dataset.v95TrafficAspChange,b.dataset.v95TrafficScenario,b.value).catch(err=>setStatus(err.message,true));return;}
      const move=e.target.closest('[data-v95-traffic-move-area]');if(move)moveAreaTobe(move.dataset.v95TrafficMoveArea,move.value).catch(err=>{setStatus(err.message,true);renderAreaTobe();});
    });
    host.addEventListener('click',e=>{
      if(e.target.id==='v95TrafficAddAspTobe'){addAspTobe().catch(err=>setStatus(err.message,true));return;}
      if(e.target.id==='v95TrafficAddAreaTobe'){addAreaTobe().catch(err=>setStatus(err.message,true));return;}
      if(e.target.id==='v95TrafficAutoShift'){
        if(!confirm(`Jalankan pergeseran otomatis untuk Pekan ${$('v95TrafficWeekView')?.value||'1-3'}? Sistem hanya menukar rute antar-slot milik DA yang sama. ASP dihitung ulang mengikuti kecamatan dan Area ASP TOBE. Semua hasil dapat dibatalkan melalui Undo.`))return;
        setBusy(true,'Menganalisis keseimbangan ASP dan mencari pasangan rute…');
        setTimeout(()=>runAutomaticShifts().catch(err=>{console.error('Pergeseran otomatis:',err);setStatus(err.message||String(err),true)}).finally(()=>setBusy(false)),20);
        return;
      }
      if(e.target.id==='v95TrafficUndoShift'){
        setBusy(true,'Membatalkan pergeseran terakhir…');
        undoLastShift().catch(err=>setStatus(err.message||String(err),true)).finally(()=>setBusy(false));return;
      }
      if(e.target.id==='v95TrafficClearShifts'){
        setBusy(true,'Mengembalikan Trafik TOBE ke baseline sebelum pergeseran…');
        clearAllShifts().catch(err=>setStatus(err.message||String(err),true)).finally(()=>setBusy(false));return;
      }
      const del=e.target.closest('[data-v95-traffic-del-area]');if(del){deleteAreaTobe(del.dataset.v95TrafficDelArea).catch(err=>setStatus(err.message,true));return;}
    });
    $('v95TrafficDepot')?.addEventListener('change',()=>{currentPlanId='';currentPlan=null;currentItems=[];currentDbllRows=[];currentDbllSourceFile='';dbllPage=0;loadRefs();loadPlans();renderAllTabsAndSummary();restorePlanForCurrentDepot();updateDbllSourceUi();});
    $('v95TrafficPlanSelect')?.addEventListener('change',e=>{if(e.target.value)try{loadPlan(e.target.value)}catch(err){setStatus(err.message,true)}});
    $('v95TrafficDeletePlan')?.addEventListener('click',async()=>{if(isBusy)return;setBusy(true,'Menghapus simulasi Trafik terpilih…');try{await deleteCurrentPlan();}catch(err){setStatus('Gagal menghapus simulasi: '+(err.message||String(err)),true);}finally{setBusy(false);}});
    $('v95TrafficWeekView')?.addEventListener('change',()=>{renderSchedule('ASIS');renderSchedule('TOBE')});
    $('v95TrafficBuild')?.addEventListener('click',()=>buildSimulation().catch(err=>{
      console.error('Trafik Kiriman V20.6:',err);
      const message=String(err?.message||err);
      const legacyDetailCacheName='pw_'+'detail_cache';
      const legacyDetailCacheError=new RegExp('no such table:\s*(?:temp\.)?'+legacyDetailCacheName,'i');
      if(legacyDetailCacheError.test(message)){
        setStatus('Simulasi gagal karena ada jalur/skrip lama yang masih meminta '+legacyDetailCacheName+'. Modul Trafik V20.6 aktif dan tidak memakai tabel itu. Pastikan index.html dan file Trafik V20.6 sudah sama-sama ter-deploy, lalu tutup tab lama dan tekan Ctrl+F5.',true);
      }else setStatus('Simulasi gagal: '+message,true);
    }));
    $('v95TrafficExport')?.addEventListener('click',async()=>{try{setBusy(true,'Menyiapkan DB LL dan workbook ekspor…');await exportWorkbook();setStatus('Workbook trafik berhasil diekspor. Sheet DB LL berisi DA TOBE, R TOBE, P TOBE per customer.')}catch(e){setStatus(e.message,true)}finally{setBusy(false)}});
    $('v95TrafficSave')?.addEventListener('click',async()=>{if(!currentPlanId)return setStatus('Bangun simulasi terlebih dahulu.',true);if(!planReferencesCurrent(currentPlan))return setStatus('Referensi DA-KEC atau Area ASP telah berubah. Bangun ulang simulasi sebelum menyimpan.',true);const name=$('v95TrafficPlanName').value,period=$('v95TrafficPeriod').value;db.run('UPDATE traffic_plans SET plan_name=?,period_label=?,target_min_da=?,target_max_da=?,km_same_district=?,km_different_district=?,updated_at=? WHERE id=?',[name,period,Number($('v95TrafficTargetMin').value||3),Number($('v95TrafficTargetMax').value||4),Number($('v95TrafficKmSame').value||5),Number($('v95TrafficKmDifferent').value||10),nowIso(),currentPlanId]);await persist();currentPlan=localRows('SELECT * FROM traffic_plans WHERE id=?',[currentPlanId])[0];loadPlans();setStatus('Pengaturan simulasi tersimpan ke SQLite dan antrean sinkronisasi.');});
    $('v95TrafficReloadRefs')?.addEventListener('click',()=>{loadRefs();renderAllTabsAndSummary();const restored=restorePlanForCurrentDepot();if(restored)setStatus('Referensi dan simulasi terakhir dimuat dari cache lokal.');else if(!refsAreDirty())setStatus('Referensi trafik dimuat. Bangun simulasi untuk memakai referensi terbaru.');});
  }
  function renderUi(){
    const host=$('v95TrafficModule');if(!host)return;
    host.innerHTML=`<style>
      #v95TrafficModule .v95-traffic-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px;padding:12px;background:#fff;border:1px solid var(--line);border-radius:11px}
      #v95TrafficModule label{font-size:11px;font-weight:700;color:var(--muted);display:flex;flex-direction:column;gap:4px}
      #v95TrafficModule input,#v95TrafficModule select{min-height:34px;padding:6px 8px;font-size:12px;min-width:0}
      #v95TrafficModule .v95-traffic-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}
      #v95TrafficModule .v95-traffic-tabs button{padding:8px 11px;font-size:11px}
      #v95TrafficModule .v95-traffic-tabs button.active{background:var(--blue);color:#fff}
      #v95TrafficModule [data-v95-traffic-panel][hidden]{display:none!important}
      #v95TrafficModule .v95-traffic-kpi{display:grid;grid-template-columns:repeat(5,minmax(90px,1fr));gap:8px}
      #v95TrafficModule .v95-traffic-kpi>div{background:#f6f8fc;border:1px solid var(--line);border-radius:9px;padding:9px}
      #v95TrafficModule .v95-traffic-kpi b{display:block;font-size:20px}
      #v95TrafficModule .v95-traffic-kpi small{font-size:10px;color:var(--muted)}
      #v95TrafficModule .v95-traffic-workload{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}
      #v95TrafficModule .v95-traffic-schedule{min-width:1480px;font-size:11px}
      #v95TrafficModule .v95-traffic-schedule th{white-space:nowrap}
      #v95TrafficModule .v95-traffic-dayitem{min-width:150px;max-width:210px;white-space:normal;line-height:1.3}
      #v95TrafficModule .v95-traffic-draggable{position:relative;padding-left:24px;border:1px dashed #9db6e7;border-radius:7px;background:#fbfdff;cursor:grab;user-select:none}
      #v95TrafficModule .v95-traffic-day-dropzone{min-width:155px;min-height:58px}
      #v95TrafficModule .v95-traffic-day-dropzone:empty{background:repeating-linear-gradient(135deg,#fafcff,#fafcff 6px,#f2f6fc 6px,#f2f6fc 12px)}
      #v95TrafficModule .v95-traffic-day-dropzone[data-v95-traffic-day-target]{transition:background .1s,outline .1s}
      #v95TrafficModule .v95-traffic-drag-handle{position:absolute;left:5px;top:5px;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;font-size:18px;font-weight:700;color:var(--blue,#315efb);cursor:grab;user-select:none;touch-action:none}
      #v95TrafficModule .v95-traffic-drag-handle:active{cursor:grabbing}
      #v95TrafficModule .v95-traffic-is-dragging{opacity:.42}
      #v95TrafficModule .v95-traffic-drop-target{outline:2px dashed var(--blue,#315efb);outline-offset:-2px;background:#edf4ff!important}
      #v95TrafficModule .v95-traffic-dayitem small{display:block;color:var(--muted);margin:2px 0}
      #v95TrafficModule .v95-traffic-dayitem .v95-traffic-item-note{color:#8a5a12;background:#fff7e6;padding:3px 5px;border-radius:5px;white-space:normal}
      #v95TrafficModule .v95-traffic-dayitem select{width:100%;min-width:130px;margin-top:3px}
      #v95TrafficModule .v95-traffic-note{font-size:11px;color:var(--muted);line-height:1.45;margin-top:8px}
      #v95TrafficModule #v95TrafficAreaTobeTable{overflow:visible}
      #v95TrafficModule .v95-traffic-area-intro{margin:0 0 10px}
      #v95TrafficModule .v95-traffic-area-top-grid{display:grid;grid-template-columns:minmax(400px,.95fr) minmax(0,1.35fr);gap:12px;align-items:stretch;margin-bottom:12px}
      #v95TrafficModule .v95-traffic-area-section{min-width:0;border:1px solid var(--line);border-radius:10px;background:#fff;padding:11px}
      #v95TrafficModule .v95-traffic-area-roster{align-self:stretch}
      #v95TrafficModule .v95-traffic-area-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 8px;font-size:12px}
      #v95TrafficModule .v95-traffic-area-section-head span{font-size:10px;color:var(--muted)}
      #v95TrafficModule .v95-traffic-area-roster-scroll,#v95TrafficModule .v95-traffic-area-cover-scroll{width:100%;overflow-x:auto;overflow-y:hidden}
      #v95TrafficModule .v95-traffic-area-roster table{width:100%;min-width:620px;font-size:10px}
      #v95TrafficModule .v95-traffic-area-roster th,#v95TrafficModule .v95-traffic-area-roster td{padding:7px 6px;white-space:nowrap}
      #v95TrafficModule .v95-traffic-area-roster code{font-size:9px}
      #v95TrafficModule .v95-traffic-area-cover{width:100%}
      #v95TrafficModule .v95-traffic-area-cover table{width:100%;min-width:640px}
      #v95TrafficModule .v95-traffic-admin-map-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:9px}
      #v95TrafficModule .v95-traffic-admin-map-head>div{display:flex;flex-direction:column;gap:2px}
      #v95TrafficModule .v95-traffic-admin-map-head span{font-size:11px;color:var(--muted)}
      #v95TrafficModule .v95-traffic-admin-map{height:540px;min-height:420px;width:100%;border:1px solid var(--line);border-radius:9px;overflow:hidden;background:#fff}
      #v95TrafficModule .v95-traffic-admin-map.leaflet-container{background:#fff!important}
      #v95TrafficModule .v95-traffic-admin-map .leaflet-pane{background:transparent}
      #v95TrafficModule .v95-traffic-map-popup{min-width:190px;font-size:12px;color:#172033}
      #v95TrafficModule .v95-traffic-map-popup-title{display:block;font-size:14px;margin-bottom:7px}
      #v95TrafficModule .v95-traffic-map-popup-row{display:flex;justify-content:space-between;gap:14px;padding:3px 0;border-bottom:1px solid #eef1f5}
      #v95TrafficModule .v95-traffic-map-popup-row span{color:#64748b}
      #v95TrafficModule .v95-traffic-map-popup-row strong{text-align:right}
      #v95TrafficModule .v95-traffic-map-popup-label{display:block;margin-top:9px;margin-bottom:4px;font-weight:700}
      #v95TrafficModule .v95-traffic-map-popup select{width:100%;min-width:0;padding:7px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#172033;font-size:12px}
      #v95TrafficModule .v95-traffic-map-popup small{display:block;margin-top:5px;color:#64748b;line-height:1.35}
      #v95TrafficModule .v95-traffic-admin-map-loading,#v95TrafficModule .v95-traffic-admin-map-empty{height:100%;min-height:150px;display:flex;align-items:center;justify-content:center;padding:18px;text-align:center;color:var(--muted);font-size:12px}
      #v95TrafficModule .v95-traffic-admin-map-info{font-size:11px;color:var(--muted);margin-top:8px;line-height:1.4}
      #v95TrafficModule .v95-traffic-admin-label{background:rgba(255,255,255,.9)!important;border:1px solid rgba(255,255,255,.95)!important;border-radius:4px!important;box-shadow:0 1px 3px rgba(15,23,42,.3)!important;color:#111827!important;font-size:10px!important;font-weight:750!important;padding:2px 4px!important;white-space:nowrap}
      #v95TrafficModule .v95-traffic-admin-label:before{display:none!important}
      #v95TrafficModule .v95-traffic-admin-legend{background:rgba(255,255,255,.96);border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;box-shadow:0 2px 8px rgba(15,23,42,.14);color:#172033;max-height:220px;overflow:auto;font-size:11px;line-height:1.55}
      #v95TrafficModule .v95-traffic-admin-legend>b{display:block;margin-bottom:4px}
      #v95TrafficModule .v95-traffic-admin-legend>div{display:flex;align-items:center;gap:6px;white-space:nowrap}
      #v95TrafficModule .v95-traffic-admin-legend i{display:inline-block;width:11px;height:11px;border:1px solid #64748b;border-radius:2px;flex:0 0 11px}
      @media(max-width:1050px){#v95TrafficModule .v95-traffic-area-top-grid{grid-template-columns:minmax(0,1fr)}#v95TrafficModule .v95-traffic-admin-map{height:470px;min-height:360px}}
      @media(max-width:620px){#v95TrafficModule .v95-traffic-area-section{padding:8px}#v95TrafficModule .v95-traffic-admin-map{height:410px;min-height:340px}#v95TrafficModule .v95-traffic-admin-label{font-size:9px!important}}
      #v95TrafficModule .v95-traffic-dbll-pager{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:11px;color:var(--muted)}
      #v95TrafficModule .v95-traffic-dbll-pager>div{display:flex;gap:6px}
      #v95TrafficModule .v95-traffic-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:end}
      #v95TrafficModule .v95-traffic-auto-tools,#v95TrafficModule .v95-traffic-shift-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:#f8fafc}
      #v95TrafficModule .v95-traffic-shift-tools{margin-bottom:12px}
      #v95TrafficModule .v95-traffic-formrow{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:10px 0;padding:10px;background:#f8fafc;border:1px solid var(--line);border-radius:8px}
      #v95TrafficModule .v95-traffic-formrow label{min-width:115px;flex:1}
      @media(max-width:850px){#v95TrafficModule .v95-traffic-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}#v95TrafficModule .v95-traffic-toolbar{align-items:stretch}#v95TrafficModule .v95-traffic-toolbar>*{flex:1 1 130px}}
    </style>
    <div class="sectiontitle"><div><h2>Trafik Kiriman</h2><span class="hint">Susunan kiriman otomatis dengan sumber customer dari CustomerStudio atau import Excel sheet DB LL.</span></div><span class="pill">CustomerStudio V95</span></div>
    <div class="notice"><b>Prinsip simulasi:</b> Pilih salah satu sumber customer: (1) Data aplikasi CustomerStudio, memakai aturan Pecah Wilayah yang sudah diterapkan; atau (2) Import Excel, yang hanya membaca sheet DB LL. Pada sumber Excel, ASIS memakai Kd DA/R/P dan TOBE memakai DA TOBE/R TOBE/P. Master ASP dan Area ASP TOBE tetap diambil dari referensi CustomerStudio. Simulasi dan switch rute hanya mengubah skenario Trafik, bukan assignment customer.</div>
    <div class="v95-traffic-toolbar">
      <label>Depo<select id="v95TrafficDepot"></select></label>
      <label>Metode sumber customer<select id="v95TrafficDbllSource"><option value="LIVE">Data aplikasi CustomerStudio</option><option value="EXCEL_DBLL">Import Excel · sheet DB LL</option></select></label>
      <label id="v95TrafficDbllFileWrap" style="display:none">Workbook Excel (hanya sheet DB LL)<input id="v95TrafficDbllFile" type="file" accept=".xlsx,.xls"></label>
      <span id="v95TrafficDbllFileStatus" class="hint" style="max-width:260px">CustomerStudio: mengambil data customer dari database aplikasi dan aturan Pecah Wilayah yang sudah diterapkan.</span>
      <label>Nama simulasi<input id="v95TrafficPlanName" value="Trafik ${esc(periodDefault())}" style="min-width:190px"></label>
      <label>Periode<input id="v95TrafficPeriod" value="${esc(periodDefault())}" style="min-width:130px"></label>
      <label>Target DA/ASP/hari<input id="v95TrafficTargetMin" type="number" min="1" max="20" value="3" style="width:64px"><small>Minimal</small></label>
      <label>Target maksimal<input id="v95TrafficTargetMax" type="number" min="1" max="20" value="4" style="width:64px"></label>
      <label>KM kecamatan sama<input id="v95TrafficKmSame" type="number" min="0" value="5" style="width:70px"></label>
      <label>KM beda kecamatan<input id="v95TrafficKmDifferent" type="number" min="0" value="10" style="width:70px"></label>
      <div class="v95-traffic-actions"><button id="v95TrafficBuild" type="button" class="primary">Bangun Simulasi</button><button id="v95TrafficSave" type="button">Simpan Perubahan</button><button id="v95TrafficExport" type="button">Export Excel</button></div>
      <label>Simulasi tersimpan<select id="v95TrafficPlanSelect" style="min-width:190px"></select></label>
      <button id="v95TrafficDeletePlan" type="button" disabled>Hapus Simulasi Terpilih</button>
      <button id="v95TrafficReloadRefs" type="button">Muat Referensi</button>
    </div>
    <div class="card" style="margin-bottom:12px"><div id="v95TrafficSummary" class="v95-traffic-kpi"><div><b>0</b><small>ASP</small></div></div></div>
    <div id="v95TrafficStatus" class="notice">Pilih metode sumber customer, siapkan Area ASP TOBE, lalu klik Bangun Simulasi.</div>
    <div class="v95-traffic-tabs">
      <button type="button" data-v95-traffic-tab="areaTobe" class="active">Area ASP TOBE</button><button type="button" data-v95-traffic-tab="detail">Detail Rute DA</button><button type="button" data-v95-traffic-tab="dbll">DB LL</button><button type="button" data-v95-traffic-tab="asis">Trafik ASIS</button><button type="button" data-v95-traffic-tab="tobe">Trafik TOBE</button><button type="button" data-v95-traffic-tab="changes">Perubahan</button>
      <label style="margin-left:auto">Pekan jadwal<select id="v95TrafficWeekView"><option value="1-3">Pekan 1-3</option><option value="2-4">Pekan 2-4</option></select></label>
    </div>
    <div data-v95-traffic-panel="areaTobe"><div class="panel"><div class="sectiontitle"><h3>Area ASP TOBE</h3><span class="hint">Daftar ASP dan kecamatan cover tujuan</span></div><div id="v95TrafficAreaTobeTable" class="tablewrap"></div></div></div>
    <div data-v95-traffic-panel="detail" hidden><div class="panel"><div class="sectiontitle"><h3>Detail Rute DA — Customer Aktif</h3><span class="hint">Langsung dari cache Detail Pecah Wilayah V95</span></div><div id="v95TrafficDetailTable" class="tablewrap"></div></div></div>
    <div data-v95-traffic-panel="dbll" hidden><div class="panel"><div class="sectiontitle"><h3>DB LL — Rincian DA/Rute/Pekan TOBE per Customer</h3><span class="hint">Sumber rincian untuk TRAFIK TOBE</span></div><div id="v95TrafficDbllTable" class="tablewrap"></div></div></div>
    <div data-v95-traffic-panel="asis" hidden><div class="panel"><div class="sectiontitle"><h3>Susunan Trafik ASIS</h3><span class="hint">Rute DA sebelum simulasi Pecah Wilayah</span></div><div id="v95TrafficAsisTable"></div></div></div>
    <div data-v95-traffic-panel="tobe" hidden><div class="panel"><div class="sectiontitle"><h3>Susunan Trafik TOBE</h3><span class="hint">Rute DA setelah RKP/DA-KEC TOBE</span></div><div id="v95TrafficTobeTable"></div></div></div>
    <div data-v95-traffic-panel="changes" hidden><div class="panel"><div class="sectiontitle"><h3>Perubahan ASIS → TOBE</h3><span class="hint">Rincian DA, rute, pekan, ASP, kecamatan dan customer yang berubah</span></div><div id="v95TrafficChangesTable" class="tablewrap"></div></div></div>
    <div class="v95-traffic-note">Estimasi perjalanan memakai nilai KM yang diisi pada Area ASP TOBE; target pemerataan 3–4 DA per ASP/hari menjadi indikator beban, bukan alasan memindahkan DA ke luar cover. ASP dapat dikoreksi manual melalui dropdown pada tabel Trafik ASIS maupun TOBE.</div>`;
    bind();fillDepots();loadRefs();loadPlans();renderAllTabsAndSummary();
    const restored=restorePlanForCurrentDepot();
    if(!currentRefs.aspTobe.length)setStatus('Area ASP TOBE belum disiapkan. Tambahkan ASP dan kecamatan cover, kemudian klik Bangun Simulasi.');
    else if(!currentRefs.areasTobe.length)setStatus('Roster ASP TOBE tersedia. Tambahkan kecamatan cover untuk mulai memetakan trafik.');
    else if(!restored&&!refsAreDirty())setStatus('Area ASP TOBE siap. Klik Bangun Simulasi untuk mengambil data terbaru dari Detail Pecah Wilayah V95.');
  }
  function open(){
    if(!db){setStatus('Buka database utama terlebih dahulu.');return;}
    ensureTrafficLocalTables();
    if(!$('v95TrafficModule')?.dataset.ready){renderUi();$('v95TrafficModule').dataset.ready='1';}
    else{fillDepots();loadRefs();loadPlans();renderAllTabsAndSummary();restorePlanForCurrentDepot();}
  }
  // Public, read-only data bridge for the Route Planner module.
  // It exposes the same DB LL resolution used by Trafik Kiriman, without
  // requiring Route Planner to duplicate the Pecah Wilayah SQL rules.
  function routePlannerPlans(depo){
    ensureTrafficLocalTables();
    return localRows(`SELECT p.id,p.depo,p.plan_name,p.period_label,p.status,p.created_at,p.updated_at,
      (SELECT COUNT(*) FROM traffic_plan_items i WHERE i.plan_id=p.id AND i.scenario IN ('ASIS','TOBE')) item_count
      FROM traffic_plans p WHERE upper(trim(p.depo))=upper(trim(?))
      ORDER BY COALESCE(p.updated_at,p.created_at) DESC,p.created_at DESC`,[depo]);
  }
  function routePlannerDbllAsis(depo){
    const required=['assignments','customers','sales'];
    const divisionExpr="upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(s.divisi),''),'')))";
    const existing=new Set(localRows("SELECT name FROM sqlite_master WHERE type='table'").map(x=>String(x.name)));
    const missing=required.filter(x=>!existing.has(x));
    if(missing.length)throw new Error(`Tabel Customer Aktif belum tersedia (${missing.join(', ')}).`);
    // Sama dengan kriteria customer aktif pada halaman Data Customer:
    // divisi AB2/AB3/AB4/SPC BB dan HP/Rute 1–6.
    return localRows(`SELECT a.assignment_id,a.customer_code,
      COALESCE(NULLIF(trim(c.customer_label),''),a.customer_label,a.customer_code) customer_label,
      COALESCE(NULLIF(trim(a.alamat),''),c.alamat,'') alamat,
      COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') district_label,
      COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') kelurahan,
      COALESCE(NULLIF(trim(a.lk),''),c.lk,'') lk,
      COALESCE(NULLIF(trim(a.nuk),''),c.nuk,'') nuk,
      a.hp route_no,a.minggu week_code,a.da_code da_code,
      COALESCE(NULLIF(trim(s.nama_da),''),NULLIF(trim(a.nama_da),''),a.da_code) da_name,
      a.urut,COALESCE(NULLIF(trim(a.gps),''),NULLIF(trim(c.gps),''),'') gps,
      COALESCE(a.gps_lat,c.gps_lat) gps_lat,COALESCE(a.gps_lon,c.gps_lon) gps_lon,a.hb,c.no_identitas,
      COALESCE(NULLIF(trim(a.status_customer),''),c.status_customer,'') status_customer,
      COALESCE(NULLIF(trim(a.tipe_rute),''),c.tipe_rute,'') tipe_rute,
      a.depo,a.area,a.team,COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(s.divisi),''),'') divisi
      FROM assignments a
      JOIN customers c ON c.customer_code=a.customer_code
      LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))
      WHERE upper(trim(COALESCE(a.depo,'')))=upper(trim(?))
        AND ${divisionExpr} IN ('AB2','AB3','AB4','SPC BB','HGT')
        AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
      ORDER BY CASE ${divisionExpr} WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 9 END,
        COALESCE(s.display_order,2147483647),a.da_code,CAST(trim(a.hp) AS INTEGER),a.minggu,a.customer_code,a.assignment_id`,[depo]);
  }
  function routePlannerAspData(depo,scenario){
    const tobe=String(scenario||'ASIS').toUpperCase()==='TOBE';
    const metaTable=tobe?'traffic_asp_tobe':'traffic_asp';
    const areaTable=tobe?'traffic_asp_area_tobe':'traffic_asp_area';
    const aspMeta=localRows(`SELECT asp_code,asp_name,nopol,vehicle_type,depo,active,display_order
      FROM ${metaTable} WHERE upper(trim(depo))=upper(trim(?)) AND COALESCE(active,1)=1
      ORDER BY display_order,asp_code`,[depo]);
    const areaRows=localRows(`SELECT a.asp_code,COALESCE(m.asp_name,a.asp_code) asp_name,
      m.nopol,m.vehicle_type,a.depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km,a.source_order
      FROM ${areaTable} a LEFT JOIN ${metaTable} m ON m.depo=a.depo AND m.asp_code=a.asp_code
      WHERE upper(trim(a.depo))=upper(trim(?)) ORDER BY a.source_order,a.asp_code,a.district_label`,[depo]);
    return {aspMeta,areaRows};
  }
  async function routePlannerGetData(args={}){
    ensureTrafficLocalTables();
    const depo=String(args.depo||'').trim();
    const planId=String(args.planId||'').trim();
    const requestedDbllSource=String(args.dbllSource||'ASIS').trim().toUpperCase();
    const dbllSource=['TOBE','TRAFFIC_TOBE'].includes(requestedDbllSource)?requestedDbllSource:'ASIS';
    // The post-switch DB LL source always uses the current saved Trafik TOBE schedule.
    const trafficScenario=dbllSource==='TRAFFIC_TOBE'?'TOBE':(String(args.trafficScenario||'ASIS').toUpperCase()==='TOBE'?'TOBE':'ASIS');
    const areaScenario=String(args.areaScenario||trafficScenario).toUpperCase()==='TOBE'?'TOBE':'ASIS';
    if(!depo)throw new Error('Pilih depo sumber CustomerStudio.');
    if(!planId)throw new Error('Pilih simulasi Trafik Kiriman untuk sumber jadwal ASP.');
    const plan=localRows('SELECT * FROM traffic_plans WHERE id=? AND upper(trim(depo))=upper(trim(?))',[planId,depo])[0];
    if(!plan)throw new Error('Simulasi Trafik tidak ditemukan untuk depo yang dipilih.');
    const allPlanItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[planId]);
    const trafficItems=allPlanItems.filter(x=>x.scenario===trafficScenario&&Number(x.route_no)>=1&&Number(x.route_no)<=6);
    if(!trafficItems.length)throw new Error('Simulasi '+(plan.plan_name||planId)+' belum memiliki jadwal Trafik '+trafficScenario+'.');

    // DB LL owns each customer's DA/R/P. For the post-switch source, start from
    // the exact DB LL used to build this saved plan, then apply the same change
    // rows used by the Trafik Kiriman DB LL tab. Never substitute another source.
    let dbllRows,changeConflicts=0,trafficShiftRows=0;
    if(dbllSource==='TOBE'||dbllSource==='TRAFFIC_TOBE'){
      if(String(plan.source_mode||'').toUpperCase()==='EXCEL_DBLL'){
        const savedSource=localRows('SELECT rows_json FROM traffic_plan_dbll_source WHERE plan_id=? LIMIT 1',[planId])[0];
        try{dbllRows=savedSource?JSON.parse(savedSource.rows_json||'[]'):[];}catch(_){dbllRows=[];}
        if(!Array.isArray(dbllRows)||!dbllRows.length)
          throw new Error('DB LL Excel yang dipakai simulasi ini tidak ditemukan pada salinan tersimpan. Bangun ulang simulasi dari file Excel DB LL yang sama.');
        dbllRows=dbllRows.filter(x=>String(x.depo||'').trim().toUpperCase()===depo.toUpperCase());
      }else{
        dbllRows=await queryTrafficDbllRows(depo,true,true);
        const coordRows=localRows(
          "SELECT a.assignment_id, COALESCE(a.gps_lat,c.gps_lat) gps_lat, COALESCE(a.gps_lon,c.gps_lon) gps_lon, "+
          "COALESCE(NULLIF(trim(a.gps),''),NULLIF(trim(c.gps),''),'') gps "+
          "FROM assignments a LEFT JOIN customers c ON c.customer_code=a.customer_code "+
          "LEFT JOIN sales sdiv ON upper(trim(sdiv.da_code))=upper(trim(a.da_code)) "+
          "WHERE upper(trim(COALESCE(a.depo,'')))=upper(trim(?)) "+
          "AND upper(trim(COALESCE(NULLIF(trim(a.divisi),''),NULLIF(trim(sdiv.divisi),''),''))) IN ('AB2','AB3','AB4','SPC BB','HGT') "+
          "AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6",
          [depo]
        );
        const coordById=new Map(coordRows.map(x=>[Number(x.assignment_id),x]));
        dbllRows=dbllRows.map(x=>({...x,...(coordById.get(Number(x.assignment_id))||{})}));
      }
      if(dbllSource==='TRAFFIC_TOBE'){
        const baselineRows=dbllRows;
        const applied=applyCurrentChangesToDbll(dbllRows,allPlanItems);
        dbllRows=applied.rows;
        changeConflicts=Number(applied.conflicts||0);
        trafficShiftRows=dbllRows.reduce((count,row,index)=>{
          const before=baselineRows[index]||{};
          const changed=String(row.da_tobe||'')!==String(before.da_tobe||'')||
            String(row.rute_tobe||'')!==String(before.rute_tobe||'')||
            normalizeWeek(row.pekan_tobe)!==normalizeWeek(before.pekan_tobe);
          return count+(changed?1:0);
        },0);
      }
    }else{
      dbllRows=routePlannerDbllAsis(depo);
    }

    const customerRows=[];
    const usesTobeDbll=dbllSource!=='ASIS';
    for(const r of dbllRows){
      const code=String(r.customer_code||'').trim();
      const label=String(r.customer_label||'').trim();
      const route=String(usesTobeDbll?r.rute_tobe:r.route_no||'').trim();
      const rawWeek=String(usesTobeDbll?r.pekan_tobe:r.week_code||'').replace(/\s/g,'').replace(/[–—−]/g,'-');
      const slots=rawWeek==='1-2-3-4'?['1-3','2-4']:[rawWeek];
      const sales=String(usesTobeDbll?r.da_tobe:r.da_code||'').trim();
      if(!code||!sales||Number(route)<1||Number(route)>6)continue;
      for(const week of slots){
        if(!['1-3','2-4'].includes(week))continue;
        customerRows.push({
          code,name:label.toUpperCase().startsWith((code+'-').toUpperCase())?label.slice(code.length+1):label,
          address:String(r.alamat||''),kecamatan:String(r.district_label||''),kelurahan:String(r.kelurahan||''),
          lk:String(r.lk||''),nuk:String(r.nuk||''),route,week,sales,
          daName:String(usesTobeDbll?(r.da_name_asis||r.da_tobe_label||r.da_asis_label||r.da_tobe||r.da_asis):(r.da_name||r.da_code||'')),
          depo:String(r.depo||depo),area:String(r.area||''),team:String(r.team||''),divisi:String(r.divisi||''),
          urut:r.urut||'',gps:String(r.gps||''),gpsLat:r.gps_lat??null,gpsLon:r.gps_lon??null,
          hb:r.hb||'',noIdentitas:r.no_identitas||'',assignmentId:r.assignment_id??null,
          statusCustomer:String(r.status_customer||''),tipeRute:String(r.tipe_rute||'')
        });
      }
    }
    const areaData=routePlannerAspData(depo,areaScenario);
    const trafficAspData=routePlannerAspData(depo,trafficScenario);
    const byCode=new Map(trafficAspData.aspMeta.map(x=>[String(x.asp_code),x]));
    for(const item of trafficItems){
      if(item.asp_code&&!byCode.has(String(item.asp_code))){
        const fallback=localRows(`SELECT asp_code,asp_name,nopol,vehicle_type,depo,active,display_order FROM ${trafficScenario==='TOBE'?'traffic_asp_tobe':'traffic_asp'} WHERE depo=? AND asp_code=? LIMIT 1`,[depo,item.asp_code])[0];
        if(fallback)byCode.set(String(item.asp_code),fallback);
      }
    }
    const dbllSourceLabel=dbllSource==='TRAFFIC_TOBE'?'DB LL Hasil Trafik TOBE · setelah perubahan/switch':(dbllSource==='TOBE'?'Pecah Wilayah TOBE':'Data Customer Aktif · AB2/AB3/AB4/SPC BB/HGT');
    return {
      depo,plan,dbllSource,dbllSourceLabel,trafficScenario,areaScenario,customerRows,
      trafficItems,areaAspMeta:areaData.aspMeta,areaRows:areaData.areaRows,
      trafficAspMeta:[...byCode.values()],
      counts:{dbllRows:dbllRows.length,customerRows:customerRows.length,trafficRows:trafficItems.length,areaRows:areaData.areaRows.length,aspCount:trafficAspData.aspMeta.length,changeConflicts,trafficShiftRows}
    };
  }
  window.v95RoutePlannerBridge={
    getDepots:()=>{ensureTrafficLocalTables();return depotOptions();},
    getPlans:(depo)=>routePlannerPlans(depo),
    getData:routePlannerGetData
  };

  window.v95TrafficOpen=open;
  window.v95TrafficRefresh=(depo)=>{markRefsDirty('Referensi DA/KEC atau ASP Cover dari Pecah Wilayah berubah. Bangun ulang simulasi Trafik TOBE sebelum menyimpan atau export.',depo||currentDepot()||'*');};
  window.v95TrafficMasterAspChanged=(depo)=>{const scope=depo||currentDepot()||'*';markRefsDirty('Master ASP berubah. Area ASP TOBE diperbarui; bangun ulang simulasi Trafik sebelum menyimpan atau export.',scope);};
})();
