/* CustomerStudio V95 — Instant-ready local cache and filter warmup.
   Builds the Input Survey customer index in yielding batches from the local SQLite
   cache, and prepares Data Customer filter options before the first tap.
   Turso remains canonical. No cloud rows, sync cursors, or pending edits are changed. */
(function v95InstallInstantReadyLayer(){
  'use strict';
  if(window.__v95InstantReadyLayerV1)return;
  window.__v95InstantReadyLayerV1=true;

  const FILTER_IDS=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu'];
  const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
  const getDb=()=>typeof db!=='undefined'?db:null;
  const revision=()=>Number(window.__v95PerfRevision||0);
  const cloudReady=()=>typeof v95CloudReady!=='undefined'?!!v95CloudReady:!!window.v95CloudReady;
  const isSurveyPage=()=>!!document.getElementById('inputSurveyPage')?.classList.contains('active');
  const isCustomerPage=()=>!!document.getElementById('customers')?.classList.contains('active');

  let surveyCacheDb=null;
  let surveyCacheRevision=-1;
  let surveyBuildState=null;
  let surveyBuildToken=0;
  let filterWarmToken=0;
  let filterWarmDb=null;
  let filterWarmRevision=-1;
  let filterWarmReady=false;

  function normalizeArea(value){
    return String(value??'').trim().replace(/\s+/g,' ').toLocaleUpperCase('id-ID');
  }
  function cleanCustomerLabel(code,value){
    const raw=String(value||code).trim();
    if(raw.toLowerCase().startsWith(String(code).toLowerCase())){
      return raw.slice(String(code).length).replace(/^[-\s]+/,'').trim()||String(code);
    }
    return raw||String(code);
  }
  function setSurveyInfo(message){
    const info=document.getElementById('v95FieldSurveySearchInfo');
    if(info)info.textContent=message;
  }

  async function buildSurveyIndex(targetDb,targetRevision,token){
    const customers=new Map();
    const areaIndex=new Map();
    const mobile=window.matchMedia?.('(max-width: 760px)')?.matches||false;
    const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
    const batchSize=(mobile||lowMemory)?120:250;
    let cursor=0;
    let scanned=0;

    const query=
      "SELECT a.assignment_id,c.customer_code,c.customer_label,"+
      "upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,"+
      "upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi,"+
      "COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,"+
      "COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,"+
      "COALESCE(c.gps_lat,a.gps_lat) AS gps_lat,"+
      "COALESCE(c.gps_lon,a.gps_lon) AS gps_lon,"+
      "COALESCE(NULLIF(trim(c.gps),''),NULLIF(trim(a.gps),''),'') AS gps "+
      "FROM assignments a "+
      "JOIN customers c ON c.customer_code=a.customer_code "+
      "JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE "+
      "WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF' "+
      "AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF' "+
      "AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6 "+
      "AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB') "+
      "OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK')) "+
      "AND a.assignment_id>? ORDER BY a.assignment_id LIMIT ?";

    for(;;){
      if(token!==surveyBuildToken||getDb()!==targetDb||revision()!==targetRevision)return false;
      const page=rows(query,[cursor,batchSize]);
      if(!page.length)break;
      for(const row of page){
        const code=String(row.customer_code||'').trim();
        if(!code)continue;
        let item=customers.get(code);
        if(!item){
          item={
            customer_code:code,
            customer_label:cleanCustomerLabel(code,row.customer_label),
            depos:new Set(),divisions:new Set(),kecamatans:new Set(),kelurahans:new Set(),
            coverage:[],_coverageKeys:new Set(),lat:null,lon:null
          };
          customers.set(code,item);
        }
        const depo=String(row.depo||'').trim();
        const kecamatan=String(row.kecamatan||'').trim();
        const kelurahan=String(row.kelurahan||'').trim();
        if(depo)item.depos.add(depo);
        if(row.divisi)item.divisions.add(String(row.divisi).trim());
        if(kecamatan)item.kecamatans.add(kecamatan);
        if(kelurahan)item.kelurahans.add(kelurahan);

        const areaKey=JSON.stringify([normalizeArea(depo),normalizeArea(kecamatan),normalizeArea(kelurahan)]);
        if(!item._coverageKeys.has(areaKey)){
          item._coverageKeys.add(areaKey);
          const area={depo,kecamatan,kelurahan};
          item.coverage.push(area);
          if(depo&&!areaIndex.has(areaKey))areaIndex.set(areaKey,area);
        }
        if(item.lat===null||item.lon===null){
          const point=typeof v95FieldParseCoordinates==='function'
            ?v95FieldParseCoordinates(row.gps_lat,row.gps_lon,row.gps)
            :null;
          if(point){item.lat=point.lat;item.lon=point.lon;}
        }
      }
      cursor=Number(page[page.length-1].assignment_id)||cursor;
      scanned+=page.length;
      const count=document.getElementById('v95FieldSurveyActiveCount');
      if(isSurveyPage()&&count)count.textContent='Menyiapkan… '+scanned.toLocaleString('id-ID');
      await new Promise(resolve=>setTimeout(resolve,8));
      if(page.length<batchSize)break;
    }

    if(token!==surveyBuildToken||getDb()!==targetDb||revision()!==targetRevision)return false;
    const areas=[...areaIndex.values()].sort((a,b)=>
      (a.depo||'').localeCompare(b.depo||'','id')||
      (a.kecamatan||'').localeCompare(b.kecamatan||'','id')||
      (a.kelurahan||'').localeCompare(b.kelurahan||'','id')
    );
    const list=[...customers.values()].map(item=>({
      customer_code:item.customer_code,
      customer_label:item.customer_label,
      depo:[...item.depos].join(', '),
      divisi:[...item.divisions].join(', '),
      depos:[...item.depos].sort((a,b)=>a.localeCompare(b,'id')),
      divisions:[...item.divisions].sort((a,b)=>a.localeCompare(b,'id')),
      kecamatan:[...item.kecamatans].join(', '),
      kelurahan:[...item.kelurahans].join(', '),
      kecamatans:[...item.kecamatans].sort((a,b)=>a.localeCompare(b,'id')),
      kelurahans:[...item.kelurahans].sort((a,b)=>a.localeCompare(b,'id')),
      coverage:item.coverage,lat:item.lat,lon:item.lon
    })).sort((a,b)=>
      (a.customer_label||'').localeCompare(b.customer_label||'','id')||
      (a.customer_code||'').localeCompare(b.customer_code||'','id')
    );

    v95FieldActiveAreas=areas;
    v95FieldActiveCustomers=list;
    return true;
  }

  async function refreshSurveyCustomers(force){
    const targetDb=getDb();
    const targetRevision=revision();
    const count=document.getElementById('v95FieldSurveyActiveCount');
    const results=document.getElementById('v95FieldSurveyCustomerResults');
    if(!targetDb||!cloudReady()){
      if(count)count.textContent='—';
      setSurveyInfo('Menunggu cache database lokal siap.');
      if(results&&isSurveyPage())results.innerHTML='<div class="notice">Cache database belum siap.</div>';
      return false;
    }

    force=!!force||!!window.__v95ForceSurveyRefresh;
    window.__v95ForceSurveyRefresh=false;

    const activeList=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
    if(!force&&surveyCacheDb===targetDb&&surveyCacheRevision===targetRevision&&Array.isArray(activeList)){
      if(count)count.textContent=Number(activeList.length||0).toLocaleString('id-ID');
      if(typeof v95FieldSurveyStatusPaintState==='function')v95FieldSurveyStatusPaintState();
      if(isSurveyPage()&&typeof v95FieldRenderCustomerResults==='function'){
        v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
      }
      return true;
    }

    if(surveyBuildState&&surveyBuildState.db===targetDb&&surveyBuildState.revision===targetRevision){
      return surveyBuildState.promise;
    }
    surveyBuildToken++;
    const token=surveyBuildToken;
    if(count&&isSurveyPage())count.textContent='Menyiapkan cache lokal…';
    setSurveyInfo('Menyiapkan daftar customer aktif dari cache lokal…');

    const promise=(async()=>{
      try{
        if(typeof v95FieldRestoreSurveyStatusCache==='function')v95FieldRestoreSurveyStatusCache();
        // Start the status lookup alongside local index building; cached status paints immediately.
        if(typeof v95FieldLoadSurveyStatusMap==='function'){
          v95FieldLoadSurveyStatusMap(false).catch(error=>console.warn('Status survey background:',error.message||error));
        }
        const ready=await buildSurveyIndex(targetDb,targetRevision,token);
        if(!ready)return false;
        surveyCacheDb=targetDb;
        surveyCacheRevision=targetRevision;
        if(typeof v95FieldPopulateFilters==='function')v95FieldPopulateFilters();
        if(count)count.textContent=Number(v95FieldActiveCustomers.length||0).toLocaleString('id-ID');
        setSurveyInfo('Daftar aktif siap dari cache lokal · '+Number(v95FieldActiveCustomers.length||0).toLocaleString('id-ID')+' customer unik.');
        if(typeof v95FieldSurveyStatusPaintState==='function')v95FieldSurveyStatusPaintState();
        if(isSurveyPage()&&typeof v95FieldRenderCustomerResults==='function'){
          v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
        }
        return true;
      }catch(error){
        console.warn('V95 chunked survey cache:',error);
        if(count)count.textContent='—';
        setSurveyInfo('Gagal menyiapkan cache customer: '+(error.message||error));
        if(results&&isSurveyPage())results.innerHTML='<div class="notice">Gagal menyiapkan daftar customer. Data lokal tidak diubah.</div>';
        return false;
      }
    })();
    surveyBuildState={db:targetDb,revision:targetRevision,promise};
    try{return await promise;}
    finally{if(surveyBuildState?.promise===promise)surveyBuildState=null;}
  }

  // Replace the one-shot full-table materialization with a paged local-cache build.
  if(typeof window.v95FieldRefreshCustomers==='function'){
    window.v95FieldRefreshCustomers=refreshSurveyCustomers;
  }

  function warmCustomerFilters(force){
    if(!getDb()||!isCustomerPage())return;
    const currentRevision=revision();
    const currentDb=getDb();
    if(!force&&filterWarmDb===currentDb&&filterWarmRevision===currentRevision&&filterWarmReady)return;
    if(filterWarmDb!==currentDb||filterWarmRevision!==currentRevision){
      if(typeof window.__v95InvalidateCustomerFilterOptions==='function'){
        window.__v95InvalidateCustomerFilterOptions();
      }
      filterWarmDb=currentDb;
      filterWarmRevision=currentRevision;
      filterWarmReady=false;
    }
    const token=++filterWarmToken;
    let index=0;
    const next=()=>{
      if(token!==filterWarmToken||getDb()!==currentDb||revision()!==currentRevision||!isCustomerPage())return;
      if(index>=FILTER_IDS.length){filterWarmReady=true;return;}
      const id=FILTER_IDS[index++];
      try{
        const element=document.getElementById(id);
        if(element)element.dispatchEvent(new Event('focus'));
      }catch(error){console.warn('V95 warm filter '+id+':',error.message||error);}
      setTimeout(next,22);
    };
    setTimeout(next,45);
  }

  function scheduleStartupWarmup(){
    // Do not compete with the first dashboard paint. Begin only after the user
    // has had time to interact, and let requestIdleCallback yield to user input.
    setTimeout(()=>{
      if(!getDb()||!cloudReady())return;
      const run=()=>{
        if(!getDb()||!cloudReady())return;
        refreshSurveyCustomers(false).catch(error=>console.warn('V95 survey preload:',error.message||error));
      };
      if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:12000});
      else setTimeout(run,5000);
    },5000);
  }

  // Schedule, but do not execute, prewarming when the local database becomes ready.
  if(typeof window.v95SetOnlineReady==='function'){
    const originalReady=window.v95SetOnlineReady;
    window.v95SetOnlineReady=function(...args){
      const result=originalReady.apply(this,args);
      scheduleStartupWarmup();
      return result;
    };
  }

  // Keep Data Customer's dropdown choices ready as soon as its local page is opened.
  if(typeof window.setPage==='function'){
    const originalSetPage=window.setPage;
    window.setPage=function(page,...args){
      const result=originalSetPage.apply(this,[page,...args]);
      if(page==='customers'){
        // The V20.11 entry layer intentionally waits for a manual click.
        // Start its first indexed local page now so the module opens with data.
        const loadButton=document.getElementById('v95CustomerLoadNow');
        if(loadButton&&!loadButton.dataset.v95AutoStarted){
          loadButton.dataset.v95AutoStarted='1';
          loadButton.click();
        }
        warmCustomerFilters(false);
      }else if(page!=='customers')filterWarmToken++;
      if(page==='inputSurveyPage')refreshSurveyCustomers(false).catch(error=>console.warn('V95 survey open:',error.message||error));
      return result;
    };
  }

  FILTER_IDS.forEach(id=>{
    document.getElementById(id)?.addEventListener('change',()=>{
      if(isCustomerPage()){
        filterWarmReady=false;
        warmCustomerFilters(false);
      }
    });
  });

  // A completed cloud catch-up can change assignments, customers, or Master Sales.
  // Invalidate derived in-memory lists only after the bounded sync has finished.
  function invalidateDerivedCachesAfterSync(){
    surveyBuildToken++;
    surveyBuildState=null;
    surveyCacheDb=null;
    surveyCacheRevision=-1;
    filterWarmToken++;
    filterWarmDb=null;
    filterWarmRevision=-1;
    filterWarmReady=false;
    if(typeof window.__v95InvalidateCustomerFilterOptions==='function'){
      window.__v95InvalidateCustomerFilterOptions();
    }
    setTimeout(()=>{
      if(getDb()&&cloudReady()){
        refreshSurveyCustomers(false).catch(error=>console.warn('V95 survey refresh after sync:',error.message||error));
      }
      if(isCustomerPage())warmCustomerFilters(true);
    },450);
  }
  if(typeof window.v95RunBackgroundSync==='function'){
    const originalBackgroundSync=window.v95RunBackgroundSync;
    window.v95RunBackgroundSync=async function(...args){
      const result=await originalBackgroundSync.apply(this,args);
      const changed=Number(result?.totalApplied||result?.applied||0)>0||!!result?.externalChanged;
      if(changed&&!result?.catchup)invalidateDerivedCachesAfterSync();
      return result;
    };
  }

  // Handle the rare case where authentication completed before this layer loaded.
  if(getDb()&&cloudReady())scheduleStartupWarmup();
  if(isCustomerPage())warmCustomerFilters(false);

  // Expose a small diagnostic state without exposing or mutating any customer data.
  window.CDS_V95_INSTANT_READY={version:1,get surveyReady(){return surveyCacheDb===getDb()&&surveyCacheRevision===revision();},get filtersReady(){return filterWarmReady;}};
})();