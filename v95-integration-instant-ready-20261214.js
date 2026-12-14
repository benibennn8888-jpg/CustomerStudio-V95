/* CustomerStudio V95 — direct, verifiable Customer filter preparation.
   Filter options are warmed through the existing populateFilter function.
   This does not create a second database query path or scan all rows in JavaScript. */
(function v95InstallInstantReadyLayer(){
  'use strict';
  if(window.__v95InstantReadyLayerV3)return;
  window.__v95InstantReadyLayerV3=true;

  const FILTER_IDS=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu'];
  const getDb=()=>typeof db!=='undefined'?db:null;
  const revision=()=>Number(window.__v95PerfRevision||0);
  const isCustomerPage=()=>!!document.getElementById('customers')?.classList.contains('active');
  const statusEl=()=>document.getElementById('v95CustomerFilterStatus');

  let filterWarmToken=0;
  let filterWarmDb=null;
  let filterWarmRevision=-1;
  let filterWarmReady=false;
  let filterWarmErrors=[];

  function paintFilterStatus(message,state='loading'){
    const el=statusEl();
    if(el){el.textContent=message;el.dataset.state=state;}
  }

  function warmCustomerFilters(force=false){
    const currentDb=getDb();
    if(!currentDb||!isCustomerPage())return;
    const currentRevision=revision();
    if(!force&&filterWarmDb===currentDb&&filterWarmRevision===currentRevision&&filterWarmReady){
      paintFilterStatus('Semua filter siap digunakan.','ready');
      return;
    }
    if(filterWarmDb!==currentDb||filterWarmRevision!==currentRevision){
      filterWarmDb=currentDb;
      filterWarmRevision=currentRevision;
      filterWarmReady=false;
    }
    const token=++filterWarmToken;
    let index=0;
    filterWarmErrors=[];
    paintFilterStatus('Menyiapkan pilihan filter (0/7)…');
    const next=()=>{
      if(token!==filterWarmToken||getDb()!==currentDb||revision()!==currentRevision||!isCustomerPage())return;
      if(index>=FILTER_IDS.length){
        const state=window.__v95CustomerFilterState?.();
        const allReady=state?.ready===true;
        filterWarmReady=allReady&&filterWarmErrors.length===0;
        if(filterWarmReady)paintFilterStatus('Semua filter siap digunakan.','ready');
        else paintFilterStatus('Filter belum lengkap. Buka filter yang belum terisi untuk mencoba kembali.','error');
        return;
      }
      const id=FILTER_IDS[index++];
      let loaded=false;
      try{
        loaded=window.__v95WarmCustomerFilter?.(id)===true;
        if(!loaded)filterWarmErrors.push(id);
      }catch(error){
        filterWarmErrors.push(id);
        console.warn('V95 customer filter '+id+':',error.message||error);
      }
      paintFilterStatus('Menyiapkan pilihan filter ('+index+'/7)…'+(filterWarmErrors.length?' · '+filterWarmErrors.length+' perlu diperiksa':''));
      setTimeout(next,25);
    };
    setTimeout(next,50);
  }

  window.addEventListener('v95:customer-data-ready',()=>{
    if(isCustomerPage())warmCustomerFilters(false);
  });

  if(typeof window.setPage==='function'){
    const originalSetPage=window.setPage;
    window.setPage=function(page,...args){
      const result=originalSetPage.apply(this,[page,...args]);
      if(page==='customers'){
        const loadButton=document.getElementById('v95CustomerLoadNow');
        if(loadButton&&!loadButton.dataset.v95AutoStarted){
          loadButton.dataset.v95AutoStarted='1';
          loadButton.click();
        }
        warmCustomerFilters(false);
      }else{
        filterWarmToken++;
      }
      return result;
    };
  }

  // If a user opens a filter after an earlier warm-up error, let its native
  // focus handler retry populateFilter() and promote status when all seven exist.
  FILTER_IDS.forEach(id=>{
    document.getElementById(id)?.addEventListener('focus',()=>{
      setTimeout(()=>{
        const state=window.__v95CustomerFilterState?.();
        if(isCustomerPage()&&state?.ready){
          filterWarmReady=true;filterWarmErrors=[];
          paintFilterStatus('Semua filter siap digunakan.','ready');
        }
      },0);
    });
  });

  // After a filter changes, dependent options cleared by invalidateBelow()
  // are immediately rebuilt in order; already loaded options are reused.
  FILTER_IDS.forEach(id=>{
    document.getElementById(id)?.addEventListener('change',()=>{
      if(isCustomerPage()){
        filterWarmReady=false;
        setTimeout(()=>warmCustomerFilters(true),20);
      }
    });
  });
  document.getElementById('resetFilters')?.addEventListener('click',()=>{
    filterWarmReady=false;
    setTimeout(()=>warmCustomerFilters(true),60);
  });

  function refreshDerivedCachesAfterSync(){
    window.__v95InvalidateSurveyCache?.();
    filterWarmToken++;
    filterWarmDb=null;
    filterWarmRevision=-1;
    filterWarmReady=false;
    window.__v95InvalidateCustomerFilterOptions?.();
    setTimeout(()=>{
      if(isCustomerPage())warmCustomerFilters(true);
      const active=document.getElementById('inputSurveyPage')?.classList.contains('active');
      if(active&&typeof window.v95FieldOpenPage==='function')window.v95FieldOpenPage();
    },250);
  }

  if(typeof window.v95RunBackgroundSync==='function'){
    const originalBackgroundSync=window.v95RunBackgroundSync;
    window.v95RunBackgroundSync=async function(...args){
      const result=await originalBackgroundSync.apply(this,args);
      const changed=Number(result?.totalApplied||result?.applied||0)>0||!!result?.externalChanged;
      if(changed&&!result?.catchup)refreshDerivedCachesAfterSync();
      return result;
    };
  }

  if(isCustomerPage())warmCustomerFilters(false);
  window.CDS_V95_INSTANT_READY={version:3,get filtersReady(){return filterWarmReady},get filterErrors(){return [...filterWarmErrors]}};
})();