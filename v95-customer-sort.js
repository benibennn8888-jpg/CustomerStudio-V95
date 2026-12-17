/* PR #129 — persisted default ordering for Customer Data. */
(()=>{
 'use strict';
 if(window.__v95PersistedCustomerSortInstalled)return;
 window.__v95PersistedCustomerSortInstalled=true;
 const originalRows=rows;
 const marker=' LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE';
 rows=function(sql,params=[]){
  if(typeof sql==='string'&&sql.includes('WITH filtered AS')&&sql.includes('SELECT * FROM filtered ORDER BY')){
   try{
    const state=originalRows("SELECT value FROM _v95_customer_sort_meta WHERE key='dirty'");
    const ready=state.length&&String(state[0].value)==='0';
    const sortButton=document.getElementById('customerSortApply');
    if(sortButton&&!running)sortButton.textContent=ready?'↻ Perbarui Urutan Baku':'↕ Buat Urutan Baku';
    const start=sql.indexOf(marker),end=sql.indexOf(') SELECT * FROM filtered',start);
    if(ready&&start>=0&&end>start){
     const where=sql.slice(start+marker.length,end).trim();
     const optimized=`SELECT c.customer_code,c.customer_label,c.kecamatan,c.kelurahan,a.da_code,
      COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da) AS nama_da,
      COALESCE(NULLIF(trim(a.depo),''),s.depo) AS depo,
      COALESCE(NULLIF(trim(a.divisi),''),s.divisi) AS divisi,
      a.hp,a.minggu,c.gps
      FROM assignments a JOIN customers c USING(customer_code)
      LEFT JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE
      JOIN _v95_customer_sort_order so ON so.assignment_id=a.assignment_id
      ${where} ORDER BY so.sort_rank LIMIT ? OFFSET ?`;
     return originalRows(optimized,params);
    }
   }catch(_){}
  }
  return originalRows(sql,params);
 };
 const button=$('customerSortApply');
 if(!button)return;
 const originalLabel=button.textContent;
 let running=false;
 const showOverlay=()=>{
  let el=document.getElementById('v95DefaultSortOverlay');
  if(!el){el=document.createElement('div');el.id='v95DefaultSortOverlay';el.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(12,20,35,.72);display:flex;align-items:center;justify-content:center;padding:20px;color:#172033;font:14px Segoe UI,Arial';
   el.innerHTML='<div style="background:white;border-radius:14px;padding:22px;max-width:460px;width:100%;box-shadow:0 20px 60px #0004"><b style="font-size:16px">Menyusun urutan baku Data Customer</b><p id="v95DefaultSortMessage" style="margin:10px 0;color:#526078">Menyiapkan database di Worker…</p><div style="height:9px;background:#e8edf5;border-radius:20px;overflow:hidden"><div id="v95DefaultSortProgress" style="height:100%;width:2%;background:#315efb"></div></div><small style="display:block;margin-top:10px;color:#718096">Proses berjalan di latar Worker. Jangan tutup tab sampai selesai.</small></div>';
   document.body.appendChild(el);
  }
  return el;
 };
 const hideOverlay=()=>document.getElementById('v95DefaultSortOverlay')?.remove();
 button.addEventListener('click',async()=>{
  if(running||!db)return;
  if(window.CDS_V95_TEST_MODE){toast('Pengurutan permanen tidak dijalankan dalam Mode Uji Coba.');return;}
  if(!confirm('Buat ulang indeks urutan baku untuk seluruh assignment? Proses ini hanya dilakukan sekarang dan akan tersimpan di database lokal perangkat ini.'))return;
  running=true;button.disabled=true;button.textContent='Menyusun…';const overlay=showOverlay();
  let worker=null,workerFinished=false;
  try{
   const bytes=db.export();
   await idbSet(bytes);
   const buffer=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
   db.close();db=null;
   worker=new Worker('v95-customer-sort-worker.js?v=20261217-pr129');
   worker.onmessage=async e=>{
    const d=e.data||{};
    if(d.type==='progress'){
     const m=document.getElementById('v95DefaultSortMessage'),p=document.getElementById('v95DefaultSortProgress');
     if(m)m.textContent=d.message||'Memproses…';if(p)p.style.width=(d.pct||1)+'%';return;
    }
    if(workerFinished)return;workerFinished=true;
    if(d.type==='done'){
     try{
      const result=new Uint8Array(d.buffer);
      await idbSet(result);
      db=new SQL.Database(result);
      if(window.v95RefreshDatabaseStatusUi)window.v95RefreshDatabaseStatusUi();
      page=0;loadCustomers();
      const m=document.getElementById('v95DefaultSortMessage');if(m)m.textContent='Selesai: '+Number(d.total).toLocaleString('id-ID')+' assignment sudah memiliki urutan permanen.';
      const p=document.getElementById('v95DefaultSortProgress');if(p)p.style.width='100%';
      button.textContent='✓ Urutan Baku Tersimpan';toast('Urutan baku tersimpan di database lokal perangkat ini.');
      setTimeout(hideOverlay,1300);
     }catch(err){await restore(err);}
     finish();
    }else{await restore(new Error(d.message||'Worker gagal menyusun urutan.'));finish();}
   };
   worker.onerror=async e=>{if(workerFinished)return;workerFinished=true;await restore(new Error(e.message||'Worker gagal.'));finish();};
   worker.postMessage({type:'build',buffer},[buffer]);
  }catch(err){
   if(db===null)await restore(err);
   else{hideOverlay();toast('Gagal memulai pengurutan: '+(err.message||err));}
   finish();
  }
  async function restore(err){
   try{const saved=await idbGet();if(!saved)throw Error('Snapshot database lokal tidak ditemukan.');db=new SQL.Database(saved instanceof Uint8Array?saved:new Uint8Array(saved));}
   catch(recovery){db=null;alert('Pengurutan gagal dan database lokal tidak dapat dipulihkan otomatis: '+recovery.message);return;}
   alert('Pengurutan tidak selesai. Database lokal dipulihkan dari snapshot sebelum proses. '+(err.message||err));
   if(db)loadCustomers();
  }
  function finish(){try{worker?.terminate()}catch(_){}hideOverlay();running=false;button.disabled=false;if(button.textContent==='Menyusun…')button.textContent=originalLabel;}
 });
 try{
  const status=originalRows("SELECT value FROM _v95_customer_sort_meta WHERE key='dirty'");
  if(status.length&&status[0].value==='0')button.textContent='↻ Perbarui Urutan Baku';
  else button.textContent='↕ Buat Urutan Baku';
 }catch(_){button.textContent='↕ Buat Urutan Baku';}
})();
