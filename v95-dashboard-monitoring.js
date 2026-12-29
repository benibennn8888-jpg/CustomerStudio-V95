/* CustomerStudio V95 — lightweight dashboard monitoring.
   Cloud metrics are fetched only on demand; local counters never scan customer rows.
*/
(function(){
'use strict';
const fmt=n=>Number(n||0).toLocaleString('id-ID');
const bytes=n=>{
 const v=Number(n||0); if(!v)return '0 B';
 const units=['B','KB','MB','GB','TB']; const p=Math.min(Math.floor(Math.log(v)/Math.log(1024)),units.length-1);
 return (v/Math.pow(1024,p)).toLocaleString('id-ID',{maximumFractionDigits:2})+' '+units[p];
};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function addStyles(){
 if(document.getElementById('v95MonitoringStyle'))return;
 const style=document.createElement('style');style.id='v95MonitoringStyle';
 style.textContent=`
 #v95Monitoring{margin:16px 0}
 #v95Monitoring .vm-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 #v95Monitoring .vm-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0}
 #v95Monitoring .vm-card{background:var(--panel,#fff);border:1px solid var(--line,#e7ebf2);border-radius:12px;padding:13px;min-width:0}
 #v95Monitoring .vm-label{font-size:12px;color:var(--muted,#718096);font-weight:700}
 #v95Monitoring .vm-value{font-size:22px;font-weight:800;margin:7px 0;overflow-wrap:anywhere}
 #v95Monitoring .vm-note{font-size:11px;color:var(--muted,#718096);line-height:1.45}
 #v95Monitoring .vm-status{display:inline-flex;align-items:center;gap:6px;font-size:11px;padding:4px 8px;border-radius:99px;background:#eef2f7;color:#475569}
 #v95Monitoring .vm-warn{background:#fff7e6;color:#946200}
 #v95Monitoring .vm-tablewrap{overflow:auto;max-height:320px}
 #v95Monitoring table{width:100%;border-collapse:collapse;font-size:12px;min-width:560px}
 #v95Monitoring th,#v95Monitoring td{padding:8px;border-bottom:1px solid var(--line,#e7ebf2);text-align:right;white-space:nowrap}
 #v95Monitoring th:first-child,#v95Monitoring td:first-child{text-align:left}
 #v95Monitoring .vm-muted{color:var(--muted,#718096);font-size:12px}
 #v95Monitoring .vm-meter{height:7px;border-radius:99px;background:var(--line,#e7ebf2);overflow:hidden;margin:7px 0}
 #v95Monitoring .vm-meter-fill{height:100%;width:0%;background:#3b82f6;border-radius:99px;transition:width .2s ease}
 #v95Monitoring .vm-hyperdrive-detail{font-size:11px;color:var(--muted,#718096);line-height:1.5;margin-top:5px;overflow-wrap:anywhere}
 @media(max-width:900px){#v95Monitoring .vm-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
 @media(max-width:480px){#v95Monitoring .vm-grid{grid-template-columns:1fr 1fr}#v95Monitoring .vm-value{font-size:18px}}
 `;
 document.head.appendChild(style);
}
function mount(){
 const page=document.getElementById('dashboard'),metrics=document.getElementById('metrics');
 if(!page||!metrics)return;
 bindQueueRefreshEvents();
 if(document.getElementById('v95Monitoring')){if(dashboardIsActive())startQueueRefresh();return;}
 const access=window.v95GetAccessContext?.();
 if(String(access?.access?.role||access?.profile?.role||'').toUpperCase()!=='OWNER')return;
 addStyles();
 const panel=document.createElement('section');panel.id='v95Monitoring';panel.className='card';
 panel.innerHTML=`
  <div class="vm-head"><div><h2 style="margin:0">Monitoring Infrastruktur</h2><div class="vm-muted">Ringkasan lokal dan TiDB. Pengambilan statistik cloud hanya saat diminta.</div></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span id="vmUpdated" class="vm-muted">Belum diperbarui</span><button id="vmPauseQueue" type="button" class="secondary">⏸ Hentikan antrean</button><button id="vmCancelSortQueue" type="button" class="secondary">Periksa & batalkan antrean pengurutan</button><button id="vmDrainQueue" type="button" class="secondary">↥ Sinkronkan antrean aman</button><button id="vmRefresh" type="button" class="secondary">↻ Refresh monitoring</button></div></div>
  <div class="vm-grid">
   <div class="vm-card"><div class="vm-label">Ukuran TiDB (perkiraan)</div><div class="vm-value" id="vmTidbSize">—</div><div class="vm-note" id="vmTidbRows">Menunggu data TiDB</div></div>
   <div class="vm-card"><div class="vm-label">Hyperdrive usage hari ini</div><div class="vm-value" id="vmHyperdrive">Belum tersedia</div><div class="vm-note" id="vmHyperdriveNote">Menunggu konfigurasi Cloudflare Analytics API.</div><div class="vm-meter"><div class="vm-meter-fill" id="vmHyperdriveBar"></div></div><div class="vm-hyperdrive-detail" id="vmHyperdriveMetrics">Query, cache, latency, dan connection pool akan tampil setelah Analytics API tersambung.</div></div>
   <div class="vm-card"><div class="vm-label">Memori JavaScript</div><div class="vm-value" id="vmMemory">—</div><div class="vm-note" id="vmMemoryNote">Tidak semua browser menyediakan pengukuran heap.</div></div>
   <div class="vm-card"><div class="vm-label">Penyimpanan browser</div><div class="vm-value" id="vmStorage">—</div><div class="vm-note" id="vmStorageNote">Estimasi seluruh origin, bukan hanya database.</div></div>
   <div class="vm-card"><div class="vm-label">Antrean sinkronisasi</div><div class="vm-value" id="vmQueue">—</div><div class="vm-note" id="vmQueueNote">Perubahan lokal yang belum terkirim.</div><div class="vm-note" id="vmQueueProgress" aria-live="polite">Progres sinkronisasi belum dibaca.</div><div class="vm-meter"><div class="vm-meter-fill" id="vmQueueProgressBar"></div></div><div class="vm-note" id="vmQueueActionStatus" aria-live="polite">Pembatalan hanya menghapus antrean Assignment yang terbukti identik dengan data TiDB selain kolom urutan lokal.</div></div>
   <div class="vm-card"><div class="vm-label">Database lokal SQLite</div><div class="vm-value" id="vmLocalDb">—</div><div class="vm-note" id="vmMode">Status mode belum tersedia.</div></div>
   <div class="vm-card"><div class="vm-label">Status TiDB / Worker</div><div class="vm-value" id="vmConnection">—</div><div class="vm-note" id="vmConnectionNote">Belum diperiksa.</div></div>
   <div class="vm-card"><div class="vm-label">Peringatan kapasitas</div><div class="vm-value" id="vmAlert">—</div><div class="vm-note">Peringatan 70%, 85%, dan 95% jika batas kapasitas tersedia.</div></div>
  </div>
  <div class="vm-card" style="margin-bottom:10px"><div class="vm-head"><b>Rincian tabel TiDB</b><span class="vm-muted" id="vmTableNote">Statistik ukuran bersifat perkiraan</span></div><div class="vm-tablewrap" id="vmTables"><div class="vm-muted">Klik Refresh monitoring untuk mengambil statistik.</div></div></div>
  <div class="vm-card" style="margin-bottom:10px"><div class="vm-head"><b>Daftar antrean lokal</b><span class="vm-muted" id="vmQueueUpdated">Belum diperbarui</span><span class="vm-muted">Maksimal 30 kelompok teratas</span></div><div class="vm-tablewrap" id="vmQueueList"><div class="vm-muted">Antrean belum dibaca.</div></div></div>
  <div class="vm-muted" id="vmFootnote">Catatan: Hyperdrive Analytics adalah metrik observabilitas/adaptive sampling, bukan angka billing persis. Patokan 100.000 query/hari hanya untuk Workers Free; reset 00.00 UTC (07.00 WIB). Monitoring tidak mengunduh isi customer.</div>
 `;
 metrics.insertAdjacentElement('afterend',panel);
 panel.querySelector('#vmRefresh').addEventListener('click',()=>refresh(true));
 panel.querySelector('#vmDrainQueue').addEventListener('click',()=>{
  if(typeof window.v95RunManualSync!=='function'){alert('Fungsi sinkronisasi belum siap. Muat ulang aplikasi setelah versi terbaru terpasang.');return;}
  window.v95RunManualSync();
 });
 panel.querySelector('#vmPauseQueue').addEventListener('click',async()=>{
  if(typeof window.v95SetSyncQueuePaused!=='function'){alert('Kontrol antrean belum tersedia. Muat ulang aplikasi setelah versi terbaru terpasang.');return;}
  const current=window.v95GetSyncQueueControlState?.()||{};
  try{await window.v95SetSyncQueuePaused(!current.paused);renderQueueLocal();}
  catch(error){alert('Kontrol antrean gagal: '+(error.message||error));}
 });
 panel.querySelector('#vmCancelSortQueue').addEventListener('click',async()=>{
  const state=window.v95GetSyncQueueControlState?.()||{};
  if(state.cleanupActive){window.v95StopQueueCleanup?.();return;}
  const local=window.v95GetLocalQueueSnapshot?.()||{};
  const assignments=Number((local.queue_by_table||[]).filter(x=>x.table_name==='assignments').reduce((sum,x)=>sum+Number(x.total||0),0));
  if(!assignments){alert('Tidak ada antrean Assignment untuk diperiksa.');return;}
  if(!confirm('Periksa '+assignments.toLocaleString('id-ID')+' antrean Assignment dengan membandingkan kolom bisnis lokal terhadap TiDB. Hanya antrean tambah/ubah yang seluruh kolom bisnisnya sama (mengabaikan customer_sort_order lokal) yang akan dibatalkan. Entri yang berbeda, hilang, atau gagal diverifikasi tetap dipertahankan. Data Assignment di TiDB tidak diubah. Pemeriksaan membaca data TiDB per batch. Lanjutkan?'))return;
  try{const result=await window.v95CancelSortOnlyAssignmentQueue();alert(result.message||'Pemeriksaan antrean selesai.');}
  catch(error){alert('Pemeriksaan antrean berhenti: '+(error.message||error));}
  renderQueueLocal();
 });
 window.addEventListener('v95:queue-cleanup-progress',()=>renderQueueLocal());
 window.addEventListener('v95:sync-queue-control',()=>renderQueueLocal());
 window.addEventListener('v95:local-queue-updated',()=>renderQueueLocal());
 renderLocal();
 if(dashboardIsActive())startQueueRefresh();
}
function renderQueueLocal(local){
 local=local||window.v95GetLocalQueueSnapshot?.()||window.v95GetLocalMonitoringSnapshot?.()||{};
 const queue=document.getElementById('vmQueue');
 if(queue)queue.textContent=fmt(local.queue_total);
 const queueNote=document.getElementById('vmQueueNote');
 if(queueNote)queueNote.textContent=fmt(local.queue_upserts)+' perubahan tambah/ubah · '+fmt(local.queue_deletes)+' penghapusan';
 const control=window.v95GetSyncQueueControlState?.()||{paused:!!local.queue_paused,cleanupActive:false};
 const pauseButton=document.getElementById('vmPauseQueue');
 if(pauseButton){pauseButton.textContent=control.paused?'▶ Lanjutkan antrean':'⏸ Hentikan antrean';pauseButton.disabled=!local.ready;}
 const cleanupButton=document.getElementById('vmCancelSortQueue');
 if(cleanupButton){cleanupButton.textContent=control.cleanupActive?'Hentikan pemeriksaan':'Periksa & batalkan antrean pengurutan';cleanupButton.disabled=!local.ready||(!control.cleanupActive&&!((local.queue_by_table||[]).some(x=>x.table_name==='assignments'&&Number(x.total)>0)));}
 const cleanup=window.v95GetQueueCleanupProgress?.()||{};
 const cleanupStatus=document.getElementById('vmQueueActionStatus');
 if(cleanupStatus&&cleanup.message)cleanupStatus.textContent=cleanup.message;
 const progress=local.sync_progress||{};
 const progressEl=document.getElementById('vmQueueProgress');
 const progressBar=document.getElementById('vmQueueProgressBar');
 const processed=Math.max(0,Number(progress.processed||0));
 const total=Math.max(0,Number(progress.total||0));
 const pending=Math.max(0,Number(local.queue_total||0));
 const operation=progress.operation==='D'?'hapus':progress.operation==='U'?'tambah/ubah':'menyiapkan';
 let progressText='Tidak ada proses sinkronisasi yang sedang berjalan.';
 let progressPercent=0;
 if(progress.active&&total>0){
  progressPercent=Math.min(100,processed/total*100);
  const left=Math.max(0,total-processed);
  progressText='Sedang diproses · '+fmt(processed)+' / '+fmt(total)+' revisi · '+fmt(left)+' revisi snapshot belum dikonfirmasi · '+operation+' pada tabel '+(progress.table_name||'—')+'. Antrean lokal saat ini '+fmt(pending)+'.';
 }else if(progress.status==='error'){
  progressText='Sinkronisasi terhenti setelah '+fmt(processed)+' / '+fmt(total)+' revisi. '+(progress.error||'Perubahan yang belum berhasil tetap berada di antrean.')+' Antrean lokal: '+fmt(pending)+'.';
  progressPercent=total?Math.min(100,processed/total*100):0;
 }else if(progress.status==='complete'){
  progressText='Batch selesai · '+fmt(processed)+' revisi berhasil dikonfirmasi. '+(pending?fmt(pending)+' perubahan baru/tersisa masih berada di antrean.':'Antrean lokal kosong.');
  progressPercent=100;
 }else if(progress.status==='waiting'||pending>0){
  progressText='Menunggu sinkronisasi · '+fmt(pending)+' perubahan masih tersimpan di antrean lokal. Antrean tidak dihapus oleh panel monitoring.';
 }else if(progress.status==='idle'){
  progressText=pending?'Antrean siap diproses · '+fmt(pending)+' perubahan menunggu.':'Tidak ada perubahan yang menunggu sinkronisasi.';
  progressPercent=pending?0:100;
 }
 if(progressEl)progressEl.textContent=progressText;
 if(progressBar){
  progressBar.style.width=progressPercent+'%';
  progressBar.style.background=progress.status==='error'?'#dc2626':progress.active?'#0d9488':'#3b82f6';
 }
 const queueList=document.getElementById('vmQueueList');
 if(queueList)queueList.innerHTML=local.queue_by_table?.length?'<table><thead><tr><th>Tabel lokal</th><th>Operasi</th><th>Antrean</th></tr></thead><tbody>'+local.queue_by_table.map(row=>'<tr><td>'+esc(row.table_name)+'</td><td>'+(row.operation==='D'?'Hapus':'Tambah/Ubah')+'</td><td>'+fmt(row.total)+'</td></tr>').join('')+'</tbody></table>':'<div class="vm-muted">'+(local.ready?'Tidak ada antrean lokal.':'Database lokal belum siap.')+'</div>';
 const updated=document.getElementById('vmQueueUpdated');
 if(updated)updated.textContent='Antrean dibaca '+new Date().toLocaleTimeString('id-ID');
}
function dashboardIsActive(){
 return !!document.getElementById('dashboard')?.classList.contains('active');
}
let queueRefreshTimer=null;
function stopQueueRefresh(){
 if(queueRefreshTimer!==null){clearInterval(queueRefreshTimer);queueRefreshTimer=null;}
}
function startQueueRefresh(){
 if(queueRefreshTimer!==null||!dashboardIsActive()||document.hidden)return;
 renderQueueLocal();
 queueRefreshTimer=setInterval(()=>{
  if(!document.getElementById('v95Monitoring')||!dashboardIsActive()||document.hidden){stopQueueRefresh();return;}
  renderQueueLocal();
 },1000);
}
function bindQueueRefreshEvents(){
 if(window.__v95DashboardQueueRefreshBound)return;
 window.__v95DashboardQueueRefreshBound=true;
 window.addEventListener('v95:sync-progress',()=>{
  if(dashboardIsActive())renderQueueLocal();
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopQueueRefresh();
  else if(dashboardIsActive())startQueueRefresh();
 });
}
function renderLocal(){
 const local=window.v95GetLocalMonitoringSnapshot?.()||{};
 renderQueueLocal(local);
 const heap=performance?.memory;
 const memory=document.getElementById('vmMemory');
 if(memory)memory.textContent=heap?bytes(heap.usedJSHeapSize)+' / '+bytes(heap.jsHeapSizeLimit):'Tidak tersedia';
 const note=document.getElementById('vmMemoryNote');
 if(note)note.textContent=heap?'Heap JavaScript terpakai / batas heap browser.':'Browser ini tidak menyediakan performance.memory.';
 if(document.getElementById('vmLocalDb'))document.getElementById('vmLocalDb').textContent=bytes(local.local_db_bytes);
 if(document.getElementById('vmMode'))document.getElementById('vmMode').textContent='Mode '+(local.mode||'belum siap')+' · '+(local.ready?'SQLite siap':'database lokal belum siap');
 if(document.getElementById('vmHyperdrive'))document.getElementById('vmHyperdrive').textContent='Belum diperbarui';
 if(document.getElementById('vmHyperdriveNote'))document.getElementById('vmHyperdriveNote').textContent='Klik Refresh monitoring untuk mengambil statistik Cloudflare.';
 if(document.getElementById('vmHyperdriveBar'))document.getElementById('vmHyperdriveBar').style.width='0%';
 if(document.getElementById('vmHyperdriveMetrics'))document.getElementById('vmHyperdriveMetrics').textContent='Menunggu data query, cache, latency, dan connection pool.';
 if(navigator.storage?.estimate){
  navigator.storage.estimate().then(est=>{
   const el=document.getElementById('vmStorage'),n=document.getElementById('vmStorageNote');
   if(el)el.textContent=bytes(est.usage)+' / '+bytes(est.quota);
   if(n)n.textContent='Pemakaian origin '+(est.quota?Math.round(est.usage/est.quota*100):0)+'% · termasuk cache dan data situs lain.';
  }).catch(()=>{});
 }else if(document.getElementById('vmStorage'))document.getElementById('vmStorage').textContent='Tidak tersedia';
}
function renderHyperdriveUsage(usage){
 const value=document.getElementById('vmHyperdrive');
 const note=document.getElementById('vmHyperdriveNote');
 const bar=document.getElementById('vmHyperdriveBar');
 const detail=document.getElementById('vmHyperdriveMetrics');
 if(!usage?.available){
  if(value)value.textContent='Tidak tersedia';
  if(note)note.textContent=usage?.reason||'Cloudflare Analytics API belum terhubung.';
  if(bar)bar.style.width='0%';
  if(detail)detail.textContent='Periksa token API, Account ID, dan izin Account Analytics:Read pada Worker.';
  return;
 }
 const count=Math.max(0,Number(usage.daily_query_count||0));
 const limit=Math.max(1,Number(usage.daily_reference_limit||100000));
 const percent=Math.min(100,count/limit*100);
 const hit=Math.max(0,Number(usage.cache_hit||0));
 const miss=Math.max(0,Number(usage.cache_miss||0));
 const totalCache=hit+miss;
 const hitRate=totalCache?hit/totalCache*100:null;
 const ms=n=>n===null||n===undefined||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('id-ID',{maximumFractionDigits:1})+' ms';
 const pool=usage.pool||{};
 const poolAvg=n=>n===null||n===undefined||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('id-ID',{maximumFractionDigits:1});
 if(value)value.textContent=fmt(count)+' / '+fmt(limit);
 if(note)note.textContent=percent.toLocaleString('id-ID',{maximumFractionDigits:1})+'% dari patokan Workers Free · estimasi query hari ini (UTC), reset 07.00 WIB';
 if(bar)bar.style.width=percent+'%';
 if(bar)bar.style.background=percent>=85?'#dc2626':percent>=70?'#d97706':'#3b82f6';
 if(detail)detail.textContent=
  'Cache hit '+fmt(hit)+' · miss '+fmt(miss)+(hitRate===null?'':' · hit rate '+hitRate.toLocaleString('id-ID',{maximumFractionDigits:1})+'%')+
  ' | Query '+ms(usage.avg_query_latency_ms)+' · koneksi '+ms(usage.avg_connection_latency_ms)+
  ' | Pool avg '+poolAvg(pool.avg_current_connections)+' / '+poolAvg(pool.max_pool_size)+
  ' · menunggu '+poolAvg(pool.avg_waiting_clients)+' · '+fmt(pool.locations||0)+' lokasi';
}
async function refresh(manual){
 const button=document.getElementById('vmRefresh');if(button){button.disabled=true;button.textContent='Memuat…';}
 renderLocal();
 try{
  if(typeof window.v95RequestMonitoringSummary!=='function')throw new Error('Worker monitoring belum tersedia. Perlu deploy Worker dan aplikasi.');
  const data=await window.v95RequestMonitoringSummary();
  renderHyperdriveUsage(data.hyperdrive_usage);
  const total=Number(data.data_bytes||0)+Number(data.index_bytes||0);
  document.getElementById('vmTidbSize').textContent=data.storage_available?bytes(total):'Tidak tersedia';
  document.getElementById('vmTidbRows').textContent=data.storage_available?fmt(data.estimated_rows)+' estimasi baris · data '+bytes(data.data_bytes)+' · index '+bytes(data.index_bytes):'Metadata tabel terbaca, tetapi ukuran/row estimate tidak didukung oleh endpoint TiDB ini.';
  document.getElementById('vmConnection').textContent='Terhubung';
  document.getElementById('vmConnectionNote').textContent='TiDB melalui Hyperdrive · '+fmt(data.tables?.length||0)+' tabel';
  document.getElementById('vmAlert').textContent=data.storage_available?'Batas cluster belum diketahui':'Perlu metrik kapasitas';
  document.getElementById('vmTables').innerHTML='<table><thead><tr><th>Tabel</th><th>Estimasi baris</th><th>Data</th><th>Index</th></tr></thead><tbody>'+
   (data.tables||[]).map(row=>'<tr><td>'+esc(row.name)+'</td><td>'+fmt(row.estimated_rows)+'</td><td>'+bytes(row.data_bytes)+'</td><td>'+bytes(row.index_bytes)+'</td></tr>').join('')+
   '</tbody></table>';
  document.getElementById('vmUpdated').textContent='Diperbarui '+new Date(data.sampled_at||Date.now()).toLocaleTimeString('id-ID');
 }catch(error){
  document.getElementById('vmConnection').textContent='Tidak tersedia';
  document.getElementById('vmConnectionNote').textContent=error.message||String(error);
  document.getElementById('vmTidbSize').textContent='—';
  if(manual)document.getElementById('vmTables').innerHTML='<div class="vm-muted">'+esc(error.message||error)+'</div>';
 }
 if(button){button.disabled=false;button.textContent='↻ Refresh monitoring';}
}
function install(){
 mount();
 const original=window.setPage;
 if(typeof original==='function'&&!original.__v95MonitoringWrapped){
  const wrapped=function(page,...args){
   const result=original.apply(this,[page,...args]);
   if(page==='dashboard'){mount();renderLocal();startQueueRefresh();}
   else stopQueueRefresh();
   return result;
  };
  wrapped.__v95MonitoringWrapped=true;window.setPage=wrapped;
 }
 // The script loads before authentication finishes. Retry when the auth wall,
 // access controls, or dashboard DOM changes so OWNER monitoring mounts after
 // v95AccessProfile becomes available even if Dashboard is already active.
 if(!window.__v95MonitoringObserver && document.body){
  let queued=false;
  const retry=()=>{
   if(queued)return;queued=true;
   Promise.resolve().then(()=>{queued=false;mount();});
  };
  window.__v95MonitoringObserver=new MutationObserver(retry);
  window.__v95MonitoringObserver.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden']});
  // One bounded retry window also covers auth flows that update JS state
  // without producing a DOM mutation; it stops as soon as the panel mounts.
  let attempts=0;
  const retryAfterAuth=()=>{
   if(document.getElementById('v95Monitoring'))return;
   mount();
   if(++attempts<120)setTimeout(retryAfterAuth,500);
  };
  setTimeout(retryAfterAuth,500);
 }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
window.v95RefreshDashboardMonitoring=()=>refresh(true);
})();
