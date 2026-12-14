/* CustomerStudio V95 — Open Performance Layer V20.10 (2026-12-09)
   Caches derived summaries per in-memory SQLite instance/revision and yields between batches.
   No data rows, schema, Supabase RPC, sync cursor, or IndexedDB contents are modified. */
(function v95InstallOpenPerformanceLayer(){
  'use strict';
  if(window.__v95OpenPerformanceLayerV1)return;
  window.__v95OpenPerformanceLayerV1=true;
  const $=id=>document.getElementById(id);
  const fmt=n=>Number(n||0).toLocaleString('id-ID');
  const escv=v=>typeof window.esc==='function'?window.esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const values=id=>window.v95MultiFilterValues?window.v95MultiFilterValues(id):((($(id)?.value)||'')?[String($(id).value)]:[]);
  const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
  let dbRevision=0;
  let customerPageCache=null;
  let dashboardCache={db:null,rev:-1};
  window.__v95PerfRevision=0;
  if(typeof window.persist==='function'&&!window.__v95PerfPersistWrapped){
    window.__v95PerfPersistWrapped=true;
    const oldPersist=window.persist;
    window.persist=async function(...args){
      const hint=args.find(x=>x&&Array.isArray(x.v95SalesCountInvalidations));
      const result=await oldPersist.apply(this,args);
      dbRevision++;window.__v95PerfRevision=dbRevision;
      if(hint){for(const code of hint.v95SalesCountInvalidations)salesCountCache.delete(String(code));}
      else salesCountCache.clear();
      routeCache.clear();surveyCache={db:null,rev:-1};customerPageCache=null;dashboardCache={db:null,rev:-1};return result;
    };
  }
  function selectedWhere(id,column,alias=''){
    const vals=values(id);if(!vals.length)return {sql:'',params:[]};
    const expr=alias?alias+'.'+column:column;
    return {sql:`${expr} IN (${vals.map(()=>'?').join(',')})`,params:vals};
  }
  function setOptions(id,label,list){
    const el=$(id);if(!el)return;
    const old=values(id);
    if(typeof window.setFilterOptions==='function')window.setFilterOptions(id,label,list,window.v95MultiFilterMarker?window.v95MultiFilterMarker(old):old[0]||'');
    else{el.innerHTML=`<option value="">${escv(label)}</option>`+(list||[]).map(x=>`<option value="${escv(x.v)}">${escv(x.label||x.v)}</option>`).join('');el.value=old[0]||'';}
  }
  function activate(p,title,subtitle){
    document.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id===p));
    document.querySelectorAll('.nav button').forEach(el=>el.classList.toggle('active',el.dataset.page===p));
    if($('pageTitle'))$('pageTitle').textContent=title||p;
    if($('pageTitle')?.nextElementSibling&&subtitle)$('pageTitle').nextElementSibling.textContent=subtitle;
  }

  // MASTER SALES: render the master rows immediately; obtain assignment counts in indexed batches.
  const salesCountCache=new Map();
  let salesRun=0,salesFilterDb=null,salesFilterRev=-1,salesFilterReady=false;
  function prepareSalesFilters(){
    if(!db)return;
    if(salesFilterDb===db&&salesFilterRev===dbRevision&&salesFilterReady)return;
    // Filter options may be stale after a save, but cached customer counts stay
    // valid unless persist() explicitly invalidated that DA code (or DB changed).
    if(salesFilterDb!==db)salesCountCache.clear();
    setOptions('salesDepo','Semua Depo',rows("SELECT DISTINCT depo v FROM sales WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,depo COLLATE NOCASE"));
    setOptions('salesDiv','Semua Divisi',rows("SELECT DISTINCT divisi v FROM sales WHERE trim(COALESCE(divisi,''))<>'' ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,divisi"));
    setOptions('salesDA','Semua DA',rows("SELECT da_code v,da_code||' — '||COALESCE(nama_da,'') label FROM sales WHERE trim(COALESCE(da_code,''))<>'' ORDER BY COALESCE(display_order,rowid),rowid"));
    salesFilterDb=db;salesFilterRev=dbRevision;salesFilterReady=true;
  }
  function salesRowHtml(r){
    const active= salesCountCache.get(String(r.da_code))?.active_n;
    const route7=salesCountCache.get(String(r.da_code))?.route7_n;
    const total=salesCountCache.get(String(r.da_code))?.total_n;
    const canDrag=!String($('salesQ')?.value||'').trim()&&!values('salesDepo').length&&!values('salesDiv').length&&!values('salesDA').length&&!values('salesStatus').length;
    return `<tr draggable="${canDrag?'true':'false'}" data-da="${escv(r.da_code)}" class="${canDrag?'sales-draggable':''}"><td>${escv(r.da_code)}</td><td>${escv(r.nama_da)}</td><td>${escv(r.depo)}</td><td>${escv(r.area)}</td><td>${escv(r.team)}</td><td>${escv(r.divisi)}</td><td>${String(r.status_da||((['AB2','AB3','AB23','AB4','SPC BB','HGT'].includes(String(r.divisi||'').toUpperCase()))?'AKTIF':'TIDAK AKTIF'))==='AKTIF'?'<span class="da-status da-active">AKTIF</span>':'<span class="da-status da-inactive">TIDAK AKTIF</span>'}</td><td>${escv(r.urut)}</td><td><a class="link" onclick="showSalesCustomers('${String(r.da_code).replace(/'/g,'&#39;')}','${String(r.nama_da||'').replace(/'/g,'&#39;')}','active')"><b data-sales-count="active">${active==null?'…':fmt(active)}</b></a></td><td><a class="link" onclick="showSalesCustomers('${String(r.da_code).replace(/'/g,'&#39;')}','${String(r.nama_da||'').replace(/'/g,'&#39;')}','route7')"><span data-sales-count="route7">${route7==null?'…':fmt(route7)}</span></a></td><td><a class="link" onclick="showSalesCustomers('${String(r.da_code).replace(/'/g,'&#39;')}','${String(r.nama_da||'').replace(/'/g,'&#39;')}','total')"><span data-sales-count="total">${total==null?'…':fmt(total)}</span></a></td><td><button type="button" class="tiny" onclick="openSalesModal('edit','${escv(r.da_code)}')">Edit</button> <span class="drag-handle" title="Tarik untuk mengurutkan">⠿</span></td></tr>`;
  }
  async function loadSalesFast(){
    if(!db)return;
    const run=++salesRun;prepareSalesFilters();
    const q=String($('salesQ')?.value||'').trim(),w=[],p=[];
    if(q){w.push('(s.da_code LIKE ? OR s.nama_da LIKE ?)');p.push('%'+q+'%','%'+q+'%');}
    for(const [id,col] of [['salesDepo','s.depo'],['salesDiv','s.divisi'],['salesDA','s.da_code']]){const part=selectedWhere(id,col);if(part.sql){w.push(part.sql);p.push(...part.params);}}
    const statuses=values('salesStatus');
    if(statuses.length){w.push(`COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(s.divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END) IN (${statuses.map(()=>'?').join(',')})`);p.push(...statuses);}
    const where=w.length?'WHERE '+w.join(' AND '):'';
    let data=[];
    try{data=rows(`SELECT s.* FROM sales s ${where} ORDER BY COALESCE(s.display_order,s.rowid),s.rowid LIMIT 1500`,p);}catch(e){console.error('Master Sales:',e);if($('salesRows'))$('salesRows').innerHTML=`<tr><td colspan="12">Gagal memuat: ${escv(e.message||e)}</td></tr>`;return;}
    if(run!==salesRun)return;
    const tbody=$('salesRows');if(!tbody)return;tbody.innerHTML='';
    $('salesCount').textContent=`${fmt(data.length)} data · daftar dimuat bertahap · menghitung customer…`;
    // Add rows in short chunks so the browser can paint and accept input.
    for(let i=0;i<data.length;i+=100){
      if(run!==salesRun)return;
      const part=data.slice(i,i+100);tbody.insertAdjacentHTML('beforeend',part.map(salesRowHtml).join(''));
      await yieldUI();
    }
    // A saved summary is reused only while the same database instance/revision is active.
    const missing=data.map(x=>String(x.da_code)).filter(code=>!salesCountCache.has(code));
    const rowByDa=new Map([...tbody.querySelectorAll('tr[data-da]')].map(tr=>[tr.dataset.da,tr]));
    for(let i=0;i<missing.length;i+=60){
      if(run!==salesRun)return;
      const batch=missing.slice(i,i+60),sql=`SELECT da_code,
        COUNT(DISTINCT CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN customer_code END) AS active_n,
        COUNT(DISTINCT CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER)=7 THEN customer_code END) AS route7_n,
        COUNT(DISTINCT CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER) BETWEEN 1 AND 7 THEN customer_code END) AS total_n
        FROM assignments WHERE da_code IN (${batch.map(()=>'?').join(',')}) GROUP BY da_code`;
      const counts=rows(sql,batch),found=new Map(counts.map(x=>[String(x.da_code),x]));
      for(const code of batch)salesCountCache.set(code,found.get(code)||{active_n:0,route7_n:0,total_n:0});
      for(const code of batch){const tr=rowByDa.get(code);if(!tr)continue;const c=salesCountCache.get(code);tr.querySelector('[data-sales-count="active"]').textContent=fmt(c.active_n);tr.querySelector('[data-sales-count="route7"]').textContent=fmt(c.route7_n);tr.querySelector('[data-sales-count="total"]').textContent=fmt(c.total_n);}
      $('salesCount').textContent=`${fmt(data.length)} DA · hitungan ${fmt(Math.min(i+batch.length,missing.length))}/${fmt(missing.length)} selesai`;
      await yieldUI();
    }
    if(run===salesRun)$('salesCount').textContent=`${fmt(data.length)} data${data.length>=1500?' (maks. 1.500 baris)':''} · hitungan selesai`;
  }
  window.loadSales=loadSalesFast;

  // REKAP RUTE DA: fetch DA metadata first, then aggregate indexed assignments in small chunks.
  const routeCache=new Map();let routeRun=0,routeFilterDb=null,routeFilterRev=-1;
  function prepareRouteFilters(){
    if(!db)return;
    if(routeFilterDb===db&&routeFilterRev===dbRevision)return;
    setOptions('rrDepo','Semua Depo',rows("SELECT DISTINCT depo v FROM sales WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,depo COLLATE NOCASE"));
    setOptions('rrDiv','Semua Divisi',rows("SELECT DISTINCT divisi v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY CASE divisi WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 ELSE 4 END"));
    setOptions('rrTeam','Semua Tim',rows("SELECT DISTINCT team v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') AND trim(COALESCE(team,''))<>'' ORDER BY team"));
    setOptions('rrDA','Semua DA',rows("SELECT da_code v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY COALESCE(display_order,rowid),rowid"));
    routeFilterDb=db;routeFilterRev=dbRevision;
  }
  function routeFilters(){
    const q=String($('rrSearch')?.value||'').trim().toLowerCase();
    return {depo:values('rrDepo'),div:values('rrDiv'),team:values('rrTeam'),da:values('rrDA'),q,hidden:typeof rrHiddenDA!=='undefined'?[...rrHiddenDA]:[]};
  }
  function routeCacheKey(f){return JSON.stringify([f.depo,f.div,f.team,f.da,f.q,f.hidden,window.__v95PerfRevision||0]);}
  function renderRouteRow(d,map,districtMap,totalCols){
    const vals=[];let sum=0,destinations=[];
    for(const week of ['1-3','2-4'])for(let route=1;route<=6;route++){
      const key=`${d.da_code}|${week}|${route}`,n=map.get(key)||0;vals.push(n);sum+=n;
      const dst=districtMap.get(key);destinations.push(dst?`${dst.name} (${fmt(dst.count)})`:'-');
    }
    vals.forEach((v,i)=>totalCols[i]+=v);
    const color=(v)=>typeof rrColorClass==='function'?rrColorClass(v,d.team):'';
    return `<tr><td><b>${escv(d.da_code)}</b></td><td>${escv(d.nama_da)}</td><td>${escv(d.team)}</td><td>${escv(d.divisi)}</td><td>${escv(d.depo)}</td>${vals.map(v=>`<td class="${color(v)}" style="text-align:center;font-variant-numeric:tabular-nums">${v?fmt(v):'-'}</td>`).join('')}<td style="text-align:center;font-weight:800">${fmt(sum)}</td>${destinations.map(v=>`<td class="rr-destination" title="${escv(v)}">${escv(v)}</td>`).join('')}<td><button class="rr-remove-da" data-da="${escv(d.da_code)}" style="padding:5px 8px">Keluarkan</button></td></tr>`;
  }
  function bindRouteRowActions(){
    $('rrBody')?.querySelectorAll('.rr-remove-da').forEach(btn=>btn.onclick=()=>{if(typeof rrHiddenDA!=='undefined'){rrHiddenDA.add(btn.dataset.da);if(typeof rrSaveHidden==='function')rrSaveHidden();}if(typeof rrRefreshAddDA==='function')rrRefreshAddDA();loadRouteRecapFast();});
  }
  async function loadRouteRecapFast(){
    if(!db)return;
    const run=++routeRun;prepareRouteFilters();
    const f=routeFilters(),w=["s.divisi IN ('AB2','AB3','AB4','SPC BB')"],p=[];
    for(const [k,col] of [['depo','s.depo'],['div','s.divisi'],['team','s.team'],['da','s.da_code']]){const vals=f[k];if(vals.length){w.push(`${col} IN (${vals.map(()=>'?').join(',')})`);p.push(...vals);}}
    if(f.q){w.push('(lower(s.da_code) LIKE ? OR lower(s.nama_da) LIKE ? OR lower(s.team) LIKE ?)');p.push('%'+f.q+'%','%'+f.q+'%','%'+f.q+'%');}
    if(f.hidden.length){w.push(`s.da_code NOT IN (${f.hidden.map(()=>'?').join(',')})`);p.push(...f.hidden);}
    const salesRows=rows(`SELECT s.da_code,s.nama_da,s.team,s.divisi,s.depo,s.urut FROM sales s WHERE ${w.join(' AND ')} ORDER BY COALESCE(s.display_order,s.rowid),s.rowid`,p);
    const tbody=$('rrBody');if(!tbody)return;
    tbody.innerHTML='<tr><td colspan="31" class="empty">Memuat rekap secara bertahap…</td></tr>';
    $('rrCountDA').textContent=fmt(salesRows.length);$('rrCountAssignments').textContent='…';$('rrStatus').textContent=`Memuat 0 dari ${fmt(salesRows.length)} DA…`;
    const key=routeCacheKey(f);let cached=routeCache.get(key),map,districtMap;
    if(cached){map=cached.map;districtMap=cached.districtMap;}
    else{
      map=new Map();districtMap=new Map();
      const daList=salesRows.map(x=>String(x.da_code));
      for(let i=0;i<daList.length;i+=40){
        if(run!==routeRun)return;
        const chunk=daList.slice(i,i+40),inList=chunk.map(()=>'?').join(',');
        const sql=`WITH base AS (
          SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) AS rute,a.minggu,
            COALESCE(NULLIF(trim(a.kecamatan),''),'(Kecamatan tidak tercatat)') AS kecamatan
          FROM assignments a WHERE a.da_code IN (${inList})
            AND upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')
            AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6
            AND a.minggu IN ('1-3','2-4','1-2-3-4')
        ), expanded AS (
          SELECT da_code,customer_code,rute,'1-3' AS pekan,kecamatan FROM base WHERE minggu IN ('1-3','1-2-3-4')
          UNION ALL
          SELECT da_code,customer_code,rute,'2-4' AS pekan,kecamatan FROM base WHERE minggu IN ('2-4','1-2-3-4')
        )
        SELECT da_code,pekan,rute,'' AS kecamatan,COUNT(DISTINCT customer_code) AS jumlah,'C' AS kind
          FROM expanded GROUP BY da_code,pekan,rute
        UNION ALL
        SELECT da_code,pekan,rute,kecamatan,COUNT(DISTINCT customer_code) AS jumlah,'D' AS kind
          FROM expanded GROUP BY da_code,pekan,rute,kecamatan
        ORDER BY da_code,pekan,rute,kind,jumlah DESC,kecamatan COLLATE NOCASE`;
        const out=rows(sql,chunk);
        for(const x of out){const k=`${x.da_code}|${x.pekan}|${x.rute}`;if(x.kind==='C')map.set(k,Number(x.jumlah)||0);else if(!districtMap.has(k))districtMap.set(k,{name:x.kecamatan,count:Number(x.jumlah)||0});}
        if(routeCache.size>18)routeCache.clear();
        $('rrStatus').textContent=`Menghitung ${fmt(Math.min(i+chunk.length,daList.length))} dari ${fmt(daList.length)} DA…`;
        await yieldUI();
      }
      routeCache.set(key,{map,districtMap});
    }
    if(run!==routeRun)return;
    tbody.innerHTML='';let totalCols=Array(12).fill(0),grand=0;
    for(let i=0;i<salesRows.length;i+=45){
      if(run!==routeRun)return;
      const chunk=salesRows.slice(i,i+45);
      const html=chunk.map(d=>renderRouteRow(d,map,districtMap,totalCols)).join('');
      tbody.insertAdjacentHTML('beforeend',html);
      // Recompute grand from the 12 current DA columns in the just-rendered block.
      for(const d of chunk)for(const week of ['1-3','2-4'])for(let route=1;route<=6;route++)grand+=map.get(`${d.da_code}|${week}|${route}`)||0;
      await yieldUI();
    }
    const totalRow=`<tr style="font-weight:800;background:#eaf0fb"><td colspan="5">TOTAL</td>${totalCols.map(v=>`<td style="text-align:center">${fmt(v)}</td>`).join('')}<td style="text-align:center">${fmt(grand)}</td><td colspan="12"></td><td></td></tr>`;
    tbody.insertAdjacentHTML('beforeend',totalRow);
    $('rrCountDA').textContent=fmt(salesRows.length);$('rrCountAssignments').textContent=fmt(grand);$('rrStatus').textContent=`${fmt(salesRows.length)} DA · ${fmt(map.size)} kombinasi DA-Rute-Pekan berisi data`;
    bindRouteRowActions();
  }
  window.rrBuild=loadRouteRecapFast;
  window.loadSales=loadSalesFast;

  // Data Customer: retain the last rendered 50-row page for quick tab returns.
  // Cache is keyed by DB revision plus every active filter/search/page dimension.
  const originalLoadCustomers=window.loadCustomers;
  function customerPageKey(){
    const ids=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus'];
    return JSON.stringify([dbRevision,typeof page!=='undefined'?page:0,typeof pageSize!=='undefined'?pageSize:50,
      $('q')?.value||'',...ids.map(id=>values(id))]);
  }
  if(typeof originalLoadCustomers==='function'){
    window.loadCustomers=function(...args){
      const host=$('customerRows'),info=$('customerInfo'),summary=$('filterSummary'),prev=$('prevPage'),next=$('nextPage');
      const key=customerPageKey();
      if(host&&customerPageCache&&customerPageCache.db===db&&customerPageCache.rev===dbRevision&&customerPageCache.key===key){
        host.innerHTML=customerPageCache.html;
        if(info)info.textContent=customerPageCache.info;
        if(summary)summary.textContent=customerPageCache.summary;
        if(prev)prev.disabled=customerPageCache.prevDisabled;
        if(next)next.disabled=customerPageCache.nextDisabled;
        window.__v95CustomerHasMore=customerPageCache.hasMore;
        return;
      }
      const result=originalLoadCustomers.apply(this,args);
      const token=window.__v95CustomerRenderToken;
      setTimeout(()=>{
        if(!host||key!==customerPageKey()||token!==window.__v95CustomerRenderToken)return;
        const html=host.innerHTML;
        if(!html||/Gagal memuat Data Customer/.test(html))return;
        customerPageCache={db,rev:dbRevision,key,html,info:info?.textContent||'',summary:summary?.textContent||'',
          prevDisabled:!!prev?.disabled,nextDisabled:!!next?.disabled,hasMore:!!window.__v95CustomerHasMore};
      },100);
      return result;
    };
  }

  // Dashboard summary is reused until a save/import changes the local DB revision.
  const originalDashboard=window.dashboard;
  if(typeof originalDashboard==='function'){
    window.dashboard=function(...args){
      if(dashboardCache.db===db&&dashboardCache.rev===dbRevision&&$('metrics')?.innerHTML)return Promise.resolve(true);
      const targetDb=db,targetRev=dbRevision;
      const result=originalDashboard.apply(this,args);
      if(result&&typeof result.then==='function'){
        return result.then(done=>{
          if(done!==false&&db===targetDb&&dbRevision===targetRev)dashboardCache={db,rev:dbRevision};
          else dashboardCache={db:null,rev:-1};
          return done;
        }).catch(error=>{dashboardCache={db:null,rev:-1};throw error;});
      }
      dashboardCache={db,rev:dbRevision};
      return result;
    };
  }

  // Input Survey: reuse the active-customer map while the same local DB revision is active.
  let surveyCache={db:null,rev:-1};
  if(typeof window.v95FieldRefreshCustomers==='function'){
    const originalRefresh=window.v95FieldRefreshCustomers;
    window.v95FieldRefreshCustomers=async function(force=false){
      force=!!force||!!window.__v95ForceSurveyRefresh;window.__v95ForceSurveyRefresh=false;
      const active=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
      if(!force&&surveyCache.db===db&&surveyCache.rev===dbRevision&&Array.isArray(active)){
        const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo');
        if(count)count.textContent=fmt(active.length);
        if(info)info.textContent=`Daftar aktif dari cache lokal · ${fmt(active.length)} customer unik.`;
        if(typeof v95FieldSurveyStatusPaintState==='function')v95FieldSurveyStatusPaintState();
        if(typeof v95FieldRenderCustomerResults==='function')v95FieldRenderCustomerResults($('v95FieldSurveySearch')?.value||'');
        return;
      }
      const loaded=await originalRefresh.apply(this,[force]);
      if(loaded!==false)surveyCache={db,rev:dbRevision};
    };
    $('v95FieldSurveyRefreshCustomers')?.addEventListener('click',()=>{window.__v95ForceSurveyRefresh=true;},true);
  }

  // Cloud catch-up can update assignments/customers without passing through persist().
  // Expose a narrow invalidator so Input Survey never keeps stale customer rows.
  window.__v95InvalidateSurveyCache=function(){
    surveyCache={db:null,rev:-1};
  };

  // A small, lazy filter initializer replaces the old one-shot fillFilters() sweep across all modules.
  let myMapsFilterCache={db:null,rev:-1};
  const originalFillMyMapsFilters=window.fillMyMapsFilters;
  if(typeof originalFillMyMapsFilters==='function'){window.fillMyMapsFilters=function(){if(myMapsFilterCache.db===db&&myMapsFilterCache.rev===dbRevision)return;originalFillMyMapsFilters.apply(this,arguments);myMapsFilterCache={db,rev:dbRevision};};}
  function prepareCoverFilters(){
    if(!db)return;
    setOptions('coverDepo','Semua Depo',rows("SELECT DISTINCT depo v FROM area_cover WHERE trim(COALESCE(depo,''))<>'' ORDER BY depo COLLATE NOCASE"));
  }
  function prepareMapFilters(){
    if(!db)return;
    setOptions('mapDepo','Semua Depo',rows("SELECT DISTINCT depo v FROM assignments WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,depo COLLATE NOCASE"));
    setOptions('mapDiv','Semua Divisi',rows("SELECT DISTINCT divisi v FROM assignments WHERE trim(COALESCE(divisi,''))<>'' ORDER BY divisi"));
    setOptions('mapDA','Semua DA',rows("SELECT da_code v,da_code||' — '||COALESCE(MAX(nama_da),'') label FROM assignments WHERE trim(COALESCE(da_code,''))<>'' GROUP BY da_code ORDER BY da_code"));
    setOptions('mapKec','Semua Kecamatan',rows("SELECT DISTINCT kecamatan v FROM customers WHERE trim(COALESCE(kecamatan,''))<>'' ORDER BY kecamatan"));
    setOptions('mapHp','Semua Rute/HP',rows("SELECT DISTINCT hp v FROM assignments WHERE trim(COALESCE(hp,''))<>'' ORDER BY CAST(hp AS INTEGER),hp"));
    setOptions('mapMinggu','Semua Pekan/Minggu',rows("SELECT DISTINCT minggu v FROM assignments WHERE trim(COALESCE(minggu,''))<>'' ORDER BY minggu"));
  }
  function renderPage(p,title,subtitle){activate(p,title,subtitle);}
  const oldSetPage=window.setPage;
  window.setPage=function(p,...args){
    if(p!=='inputSurveyPage'&&typeof window.v95FieldCancelCustomerRefresh==='function')window.v95FieldCancelCustomerRefresh();
    if(!db)return oldSetPage.apply(this,[p,...args]);
    if(p==='sales'){
      renderPage('sales','Master Sales / DA','Master DA dan ringkasan customer per DA. Hitungan customer dimuat bertahap.');
      loadSalesFast();return;
    }
    if(p==='routeRecap'){
      renderPage('routeRecap','Rekap Rute DA','Rekap customer unik per DA, rute, dan pekan. Penghitungan berjalan bertahap.');
      try{if(typeof rrLoadSettings==='function')rrLoadSettings();if(typeof rrUpdateLegend==='function')rrUpdateLegend();}catch(e){console.warn('Pengaturan rekap:',e);}
      loadRouteRecapFast();
      if($('rrAddDA')&&!$('rrAddDA').dataset.lazyBound){$('rrAddDA').dataset.lazyBound='1';$('rrAddDA').addEventListener('focus',()=>{if(typeof rrRefreshAddDA==='function')rrRefreshAddDA();});}
      return;
    }
    if(p==='customers'){
      // Existing Data Customer Lite setPage wrapper already provides lazy regional options.
      return oldSetPage.apply(this,[p,...args]);
    }
    if(p==='cover'){
      renderPage('cover','Area Cover','Pemetaan wilayah dan customer aktif.');
      prepareCoverFilters();
      const cacheKey=JSON.stringify([dbRevision,$('coverQ')?.value||'',values('coverDepo')]);
      if(window.__v95CoverLastKey!==cacheKey){window.__v95CoverLastKey=cacheKey;loadCover();}
      return;
    }
    if(p==='mapPage'){
      renderPage('mapPage','Peta Persebaran Customer','Tampilkan titik sesuai filter yang dipilih.');
      if(!window.__v95MapFiltersDb||window.__v95MapFiltersDb.db!==db||window.__v95MapFiltersDb.rev!==dbRevision){prepareMapFilters();window.__v95MapFiltersDb={db,rev:dbRevision};}
      if(map&&typeof map.invalidateSize==='function')setTimeout(()=>map.invalidateSize(true),160);
      return;
    }
    if(p==='myMapsPage'){
      renderPage('myMapsPage','My Maps Generator','Pilih filter, proses, lalu ekspor data GPS.');
      if(typeof fillMyMapsFilters==='function')fillMyMapsFilters();
      return;
    }
    if(p==='pecahWilayah'){
      renderPage('pecahWilayah','Pecah Wilayah','Simulasi dan pengelolaan perubahan area DA.');
      if(typeof pwEnsureStore==='function')pwEnsureStore();
      if(typeof pw$==='function'){
        pw$('pwDbBadge').textContent='Database SQLite aktif';pw$('pwDbBadge').className='pw-pill ok';
        pw$('pwCountUsulan').textContent=fmt(typeof pwCount==='function'?pwCount('usulan'):0);
        pw$('pwCountNaik').textContent=fmt(typeof pwCount==='function'?pwCount('naikturun'):0);
        pw$('pwCountGabung').textContent=fmt(typeof pwCount==='function'?pwCount('gabung'):0);
        pw$('pwCountArea').textContent=fmt(Number(val('SELECT COUNT(*) n FROM pw_area_map WHERE active=1').n||0));
      }
      return;
    }
    if(p==='lpdPage'){
      renderPage('lpdPage','LPD','Pengolahan dan pemantauan data LPD.');
      const run=()=>{try{lpdEnsureStore();lpdRefreshSummary();lpdRender();}catch(e){console.warn('LPD:',e);}};
      if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:700});else setTimeout(run,60);
      return;
    }
    if(p==='inputSurveyPage'){
      renderPage('inputSurveyPage','Input Survey','Aplikasi survey customer aktif · tampilan Android / mobile.');
      if(typeof v95FieldOpenPage==='function')v95FieldOpenPage();
      return;
    }
    return oldSetPage.apply(this,[p,...args]);
  };
  // Mark filter summary cache dirty after Master Sales and assignments edits flow through persist().
  window.__v95OpenPerformanceReady=true;
})();
