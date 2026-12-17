/* PR #129 — worker-backed one-time default sort; intercept legacy cloud-sort handler. */
(()=>{
 'use strict';
 if(window.__v95PersistedCustomerSortInstalled)return;
 window.__v95PersistedCustomerSortInstalled=true;
 const button=document.getElementById('customerSortApply');
 if(!button)return;
 let running=false,worker=null;
 const originalLabel='↕ Urutkan Ulang';
 function overlay(){
  let el=document.getElementById('v95DefaultSortOverlay');
  if(!el){el=document.createElement('div');el.id='v95DefaultSortOverlay';el.style.cssText='position:fixed;inset:0;z-index:999999;background:rgba(12,20,35,.72);display:flex;align-items:center;justify-content:center;padding:20px;color:#172033;font:14px Segoe UI,Arial';
   el.innerHTML='<div style="background:white;border-radius:14px;padding:22px;max-width:460px;width:100%;box-shadow:0 20px 60px #0004"><b style="font-size:16px">Menyusun urutan baku Data Customer</b><p id="v95DefaultSortMessage" style="margin:10px 0;color:#526078">Menyiapkan database di Worker…</p><div style="height:9px;background:#e8edf5;border-radius:20px;overflow:hidden"><div id="v95DefaultSortProgress" style="height:100%;width:2%;background:#315efb"></div></div><small style="display:block;margin-top:10px;color:#718096">Proses berjalan di latar Worker. Jangan tutup tab sampai selesai.</small></div>';document.body.appendChild(el)}
  return el;
 }
 function close(){worker?.terminate();worker=null;document.getElementById('v95DefaultSortOverlay')?.remove();running=false;button.disabled=false;if(button.textContent==='Menyusun…')button.textContent=originalLabel}
 async function restore(snapshot,error){
  try{const saved=await idbGet();if(!saved)throw Error('Snapshot database lokal tidak ditemukan.');db=new SQL.Database(saved instanceof Uint8Array?saved:new Uint8Array(saved));}
  catch(e){db=null;alert('Gagal mengurutkan dan database lokal tidak dapat dipulihkan: '+e.message);close();return}
  alert('Pengurutan gagal. Database lokal dipulihkan ke kondisi sebelum proses. '+(error?.message||error));
  if(typeof window.loadCustomers==='function')window.loadCustomers();close();
 }
 async function run(){
  if(running||!db)return;
  if(window.CDS_V95_TEST_MODE){toast('Pengurutan permanen tidak dijalankan dalam Mode Uji Coba.');return}
  if(!confirm('Buat ulang urutan baku Data Customer? Urutan disimpan di database lokal perangkat ini dan tidak mengirim proses pengurutan ke TiDB.'))return;
  running=true;button.disabled=true;button.textContent='Menyusun…';overlay();
  let snapshot;
  try{
   snapshot=db.export();await idbSet(snapshot);
   const transfer=snapshot.byteOffset===0&&snapshot.byteLength===snapshot.buffer.byteLength?snapshot.buffer:snapshot.buffer.slice(snapshot.byteOffset,snapshot.byteOffset+snapshot.byteLength);
   db.close();db=null;
   worker=new Worker('v95-customer-sort-worker.js?v=20261217-pr129-2');
   worker.onmessage=async e=>{
    const d=e.data||{};
    if(d.type==='progress'){const m=document.getElementById('v95DefaultSortMessage'),p=document.getElementById('v95DefaultSortProgress');if(m)m.textContent=d.message||'Memproses…';if(p)p.style.width=(d.pct||1)+'%';return}
    if(d.type==='error'){await restore(snapshot,new Error(d.message));return}
    try{
     const result=new Uint8Array(d.buffer);await idbSet(result);db=new SQL.Database(result);
     if(window.v95RefreshDatabaseStatusUi)window.v95RefreshDatabaseStatusUi();
     if(typeof window.loadCustomers==='function')window.loadCustomers();
     const m=document.getElementById('v95DefaultSortMessage'),p=document.getElementById('v95DefaultSortProgress');if(m)m.textContent='Selesai: '+Number(d.total).toLocaleString('id-ID')+' assignment tersusun.';if(p)p.style.width='100%';
     button.textContent='✓ Urutan Baku Tersimpan';if(window.toast)window.toast('Urutan baku tersimpan di database lokal.');setTimeout(close,1200);
    }catch(error){await restore(snapshot,error)}
   };
   worker.onerror=async e=>restore(snapshot,new Error(e.message||'Worker gagal.'));
   worker.postMessage({type:'build',buffer:transfer},[transfer]);
  }catch(error){if(db===null)await restore(snapshot,error);else{alert('Tidak dapat memulai pengurutan: '+error.message);close()}}
 }
 // This listener runs before the older document-capture listener. Stop it so
 // the legacy handler cannot send the sort request to the cloud database.
 document.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target.closest('#customerSortApply'):null;
  if(!target)return;
  event.preventDefault();event.stopImmediatePropagation();event.stopPropagation();run();
 },true);
 try{const meta=rows("SELECT value FROM _v95_customer_sort_meta WHERE key='dirty'");if(meta.length&&meta[0].value==='0')button.textContent='✓ Urutan Baku Tersimpan';else button.textContent='↻ Perbarui Urutan Baku'}catch(_){button.textContent=originalLabel}
})();
