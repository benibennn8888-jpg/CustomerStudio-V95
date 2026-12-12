/* CustomerStudio V95 V20.11 — targeted responsive startup patch.
   Keeps the existing filters, customer detail, survey save/upload, and database schema.
   Expensive complete lists/statistics are deferred until explicitly requested. */
(function v95InstallV211ResponsivePatch(){
 'use strict';
 if(window.__v95V211ResponsivePatch)return;
 window.__v95V211ResponsivePatch=true;
 const $=id=>document.getElementById(id);
 const fmt=n=>Number(n||0).toLocaleString('id-ID');
 const idle=fn=>('requestIdleCallback' in window?requestIdleCallback(()=>fn(),{timeout:1400}):setTimeout(fn,700));
 let customerRun=0;
 const statsCache=new Map(),pageCache=new Map();
 const currentFilterLabel=()=>{
  const ids=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus'];
  const parts=ids.filter(id=>$(id)?.value).map(id=>$(id)?.selectedOptions?.[0]?.text||$(id).value);
  if($('q')?.value)parts.push(`kata: ${$('q').value}`);
  return parts.join(' · ')||'Tanpa filter';
 };
 function customerKey(where,params){
  const ids=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus'];
  return JSON.stringify([window.__v95PerfRevision||0,typeof dbRevision!=='undefined'?dbRevision:0,typeof page!=='undefined'?page:0,typeof pageSize!=='undefined'?pageSize:50,$('q')?.value||'',ids.map(id=>$(id)?.value||''),where,params]);
 }
 function renderRows(data){
  return data.map(r=>`<tr><td><a class="link" onclick="showCustomer('${esc(r.customer_code)}')">${esc(r.customer_code)}</a></td><td>${esc(String(r.customer_label||'').replace(r.customer_code+'-',''))}</td><td>${esc(v95CustomerDistrictDisplay(r.kecamatan))}</td><td>${esc(r.kelurahan)}</td><td>${esc(r.da_code)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.depo)}</td><td>${esc(r.divisi)}</td><td>${esc(r.hp)}</td><td>${esc(r.minggu)}</td><td>${r.gps?`<a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.gps)}">Buka peta</a>`:'-'}</td></tr>`).join('')||'<tr><td colspan="11">Tidak ada data.</td></tr>';
 }
 function setCustomerStats(key,where,params,base){
  if(!db)return;
  if(statsCache.has(key)){
   const c=statsCache.get(key);applyStats(c);return;
  }
  const run=customerRun,sourceDb=db,revision=window.__v95PerfRevision||0;
  idle(()=>{
   if(run!==customerRun||db!==sourceDb||revision!==(window.__v95PerfRevision||0)||!$('customers')?.classList.contains('active'))return;
   try{
    const total=Number(val(`SELECT COUNT(*) n FROM assignments a JOIN customers c USING(customer_code) ${where}`,params).n||0);
    if(run!==customerRun||db!==sourceDb)return;
    const eligible="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')";
    const counts=val(`SELECT
      COUNT(DISTINCT CASE WHEN ${eligible} AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN c.customer_code END) active_n,
      COUNT(DISTINCT CASE WHEN ${eligible} AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER)=7 THEN c.customer_code END) route7_n
      FROM assignments a JOIN customers c USING(customer_code) ${base.where}` ,base.params);
    const result={total,activeN:Number(counts.active_n||0),route7N:Number(counts.route7_n||0)};
    statsCache.set(key,result);if(statsCache.size>32)statsCache.clear();applyStats(result);
   }catch(error){console.warn('Statistik Data Customer ditunda:',error?.message||error);}
  });
  function applyStats(c){
   if(run!==customerRun||!$('customers')?.classList.contains('active'))return;
   const info=$('customerInfo'),summary=$('filterSummary'),p=typeof page!=='undefined'?page:0,sz=typeof pageSize!=='undefined'?pageSize:50;
   if(info)info.textContent=`Menampilkan ${c.total?p*sz+1:0}–${Math.min((p+1)*sz,c.total)} dari ${fmt(c.total)} penugasan`;
   if(summary)summary.textContent=`${fmt(c.total)} hasil · Aktif (${fmt(c.activeN)} customer) · Rute 7 (${fmt(c.route7N)} customer) · ${currentFilterLabel()}`;
   if($('nextPage'))$('nextPage').disabled=(p+1)*sz>=c.total;
  }
 }
 window.loadCustomers=function(){
  if(!db)return;
  const run=++customerRun,host=$('customerRows'),info=$('customerInfo'),summary=$('filterSummary');
  if(!host)return;
  const base=customerWhere(false),filtered=customerWhere(),where=filtered.where,params=filtered.params;
  const key=customerKey(where,params),size=Math.max(1,Number(pageSize)||50),offset=Math.max(0,Number(page)||0)*size;
  const cached=pageCache.get(key);
  if(cached){
   host.innerHTML=cached.html;
   if(info)info.textContent=cached.info;
   if(summary)summary.textContent=cached.summary;
   if($('prevPage'))$('prevPage').disabled=Number(page)===0;
   if($('nextPage'))$('nextPage').disabled=!cached.hasMore;
   setCustomerStats(key,where,params,base);return;
  }
  host.innerHTML='<tr><td colspan="11" class="muted">Memuat halaman customer…</td></tr>';
  if(info)info.textContent='Membaca satu halaman data…';
  if(summary)summary.textContent='Menyiapkan hasil filter…';
  try{
   // Avoid full-result COUNT OVER sorting; only fetch the requested page plus one look-ahead row.
   const data=rows(`SELECT c.customer_code,c.customer_label,c.kecamatan,c.kelurahan,a.da_code,
      COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da) AS nama_da,
      COALESCE(NULLIF(trim(a.depo),''),s.depo) AS depo,
      COALESCE(NULLIF(trim(a.divisi),''),s.divisi) AS divisi,a.hp,a.minggu,c.gps,
      COALESCE(s.display_order,s.rowid,2147483647) AS sales_order
     FROM assignments a JOIN customers c USING(customer_code)
     LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
     ${where}
     ORDER BY CASE upper(trim(COALESCE(a.depo,s.depo,''))) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,
      COALESCE(NULLIF(trim(a.depo),''),s.depo,'') COLLATE NOCASE,
      CASE upper(trim(COALESCE(NULLIF(trim(a.divisi),''),s.divisi,''))) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,
      sales_order,CAST(trim(COALESCE(a.hp,'')) AS INTEGER),a.hp,
      CASE WHEN a.minggu GLOB '[0-9]*' THEN CAST(a.minggu AS INTEGER) ELSE 999 END,a.minggu,
      c.kecamatan COLLATE NOCASE,c.customer_code
     LIMIT ? OFFSET ?`,[...params,size+1,offset]);
   if(run!==customerRun)return;
   const hasMore=data.length>size,visible=data.slice(0,size),html=renderRows(visible);
   host.innerHTML=html;
   const shortInfo=`Menampilkan ${visible.length?offset+1:0}–${offset+visible.length} · ${fmt(size)} baris/halaman`;
   if(info)info.textContent=shortInfo;
   if(summary)summary.textContent=`Halaman ${Number(page||0)+1} · ${fmt(visible.length)} baris ditampilkan · ${currentFilterLabel()} · menghitung ringkasan di latar belakang…`;
   if($('prevPage'))$('prevPage').disabled=Number(page)===0;
   if($('nextPage'))$('nextPage').disabled=!hasMore;
   window.__v95CustomerHasMore=hasMore;
   if(pageCache.size>24)pageCache.clear();
   pageCache.set(key,{html,info:shortInfo,summary:summary?.textContent||'',hasMore});
   if(typeof lastCustomerQuery!=='undefined')lastCustomerQuery=JSON.stringify({where,params});
   setCustomerStats(key,where,params,base);
  }catch(error){
   console.error('Data Customer ringan:',error);
   host.innerHTML=`<tr><td colspan="11">Gagal memuat Data Customer: ${esc(error?.message||error)}</td></tr>`;
   if(info)info.textContent='Gagal memuat halaman customer.';
  }
 };

 // Input Survey: open instantly; search only the matching customer rows on demand.
 let surveySearchTimer=null,surveySearchRun=0,surveySearchDb=null,surveySearchRev=-1;
 const originalSurveyActiveQuery=window.v95FieldActiveQuery;
 const originalSurveyBuild=window.v95FieldBuildUniqueCustomers;
 function setSurveySearchControls(enabled){
  ['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan','v95FieldSurveyStatusFilter','v95FieldToggleMap','v95FieldUseGpsForNearby'].forEach(id=>{const el=$(id);if(el)el.disabled=!enabled;});
 }
 function showSurveySearchPrompt(message){
  const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo'),results=$('v95FieldSurveyCustomerResults');
  if(count)count.textContent='—';
  if(info)info.textContent=message;
  if(results)results.innerHTML='<div class="notice">Ketik minimal 2 karakter kode atau nama customer untuk mencari. Daftar lengkap tidak dimuat saat membuka modul.</div>';
 }
 window.v95FieldRefreshCustomers=async function(){
  const dbRef=db,rev=window.__v95PerfRevision||0,run=++surveySearchRun;
  const search=String($('v95FieldSurveySearch')?.value||'').trim().replace(/[%_]/g,'');
  if(!dbRef||!v95CloudReady){showSurveySearchPrompt('Menunggu database lokal siap.');return false;}
  if(search.length<2){
   v95FieldActiveCustomers=[];
   v95FieldActiveAreas=[];
   showSurveySearchPrompt('Ketik minimal 2 karakter kode atau nama customer untuk mencari.');
   setSurveySearchControls(false);
   return true;
  }
  const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo'),results=$('v95FieldSurveyCustomerResults');
  if(count)count.textContent='…';
  if(info)info.textContent='Mencari di database lokal…';
  if(results)results.innerHTML='<div class="muted small">Mencari customer yang cocok…</div>';
  try{
   if(typeof window.v95FieldRestoreSurveyStatusCache==='function')window.v95FieldRestoreSurveyStatusCache();
   const pattern='%'+search+'%';
   const codePattern=search+'%';
   const searchQuery=()=>{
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
      AND (c.customer_code LIKE ? COLLATE NOCASE
        OR c.customer_label LIKE ? COLLATE NOCASE
        OR COALESCE(c.kecamatan,a.kecamatan,'') LIKE ? COLLATE NOCASE
        OR COALESCE(c.kelurahan,a.kelurahan,'') LIKE ? COLLATE NOCASE
        OR COALESCE(s.depo,a.depo,'') LIKE ? COLLATE NOCASE
        OR COALESCE(s.divisi,a.divisi,'') LIKE ? COLLATE NOCASE)
     ORDER BY c.customer_label COLLATE NOCASE,c.customer_code
     LIMIT 1500`,[codePattern,pattern,pattern,pattern,pattern,pattern]);
   };
   // Reuse the existing customer/coverage normalizer, but feed it only search matches.
   window.v95FieldActiveQuery=searchQuery;
   let found;
   try{found=originalSurveyBuild();}finally{window.v95FieldActiveQuery=originalSurveyActiveQuery;}
   if(run!==surveySearchRun||db!==dbRef||rev!==(window.__v95PerfRevision||0))return false;
   v95FieldActiveCustomers=found;
   window.v95FieldPopulateFilters?.();
   if(count)count.textContent=fmt(found.length)+(found.length>=1500?'+':'');
   if(info)info.textContent=`Hasil pencarian lokal untuk “${search}” · ${fmt(found.length)} customer cocok pada data yang diperiksa. Pilih customer dari daftar.`;
   window.v95FieldSurveyStatusPaintState?.();
   window.v95FieldRenderCustomerResults?.(search);
   setSurveySearchControls(true);
   surveySearchDb=dbRef;surveySearchRev=rev;
   return true;
  }catch(error){
   window.v95FieldActiveQuery=originalSurveyActiveQuery;
   console.error('Pencarian Input Survey:',error);
   if(count)count.textContent='—';
   if(info)info.textContent='Pencarian gagal: '+(error?.message||error);
   if(results)results.innerHTML='<div class="notice">Pencarian gagal. Periksa database lokal lalu coba lagi.</div>';
   return false;
  }
 };
 window.v95FieldCancelCustomerRefresh=()=>{surveySearchRun++;if(surveySearchTimer)clearTimeout(surveySearchTimer);};
 window.v95FieldOpenPage=function(){
  if(!db||!v95CloudReady){showSurveySearchPrompt('Menunggu database lokal siap.');setSurveySearchControls(false);return;}
  const rev=window.__v95PerfRevision||0;
  if(surveySearchDb===db&&surveySearchRev===rev&&Array.isArray(v95FieldActiveCustomers)&&v95FieldActiveCustomers.length){
   window.v95FieldRestoreSurveyStatusCache?.();
   window.v95FieldSurveyStatusPaintState?.();
   window.v95FieldRenderCustomerResults?.($('v95FieldSurveySearch')?.value||'');
   setSurveySearchControls(true);
   return;
  }
  v95FieldActiveCustomers=[];
  v95FieldActiveAreas=[];
  setSurveySearchControls(false);
  showSurveySearchPrompt('Input Survey siap. Ketik minimal 2 karakter kode atau nama customer untuk mencari.');
 };
 const surveySearch=$('v95FieldSurveySearch');
 if(surveySearch&&!surveySearch.dataset.v211SearchFirst){
  surveySearch.dataset.v211SearchFirst='1';
  // Capture phase prevents the legacy full-list renderer from running for every keystroke.
  surveySearch.addEventListener('input',event=>{
   event.stopImmediatePropagation();
   if(surveySearchTimer)clearTimeout(surveySearchTimer);
   const q=String(surveySearch.value||'').trim();
   if(q.length<2){window.v95FieldCancelCustomerRefresh();v95FieldActiveCustomers=[];v95FieldActiveAreas=[];showSurveySearchPrompt('Ketik minimal 2 karakter kode atau nama customer untuk mencari.');setSurveySearchControls(false);return;}
   surveySearchTimer=setTimeout(()=>window.v95FieldRefreshCustomers().catch(e=>console.warn('Cari customer survey:',e)),220);
  },true);
 }
 const surveyRefresh=$('v95FieldSurveyRefreshCustomers');
 if(surveyRefresh&&!surveyRefresh.dataset.v211SearchRefresh){
  surveyRefresh.dataset.v211SearchRefresh='1';
  surveyRefresh.addEventListener('click',event=>{
   event.stopImmediatePropagation();
   if(surveySearchTimer)clearTimeout(surveySearchTimer);
   window.v95FieldRefreshCustomers().catch(e=>alert(e.message||e));
  },true);
 }
 // Database writes invalidate only derived page/stat caches; all V95 data and settings remain intact.
 const markDirty=()=>{pageCache.clear();statsCache.clear();};
 window.addEventListener('v95:database-revision',markDirty);
 window.__v95CancelCustomerRender=()=>{customerRun++;pageCache.clear();statsCache.clear();};
 window.__v95V211ResponsiveReady=true;
})();
/* Make Data Customer navigation itself cheap: render a shell first, hydrate filters on focus,
   and read the 50-row page only after search/filter intent or explicit button click. */
(function installLazyCustomerEntry(){
 const filterIds=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu'];
 let allowedDb=null,allowed=false,filterReadyDb=null,filterReadyRev=-1;
 function hasIntent(){
  const q=String($('q')?.value||'').trim();
  return q.length>=2||filterIds.some(id=>String($(id)?.value||'').trim())||!!$('fStatus')?.value;
 }
 function resetForDb(){
  if(allowedDb!==db){allowedDb=db;allowed=false;window.__v95CancelCustomerRender?.();}
 }
 function setPlaceholder(){
  const host=$('customerRows');
  if(host)host.innerHTML='<tr><td colspan="11" class="muted">Daftar belum dimuat. Klik “Muat Data Customer” atau ketik minimal 2 karakter pada kolom pencarian.</td></tr>';
  const info=$('customerInfo'),summary=$('filterSummary');
  if(info)info.textContent='Belum ada halaman data yang dimuat.';
  if(summary)summary.textContent='Untuk menjaga halaman tetap responsif, data dimuat saat diperlukan.';
  if($('prevPage'))$('prevPage').disabled=true;
  if($('nextPage'))$('nextPage').disabled=true;
 }
 function ensureButton(){
  const summary=$('filterSummary');if(!summary||$('v95CustomerLoadNow'))return;
  const btn=document.createElement('button');btn.type='button';btn.id='v95CustomerLoadNow';btn.className='tiny';btn.textContent='Muat Data Customer';btn.style.whiteSpace='nowrap';
  btn.addEventListener('click',()=>{resetForDb();allowed=true;window.loadCustomers?.();});
  summary.parentElement?.insertBefore(btn,summary.nextSibling);
 }
 function setOptionsLazy(id,label,list){
  const el=$(id);if(!el)return;
  const previous=el.value;
  if(typeof window.setFilterOptions==='function')window.setFilterOptions(id,label,list,previous);
  else{
   el.innerHTML=`<option value="">${esc(label)}</option>`+(list||[]).map(x=>`<option value="${esc(x.v)}">${esc(x.label||x.v)}</option>`).join('');
   if((list||[]).some(x=>String(x.v)===String(previous)))el.value=previous;
  }
 }
 function prepDepo(){
  if(!db)return;
  const list=rows("SELECT depo v FROM sales WHERE trim(COALESCE(depo,''))<>'' GROUP BY upper(trim(depo)) ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,depo COLLATE NOCASE");
  setOptionsLazy('fDepo','Semua Depo',list);
 }
 function prepScoped(){
  if(!db)return;
  prepDepo();
  const rev=window.__v95PerfRevision||0;
  if(filterReadyDb===db&&filterReadyRev===rev)return;
  try{window.refreshScopedFilters?.('fDepo','fDiv','fTeam','fDA','assignments');}catch(e){console.warn('Filter Data Customer dimuat saat diperlukan:',e);}
  filterReadyDb=db;filterReadyRev=rev;
 }
 function prepDistrict(){
  prepScoped();
  try{window.v95RefreshCustomerLinkedFilters?.(false);}catch(e){console.warn('Filter kecamatan dimuat saat diperlukan:',e);}
 }
 function prepRouteWeek(){
  prepScoped();
  try{window.refreshRouteWeekFilters?.('fDepo','fDiv','fTeam','fDA','fHp','fMinggu');}catch(e){console.warn('Filter rute/pekan dimuat saat diperlukan:',e);}
 }
 function bindFocus(){
  const bind=(id,fn)=>{const el=$(id);if(!el||el.dataset.v211LazyFocus)return;el.dataset.v211LazyFocus='1';el.addEventListener('focus',fn,{passive:true});};
  bind('fDepo',prepDepo);
  ['fDiv','fTeam','fDA'].forEach(id=>bind(id,prepScoped));
  bind('fKecamatan',prepDistrict);
  ['fHp','fMinggu'].forEach(id=>bind(id,prepRouteWeek));
 }
 const originalLoad=window.loadCustomers;
 window.loadCustomers=function(...args){
  resetForDb();
  if(!allowed&&!hasIntent()){
   ensureButton();setPlaceholder();return;
  }
  allowed=true;ensureButton();
  return originalLoad.apply(this,args);
 };
 const previousSetPage=window.setPage;
 window.setPage=function(p,...args){
  if(p!=='customers')return previousSetPage.apply(this,[p,...args]);
  if(typeof window.v95FieldCancelCustomerRefresh==='function')window.v95FieldCancelCustomerRefresh();
  resetForDb();
  document.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id==='customers'));
  document.querySelectorAll('.nav button').forEach(el=>el.classList.toggle('active',el.dataset.page==='customers'));
  if($('pageTitle'))$('pageTitle').textContent='Data Customer';
  if($('pageTitle')?.nextElementSibling)$('pageTitle').nextElementSibling.textContent='Cari dan filter penugasan customer. Daftar dimuat saat diperlukan.';
  ensureButton();bindFocus();
  if(allowed){window.loadCustomers?.();}else setPlaceholder();
 };
 bindFocus();
})();
