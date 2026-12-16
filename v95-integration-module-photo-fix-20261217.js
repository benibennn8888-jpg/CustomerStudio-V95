/* CustomerStudio V95 — PR #110 follow-up: retain warm modules and show freshly uploaded photos.
   Memory-only caches; no database schema/data migration and no cloud read amplification. */
(function installV95ModuleAndPhotoFix(){
 'use strict';
 if(window.__v95ModulePhotoFixV1)return;
 window.__v95ModulePhotoFixV1=true;

 // A local DB write changes the revision. Reopening a module with the same DB/revision
 // only switches the visible page; it does not rebuild its customer list or rerun SQL.
 let revision=0;
 const bump=()=>{revision++;window.__v95ModuleCacheRevision=revision;};
 if(typeof window.persist==='function'&&!window.persist.__v95CacheRevisionWrapped){
  const oldPersist=window.persist;
  const wrappedPersist=function(...args){
   const result=oldPersist.apply(this,args);
   if(result&&typeof result.then==='function')return result.then(value=>{bump();return value;},error=>{throw error;});
   bump();return result;
  };
  wrappedPersist.__v95CacheRevisionWrapped=true;
  window.persist=wrappedPersist;
 }
 if(typeof window.afterOpen==='function'&&!window.afterOpen.__v95CacheRevisionWrapped){
  const oldAfterOpen=window.afterOpen;
  const wrappedAfterOpen=function(...args){bump();return oldAfterOpen.apply(this,args);};
  wrappedAfterOpen.__v95CacheRevisionWrapped=true;
  window.afterOpen=wrappedAfterOpen;
 }

 // Input Survey: build the active-customer list once per local DB revision.
 // The existing "Perbarui daftar" button still calls v95FieldRefreshCustomers directly,
 // so users can explicitly request a fresh list at any time.
 let surveyWarmDb=null,surveyWarmRevision=-1,surveyWarmPromise=null;
 if(typeof window.v95FieldRefreshCustomers==='function'){
  const oldRefresh=window.v95FieldRefreshCustomers;
  window.v95FieldRefreshCustomers=async function(...args){
   const result=await oldRefresh.apply(this,args);
   if(result!==false&&typeof v95FieldActiveCustomers!=='undefined'&&Array.isArray(v95FieldActiveCustomers)){
    surveyWarmDb=typeof db!=='undefined'?db:null;surveyWarmRevision=revision;surveyWarmPromise=null;
   }
   return result;
  };
 }
 if(typeof window.v95FieldOpenPage==='function'){
  const oldOpen=window.v95FieldOpenPage;
  window.v95FieldOpenPage=function(...args){
   const dbNow=typeof db!=='undefined'?db:null;
   if(dbNow&&dbNow===surveyWarmDb&&surveyWarmRevision===revision&&typeof v95FieldActiveCustomers!=='undefined'&&Array.isArray(v95FieldActiveCustomers)){
    const count=document.getElementById('v95FieldSurveyActiveCount');
    const info=document.getElementById('v95FieldSurveySearchInfo');
    if(count)count.textContent=Number(v95FieldActiveCustomers.length).toLocaleString('id-ID');
    if(info)info.textContent='Daftar customer dari cache perangkat · siap digunakan.';
    if(typeof window.v95FieldRenderCustomerResults==='function'){
     window.v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
    }
    return surveyWarmPromise||Promise.resolve(true);
   }
   surveyWarmDb=null;surveyWarmRevision=-1;
   const result=oldOpen.apply(this,args);
   surveyWarmPromise=Promise.resolve(result).then(value=>{
    if(dbNow&&dbNow===(typeof db!=='undefined'?db:null)&&typeof v95FieldActiveCustomers!=='undefined'&&Array.isArray(v95FieldActiveCustomers)){
     surveyWarmDb=dbNow;surveyWarmRevision=revision;
    }
    return value;
   }).catch(error=>{surveyWarmDb=null;surveyWarmRevision=-1;throw error;});
   return surveyWarmPromise;
  };
 }

 // Data Customer: retain its already-rendered first page/filter controls while the
 // local DB revision is unchanged. A write/reopen invalidates this shortcut.
 let customerWarmDb=null,customerWarmRevision=-1;
 const setPage=window.setPage;
 if(typeof setPage==='function'&&!setPage.__v95ModuleCacheWrapped){
  const wrappedSetPage=function(page,...args){
   const dbNow=typeof db!=='undefined'?db:null;
   if(page==='customers'&&dbNow&&dbNow===customerWarmDb&&customerWarmRevision===revision){
    const title=document.getElementById('pageTitle');
    if(title)title.textContent='Data Customer';
    document.querySelectorAll('.page').forEach(node=>node.classList.toggle('active',node.id==='customers'));
    document.querySelectorAll('.nav button').forEach(node=>node.classList.toggle('active',node.dataset.page==='customers'));
    return;
   }
   const result=setPage.apply(this,[page,...args]);
   if(page==='customers'&&dbNow){
    customerWarmDb=null;customerWarmRevision=-1;
    const mark=()=>{if((typeof db!=='undefined'?db:null)===dbNow&&document.getElementById('customers')?.classList.contains('active')){
      const rows=document.getElementById('customerRows');
      if(rows&&rows.children.length){customerWarmDb=dbNow;customerWarmRevision=revision;}
    }};
    setTimeout(mark,180);setTimeout(mark,650);
   }
   return result;
  };
  wrappedSetPage.__v95ModuleCacheWrapped=true;
  window.setPage=wrappedSetPage;
 }

 // A newly uploaded file is already held as a Blob in v95DriveBlobCache.
 // Render that Blob immediately without requiring the broader drive.readonly scope.
 // Older files still use the existing explicit Google read-permission flow.
 if(typeof window.v95LoadCardThumbs==='function'){
  window.v95LoadCardThumbs=async function(items){
   const valid=(items||[]).filter(item=>item?.drive_file_id&&item?.category);
   await Promise.all(valid.map(async item=>{
    const image=document.getElementById('v95PhotoThumb_'+item.category);
    const loading=document.getElementById('v95ThumbLoading_'+item.category);
    if(!image)return;
    try{
     let blob=v95DriveBlobCache.get(item.drive_file_id)||null;
     if(!blob){
      if(!window.v95GoogleTokenIsValid?.()||!window.v95GoogleDriveReadScopeInSession?.()){
       if(loading){loading.style.display='flex';loading.textContent='Foto tersimpan. Aktifkan izin baca Google Drive untuk memuat ulang pratinjau.';}
       return;
      }
      blob=await window.v95DriveDownload(item.drive_file_id);
      v95DriveBlobCache.set(item.drive_file_id,blob);
     }
     const url=URL.createObjectURL(blob);
     (v95CardThumbUrls).push(url);
     image.onload=()=>{if(loading)loading.style.display='none';};
     image.onerror=()=>{if(loading){loading.style.display='flex';loading.textContent='Pratinjau gambar tidak dapat ditampilkan.';}};
     image.src=url;image.style.display='block';
    }catch(error){
     if(loading){loading.style.display='flex';loading.textContent='Foto tersimpan, tetapi pratinjau gagal: '+(error?.message||error);}
     console.warn('V95 thumbnail foto gagal:',item.file_name,error);
    }
   }));
  };
 }
 window.v95InvalidateWarmModuleCache=function(){
  bump();surveyWarmDb=null;surveyWarmRevision=-1;customerWarmDb=null;customerWarmRevision=-1;
 };
 window.addEventListener('v95:cloud-sync-applied',window.v95InvalidateWarmModuleCache);
 window.addEventListener('v95:offline-update-applied',window.v95InvalidateWarmModuleCache);
})();
