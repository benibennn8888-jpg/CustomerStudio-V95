/* CustomerStudio V95 — Trafik Kiriman
   ASP area coverage + current/target DA route schedule. Uses live SQLite assignments
   and Pecah Wilayah naikturun/area approvals. Saved rows sync through the V95 bridge. */
(function installV95TrafficModule(){
  'use strict';
  if(window.__v95TrafficModuleInstalled)return;
  window.__v95TrafficModuleInstalled=true;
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
  let currentPlanId='';
  let currentPlan=null;
  let currentItems=[];
  let currentRefs={asp:[],areas:[],daCover:[],aspTobe:[],areasTobe:[]};
  let isBusy=false;
  let activeTab='area';

  function ensureTrafficLocalTables(){
    if(!db)throw new Error('Database CustomerStudio belum siap.');
    db.exec(`CREATE TABLE IF NOT EXISTS traffic_asp(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_area(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_area_tobe(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_dbll_sample(id TEXT PRIMARY KEY,depo TEXT,customer_code TEXT,customer_label TEXT,district_label TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,route_tobe TEXT,week_asis TEXT,week_tobe TEXT);
      CREATE TABLE IF NOT EXISTS traffic_da_cover(id TEXT PRIMARY KEY,depo TEXT,divisi TEXT,da_label TEXT,da_code TEXT,district_label TEXT,district_key TEXT,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_plans(id TEXT PRIMARY KEY,depo TEXT,plan_name TEXT,period_label TEXT,source_mode TEXT DEFAULT 'DUAL',target_min_da INTEGER DEFAULT 3,target_max_da INTEGER DEFAULT 4,km_same_district REAL DEFAULT 5,km_different_district REAL DEFAULT 10,status TEXT DEFAULT 'DRAFT',created_at TEXT,updated_at TEXT);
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
  }
  function setStatus(msg,isError=false){const n=$('v95TrafficStatus');if(n){n.textContent=msg||'';n.style.color=isError?'var(--danger,#b42318)':'var(--muted)';}}
  function setBusy(flag,label){isBusy=!!flag;['v95TrafficImport','v95TrafficBuild','v95TrafficExport','v95TrafficSave'].forEach(id=>{const b=$(id);if(b)b.disabled=isBusy;});if(label)setStatus(label);}
  function setTab(name){
    activeTab=name;
    document.querySelectorAll('[data-v95-traffic-tab]').forEach(b=>b.classList.toggle('active',b.dataset.v95TrafficTab===name));
    document.querySelectorAll('[data-v95-traffic-panel]').forEach(p=>p.hidden=p.dataset.v95TrafficPanel!==name);
    if(name==='area')renderAreaRefs();
    if(name==='areaTobe')renderAreaTobe();
    if(name==='cover')renderDaCover();
    if(name==='coverTobe')renderDaCoverTobe();
    if(name==='detail')renderDetail();
    if(name==='asis')renderSchedule('ASIS');
    if(name==='tobe')renderSchedule('TOBE');
    if(name==='changes')renderChanges();
  }
  function depotOptions(){
    const fromAssignments=localRows("SELECT DISTINCT trim(depo) AS depo FROM assignments WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo").map(x=>x.depo);
    const fromRefs=localRows("SELECT DISTINCT trim(depo) AS depo FROM traffic_asp WHERE COALESCE(trim(depo),'')<>'' ORDER BY depo").map(x=>x.depo);
    return [...new Set([...fromAssignments,...fromRefs,'2612-CLC','2613-PWK'])].filter(Boolean);
  }
  function fillDepots(){
    const el=$('v95TrafficDepot');if(!el)return;
    const old=el.value;
    el.innerHTML=depotOptions().map(d=>`<option value="${esc(d)}">${esc(d)}</option>`).join('');
    el.value=old&&[...el.options].some(x=>x.value===old)?old:(el.querySelector('option[value="2612-CLC"]')?'2612-CLC':el.options[0]?.value||'');
  }
  function currentDepot(){return String($('v95TrafficDepot')?.value||'').trim();}
  function periodDefault(){const d=new Date(),months=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];return `${months[d.getMonth()]} ${d.getFullYear()}`;}
  function normalizeWeek(v){const s=String(v||'').replace(/\s/g,'').replace(/[–—]/g,'-');if(['1-3','2-4','1-2-3-4'].includes(s))return s;return s;}
  function weekSlots(v){const w=normalizeWeek(v);if(w==='1-2-3-4')return ['1-3','2-4'];if(w==='1-3'||w==='2-4')return [w];return [];}
  function divTeamActiveSql(alias='a'){
    return `((upper(trim(COALESCE(${alias}.divisi,''))) IN ('AB2','AB3') AND
      (instr(' '||replace(upper(trim(COALESCE(${alias}.team,''))),'-',' ')||' ',' BINTANG ')>0 OR
       instr(' '||replace(upper(trim(COALESCE(${alias}.team,''))),'-',' ')||' ',' OT ')>0))
      OR upper(trim(COALESCE(${alias}.divisi,''))) IN ('AB4','SPC BB'))`;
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
    return {asis:grouped('ASIS'),tobe:grouped('TOBE'),changes,bulk};
  }
  async function queryTrafficDetail(depo,sourceMode='LIVE'){
    if(sourceMode==='DBLL'){
      const records=localRows(`SELECT customer_code,customer_label,district_label,divisi,team,da_asis,da_tobe,route_asis,route_tobe,week_asis,week_tobe,'' asp_cover,da_asis da_name_asis,da_tobe da_name_tobe FROM traffic_dbll_sample WHERE upper(trim(depo))=upper(trim(?)) AND CAST(trim(route_asis) AS INTEGER) BETWEEN 1 AND 6`,[depo]);
      if(!records.length)throw new Error('DB LL contoh belum diimpor untuk depo ini. Impor workbook yang memuat sheet DB LL atau pilih sumber Detail Pecah Wilayah V95 (Live).');
      // The workbook is only a test/sample source. When the same customer exists
      // in the current Pecah Wilayah detail cache, use its resolved TOBE values.
      // This keeps the sample aligned with the real Detail Pecah filters,
      // Naik-Turun DA, approved DA-KEC changes, and ASP Cover without requiring
      // the entire workbook to be present in the live assignments table.
      try{
        if(typeof pwEnsureDetailCache==='function'){
          await pwEnsureDetailCache();
          const live=localRows(`SELECT d.customer_code,d.divisi,d.team,d.da_asis,d.rute_asis route_asis,d.pekan_asis week_asis,d.da_tobe,d.rute_tobe route_tobe,d.pekan_tobe week_tobe,COALESCE(m.asp_cover,'') asp_cover
            FROM pw_detail_cache d LEFT JOIN pw_area_map m ON m.id=d.area_map_id
            WHERE upper(trim(COALESCE(d.depo,'')))=upper(trim(?)) AND CAST(trim(d.rute_asis) AS INTEGER) BETWEEN 1 AND 6`,[depo]);
          const exact=new Map(),fallback=new Map();
          for(const x of live){
            const base=[String(x.customer_code||'').trim(),norm(x.divisi),norm(x.team)].join('|');
            const key=[base,String(x.da_asis||'').trim(),String(x.route_asis||'').trim(),normalizeWeek(x.week_asis)].join('|');
            if(!exact.has(key))exact.set(key,x);
            if(!fallback.has(base))fallback.set(base,x);else fallback.set(base,null);
          }
          for(const r of records){
            const base=[String(r.customer_code||'').trim(),norm(r.divisi),norm(r.team)].join('|');
            const key=[base,String(r.da_asis||'').trim(),String(r.route_asis||'').trim(),normalizeWeek(r.week_asis)].join('|');
            const resolved=exact.get(key)||fallback.get(base);
            if(!resolved)continue;
            r.da_tobe=String(resolved.da_tobe||r.da_asis||'').trim();
            r.route_tobe=String(resolved.route_tobe||r.route_asis||'').trim();
            r.week_tobe=String(resolved.week_tobe||r.week_asis||'').trim();
            r.asp_cover=String(resolved.asp_cover||'').trim();
            r.da_name_tobe=String(r.da_tobe||'').trim();
          }
        }
      }catch(err){console.warn('Overlay Pecah Wilayah ke DB LL sample dilewati:',err?.message||err);}
      return aggregateCustomerRows(records,false);
    }
    if(typeof pwEnsureDetailCache!=='function')throw new Error('Fungsi Detail Pecah Wilayah V95 tidak ditemukan. Pastikan index.html baseline V95 digunakan.');
    await pwEnsureDetailCache();
    const records=localRows(`SELECT d.customer_code,d.customer_label,d.kecamatan district_label,d.divisi,d.team,d.da_asis,d.da_tobe,d.rute_asis route_asis,d.rute_tobe route_tobe,d.pekan_asis week_asis,d.pekan_tobe week_tobe,COALESCE(m.asp_cover,'') asp_cover,d.nama_da da_name_asis,d.da_tobe da_name_tobe
      FROM pw_detail_cache d LEFT JOIN pw_area_map m ON m.id=d.area_map_id
      WHERE trim(COALESCE(d.depo,''))=? AND CAST(trim(d.rute_asis) AS INTEGER) BETWEEN 1 AND 6`,[depo]);
    if(!records.length)throw new Error(`Detail Pecah Wilayah V95 tidak menghasilkan data untuk ${depo} pada Rute 1–6.`);
    return aggregateCustomerRows(records,!!(typeof pwAreaDaLookupEnabled!=='undefined'&&pwAreaDaLookupEnabled));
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
      g.district_list=g.districts.map(x=>x.label).join(', ');
      g.division_list=[...g.divisionSet].sort().join(', ');
      g.team_list=[...g.teamSet].sort().join(', ');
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
  function buildChangeGroups(raw,aspAsis,aspTobe){
    const grouped=new Map();
    for(const r of raw){
      const key=[r.da_asis,r.route_asis,r.week_asis,r.da_tobe,r.route_tobe,r.week_tobe].join('|');
      if(!grouped.has(key))grouped.set(key,{da_asis:r.da_asis,route_asis:String(r.route_asis),week_asis:normalizeWeek(r.week_asis),da_tobe:r.da_tobe,route_tobe:String(r.route_tobe),week_tobe:normalizeWeek(r.week_tobe),districtMap:new Map(),customer_count:0});
      const g=grouped.get(key),dk=keyDistrict(r.district_label)||norm(r.district_label);
      if(dk){const old=g.districtMap.get(dk);if(old)old.count+=Number(r.customer_count||0);else g.districtMap.set(dk,{label:r.district_label,key:dk,count:Number(r.customer_count||0)});}
      g.customer_count+=Number(r.customer_count||0);
    }
    const out=[...grouped.values()];
    for(const g of out){
      g.districts=[...g.districtMap.values()];g.district_list=g.districts.map(x=>x.label).join(', ');
      const findAsp=(groups,da,route,week)=>groups.find(x=>x.da_code===String(da)&&String(x.route_no)===String(route)&&x.week_code===week)?.asp_code||'';
      const sourceWeek=weekSlots(g.week_asis)[0]||g.week_asis,targetWeek=weekSlots(g.week_tobe)[0]||g.week_tobe;
      g.asp_code=findAsp(aspAsis,g.da_asis,g.route_asis,sourceWeek);
      g.tobe_asp_code=findAsp(aspTobe,g.da_tobe,g.route_tobe,targetWeek);
      g.reason=[];
      if(String(g.da_asis)!==String(g.da_tobe))g.reason.push('DA berubah');
      if(String(g.route_asis)!==String(g.route_tobe))g.reason.push('Rute berubah');
      if(normalizeWeek(g.week_asis)!==normalizeWeek(g.week_tobe))g.reason.push('Pekan berubah');
      g.reason=g.reason.join(' · ');
    }
    return out;
  }
  function aspRefsFor(scenario){return scenario==='TOBE'?currentRefs.aspTobe:currentRefs.asp;}
  function aspRef(code,scenario='ASIS'){return aspRefsFor(scenario).find(x=>x.asp_code===code)||localRows(`SELECT * FROM ${scenario==='TOBE'?'traffic_asp_tobe':'traffic_asp'} WHERE depo=? AND asp_code=?`,[currentDepot(),code])[0]||{};}
  function areaRows(scenario='ASIS'){const table=scenario==='TOBE'?'traffic_asp_area_tobe':'traffic_asp_area',meta=scenario==='TOBE'?'traffic_asp_tobe':'traffic_asp';return localRows(`SELECT a.*,COALESCE(m.asp_name,a.asp_code) asp_name FROM ${table} a LEFT JOIN ${meta} m ON m.depo=a.depo AND m.asp_code=a.asp_code WHERE a.depo=? ORDER BY a.source_order,a.asp_code,a.district_label`,[currentDepot()]);}
  function seedTobeRefsFromAsis(depo){
    const hasArea=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||0);
    // Merge missing ASIS roster entries even when the user already created ASP6.
    // Once TOBE area rows exist, however, preserve the user's target coverage edits.
    const meta=localRows('SELECT * FROM traffic_asp WHERE depo=? AND active=1 ORDER BY display_order,asp_code',[depo]);
    const areas=localRows('SELECT * FROM traffic_asp_area WHERE depo=? ORDER BY source_order,asp_code,district_label',[depo]);
    const stamp=nowIso();
    for(const a of meta)db.run('INSERT OR IGNORE INTO traffic_asp_tobe(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE',a.asp_code),a.asp_code,a.asp_name,a.nopol,a.vehicle_type,depo,1,a.display_order,stamp]);
    if(!hasArea){let n=0;for(const a of areas)db.run('INSERT OR IGNORE INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE-AREA',a.asp_code,a.district_key,a.podes,n++),a.asp_code,depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km,a.source_order,stamp]);}
  }
  function loadRefs(){
    const depo=currentDepot();
    seedTobeRefsFromAsis(depo);
    currentRefs={asp:localRows('SELECT * FROM traffic_asp WHERE depo=? AND active=1 ORDER BY display_order,asp_code',[depo]),areas:areaRows('ASIS'),daCover:localRows('SELECT * FROM traffic_da_cover WHERE depo=? ORDER BY divisi,source_order',[depo]),aspTobe:localRows('SELECT * FROM traffic_asp_tobe WHERE depo=? AND active=1 ORDER BY display_order,asp_code',[depo]),areasTobe:areaRows('TOBE')};
    const source=$('v95TrafficSource'),option=source?.querySelector('option[value=\"DBLL\"]');
    const sampleN=Number(localRows('SELECT COUNT(*) n FROM traffic_dbll_sample WHERE upper(trim(depo))=upper(trim(?))',[depo])[0]?.n||0);
    if(option){option.disabled=!sampleN;option.textContent=sampleN?`DB LL Workbook (Contoh · ${fmt(sampleN)} baris)`:'DB LL Workbook (Belum tersedia)';if(!sampleN&&source.value==='DBLL')source.value='LIVE';}
    renderCounts();
  }
  function renderCounts(){
    $('v95TrafficAspCount').textContent=fmt(currentRefs.asp.length);
    $('v95TrafficAreaCount').textContent=fmt(currentRefs.areas.length);
    $('v95TrafficCoverCount').textContent=fmt(currentRefs.daCover.length);
  }
  function renderAreaRefs(){
    const host=$('v95TrafficAreaTable');if(!host)return;
    const areas=currentRefs.areas;
    host.innerHTML=areas.length?`<table><thead><tr><th>ASP</th><th>Nama</th><th>Kecamatan</th><th>PODES</th><th>KINE / Kendaraan</th><th>KM</th></tr></thead><tbody>${areas.map(x=>{const asp=aspRef(x.asp_code);return `<tr><td><b>${esc(x.asp_code)}</b></td><td>${esc(asp.asp_name||'')}</td><td>${esc(x.district_label)}</td><td>${esc(x.podes||'')}</td><td>${esc(x.kine||asp.vehicle_type||'')}</td><td>${fmt(x.distance_km)}</td></tr>`}).join('')}</tbody></table>`:'<div class="empty">Area ASP belum diimpor. Gunakan tombol Impor Workbook Excel.</div>';
  }
  function renderDaCover(){
    const host=$('v95TrafficDaCoverTable');if(!host)return;
    const values=currentRefs.daCover;
    host.innerHTML=values.length?`<table><thead><tr><th>Divisi</th><th>DA Cover ASIS (Workbook)</th><th>Kecamatan</th></tr></thead><tbody>${values.map(x=>`<tr><td>${esc(x.divisi)}</td><td>${esc(x.da_label)}</td><td>${esc(x.district_label)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">DA Cover ASIS belum diimpor dari AREA TRAFIK.</div>';
  }
  function renderDaCoverTobe(){
    const host=$('v95TrafficDaCoverTobeTable');if(!host)return;
    let values=[];try{values=localRows(`SELECT m.divisi,m.team,m.da_asis,m.da_tobe,m.kec2 district_label,m.asp_cover FROM pw_area_map m WHERE m.active=1 AND upper(trim(m.depo))=upper(trim(?)) ORDER BY m.divisi,m.team,m.kec2,m.id`,[currentDepot()]);}catch(_){}
    host.innerHTML=values.length?`<table><thead><tr><th>Divisi / Tim</th><th>DA ASIS</th><th>DA TOBE</th><th>Kecamatan</th><th>ASP Cover TOBE</th></tr></thead><tbody>${values.map(x=>`<tr><td>${esc(x.divisi)} / ${esc(x.team)}</td><td>${esc(x.da_asis)}</td><td><b>${esc(x.da_tobe)}</b></td><td>${esc(x.district_label)}</td><td>${esc(x.asp_cover||'Otomatis')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Belum ada data DA-KEC pada Pecah Wilayah untuk depo ini.</div>';
  }
  function renderAreaTobe(){
    const host=$('v95TrafficAreaTobeTable');if(!host)return;
    const metas=currentRefs.aspTobe,areas=currentRefs.areasTobe;
    const form=`<div class="v95-traffic-formrow"><label>Kode ASP<input id="v95TrafficNewAspCode" placeholder="ASP6"></label><label>Nama ASP<input id="v95TrafficNewAspName" placeholder="Nama supir"></label><label>Nopol<input id="v95TrafficNewAspPlate" placeholder="D 1234 XX"></label><label>Kendaraan<input id="v95TrafficNewAspVehicle" placeholder="Pickup / Truk"></label><button type="button" id="v95TrafficAddAspTobe">Tambah ASP TOBE</button></div>`;
    const areaForm=`<div class="v95-traffic-formrow"><label>ASP tujuan<select id="v95TrafficAreaAspTobe">${metas.map(a=>`<option value="${esc(a.asp_code)}">${esc(a.asp_code)} · ${esc(a.asp_name)}</option>`).join('')}</select></label><label>Kecamatan<input id="v95TrafficAreaDistrictTobe" placeholder="Kecamatan tujuan"></label><label>PODES<input id="v95TrafficAreaPodesTobe" placeholder="Kode PODES"></label><label>KINE / Kendaraan<input id="v95TrafficAreaKineTobe" placeholder="Jenis kendaraan"></label><label>KM<input id="v95TrafficAreaKmTobe" type="number" min="0" step="0.1" value="0"></label><button type="button" id="v95TrafficAddAreaTobe" ${metas.length?'':'disabled'}>Tambah Kecamatan</button></div>`;
    const table=metas.length?`<table><thead><tr><th>ASP TOBE</th><th>Nama</th><th>Nopol</th><th>Kendaraan</th><th>Jumlah Kecamatan</th><th>Status</th></tr></thead><tbody>${metas.map(a=>`<tr><td><b>${esc(a.asp_code)}</b></td><td>${esc(a.asp_name||'')}</td><td>${esc(a.nopol||'')}</td><td>${esc(a.vehicle_type||'')}</td><td>${fmt(areas.filter(x=>x.asp_code===a.asp_code).length)}</td><td>TOBE</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Impor workbook untuk menyalin lima ASP ASIS sebagai dasar, lalu tambahkan ASP TOBE di sini.</div>';
    const areaTable=areas.length?`<table><thead><tr><th>ASP TOBE tujuan</th><th>Kecamatan</th><th>PODES</th><th>KINE</th><th>KM</th><th>Aksi</th></tr></thead><tbody>${areas.map(a=>`<tr><td><select data-v95-traffic-move-area=\"${esc(a.id)}\">${metas.map(m=>`<option value=\"${esc(m.asp_code)}\" ${m.asp_code===a.asp_code?'selected':''}>${esc(m.asp_code)} · ${esc(m.asp_name||'')}</option>`).join('')}</select></td><td>${esc(a.district_label)}</td><td>${esc(a.podes||'')}</td><td>${esc(a.kine||'')}</td><td>${fmt(a.distance_km)}</td><td><button type=\"button\" data-v95-traffic-del-area=\"${esc(a.id)}\">Hapus</button></td></tr>`).join('')}</tbody></table>`:'<div class=\"empty\">Belum ada kecamatan pada Area ASP TOBE.</div>';
    host.innerHTML=`<div class="v95-traffic-note">Area ASP ASIS tetap menjadi referensi lama. Area ASP TOBE berdiri terpisah; tambahkan ASP baru (misalnya ASP6), lalu daftarkan kecamatan tujuan di bawah. ASP Cover di DA-KEC akan mengunci penugasan ASP untuk kecamatan yang dipetakan.</div>${form}${table}<hr>${areaForm}${areaTable}`;
  }
  function renderDetail(){
    const host=$('v95TrafficDetailTable');if(!host)return;
    const list=currentItems.filter(x=>x.scenario==='ASIS').sort((a,b)=>a.route_no-b.route_no||a.week_code.localeCompare(b.week_code)||a.asp_code.localeCompare(b.asp_code)||a.da_code.localeCompare(b.da_code));
    const loadMap=new Map();for(const x of list){const k=[x.asp_code,x.route_no,x.week_code].join('|');loadMap.set(k,(loadMap.get(k)||0)+1);}
    host.innerHTML=list.length?`<table><thead><tr><th>Rute / Pekan</th><th>DA</th><th>Divisi / Tim</th><th>Kecamatan</th><th>Customer Aktif</th><th>ASP rekomendasi / koreksi</th><th>Status beban</th><th>Catatan</th></tr></thead><tbody>${list.map(x=>{const same=loadMap.get([x.asp_code,x.route_no,x.week_code].join('|'))||0;const target=Number($('v95TrafficTargetMin')?.value||3),max=Number($('v95TrafficTargetMax')?.value||4);const state=same<target?'Kurang DA':same>max?'Melebihi target':'Sesuai target';const cands=JSON.parse(x.asp_candidates||'[]');return `<tr><td><b>${x.route_no}.${esc(x.week_code)}</b></td><td>${esc(x.da_code)} · ${esc(x.da_name)}</td><td>${esc([x.division_list,x.team_list].filter(Boolean).join(' / '))}</td><td>${esc(x.district_list||'')}</td><td>${fmt(x.customer_count)}</td><td><select data-v95-traffic-asp-change="${esc(x.id)}" data-v95-traffic-scenario="ASIS"><option value="">Belum ditentukan</option>${currentRefs.asp.map(a=>`<option value="${esc(a.asp_code)}" ${a.asp_code===x.asp_code?'selected':''}>${esc(a.asp_code)} · ${esc(a.asp_name)}</option>`).join('')}</select> ${cands.length>1?`<small class="hint">${cands.length} kandidat area</small>`:''}</td><td><span class="pill">${state}</span></td><td>${esc(x.notes||'—')}</td></tr>`}).join('')}</tbody></table>`:'<div class="empty">Belum ada detail rute. Pilih depo, impor AREA TRAFIK, lalu klik Bangun Simulasi.</div>';
  }
  function routeRows(scenario,week){
    return currentItems.filter(x=>x.scenario===scenario&&x.week_code===week&&x.route_no>=1&&x.route_no<=6);
  }
  function estimateKm(rowsForDay,sameKm,diffKm){
    const districts=[...new Set(rowsForDay.flatMap(x=>String(x.district_list||'').split(',').map(s=>keyDistrict(s)).filter(Boolean)))];
    return districts.length?Number(sameKm||5)+Math.max(0,districts.length-1)*Number(diffKm||10):0;
  }
  function renderSchedule(scenario){
    const wk=$('v95TrafficWeekView')?.value||'1-3';
    const host=$(scenario==='ASIS'?'v95TrafficAsisTable':'v95TrafficTobeTable');if(!host)return;
    const list=routeRows(scenario,wk);
    const aspList=aspRefsFor(scenario);
    if(!aspList.length){host.innerHTML=`<div class="empty">Belum ada daftar ASP ${scenario}. Periksa referensi ASP ${scenario}.</div>`;return;}
    const days=[1,2,3,4,5,6],dayName=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    let out='<table class="v95-traffic-schedule"><thead><tr><th>Nama ASP</th><th>Nopol</th><th>ASP</th><th>Kendaraan</th>'+dayName.map((d,i)=>`<th colspan="3">${d} · R${i+1}</th>`).join('')+'</tr><tr><th></th><th></th><th></th><th></th>'+days.map(()=>'<th>DA</th><th>Kecamatan</th><th>Jumlah LL</th>').join('')+'</tr></thead><tbody>';
    for(const asp of aspList){
      const byDay=days.map(day=>list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day).sort((a,b)=>b.customer_count-a.customer_count||a.da_code.localeCompare(b.da_code)));
      const lineCount=Math.max(1,...byDay.map(x=>x.length));
      for(let i=0;i<lineCount;i++){
        out+=`<tr><td>${i===0?`<b>${esc(asp.asp_name)}</b>`:''}</td><td>${i===0?esc(asp.nopol||''):''}</td><td>${i===0?esc(asp.asp_code):''}</td><td>${i===0?esc(asp.vehicle_type||''):''}</td>`;
        byDay.forEach(day=>{const x=day[i];if(!x){out+='<td></td><td></td><td></td>';return;}out+=`<td>${esc(x.da_code)}</td><td>${esc(x.district_list)}</td><td>${fmt(x.customer_count)}</td>`;});
        out+='</tr>';
      }
      for(const day of days){
        const count=byDay[day-1].length;
        const min=Number($('v95TrafficTargetMin')?.value||3),max=Number($('v95TrafficTargetMax')?.value||4);
        if(count>max||count<min){/* displayed in summary below */}
      }
    }
    out+='</tbody></table>';
    const summary=[];
    for(const asp of aspList){for(const day of days){const n=list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day).length;const distance=estimateKm(list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day),$('v95TrafficKmSame')?.value,$('v95TrafficKmDifferent')?.value);const min=Number($('v95TrafficTargetMin')?.value||3),max=Number($('v95TrafficTargetMax')?.value||4);if(n)summary.push(`<span class="pill">${esc(asp.asp_code)} R${day}: ${n} DA · ±${fmt(distance)} km · ${n<min?'Kurang':n>max?'Padat':'Sesuai'}</span>`);}}
    host.innerHTML=`<div class="v95-traffic-workload">${summary.join(' ')||'Belum ada susunan untuk pekan ini.'}</div><div class="tablewrap">${out}</div>`;
  }
  function renderChanges(){
    const host=$('v95TrafficChangesTable');if(!host)return;
    const list=currentItems.filter(x=>x.scenario==='CHANGE');
    host.innerHTML=list.length?`<table><thead><tr><th>DA Asis</th><th>Rute Asis</th><th>DA Tobe</th><th>Rute Tobe</th><th>Kecamatan</th><th>Customer</th><th>Perubahan</th></tr></thead><tbody>${list.map(x=>`<tr><td>${esc(x.asis_da)}</td><td>${esc(x.asis_route)}.${esc(x.asis_week)}</td><td>${esc(x.tobe_da)}</td><td>${esc(x.tobe_route)}.${esc(x.tobe_week)}</td><td>${esc(x.district_list)}</td><td>${fmt(x.customer_count)}</td><td>${esc(x.notes||'')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Tidak ada perubahan Rute/DA/Pekan dari ASIS ke TOBE.</div>';
  }
  function loadPlans(){
    const el=$('v95TrafficPlanSelect');if(!el)return [];
    const list=localRows('SELECT id,plan_name,period_label,created_at,updated_at FROM traffic_plans WHERE depo=? ORDER BY COALESCE(updated_at,created_at) DESC,created_at DESC',[currentDepot()]);
    el.innerHTML='<option value="">Pilih simulasi tersimpan…</option>'+list.map(x=>`<option value="${esc(x.id)}">${esc(x.plan_name||'Trafik')} · ${esc(x.period_label||'')}</option>`).join('');
    if(currentPlanId)el.value=currentPlanId;
    return list;
  }
  function restorePlanForCurrentDepot(){
    const saved=currentPlanId?localRows('SELECT id FROM traffic_plans WHERE id=? AND depo=?',[currentPlanId,currentDepot()])[0]:null;
    if(saved){loadPlan(saved.id);return true;}
    const list=loadPlans();
    if(!list.length)return false;
    loadPlan(list[0].id);
    return true;
  }
  function loadPlan(id){
    const p=localRows('SELECT * FROM traffic_plans WHERE id=?',[id])[0];if(!p)throw new Error('Simulasi tidak ditemukan.');
    currentPlan=p;currentPlanId=id;currentItems=localRows('SELECT * FROM traffic_plan_items WHERE plan_id=? ORDER BY scenario,week_code,route_no,asp_code,sort_no',[id]);
    $('v95TrafficPlanName').value=p.plan_name||'';$('v95TrafficPeriod').value=p.period_label||'';$('v95TrafficTargetMin').value=p.target_min_da||3;$('v95TrafficTargetMax').value=p.target_max_da||4;$('v95TrafficKmSame').value=p.km_same_district||5;$('v95TrafficKmDifferent').value=p.km_different_district||10;
    renderAllTabs();setStatus(`Simulasi ${p.plan_name} berhasil dimuat · ${fmt(currentItems.length)} baris detail.`);
  }
  function renderAllTabs(){renderAreaRefs();renderDaCover();renderDetail();renderSchedule('ASIS');renderSchedule('TOBE');renderChanges();loadPlans();}
  function renderTabButton(active){document.querySelectorAll('[data-v95-traffic-tab]').forEach(b=>b.classList.toggle('active',b.dataset.v95TrafficTab===active));}
  function updateSummary(){
    const asis=currentItems.filter(x=>x.scenario==='ASIS'),tobe=currentItems.filter(x=>x.scenario==='TOBE'),changes=currentItems.filter(x=>x.scenario==='CHANGE');
    $('v95TrafficSummary').innerHTML=`<div class="v95-traffic-kpi"><div><b>${fmt(currentRefs.asp.length)} / ${fmt(currentRefs.aspTobe.length)}</b><small>ASP ASIS / TOBE</small></div><div><b>${fmt(new Set(asis.map(x=>x.da_code)).size)}</b><small>DA ASIS</small></div><div><b>${fmt(asis.reduce((a,x)=>a+x.customer_count,0))}</b><small>Penugasan Customer Aktif</small></div><div><b>${fmt(changes.length)}</b><small>Kelompok Perubahan</small></div><div><b>${fmt(tobe.length)}</b><small>Kelompok Rute TOBE</small></div></div>`;
  }
  function renderAllTabsAndSummary(){renderAllTabs();updateSummary();}
  async function importWorkbook(file){
    if(!window.XLSX)throw new Error('Library Excel (XLSX) belum termuat. Periksa koneksi internet.');
    const depo=currentDepot();if(!depo)throw new Error('Pilih depo tujuan untuk referensi ASP ini.');
    const buffer=await file.arrayBuffer();const wb=XLSX.read(buffer,{type:'array',cellDates:false});
    const area=wb.Sheets['AREA TRAFIK'];if(!area)throw new Error('Sheet AREA TRAFIK tidak ditemukan pada workbook.');
    const matrix=XLSX.utils.sheet_to_json(area,{header:1,raw:false,defval:''});
    const trafSheet=wb.Sheets['TRAFIK'];const traf=trafSheet?XLSX.utils.sheet_to_json(trafSheet,{header:1,raw:false,defval:''}):[];
    const dbllSheet=wb.Sheets['DB LL'];const dbllMatrix=dbllSheet?XLSX.utils.sheet_to_json(dbllSheet,{header:1,raw:false,defval:''}):[];
    const vehicle=new Map();
    for(const row of traf){const code=String(row[2]||'').trim();if(code.startsWith('ASP')&&!vehicle.has(code))vehicle.set(code,{asp_name:String(row[0]||''),nopol:String(row[1]||''),vehicle_type:String(row[3]||'')});}
    const aspMap=new Map(),areas=[],daCover=[];
    const headerIndex=matrix.findIndex(r=>norm(r[0])==='KECAMATAN'&&norm(r[2])==='ASP'&&norm(r[3])==='NAMA ASP');
    if(headerIndex<0)throw new Error('Header AREA ASP (KECAMATAN/PODES/ASP/NAMA ASP/KINE/KM) tidak ditemukan.');
    for(let i=headerIndex+1;i<matrix.length;i++){
      const r=matrix[i]||[];const district=String(r[0]||'').trim(),aspCode=String(r[2]||'').trim(),aspName=String(r[3]||'').trim();
      if(!district||!aspCode.startsWith('ASP')||!aspName)continue;
      const meta=vehicle.get(aspCode)||{};
      if(!aspMap.has(aspCode))aspMap.set(aspCode,{asp_code:aspCode,asp_name:aspName,nopol:meta.nopol||'',vehicle_type:meta.vehicle_type||'',depo,active:1,display_order:aspMap.size+1});
      areas.push({asp_code:aspCode,district_label:district,district_key:keyDistrict(district),podes:String(r[1]||''),kine:String(r[4]||meta.vehicle_type||''),distance_km:Number(String(r[5]||'').replace(',','.'))||0,source_order:i});
    }
    const blocks=[{div:'AB2',a:0,b:1},{div:'AB5',a:18,b:19},{div:'AB3',a:36,b:37},{div:'AB4',a:54,b:55}];
    for(const block of blocks){
      const div=String(matrix[0]?.[block.a]||block.div).trim().toUpperCase()||block.div;
      for(let i=3;i<headerIndex;i++){
        const r=matrix[i]||[];const daLabel=String(r[block.a]||'').trim(),district=String(r[block.b]||'').trim();
        if(!daLabel||!district||/^(ASP\s*\d+)$/i.test(daLabel))continue;
        const daCode=daLabel.split('-')[0].trim();
        daCover.push({divisi:div,da_label:daLabel,da_code:daCode,district_label:district,district_key:keyDistrict(district),source_order:i});
      }
    }
    if(!areas.length||!aspMap.size)throw new Error('Tidak menemukan baris Area ASP yang dapat diimpor.');
    const dbllRows=[];let dbllParsed=false;
    if(dbllMatrix.length){
      const hix=dbllMatrix.findIndex(r=>norm(r[0])==='CUSTOMER'&&norm(r[3])==='KECAMATAN');
      if(hix>=0){dbllParsed=true;const h=dbllMatrix[hix].map(norm),col=k=>h.indexOf(norm(k));
        const ix={customer:col('Customer'),name:col('Nama Customer'),district:col('Kecamatan'),route:col('R'),week:col('P'),da:col('Kd DA'),depo:col('DEPO'),team:col('TEAM'),divisi:col('DIV'),daTobe:col('DA TOBE'),routeTobe:col('R TOBE'),weekTobe:col('P TOBE')};
        for(let i=hix+1;i<dbllMatrix.length;i++){const r=dbllMatrix[i]||[],div=String(r[ix.divisi]||'').trim().toUpperCase(),team=String(r[ix.team]||'').trim().toUpperCase().replace(/[-_]+/g,' '),route=String(r[ix.route]||'').trim(),week=String(r[ix.week]||'').trim(),da=String(r[ix.da]||'').trim(),customer=String(r[ix.customer]||'').trim(),rowDepo=String(r[ix.depo]||depo).trim()||depo;
          const eligible=(['AB2','AB3'].includes(div)&&(/\bBINTANG\b/.test(team)||/\bOT\b/.test(team)))||['AB4','SPC BB'].includes(div);
          if(rowDepo.toUpperCase()!==depo.toUpperCase()||!eligible||!customer||!da||Number(route)<1||Number(route)>6||!weekSlots(week).length)continue;
          const tobeRoute=String(r[ix.routeTobe]||route).trim(),tobeWeek=String(r[ix.weekTobe]||week).trim();
          dbllRows.push({id:refId(depo,'DBLL',i,customer,div),depo:rowDepo,customer_code:customer,customer_label:String(r[ix.name]||customer).trim(),district_label:String(r[ix.district]||'').trim(),divisi:div,team:String(r[ix.team]||'').trim(),da_asis:da,da_tobe:String(r[ix.daTobe]||da).trim()||da,route_asis:route,route_tobe:tobeRoute,week_asis:week,week_tobe:tobeWeek});
        }
      }
    }
    const stamp=nowIso();
    db.run('BEGIN');
    try{
      db.run('DELETE FROM traffic_asp WHERE depo=?',[depo]);
      db.run('DELETE FROM traffic_asp_area WHERE depo=?',[depo]);
      db.run('DELETE FROM traffic_da_cover WHERE depo=?',[depo]);
      for(const a of aspMap.values())db.run('INSERT INTO traffic_asp(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[
        refId(depo,a.asp_code),a.asp_code,a.asp_name,a.nopol,a.vehicle_type,depo,1,a.display_order,stamp]);
      const existingTobe=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_tobe WHERE depo=?',[depo])[0]?.n||0);
      if(!existingTobe){for(const a of aspMap.values())db.run('INSERT OR IGNORE INTO traffic_asp_tobe(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE',a.asp_code),a.asp_code,a.asp_name,a.nopol,a.vehicle_type,depo,1,a.display_order,stamp]);}
      let n=0;
      for(const a of areas)db.run('INSERT INTO traffic_asp_area(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[
        refId(depo,a.asp_code,a.district_key,a.podes,n++),a.asp_code,depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km,a.source_order,stamp]);
      const existingTobeArea=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||0);
      if(!existingTobeArea){n=0;for(const a of areas)db.run('INSERT OR IGNORE INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE-AREA',a.asp_code,a.district_key,a.podes,n++),a.asp_code,depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km,a.source_order,stamp]);}
      n=0;
      for(const a of daCover)db.run('INSERT INTO traffic_da_cover(id,depo,divisi,da_label,da_code,district_label,district_key,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[
        refId(depo,a.divisi,a.da_code,a.district_key,n++),depo,a.divisi,a.da_label,a.da_code,a.district_label,a.district_key,a.source_order,stamp]);
      if(dbllParsed){db.run('DELETE FROM traffic_dbll_sample WHERE depo=?',[depo]);for(const x of dbllRows)db.run('INSERT OR REPLACE INTO traffic_dbll_sample(id,depo,customer_code,customer_label,district_label,divisi,team,da_asis,da_tobe,route_asis,route_tobe,week_asis,week_tobe) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[x.id,x.depo,x.customer_code,x.customer_label,x.district_label,x.divisi,x.team,x.da_asis,x.da_tobe,x.route_asis,x.route_tobe,x.week_asis,x.week_tobe]);}
      db.run('COMMIT');
    }catch(e){db.run('ROLLBACK');throw e;}
    await persist();loadRefs();renderAllTabs();const sampleN=Number(localRows('SELECT COUNT(*) n FROM traffic_dbll_sample WHERE depo=?',[depo])[0]?.n||0);const source=$('v95TrafficSource');if(source){const opt=source.querySelector('option[value="DBLL"]');if(opt){opt.disabled=!sampleN;opt.textContent=sampleN?`DB LL Workbook (Contoh · ${fmt(sampleN)} baris)`:'DB LL Workbook (Belum tersedia)';}}setStatus(`Referensi berhasil diimpor untuk ${depo}: ${aspMap.size} ASP ASIS, ${areas.length} Area ASP ASIS, ${daCover.length} DA Cover ASIS, ${currentRefs.aspTobe.length} ASP TOBE, ${fmt(sampleN)} baris contoh DB LL sesuai filter Pecah Wilayah.`);
    try{if(typeof v95ScheduleBackgroundSync==='function')v95ScheduleBackgroundSync(100,'traffic-reference-import');}catch(_){}
  }
  function selectAspCandidates(groups,aspRefRows){
    const meta=new Map(aspRefRows.map(x=>[x.asp_code,x]));
    return groups.map(g=>{
      const districts=String(g.district_list||'').split(',').map(x=>keyDistrict(x)).filter(Boolean);
      const found=localRows('SELECT asp_code,distance_km FROM traffic_asp_area WHERE depo=? AND district_key IN ('+(districts.length?districts.map(()=>'?').join(','):'NULL')+')',[currentDepot(),...districts]);
      const unique=new Map();for(const x of found){const old=unique.get(x.asp_code)||{score:0,km:0,n:0};old.score++;old.km+=Number(x.distance_km||0);old.n++;unique.set(x.asp_code,old);}
      return {group:g,found:[...unique.entries()].map(([code,x])=>({asp_code:code,score:x.score,km:x.n?x.km/x.n:0,asp_name:meta.get(code)?.asp_name||code})).sort((a,b)=>b.score-a.score||a.km-b.km)};
    });
  }
  function storePlanRows(planId,groups,changes,aspRefs,options){
    const stamp=nowIso(),all=[];
    const toStored=(g,scenario,aspField)=>({id:mkId(),plan_id:planId,scenario,week_code:g.week_code,route_no:g.route_no,asp_code:g.asp_code||'',da_code:g.da_code,da_name:g.da_name,district_list:g.district_list,customer_count:g.customer_count,division_list:g.division_list,team_list:g.team_list,asp_candidates:JSON.stringify(g.asp_candidates||[]),asis_da:scenario==='ASIS'?g.da_code:'',asis_route:scenario==='ASIS'?String(g.route_no):'',asis_week:scenario==='ASIS'?g.week_code:'',tobe_da:scenario==='TOBE'?g.da_code:'',tobe_route:scenario==='TOBE'?String(g.route_no):'',tobe_week:scenario==='TOBE'?g.week_code:'',tobe_asp_code:scenario==='CHANGE'?g.tobe_asp_code:'',locked:0,sort_no:all.length+1,notes:g.notes||'',updated_at:stamp});
    for(const g of groups.asis)all.push(toStored(g,'ASIS','asp_code'));
    for(const g of groups.tobe)all.push(toStored(g,'TOBE','tobe_asp_code'));
    for(const g of changes){all.push({id:mkId(),plan_id:planId,scenario:'CHANGE',week_code:weekSlots(g.week_asis)[0]||g.week_asis,route_no:Number(g.route_asis)||1,asp_code:g.asp_code||'',da_code:g.da_asis,da_name:g.da_asis,district_list:g.district_list,customer_count:g.customer_count,division_list:'',team_list:'',asp_candidates:'[]',asis_da:g.da_asis,asis_route:g.route_asis,asis_week:g.week_asis,tobe_da:g.da_tobe,tobe_route:g.route_tobe,tobe_week:g.week_tobe,tobe_asp_code:g.tobe_asp_code||'',locked:0,sort_no:all.length+1,notes:g.reason||'',updated_at:stamp});}
    db.run('BEGIN');
    try{
      db.run('INSERT INTO traffic_plans(id,depo,plan_name,period_label,source_mode,target_min_da,target_max_da,km_same_district,km_different_district,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[
        planId,currentDepot(),options.name,options.period,options.sourceMode||'LIVE',options.min,options.max,options.sameKm,options.diffKm,'DRAFT',stamp,stamp]);
      for(const x of all)db.run(`INSERT INTO traffic_plan_items(id,plan_id,scenario,week_code,route_no,asp_code,da_code,da_name,district_list,customer_count,division_list,team_list,asp_candidates,asis_da,asis_route,asis_week,tobe_da,tobe_route,tobe_week,tobe_asp_code,locked,sort_no,notes,updated_at)
        VALUES(${Array(24).fill('?').join(',')})`,[
          x.id,x.plan_id,x.scenario,x.week_code,x.route_no,x.asp_code,x.da_code,x.da_name,x.district_list,x.customer_count,x.division_list,x.team_list,x.asp_candidates,x.asis_da,x.asis_route,x.asis_week,x.tobe_da,x.tobe_route,x.tobe_week,x.tobe_asp_code,x.locked,x.sort_no,x.notes,x.updated_at]);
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
    await persist();loadRefs();renderAreaTobe();try{window.v95TrafficRefresh?.();}catch(_){}setStatus(`ASP TOBE ${code} berhasil ditambahkan. Tambahkan kecamatan cover-nya atau pilih pada kolom ASP Cover di DA-KEC.`);
  }
  async function addAreaTobe(){
    const depo=currentDepot(),asp=String($('v95TrafficAreaAspTobe')?.value||'').trim(),district=String($('v95TrafficAreaDistrictTobe')?.value||'').trim(),podes=String($('v95TrafficAreaPodesTobe')?.value||'').trim(),kine=String($('v95TrafficAreaKineTobe')?.value||'').trim(),km=Number($('v95TrafficAreaKmTobe')?.value||0);
    if(!asp||!district)throw new Error('Pilih ASP TOBE dan isi kecamatan.');
    const key=keyDistrict(district),exists=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=? AND asp_code=? AND district_key=?',[depo,asp,key])[0]?.n||0);if(exists)throw new Error(`Kecamatan ${district} sudah tercatat untuk ${asp}.`);
    const n=Number(localRows('SELECT COALESCE(MAX(source_order),0)+1 n FROM traffic_asp_area_tobe WHERE depo=?',[depo])[0]?.n||1);
    db.run('INSERT INTO traffic_asp_area_tobe(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[refId(depo,'TOBE-AREA',asp,key,n),asp,depo,district,key,podes,kine,km,n,nowIso()]);
    await persist();loadRefs();renderAreaTobe();try{window.v95TrafficRefresh?.();}catch(_){}setStatus(`Area kecamatan ${district} ditambahkan ke ${asp} TOBE.`);
  }
  async function moveAreaTobe(id,aspCode){
    const depo=currentDepot(),row=localRows('SELECT * FROM traffic_asp_area_tobe WHERE id=? AND depo=?',[id,depo])[0];
    if(!row)throw new Error('Baris Area ASP TOBE tidak ditemukan.');
    const target=aspRefsFor('TOBE').find(x=>x.asp_code===aspCode);if(!target)throw new Error('ASP TOBE tujuan belum terdaftar.');
    const exists=Number(localRows('SELECT COUNT(*) n FROM traffic_asp_area_tobe WHERE depo=? AND asp_code=? AND district_key=? AND id<>?',[depo,aspCode,row.district_key,id])[0]?.n||0);
    if(exists)throw new Error(`Kecamatan ${row.district_label} sudah ada pada ${aspCode}.`);
    db.run('UPDATE traffic_asp_area_tobe SET asp_code=?,updated_at=? WHERE id=? AND depo=?',[aspCode,nowIso(),id,depo]);
    await persist();loadRefs();renderAreaTobe();setStatus(`Area ${row.district_label} dipindahkan dari ${row.asp_code} ke ${aspCode}.`);
    try{window.v95TrafficRefresh?.();}catch(_){}
  }
  async function deleteAreaTobe(id){
    db.run('DELETE FROM traffic_asp_area_tobe WHERE id=? AND depo=?',[id,currentDepot()]);await persist();loadRefs();renderAreaTobe();setStatus('Area ASP TOBE dihapus.');
    try{window.v95TrafficRefresh?.();}catch(_){}
  }
  async function buildSimulation(){
    if(!db)throw new Error('Buka database customer terlebih dahulu.');
    const depo=currentDepot();if(!depo)throw new Error('Pilih depo terlebih dahulu.');
    loadRefs();if(!currentRefs.asp.length)throw new Error('Referensi ASP belum ada. Impor workbook format trafik terlebih dahulu.');
    const options={name:String($('v95TrafficPlanName').value||`Trafik ${periodDefault()}`).trim(),period:String($('v95TrafficPeriod').value||periodDefault()).trim(),min:Number($('v95TrafficTargetMin').value||3),max:Number($('v95TrafficTargetMax').value||4),sameKm:Number($('v95TrafficKmSame').value||5),diffKm:Number($('v95TrafficKmDifferent').value||10),sourceMode:String($('v95TrafficSource')?.value||'LIVE')};
    if(options.min<1||options.max<options.min)throw new Error('Target jumlah DA per ASP tidak valid.');
    setBusy(true,options.sourceMode==='DBLL'?'Mengambil DB LL contoh dari workbook…':'Menyiapkan Detail Pecah Wilayah V95…');await new Promise(r=>setTimeout(r,40));
    try{
      const raw=await queryTrafficDetail(depo,options.sourceMode);
      if(!raw.asis.length)throw new Error(`Tidak ditemukan customer pada ${depo} dengan aturan Detail Pecah Wilayah (Rute 1–6).`);
      const areas=currentRefs.areas,areasTobe=currentRefs.areasTobe;
      setStatus(`Menyusun rute ASIS… ${fmt(raw.asis.length)} kombinasi DA/rute/kecamatan.`);await new Promise(r=>setTimeout(r,40));
      const asis=groupRouteRows(raw.asis,'ASIS',areas,options,currentRefs.asp);
      setStatus(`Menyusun rute TOBE… ${fmt(raw.tobe.length)} kombinasi DA/rute/kecamatan.`);await new Promise(r=>setTimeout(r,40));
      const tobe=groupRouteRows(raw.tobe,'TOBE',areasTobe,options,currentRefs.aspTobe);
      const changes=buildChangeGroups(raw.changes,asis,tobe);
      const planId=mkId();
      const stored=storePlanRows(planId,{asis,tobe},changes,currentRefs.asp,options);
      await persist();currentPlanId=planId;currentPlan=localRows('SELECT * FROM traffic_plans WHERE id=?',[planId])[0];currentItems=stored;
      renderAllTabsAndSummary();loadPlans();$('v95TrafficPlanSelect').value=planId;
      setStatus(`Simulasi selesai: ${fmt(asis.length)} rute ASIS, ${fmt(tobe.length)} rute TOBE, ${fmt(changes.length)} kelompok perubahan · ${fmt(raw.bulk?1:0)} mode lookup area massal.`);
      try{if(typeof v95ScheduleBackgroundSync==='function')v95ScheduleBackgroundSync(100,'traffic-plan-build');}catch(_){}
    }finally{setBusy(false);}
  }
  async function updateAsp(itemId,scenario,aspCode){
    const row=currentItems.find(x=>x.id===itemId);if(!row)return;
    const stamp=nowIso();
    db.run('UPDATE traffic_plan_items SET asp_code=?,locked=1,updated_at=? WHERE id=?',[aspCode,stamp,itemId]);
    row.asp_code=aspCode;row.locked=1;
    if(scenario==='ASIS'){
      const linked=currentItems.filter(x=>x.scenario==='CHANGE'&&x.asis_da===row.da_code&&Number(x.asis_route)===Number(row.route_no)&&weekSlots(x.asis_week).includes(row.week_code));
      for(const x of linked){db.run('UPDATE traffic_plan_items SET asp_code=?,updated_at=? WHERE id=?',[aspCode,stamp,x.id]);x.asp_code=aspCode;}
    }else if(scenario==='TOBE'){
      const linked=currentItems.filter(x=>x.scenario==='CHANGE'&&x.tobe_da===row.da_code&&Number(x.tobe_route)===Number(row.route_no)&&weekSlots(x.tobe_week).includes(row.week_code));
      for(const x of linked){db.run('UPDATE traffic_plan_items SET tobe_asp_code=?,updated_at=? WHERE id=?',[aspCode,stamp,x.id]);x.tobe_asp_code=aspCode;}
    }
    await persist();renderSchedule(scenario);renderDetail();renderChanges();setStatus(`ASP untuk ${row.da_code} diperbarui menjadi ${aspCode||'Belum ditetapkan'}.`);
  }
  function renderEditableSchedule(scenario){
    const wk=$('v95TrafficWeekView')?.value||'1-3';const host=$(scenario==='ASIS'?'v95TrafficAsisTable':'v95TrafficTobeTable');if(!host)return;
    const list=routeRows(scenario,wk);const aspList=aspRefsFor(scenario).slice();if(list.some(x=>!x.asp_code)&&!aspList.some(x=>!x.asp_code))aspList.push({asp_code:'',asp_name:'Belum ditentukan',nopol:'',vehicle_type:''});
    const groupsByAsp=new Map(aspList.map(x=>[x.asp_code,[]]));
    for(const x of list){if(!groupsByAsp.has(x.asp_code))groupsByAsp.set(x.asp_code,[]);groupsByAsp.get(x.asp_code).push(x);}
    let out='<div class="tablewrap"><table class="v95-traffic-schedule"><thead><tr><th>Nama ASP / Kendaraan</th><th>ASP</th>'+[1,2,3,4,5,6].map((d)=>`<th>R${d} · ${['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'][d-1]}</th>`).join('')+'</tr></thead><tbody>';
    for(const asp of aspList){
      const byDay=[1,2,3,4,5,6].map(day=>list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day).sort((a,b)=>b.customer_count-a.customer_count||a.da_code.localeCompare(b.da_code)));
      const max=Math.max(1,...byDay.map(a=>a.length));
      for(let ix=0;ix<max;ix++){
        out+=`<tr><td>${ix===0?`<b>${esc(asp.asp_name)}</b><div class="hint">${esc(asp.nopol)} · ${esc(asp.vehicle_type)}</div>`:''}</td><td>${ix===0?esc(asp.asp_code):''}</td>`;
        byDay.forEach((day)=>{const x=day[ix];if(!x){out+='<td></td>';return;}const opts=aspList.map(a=>`<option value="${esc(a.asp_code)}" ${a.asp_code===x.asp_code?'selected':''}>${esc(a.asp_code)} · ${esc(a.asp_name)}</option>`).join('');out+=`<td><div class="v95-traffic-dayitem"><b>${esc(x.da_code)}</b> · ${esc(x.da_name)}<small>${esc(x.district_list)}</small><small>${fmt(x.customer_count)} customer</small>${x.notes?`<small class="v95-traffic-item-note">${esc(x.notes)}</small>`:''}<select data-v95-traffic-asp-change="${esc(x.id)}" data-v95-traffic-scenario="${scenario}"><option value="">Belum ditentukan</option>${opts}</select></div></td>`;});
        out+='</tr>';
      }
    }
    out+='</tbody></table></div>';
    const stats=[];for(const asp of aspList){for(let day=1;day<=6;day++){const n=list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day).length;if(!n)continue;const min=Number($('v95TrafficTargetMin').value||3),max=Number($('v95TrafficTargetMax').value||4);const km=estimateKm(list.filter(x=>x.asp_code===asp.asp_code&&x.route_no===day),$('v95TrafficKmSame').value,$('v95TrafficKmDifferent').value);stats.push(`<span class="pill">${esc(asp.asp_code)} R${day}: ${n} DA · ±${fmt(km)} km · ${n<min?'Kurang':n>max?'Padat':'Sesuai'}</span>`);}}
    host.innerHTML=`<div class="v95-traffic-workload">${stats.join(' ')||'Belum ada susunan untuk pekan ini.'}</div>${out}`;
  }
  function buildChangesWithAsp(changes,asis,tobe){return buildChangeGroups(changes,asis,tobe);}
  function renderExportSummary(){const p=currentPlan;if(!p)return;}
  function renderAllTabs(){renderAreaRefs();renderAreaTobe();renderDaCover();renderDaCoverTobe();renderDetail();renderEditableSchedule('ASIS');renderEditableSchedule('TOBE');renderChanges();updateSummary();}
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
  function exportWorkbook(){
    if(!currentPlanId||!currentItems.length)throw new Error('Belum ada simulasi tersimpan untuk diekspor.');
    const wb=XLSX.utils.book_new();
    const rekap=[['Kd DA','DA','HP','Minggu','Kecamatan','Count of Kecamatan','ASP','Nama ASP','Customer Aktif']];
    for(const x of currentItems.filter(i=>i.scenario==='ASIS'))rekap.push([x.da_code,x.da_name,x.route_no,x.week_code,x.district_list,x.customer_count,x.asp_code,aspRef(x.asp_code).asp_name||'',x.customer_count]);
    const wsRekap=XLSX.utils.aoa_to_sheet(rekap);wsRekap['!cols']=[{wch:13},{wch:30},{wch:8},{wch:12},{wch:40},{wch:16},{wch:10},{wch:20},{wch:18}];XLSX.utils.book_append_sheet(wb,wsRekap,'REKAP');
    exportScheduleSheet(wb,'TRAFIK','ASIS');exportScheduleSheet(wb,'TRAFIK TOBE','TOBE');
    const changeRows=[['KODE DA','KECAMATAN','RUTE ASIS','RUTE TOBE','ASP ASIS','ASP TOBE','CUSTOMER','KETERANGAN']];
    for(const x of currentItems.filter(i=>i.scenario==='CHANGE'))changeRows.push([x.asis_da,x.district_list,`${x.asis_route}.${x.asis_week}`,`${x.tobe_route}.${x.tobe_week}`,x.asp_code,x.tobe_asp_code,x.customer_count,x.notes]);
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(changeRows),'PERUBAHAN');
    const area=[['KECAMATAN','PODES','ASP','NAMA ASP','KINE','KM'],...currentRefs.areas.map(x=>[x.district_label,x.podes,x.asp_code,aspRef(x.asp_code,'ASIS').asp_name||'',x.kine,x.distance_km])];
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(area),'AREA ASP ASIS');
    const areaTobe=[['KECAMATAN','PODES','ASP TOBE','NAMA ASP','KINE','KM'],...currentRefs.areasTobe.map(x=>[x.district_label,x.podes,x.asp_code,aspRef(x.asp_code,'TOBE').asp_name||'',x.kine,x.distance_km])];XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(areaTobe),'AREA ASP TOBE');
    const da=[['DIVISI','DA COVER ASIS (WORKBOOK)','KECAMATAN'],...currentRefs.daCover.map(x=>[x.divisi,x.da_label,x.district_label])];XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(da),'DA COVER ASIS');
    let daTobe=[];try{daTobe=localRows('SELECT divisi,team,da_asis,da_tobe,kec2,asp_cover FROM pw_area_map WHERE active=1 AND upper(trim(depo))=upper(trim(?)) ORDER BY divisi,team,kec2',[currentDepot()]);}catch(_){}
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['DIVISI','TIM','DA ASIS','DA TOBE','KECAMATAN','ASP COVER'],...daTobe.map(x=>[x.divisi,x.team,x.da_asis,x.da_tobe,x.kec2,x.asp_cover||''])]),'DA COVER TOBE');
    XLSX.writeFile(wb,`Trafik_Kiriman_${currentDepot()}_${String(currentPlan.period_label||'').replace(/\s+/g,'_')}.xlsx`,{compression:true});
  }
  function renderArea(){renderAreaRefs();}
  function bind(){
    const host=$('v95TrafficModule');if(!host||host.dataset.bound)return;host.dataset.bound='1';
    host.addEventListener('click',e=>{const tab=e.target.closest('[data-v95-traffic-tab]');if(tab){setTab(tab.dataset.v95TrafficTab);return;}});
    host.addEventListener('change',e=>{
      const b=e.target.closest('[data-v95-traffic-asp-change]');if(b){updateAsp(b.dataset.v95TrafficAspChange,b.dataset.v95TrafficScenario,b.value).catch(err=>setStatus(err.message,true));return;}
      const move=e.target.closest('[data-v95-traffic-move-area]');if(move)moveAreaTobe(move.dataset.v95TrafficMoveArea,move.value).catch(err=>{setStatus(err.message,true);renderAreaTobe();});
    });
    host.addEventListener('click',e=>{
      if(e.target.id==='v95TrafficAddAspTobe'){addAspTobe().catch(err=>setStatus(err.message,true));return;}
      if(e.target.id==='v95TrafficAddAreaTobe'){addAreaTobe().catch(err=>setStatus(err.message,true));return;}
      const del=e.target.closest('[data-v95-traffic-del-area]');if(del){deleteAreaTobe(del.dataset.v95TrafficDelArea).catch(err=>setStatus(err.message,true));return;}
    });
    $('v95TrafficDepot')?.addEventListener('change',()=>{currentPlanId='';currentPlan=null;currentItems=[];loadRefs();loadPlans();renderAllTabsAndSummary();restorePlanForCurrentDepot();});
    $('v95TrafficPlanSelect')?.addEventListener('change',e=>{if(e.target.value)try{loadPlan(e.target.value)}catch(err){setStatus(err.message,true)}});
    $('v95TrafficWeekView')?.addEventListener('change',()=>{renderSchedule('ASIS');renderSchedule('TOBE')});
    $('v95TrafficSource')?.addEventListener('change',()=>{const sample=Number(localRows('SELECT COUNT(*) n FROM traffic_dbll_sample WHERE depo=?',[currentDepot()])[0]?.n||0);if($('v95TrafficSource').value==='DBLL'&&!sample){$('v95TrafficSource').value='LIVE';setStatus('DB LL contoh belum tersedia. Pilih sumber live atau impor workbook yang memuat DB LL.',true);}});
    $('v95TrafficImport')?.addEventListener('click',()=>$('v95TrafficWorkbook').click());
    $('v95TrafficWorkbook')?.addEventListener('change',e=>{const f=e.target.files?.[0];if(f){setBusy(true,'Membaca workbook referensi ASP…');importWorkbook(f).catch(err=>setStatus(err.message||String(err),true)).finally(()=>setBusy(false));e.target.value='';}});
    $('v95TrafficBuild')?.addEventListener('click',()=>buildSimulation().catch(err=>{console.error('Trafik Kiriman:',err);setStatus('Simulasi gagal: '+(err.message||err),true)}));
    $('v95TrafficExport')?.addEventListener('click',()=>{try{exportWorkbook();setStatus('Workbook trafik berhasil diekspor.')}catch(e){setStatus(e.message,true)}});
    $('v95TrafficSave')?.addEventListener('click',async()=>{if(!currentPlanId)return setStatus('Bangun simulasi terlebih dahulu.',true);const name=$('v95TrafficPlanName').value,period=$('v95TrafficPeriod').value;db.run('UPDATE traffic_plans SET plan_name=?,period_label=?,target_min_da=?,target_max_da=?,km_same_district=?,km_different_district=?,updated_at=? WHERE id=?',[name,period,Number($('v95TrafficTargetMin').value||3),Number($('v95TrafficTargetMax').value||4),Number($('v95TrafficKmSame').value||5),Number($('v95TrafficKmDifferent').value||10),nowIso(),currentPlanId]);await persist();currentPlan=localRows('SELECT * FROM traffic_plans WHERE id=?',[currentPlanId])[0];loadPlans();setStatus('Pengaturan simulasi tersimpan ke SQLite dan antrean sinkronisasi.');});
    $('v95TrafficReloadRefs')?.addEventListener('click',()=>{loadRefs();renderAllTabsAndSummary();loadPlans();const restored=restorePlanForCurrentDepot();setStatus(restored?'Referensi dan simulasi terakhir dimuat dari cache lokal.':'Referensi trafik dimuat dari cache lokal.');});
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
      #v95TrafficModule .v95-traffic-dayitem small{display:block;color:var(--muted);margin:2px 0}
      #v95TrafficModule .v95-traffic-dayitem .v95-traffic-item-note{color:#8a5a12;background:#fff7e6;padding:3px 5px;border-radius:5px;white-space:normal}
      #v95TrafficModule .v95-traffic-dayitem select{width:100%;min-width:130px;margin-top:3px}
      #v95TrafficModule .v95-traffic-note{font-size:11px;color:var(--muted);line-height:1.45;margin-top:8px}
      #v95TrafficModule .v95-traffic-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:end}
      #v95TrafficModule .v95-traffic-formrow{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:10px 0;padding:10px;background:#f8fafc;border:1px solid var(--line);border-radius:8px}
      #v95TrafficModule .v95-traffic-formrow label{min-width:115px;flex:1}
      @media(max-width:850px){#v95TrafficModule .v95-traffic-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}#v95TrafficModule .v95-traffic-toolbar{align-items:stretch}#v95TrafficModule .v95-traffic-toolbar>*{flex:1 1 130px}}
    </style>
    <div class="sectiontitle"><div><h2>Trafik Kiriman</h2><span class="hint">Susunan kiriman ASP berdasarkan Detail Pecah Wilayah dengan Area DA/ASP ASIS dan TOBE terpisah.</span></div><span class="pill">CustomerStudio V95</span></div>
    <div class="notice"><b>Prinsip simulasi:</b> sumber LIVE mengikuti Detail Pecah Wilayah V95. DB LL pada workbook hanya menjadi sampel pembanding dengan filter yang sama; customer yang cocok dengan cache live memakai DA/Rute/Pekan TOBE dan ASP Cover terbaru dari Pecah Wilayah. Area Cover DA ASIS dan Area ASP ASIS tetap terpisah dari Area TOBE. DA TOBE mengikuti DA-KEC &amp; Perubahan Area (termasuk 5 cover DA dan ASP Cover), sedangkan daftar Area ASP TOBE bisa diubah atau ditambah menjadi ASP6, ASP7, dan seterusnya. Perubahan TOBE tidak mengubah assignment ASIS.</div>
    <div class="v95-traffic-toolbar">
      <label>Depo<select id="v95TrafficDepot"></select></label>
      <label>Nama simulasi<input id="v95TrafficPlanName" value="Trafik ${esc(periodDefault())}" style="min-width:190px"></label>
      <label>Periode<input id="v95TrafficPeriod" value="${esc(periodDefault())}" style="min-width:130px"></label>
      <label>Sumber simulasi<select id="v95TrafficSource"><option value="LIVE">Detail Pecah Wilayah V95 (Live)</option><option value="DBLL" disabled>DB LL Workbook (Belum tersedia)</option></select></label>
      <label>Target DA/ASP/hari<input id="v95TrafficTargetMin" type="number" min="1" max="20" value="3" style="width:64px"><small>Minimal</small></label>
      <label>Target maksimal<input id="v95TrafficTargetMax" type="number" min="1" max="20" value="4" style="width:64px"></label>
      <label>KM kecamatan sama<input id="v95TrafficKmSame" type="number" min="0" value="5" style="width:70px"></label>
      <label>KM beda kecamatan<input id="v95TrafficKmDifferent" type="number" min="0" value="10" style="width:70px"></label>
      <div class="v95-traffic-actions"><input type="file" id="v95TrafficWorkbook" accept=".xlsx,.xls" hidden><button id="v95TrafficImport" type="button">Impor Workbook Excel</button><button id="v95TrafficBuild" type="button" class="primary">Bangun Simulasi</button><button id="v95TrafficSave" type="button">Simpan Perubahan</button><button id="v95TrafficExport" type="button">Export Excel</button></div>
      <label>Simulasi tersimpan<select id="v95TrafficPlanSelect" style="min-width:190px"></select></label>
      <button id="v95TrafficReloadRefs" type="button">Muat Referensi</button>
    </div>
    <div class="card" style="margin-bottom:12px"><div id="v95TrafficSummary" class="v95-traffic-kpi"><div><b>0</b><small>ASP</small></div></div></div>
    <div id="v95TrafficStatus" class="notice">Belum ada referensi ASP. Impor workbook contoh untuk menyiapkan Area ASP dan DA Cover.</div>
    <div class="v95-traffic-tabs">
      <button type="button" data-v95-traffic-tab="area" class="active">Area ASP ASIS</button><button type="button" data-v95-traffic-tab="areaTobe">Area ASP TOBE</button><button type="button" data-v95-traffic-tab="cover">DA Cover ASIS</button><button type="button" data-v95-traffic-tab="coverTobe">DA Cover TOBE</button><button type="button" data-v95-traffic-tab="detail">Detail Rute DA</button><button type="button" data-v95-traffic-tab="asis">Trafik ASIS</button><button type="button" data-v95-traffic-tab="tobe">Trafik TOBE</button><button type="button" data-v95-traffic-tab="changes">Perubahan</button>
      <label style="margin-left:auto">Pekan jadwal<select id="v95TrafficWeekView"><option value="1-3">Pekan 1-3</option><option value="2-4">Pekan 2-4</option></select></label>
    </div>
    <div data-v95-traffic-panel="area"><div class="panel"><h3>Area ASP ASIS</h3><div id="v95TrafficAreaTable" class="tablewrap"></div><div class="v95-traffic-note">Referensi cover awal dari sheet AREA TRAFIK. Tidak berubah ketika ASP TOBE ditambah atau area tujuan dipindahkan.</div></div></div>
    <div data-v95-traffic-panel="areaTobe" hidden><div class="panel"><div class="sectiontitle"><h3>Area ASP TOBE</h3><span class="hint">Dapat menambah ASP baru dan mengganti kecamatan cover tujuan</span></div><div id="v95TrafficAreaTobeTable" class="tablewrap"></div></div></div>
    <div data-v95-traffic-panel="cover" hidden><div class="panel"><h3>DA Cover ASIS — Workbook</h3><div id="v95TrafficDaCoverTable" class="tablewrap"></div><div class="v95-traffic-note">Referensi DA Cover awal yang berdiri di luar perubahan Pecah Wilayah.</div></div></div>
    <div data-v95-traffic-panel="coverTobe" hidden><div class="panel"><h3>DA Cover TOBE — Pecah Wilayah</h3><div id="v95TrafficDaCoverTobeTable" class="tablewrap"></div><div class="v95-traffic-note">Mengikuti DA-KEC & Perubahan Area pada modul Pecah Wilayah, termasuk ASP Cover TOBE.</div></div></div>
    <div data-v95-traffic-panel="detail" hidden><div class="panel"><div class="sectiontitle"><h3>Detail Rute DA — Customer Aktif</h3><span class="hint">Mengikuti filter Detail Pecah Wilayah; DB LL hanya pilihan sampel pembanding</span></div><div id="v95TrafficDetailTable" class="tablewrap"></div></div></div>
    <div data-v95-traffic-panel="asis" hidden><div class="panel"><div class="sectiontitle"><h3>Susunan Trafik ASIS</h3><span class="hint">Rute DA sebelum simulasi Pecah Wilayah</span></div><div id="v95TrafficAsisTable"></div></div></div>
    <div data-v95-traffic-panel="tobe" hidden><div class="panel"><div class="sectiontitle"><h3>Susunan Trafik TOBE</h3><span class="hint">Rute DA setelah RKP/Area DA TOBE</span></div><div id="v95TrafficTobeTable"></div></div></div>
    <div data-v95-traffic-panel="changes" hidden><div class="panel"><div class="sectiontitle"><h3>Perubahan ASIS → TOBE</h3><span class="hint">Rincian DA, rute, pekan, kecamatan dan customer yang berubah</span></div><div id="v95TrafficChangesTable" class="tablewrap"></div></div></div>
    <div class="v95-traffic-note">Estimasi perjalanan memakai asumsi dari workbook: kecamatan sama 5 km, kecamatan berbeda 10 km. Rekomendasi ASP menyeimbangkan jumlah DA per ASP/hari (target 3–4) hanya di antara ASP dengan cakupan Area ASP yang setara/nyaris setara. DA dengan pilihan cover terbatas diprioritaskan agar tidak terdorong ke area yang tidak sesuai. ASP dapat dikoreksi manual lewat dropdown pada tabel Trafik.</div>`;
    bind();fillDepots();loadRefs();loadPlans();renderAllTabsAndSummary();
    const restored=restorePlanForCurrentDepot();
    if(!currentRefs.asp.length)setStatus('Impor workbook contoh untuk mengisi referensi Area ASP ASIS/TOBE, DA Cover ASIS, dan DB LL sample bila tersedia.');
    else if(!restored)setStatus('Referensi ASP siap. Pilih atau bangun simulasi untuk menyusun trafik.');
  }
  function open(){
    if(!db){setStatus('Buka database utama terlebih dahulu.');return;}
    ensureTrafficLocalTables();
    if(!$('v95TrafficModule')?.dataset.ready){renderUi();$('v95TrafficModule').dataset.ready='1';}
    else{fillDepots();loadRefs();loadPlans();renderAllTabsAndSummary();restorePlanForCurrentDepot();}
  }
  window.v95TrafficOpen=open;
  window.v95TrafficRefresh=()=>{if(db)open()};
})();
