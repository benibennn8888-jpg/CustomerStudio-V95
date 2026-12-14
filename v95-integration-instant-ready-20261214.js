/* CustomerStudio V95 — lightweight navigation/filter readiness.
   IMPORTANT: Input Survey intentionally keeps the original one-query SQLite path
   and the existing in-memory cache from v95-integration-open-performance.
   Do not scan assignments in hundreds of tiny queries during startup or page open. */
(function v95InstallInstantReadyLayer(){
  'use strict';
  if(window.__v95InstantReadyLayerV2)return;
  window.__v95InstantReadyLayerV2=true;

  const FILTER_IDS=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu'];
  const getDb=()=>typeof db!=='undefined'?db:null;
  const revision=()=>Number(window.__v95PerfRevision||0);
  const isCustomerPage=()=>!!document.getElementById('customers')?.classList.contains('active');

  let filterWarmToken=0;
  let filterWarmDb=null;
  let filterWarmRevision=-1;
  let filterWarmReady=false;

  function warmCustomerFilters(force=false){
    const currentDb=getDb();
    if(!currentDb||!isCustomerPage())return;
    const currentRevision=revision();
    if(!force&&filterWarmDb===currentDb&&filterWarmRevision===currentRevision&&filterWarmReady)return;
    if(filterWarmDb!==currentDb||filterWarmRevision!==currentRevision){
      filterWarmDb=currentDb;
      filterWarmRevision=currentRevision;
      filterWarmReady=false;
    }
    const token=++filterWarmToken;
    let index=0;
    const next=()=>{
      if(token!==filterWarmToken||getDb()!==currentDb||revision()!==currentRevision||!isCustomerPage())return;
      if(index>=FILTER_IDS.length){filterWarmReady=true;return;}
      const element=document.getElementById(FILTER_IDS[index++]);
      try{if(element)element.dispatchEvent(new Event('focus'));}
      catch(error){console.warn('V95 warm filter:',error.message||error);}
      setTimeout(next,35);
    };
    setTimeout(next,80);
  }

  // Data Customer: render the existing first page immediately and prepare its filters.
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
      }else if(page!=='customers'){
        filterWarmToken++;
      }
      return result;
    };
  }

  // Reuse the existing V95 survey cache, but invalidate it after a completed
  // remote catch-up so edits from another device become visible on re-entry.
  function refreshDerivedCachesAfterSync(){
    window.__v95InvalidateSurveyCache?.();
    filterWarmToken++;
    filterWarmDb=null;
    filterWarmRevision=-1;
    filterWarmReady=false;
    if(typeof window.__v95InvalidateCustomerFilterOptions==='function'){
      window.__v95InvalidateCustomerFilterOptions();
    }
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
  window.CDS_V95_INSTANT_READY={
    version:2,
    get filtersReady(){return filterWarmReady;}
  };
})();