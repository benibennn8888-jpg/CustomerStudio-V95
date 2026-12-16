/* CustomerStudio V95 — Input Survey cold-open performance fix.
   Removes SQLite DISTINCT/ORDER BY work that is redundant with the existing JS Map.
   Reuses the finished customer list and does not change persisted data or schema. */
(function installV95SurveyColdOpenFix(){
 'use strict';
 if(window.__v95SurveyColdOpenFixV1)return;
 window.__v95SurveyColdOpenFixV1=true;
 const $=id=>document.getElementById(id);
 const getDb=()=>typeof db!=='undefined'?db:null;
 const getRevision=()=>Number(window.__v95PerfRevision||0);
 let warmDb=null,warmRevision=-1,warmList=null,loadPromise=null;

 // The builder already merges duplicate customer codes and coverage tuples with Maps/Sets.
 // DISTINCT and ORDER BY therefore force SQLite to build temporary sort/dedup structures
 // without changing the final unique-customer result.
 if(typeof window.v95FieldActiveQuery==='function'&&typeof window.rows==='function'){
  window.v95FieldActiveQuery=function(){
   return window.rows(`SELECT c.customer_code,c.customer_label,
     upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,
     upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi,
     COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,
     COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,
     COALESCE(c.gps_lat,a.gps_lat) AS gps_lat,
     COALESCE(c.gps_lon,a.gps_lon) AS gps_lon,
     COALESCE(NULLIF(trim(c.gps),''),NULLIF(trim(a.gps),''),'') AS gps
    FROM assignments a
    JOIN customers c ON c.customer_code=a.customer_code
    JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE
    WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
     AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
     AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
     AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
       OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))`);
  };
 }

 // Track a completed refresh, not merely the delayed navigation callback.
 if(typeof window.v95FieldRefreshCustomers==='function'){
  const originalRefresh=window.v95FieldRefreshCustomers;
  window.v95FieldRefreshCustomers=async function(...args){
   const targetDb=getDb(),targetRevision=getRevision();
   const result=await originalRefresh.apply(this,args);
   const list=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
   if(result!==false&&targetDb&&getDb()===targetDb&&Array.isArray(list)){
    warmDb=targetDb;warmRevision=getRevision();warmList=list;
   }
   return result;
  };
 }

 // Bypass the Android layer's timer-only open wrapper. It previously returned before
 // its delayed refresh completed, so an outer cache could mark an unfinished list warm.
 if(typeof window.v95FieldOpenPage==='function'){
  window.v95FieldOpenPage=function(){
   const currentDb=getDb(),revision=getRevision();
   const list=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
   if(currentDb&&warmDb===currentDb&&warmRevision===revision&&Array.isArray(list)&&list===warmList){
    const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo');
    if(count)count.textContent=Number(list.length).toLocaleString('id-ID');
    if(info)info.textContent='Daftar customer aktif sudah siap dari cache perangkat.';
    return Promise.resolve(true);
   }
   if(loadPromise&&currentDb&&warmDb===currentDb&&warmRevision===revision)return loadPromise;
   if(!currentDb||!(typeof v95CloudReady!=='undefined'&&v95CloudReady)){
    const info=$('v95FieldSurveySearchInfo');if(info)info.textContent='Menunggu database lokal selesai dibuka.';
    return Promise.resolve(false);
   }
   const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo'),results=$('v95FieldSurveyCustomerResults');
   if(count)count.textContent='Memuat…';
   if(info)info.textContent='Menyiapkan daftar customer aktif dari database lokal…';
   if(results)results.innerHTML='<div class="muted small">Menyiapkan daftar customer aktif…</div>';
   const refresh=window.v95FieldRefreshCustomers;
   if(typeof refresh!=='function')return Promise.resolve(false);
   loadPromise=Promise.resolve().then(()=>refresh.call(window,false)).then(result=>{
    if(getDb()===currentDb&&getRevision()===revision){
     const current=typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
     if(Array.isArray(current)){warmDb=currentDb;warmRevision=getRevision();warmList=current;}
    }
    return result!==false;
   }).catch(error=>{
    warmDb=null;warmRevision=-1;warmList=null;
    if(info)info.textContent='Gagal menyiapkan daftar customer: '+(error?.message||error);
    console.error('V95 Input Survey cold-open:',error);
    return false;
   }).finally(()=>{loadPromise=null;});
   return loadPromise;
  };
 }

 window.v95InvalidateSurveyColdOpenCache=function(){
  warmDb=null;warmRevision=-1;warmList=null;loadPromise=null;
 };
 window.addEventListener('v95:cloud-sync-applied',window.v95InvalidateSurveyColdOpenCache);
 window.addEventListener('v95:offline-update-applied',window.v95InvalidateSurveyColdOpenCache);
})();