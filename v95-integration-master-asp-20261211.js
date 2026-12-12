/* CustomerStudio V95 V20.12.30 — Master ASP + Master Kecamatan dropdown integration.
   Reuses traffic_asp_tobe and traffic_asp_area_tobe so Trafik Kiriman and
   Route Planner read one authoritative roster/cover dataset. */
(function installV95MasterAsp(){
  'use strict';
  if(window.__v95MasterAspInstalled)return;
  window.__v95MasterAspInstalled=true;
  window.__v95MasterAspVersion='20.12.30';
  const $=id=>document.getElementById(id);
  const esc=s=>typeof window.v95Esc==='function'?window.v95Esc(s):String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=s=>String(s??'').trim();
  const norm=s=>clean(s).toUpperCase().replace(/\s+/g,' ');
  const keyDistrict=s=>norm(s).replace(/^\d+\s*[-.]\s*/,'').replace(/^KEC(?:AMATAN)?\s+/,'').replace(/[.,]/g,' ').replace(/\s+/g,' ').trim();
  const safeCode=s=>{
    const x=norm(s).replace(/[^A-Z0-9]/g,'');
    if(/^ASP\d+$/.test(x))return x;
    const m=x.match(/ASP(\d+)/);return m?'ASP'+m[1]:x;
  };
  const kineFromNopol=s=>norm(s).replace(/[^A-Z0-9]/g,'')+'KINE';
  const fmt=n=>Number(n||0).toLocaleString('id-ID');
  const stamp=()=>new Date().toISOString();
  const localRows=(sql,params=[])=>rows(sql,params);
  const ownerScope=()=>{
    try{return String(window.v95GetAccessContext?.()?.owner_id||window.v95GetAccessContext?.()?.ownerId||(typeof v95Session!=='undefined'&&v95Session?.user?.id)||localStorage.getItem('cdsV95CacheOwner')||'local').trim();}
    catch(_){return 'local';}
  };
  const makeId=(kind,depo,key)=>`${ownerScope()}|MASTER_ASP|${kind}|${norm(depo)}|${String(key||'').replace(/\|/g,'-')}`;
  const VEHICLES=['DOUBLE','ENGKEL','L300'];
  const SEED_DEPO='2612-CLC';
  const SEED_ROSTER=[
    {asp_code:'ASP1',asp_name:'Nur',nopol:'B 9676 BCM',vehicle_type:'ENGKEL'},
    {asp_code:'ASP2',asp_name:'Indra',nopol:'H 1563 QW',vehicle_type:'ENGKEL'},
    {asp_code:'ASP3',asp_name:'Firman',nopol:'H 1373 TW',vehicle_type:'DOUBLE'},
    {asp_code:'ASP4',asp_name:'Eko',nopol:'H 1726 NY',vehicle_type:'L300'},
    {asp_code:'ASP5',asp_name:'Tofik',nopol:'H 8279 MQ',vehicle_type:'DOUBLE'}
  ];
  // First row of the duplicate 11-SIDAREJA in the supplied AREA ASP sheet is retained.
  const SEED_AREAS=[
    ['02-WANGON','1777','ASP1',10],['03-JATILAWANG','629','ASP1',17],['04-RAWALO','211','ASP1',20],['14-AJIBARANG','1144','ASP1',22],['15-GUMELAR','849','ASP1',32],['16-PEKUNCEN','689','ASP1',30],
    ['16-DAYEUHLUHUR','448','ASP2',82],['15-WANAREJA','880','ASP2',65],['14-MAJENANG','2590','ASP2',59],['13-CIMANGGU','346','ASP2',48],['12-KARANGPUCUNG','586','ASP2',37],['01-LUMBIR','504','ASP2',25],
    ['18-CIPARI','796','ASP3',61],['11-SIDAREJA','620','ASP3',52],['01-KEDUNGREJA','1187','ASP3',60],['19-PATIMUAN','481','ASP3',68],['10-GANDRUNGMANGU','1137','ASP3',50],['20-BANTARSARI','521','ASP3',45],['09-KAWUNGANTEN','1521','ASP3',37],
    ['21-CILACAP SELATAN','1823','ASP4',37],['22-CILACAP TENGAH','1262','ASP4',32],['23-CILACAP UTARA','669','ASP4',27],['02-KESUGIHAN','823','ASP4',30],['08-JERUKLEGI','732','ASP4',25],
    ['17-SAMPANG','664','ASP5',28],['07-MAOS','605','ASP5',32],['03-ADIPALA','834','ASP5',40],['06-KROYA','123','ASP5',42],['04-BINANGUN','670','ASP5',46],['05-NUSAWUNGU','697','ASP5',57]
  ].map((x,i)=>({district_label:x[0],podes:x[1],asp_code:x[2],distance_km:x[3],source_order:i+1}));

  function ensureTables(){
    if(!db)throw new Error('Database CustomerStudio belum siap.');
    db.exec(`CREATE TABLE IF NOT EXISTS traffic_asp_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_area_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT);
      CREATE INDEX IF NOT EXISTS idx_traffic_asp_tobe_depo ON traffic_asp_tobe(depo,active,display_order);
      CREATE INDEX IF NOT EXISTS idx_traffic_area_tobe_lookup ON traffic_asp_area_tobe(depo,district_key,asp_code);
      CREATE TABLE IF NOT EXISTS _v95_master_asp_sync_state(
        depo TEXT PRIMARY KEY,
        dirty INTEGER NOT NULL DEFAULT 0,
        delete_remote INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT
      );`);
    const syncCols=localRows('PRAGMA table_info(_v95_master_asp_sync_state)').map(x=>String(x.name));
    if(!syncCols.includes('delete_remote'))db.run('ALTER TABLE _v95_master_asp_sync_state ADD COLUMN delete_remote INTEGER NOT NULL DEFAULT 0');
    const areaCols=localRows('PRAGMA table_info(traffic_asp_area_tobe)').map(x=>String(x.name));
    if(!areaCols.includes('kemendagri'))db.run('ALTER TABLE traffic_asp_area_tobe ADD COLUMN kemendagri TEXT');
  }
  function masterAspMarkDirty(depo){
    const key=clean(depo);if(!key)return;
    db.run('INSERT INTO _v95_master_asp_sync_state(depo,dirty,updated_at) VALUES(?,1,?) ON CONFLICT(depo) DO UPDATE SET dirty=1,updated_at=excluded.updated_at',[key,stamp()]);
  }
  function masterAspClearDirty(depo){
    db.run('INSERT INTO _v95_master_asp_sync_state(depo,dirty,updated_at) VALUES(?,0,?) ON CONFLICT(depo) DO UPDATE SET dirty=0,updated_at=excluded.updated_at',[clean(depo),stamp()]);
  }
  function masterAspDirtyDepots(){
    return localRows('SELECT depo FROM _v95_master_asp_sync_state WHERE dirty=1 ORDER BY depo').map(x=>clean(x.depo)).filter(Boolean);
  }
  async function masterAspFetchRemote(client,table,owner,depo){
    const out=[];let offset=0;
    for(;;){
      let query=client.from(table).select('*').eq('owner_id',owner);
      if(depo)query=query.eq('depo',depo);
      query=query.order('id',{ascending:true}).range(offset,offset+999);
      const {data,error}=await query;
      if(error)throw new Error('Gagal membaca '+table+' dari Turso: '+error.message);
      const rows=Array.isArray(data)?data:[];
      out.push(...rows);offset+=rows.length;
      if(rows.length<1000)break;
    }
    return out;
  }
  function masterAspApplyRemoteTable(table,depo,records){
    const cols=localRows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
    db.run('DELETE FROM "'+table+'" WHERE upper(trim(depo))=upper(trim(?))',[depo]);
    if(!records.length)return;
    const statement=db.prepare('INSERT OR REPLACE INTO "'+table+'" ('+cols.map(c=>'"'+c+'"').join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')');
    try{
      for(const row of records){
        const values=cols.map(c=>row[c]===undefined?null:row[c]);
        statement.run(values);
      }
    }finally{statement.free();}
  }
  async function loadMasterAspFromCloud(){
    ensureTables();
    const access=window.v95GetAccessContext?.()||{};
    const client=access.client||window.v95GetSupabaseClient?.();
    const owner=String(access.owner_id||access.ownerId||'').trim();
    if(!client||!owner)throw new Error('Sesi login atau owner_id belum siap untuk mengambil Master ASP dari Turso.');
    const tables=['traffic_asp_tobe','traffic_asp_area_tobe'];
    const remote={};
    for(const table of tables)remote[table]=await masterAspFetchRemote(client,table,owner,'');
    const dirty=new Set(masterAspDirtyDepots().map(x=>x.toUpperCase()));
    const localDepots=new Set(depots().map(x=>x.toUpperCase()));
    const remoteDepots=new Set();
    for(const table of tables)for(const row of remote[table])if(clean(row.depo))remoteDepots.add(clean(row.depo).toUpperCase());
    const all=new Set([...localDepots,...remoteDepots]);
    let pulled=0,preserved=0,localOnly=0;
    for(const key of all){
      const depo=[...remote[tables[0]],...remote[tables[1]]].find(r=>clean(r.depo).toUpperCase()===key)?.depo
        ||[...depots()].find(d=>d.toUpperCase()===key)||key;
      if(dirty.has(key)){preserved++;continue;}
      const hasRemote=remoteDepots.has(key);
      const localCount=Number(localRows('SELECT (SELECT COUNT(*) FROM traffic_asp_tobe WHERE upper(trim(depo))=upper(trim(?))) + (SELECT COUNT(*) FROM traffic_asp_area_tobe WHERE upper(trim(depo))=upper(trim(?))) n',[depo,depo])[0]?.n||0);
      if(!hasRemote){
        if(localCount){masterAspMarkDirty(depo);localOnly++;preserved++;}
        continue;
      }
      const roster=remote.traffic_asp_tobe.filter(r=>clean(r.depo).toUpperCase()===key);
      const areas=remote.traffic_asp_area_tobe.filter(r=>clean(r.depo).toUpperCase()===key);
      db.run('BEGIN');
      try{
        masterAspApplyRemoteTable('traffic_asp_tobe',depo,roster);
        masterAspApplyRemoteTable('traffic_asp_area_tobe',depo,areas);
        db.run('COMMIT');
      }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
      pulled+=roster.length+areas.length;
    }
    if(pulled&&typeof persist==='function')await persist();
    return {pulled,preserved,localOnly,remoteDepots:remoteDepots.size};
  }
  function masterAspMarkDirty(depo,allowRemoteDelete=true){
    const key=clean(depo);if(!key)return;
    db.run('INSERT INTO _v95_master_asp_sync_state(depo,dirty,delete_remote,updated_at) VALUES(?,1,?,?) ON CONFLICT(depo) DO UPDATE SET dirty=1,delete_remote=excluded.delete_remote,updated_at=excluded.updated_at',[key,allowRemoteDelete?1:0,stamp()]);
  }
  function masterAspClearDirty(depo){
    db.run('INSERT INTO _v95_master_asp_sync_state(depo,dirty,delete_remote,updated_at) VALUES(?,0,0,?) ON CONFLICT(depo) DO UPDATE SET dirty=0,delete_remote=0,updated_at=excluded.updated_at',[clean(depo),stamp()]);
  }
  function masterAspDirtyStates(){
    return localRows('SELECT depo,delete_remote FROM _v95_master_asp_sync_state WHERE dirty=1 ORDER BY depo');
  }
  function masterAspDirtyDepots(){
    return masterAspDirtyStates().map(x=>clean(x.depo)).filter(Boolean);
  }
  async function masterAspFetchRemote(client,table,owner,depo){
    const result=[];let offset=0;
    for(;;){
      let query=client.from(table).select('*').eq('owner_id',owner);
      if(depo)query=query.eq('depo',depo);
      const response=await query.order('id',{ascending:true}).range(offset,offset+999);
      if(response.error)throw new Error('Gagal membaca '+table+' dari Turso: '+response.error.message);
      const batch=Array.isArray(response.data)?response.data:[];
      result.push(...batch);offset+=batch.length;
      if(batch.length<1000)break;
    }
    return result;
  }
  function masterAspLocalMatchesRemote(local,remote,table){
    const columns=localRows('PRAGMA table_info("'+table+'")').map(x=>String(x.name)).filter(c=>c!=='updated_at');
    const byId=new Map(remote.map(row=>[String(row.id),row]));
    for(const item of local){
      const cloud=byId.get(String(item.id));
      if(!cloud)return false;
      for(const col of columns)if(String(item[col]??'')!==String(cloud[col]??''))return false;
    }
    return true;
  }
  function masterAspApplyCloudTable(table,depo,records){
    const columns=localRows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
    const oldIds=localRows('SELECT id FROM "'+table+'" WHERE upper(trim(depo))=upper(trim(?))',[depo]).map(x=>String(x.id));
    db.run('DELETE FROM "'+table+'" WHERE upper(trim(depo))=upper(trim(?))',[depo]);
    if(records.length){
      const statement=db.prepare('INSERT OR REPLACE INTO "'+table+'" ('+columns.map(c=>'"'+c+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
      try{for(const record of records)statement.run(columns.map(c=>record[c]===undefined?null:record[c]));}
      finally{statement.free();}
    }
    // These are authoritative cloud-applied rows, not new local edits.
    for(const id of [...oldIds,...records.map(r=>String(r.id))]){
      db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,JSON.stringify(String(id))]);
    }
  }
  async function loadMasterAspFromCloud(){
    ensureTables();
    const access=window.v95GetAccessContext?.()||{};
    const client=access.client||window.v95GetSupabaseClient?.();
    const owner=String(access.owner_id||access.ownerId||'').trim();
    if(!client||!owner)throw new Error('Sesi login atau owner_id belum siap untuk mengambil Master ASP dari Turso.');
    const remoteRoster=await masterAspFetchRemote(client,'traffic_asp_tobe',owner,'');
    const remoteAreas=await masterAspFetchRemote(client,'traffic_asp_area_tobe',owner,'');
    const dirty=new Set(masterAspDirtyDepots().map(x=>x.toUpperCase()));
    const all=new Set([...remoteRoster,...remoteAreas].map(x=>clean(x.depo).toUpperCase()).filter(Boolean));
    for(const depo of depots())all.add(clean(depo).toUpperCase());
    let pulled=0,preserved=0,legacyLocal=0;
    for(const key of all){
      const depo=[...remoteRoster,...remoteAreas].find(x=>clean(x.depo).toUpperCase()===key)?.depo
        ||depots().find(x=>clean(x).toUpperCase()===key)||key;
      if(dirty.has(key)){preserved++;continue;}
      const cloudRoster=remoteRoster.filter(x=>clean(x.depo).toUpperCase()===key);
      const cloudAreas=remoteAreas.filter(x=>clean(x.depo).toUpperCase()===key);
      const localRoster=localRows('SELECT * FROM traffic_asp_tobe WHERE upper(trim(depo))=upper(trim(?))',[depo]);
      const localAreas=localRows('SELECT * FROM traffic_asp_area_tobe WHERE upper(trim(depo))=upper(trim(?))',[depo]);
      const localCount=localRoster.length+localAreas.length;
      if(!cloudRoster.length&&!cloudAreas.length){
        if(localCount){masterAspMarkDirty(depo,false);preserved++;legacyLocal++;}
        continue;
      }
      // Preserve old local edits that were made before dirty tracking existed.
      if(localCount&&(localRoster.length!==cloudRoster.length||localAreas.length!==cloudAreas.length
        ||!masterAspLocalMatchesRemote(localRoster,cloudRoster,'traffic_asp_tobe')
        ||!masterAspLocalMatchesRemote(localAreas,cloudAreas,'traffic_asp_area_tobe'))){
        masterAspMarkDirty(depo,false);preserved++;legacyLocal++;continue;
      }
      db.run('BEGIN');
      try{
        masterAspApplyCloudTable('traffic_asp_tobe',depo,cloudRoster);
        masterAspApplyCloudTable('traffic_asp_area_tobe',depo,cloudAreas);
        db.run('COMMIT');
      }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
      pulled+=cloudRoster.length+cloudAreas.length;
    }
    if(pulled&&typeof persist==='function')await persist();
    return {pulled,preserved,legacyLocal};
  }
  function masterAspPendingQueue(table,id){
    const key=JSON.stringify(String(id));
    return localRows('SELECT op FROM _v95_change_queue WHERE table_name=? AND pk_json=? LIMIT 1',[table,key])[0]?.op||'';
  }
  function masterAspRecordEqual(local,remote,table){
    const columns=localRows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
    return columns.every(col=>String(local[col]??'')===String(remote[col]??''));
  }
  function masterAspRowTime(row){
    return Date.parse(row?.updated_at||row?.imported_at||row?.created_at||'')||0;
  }
  function masterAspApplyRemoteRows(table,records){
    const columns=localRows('PRAGMA table_info("'+table+'")').map(x=>String(x.name));
    const statement=db.prepare('INSERT OR REPLACE INTO "'+table+'" ('+columns.map(c=>'"'+c+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
    let applied=0,keptPending=0,keptNewer=0;
    try{
      for(const remote of records){
        const id=String(remote.id);
        const pending=masterAspPendingQueue(table,id);
        if(pending==='D'){keptPending++;continue;}
        const local=localRows('SELECT * FROM "'+table+'" WHERE id=? LIMIT 1',[id])[0];
        if(local&&pending==='U'&&masterAspRowTime(local)>masterAspRowTime(remote)){
          keptNewer++;continue;
        }
        if(!local||!masterAspRecordEqual(local,remote,table)){
          statement.run(columns.map(c=>remote[c]===undefined?null:remote[c]));
          applied++;
        }
        // A cloud row that is now authoritative should not echo back as a new
        // local write through the SQLite trigger queue.
        db.run('DELETE FROM _v95_change_queue WHERE table_name=? AND pk_json=?',[table,JSON.stringify(id)]);
      }
    }finally{statement.free();}
    return {applied,keptPending,keptNewer};
  }
  async function syncMasterAspToCloud(){
    ensureTables();
    const access=window.v95GetAccessContext?.()||{};
    const client=access.client||window.v95GetSupabaseClient?.();
    const owner=String(access.owner_id||access.ownerId||'').trim();
    if(!client||!owner)throw new Error('Koneksi Turso atau identitas Owner belum siap. Login ulang sebelum sinkronisasi.');
    // Flush V95's row-level queue first. Deletes are handled by the shared
    // change queue; this module never infers deletions from a partial local list.
    if(typeof v95SyncChanges==='function'&&v95CloudReady)await v95SyncChanges();

    const dirty=new Set(masterAspDirtyDepots().map(x=>x.toUpperCase()));
    const targets=new Map();
    for(const depo of depots())targets.set(clean(depo).toUpperCase(),depo);
    for(const depo of masterAspDirtyDepots())targets.set(clean(depo).toUpperCase(),depo);
    if(!targets.size)throw new Error('Tidak ada Depo Master ASP lokal untuk disinkronkan.');
    const tables=[
      {name:'traffic_asp_tobe',label:'Roster ASP TOBE'},
      {name:'traffic_asp_area_tobe',label:'Kecamatan Cover'}
    ];
    const summary=[];
    let appliedRemote=0,keptPending=0,keptNewer=0,skippedOlder=0;
    for(const [key,depo] of targets){
      for(const table of tables){
        const local=localRows('SELECT * FROM "'+table.name+'" WHERE upper(trim(depo))=upper(trim(?)) ORDER BY id',[depo]);
        const remote=await masterAspFetchRemote(client,table.name,owner,depo);
        const remoteById=new Map(remote.map(row=>[String(row.id),row]));
        const send=[];
        for(const row of local){
          const pending=masterAspPendingQueue(table.name,row.id);
          if(pending==='D')continue;
          const cloud=remoteById.get(String(row.id));
          if(!cloud){send.push(row);continue;}
          if(masterAspRecordEqual(row,cloud,table.name))continue;
          // Newer timestamp wins. A missing/equal timestamp with different data
          // is ambiguous, so prefer the cloud row rather than overwrite it.
          if(masterAspRowTime(row)>masterAspRowTime(cloud))send.push(row);
          else skippedOlder++;
        }
        for(let i=0;i<send.length;i+=100){
          const payload=send.slice(i,i+100).map(row=>({...row,owner_id:owner}));
          const response=await client.from(table.name).upsert(payload,{onConflict:'id'});
          if(response.error)throw new Error('Gagal mengirim '+table.label+' '+depo+': '+response.error.message);
        }
        const cloudAfter=await masterAspFetchRemote(client,table.name,owner,depo);
        const merged=masterAspApplyRemoteRows(table.name,cloudAfter);
        appliedRemote+=merged.applied;
        keptPending+=merged.keptPending;
        keptNewer+=merged.keptNewer;
        const {count,error}=await client.from(table.name).select('id',{count:'exact',head:true}).eq('owner_id',owner).eq('depo',depo);
        if(error)throw new Error('Gagal memverifikasi '+table.label+' '+depo+': '+error.message);
        summary.push(depo+' · '+table.label+': '+cloudAfter.length+' baris cloud');
      }
      masterAspClearDirty(depo);
    }
    if(typeof persist==='function')await persist();
    const message='Sinkronisasi Master ASP dengan Turso selesai. '+summary.join(' | ')+'. Baris pending dijaga: '+keptPending+'; perubahan lokal lebih baru dijaga: '+keptNewer+'; konflik lama mengutamakan cloud: '+skippedOlder+'. Penghapusan mengikuti antrean V95 per baris.';
    showStatus(message,false);
    if(typeof toast==='function')toast('Master ASP disinkronkan dengan Turso; penghapusan mengikuti antrean perubahan V95.');
    return summary;
  }
  async function saveAndNotify(depo,message){
    masterAspMarkDirty(depo,false);
    try{window.v95SyncTrafficAspCoverToDaKec?.(depo);}catch(error){console.warn('Sinkron ASP Cover ke DA-KEC:',error.message||error);}
    if(typeof persist==='function')await persist();
    try{
      await syncMasterAspToCloud();
      if(typeof toast==='function')toast((message||('Master ASP '+depo+' disimpan.'))+' Perubahan sudah diverifikasi di Turso.');
    }catch(error){
      showStatus('Data tersimpan di cache lokal; sinkronisasi Turso tertunda: '+(error.message||error),true);
      if(typeof toast==='function')toast('Master ASP tersimpan lokal; sinkronisasi cloud masih tertunda.');
    }
    window.v95TrafficMasterAspChanged?.(depo);
  }
  function depots(){
    const fromAsp=localRows("SELECT DISTINCT trim(depo) depo FROM traffic_asp_tobe WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo").map(x=>x.depo);
    const fromArea=localRows("SELECT DISTINCT trim(depo) depo FROM traffic_asp_area_tobe WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo").map(x=>x.depo);
    return [...new Set([...fromAsp,...fromArea,SEED_DEPO])].filter(Boolean);
  }
  function selectedDepo(){return clean($('masterAspDepoFilter')?.value||SEED_DEPO);}
  function roster(depo=selectedDepo(),includeInactive=true){
    return localRows(`SELECT * FROM traffic_asp_tobe WHERE upper(trim(depo))=upper(trim(?)) ${includeInactive?'':'AND COALESCE(active,1)=1'} ORDER BY display_order,asp_code`,[depo]);
  }
  function areas(depo=selectedDepo()){
    return localRows(`SELECT a.*,COALESCE(m.asp_name,a.asp_code) asp_name,m.nopol,m.vehicle_type
      FROM traffic_asp_area_tobe a LEFT JOIN traffic_asp_tobe m
        ON m.depo=a.depo AND upper(trim(m.asp_code))=upper(trim(a.asp_code))
      WHERE upper(trim(a.depo))=upper(trim(?))
      ORDER BY a.source_order,a.district_label`,[depo]);
  }
  function renderDepoOptions(){
    const list=depots(),filter=$('masterAspDepoFilter'),areaDepo=$('masterAspAreaDepo');
    if(filter){const old=filter.value;filter.innerHTML=list.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');filter.value=list.includes(old)?old:(list.includes(SEED_DEPO)?SEED_DEPO:list[0]||'');}
    if(areaDepo){const old=areaDepo.value;areaDepo.innerHTML=list.map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');areaDepo.value=list.includes(old)?old:selectedDepo();}
    if($('masterAspFormDepo')&&!$('masterAspFormDepo').value)$('masterAspFormDepo').value=selectedDepo();
  }
  function masterKecamatanRows(){
    return localRows("SELECT province,county,district,kemendagri,COALESCE(NULLIF(TRIM(podes),''),'0') podes,depo_cover FROM master_kecamatan WHERE COALESCE(TRIM(district),'')<>'' ORDER BY province,county,district");
  }
  let selectedMasterDistrictState=null;
  function masterDistrictLabel(row){
    return [clean(row.district),clean(row.county),clean(row.province)].filter(Boolean).join(' · ');
  }
  function selectedMasterDistrict(){
    const input=$('masterAspDistrictSearch'),hidden=$('masterAspDistrict');
    const state=selectedMasterDistrictState;
    if(!input||!hidden||!state||clean(input.value)!==clean(state.display)||clean(hidden.value)!==clean(state.kemendagri||'__LEGACY__'))return null;
    return {...state};
  }
  function updateMasterDistrictPodes(){
    const selected=selectedMasterDistrict();
    if($('masterAspPodes'))$('masterAspPodes').value=selected?(clean(selected.podes)||'0'):'';
  }
  let masterDistrictSuggestionRows=[];
  let masterDistrictActiveIndex=-1;
  function renderMasterDistrictSuggestions(query=''){
    const host=$('masterAspDistrictSuggestions');if(!host)return;
    const q=norm(query);
    let list=masterKecamatanRows();
    if(q)list=list.filter(x=>norm([x.district,x.county,x.province,x.kemendagri,x.podes].join(' ')).includes(q));
    masterDistrictSuggestionRows=list.slice(0,50);masterDistrictActiveIndex=-1;
    if(!masterDistrictSuggestionRows.length){host.innerHTML='<div class="masp-district-empty">Kecamatan tidak ditemukan pada Master Kecamatan.</div>';host.hidden=false;return;}
    host.innerHTML=masterDistrictSuggestionRows.map((x,i)=>`<button type="button" role="option" aria-selected="false" class="masp-district-option" data-masterasp-district-index="${i}"><b>${esc(x.district)}</b><small>${esc([x.county,x.province].filter(Boolean).join(' · '))} · PODES ${esc(clean(x.podes)||'0')}</small></button>`).join('');
    host.hidden=false;
  }
  function closeMasterDistrictSuggestions(){const host=$('masterAspDistrictSuggestions');if(host)host.hidden=true;masterDistrictActiveIndex=-1;}
  function chooseMasterDistrict(index){
    const row=masterDistrictSuggestionRows[Number(index)];if(!row)return;
    const input=$('masterAspDistrictSearch'),hidden=$('masterAspDistrict');
    const display=masterDistrictLabel(row);
    selectedMasterDistrictState={kemendagri:clean(row.kemendagri),district:clean(row.district),county:clean(row.county),province:clean(row.province),podes:clean(row.podes)||'0',display,fromMaster:true};
    if(input)input.value=display;
    if(hidden)hidden.value=selectedMasterDistrictState.kemendagri||'__LEGACY__';
    updateMasterDistrictPodes();closeMasterDistrictSuggestions();
  }
  function syncMasterDistrictSearch(){
    const input=$('masterAspDistrictSearch'),hidden=$('masterAspDistrict');if(!input||!hidden)return;
    const typed=clean(input.value),selected=selectedMasterDistrictState;
    if(selected&&typed===selected.display){renderMasterDistrictSuggestions(typed);return;}
    selectedMasterDistrictState=null;hidden.value='';if($('masterAspPodes'))$('masterAspPodes').value='';
    renderMasterDistrictSuggestions(typed);
  }
  function renderMasterDistrictSelect(selection={}){
    const input=$('masterAspDistrictSearch'),hidden=$('masterAspDistrict');if(!input||!hidden)return;
    const list=masterKecamatanRows();
    const code=clean(selection.kemendagri),district=clean(selection.district||selection.district_label),podes=clean(selection.podes);
    let selected=list.find(x=>code&&clean(x.kemendagri)===code)||null;
    if(!selected&&district){
      let matches=list.filter(x=>keyDistrict(x.district)===keyDistrict(district));
      const county=clean(selection.county),province=clean(selection.province);
      if(county)matches=matches.filter(x=>norm(x.county)===norm(county));
      if(province)matches=matches.filter(x=>norm(x.province)===norm(province));
      if(podes&&podes!=='0'){const byPodes=matches.filter(x=>clean(x.podes)===podes);if(byPodes.length===1)selected=byPodes[0];}
      if(!selected&&matches.length===1)selected=matches[0];
    }
    selectedMasterDistrictState=null;hidden.value='';input.value='';closeMasterDistrictSuggestions();
    if(selected){
      const display=masterDistrictLabel(selected);
      selectedMasterDistrictState={kemendagri:clean(selected.kemendagri),district:clean(selected.district),county:clean(selected.county),province:clean(selected.province),podes:clean(selected.podes)||'0',display,fromMaster:true};
      input.value=display;hidden.value=selectedMasterDistrictState.kemendagri||'__LEGACY__';
    }else if(district){
      const display=`${district} · (belum ada di Master Kecamatan)`;
      selectedMasterDistrictState={kemendagri:code,district,county:clean(selection.county),province:clean(selection.province),podes:podes||'0',display,fromMaster:false};
      input.value=display;hidden.value=code||'__LEGACY__';
    }
    updateMasterDistrictPodes();
  }
  function resolveMasterDistrict(district,podes=''){
    const matches=masterKecamatanRows().filter(x=>keyDistrict(x.district)===keyDistrict(district));
    if(podes&&String(podes)!=='0'){const exact=matches.filter(x=>clean(x.podes)===String(podes));if(exact.length===1)return exact[0];}
    return matches.length===1?matches[0]:null;
  }
  function renderAspCoverSelect(selected=''){
    const el=$('masterAspAreaCover');if(!el)return;
    const list=roster($('masterAspAreaDepo')?.value||selectedDepo(),false);
    el.innerHTML='<option value="">Pilih ASP Cover</option>'+list.map(a=>`<option value="${esc(a.asp_code)}">${esc(a.asp_name||a.asp_code)}</option>`).join('');
    if(list.some(a=>a.asp_code===selected))el.value=selected;
    updateKinePreview();
  }
  function updateKinePreview(){
    const code=$('masterAspAreaCover')?.value||'';
    const a=roster($('masterAspAreaDepo')?.value||selectedDepo(),false).find(x=>x.asp_code===code);
    if($('masterAspAreaKine'))$('masterAspAreaKine').value=a?kineFromNopol(a.nopol):'';
  }
  function render(){
    const depo=selectedDepo(),asps=roster(depo,true),covers=areas(depo);
    if($('masterAspRosterCount'))$('masterAspRosterCount').textContent=fmt(asps.length);
    if($('masterAspAreaCount'))$('masterAspAreaCount').textContent=fmt(covers.length);
    const rosterHost=$('masterAspRosterTable');
    if(rosterHost)rosterHost.innerHTML=asps.length?`<div class="tablewrap"><table><thead><tr><th>ASP TOBE</th><th>Nama ASP</th><th>Depo</th><th>Nopol</th><th>Tipe Kendaraan</th><th>KINE</th><th>Cover</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${asps.map(a=>`<tr><td><b>${esc(a.asp_code)}</b></td><td>${esc(a.asp_name||'')}</td><td>${esc(a.depo||'')}</td><td>${esc(a.nopol||'')}</td><td>${esc(({DOUBLE:'Double',ENGKEL:'Engkel',L300:'L300'})[norm(a.vehicle_type)]||a.vehicle_type||'')}</td><td><code>${esc(kineFromNopol(a.nopol))}</code></td><td>${fmt(covers.filter(x=>x.asp_code===a.asp_code).length)}</td><td>${Number(a.active)===0?'<span class="pill">Nonaktif</span>':'<span class="pill success">Aktif</span>'}</td><td><button type="button" data-masterasp-edit="${esc(a.asp_code)}">Edit</button> <button type="button" data-masterasp-toggle="${esc(a.asp_code)}">${Number(a.active)===0?'Aktifkan':'Nonaktifkan'}</button> <button type="button" class="masp-delete" data-masterasp-delete="${esc(a.asp_code)}">Hapus</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Belum ada roster ASP pada Depo ini. Gunakan Pulihkan Data Acuan atau Import Excel.</div>';
    const areaHost=$('masterAspAreaTable');
    if(areaHost)areaHost.innerHTML=covers.length?`<div class="tablewrap"><table><thead><tr><th>DEPO</th><th>KECAMATAN</th><th>KEMENDAGRI</th><th>PODES</th><th>KM</th><th>ASP Cover</th><th>KINE</th><th>Aksi</th></tr></thead><tbody>${covers.map(a=>`<tr><td>${esc(a.depo)}</td><td><b>${esc(a.district_label)}</b></td><td>${esc(a.kemendagri||'—')}</td><td>${esc(a.podes||'0')}</td><td>${fmt(a.distance_km)}</td><td><select data-masterasp-move="${esc(a.id)}" aria-label="ASP Cover untuk ${esc(a.district_label)}">${roster(depo,true).filter(m=>Number(m.active)!==0||m.asp_code===a.asp_code).map(m=>`<option value="${esc(m.asp_code)}" ${m.asp_code===a.asp_code?'selected':''}>${esc((m.asp_name||m.asp_code)+(Number(m.active)===0?' (Nonaktif)':''))}</option>`).join('')}</select></td><td><code>${esc(kineFromNopol(a.nopol||''))}</code></td><td><button type="button" data-masterasp-edit-area="${esc(a.id)}">Edit</button> <button type="button" data-masterasp-delete-area="${esc(a.id)}">Hapus</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Belum ada Kecamatan Cover untuk Depo ini.</div>';
    renderAspCoverSelect($('masterAspAreaCover')?.value||'');
  }
  function clearAspForm(){
    if($('masterAspEditCode'))$('masterAspEditCode').value='';
    if($('masterAspFormDepo'))$('masterAspFormDepo').readOnly=false;
    if($('masterAspCode'))$('masterAspCode').readOnly=false;
    ['masterAspCode','masterAspName','masterAspNopol'].forEach(id=>{if($(id))$(id).value='';});
    if($('masterAspFormDepo'))$('masterAspFormDepo').value=selectedDepo();
    if($('masterAspVehicle'))$('masterAspVehicle').value='DOUBLE';
    if($('masterAspKine'))$('masterAspKine').value='';
    if($('masterAspFormTitle'))$('masterAspFormTitle').textContent='Tambah ASP TOBE';
  }
  function clearAreaForm(){
    if($('masterAspEditAreaId'))$('masterAspEditAreaId').value='';
    if($('masterAspAreaDepo'))$('masterAspAreaDepo').value=selectedDepo();
    renderMasterDistrictSelect();
    if($('masterAspPodes'))$('masterAspPodes').value='';
    if($('masterAspKm'))$('masterAspKm').value='0';
    renderAspCoverSelect('');
    if($('masterAspAreaFormTitle'))$('masterAspAreaFormTitle').textContent='Tambah Kecamatan Cover';
  }
  function fillAspForm(a){
    $('masterAspEditCode').value=a.asp_code;$('masterAspCode').value=a.asp_code;$('masterAspCode').readOnly=true;
    $('masterAspName').value=a.asp_name||'';$('masterAspNopol').value=a.nopol||'';$('masterAspVehicle').value=VEHICLES.includes(norm(a.vehicle_type))?norm(a.vehicle_type):'DOUBLE';
    $('masterAspFormDepo').value=a.depo||selectedDepo();$('masterAspFormDepo').readOnly=true;$('masterAspCode').readOnly=true;$('masterAspKine').value=kineFromNopol(a.nopol);$('masterAspFormTitle').textContent='Edit ASP TOBE';
    $('masterAspForm')?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  function fillAreaForm(a){
    $('masterAspEditAreaId').value=a.id;$('masterAspAreaDepo').value=a.depo||selectedDepo();renderAspCoverSelect(a.asp_code);
    renderMasterDistrictSelect({kemendagri:a.kemendagri||'',district:a.district_label||'',podes:a.podes||'0'});$('masterAspKm').value=Number(a.distance_km||0);
    $('masterAspAreaFormTitle').textContent='Edit Kecamatan Cover';$('masterAspAreaForm')?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  async function saveAsp(){
    ensureTables();const editing=clean($('masterAspEditCode')?.value),code=safeCode($('masterAspCode')?.value),name=clean($('masterAspName')?.value),depo=clean($('masterAspFormDepo')?.value),nopol=clean($('masterAspNopol')?.value),vehicle=norm($('masterAspVehicle')?.value);
    if(!/^ASP\d+$/.test(code))throw new Error('Kode ASP TOBE harus menggunakan format ASP1, ASP2, dan seterusnya.');
    if(!name||!depo||!nopol)throw new Error('Nama ASP, Depo, dan Nopol wajib diisi.');
    if(!VEHICLES.includes(vehicle))throw new Error('Tipe kendaraan hanya Double, Engkel, atau L300.');
    const old=editing?localRows('SELECT * FROM traffic_asp_tobe WHERE depo=? AND asp_code=?',[depo,editing])[0]:null;
    const other=localRows('SELECT * FROM traffic_asp_tobe WHERE upper(trim(depo))=upper(trim(?)) AND upper(trim(asp_code))=upper(trim(?))',[depo,code])[0];
    if(other&&!editing)throw new Error(`Kode ${code} sudah terdaftar pada ${depo}.`);
    const id=old?.id||makeId('ASP',depo,code);const order=old?(Number(old.display_order)||1):Number(localRows('SELECT COALESCE(MAX(display_order),0)+1 n FROM traffic_asp_tobe WHERE depo=?',[depo])[0]?.n||1);const now=stamp();
    db.run(`INSERT OR REPLACE INTO traffic_asp_tobe(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`,[id,code,name,nopol,vehicle,depo,old?Number(old.active??1):1,order,now]);
    // KINE in the cover table is always derived from the current roster Nopol.
    db.run('UPDATE traffic_asp_area_tobe SET kine=?,updated_at=? WHERE depo=? AND asp_code=?',[kineFromNopol(nopol),now,depo,code]);
    await saveAndNotify(depo,`ASP ${name} berhasil disimpan.`);renderDepoOptions();$('masterAspDepoFilter').value=depo;render();clearAspForm();
  }
  async function toggleAsp(code){
    const depo=selectedDepo(),a=roster(depo,true).find(x=>x.asp_code===code);if(!a)return;
    const active=Number(a.active)===0?1:0;
    db.run('UPDATE traffic_asp_tobe SET active=?,updated_at=? WHERE depo=? AND asp_code=?',[active,stamp(),depo,code]);
    await saveAndNotify(depo,`ASP ${a.asp_name} ${active?'diaktifkan':'dinonaktifkan'}.`);render();
  }
  async function deleteAsp(code){
    const depo=selectedDepo();
    const a=roster(depo,true).find(x=>norm(x.asp_code)===norm(code));
    if(!a)return;
    const covers=localRows(`SELECT id,district_label FROM traffic_asp_area_tobe
      WHERE upper(trim(depo))=upper(trim(?)) AND upper(trim(asp_code))=upper(trim(?))
      ORDER BY source_order,district_label`,[depo,a.asp_code]);
    const coverText=covers.length
      ? `\n\n${covers.length} kecamatan cover milik ASP ini juga akan dihapus dari Area ASP TOBE.`
      : '\n\nASP ini tidak memiliki kecamatan cover.';
    const historyText='\n\nRiwayat/simulasi Trafik yang sudah tersimpan tidak ikut dihapus. Simulasi aktif perlu dibangun ulang setelah perubahan Master ASP.';
    if(!confirm(`Hapus ASP ${a.asp_name||a.asp_code} (${a.asp_code}) dari Depo ${depo}?${coverText}${historyText}`))return;
    const wasEditing=norm($('masterAspEditCode')?.value)===norm(a.asp_code);
    db.run('BEGIN');
    try{
      // Remove dependent cover rows first to avoid orphan ASP references.
      db.run(`DELETE FROM traffic_asp_area_tobe
        WHERE upper(trim(depo))=upper(trim(?)) AND upper(trim(asp_code))=upper(trim(?))`,[depo,a.asp_code]);
      db.run(`DELETE FROM traffic_asp_tobe
        WHERE upper(trim(depo))=upper(trim(?)) AND upper(trim(asp_code))=upper(trim(?))`,[depo,a.asp_code]);
      db.run('COMMIT');
    }catch(err){
      try{db.run('ROLLBACK')}catch(_){}
      throw err;
    }
    if(wasEditing)clearAspForm();
    await saveAndNotify(depo,`ASP ${a.asp_name||a.asp_code} dihapus bersama ${covers.length} kecamatan cover.`);
    renderDepoOptions();
    if($('masterAspDepoFilter'))$('masterAspDepoFilter').value=depo;
    render();
  }
  async function saveArea(){
    ensureTables();const depo=clean($('masterAspAreaDepo')?.value),districtInfo=selectedMasterDistrict(),district=clean(districtInfo?.district),podes=clean(districtInfo?.podes)||'0',kemendagri=clean(districtInfo?.kemendagri),km=Number($('masterAspKm')?.value||0),asp=clean($('masterAspAreaCover')?.value),editId=clean($('masterAspEditAreaId')?.value);
    if(!depo||!district||!asp)throw new Error('Depo, pilih Kecamatan dari Master Kecamatan, dan ASP Cover wajib diisi.');
    if(!Number.isFinite(km)||km<0)throw new Error('KM harus berupa angka nol atau lebih.');
    const meta=roster(depo,false).find(x=>x.asp_code===asp);if(!meta)throw new Error('ASP Cover tidak ditemukan atau sedang nonaktif.');
    const dkey=keyDistrict(district);
    const dup=localRows(`SELECT id FROM traffic_asp_area_tobe WHERE upper(trim(depo))=upper(trim(?)) AND id<>? AND ((COALESCE(TRIM(kemendagri),'')<>'' AND kemendagri=?) OR (COALESCE(TRIM(kemendagri),'')='' AND district_key=?)) LIMIT 1`,[depo,editId||'',kemendagri,dkey])[0];
    if(dup)throw new Error(`Kecamatan ${district} sudah ada pada Area ASP TOBE. Edit baris yang sudah ada untuk memindahkan ASP Cover.`);
    const identity=kemendagri||dkey,id=editId||makeId('AREA',depo,identity),order=Number(localRows('SELECT COALESCE(MAX(source_order),0)+1 n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||1),now=stamp();
    db.run(`INSERT OR REPLACE INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at,kemendagri)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,[id,asp,depo,district,dkey,podes,kineFromNopol(meta.nopol),km,editId?(Number(localRows('SELECT source_order FROM traffic_asp_area_tobe WHERE id=?',[editId])[0]?.source_order)||order):order,now,kemendagri]);
    await saveAndNotify(depo,`Kecamatan ${district} (${kemendagri||'tanpa kode Kemendagri'}) tersimpan pada ASP ${meta.asp_name}. PODES: ${podes}.`);renderDepoOptions();$('masterAspDepoFilter').value=depo;render();clearAreaForm();
  }
  async function deleteArea(id){
    const row=localRows('SELECT * FROM traffic_asp_area_tobe WHERE id=?',[id])[0];if(!row)return;
    if(!confirm(`Hapus cover ${row.district_label} dari ASP ${row.asp_code}?`))return;
    db.run('DELETE FROM traffic_asp_area_tobe WHERE id=?',[id]);await saveAndNotify(row.depo,`Cover ${row.district_label} dihapus.`);render();
  }
  async function moveArea(id,code){
    const row=localRows('SELECT * FROM traffic_asp_area_tobe WHERE id=?',[id])[0];if(!row)return;
    const a=roster(row.depo,false).find(x=>x.asp_code===code);if(!a)throw new Error('Pilih ASP aktif.');
    const duplicate=localRows('SELECT id FROM traffic_asp_area_tobe WHERE upper(trim(depo))=upper(trim(?)) AND district_key=? AND id<>? LIMIT 1',[row.depo,row.district_key,id])[0];
    if(duplicate)throw new Error(`Kecamatan ${row.district_label} sudah tercatat lebih dari satu kali pada Depo ${row.depo}. Periksa duplikasi sebelum memindahkan ASP Cover.`);
    db.run('UPDATE traffic_asp_area_tobe SET asp_code=?,kine=?,updated_at=? WHERE id=?',[code,kineFromNopol(a.nopol),stamp(),id]);
    await saveAndNotify(row.depo,`Cover ${row.district_label} dipindah ke ${a.asp_name}.`);render();
  }
  function normalizeVehicle(value){
    const x=norm(value).replace(/[^A-Z0-9]/g,'');
    if(x.includes('DOUBLE'))return 'DOUBLE';if(x.includes('ENGKEL'))return 'ENGKEL';if(x.includes('L300'))return 'L300';
    throw new Error(`Tipe kendaraan '${value}' tidak didukung. Gunakan Double, Engkel, atau L300.`);
  }
  function sheetRows(wb,name){const ws=wb.Sheets[name];return ws?XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:true}):[];}
  function hnorm(x){return norm(x).replace(/[^A-Z0-9]/g,'');}
  function parseWorkbook(wb,fileName,overrideDepo=''){
    const customer=sheetRows(wb,'Customer Aktif');let depCol=-1;
    if(customer.length){depCol=(customer[0]||[]).findIndex(x=>hnorm(x)==='DEPO');}
    const sourceDepots=depCol>=0?[...new Set(customer.slice(1).map(r=>clean(r?.[depCol])).filter(Boolean))]:[];
    const depo=clean(overrideDepo)||(sourceDepots.length===1?sourceDepots[0]:'');
    if(!depo)throw new Error(sourceDepots.length>1?'Workbook memiliki lebih dari satu Depo. Isi Depo Tujuan pada form impor.':'Depo tidak ditemukan. Isi Depo Tujuan pada form impor.');
    const areaRowsRaw=sheetRows(wb,'AREA ASP');
    const headerIdx=areaRowsRaw.findIndex(r=>{
      const hs=(r||[]).map(hnorm);return ['KECAMATAN','PODES','ASP','NAMAASP','KM'].every(h=>hs.includes(h));
    });
    if(headerIdx<0)throw new Error('Header AREA ASP tidak ditemukan. Diperlukan kolom Kecamatan, PODES, ASP, Nama ASP, dan KM.');
    const ah={};(areaRowsRaw[headerIdx]||[]).forEach((v,i)=>{ah[hnorm(v)]=i;});
    const rosterSheet=wb.SheetNames.find(n=>hnorm(n)==='TRAFIKTOBE')||wb.SheetNames.find(n=>hnorm(n)==='TRAFIK');
    if(!rosterSheet)throw new Error('Sheet TRAFIK TOBE/TRAFIK tidak ditemukan untuk membaca Nopol dan tipe kendaraan.');
    const tr=sheetRows(wb,rosterSheet);let rosterHeader=-1;
    for(let i=0;i<tr.length;i++){
      const r=tr[i]||[];if(hnorm(r[0])==='NAMAASP'&&hnorm(r[1])==='NOPOL'&&/JENIS|KENDARAAN/i.test(String(r[3]||''))){rosterHeader=i;break;}
    }
    if(rosterHeader<0)throw new Error(`Header roster ASP pada sheet ${rosterSheet} tidak dikenali. Diperlukan NAMA ASP, NOPOL, kode ASP, dan JENIS/KENDARAAN.`);
    const rosterMap=new Map();
    for(let i=rosterHeader+1;i<tr.length;i++){
      const r=tr[i]||[],name=clean(r[0]),nopol=clean(r[1]),code=safeCode(r[2]),vehicleRaw=clean(r[3]);
      if(!name||!nopol||!/^ASP\d+$/.test(code)||!vehicleRaw)continue;
      const vehicle=normalizeVehicle(vehicleRaw);
      if(!rosterMap.has(code))rosterMap.set(code,{asp_code:code,asp_name:name,nopol,vehicle_type:vehicle});
    }
    if(!rosterMap.size)throw new Error('Tidak ada roster ASP valid pada sheet Trafik.');
    const importedAreas=[],seen=new Set(),duplicates=[];let kineMismatch=0,unmatched=[];
    for(let i=headerIdx+1;i<areaRowsRaw.length;i++){
      const r=areaRowsRaw[i]||[],district=clean(r[ah.KECAMATAN]),code=safeCode(r[ah.ASP]),name=clean(r[ah.NAMAASP]),podes=clean(r[ah.PODES]),km=Number(String(r[ah.KM]??'').replace(',','.'));
      if(!district||!/^ASP\d+$/.test(code)||!name||!Number.isFinite(km))continue;
      const meta=rosterMap.get(code);if(!meta){unmatched.push(`${district} (${code})`);continue;}
      const dkey=keyDistrict(district),key=norm(depo)+'|'+dkey;
      if(seen.has(key)){duplicates.push(district);continue;}
      seen.add(key);
      const sourceKine=clean(r[ah.KINE]??'');if(sourceKine&&norm(sourceKine)!==kineFromNopol(meta.nopol))kineMismatch++;
      importedAreas.push({district_label:district,podes,asp_code:code,distance_km:km,source_order:importedAreas.length+1});
    }
    if(unmatched.length)throw new Error('Ada kecamatan yang memakai kode ASP yang tidak ditemukan pada roster: '+unmatched.slice(0,5).join(', '));
    if(!importedAreas.length)throw new Error('Tidak ada baris Area ASP yang dapat diimpor.');
    return {fileName,depo,roster:[...rosterMap.values()],areas:importedAreas,duplicates,kineMismatch,sourceDepots};
  }
  let pendingImport=null;
  async function previewImport(file){
    if(!file)throw new Error('Pilih file Excel terlebih dahulu.');
    if(!window.XLSX)throw new Error('Library Excel (SheetJS) belum termuat.');
    const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});
    pendingImport=parseWorkbook(wb,file.name,$('masterAspImportDepo')?.value||'');
    const p=pendingImport;
    $('masterAspImportPreview').innerHTML=`<b>${esc(p.fileName)}</b><br>Depo tujuan: <b>${esc(p.depo)}</b><br>Roster ASP: <b>${p.roster.length}</b> · Kecamatan unik: <b>${p.areas.length}</b><br>Duplikat kecamatan dilewati: <b>${p.duplicates.length}</b> · KINE sumber berbeda dari hasil otomatis: <b>${p.kineMismatch}</b>`;
    $('masterAspImportApply').disabled=false;
  }
  function upsertData(depo,asps,coverRows,replace=false){
    const now=stamp();
    if(replace){db.run('DELETE FROM traffic_asp_area_tobe WHERE upper(trim(depo))=upper(trim(?))',[depo]);db.run('DELETE FROM traffic_asp_tobe WHERE upper(trim(depo))=upper(trim(?))',[depo]);}
    asps.forEach((a,i)=>{
      const code=safeCode(a.asp_code),old=localRows('SELECT id,display_order,active FROM traffic_asp_tobe WHERE upper(trim(depo))=upper(trim(?)) AND upper(trim(asp_code))=upper(trim(?))',[depo,code])[0];
      const id=old?.id||makeId('ASP',depo,code),order=old?Number(old.display_order)||i+1:i+1;
      db.run('INSERT OR REPLACE INTO traffic_asp_tobe(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[id,code,a.asp_name,a.nopol,normalizeVehicle(a.vehicle_type),depo,old?Number(old.active??1):1,order,now]);
    });
    let n=Number(localRows('SELECT COALESCE(MAX(source_order),0)+1 n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||1);
    for(const a of coverRows){
      const code=safeCode(a.asp_code),meta=localRows('SELECT nopol FROM traffic_asp_tobe WHERE depo=? AND asp_code=?',[depo,code])[0];
      if(!meta)throw new Error(`ASP ${code} tidak ditemukan setelah penyimpanan roster.`);
      const district=clean(a.district_label),dkey=keyDistrict(district),districtMaster=resolveMasterDistrict(district,a.podes);
      const podes=clean(districtMaster?.podes||a.podes)||'0',kemendagri=clean(a.kemendagri||districtMaster?.kemendagri);
      const old=localRows('SELECT id,source_order FROM traffic_asp_area_tobe WHERE upper(trim(depo))=upper(trim(?)) AND district_key=? LIMIT 1',[depo,dkey])[0];
      const id=old?.id||makeId('AREA',depo,kemendagri||dkey),sourceOrder=old?Number(old.source_order)||n:n++;
      db.run('INSERT OR REPLACE INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at,kemendagri) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[id,code,depo,district,dkey,podes,kineFromNopol(meta.nopol),Number(a.distance_km)||0,sourceOrder,now,kemendagri]);
    }
  }
  async function applyImport(){
    if(!pendingImport)throw new Error('Pratinjau impor belum tersedia.');
    const p=pendingImport,replace=!!$('masterAspImportReplace')?.checked;
    if(replace&&!confirm(`Ganti seluruh roster dan Area ASP TOBE untuk ${p.depo} dengan ${p.roster.length} ASP dan ${p.areas.length} kecamatan dari file ${p.fileName}? Data Master ASP pada Depo ini akan diganti.`))return;
    db.run('BEGIN');
    try{upsertData(p.depo,p.roster,p.areas,replace);db.run('COMMIT');}
    catch(e){db.run('ROLLBACK');throw e;}
    await saveAndNotify(p.depo,`Import Master ASP selesai: ${p.roster.length} ASP, ${p.areas.length} kecamatan. ${p.duplicates.length} duplikat dilewati.`);
    $('masterAspDepoFilter').value=p.depo;renderDepoOptions();render();pendingImport=null;$('masterAspImportApply').disabled=true;$('masterAspImportPreview').textContent='Import selesai. Data Area ASP TOBE menggunakan tabel Master ASP yang sama.';
  }
  async function restoreDefault(){
    if(!confirm('Pulihkan data acuan dari workbook Route Planer ASP.xlsx untuk Depo 2612-CLC? Lima ASP dan 30 kecamatan akan menggantikan data Master ASP pada Depo ini saja.'))return;
    db.run('BEGIN');try{upsertData(SEED_DEPO,SEED_ROSTER,SEED_AREAS,true);db.run('COMMIT');}catch(e){db.run('ROLLBACK');throw e;}
    await saveAndNotify(SEED_DEPO,'Data acuan 2612-CLC berhasil dipulihkan: 5 ASP dan 30 kecamatan.');renderDepoOptions();$('masterAspDepoFilter').value=SEED_DEPO;render();
  }
  function renderUi(){
    const host=$('v95MasterAspModule');if(!host)return;
    host.innerHTML=`<style>
      #v95MasterAspModule .masp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      #v95MasterAspModule .masp-fields{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;align-items:end}
      #v95MasterAspModule label{display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:5px}
      #v95MasterAspModule input,#v95MasterAspModule select{width:100%;min-width:0}
      #v95MasterAspModule .masp-card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:12px}
      #v95MasterAspModule .masp-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
      #v95MasterAspModule .masp-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
      #v95MasterAspModule .masp-kpi{display:flex;gap:8px;flex-wrap:wrap}
      #v95MasterAspModule .masp-kpi span{background:var(--soft,var(--bg));border:1px solid var(--line);padding:8px 12px;border-radius:9px;font-size:12px}
      #v95MasterAspModule .masp-status{font-size:12px;color:var(--muted);margin-top:8px;white-space:pre-wrap}
      #v95MasterAspModule .masp-table{overflow:auto;max-width:100%}#v95MasterAspModule table{width:100%;border-collapse:collapse;font-size:12px}#v95MasterAspModule th,#v95MasterAspModule td{padding:8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}#v95MasterAspModule th{background:var(--soft,var(--bg))}
      #v95MasterAspModule code{font-size:11px;background:var(--soft,var(--bg));padding:3px 5px;border-radius:5px}
      #v95MasterAspModule .masp-delete{background:#fee2e2;color:#991b1b;border:1px solid #fecaca}
      #v95MasterAspModule .masp-delete:hover{background:#fecaca}
      #v95MasterAspModule .masp-district-picker{position:relative;min-width:0}
      #v95MasterAspModule .masp-district-suggestions{position:absolute;z-index:1000;top:calc(100% + 3px);left:0;right:0;max-height:260px;overflow:auto;background:var(--card);border:1px solid var(--line);border-radius:9px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:4px}
      #v95MasterAspModule .masp-district-option{display:flex;width:100%;flex-direction:column;align-items:flex-start;gap:2px;padding:8px 10px;border:0;border-radius:6px;background:transparent;color:var(--text);text-align:left;cursor:pointer}
      #v95MasterAspModule .masp-district-option:hover,#v95MasterAspModule .masp-district-option[aria-selected="true"]{background:var(--soft,var(--bg))}
      #v95MasterAspModule .masp-district-option small{font-size:10px;color:var(--muted)}
      #v95MasterAspModule .masp-district-empty{padding:10px;color:var(--muted);font-size:12px}
      @media(max-width:900px){#v95MasterAspModule .masp-grid{grid-template-columns:1fr}#v95MasterAspModule .masp-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:520px){#v95MasterAspModule .masp-fields{grid-template-columns:1fr}}
    </style>
    <div class="sectiontitle"><div><h2>Master ASP</h2><span class="hint">Sumber tunggal roster ASP dan kecamatan cover untuk Area ASP TOBE.</span></div><div class="masp-actions" style="margin:0"><button type="button" id="masterAspSyncCloud" class="secondary">Kirim & Verifikasi ke Turso</button><label style="margin:0">Depo tampil<select id="masterAspDepoFilter"></select></label></div></div>
    <div class="masp-kpi"><span>Roster ASP: <b id="masterAspRosterCount">0</b></span><span>Kecamatan cover: <b id="masterAspAreaCount">0</b></span><span>KINE dibuat otomatis dari Nopol</span></div><div id="masterAspStatus" class="masp-status"></div>
    <div class="masp-card">
      <div class="masp-top"><div><h3>Import Data Master ASP</h3><div class="hint">Excel harus memuat sheet AREA ASP dan TRAFIK TOBE/TRAFIK. Depo dibaca dari Customer Aktif bila hanya satu Depo.</div></div><button type="button" id="masterAspRestoreDefault" class="secondary">Pulihkan data acuan 2612-CLC</button></div>
      <div class="masp-fields" style="margin-top:10px"><div><label>File Excel</label><input type="file" id="masterAspImportFile" accept=".xlsx,.xls"></div><div><label>Depo tujuan (opsional, jika tidak terbaca tunggal)</label><input id="masterAspImportDepo" placeholder="2612-CLC"></div><div><label>Mode impor</label><label style="font-weight:400"><input type="checkbox" id="masterAspImportReplace" style="width:auto"> Ganti seluruh data Depo ini</label></div><div><button type="button" id="masterAspImportPreviewBtn" class="secondary">Baca & Pratinjau Excel</button></div></div>
      <div id="masterAspImportPreview" class="masp-status">Belum ada file yang dibaca.</div><div class="masp-actions"><button type="button" id="masterAspImportApply" class="primary" disabled>Import ke Master ASP</button></div>
    </div>
    <div class="masp-card">
      <h3 id="masterAspFormTitle">Tambah ASP TOBE</h3>
      <form id="masterAspForm" class="masp-fields">
        <div><label>ASP TOBE</label><input id="masterAspCode" placeholder="ASP1" required></div>
        <div><label>Nama ASP</label><input id="masterAspName" placeholder="Nama supir" required></div>
        <div><label>Depo</label><input id="masterAspFormDepo" placeholder="2612-CLC" required></div>
        <div><label>Nopol</label><input id="masterAspNopol" placeholder="B 3190 DX" required></div>
        <div><label>Tipe Kendaraan</label><select id="masterAspVehicle"><option value="DOUBLE">Double</option><option value="ENGKEL">Engkel</option><option value="L300">L300</option></select></div>
        <div><label>KINE (otomatis)</label><input id="masterAspKine" readonly placeholder="B3190DXKINE"></div>
        <div class="masp-actions"><button type="submit" class="primary">Simpan ASP</button><button type="button" id="masterAspClearForm" class="secondary">Bersihkan</button></div>
      </form><input type="hidden" id="masterAspEditCode">
    </div>
    <div class="masp-card"><div class="masp-top"><h3>Daftar ASP TOBE</h3><span class="hint">KINE otomatis = Nopol tanpa spasi/tanda baca + KINE</span></div><div id="masterAspRosterTable" class="masp-table"></div></div>
    <div class="masp-card">
      <h3 id="masterAspAreaFormTitle">Tambah Kecamatan Cover</h3>
      <form id="masterAspAreaForm" class="masp-fields">
        <div><label>DEPO</label><select id="masterAspAreaDepo"></select></div>
        <div class="masp-district-picker"><label for="masterAspDistrictSearch">Kecamatan (ketik untuk mencari)</label><input id="masterAspDistrictSearch" type="text" placeholder="Ketik nama kecamatan…" autocomplete="off" aria-autocomplete="list" aria-controls="masterAspDistrictSuggestions" aria-expanded="false" required><div id="masterAspDistrictSuggestions" class="masp-district-suggestions" role="listbox" hidden></div><input id="masterAspDistrict" type="hidden"></div>
        <div><label>PODES (otomatis)</label><input id="masterAspPodes" value="" readonly placeholder="Otomatis dari Master Kecamatan; tidak ditemukan = 0"></div>
        <div><label>KM</label><input id="masterAspKm" type="number" min="0" step="0.1" value="0"></div>
        <div><label>ASP Cover (nama)</label><select id="masterAspAreaCover" required></select></div>
        <div><label>KINE (dari Nopol ASP Cover)</label><input id="masterAspAreaKine" readonly></div>
        <div class="masp-actions"><button type="submit" class="primary">Simpan Kecamatan Cover</button><button type="button" id="masterAspClearArea" class="secondary">Bersihkan</button></div>
      </form><input type="hidden" id="masterAspEditAreaId">
    </div>
    <div class="masp-card"><div class="masp-top"><h3>Daftar Kecamatan / ASP Cover</h3><span class="hint">Pilihan ASP ditampilkan memakai Nama ASP, bukan kode ASP.</span></div><div id="masterAspAreaTable" class="masp-table"></div></div>`;
    $('masterAspSyncCloud').addEventListener('click',async()=>{const button=$('masterAspSyncCloud');button.disabled=true;button.textContent='Mengirim & memverifikasi…';try{await syncMasterAspToCloud();}catch(error){showStatus(error.message,true);}finally{button.disabled=false;button.textContent='Kirim & Verifikasi ke Turso';}});
    $('masterAspDepoFilter').addEventListener('change',()=>{renderDepoOptions();clearAspForm();clearAreaForm();render();});
    $('masterAspAreaDepo').addEventListener('change',()=>renderAspCoverSelect(''));
    $('masterAspDistrictSearch').addEventListener('input',syncMasterDistrictSearch);
    $('masterAspDistrictSearch').addEventListener('focus',()=>renderMasterDistrictSuggestions($('masterAspDistrictSearch').value));
    $('masterAspDistrictSearch').addEventListener('keydown',e=>{
      if(e.key==='ArrowDown'){e.preventDefault();if(!masterDistrictSuggestionRows.length)renderMasterDistrictSuggestions($('masterAspDistrictSearch').value);masterDistrictActiveIndex=Math.min(masterDistrictSuggestionRows.length-1,masterDistrictActiveIndex+1);$('masterAspDistrictSuggestions')?.querySelectorAll('.masp-district-option').forEach((x,i)=>{x.setAttribute('aria-selected',String(i===masterDistrictActiveIndex));if(i===masterDistrictActiveIndex)x.scrollIntoView({block:'nearest'});});}
      else if(e.key==='ArrowUp'){e.preventDefault();masterDistrictActiveIndex=Math.max(0,masterDistrictActiveIndex-1);$('masterAspDistrictSuggestions')?.querySelectorAll('.masp-district-option').forEach((x,i)=>x.setAttribute('aria-selected',String(i===masterDistrictActiveIndex)));}
      else if(e.key==='Enter'&&masterDistrictActiveIndex>=0){e.preventDefault();chooseMasterDistrict(masterDistrictActiveIndex);}
      else if(e.key==='Escape')closeMasterDistrictSuggestions();
    });
    $('masterAspDistrictSuggestions').addEventListener('mousedown',e=>e.preventDefault());
    $('masterAspDistrictSuggestions').addEventListener('click',e=>{const option=e.target.closest('[data-masterasp-district-index]');if(option)chooseMasterDistrict(option.dataset.masteraspDistrictIndex);});
    document.addEventListener('click',e=>{if(!e.target.closest('.masp-district-picker'))closeMasterDistrictSuggestions();});
    $('masterAspAreaCover').addEventListener('change',updateKinePreview);
    $('masterAspNopol').addEventListener('input',()=>{$('masterAspKine').value=kineFromNopol($('masterAspNopol').value);});
    $('masterAspForm').addEventListener('submit',e=>{e.preventDefault();saveAsp().catch(err=>showStatus(err.message,true));});
    $('masterAspAreaForm').addEventListener('submit',e=>{e.preventDefault();saveArea().catch(err=>showStatus(err.message,true));});
    $('masterAspClearForm').addEventListener('click',clearAspForm);$('masterAspClearArea').addEventListener('click',clearAreaForm);
    $('masterAspRestoreDefault').addEventListener('click',()=>restoreDefault().catch(err=>showStatus(err.message,true)));
    $('masterAspImportPreviewBtn').addEventListener('click',()=>previewImport($('masterAspImportFile').files?.[0]).catch(err=>showStatus(err.message,true)));
    $('masterAspImportApply').addEventListener('click',()=>applyImport().catch(err=>showStatus(err.message,true)));
    $('masterAspRosterTable').addEventListener('click',e=>{
      const edit=e.target.closest('[data-masterasp-edit]');if(edit){const a=roster(selectedDepo(),true).find(x=>x.asp_code===edit.dataset.masteraspEdit);if(a)fillAspForm(a);return;}
      const toggle=e.target.closest('[data-masterasp-toggle]');if(toggle){toggleAsp(toggle.dataset.masteraspToggle).catch(err=>showStatus(err.message,true));return;}
      const del=e.target.closest('[data-masterasp-delete]');if(del)deleteAsp(del.dataset.masteraspDelete).catch(err=>showStatus(err.message,true));
    });
    $('masterAspAreaTable').addEventListener('click',e=>{
      const edit=e.target.closest('[data-masterasp-edit-area]');if(edit){const a=localRows('SELECT * FROM traffic_asp_area_tobe WHERE id=?',[edit.dataset.masteraspEditArea])[0];if(a)fillAreaForm(a);return;}
      const del=e.target.closest('[data-masterasp-delete-area]');if(del)deleteArea(del.dataset.masteraspDeleteArea).catch(err=>showStatus(err.message,true));
    });
    $('masterAspAreaTable').addEventListener('change',e=>{const move=e.target.closest('[data-masterasp-move]');if(move)moveArea(move.dataset.masteraspMove,move.value).catch(err=>{showStatus(err.message,true);render();});});
    clearAspForm();clearAreaForm();renderDepoOptions();
  }
  function showStatus(message,isError=false){const el=$('masterAspStatus');if(el){el.textContent=message;el.style.color=isError?'#b42318':'var(--muted)';}else if(typeof toast==='function')toast(message);else console[isError?'error':'log'](message);}
  async function autoSeedIfEmpty(){
    const count=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_tobe WHERE depo=?',[SEED_DEPO])[0]?.n||0)+Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=?',[SEED_DEPO])[0]?.n||0);
    if(count===0){db.run('BEGIN');try{upsertData(SEED_DEPO,SEED_ROSTER,SEED_AREAS,false);db.run('COMMIT');await saveAndNotify(SEED_DEPO,'Data awal Master ASP 2612-CLC diisi dari workbook yang pernah dikirim: 5 ASP dan 30 kecamatan.');}catch(e){db.run('ROLLBACK');throw e;}}
  }
  async function open(){
    if(!db){showStatus('Buka database utama terlebih dahulu.',true);return;}
    try{
      if(typeof window.v95MasterKecamatanEnsureReady!=='function')throw new Error('Modul Master Kecamatan belum siap. Muat ulang halaman lalu buka kembali Master ASP.');
      await window.v95MasterKecamatanEnsureReady();
      ensureTables();if(!$('v95MasterAspModule')?.dataset.ready){renderUi();$('v95MasterAspModule').dataset.ready='1';}
      const cloudState=await loadMasterAspFromCloud();
      await autoSeedIfEmpty();renderDepoOptions();render();renderMasterDistrictSelect();
      const pending=masterAspDirtyDepots();
      showStatus('Turso: '+cloudState.pulled.toLocaleString('id-ID')+' baris ditarik · '+cloudState.preserved.toLocaleString('id-ID')+' Depo dipertahankan karena ada perubahan lokal · '+pending.length+' Depo menunggu pengiriman. Referensi kecamatan siap: '+masterKecamatanRows().length.toLocaleString('id-ID')+'.');
    }catch(error){showStatus('Master ASP gagal menyiapkan Master Kecamatan: '+(error.message||error),true);throw error;}
  }
  window.v95MasterAspOpen=open;
  window.v95MasterAspRefresh=()=>{if($('masterAspDepoFilter')){renderDepoOptions();render();renderMasterDistrictSelect();}};
  window.v95MasterAspReloadFromCloud=async()=>{
    if(!$('masterAspDepoFilter')||!db||!v95CloudReady)return;
    const result=await loadMasterAspFromCloud();
    renderDepoOptions();render();renderMasterDistrictSelect();
    if(result.pulled)showStatus(result.pulled.toLocaleString('id-ID')+' baris Master ASP diperbarui dari Turso.');
    return result;
  };
  window.v95MasterAspMasterKecamatanUpdated=()=>{if($('masterAspDistrict')){const current=selectedMasterDistrict();renderMasterDistrictSelect(current||{});}};
})();
