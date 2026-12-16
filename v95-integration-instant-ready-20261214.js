/* CustomerStudio V95 — lazy, per-control Data Customer filter loading.
   Avoids preparing all seven filter option sets when the module opens.
   Each dropdown is populated only when the user opens that specific filter. */
(function v95InstallInstantReadyLayer(){
 'use strict';
 if(window.__v95InstantReadyLayerV4)return;
 window.__v95InstantReadyLayerV4=true;
 const FILTER_IDS=['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu'];
 const getDb=()=>typeof db!=='undefined'?db:null;
 const isCustomerPage=()=>!!document.getElementById('customers')?.classList.contains('active');
 const statusEl=()=>document.getElementById('v95CustomerFilterStatus');
 let filterDb=null,filterRevision=-1,loading=new Set(),errors=new Set();
 const revision=()=>Number(window.__v95PerfRevision||0);
 function paint(message,state='loading'){
  const el=statusEl();if(el){el.textContent=message;el.dataset.state=state;}
 }
 function stateLabel(){
  const state=window.__v95CustomerFilterState?.();
  const loaded=new Set(state?.loaded||[]);
  const count=FILTER_IDS.filter(id=>loaded.has(id)).length;
  if(count===FILTER_IDS.length){paint('Semua filter siap digunakan.','ready');return;}
  paint('Filter siap saat dibuka · '+count+'/'+FILTER_IDS.length+' sudah disiapkan.',count?'ready':'loading');
 }
 function resetForDatabaseChange(){
  const current=getDb(),rev=revision();
  if(filterDb!==current||filterRevision!==rev){
   filterDb=current;filterRevision=rev;loading.clear();errors.clear();
  }
 }
 function prepareOne(id){
  if(!FILTER_IDS.includes(id)||!getDb()||!isCustomerPage())return false;
  resetForDatabaseChange();
  const state=window.__v95CustomerFilterState?.();
  if(state?.loaded?.includes(id)){stateLabel();return true;}
  if(loading.has(id))return false;
  loading.add(id);
  try{
   const ok=window.__v95WarmCustomerFilter?.(id)===true;
   if(ok)errors.delete(id);else errors.add(id);
   return ok;
  }catch(error){
   errors.add(id);console.warn('V95 customer filter '+id+':',error.message||error);return false;
  }finally{loading.delete(id);stateLabel();}
 }
 // Opening a native select or its multi-select trigger dispatches focus on the
 // hidden native select. Populate only that dropdown, never the other six.
 FILTER_IDS.forEach(id=>{
  document.getElementById(id)?.addEventListener('focus',()=>prepareOne(id));
 });
 window.addEventListener('v95:customer-data-ready',()=>{
  resetForDatabaseChange();
  if(isCustomerPage())paint('Filter siap saat dibuka. Opsi akan dimuat ketika dropdown dipilih.','ready');
 });
 if(typeof window.setPage==='function'){
  const originalSetPage=window.setPage;
  window.setPage=function(page,...args){
   const result=originalSetPage.apply(this,[page,...args]);
   if(page==='customers'){
    const loadButton=document.getElementById('v95CustomerLoadNow');
    if(loadButton&&!loadButton.dataset.v95AutoStarted){loadButton.dataset.v95AutoStarted='1';loadButton.click();}
    resetForDatabaseChange();
    paint('Filter siap saat dibuka. Opsi akan dimuat ketika dropdown dipilih.','ready');
   }
   return result;
  };
 }
 // A changed parent filter invalidates only dependent option sets in the
 // existing filter engine. Do not immediately rebuild every dependent filter.
 FILTER_IDS.forEach(id=>{
  document.getElementById(id)?.addEventListener('change',()=>{
   if(isCustomerPage())paint('Filter diperbarui. Pilih dropdown berikutnya untuk memuat opsinya.','ready');
  });
 });
 document.getElementById('resetFilters')?.addEventListener('click',()=>{
  if(isCustomerPage())paint('Filter direset. Opsi dimuat saat dropdown dibuka.','ready');
 });
 function refreshDerivedCachesAfterSync(){
  window.__v95InvalidateSurveyCache?.();
  resetForDatabaseChange();loading.clear();errors.clear();
  window.__v95InvalidateCustomerFilterOptions?.();
  const active=document.getElementById('inputSurveyPage')?.classList.contains('active');
  if(active&&typeof window.v95FieldOpenPage==='function')window.v95FieldOpenPage();
  if(isCustomerPage())paint('Data diperbarui. Filter akan disiapkan saat dipilih.','ready');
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
 if(isCustomerPage())paint('Filter siap saat dibuka. Opsi akan dimuat ketika dropdown dipilih.','ready');
 window.CDS_V95_INSTANT_READY={version:4,get filtersReady(){return FILTER_IDS.every(id=>window.__v95CustomerFilterState?.().loaded?.includes(id));},get filterErrors(){return [...errors];},prepare:prepareOne};
})();