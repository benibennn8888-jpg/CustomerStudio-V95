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
  let currentRefs={asp:[],areas:[],daCover:[]};
  let isBusy=false;
  let activeTab='area';

  function ensureTrafficLocalTables(){
    if(!db)throw new Error('Database CustomerStudio belum siap.');
    db.exec(`CREATE TABLE IF NOT EXISTS traffic_asp(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,asp_name TEXT,nopol TEXT,vehicle_type TEXT,depo TEXT,active INTEGER DEFAULT 1,display_order INTEGER DEFAULT 0,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_asp_area(id TEXT PRIMARY KEY,asp_code TEXT NOT NULL,depo TEXT,district_label TEXT,district_key TEXT,podes TEXT,kine TEXT,distance_km REAL,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_da_cover(id TEXT PRIMARY KEY,depo TEXT,divisi TEXT,da_label TEXT,da_code TEXT,district_label TEXT,district_key TEXT,source_order INTEGER,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_plans(id TEXT PRIMARY KEY,depo TEXT,plan_name TEXT,period_label TEXT,source_mode TEXT DEFAULT 'DUAL',target_min_da INTEGER DEFAULT 3,target_max_da INTEGER DEFAULT 4,km_same_district REAL DEFAULT 5,km_different_district REAL DEFAULT 10,status TEXT DEFAULT 'DRAFT',created_at TEXT,updated_at TEXT);
      CREATE TABLE IF NOT EXISTS traffic_plan_items(id TEXT PRIMARY KEY,plan_id TEXT NOT NULL,scenario TEXT NOT NULL,week_code TEXT NOT NULL,route_no INTEGER NOT NULL,asp_code TEXT,da_code TEXT NOT NULL,da_name TEXT,district_list TEXT,customer_count INTEGER DEFAULT 0,division_list TEXT,team_list TEXT,asp_candidates TEXT,asis_da TEXT,asis_route TEXT,asis_week TEXT,tobe_da TEXT,tobe_route TEXT,tobe_week TEXT,tobe_asp_code TEXT,locked INTEGER DEFAULT 0,sort_no INTEGER DEFAULT 0,notes TEXT,updated_at TEXT);
      CREATE INDEX IF NOT EXISTS idx_traffic_asp_depo ON traffic_asp(depo,active,display_order);
      CREATE INDEX IF NOT EXISTS idx_traffic_area_lookup ON traffic_asp_area(depo,district_key,asp_code);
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
    if(name==='cover')renderDaCover();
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
  function queryTrafficDetail(depo){
    const bulk=(typeof pwAreaDaLookupEnabled!=='undefined')?!!pwAreaDaLookupEnabled:false;
    const areaSql=`WITH latest_rkp AS (
      SELECT r.* FROM pw_records r JOIN (SELECT customer_code,upper(trim(divisi)) divkey,MAX(id) mx FROM pw_records WHERE module='naikturun' GROUP BY customer_code,upper(trim(divisi))) x ON x.mx=r.id
    ), latest_area AS (
      SELECT m.* FROM pw_area_map m JOIN (
        SELECT upper(trim(divisi)) divkey,upper(trim(team)) teamkey,upper(trim(depo)) depokey,
          upper(trim(substr(kec2,instr(kec2,'-')+1))) keckey,MAX(id) mx
        FROM pw_area_map WHERE active=1 GROUP BY upper(trim(divisi)),upper(trim(team)),upper(trim(depo)),upper(trim(substr(kec2,instr(kec2,'-')+1)))
      ) x ON x.mx=m.id
    ), base AS (
      SELECT a.assignment_id,a.customer_code,a.customer_label,a.da_code AS da_asis,
        CAST(trim(a.hp) AS INTEGER) AS route_asis,a.minggu AS week_asis,
        a.divisi,a.team,a.depo,a.kecamatan,
        COALESCE(NULLIF(trim(s.nama_da),''),NULLIF(trim(a.nama_da),''),a.da_code) AS da_name_asis,
        CASE WHEN trim(COALESCE(r.da_tobe,''))<>'' THEN trim(r.da_tobe)
          WHEN m.id IS NOT NULL AND trim(COALESCE(m.da_tobe,''))<>''
           AND trim(COALESCE(m.da_tobe,''))<>trim(COALESCE(a.da_code,''))
           AND (${bulk?'1=1':"COALESCE(ap.approval_status,'')='ACC'"}) THEN trim(m.da_tobe)
          ELSE a.da_code END AS da_tobe,
        COALESCE(NULLIF(trim(r.rute_tobe),''),trim(a.hp)) AS route_tobe,
        COALESCE(NULLIF(trim(r.pekan_tobe),''),trim(a.minggu)) AS week_tobe
      FROM assignments a
      LEFT JOIN customers c ON c.customer_code=a.customer_code
      LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))
      LEFT JOIN latest_rkp r ON r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi))
      LEFT JOIN latest_area m ON upper(trim(m.divisi))=upper(trim(a.divisi)) AND upper(trim(m.team))=upper(trim(a.team))
        AND upper(trim(m.depo))=upper(trim(a.depo))
        AND upper(trim(substr(m.kec2,instr(m.kec2,'-')+1)))=upper(trim(substr(a.kecamatan,instr(a.kecamatan,'-')+1)))
      LEFT JOIN pw_area_adjustment_approval ap ON ap.assignment_id=a.assignment_id AND ap.map_id=m.id
        AND ap.customer_code=a.customer_code AND upper(trim(ap.divisi))=upper(trim(a.divisi))
        AND trim(COALESCE(ap.da_tobe,''))=trim(COALESCE(m.da_tobe,''))
      WHERE CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6
        AND ${divTeamActiveSql('a')}
        AND trim(COALESCE(a.depo,''))=?
    )`;
    const grouped=(kind)=>{
      const da=kind==='ASIS'?'da_asis':'da_tobe';
      const route=kind==='ASIS'?'route_asis':'route_tobe';
      const week=kind==='ASIS'?'week_asis':'week_tobe';
      const name=kind==='ASIS'?'da_name_asis':"COALESCE((SELECT MAX(s2.nama_da) FROM sales s2 WHERE upper(trim(s2.da_code))=upper(trim(b.da_tobe))),b.da_tobe)";
      const sql=`${areaSql}
        SELECT ${da} AS da_code,${name} AS da_name,CAST(trim(${route}) AS INTEGER) AS route_no,
          ${week} AS week_code,kecamatan AS district_label,GROUP_CONCAT(DISTINCT divisi) AS divisi,GROUP_CONCAT(DISTINCT team) AS team,COUNT(DISTINCT customer_code) AS customer_count
        FROM base b WHERE COALESCE(trim(${da}),'')<>'' AND CAST(trim(${route}) AS INTEGER) BETWEEN 1 AND 6
          AND COALESCE(trim(${week}),'')<>''
        GROUP BY ${da},${route},${week},kecamatan
        ORDER BY CAST(trim(${route}) AS INTEGER),${week},${da},kecamatan`;
      return localRows(sql,[depo]);
    };
    const asis=grouped('ASIS');
    const tobe=grouped('TOBE');
    const changes=localRows(`${areaSql}
      SELECT da_asis,route_asis,week_asis,da_tobe,route_tobe,week_tobe,kecamatan AS district_label,divisi,team,
        COUNT(DISTINCT customer_code) AS customer_count
      FROM base
      WHERE trim(COALESCE(da_asis,''))<>trim(COALESCE(da_tobe,''))
        OR CAST(trim(route_asis) AS INTEGER)<>CAST(trim(route_tobe) AS INTEGER)
        OR replace(trim(COALESCE(week_asis,'')),' ','')<>replace(trim(COALESCE(week_tobe,'')),' ','')
      GROUP BY da_asis,route_asis,week_asis,da_tobe,route_tobe,week_tobe,kecamatan
      ORDER BY da_asis,route_asis,week_asis,da_tobe,route_tobe,kecamatan`,[depo]);
    return {asis,tobe,changes,bulk};
  }
  function groupRouteRows(raw,scenario,aspRows,planOptions){
    const grouped=new Map();
    for(const r of raw){
      const weeks=weekSlots(r.week_code);
      for(const w of weeks){
        const key=[r.da_code,r.route_no,w].join('|');
        if(!grouped.has(key))grouped.set(key,{scenario,da_code:String(r.da_code),da_name:String(r.da_name||r.da_code),route_no:Number(r.route_no),week_code:w,districtMap:new Map(),divisionSet:new Set(),teamSet:new Set(),customer_count:0});
        const g=grouped.get(key),district=String(r.district_label||'').trim();
        const dkey=keyDistrict(district)||norm(district);
        if(dkey){const old=g.districtMap.get(dkey);if(old)old.count+=Number(r.customer_count||0);else g.districtMap.set(dkey,{label:district,key:dkey,count:Number(r.customer_count||0)});}
        g.customer_count+=Number(r.customer_count||0);
        if(r.divisi)String(r.divisi).split(',').map(x=>x.trim()).filter(Boolean).forEach(x=>g.divisionSet.add(x));if(r.team)String(r.team).split(',').map(x=>x.trim()).filter(Boolean).forEach(x=>g.teamSet.add(x));
      }
    }
    const out=[...grouped.values()];
    assignAsp(out,aspRows,planOptions);
    return out;
  }
  function assignAsp(groups,aspAreaRows,opts){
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
      const best=candidates[0]?.score||0;
      // Keep alternatives only when their coverage is close to the best one.
      // This enables balancing without sending a DA to an unrelated ASP area.
      const viable=best?candidates.filter(x=>x.score>=best*0.85):[];
      prepared.push({g,candidates,viable,best});
    }
    prepared.sort((a,b)=>a.viable.length-b.viable.length||b.g.customer_count-a.g.customer_count||a.g.route_no-b.g.route_no||a.g.da_code.localeCompare(b.g.da_code));
    for(const item of prepared){
      const {g,candidates,viable,best}=item;
      const weekKey=`${g.week_code}|${g.route_no}`;
      const ranked=viable.slice().sort((a,b)=>{
        const la=load.get(`${a.code}|${weekKey}`)||0,lb=load.get(`${b.code}|${weekKey}`)||0;
        // Balance the number of DA per ASP/day first; use coverage and distance
        // as tie-breakers. Do not force an assignment when no coverage exists.
        return la-lb||b.score-a.score||a.km-b.km||a.code.localeCompare(b.code);
      });
      // If all viable candidates have reached the target maximum, continue to
      // balance among them rather than moving the DA outside its area coverage.
      const selected=ranked[0]||null;
      g.asp_candidates=candidates.map(x=>({...x,load:load.get(`${x.code}|${weekKey}`)||0,eligible:viable.some(v=>v.code===x.code)}));
      g.asp_code=selected?.code||'';
      if(g.asp_code){const k=`${g.asp_code}|${weekKey}`;load.set(k,(load.get(k)||0)+1);}
      g.districts=[...g.districtMap.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'id'));
      g.district_list=g.districts.map(x=>x.label).join(', ');
      g.division_list=[...g.divisionSet].sort().join(', ');
      g.team_list=[...g.teamSet].sort().join(', ');
      const notes=[];
      if(!selected)notes.push('Tidak ditemukan ASP yang mencakup kecamatan rute ini.');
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
  function aspRef(code){return currentRefs.asp.find(x=>x.asp_code===code)||localRows('SELECT * FROM traffic_asp WHERE depo=? AND asp_code=?',[currentDepot(),code])[0]||{};}
  function areaRows(){return localRows('SELECT * FROM traffic_asp_area WHERE depo=? ORDER BY source_order,asp_code,district_label',[currentDepot()]);}
  function loadRefs(){
    const depo=currentDepot();
    currentRefs={asp:localRows('SELECT * FROM traffic_asp WHERE depo=? AND active=1 ORDER BY display_order,asp_code',[depo]),areas:areaRows(),daCover:localRows('SELECT * FROM traffic_da_cover WHERE depo=? ORDER BY divisi,source_order',[depo])};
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
    host.innerHTML=values.length?`<table><thead><tr><th>Divisi</th><th>DA Tobe (1 Tim)</th><th>Kecamatan</th></tr></thead><tbody>${values.map(x=>`<tr><td>${esc(x.divisi)}</td><td>${esc(x.da_label)}</td><td>${esc(x.district_label)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">DA Cover belum diimpor dari AREA TRAFIK.</div>';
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
    const aspList=currentRefs.asp;
    if(!aspList.length){host.innerHTML='<div class="empty">Belum ada daftar ASP. Impor referensi dari workbook.</div>';return;}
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
    $('v95TrafficSummary').innerHTML=`<div class="v95-traffic-kpi"><div><b>${fmt(currentRefs.asp.length)}</b><small>ASP terdaftar</small></div><div><b>${fmt(new Set(asis.map(x=>x.da_code)).size)}</b><small>DA ASIS</small></div><div><b>${fmt(asis.reduce((a,x)=>a+x.customer_count,0))}</b><small>Penugasan Customer Aktif</small></div><div><b>${fmt(changes.length)}</b><small>Kelompok Perubahan</small></div><div><b>${fmt(tobe.length)}</b><small>Kelompok Rute TOBE</small></div></div>`;
  }
  function renderAllTabsAndSummary(){renderAllTabs();updateSummary();}
  async function importWorkbook(file){
    if(!window.XLSX)throw new Error('Library Excel (XLSX) belum termuat. Periksa koneksi internet.');
    const depo=currentDepot();if(!depo)throw new Error('Pilih depo tujuan untuk referensi ASP ini.');
    const buffer=await file.arrayBuffer();const wb=XLSX.read(buffer,{type:'array',cellDates:false});
    const area=wb.Sheets['AREA TRAFIK'];if(!area)throw new Error('Sheet AREA TRAFIK tidak ditemukan pada workbook.');
    const matrix=XLSX.utils.sheet_to_json(area,{header:1,raw:false,defval:''});
    const trafSheet=wb.Sheets['TRAFIK'];const traf=trafSheet?XLSX.utils.sheet_to_json(trafSheet,{header:1,raw:false,defval:''}):[];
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
    const stamp=nowIso();
    db.run('BEGIN');
    try{
      db.run('DELETE FROM traffic_asp WHERE depo=?',[depo]);
      db.run('DELETE FROM traffic_asp_area WHERE depo=?',[depo]);
      db.run('DELETE FROM traffic_da_cover WHERE depo=?',[depo]);
      for(const a of aspMap.values())db.run('INSERT INTO traffic_asp(id,asp_code,asp_name,nopol,vehicle_type,depo,active,display_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[
        refId(depo,a.asp_code),a.asp_code,a.asp_name,a.nopol,a.vehicle_type,depo,1,a.display_order,stamp]);
      let n=0;
      for(const a of areas)db.run('INSERT INTO traffic_asp_area(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[
        refId(depo,a.asp_code,a.district_key,a.podes,n++),a.asp_code,depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km,a.source_order,stamp]);
      n=0;
      for(const a of daCover)db.run('INSERT INTO traffic_da_cover(id,depo,divisi,da_label,da_code,district_label,district_key,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[
        refId(depo,a.divisi,a.da_code,a.district_key,n++),depo,a.divisi,a.da_label,a.da_code,a.district_label,a.district_key,a.source_order,stamp]);
      db.run('COMMIT');
    }catch(e){db.run('ROLLBACK');throw e;}
    await persist();loadRefs();renderAllTabs();setStatus(`Referensi berhasil diimpor untuk ${depo}: ${aspMap.size} ASP, ${areas.length} Area ASP, ${daCover.length} baris DA Cover. Disimpan ke SQLite dan antrean sinkronisasi V95.`);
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
        planId,currentDepot(),options.name,options.period,'DUAL',options.min,options.max,options.sameKm,options.diffKm,'DRAFT',stamp,stamp]);
      for(const x of all)db.run(`INSERT INTO traffic_plan_items(id,plan_id,scenario,week_code,route_no,asp_code,da_code,da_name,district_list,customer_count,division_list,team_list,asp_candidates,asis_da,asis_route,asis_week,tobe_da,tobe_route,tobe_week,tobe_asp_code,locked,sort_no,notes,updated_at)
        VALUES(${Array(24).fill('?').join(',')})`,[
          x.id,x.plan_id,x.scenario,x.week_code,x.route_no,x.asp_code,x.da_code,x.da_name,x.district_list,x.customer_count,x.division_list,x.team_list,x.asp_candidates,x.asis_da,x.asis_route,x.asis_week,x.tobe_da,x.tobe_route,x.tobe_week,x.tobe_asp_code,x.locked,x.sort_no,x.notes,x.updated_at]);
      db.run('COMMIT');
    }catch(e){db.run('ROLLBACK');throw e;}
    return all;
  }
  async function buildSimulation(){
    if(!db)throw new Error('Buka database customer terlebih dahulu.');
    const depo=currentDepot();if(!depo)throw new Error('Pilih depo terlebih dahulu.');
    loadRefs();if(!currentRefs.asp.length)throw new Error('Referensi ASP belum ada. Impor workbook format trafik terlebih dahulu.');
    const options={name:String($('v95TrafficPlanName').value||`Trafik ${periodDefault()}`).trim(),period:String($('v95TrafficPeriod').value||periodDefault()).trim(),min:Number($('v95TrafficTargetMin').value||3),max:Number($('v95TrafficTargetMax').value||4),sameKm:Number($('v95TrafficKmSame').value||5),diffKm:Number($('v95TrafficKmDifferent').value||10)};
    if(options.min<1||options.max<options.min)throw new Error('Target jumlah DA per ASP tidak valid.');
    setBusy(true,'Mengambil Detail Rute DA dari Customer Aktif V95…');await new Promise(r=>setTimeout(r,40));
    try{
      const raw=queryTrafficDetail(depo);
      if(!raw.asis.length)throw new Error(`Tidak ditemukan customer aktif pada ${depo} dengan aturan Detail Pecah Wilayah (Rute 1–6).`);
      const areas=currentRefs.areas;
      setStatus(`Menyusun rute ASIS… ${fmt(raw.asis.length)} kombinasi DA/rute/kecamatan.`);await new Promise(r=>setTimeout(r,40));
      const asis=groupRouteRows(raw.asis,'ASIS',areas,options);
      setStatus(`Menyusun rute TOBE… ${fmt(raw.tobe.length)} kombinasi DA/rute/kecamatan.`);await new Promise(r=>setTimeout(r,40));
      const tobe=groupRouteRows(raw.tobe,'TOBE',areas,options);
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
    const list=routeRows(scenario,wk);const aspList=currentRefs.asp.slice();if(list.some(x=>!x.asp_code)&&!aspList.some(x=>!x.asp_code))aspList.push({asp_code:'',asp_name:'Belum ditentukan',nopol:'',vehicle_type:''});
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
  function renderAllTabs(){renderAreaRefs();renderDaCover();renderDetail();renderEditableSchedule('ASIS');renderEditableSchedule('TOBE');renderChanges();updateSummary();}
  function renderAllTabsAndSummary(){renderAllTabs();}
  function renderSchedule(scenario){renderEditableSchedule(scenario);}
  function exportScheduleSheet(wb,name,scenario){
    const aspList=currentRefs.asp.slice();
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
    const area=[['KECAMATAN','PODES','ASP','NAMA ASP','KINE','KM'],...currentRefs.areas.map(x=>[x.district_label,x.podes,x.asp_code,aspRef(x.asp_code).asp_name||'',x.kine,x.distance_km])];
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(area),'AREA ASP');
    const da=[['DIVISI','DA TOBE (1 TIM)','KECAMATAN'],...currentRefs.daCover.map(x=>[x.divisi,x.da_label,x.district_label])];XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(da),'DA COVER');
    XLSX.writeFile(wb,`Trafik_Kiriman_${currentDepot()}_${String(currentPlan.period_label||'').replace(/\s+/g,'_')}.xlsx`,{compression:true});
  }
  function renderArea(){renderAreaRefs();}
  function bind(){
    const host=$('v95TrafficModule');if(!host||host.dataset.bound)return;host.dataset.bound='1';
    host.addEventListener('click',e=>{const tab=e.target.closest('[data-v95-traffic-tab]');if(tab){setTab(tab.dataset.v95TrafficTab);return;}});
    host.addEventListener('change',e=>{
      const b=e.target.closest('[data-v95-traffic-asp-change]');if(b)updateAsp(b.dataset.v95TrafficAspChange,b.dataset.v95TrafficScenario,b.value).catch(err=>setStatus(err.message,true));
    });
    $('v95TrafficDepot')?.addEventListener('change',()=>{currentPlanId='';currentPlan=null;currentItems=[];loadRefs();loadPlans();renderAllTabsAndSummary();restorePlanForCurrentDepot();});
    $('v95TrafficPlanSelect')?.addEventListener('change',e=>{if(e.target.value)try{loadPlan(e.target.value)}catch(err){setStatus(err.message,true)}});
    $('v95TrafficWeekView')?.addEventListener('change',()=>{renderSchedule('ASIS');renderSchedule('TOBE')});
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
      @media(max-width:850px){#v95TrafficModule .v95-traffic-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}#v95TrafficModule .v95-traffic-toolbar{align-items:stretch}#v95TrafficModule .v95-traffic-toolbar>*{flex:1 1 130px}}
    </style>
    <div class="sectiontitle"><div><h2>Trafik Kiriman</h2><span class="hint">Susunan kiriman ASP berdasarkan Area ASP dan Detail Rute DA customer aktif.</span></div><span class="pill">CustomerStudio V95</span></div>
    <div class="notice"><b>Prinsip simulasi:</b> data customer aktif diambil dari SQLite V95 dengan kriteria Detail Pecah Wilayah: AB2/AB3 (tim BINTANG atau OT), AB4, SPC BB; HP/Rute 1–6. ASIS memakai assignment sekarang. TOBE mengikuti RKP Naik Turun dan perubahan Area DA yang sudah ACC / lookup massal bila diaktifkan. Pekan 1-2-3-4 dipecah ke 1-3 dan 2-4. Target 3–4 DA per ASP per hari dipakai sebagai prioritas pemerataan di antara kandidat Area ASP yang layak; bila suatu DA hanya cocok pada satu ASP, area tetap diutamakan dan kelebihan beban diberi catatan.</div>
    <div class="v95-traffic-toolbar">
      <label>Depo<select id="v95TrafficDepot"></select></label>
      <label>Nama simulasi<input id="v95TrafficPlanName" value="Trafik ${esc(periodDefault())}" style="min-width:190px"></label>
      <label>Periode<input id="v95TrafficPeriod" value="${esc(periodDefault())}" style="min-width:130px"></label>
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
      <button type="button" data-v95-traffic-tab="area" class="active">Area ASP</button><button type="button" data-v95-traffic-tab="cover">DA Cover</button><button type="button" data-v95-traffic-tab="detail">Detail Rute DA</button><button type="button" data-v95-traffic-tab="asis">Trafik ASIS</button><button type="button" data-v95-traffic-tab="tobe">Trafik TOBE</button><button type="button" data-v95-traffic-tab="changes">Perubahan</button>
      <label style="margin-left:auto">Pekan jadwal<select id="v95TrafficWeekView"><option value="1-3">Pekan 1-3</option><option value="2-4">Pekan 2-4</option></select></label>
    </div>
    <div data-v95-traffic-panel="area"><div class="panel"><h3>Area ASP</h3><div id="v95TrafficAreaTable" class="tablewrap"></div><div class="v95-traffic-note">Kecamatan dan PODES dibaca dari sheet AREA TRAFIK. Penugasan DA akan direkomendasikan ke ASP yang memiliki cakupan kecamatan terbanyak pada rute tersebut.</div></div></div>
    <div data-v95-traffic-panel="cover" hidden><div class="panel"><h3>DA Cover per Divisi</h3><div id="v95TrafficDaCoverTable" class="tablewrap"></div><div class="v95-traffic-note">Referensi DA Tobe (1 Tim) dan Kecamatan dibaca dari blok AB2, AB5, AB3, dan AB4 pada AREA TRAFIK.</div></div></div>
    <div data-v95-traffic-panel="detail" hidden><div class="panel"><div class="sectiontitle"><h3>Detail Rute DA — Customer Aktif</h3><span class="hint">Ringkasan dari assignments, bukan data DB LL statis</span></div><div id="v95TrafficDetailTable" class="tablewrap"></div></div></div>
    <div data-v95-traffic-panel="asis" hidden><div class="panel"><div class="sectiontitle"><h3>Susunan Trafik ASIS</h3><span class="hint">Rute DA sebelum simulasi Pecah Wilayah</span></div><div id="v95TrafficAsisTable"></div></div></div>
    <div data-v95-traffic-panel="tobe" hidden><div class="panel"><div class="sectiontitle"><h3>Susunan Trafik TOBE</h3><span class="hint">Rute DA setelah RKP/Area DA TOBE</span></div><div id="v95TrafficTobeTable"></div></div></div>
    <div data-v95-traffic-panel="changes" hidden><div class="panel"><div class="sectiontitle"><h3>Perubahan ASIS → TOBE</h3><span class="hint">Rincian DA, rute, pekan, kecamatan dan customer yang berubah</span></div><div id="v95TrafficChangesTable" class="tablewrap"></div></div></div>
    <div class="v95-traffic-note">Estimasi perjalanan memakai asumsi dari workbook: kecamatan sama 5 km, kecamatan berbeda 10 km. Rekomendasi ASP menyeimbangkan jumlah DA per ASP/hari (target 3–4) hanya di antara ASP dengan cakupan Area ASP yang setara/nyaris setara. DA dengan pilihan cover terbatas diprioritaskan agar tidak terdorong ke area yang tidak sesuai. ASP dapat dikoreksi manual lewat dropdown pada tabel Trafik.</div>`;
    bind();fillDepots();loadRefs();loadPlans();renderAllTabsAndSummary();
    const restored=restorePlanForCurrentDepot();
    if(!currentRefs.asp.length)setStatus('Impor workbook contoh (sheet AREA TRAFIK) untuk mengisi referensi ASP dan DA Cover.');
    else if(!restored)setStatus('Referensi ASP siap. Pilih atau bangun simulasi untuk menyusun trafik.');
  }
  function open(){
    if(!db){setStatus('Buka database utama terlebih dahulu.');return;}
    ensureTrafficLocalTables();
    if(!$('v95TrafficModule')?.dataset.ready){renderUi();$('v95TrafficModule').dataset.ready='1';}
    else{fillDepots();loadRefs();loadPlans();restorePlanForCurrentDepot();}
  }
  window.v95TrafficOpen=open;
  window.v95TrafficRefresh=()=>{if(db)open()};
})();
