/* CustomerStudio V95 — Android navigation and Input Survey performance layer.
   Loads after the core integration so these optimizations are the active implementations.
   No customer rows, survey records, database schema, or sync queues are modified. */
(function installV95AndroidPerformance(){
 'use strict';
 if(window.__v95AndroidPerformanceV1)return;
 window.__v95AndroidPerformanceV1=true;
 const $=id=>document.getElementById(id);
 const norm=value=>String(value??'').trim().replace(/\\s+/g,' ').toLocaleUpperCase('id-ID');
 let indexState={db:null,revision:-1,list:null,depo:new Map(),kecamatan:new Map(),kelurahan:new Map(),records:[]};
 let surveyCache={db:null,revision:-1,list:null};
 let openTimer=0,renderTimer=0;
 function addToIndex(map,key,customer){if(!key)return;let set=map.get(key);if(!set)map.set(key,set=new Set());set.add(customer);}
 function ensureSurveyIndex(){
  const list=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:[];
  const currentDb=typeof db!=='undefined'?db:null,rev=Number(window.__v95PerfRevision||0);
  if(indexState.db===currentDb&&indexState.revision===rev&&indexState.list===list)return indexState;
  const next={db:currentDb,revision:rev,list,depo:new Map(),kecamatan:new Map(),kelurahan:new Map(),records:[]};
  for(const customer of list){
   const raw=typeof v95FieldAreaRows==='function'?v95FieldAreaRows(customer):(Array.isArray(customer.coverage)?customer.coverage:[]);
   const areas=raw.map(row=>({row,depo:norm(row.depo),kecamatan:norm(row.kecamatan),kelurahan:norm(row.kelurahan),text:[row.depo,row.kecamatan,row.kelurahan].map(v=>String(v||'').toLocaleLowerCase('id')).join(' ')}));
   const record={customer,areas,text:[customer.customer_code,customer.customer_label,customer.divisi].map(v=>String(v||'').toLocaleLowerCase('id')).join(' ')};
   next.records.push(record);
   for(const key of new Set(areas.map(a=>a.depo)))addToIndex(next.depo,key,customer);
   for(const key of new Set(areas.map(a=>a.kecamatan)))addToIndex(next.kecamatan,key,customer);
   for(const key of new Set(areas.map(a=>a.kelurahan)))addToIndex(next.kelurahan,key,customer);
  }
  indexState=next;return indexState;
 }
 function selectedStatusValues(){
  if(typeof window.v95MultiFilterValues==='function')return window.v95MultiFilterValues('v95FieldSurveyStatusFilter')||[];
  const el=$('v95FieldSurveyStatusFilter');return el?.value?[el.value]:[];
 }
 window.v95FieldFilteredCustomers=function(searchText=''){
  const index=ensureSurveyIndex(),q=String(searchText||'').trim().toLocaleLowerCase('id');
  const filters=typeof v95FieldSelectedFilterValues==='function'?v95FieldSelectedFilterValues():{};
  const depot=norm(filters.depo),kec=norm(filters.kecamatan),kel=norm(filters.kelurahan),sets=[];
  if(depot)sets.push(index.depo.get(depot)||new Set());
  if(kec)sets.push(index.kecamatan.get(kec)||new Set());
  if(kel)sets.push(index.kelurahan.get(kel)||new Set());
  let candidates=index.records;
  if(sets.length){sets.sort((a,b)=>a.size-b.size);const smallest=sets[0];candidates=index.records.filter(r=>smallest.has(r.customer)&&sets.every(set=>set.has(r.customer)));}
  const statuses=selectedStatusValues(),statusAll=!statuses.length||statuses.includes('all')||(statuses.includes('surveyed')&&statuses.includes('unsurveyed'));
  const statusMap=typeof v95FieldSurveyStatusByCustomer!=='undefined'?v95FieldSurveyStatusByCustomer:null;
  const phoneGps=typeof v95FieldPhoneGps!=='undefined'?v95FieldPhoneGps:null,output=[];
  for(const record of candidates){
   const x=record.customer;
   if(!statusAll&&statusMap){const hasSurvey=!!(statusMap.get(String(x.customer_code))||'');if(statuses.includes('surveyed')&&!hasSurvey)continue;if(statuses.includes('unsurveyed')&&hasSurvey)continue;}
   const matching=[];
   for(const a of record.areas){
    if(depot&&a.depo!==depot)continue;if(kec&&a.kecamatan!==kec)continue;if(kel&&a.kelurahan!==kel)continue;
    if(q&&!record.text.includes(q)&&!a.text.includes(q)&&!String(x.customer_code||'').toLocaleLowerCase('id').includes(q)&&!String(x.customer_label||'').toLocaleLowerCase('id').includes(q))continue;
    matching.push(a.row);
   }
   if(!matching.length)continue;
   x._matchedCoverage=matching;
   if(phoneGps)x.distanceKm=x.lat===null?null:v95FieldHaversineKm(phoneGps,{lat:x.lat,lon:x.lon});else if(Object.prototype.hasOwnProperty.call(x,'distanceKm'))delete x.distanceKm;
   output.push(x);
  }
  if(phoneGps)output.sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
  return output;
 };
 if(typeof window.v95FieldOpenPage==='function'){
  const originalOpen=window.v95FieldOpenPage;
  window.v95FieldOpenPage=function(...args){
   const currentDb=typeof db!=='undefined'?db:null,rev=Number(window.__v95PerfRevision||0);
   const list=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
   if(currentDb&&surveyCache.db===currentDb&&surveyCache.revision===rev&&surveyCache.list===list&&Array.isArray(list))return originalOpen.apply(this,args);
   const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo'),results=$('v95FieldSurveyCustomerResults');
   if(count)count.textContent='Memuat…';if(info)info.textContent='Menyiapkan daftar customer aktif. Tampilan tetap bisa digunakan.';
   if(results)results.innerHTML='<div class="muted small">Menyiapkan daftar customer aktif…</div>';
   clearTimeout(openTimer);
   openTimer=setTimeout(()=>{if($('inputSurveyPage')?.classList.contains('active'))originalOpen.apply(this,args);},140);
  };
 }
 if(typeof window.v95FieldRefreshCustomers==='function'){
  const originalRefresh=window.v95FieldRefreshCustomers;
  window.v95FieldRefreshCustomers=function(force=false,...args){
   force=!!force||!!window.__v95ForceSurveyRefresh;window.__v95ForceSurveyRefresh=false;
   const currentDb=typeof db!=='undefined'?db:null,rev=Number(window.__v95PerfRevision||0);
   const list=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
   if(!force&&currentDb&&surveyCache.db===currentDb&&surveyCache.revision===rev&&surveyCache.list===list&&Array.isArray(list)){
    const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo');
    if(count)count.textContent=Number(list.length).toLocaleString('id-ID');
    if(info)info.textContent='Daftar aktif dari cache perangkat. Perbarui hanya jika data cloud berubah.';
    if(typeof v95FieldRenderCustomerResults==='function')v95FieldRenderCustomerResults($('v95FieldSurveySearch')?.value||'');
    return true;
   }
   const result=originalRefresh.apply(this,[force,...args]);
   const refreshed=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
   if(currentDb&&Array.isArray(refreshed)){surveyCache={db:currentDb,revision:Number(window.__v95PerfRevision||0),list:refreshed};ensureSurveyIndex();}
   return result;
  };
 }
 $('v95FieldSurveyRefreshCustomers')?.addEventListener('click',()=>{window.__v95ForceSurveyRefresh=true;},true);
 if(typeof window.v95FieldRenderCustomerResults==='function'){
  const originalRender=window.v95FieldRenderCustomerResults;
  window.v95FieldRenderCustomerResults=function(...args){
   if(document.activeElement?.id==='v95FieldSurveySearch'){clearTimeout(renderTimer);renderTimer=setTimeout(()=>originalRender.apply(this,args),170);return;}
   clearTimeout(renderTimer);return originalRender.apply(this,args);
  };
 }
 const originalInvalidate=window.__v95InvalidateSurveyCache;
 window.__v95InvalidateSurveyCache=function(...args){
  surveyCache={db:null,revision:-1,list:null};
  indexState={db:null,revision:-1,list:null,depo:new Map(),kecamatan:new Map(),kelurahan:new Map(),records:[]};
  return typeof originalInvalidate==='function'?originalInvalidate.apply(this,args):undefined;
 };
 window.__v95AndroidSurveyIndexReady=true;
})();