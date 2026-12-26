/* CustomerStudio V95 V20.12.20 — DB LL post-switch Traffic TOBE source */
(function installV95RoutePlanner(){
'use strict';
if(window.__v95RoutePlannerInstalled)return;window.__v95RoutePlannerInstalled=true;
const root=document.getElementById('v95RoutePlannerModule');if(!root)return;
root.innerHTML="<div class=\"rp-root\"><header><div><h1>Route Planner · ASP / BBM</h1><p>Gabungkan customer DA pada satu rute harian sesuai jadwal ASP</p></div><div style=\"font-size:12px;color:#cbd5e1\">Route Planner V20.12.26 · First stop nearest depot</div></header>\n<main>\n<aside class=\"panel\">\n<h2>1. Sumber data Route Planner</h2>\n<div class=\"field\"><label>Metode pengambilan data</label><select id=\"rp_methodSelect\"><option value=\"EXCEL\">Metode 1 · Import Excel asli</option><option value=\"STUDIO\">Metode 2 · Ambil dari CustomerStudio</option></select></div>\n<div id=\"rp_excelSourcePanel\" class=\"rp-source-panel\">\n <div class=\"field\"><label>Import file Excel asli</label><input id=\"rp_file\" type=\"file\" accept=\".xlsx,.xls\"></div>\n <div class=\"note\">Workbook harus memiliki sheet Customer Aktif, AREA ASP, TRAFIK, dan KM BBM.</div>\n</div>\n<div id=\"rp_studioSourcePanel\" class=\"rp-source-panel\" hidden>\n <div class=\"field\"><label>Depo sumber</label><select id=\"rp_studioDepotSelect\"><option value=\"\">Buka database CustomerStudio terlebih dahulu</option></select></div>\n <div class=\"field\"><label>Sumber DA / Rute / Pekan (DB LL)</label><select id=\"rp_studioDbllSource\"><option value=\"ASIS\" selected>Data Customer Aktif · AB2, AB3, AB4, SPC BB, HGT</option><option value=\"TOBE\">Pecah Wilayah TOBE · DA/Rute/Pekan TOBE</option><option value=\"TRAFFIC_TOBE\">DB LL Hasil Trafik TOBE · setelah ada perubahan</option></select></div>\n <div class=\"row\">\n  <div class=\"field\"><label>Area ASP</label><select id=\"rp_studioAreaSource\"><option value=\"ASIS\">ASIS</option><option value=\"TOBE\" selected>TOBE</option></select></div>\n  <div class=\"field\"><label>Trafik</label><select id=\"rp_studioTrafficSource\"><option value=\"ASIS\">ASIS</option><option value=\"TOBE\" selected>TOBE</option></select></div>\n </div>\n <div class=\"field\"><label>Simulasi Trafik tersimpan</label><select id=\"rp_studioPlanSelect\"><option value=\"\">Memuat simulasi…</option></select></div>\n <div class=\"actions\"><button type=\"button\" class=\"primary\" id=\"rp_loadStudioSource\">Ambil Data dari CustomerStudio</button></div>\n <div id=\"rp_studioSourceStatus\" class=\"status\">Pilih depo, sumber DA/DB LL, Area ASP, skenario Trafik, dan simulasi.</div>\n <div class=\"note\">Sumber Data Customer mengambil customer aktif divisi AB2, AB3, AB4, SPC BB, dan HGT (HP/Rute 1–6). Sumber Pecah Wilayah TOBE mengambil DA TOBE, Rute TOBE, dan Pekan TOBE langsung dari hasil Pecah Wilayah. Sumber DB LL Hasil Trafik TOBE memakai DB LL yang sama, lalu menerapkan switch manual/otomatis dari simulasi Trafik tersimpan sehingga DA/R/P mengikuti hasil setelah perubahan. Untuk sumber ini, skenario Trafik otomatis menggunakan TOBE.</div>\n</div>\n<div id=\"rp_sheetInfo\" class=\"status\">Belum ada sumber data. Pilih salah satu metode di atas.</div>\n<hr style=\"border:0;border-top:1px solid var(--line);margin:15px 0\">\n<h2>2. Pilih jadwal ASP dari Trafik</h2>\n<div class=\"field\"><label>ASP / Supir</label><select id=\"rp_aspSelect\" disabled><option value=\"\">Import workbook terlebih dahulu</option></select></div>\n<div class=\"row\">\n<div class=\"field\"><label>Hari</label><select id=\"rp_daySelect\" disabled><option value=\"ALL\">Semua Hari</option><option value=\"SENIN\">Senin</option><option value=\"SELASA\">Selasa</option><option value=\"RABU\">Rabu</option><option value=\"KAMIS\">Kamis</option><option value=\"JUMAT\">Jumat</option><option value=\"SABTU\">Sabtu</option></select></div>\n<div class=\"field\"><label>Pekan</label><select id=\"rp_weekSelect\" disabled><option value=\"ALL\">Semua Pekan</option><option value=\"1-3\">Pekan 1–3</option><option value=\"2-4\">Pekan 2–4</option></select></div>\n</div>\n<div class=\"field\"><label>DA dan rute dari sumber DB LL</label><div id=\"rp_daPreview\" style=\"padding:10px;border:1px solid #dce3ec;border-radius:8px;background:#f8fafc;min-height:42px;font-size:12px;color:#475569\">Belum ada jadwal dipilih.</div></div>\n<div class=\"field\"><label>Customer unik yang akan dikunjungi oleh ASP terpilih</label><input id=\"rp_count\" value=\"0\" readonly></div>\n<div class=\"note\">Trafik menentukan DA yang dibawa ASP pada hari/pekan terpilih. Hari menentukan satu rute DB LL: Senin=1, Selasa=2, Rabu=3, Kamis=4, Jumat=5, Sabtu=6. Customer dicocokkan berdasarkan Kode DA + Pekan + rute harian tersebut. Nomor rute tetap berasal dari sumber DB LL, bukan dari kolom rute Trafik. Untuk optimasi DA secara mandiri, gunakan pilihan DA pada bagian optimasi di bawah. Customer berkode sama dihitung satu kali. GPS S7.44302 E109.05575 dikonversi menjadi Lat -7.44302 dan Long 109.05575.</div>\n<hr style=\"border:0;border-top:1px solid var(--line);margin:15px 0\">\n<h2>3. Master koordinat depo</h2>\n<div class=\"field\"><label>Pilih depo tersimpan</label><select id=\"rp_depotSelect\"><option value=\"\">Input depo baru</option></select></div>\n<div class=\"field\"><label>Kode depo</label><input id=\"rp_depotCode\" placeholder=\"Contoh: 2613-PWK\"></div>\n<div class=\"field\"><label>Nama depo</label><input id=\"rp_depotName\" value=\"Depo\" placeholder=\"Nama depo\"></div>\n<div class=\"row\"><div class=\"field\"><label>Latitude</label><input id=\"rp_depotLat\" placeholder=\"-7.42\" type=\"number\" step=\"any\"></div><div class=\"field\"><label>Longitude</label><input id=\"rp_depotLon\" placeholder=\"109.23\" type=\"number\" step=\"any\"></div></div>\n<div class=\"actions\"><button class=\"secondary\" id=\"rp_saveDepot\">Simpan koordinat depo</button><button class=\"secondary\" id=\"rp_deleteDepot\">Hapus depo</button></div>\n<div class=\"note\">Koordinat setiap depo dapat diisi langsung di HTML dan disimpan di browser. Setelah tersimpan, koordinat bisa dipilih kembali saat menghitung rute. Titik depo menjadi titik berangkat sekaligus titik kembali.</div>\n<hr style=\"border:0;border-top:1px solid var(--line);margin:15px 0\">\n<h2>4. Jalankan optimasi</h2>\n<div class=\"field\"><label>Pilih DA untuk optimasi mandiri</label><select id=\"rp_daSelect\" disabled><option value=\"\">Ambil data DB LL terlebih dahulu</option></select><div id=\"rp_daSelectInfo\" class=\"note\">Daftar DA berasal dari sumber DB LL yang dipilih, tidak bergantung pada pilihan ASP atau jadwal Trafik.</div></div>\n<div class=\"actions\"><button class=\"primary\" id=\"rp_optimize\">Optimasi ASP terpilih</button><button class=\"primary\" id=\"rp_optimizeDASelected\" disabled>Optimasi DA terpilih</button></div>\n<div class=\"actions\"><button class=\"secondary\" id=\"rp_optimizeDA\">Optimasi semua DA</button><button class=\"secondary\" id=\"rp_optimizeAll\">Optimasi semua DA + ASP</button></div>\n<div class=\"actions\"><button class=\"secondary\" id=\"rp_exportXlsx\" disabled>Export Excel hasil lengkap</button><button class=\"secondary\" id=\"rp_reset\">Reset</button></div>\n<div id=\"rp_status\" class=\"status\">Import workbook atau ambil data CustomerStudio, pilih DA atau ASP, lalu isi koordinat depo.</div>\n<div class=\"note\">Optimasi DA terpilih menghitung seluruh kombinasi Rute + Pekan milik DA tersebut berdasarkan DB LL. Optimasi semua DA menghitung seluruh DA pada DB LL; Optimasi semua DA + ASP menambahkan seluruh jadwal kendaraan dari Trafik. Pastikan koordinat depo yang dipakai sudah tersimpan. Perlu koneksi internet.</div>\n</aside>\n<section class=\"content\">\n<div class=\"stats\">\n<div class=\"stat\"><small>Total customer</small><strong id=\"rp_sStops\">0</strong></div>\n<div class=\"stat\"><small>Total jarak</small><strong id=\"rp_sDistance\">— km</strong></div>\n<div class=\"stat\"><small>Estimasi berkendara</small><strong id=\"rp_sDuration\">—</strong></div>\n<div class=\"stat\"><small>Rute</small><strong id=\"rp_sRoute\">—</strong></div>\n</div>\n<div class=\"card\">\n<div class=\"maphead\"><h2 style=\"margin:0\">Peta perjalanan aktual melalui jalan</h2><div class=\"actions\" style=\"margin:0\"><span class=\"legend\">Peta jalan · titik & urutan kunjungan</span><button class=\"secondary\" id=\"rp_openGoogleMaps\" disabled>Buka di Google Maps</button></div></div>\n<div class=\"row\">\n<div class=\"field\"><label>Jenis perjalanan</label><select id=\"rp_mapTypeFilter\" disabled><option value=\"ALL\">Semua</option><option value=\"DA\">DA</option><option value=\"ASP\">ASP</option></select></div>\n<div class=\"field\"><label>Filter kode DA</label><select id=\"rp_mapDaFilter\" disabled><option value=\"\">Semua DA</option></select></div>\n<div class=\"field\"><label>Filter rute</label><select id=\"rp_mapRouteFilter\" disabled><option value=\"\">Semua rute</option></select></div>\n</div>\n<div class=\"field\"><label>Pilih hasil optimasi untuk ditampilkan di peta</label><select id=\"rp_resultRouteSelect\" disabled><option value=\"\">Belum ada hasil optimasi</option></select></div>\n<div id=\"rp_map\"></div>\n</div>\n<div class=\"card\">\n<div class=\"maphead\"><h2 style=\"margin:0\">Urutan kunjungan</h2><div class=\"actions\" style=\"margin:0\"><button class=\"secondary\" id=\"rp_export\" disabled>Export CSV</button></div></div>\n<div class=\"tablewrap\"><table><thead><tr><th>No.</th><th>Kode</th><th>Nama toko</th><th>DA</th><th>Rute</th><th>Jarak dari titik sebelumnya</th><th>Durasi</th></tr></thead><tbody id=\"rp_results\"><tr><td colspan=\"7\" style=\"color:#64748b\">Hasil optimasi akan tampil di sini.</td></tr></tbody></table></div>\n</div>\n</section>\n</main>\n<footer>Catatan: optimasi mencari urutan perjalanan pulang-pergi yang efisien berdasarkan estimasi jarak jalan. Kondisi lalu lintas langsung, pembatasan kendaraan, jam operasional toko, dan waktu pelayanan belum diperhitungkan.</footer></div>";
document.head.insertAdjacentHTML('beforeend',"<style id=\"v95-route-planner-style\">\n#v95RoutePlannerModule .rp-root{--navy:#14263d;--blue:#2563eb;--bg:#f3f6fa;--line:#dce3ec;--muted:#64748b;color:#172235;background:var(--bg);font:14px/1.45 Arial,sans-serif;border-radius:12px;overflow:hidden}\n#v95RoutePlannerModule .rp-root *{box-sizing:border-box}\n#v95RoutePlannerModule .rp-root header{background:var(--navy);color:white;padding:17px 22px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}\n#v95RoutePlannerModule .rp-root header h1{font-size:20px;margin:0}\n#v95RoutePlannerModule .rp-root header p{margin:3px 0 0;color:#cbd5e1;font-size:12px}\n#v95RoutePlannerModule .rp-root main{max-width:1500px;margin:auto;padding:16px;display:grid;grid-template-columns:340px minmax(0,1fr);gap:14px;align-items:start}\n#v95RoutePlannerModule .rp-root .panel,#v95RoutePlannerModule .rp-root .card{background:white;border:1px solid var(--line);border-radius:12px;box-shadow:0 2px 8px #15263b08}\n#v95RoutePlannerModule .rp-root .panel{padding:15px;height:max-content}\n#v95RoutePlannerModule .rp-root .panel h2,#v95RoutePlannerModule .rp-root .card h2{font-size:15px;margin:0 0 12px}\n#v95RoutePlannerModule .rp-root .field{margin:10px 0}\n#v95RoutePlannerModule .rp-root .field label{display:block;font-size:12px;font-weight:700;color:#475569;margin-bottom:5px}\n#v95RoutePlannerModule .rp-root input,#v95RoutePlannerModule .rp-root select,#v95RoutePlannerModule .rp-root button{font:inherit}\n#v95RoutePlannerModule .rp-root input,#v95RoutePlannerModule .rp-root select{width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:7px;background:white;min-width:0}\n#v95RoutePlannerModule .rp-root .row{display:grid;grid-template-columns:1fr 1fr;gap:8px}\n#v95RoutePlannerModule .rp-root button{border:0;border-radius:8px;padding:10px 13px;font-weight:700;cursor:pointer}\n#v95RoutePlannerModule .rp-root .primary{background:var(--blue);color:white}\n#v95RoutePlannerModule .rp-root .secondary{background:#e8eef7;color:#1e293b}\n#v95RoutePlannerModule .rp-root .danger{background:#fee2e2;color:#991b1b}\n#v95RoutePlannerModule .rp-root button:disabled{opacity:.5;cursor:not-allowed}\n#v95RoutePlannerModule .rp-root .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}\n#v95RoutePlannerModule .rp-root .note{font-size:11px;color:var(--muted);line-height:1.5;margin-top:10px}\n#v95RoutePlannerModule .rp-root .content{display:grid;gap:14px;min-width:0;align-content:start;grid-auto-rows:max-content}\n#v95RoutePlannerModule .rp-root .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;align-self:start;align-content:start;align-items:stretch;grid-auto-rows:104px}\n#v95RoutePlannerModule .rp-root .stat{height:104px;min-height:104px;align-self:start;overflow:hidden;padding:13px;background:white;border:1px solid var(--line);border-radius:10px}\n#v95RoutePlannerModule .rp-root .stat small{color:var(--muted)}\n#v95RoutePlannerModule .rp-root .stat strong{display:block;font-size:21px;margin-top:4px;line-height:1.25;overflow-wrap:anywhere}\n#v95RoutePlannerModule .rp-root #rp_map{height:520px;min-height:520px;position:relative;overflow:hidden;border-radius:10px;z-index:1;background:#eef2f6}\n#v95RoutePlannerModule .rp-root .card{padding:14px;min-width:0}\n#v95RoutePlannerModule .rp-root .maphead{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap}\n#v95RoutePlannerModule .rp-root table{width:100%;border-collapse:collapse;font-size:12px}\n#v95RoutePlannerModule .rp-root th,#v95RoutePlannerModule .rp-root td{text-align:left;padding:9px 7px;border-bottom:1px solid #e8edf3}\n#v95RoutePlannerModule .rp-root th{background:#f8fafc;color:#475569;position:sticky;top:0}\n#v95RoutePlannerModule .rp-root .tablewrap{max-height:380px;overflow:auto}\n#v95RoutePlannerModule .rp-root .num{display:inline-flex;width:23px;height:23px;border-radius:50%;background:#dbeafe;color:#1d4ed8;align-items:center;justify-content:center;font-weight:bold}\n#v95RoutePlannerModule .rp-root .status{padding:9px 11px;border-radius:8px;background:#eff6ff;color:#1e40af;font-size:12px;margin-top:10px;white-space:normal;overflow-wrap:anywhere}\n#v95RoutePlannerModule .rp-root .status.error{background:#fef2f2;color:#991b1b}\n#v95RoutePlannerModule .rp-root .status.ok{background:#ecfdf5;color:#166534}\n#v95RoutePlannerModule .rp-root .legend{font-size:11px;color:var(--muted)}\n#v95RoutePlannerModule .rp-root footer{max-width:1500px;margin:0 auto;padding:0 16px 18px;color:var(--muted);font-size:11px}\n#v95RoutePlannerModule .rp-root .rp-source-panel[hidden]{display:none!important}\n#v95RoutePlannerModule .rp-root #rp_daPreview{max-height:250px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin}\n#v95RoutePlannerModule .rp-root #rp_daPreview::-webkit-scrollbar{width:8px}\n#v95RoutePlannerModule .rp-root #rp_daPreview::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:8px}\n#v95RoutePlannerModule .rp-root #rp_daPreview::-webkit-scrollbar-track{background:#f1f5f9}\n@media(max-width:1100px){#v95RoutePlannerModule .rp-root main{grid-template-columns:310px minmax(0,1fr)}}\n@media(max-width:900px){#v95RoutePlannerModule .rp-root main{grid-template-columns:1fr}#v95RoutePlannerModule .rp-root .stats{grid-template-columns:repeat(2,1fr);grid-auto-rows:96px}#v95RoutePlannerModule .rp-root .stat{height:96px;min-height:96px}#v95RoutePlannerModule .rp-root #rp_map{height:430px;min-height:430px}#v95RoutePlannerModule .rp-root #rp_daPreview{max-height:220px}}\n</style>");
let RPXLSX=window.XLSX||null, rpXlsxStylePromise=null;
function ensureRoutePlannerXlsxStyle(){
 if(window.XLSXStyle){RPXLSX=window.XLSXStyle;return Promise.resolve(RPXLSX);}
 if(rpXlsxStylePromise)return rpXlsxStylePromise;
 rpXlsxStylePromise=new Promise(resolve=>{
  const base=window.XLSX,script=document.createElement('script');
  script.src='https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
  script.onload=()=>{RPXLSX=window.XLSX||base;window.XLSX=base;window.XLSXStyle=RPXLSX;resolve(RPXLSX);};
  script.onerror=()=>{window.XLSX=base;RPXLSX=base;resolve(RPXLSX);};
  document.head.appendChild(script);
 });
 return rpXlsxStylePromise;
}
const $=id=>document.getElementById('rp_'+id);
let workbook=null, customerRows=[], trafficBlocks=[], activeStops=[], optimizedRows=[], allResults=[], skippedTasks=[], map, markers=[], routeLayer=null;
let sourceMetadata={method:'EXCEL',label:'Import Excel asli',dbllSource:'',areaScenario:'',trafficScenario:'',planName:'',depo:''};
const DAY_COLS=[['SENIN',4],['SELASA',7],['RABU',10],['KAMIS',13],['JUMAT',16],['SABTU',19]];
const DAY_NAMES={SENIN:'Senin',SELASA:'Selasa',RABU:'Rabu',KAMIS:'Kamis',JUMAT:'Jumat',SABTU:'Sabtu'};
map=L.map('rp_map',{preferCanvas:true}).setView([-7.42,109.23],10);
// OSM France tetap menjadi layer utama. Jika tile gagal dimuat, pindah ke OSM Germany,
// lalu OSM standard sebagai cadangan terakhir agar kanvas peta tidak menjadi abu-abu.
const baseTiles=L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',{
  subdomains:'abc',minZoom:1,maxZoom:20,maxNativeZoom:20,keepBuffer:4,
  attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · Style <a href="https://www.openstreetmap.fr/" target="_blank" rel="noopener">OSM France</a>'
}).addTo(map);
let routeTileFallbackUsed=false,routeTileSecondFallbackUsed=false;
baseTiles.on('tileerror',()=>{
  if(routeTileFallbackUsed)return;
  routeTileFallbackUsed=true;
  if(map.hasLayer(baseTiles))map.removeLayer(baseTiles);
  const fallback=L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png',{
    minZoom:1,maxZoom:20,keepBuffer:4,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · OSM Germany'
  });
  fallback.on('tileerror',()=>{
    if(routeTileSecondFallbackUsed)return;
    routeTileSecondFallbackUsed=true;
    if(map.hasLayer(fallback))map.removeLayer(fallback);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
      subdomains:'abc',minZoom:1,maxZoom:19,keepBuffer:4,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · OpenStreetMap'
    }).addTo(map);
  });
  fallback.addTo(map);
});

function scheduleRouteMapLayout(fitRoute=false){
  if(!map)return;
  requestAnimationFrame(()=>{
    requestAnimationFrame(()=>{
      const container=map.getContainer();
      if(!container?.isConnected||!container.clientWidth||!container.clientHeight)return;
      map.invalidateSize({pan:false,animate:false});
      if(fitRoute&&routeLayer){
        const bounds=routeLayer.getBounds();
        if(bounds?.isValid())map.fitBounds(bounds,{padding:[35,35],animate:false});
      }
    });
  });
}
let routeMapResizeObserver=null;
if(typeof ResizeObserver!=='undefined'){
  routeMapResizeObserver=new ResizeObserver(()=>scheduleRouteMapLayout(false));
  routeMapResizeObserver.observe(map.getContainer());
}
window.addEventListener('resize',()=>scheduleRouteMapLayout(false),{passive:true});
let depotMaster=(()=>{try{return JSON.parse(localStorage.getItem('routePlannerDepots')||'[]')}catch(e){return []}})();
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function status(msg,type=''){ $('status').className='status '+type;$('status').textContent=msg; }
function num(v){if(typeof v==='number')return v;return parseFloat(String(v??'').replace(',','.'))}
function norm(s){return String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function clean(v){return String(v??'').trim()}
function daKey(v){return String(v??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'')}
function weekKey(v){return String(v??'').trim().replace(/[–—−]/g,'-').replace(/\s+/g,'')}
function sameDaWeek(c,e){return daKey(c.sales)===daKey(e.da)&&weekKey(c.week)===weekKey(e.week)}
// Route Planner ASP is a one-route-per-day plan. The selected traffic day maps
// to the DB LL route number; do not include every route owned by that DA.
const DAY_ROUTE={SENIN:'1',SELASA:'2',RABU:'3',KAMIS:'4',JUMAT:'5',SABTU:'6'};
function routeForDay(day){return DAY_ROUTE[String(day||'').trim().toUpperCase()]||''}
function routeKey(value){const s=String(value??'').trim();if(!s)return '';const n=Number(s);return Number.isFinite(n)?String(n):s.replace(/\s+/g,'').toUpperCase()}
function sameDaWeekDayRoute(c,e){const target=routeForDay(e.day);return !!target&&sameDaWeek(c,e)&&routeKey(c.route)===target}
function aspPersonName(v){let s=clean(v);s=s.replace(/^ASP\s*\d+\s*[-–—:|]\s*/i,'').trim();return s||clean(v)}
function renderDepotSelect(selected=''){const el=$('depotSelect');el.innerHTML='<option value="">Input depo baru</option>'+depotMaster.map((d,i)=>`<option value="${i}">${esc(d.code)} — ${esc(d.name)}</option>`).join('');el.value=selected}
$('depotSelect').addEventListener('change',()=>{const i=$('depotSelect').value;if(i===''){ $('depotCode').value='';$('depotName').value='Depo';$('depotLat').value='';$('depotLon').value='';return}const d=depotMaster[Number(i)];if(d){$('depotCode').value=d.code;$('depotName').value=d.name;$('depotLat').value=d.lat;$('depotLon').value=d.lon}});
$('saveDepot').addEventListener('click',()=>{const code=$('depotCode').value.trim(),name=$('depotName').value.trim(),lat=num($('depotLat').value),lon=num($('depotLon').value);if(!code)return status('Kode depo wajib diisi.','error');if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -90||lat>90||lon < -180||lon>180)return status('Koordinat latitude/longitude tidak valid.','error');const ix=depotMaster.findIndex(d=>d.code.toLowerCase()===code.toLowerCase());const item={code,name:name||code,lat,lon};if(ix>=0)depotMaster[ix]=item;else depotMaster.push(item);localStorage.setItem('routePlannerDepots',JSON.stringify(depotMaster));renderDepotSelect(String(depotMaster.findIndex(d=>d.code===code)));status('Koordinat depo '+code+' tersimpan di browser ini.','ok')});
$('deleteDepot').addEventListener('click',()=>{const i=$('depotSelect').value;if(i==='')return status('Pilih depo yang akan dihapus.','error');const d=depotMaster[Number(i)];depotMaster.splice(Number(i),1);localStorage.setItem('routePlannerDepots',JSON.stringify(depotMaster));renderDepotSelect();$('depotCode').value='';$('depotName').value='Depo';$('depotLat').value='';$('depotLon').value='';status('Master depo '+d.code+' dihapus.')});
renderDepotSelect();

function setMethodView(){
 const mode=$('methodSelect')?.value||'EXCEL';
 const loadedMode=workbook?(sourceMetadata.method==='CUSTOMERSTUDIO'?'STUDIO':'EXCEL'):'';
 if(loadedMode&&loadedMode!==mode)$('reset').click();
 $('excelSourcePanel').hidden=mode!=='EXCEL';
 $('studioSourcePanel').hidden=mode!=='STUDIO';
 if(mode==='STUDIO')refreshStudioControls().catch(err=>{$('studioSourceStatus').className='status error';$('studioSourceStatus').textContent=err.message||String(err)});
}
function bridge(){const b=window.v95RoutePlannerBridge;if(!b)throw new Error('Bridge data Trafik Kiriman belum tersedia. Muat ulang CustomerStudio V95.');return b}
async function refreshStudioControls(){
 const b=bridge();
 if(typeof db==='undefined'||!db){$('studioDepotSelect').innerHTML='<option value="">Buka database CustomerStudio terlebih dahulu</option>';$('studioPlanSelect').innerHTML='<option value="">Database belum dibuka</option>';return;}
 const oldDepo=$('studioDepotSelect').value;
 const depots=b.getDepots();
 $('studioDepotSelect').innerHTML='<option value="">Pilih depo</option>'+depots.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
 if(depots.includes(oldDepo))$('studioDepotSelect').value=oldDepo;
 else if(depots.includes('2612-CLC'))$('studioDepotSelect').value='2612-CLC';
 else if(depots.length)$('studioDepotSelect').value=depots[0];
 await refreshStudioPlans();
}
async function refreshStudioPlans(){
 const depo=$('studioDepotSelect').value,el=$('studioPlanSelect'),old=el.value;
 if(!depo){el.innerHTML='<option value="">Pilih depo terlebih dahulu</option>';return;}
 const plans=bridge().getPlans(depo)||[];
 el.innerHTML='<option value="">Pilih simulasi Trafik</option>'+plans.map(p=>`<option value="${esc(p.id)}">${esc(p.plan_name||'Simulasi')} · ${esc(p.period_label||'')} · ${Number(p.item_count||0).toLocaleString('id-ID')} jadwal</option>`).join('');
 if(plans.some(p=>p.id===old))el.value=old;
 else if(plans.length)el.value=plans[0].id;
 if(!plans.length){el.innerHTML='<option value="">Belum ada simulasi tersimpan untuk depo ini</option>';}
}
function gpsForWorkbook(c){
 const parsed=parseGps(c.gps||'');if(parsed)return `${parsed.lat<0?'S':'N'}${Math.abs(parsed.lat)} ${parsed.lon<0?'W':'E'}${Math.abs(parsed.lon)}`;
 const lat=Number(c.gpsLat),lon=Number(c.gpsLon);
 if(Number.isFinite(lat)&&Number.isFinite(lon))return `${lat<0?'S':'N'}${Math.abs(lat)} ${lon<0?'W':'E'}${Math.abs(lon)}`;
 return '';
}
function makeTrafficAoa(items,aspMeta){
 const out=[];
 const meta=new Map((aspMeta||[]).map(x=>[String(x.asp_code||''),x]));
 for(const week of ['1-3','2-4']){
  out.push([week==='1-3'?'PEKAN 1':'PEKAN 2']);out.push([]);
  out.push(['NAMA ASP','NOPOL','TIM','JENIS KENDARAAN','SENIN','','','SELASA','','','RABU','','','KAMIS','','','JUMAT','','','SABTU','','']);out.push([]);
  const selected=(items||[]).filter(x=>String(x.week_code||'').replace(/\s/g,'')===week&&String(x.asp_code||'').trim());
  const byAsp=new Map();
  for(const x of selected){const key=String(x.asp_code);if(!byAsp.has(key))byAsp.set(key,[]);byAsp.get(key).push(x);}
  for(const [aspCode,list] of byAsp){
   const m=meta.get(aspCode)||{},aspLabel=aspPersonName(m.asp_name)||aspPersonName(aspCode);
   const days=[[],[],[],[],[],[]];
   for(const x of list){const n=Number(x.route_no);if(n>=1&&n<=6)days[n-1].push(x);}
   days.forEach(a=>a.sort((x,y)=>Number(y.customer_count||0)-Number(x.customer_count||0)||String(x.da_code||'').localeCompare(String(y.da_code||''))));
   const count=Math.max(1,...days.map(a=>a.length));
   for(let i=0;i<count;i++){
    const row=Array(22).fill('');
    if(i===0){row[0]=aspLabel;row[1]=m.nopol||'';row[2]=list.find(x=>x.team_list)?.team_list||'';row[3]=m.vehicle_type||'';}
    for(let d=0;d<6;d++){
     const x=days[d][i];if(!x)continue;
     const col=DAY_COLS[d][1];row[col]=x.da_code||'';row[col+2]=`${x.route_no}.${week}`;
    }
    out.push(row);
   }
  }
  out.push([]);
 }
 return out;
}
function makeKmBbmAoa(data){
 const width=29,blank=()=>Array(width).fill('');
 const out=[['ASIS'],['TOBE']];
 const weekBand=blank();weekBand[5]='1-3';weekBand[17]='2-4';out.push(weekBand);
 const header=blank();['DEPO','NOPOL','ASP','JENIS KENDARAAN','TIM'].forEach((v,i)=>header[i]=v);header[5]='1-3';header[17]='2-4';out.push(header);
 const day=blank(),sub=blank();
 for(let w=0;w<2;w++)for(let d=0;d<6;d++){const col=5+w*12+d*2;day[col]=DAY_COLS[d][0];sub[col]='KM PP';sub[col+1]='BBM';}
 out.push(day,sub);
 const metas=new Map((data.trafficAspMeta||[]).map(x=>[String(x.asp_code||''),x]));
 for(const x of data.trafficItems||[]){if(x.asp_code&&!metas.has(String(x.asp_code)))metas.set(String(x.asp_code),{asp_code:x.asp_code,asp_name:x.asp_code,depo:data.depo,nopol:'',vehicle_type:'',display_order:999999});}
 for(const [code,m] of metas){const row=blank();row[0]=m.depo||data.depo;row[1]=m.nopol||'';row[2]=aspPersonName(m.asp_name)||aspPersonName(code);row[3]=m.vehicle_type||'';row[4]='';out.push(row);}
 const ws=RPXLSX.utils.aoa_to_sheet(out);ws['!cols']=[{wch:14},{wch:16},{wch:28},{wch:18},{wch:14},...Array.from({length:24},()=>({wch:11}))];return ws;
}
function makeStudioWorkbook(data){
 const wb=RPXLSX.utils.book_new();
 const customerHeader=['Customer','Nama Customer','Alamat','Kecamatan','Kelurahan','LK','NUK','R','P','Kd DA','DA','DEPO','AREA','TEAM','URUT','Titik GPS','HB','No. Identitas','Status Customer','Tipe Rute','DIV'];
 const customerAoa=[customerHeader,...data.customerRows.map(c=>[c.code,c.name,c.address,c.kecamatan,c.kelurahan,c.lk,c.nuk,c.route,c.week,c.sales,c.daName,c.depo,c.area,c.team,c.urut||'',gpsForWorkbook(c),c.hb||'',c.noIdentitas||'',c.statusCustomer||'',c.tipeRute||'',c.divisi||''])];
 RPXLSX.utils.book_append_sheet(wb,RPXLSX.utils.aoa_to_sheet(customerAoa),'Customer Aktif');
 const areaAoa=[['ASP','Nama ASP','NOPOL','JENIS KENDARAAN','DEPO','Kecamatan','KODE KECAMATAN','PODES','KINE','KM']];
 for(const a of data.areaRows||[])areaAoa.push([a.asp_code,a.asp_name,a.nopol,a.vehicle_type,a.depo,a.district_label,a.district_key,a.podes,a.kine,a.distance_km]);
 const wsArea=RPXLSX.utils.aoa_to_sheet(areaAoa);wsArea['!cols']=[{wch:12},{wch:22},{wch:16},{wch:18},{wch:14},{wch:26},{wch:22},{wch:14},{wch:18},{wch:10}];RPXLSX.utils.book_append_sheet(wb,wsArea,'AREA ASP');
 const wsTraffic=RPXLSX.utils.aoa_to_sheet(makeTrafficAoa(data.trafficItems,data.trafficAspMeta));
 wsTraffic['!cols']=[{wch:24},{wch:16},{wch:20},{wch:18},...Array.from({length:18},()=>({wch:16}))];RPXLSX.utils.book_append_sheet(wb,wsTraffic,'TRAFIK');
 RPXLSX.utils.book_append_sheet(wb,makeKmBbmAoa(data),'KM BBM');
 return wb;
}
async function loadFromCustomerStudio(){
 try{
  if(typeof db==='undefined'||!db)throw new Error('Database CustomerStudio belum dibuka. Buka database terlebih dahulu.');
  const depo=$('studioDepotSelect').value,planId=$('studioPlanSelect').value,dbllSource=$('studioDbllSource').value;
  if(!depo)throw new Error('Pilih depo sumber.');if(!planId)throw new Error('Pilih simulasi Trafik tersimpan.');
  const trafficScenario=dbllSource==='TRAFFIC_TOBE'?'TOBE':$('studioTrafficSource').value;
  if(dbllSource==='TRAFFIC_TOBE')$('studioTrafficSource').value='TOBE';
  $('loadStudioSource').disabled=true;$('studioSourceStatus').className='status';$('studioSourceStatus').textContent='Mengambil DB LL dan menerapkan hasil switch Trafik TOBE dari simulasi tersimpan…';
  const data=await bridge().getData({depo,planId,dbllSource,areaScenario:$('studioAreaSource').value,trafficScenario});
  if(!data.customerRows?.length)throw new Error('DB LL tidak menghasilkan customer aktif yang memenuhi filter Divisi AB2/AB3/AB4/SPC BB/HGT, HP 1–6, dan koordinat.');
  if(!data.trafficItems?.length)throw new Error('Skenario Trafik tidak memiliki jadwal DA/Rute/Pekan.');
  await ensureRoutePlannerXlsxStyle();
  workbook=makeStudioWorkbook(data);loadCustomers();parseTraffic();
  sourceMetadata={method:'CUSTOMERSTUDIO',label:'CustomerStudio V95',depo,dbllSource:data.dbllSourceLabel||data.dbllSource,areaScenario:data.areaScenario,trafficScenario:data.trafficScenario,planName:data.plan.plan_name||data.plan.id,period:data.plan.period_label||''};
  $('sheetInfo').className='status ok';$('sheetInfo').textContent=`CustomerStudio ${depo} · DB LL ${data.dbllSourceLabel||data.dbllSource} · Area ASP ${data.areaScenario} · Trafik ${data.trafficScenario} · ${customerRows.length.toLocaleString('id-ID')} customer GPS valid.`;
  const pairSet=new Set(data.trafficItems.map(x=>[daKey(x.da_code),weekKey(x.week_code)].join('|')));
  const matched=customerRows.filter(x=>pairSet.has([daKey(x.sales),weekKey(x.week)].join('|'))).length;
  const missing=Math.max(0,customerRows.length-matched);
  $('studioSourceStatus').className=missing?'status':'status ok';
  const trafficTobeInfo=dbllSource==='TRAFFIC_TOBE'?` ${Number(data.counts.trafficShiftRows||0).toLocaleString('id-ID')} customer memakai perubahan DA/R/P dari switch Trafik TOBE.`:'';
  $('studioSourceStatus').textContent=`Data diambil: ${data.counts.dbllRows.toLocaleString('id-ID')} baris DB LL, ${data.counts.areaRows.toLocaleString('id-ID')} baris Area ASP, ${data.counts.trafficRows.toLocaleString('id-ID')} jadwal Trafik. ${matched.toLocaleString('id-ID')} customer cocok dengan pasangan DA + Pekan; ${missing.toLocaleString('id-ID')} belum ada pada jadwal ASP terpilih.${trafficTobeInfo}${data.counts.changeConflicts?` ${data.counts.changeConflicts} konflik pencocokan switch perlu diperiksa.`:''}`;
  refreshAspOptions();updateSchedule();
  status(`Sumber CustomerStudio siap · ${depo} · ${data.dbllSourceLabel||data.dbllSource} · Trafik ASP ${data.trafficScenario}.`,missing?'':'ok');
 }catch(err){$('studioSourceStatus').className='status error';$('studioSourceStatus').textContent=err.message||String(err);status(err.message||String(err),'error');}
 finally{$('loadStudioSource').disabled=false;}
}
function syncStudioDbllSourceControls(){
 const useTrafficTobe=$('studioDbllSource')?.value==='TRAFFIC_TOBE';
 const traffic=$('studioTrafficSource');
 if(traffic){if(useTrafficTobe)traffic.value='TOBE';traffic.disabled=useTrafficTobe;}
}
$('methodSelect').addEventListener('change',setMethodView);
$('studioDepotSelect').addEventListener('change',()=>refreshStudioPlans().catch(err=>{$('studioSourceStatus').className='status error';$('studioSourceStatus').textContent=err.message||String(err)}));
$('studioDbllSource').addEventListener('change',()=>{
 syncStudioDbllSourceControls();
 $('studioSourceStatus').className='status';
 $('studioSourceStatus').textContent=$('studioDbllSource').value==='TRAFFIC_TOBE'
  ?'Sumber ini memakai DB LL setelah switch manual/otomatis. Skenario Trafik dikunci ke TOBE.'
  :'Pilih sumber DB LL, Area ASP, skenario Trafik, dan simulasi.';
});
$('loadStudioSource').addEventListener('click',loadFromCustomerStudio);
syncStudioDbllSourceControls();
setMethodView();

function sheetRows(name){return RPXLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:'',raw:true})}
function headerMap(header){let m={};header.forEach((v,i)=>{let k=norm(v);if(k)m[k]=i});return m}
function cell(row,map,names){for(const n of names){const i=map[norm(n)];if(i!==undefined)return row[i]}return ''}
function parseGps(v){
 const str=clean(v).toUpperCase();if(!str)return null;
 const m=str.match(/([NS])\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]*\s*([EW])\s*(-?\d+(?:[.,]\d+)?)/);
 if(m){let lat=num(m[2]),lon=num(m[4]);if(m[1]==='S')lat=-Math.abs(lat);if(m[1]==='N')lat=Math.abs(lat);if(m[3]==='W')lon=-Math.abs(lon);if(m[3]==='E')lon=Math.abs(lon);return {lat,lon}}
 const parts=str.match(/-?\d+(?:[.,]\d+)?/g);if(parts&&parts.length>=2)return {lat:num(parts[0]),lon:num(parts[1])};return null;
}
function refreshDAOptions(preferred=''){
 const el=$('daSelect');if(!el)return;
 const old=preferred||el.value||'',grouped=new Map();
 for(const c of customerRows){const code=clean(c.sales);if(!code)continue;if(!grouped.has(code))grouped.set(code,{code,name:clean(c.daName),count:0,routes:new Set(),weeks:new Set()});const g=grouped.get(code);g.count++;if(!g.name&&clean(c.daName))g.name=clean(c.daName);if(clean(c.route))g.routes.add(clean(c.route));if(clean(c.week))g.weeks.add(weekKey(c.week));}
 const list=[...grouped.values()]; // preserve urutan sumber DB LL / Master Sales
 el.innerHTML='<option value="">Pilih DA dari DB LL</option>'+list.map(x=>{const suffix=[x.name,x.count.toLocaleString('id-ID')+' customer',x.routes.size+' rute',x.weeks.size+' pekan'].filter(Boolean).join(' · ');return `<option value="${esc(x.code)}">${esc(x.code)}${suffix?' — '+esc(suffix):''}</option>`;}).join('');
 el.disabled=!list.length;if(list.some(x=>x.code===old))el.value=old;
 updateDASelectionInfo();
}
function updateDASelectionInfo(){
 const el=$('daSelect'),info=$('daSelectInfo'),btn=$('optimizeDASelected');if(!el)return;const code=el.value;
 if(!code){if(info)info.textContent=customerRows.length?`${new Set(customerRows.map(c=>clean(c.sales)).filter(Boolean)).size.toLocaleString('id-ID')} DA tersedia dari sumber DB LL. Pilih satu DA untuk mengoptimasi seluruh rute/pekan miliknya.`:'Daftar DA akan diambil dari sumber DB LL setelah data dimuat.';if(btn)btn.disabled=true;return;}
 const rows=customerRows.filter(c=>daKey(c.sales)===daKey(code)),groups=new Set(rows.map(c=>[weekKey(c.week),clean(c.route),clean(c.depo)].join('|')));
 if(info)info.textContent=`DA ${code}: ${rows.length.toLocaleString('id-ID')} customer GPS valid dalam ${groups.size.toLocaleString('id-ID')} kombinasi Rute/Pekan. Optimasi DA terpilih tidak memerlukan pilihan ASP.`;if(btn)btn.disabled=!rows.length;
}
function loadCustomers(){
 const rows=sheetRows('Customer Aktif');if(!rows.length)throw new Error('Sheet Customer Aktif kosong.');
 const hm=headerMap(rows[0]),required=['Customer','Kd DA','R','P','Titik GPS'];
 const missing=required.filter(k=>hm[norm(k)]===undefined);if(missing.length)throw new Error('Kolom Customer Aktif tidak ditemukan: '+missing.join(', '));
 customerRows=[];
 for(let i=1;i<rows.length;i++){
  const r=rows[i],gps=parseGps(cell(r,hm,['Titik GPS'])),code=clean(cell(r,hm,['Customer']));
  if(!code||!gps||!Number.isFinite(gps.lat)||!Number.isFinite(gps.lon)||Math.abs(gps.lat)>90||Math.abs(gps.lon)>180)continue;
  const customer={code,name:clean(cell(r,hm,['Nama Customer'])),address:clean(cell(r,hm,['Alamat'])),kecamatan:clean(cell(r,hm,['Kecamatan'])),kelurahan:clean(cell(r,hm,['Kelurahan'])),route:clean(cell(r,hm,['R'])),sales:clean(cell(r,hm,['Kd DA'])),daName:clean(cell(r,hm,['DA'])),depo:clean(cell(r,hm,['DEPO'])),lat:gps.lat,lon:gps.lon};
  const nukRules=window.CDS_V95_ROUTE_PLANNER_NUK_RULES;
  if(!nukRules?.expandWeekGroups)throw new Error('Aturan pembagian pekan NUK belum termuat. Muat ulang aplikasi terbaru.');
  // Pekan 1-2-3-4 represents two independent visits, not one shared visit number.
  for(const visitWeek of nukRules.expandWeekGroups(cell(r,hm,['P'])))customerRows.push({...customer,week:visitWeek});
 }
 refreshDAOptions();
}
function parseTraffic(){
 const rows=sheetRows('TRAFIK');trafficBlocks=[];
 for(let i=0;i<rows.length;i++){
  const title=clean(rows[i]?.[0]).toUpperCase();if(!/^PEKAN\s*[12]/.test(title))continue;
  const week=title.includes('2')?'2-4':'1-3';let headerRow=-1;
  for(let j=i+1;j<Math.min(i+5,rows.length);j++){if(clean(rows[j]?.[0]).toUpperCase()==='NAMA ASP'){headerRow=j;break}}
  if(headerRow<0)continue;
  let end=rows.length;for(let j=headerRow+1;j<rows.length;j++){if(/^PEKAN\s*[12]/i.test(clean(rows[j]?.[0]))){end=j;break}}
  const entries=[];let lastAsp='',lastNopol='',lastVehicle='',lastTeam='';
  for(let r=headerRow+2;r<end;r++){
   const row=rows[r]||[];if(clean(row[0]))lastAsp=aspPersonName(row[0]);if(clean(row[1]))lastNopol=clean(row[1]);if(clean(row[3]))lastVehicle=clean(row[3]);if(clean(row[2]))lastTeam=clean(row[2]);
   if(!lastAsp)continue;
   for(const [day,col] of DAY_COLS){
    const da=clean(row[col]),routeText=clean(row[col+2]);if(!da||!routeText)continue;
    const mt=routeText.match(/^(\d+)\s*\.\s*(\d+\s*-\s*\d+)$/);if(!mt)continue;
    entries.push({asp:lastAsp,nopol:lastNopol,vehicle:lastVehicle,team:lastTeam,day,da,route:mt[1],week:weekKey(mt[2])});
   }
  }
  trafficBlocks.push({week,entries});
 }
 if(!trafficBlocks.length)throw new Error('Tidak menemukan blok PEKAN 1/PEKAN 2 dengan susunan tabel Trafik yang dikenali.');
}
function refreshAspOptions(){
 const names=[...new Set(trafficBlocks.flatMap(b=>b.entries.map(e=>e.asp)))].sort((a,b)=>a.localeCompare(b,'id'));
 $('aspSelect').innerHTML='<option value="">Pilih ASP</option>'+names.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
 $('aspSelect').disabled=false;$('daySelect').disabled=false;$('weekSelect').disabled=false;
}
function uniqueByCode(rows){const m=new Map();for(const c of rows){if(!m.has(c.code)){m.set(c.code,{...c,sourceDAs:[c.sales].filter(Boolean),sourceRoutes:[`${c.route}/${c.week}`]});}else{const old=m.get(c.code);if(c.sales&&!old.sourceDAs.includes(c.sales))old.sourceDAs.push(c.sales);const sr=`${c.route}/${c.week}`;if(!old.sourceRoutes.includes(sr))old.sourceRoutes.push(sr);}}return [...m.values()]}
function getSchedule(asp=$('aspSelect').value,day=$('daySelect').value,week=$('weekSelect').value){
 if(!asp)return {entries:[],stops:[]};
 const entries=trafficBlocks.flatMap(b=>b.entries).filter(e=>e.asp===asp&&(day==='ALL'||e.day===day)&&(week==='ALL'||e.week===week));
 // Trafik hanya menjadi daftar DA yang dinaikkan ke kendaraan ASP. Hari pada jadwal menentukan satu rute DB LL (Senin=1 sampai Sabtu=6). Route/HP customer
 // tetap diambil dari customerRows (DB LL), bukan dari kolom route_no pada Trafik.
 const pairMap=new Map();
 for(const e of entries){const key=[e.da,e.week,e.day,e.nopol].join('|');if(!pairMap.has(key))pairMap.set(key,e);}
 const uniquePairs=[...pairMap.values()],stops=[];
 const enriched=uniquePairs.map(e=>{
  const targetRoute=routeForDay(e.day);
  const allDaWeek=customerRows.filter(c=>sameDaWeek(c,e));
  const matches=allDaWeek.filter(c=>sameDaWeekDayRoute(c,e));
  const dbRoutes=[...new Set(matches.map(c=>String(c.route||'').trim()).filter(Boolean))].sort((a,b)=>Number(a)-Number(b));
  const availableRoutes=[...new Set(allDaWeek.map(c=>String(c.route||'').trim()).filter(Boolean))].sort((a,b)=>Number(a)-Number(b));
  for(const c of matches)stops.push({...c,trafficRoute:c.route,asp:e.asp,nopol:e.nopol,vehicle:e.vehicle});
  return {...e,targetRoute,dbRoutes,availableRoutes,dbCustomerCount:matches.length};
 });
 return {entries:enriched,stops:uniqueByCode(stops)};
}
function updateSchedule(){
 const {entries,stops}=getSchedule();activeStops=stops;
 if(!$('aspSelect').value){
  const daCount=new Set(customerRows.map(c=>clean(c.sales)).filter(Boolean)).size;
  $('daPreview').innerHTML=customerRows.length?`Sumber DB LL memuat <b>${customerRows.length.toLocaleString('id-ID')} customer GPS valid</b> dari <b>${daCount.toLocaleString('id-ID')} DA</b>. Pilih ASP untuk melihat jadwal kendaraan; satu hari hanya mengambil satu rute DB LL (Senin=1 sampai Sabtu=6). Atau pilih DA pada bagian optimasi untuk menjalankan optimasi DA secara mandiri.`:'Belum ada data DB LL. Ambil data atau import workbook terlebih dahulu.';
  $('count').value=0;$('sStops').textContent='0';$('sRoute').textContent='—';
  status(customerRows.length?'DB LL siap. Pilihan DA tersedia tanpa perlu memilih ASP.':'Belum ada sumber customer DB LL.','');return;
 }
 $('daPreview').innerHTML=entries.length?entries.map(e=>{
  const routeLabel=e.targetRoute?`Rute DB LL ${esc(e.targetRoute)}`:'Rute harian tidak dikenali';
  const matchLabel=e.dbCustomerCount?`${e.dbCustomerCount.toLocaleString('id-ID')} customer`:`tidak ada customer pada Rute ${esc(e.targetRoute||'—')}`;
  return `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid #e5eaf0"><b>DA ${esc(e.da)}</b><span>${routeLabel} · Pekan ${esc(e.week)} · ${matchLabel}</span></div>`;
 }).join(''):'Tidak ada DA yang dijadwalkan untuk ASP, hari, dan pekan ini.';
 $('count').value=stops.length;$('sStops').textContent=stops.length;$('sRoute').textContent=aspLabel();
 if(entries.length&&!stops.length)status('DA ditemukan pada Trafik, tetapi tidak ada customer DB LL yang cocok untuk rute harian yang dipilih. Senin=R1, Selasa=R2, Rabu=R3, Kamis=R4, Jumat=R5, Sabtu=R6.','error');
 else if(entries.length)status(`${entries.length} pasangan DA/pekan diperiksa pada rute harian masing-masing; ${stops.length} customer unik pada rute yang sesuai berhasil ditemukan.`,'ok');
 else status('Tidak ada penugasan DA pada kombinasi ASP/hari/pekan ini.','');
}
function aspLabel(){const d=$('daySelect').selectedOptions[0]?.textContent||$('daySelect').value,w=$('weekSelect').selectedOptions[0]?.textContent||$('weekSelect').value;return $('aspSelect').value?`${$('aspSelect').value} · ${d} · ${w}`:'—'}
$('aspSelect').addEventListener('change',updateSchedule);$('daySelect').addEventListener('change',updateSchedule);$('weekSelect').addEventListener('change',updateSchedule);
$('daSelect').addEventListener('change',updateDASelectionInfo);
$('file').addEventListener('change',async e=>{
 const f=e.target.files[0];if(!f)return;
 await ensureRoutePlannerXlsxStyle();
 try{
  workbook=RPXLSX.read(await f.arrayBuffer(),{type:'array'});
  const required=['Customer Aktif','AREA ASP','TRAFIK','KM BBM'],missing=required.filter(n=>!workbook.SheetNames.includes(n));
  if(missing.length)throw new Error('Sheet wajib tidak ditemukan: '+missing.join(', '));
  loadCustomers();parseTraffic();
  $('sheetInfo').className='status ok';$('sheetInfo').textContent=`Workbook ${f.name} berhasil dibaca · ${customerRows.length.toLocaleString('id-ID')} customer GPS valid · Trafik dan KM BBM terdeteksi.`;
  refreshAspOptions();updateSchedule();
 }catch(err){$('sheetInfo').className='status error';$('sheetInfo').textContent='Gagal membaca workbook: '+err.message;status(err.message,'error')}
});
function clearMap(){markers.forEach(m=>map.removeLayer(m));markers=[];if(routeLayer){map.removeLayer(routeLayer);routeLayer=null}}
function fmtKm(m){return (m/1000).toFixed(2)+' km'}function fmtTime(s){let mins=Math.round(s/60);return mins>=60?`${Math.floor(mins/60)} jam ${mins%60} mnt`:`${mins} mnt`}
function depotFor(depoCode){
 const d=depotMaster.find(x=>norm(x.code)===norm(depoCode));
 if(d)return d;
 if(norm($('depotCode').value)===norm(depoCode)){
  const lat=num($('depotLat').value),lon=num($('depotLon').value);
  if(Number.isFinite(lat)&&Number.isFinite(lon))return {code:depoCode,name:$('depotName').value||depoCode,lat,lon};
 }
 return null;
}
function makeDATasks(onlyDa=''){
 const groups=new Map();
 for(const c of customerRows){
  if(!c.sales||!c.route||!c.week)continue;
  if(onlyDa&&daKey(c.sales)!==daKey(onlyDa))continue;
  const key=[c.sales,c.route,c.week,c.depo].join('|');
  if(!groups.has(key))groups.set(key,{type:'DA',da:c.sales,route:c.route,week:c.week,depo:c.depo,stops:[]});
  groups.get(key).stops.push(c);
 }
 return [...groups.values()].map(t=>({...t,stops:uniqueByCode(t.stops)})).filter(t=>t.stops.length);
}
function makeASPTasks(){
 const tasks=[];
 for(const block of trafficBlocks){
  const keys=new Map();
  for(const e of block.entries){
   const key=[e.asp,e.day,e.week,e.nopol].join('|');
   if(!keys.has(key))keys.set(key,{type:'ASP',asp:aspPersonName(e.asp),day:e.day,week:e.week,nopol:e.nopol,vehicle:e.vehicle,team:e.team,entries:[],stops:[]});
   keys.get(key).entries.push(e);
  }
  for(const t of keys.values()){
   // DA comes from the ASP schedule, while the customer's R/HP and week
   // always come from the selected DB LL source, never from Traffic route_no.
   for(const e of t.entries)for(const c of customerRows)if(sameDaWeekDayRoute(c,e))t.stops.push({...c,trafficRoute:c.route,trafficDA:e.da,asp:t.asp,nopol:t.nopol,vehicle:t.vehicle});
   t.stops=uniqueByCode(t.stops);
   if(t.stops.length)tasks.push(t);
  }
 }
 return tasks;
}
function wait(ms){return new Promise(r=>setTimeout(r,ms))}
async function routeTask(task){
 const depoCodes=[...new Set(task.stops.map(s=>s.depo).filter(Boolean))];
 if(!task.depo&&depoCodes.length>1)throw new Error('Customer rute ini berasal dari lebih dari satu depo: '+depoCodes.join(', '));
 const depoCode=task.depo || depoCodes[0] || '',depot=depotFor(depoCode);
 if(!depot)throw new Error(`Koordinat depo ${depoCode||'(tidak diketahui)'} belum diisi`);
 if(!task.stops.length)throw new Error('Tidak ada customer berkoordinat GPS');
 const depotPoint={...depot,code:'DEPO',name:depot.name||'Depo',depo:depoCode,isDepot:true};
 if(task.stops.length<=98){
  const pts=[depotPoint,...task.stops],coords=pts.map(p=>`${p.lon},${p.lat}`).join(';');
  const url=`https://router.project-osrm.org/trip/v1/driving/${coords}?roundtrip=true&source=first&destination=last&overview=full&geometries=geojson&steps=false`;
  const res=await fetch(url);if(!res.ok)throw new Error(`OSRM HTTP ${res.status}`);
  const data=await res.json();if(data.code!=='Ok'||!data.trips?.length)throw new Error(data.message||data.code||'Rute jalan tidak ditemukan');
  const trip=data.trips[0];
  const initialOrder=data.waypoints.map((w,i)=>({w,index:i}))
   .sort((a,b)=>a.w.waypoint_index-b.w.waypoint_index).map(x=>x.index);
  if(initialOrder.length!==pts.length||initialOrder.some(x=>!Number.isInteger(x)))throw new Error('Urutan waypoint tidak lengkap');

  // OSRM Trip gives an approximate TSP order. Refine it against actual
  // driving distances so nearby clusters are visited in one continuous sweep.
  if(!window.CDS_V95_ROUTE_ORDER?.optimizeRouteOrder)
   throw new Error('Modul optimasi urutan jalan belum termuat. Muat ulang aplikasi terbaru.');
  const tableUrl='https://router.project-osrm.org/table/v1/driving/'+coords+'?annotations=distance';
  const tableRes=await fetch(tableUrl);
  if(!tableRes.ok)throw new Error('OSRM Table HTTP '+tableRes.status);
  const tableData=await tableRes.json();
  if(tableData.code!=='Ok'||!Array.isArray(tableData.distances)||
     tableData.distances.length!==pts.length||
     tableData.distances.some(row=>!Array.isArray(row)||row.length!==pts.length))
   throw new Error(tableData.message||'Matriks jarak jalan OSRM tidak lengkap');

  const optimized=window.CDS_V95_ROUTE_ORDER.optimizeRouteOrder(tableData.distances,initialOrder,{fixedFirstStop:true,fixedNearestNext:true});
  const ordered=optimized.order.map(index=>pts[index]);
  if(ordered.length!==pts.length||ordered[0]!==depotPoint||ordered.some(x=>!x))
   throw new Error('Urutan kunjungan hasil optimasi tidak lengkap');

  // Ask OSRM for road geometry and real legs in the refined, fixed stop order.
  // The depot is repeated as the final waypoint so the return leg is explicit.
  const finalPts=[...ordered,depotPoint];
  const finalCoords=finalPts.map(p=>String(p.lon)+','+String(p.lat)).join(';');
  const routeUrl='https://router.project-osrm.org/route/v1/driving/'+finalCoords+'?overview=full&geometries=geojson&steps=false&continue_straight=false';
  const routeRes=await fetch(routeUrl);
  if(!routeRes.ok)throw new Error('OSRM Route HTTP '+routeRes.status);
  const routeData=await routeRes.json();
  if(routeData.code!=='Ok'||!routeData.routes?.length)
   throw new Error(routeData.message||routeData.code||'Jalur jalan untuk urutan hasil optimasi tidak ditemukan');
  const finalRoute=routeData.routes[0];
  if(!Array.isArray(finalRoute.legs)||finalRoute.legs.length!==ordered.length)
   throw new Error('Segmen perjalanan hasil optimasi tidak lengkap');
  return {
   ...task,depo:depoCode,depot,order:ordered,
   trip:{distance:finalRoute.distance,duration:finalRoute.duration,geometry:finalRoute.geometry},
   legs:finalRoute.legs,distance:finalRoute.distance,duration:finalRoute.duration,
   routeOptimization:{initialRoadDistance:optimized.beforeDistance,optimizedRoadDistance:optimized.distance,
    improvement:optimized.improvement}
  };
  }
 // Rute besar dipecah menjadi segmen berantai. Titik akhir segmen menjadi titik awal berikutnya.
 const remaining=[...task.stops],order=[depotPoint],legs=[],geometries=[];let current=depotPoint,totalDistance=0,totalDuration=0;
 const crow=(a,b)=>{const rad=x=>x*Math.PI/180,R=6371000,dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon),q=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(q))};
 while(remaining.length){
  const batch=[...remaining].sort((a,b)=>crow(current,a)-crow(current,b)).slice(0,98);
  const endpoint=[...batch].sort((a,b)=>crow(current,b)-crow(current,a))[0];
  const middle=batch.filter(x=>x!==endpoint),pts=[current,...middle,endpoint],coords=pts.map(x=>`${x.lon},${x.lat}`).join(';');
  const url=`https://router.project-osrm.org/trip/v1/driving/${coords}?roundtrip=false&source=first&destination=last&overview=full&geometries=geojson&steps=false`;
  const res=await fetch(url);if(!res.ok)throw new Error(`OSRM HTTP ${res.status}`);
  const data=await res.json();if(data.code!=='Ok'||!data.trips?.length)throw new Error(data.message||data.code||'Rute segmen tidak ditemukan');
  const trip=data.trips[0],segmentOrder=data.waypoints.map((w,i)=>({w,p:pts[i]})).sort((a,b)=>a.w.waypoint_index-b.w.waypoint_index).map(x=>x.p);
  if(segmentOrder.length!==pts.length||segmentOrder.some(x=>!x))throw new Error('Urutan waypoint segmen tidak lengkap');
  order.push(...segmentOrder.slice(1));legs.push(...(trip.legs||[]));geometries.push(trip.geometry.coordinates);totalDistance+=trip.distance;totalDuration+=trip.duration;
  const used=new Set(batch.map(x=>x.code));for(let i=remaining.length-1;i>=0;i--)if(used.has(remaining[i].code))remaining.splice(i,1);
  current=segmentOrder[segmentOrder.length-1];await wait(250);
 }
 const backUrl=`https://router.project-osrm.org/route/v1/driving/${current.lon},${current.lat};${depot.lon},${depot.lat}?overview=full&geometries=geojson&steps=false`;
 const backRes=await fetch(backUrl);if(!backRes.ok)throw new Error(`OSRM HTTP ${backRes.status} saat kembali ke depo`);
 const backData=await backRes.json();if(backData.code!=='Ok'||!backData.routes?.length)throw new Error(backData.message||'Jalur kembali ke depo tidak ditemukan');
 const back=backData.routes[0];legs.push({distance:back.distance,duration:back.duration});geometries.push(back.geometry.coordinates);totalDistance+=back.distance;totalDuration+=back.duration;
 const trip={distance:totalDistance,duration:totalDuration,geometry:{type:'MultiLineString',coordinates:geometries}};
 return {...task,depo:depoCode,depot,order,trip,legs,distance:totalDistance,duration:totalDuration,chunked:true};
}
function renderTaskResult(result){
 $('openGoogleMaps').disabled=false;
 clearMap();const {trip,order,legs}=result;
 scheduleRouteMapLayout(false);
 routeLayer=L.geoJSON(trip.geometry,{style:{color:'#2563eb',weight:5,opacity:.85}}).addTo(map);
 const bounds=[];
 order.forEach((p,i)=>{const ll=[p.lat,p.lon];bounds.push(ll);const isD=i===0;const icon=L.divIcon({className:'',html:`<div style="width:28px;height:28px;border-radius:50%;background:${isD?'#15803d':'#1d4ed8'};border:2px solid white;color:white;font-weight:bold;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 5px #0006">${isD?'D':i}</div>`,iconSize:[28,28],iconAnchor:[14,14]});markers.push(L.marker(ll,{icon}).bindPopup(`<b>${isD?'DEPO':`Kunjungan ${i}`}</b><br>${esc(p.code)} · ${esc(p.name)}<br>DA ${esc(p.sales||'—')} · Rute ${esc(p.route||'—')}<br>${p.lat}, ${p.lon}`).addTo(map))});
 if(bounds.length)scheduleRouteMapLayout(true);
 optimizedRows=order.map((p,i)=>({...p,distance:i>0?(legs[i-1]?.distance||0):0,duration:i>0?(legs[i-1]?.duration||0):0}));$('export').disabled=false;$('sStops').textContent=order.length-1;$('sDistance').textContent=fmtKm(trip.distance);$('sDuration').textContent=fmtTime(trip.duration);
 $('sRoute').textContent=result.type==='ASP'?`${result.asp} · ${result.day} · ${result.week}`:`DA ${result.da} · R${result.route} · ${result.week}`;
 let body='';for(let i=0;i<order.length;i++){const p=order[i],leg=i>0?legs[i-1]:null;body+=`<tr><td><span class="num">${i===0?'D':i}</span></td><td><b>${esc(p.code)}</b></td><td>${esc(p.name||p.name)}</td><td>${esc(p.sales||'—')}</td><td>${esc(p.route||'—')}</td><td>${leg?fmtKm(leg.distance):'—'}</td><td>${leg?fmtTime(leg.duration):'—'}</td></tr>`}
 const returnLeg=legs[order.length-1];body+=`<tr><td>↩</td><td colspan="4">Kembali ke depo</td><td>${returnLeg?fmtKm(returnLeg.distance):'—'}</td><td>${returnLeg?fmtTime(returnLeg.duration):'—'}</td></tr><tr style="background:#f8fafc;font-weight:bold"><td colspan="5">TOTAL PERJALANAN</td><td>${fmtKm(trip.distance)}</td><td>${fmtTime(trip.duration)}</td></tr>`;
 $('results').innerHTML=body;
}
function taskLabel(t){return t.type==='ASP'?`ASP ${t.asp} · ${t.day} · ${t.week}`:`DA ${t.da} · Rute ${t.route} · Pekan ${t.week}`}
function filteredResultIndexes(){
 const typ=$('mapTypeFilter').value||'ALL',da=$('mapDaFilter').value||'',route=$('mapRouteFilter').value||'';
 return allResults.map((r,i)=>({r,i})).filter(x=>(typ==='ALL'||x.r.type===typ)&&(!da||x.r.da===da)&&(!route||String(x.r.route||'')===route)).map(x=>x.i);
}
function refreshMapFilters(preferredIndex=0){
 const type=$('mapTypeFilter'),da=$('mapDaFilter'),rt=$('mapRouteFilter');
 const oldDa=da.value,oldRoute=rt.value;
 type.disabled=da.disabled=rt.disabled=!allResults.length;
 const das=[...new Set(allResults.filter(r=>r.type==='DA').map(r=>r.da).filter(Boolean))].sort();
 da.innerHTML='<option value="">Semua DA</option>'+das.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
 if(das.includes(oldDa))da.value=oldDa;
 const routes=[...new Set(allResults.filter(r=>(type.value==='ALL'||r.type===type.value)&&(!da.value||r.da===da.value)).map(r=>r.route).filter(Boolean))].sort((a,b)=>Number(a)-Number(b));
 rt.innerHTML='<option value="">Semua rute</option>'+routes.map(x=>`<option value="${esc(x)}">Rute ${esc(x)}</option>`).join('');
 if(routes.includes(oldRoute))rt.value=oldRoute;
 const indexes=filteredResultIndexes(),el=$('resultRouteSelect');
 el.innerHTML=indexes.map(i=>{const r=allResults[i];return `<option value="${i}">${esc(taskLabel(r))} · ${r.order.length-1} toko · ${fmtKm(r.distance)}</option>`}).join('');
 el.disabled=!indexes.length;
 if(indexes.length){const chosen=indexes.includes(preferredIndex)?preferredIndex:indexes[0];el.value=String(chosen);renderTaskResult(allResults[chosen]);}
 else {clearMap();$('results').innerHTML='<tr><td colspan="7">Tidak ada hasil sesuai filter.</td></tr>';}
}
function googleMapsDirectionsUrl(result){
 const depot=result.depot;
 const origin=`${depot.lat},${depot.lon}`;
 const customers=result.order.slice(1);
 const maxWaypoints=9;
 let chosen=customers;
 if(customers.length>maxWaypoints){chosen=Array.from({length:maxWaypoints},(_,i)=>customers[Math.round(i*(customers.length-1)/(maxWaypoints-1))]);}
 const waypoints=chosen.map(p=>`${p.lat},${p.lon}`).join('|');
 return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(origin)}&travelmode=driving${waypoints?'&waypoints='+encodeURIComponent(waypoints):''}`;
}
$('openGoogleMaps').addEventListener('click',()=>{
 const i=Number($('resultRouteSelect').value),r=allResults[i];
 if(r)window.open(googleMapsDirectionsUrl(r),'_blank','noopener');
});
function populateResultRouteSelect(selectedIndex=0){refreshMapFilters(selectedIndex);}
$('resultRouteSelect').addEventListener('change',()=>{const i=Number($('resultRouteSelect').value);if(allResults[i])renderTaskResult(allResults[i]);});
['mapTypeFilter','mapDaFilter','mapRouteFilter'].forEach(id=>$(id).addEventListener('change',()=>refreshMapFilters(Number($('resultRouteSelect').value)||0)));
async function runTasks(tasks,showCurrent=true){
 allResults=[];skippedTasks=[];$('mapTypeFilter').value='ALL';$('mapDaFilter').value='';$('mapRouteFilter').value='';$('exportXlsx').disabled=true;$('optimizeAll').disabled=true;$('optimizeDA').disabled=true;$('optimizeDASelected').disabled=true;$('optimize').disabled=true;
 try{
  for(let i=0;i<tasks.length;i++){
   const t=tasks[i];status(`Optimasi ${i+1}/${tasks.length}: ${taskLabel(t)} (${t.stops.length} toko)…`);
   try{const result=await routeTask(t);allResults.push(result);if(showCurrent&&i===0)renderTaskResult(result)}
   catch(err){skippedTasks.push({task:taskLabel(t),reason:err.message})}
   if(i<tasks.length-1)await wait(350);
  }
  if(!allResults.length)throw new Error('Tidak ada rute berhasil dihitung. Periksa koordinat depo dan data GPS.');
  const aspCount=allResults.filter(x=>x.type==='ASP').length,daCount=allResults.filter(x=>x.type==='DA').length;
  $('exportXlsx').disabled=false;
  populateResultRouteSelect(0);
  status(`Selesai: ${daCount} rute DA dan ${aspCount} rute ASP berhasil. ${skippedTasks.length} rute dilewati. Pilih masing-masing hasil pada pilihan di atas peta untuk melihat jalur per DA/ASP, rute, dan pekan.`,skippedTasks.length?'':'ok');
 }catch(err){status(err.message,'error')}
 finally{$('optimizeAll').disabled=false;$('optimizeDA').disabled=false;$('optimize').disabled=false;updateDASelectionInfo();}
}
$('optimize').addEventListener('click',async()=>{
 const {entries}=getSchedule();
 if(!entries.length)return status('Tidak ada jadwal DA pada pilihan ASP/hari/pekan ini.','error');
 const groups=new Map();
 for(const e of entries){const key=[e.day,e.week,e.nopol].join('|');if(!groups.has(key))groups.set(key,{type:'ASP',asp:e.asp,day:e.day,week:e.week,nopol:e.nopol,vehicle:e.vehicle,team:e.team,entries:[],stops:[]});groups.get(key).entries.push(e);}
 const tasks=[];
 for(const t of groups.values()){
  for(const e of t.entries)for(const c of customerRows)if(sameDaWeekDayRoute(c,e))t.stops.push({...c,trafficRoute:c.route,trafficDA:e.da,asp:aspPersonName(t.asp),nopol:t.nopol,vehicle:t.vehicle});
  t.stops=uniqueByCode(t.stops);
  if(t.stops.length){const dep=[...new Set(t.stops.map(x=>x.depo).filter(Boolean))];if(dep.length===1)t.depo=dep[0];tasks.push(t);}
 }
 if(!tasks.length)return status('Tidak ada customer GPS yang cocok dengan jadwal ASP terpilih.','error');
 await runTasks(tasks,true);
});
$('optimizeDASelected').addEventListener('click',async()=>{
 if(!workbook||!customerRows.length)return status('Ambil data DB LL atau import workbook terlebih dahulu.','error');
 const da=$('daSelect').value;if(!da)return status('Pilih satu DA terlebih dahulu.','error');
 const tasks=makeDATasks(da);
 if(!tasks.length)return status(`DA ${da} tidak memiliki customer GPS valid atau Rute/Pekan yang dapat dioptimasi.`,'error');
 await runTasks(tasks,true);
});
$('optimizeDA').addEventListener('click',async()=>{
 if(!workbook)return status('Import workbook atau ambil data CustomerStudio terlebih dahulu.','error');
 const tasks=makeDATasks();
 if(!tasks.length)return status('Tidak ditemukan grup rute DA yang memiliki customer GPS.','error');
 await runTasks(tasks,true);
});
$('optimizeAll').addEventListener('click',async()=>{
 if(!workbook)return status('Import workbook terlebih dahulu.','error');
 const daTasks=makeDATasks(),aspTasks=makeASPTasks(),tasks=[...daTasks,...aspTasks];
 if(!tasks.length)return status('Tidak ditemukan grup rute DA atau ASP yang memiliki customer GPS.','error');
 await runTasks(tasks,true);
});
function writeKmBbm(results){
 const ws=workbook.Sheets['KM BBM'];
 let rows=sheetRows('KM BBM');
 const tobeIndex=rows.findIndex(row=>(row||[]).some(v=>clean(v).toUpperCase()==='TOBE'));
 if(tobeIndex<0)throw new Error('Penanda TOBE tidak ditemukan pada sheet KM BBM.');

 // 1) Kenali baris identitas ASP, lalu cari baris subheader KM PP/BBM.
 const headerRow=rows.findIndex((row,i)=>i>tobeIndex &&
  (row||[]).some(v=>norm(v)==='depo') &&
  (row||[]).some(v=>norm(v)==='nopol') &&
  (row||[]).some(v=>norm(v)==='asp') &&
  (row||[]).some(v=>norm(v).replace(/[^a-z]/g,'').includes('jeniskendaraan')));
 if(headerRow<0)throw new Error('Header KM BBM terbaru tidak dikenali. Dibutuhkan kolom DEPO, NOPOL, ASP, dan JENIS KENDARAAN.');

 const header=rows[headerRow]||[];
 const colOf=(name)=>header.findIndex(v=>norm(v)===norm(name));
 const cDepo=colOf('DEPO'),cNopol=colOf('NOPOL'),cAsp=colOf('ASP'),
       cVehicle=header.findIndex(v=>norm(v).replace(/[^a-z]/g,'').includes('jeniskendaraan')),
       cTeam=colOf('TIM');

 const subHeaderRow=rows.findIndex((row,i)=>i>headerRow && i<=headerRow+8 &&
  (row||[]).some(v=>norm(v)==='kmpp') &&
  (row||[]).some(v=>norm(v)==='bbm'));
 if(subHeaderRow<0)throw new Error('Subheader KM PP/BBM tidak ditemukan pada sheet KM BBM.');

 const dayRow=subHeaderRow-1;
 const weekNames=['1-3','2-4'];
 const dayNames=['SENIN','SELASA','RABU','KAMIS','JUMAT','SABTU'];
 const maxCols=Math.max(header.length,(rows[subHeaderRow]||[]).length);
 const weekByCol=[],dayByCol=[];
 let activeWeek='',activeDay='';
 const weekRow=rows[headerRow]||[],dayHeader=rows[dayRow]||[];
 for(let c=0;c<maxCols;c++){
  const wk=clean(weekRow[c]).replace(/\s/g,'');
  if(weekNames.includes(wk))activeWeek=wk;
  weekByCol[c]=activeWeek;

  const day=clean(dayHeader[c]).toUpperCase();
  if(dayNames.includes(day))activeDay=day;
  else if(day==='TOTAL')activeDay='';
  dayByCol[c]=activeDay;
 }
 const dayCols={};
 for(let c=0;c<maxCols;c++){
  if(norm((rows[subHeaderRow]||[])[c])!=='kmpp')continue;
  const wk=weekByCol[c],day=dayByCol[c];
  if(wk&&day)dayCols[wk+'|'+day]=c;
 }

 // Baris data dimulai SETELAH baris KM PP/BBM, bukan sesudah header identitas.
 const dataStart=subHeaderRow+1;
 const isTotalRow=row=>{
  const a=norm(row?.[cVehicle]||''),b=norm(row?.[cTeam]||'');
  return a==='total'||b==='total';
 };
 let totalRow=-1;
 for(let i=dataStart;i<rows.length;i++){
  if(isTotalRow(rows[i]||[])){totalRow=i;break;}
 }
 let dataEnd=totalRow>=0?totalRow:rows.length;

 const nameKey=v=>String(aspPersonName(v)??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
 const findTarget=r=>{
  const wanted=nameKey(r.asp);
  if(!wanted)return null;
  const matches=[];
  for(let i=dataStart;i<dataEnd;i++){
   const row=rows[i]||[];
   if(nameKey(row[cAsp])!==wanted)continue;
   let score=0;
   if(cDepo>=0&&norm(row[cDepo])===norm(r.depo))score+=4;
   if(cNopol>=0&&clean(row[cNopol])&&norm(row[cNopol])===norm(r.nopol))score+=2;
   matches.push({i,row,score});
  }
  matches.sort((a,b)=>b.score-a.score);
  return matches[0]||null;
 };

 const normalizeVehicle=v=>{
  const x=String(v||'').toUpperCase().replace(/\s+/g,'');
  if(x.includes('DOUBLE'))return 'DOUBLE';
  if(x.includes('ENGKEL'))return 'ENGKEL';
  if(x.includes('L300'))return 'L300';
  if(x.includes('MOTOR'))return 'MOTOR';
  return x;
 };
 const defaultRatio={DOUBLE:6,ENGKEL:7,L300:8,MOTOR:40};
 let savedVehicleSettings=[];
 try{savedVehicleSettings=JSON.parse(localStorage.getItem('routePlannerVehicleSettings')||'[]')||[]}catch(e){}
 const fuelRule=vehicle=>{
  const key=normalizeVehicle(vehicle);
  const saved=savedVehicleSettings.find(x=>normalizeVehicle(x.type)===key);
  if(saved){
   const ratio=Number(saved.ratio),price=Number(saved.price);
   return {ratio:ratio>0?ratio:(defaultRatio[key]||8),price:price>=0?price:6800};
  }
  return {ratio:defaultRatio[key]||8,price:6800};
 };

 let updated=0,bbmUpdated=0,notMatched=[],addedRows=0;
 const insertBlankRow=at=>{
  const range=RPXLSX.utils.decode_range(ws['!ref']||'A1:A1');
  for(let R=range.e.r;R>=at;R--){
   for(let C=range.s.c;C<=range.e.c;C++){
    const oldAddr=RPXLSX.utils.encode_cell({r:R,c:C}),newAddr=RPXLSX.utils.encode_cell({r:R+1,c:C});
    if(ws[oldAddr])ws[newAddr]={...ws[oldAddr]};else delete ws[newAddr];
   }
  }
  const sourceRow=Math.max(dataStart,at-1);
  for(let C=range.s.c;C<=range.e.c;C++){
   const src=ws[RPXLSX.utils.encode_cell({r:sourceRow,c:C})],dst=RPXLSX.utils.encode_cell({r:at,c:C});
   if(src)ws[dst]={s:src.s};else delete ws[dst];
  }
  range.e.r++;ws['!ref']=RPXLSX.utils.encode_range(range);
  rows.splice(at,0,Array(range.e.c+1).fill(''));
  if(totalRow>=at)totalRow++;
  dataEnd++;
  return at;
 };

 for(const r of results.filter(x=>x.type==='ASP')){
  const day=String(r.day||'').toUpperCase().trim();
  const weekText=String(r.week||'').replace(/[–—−]/g,'-');
  const weekMatch=weekText.match(/([12])\s*-\s*([34])/);
  const week=weekMatch?weekMatch[1]+'-'+weekMatch[2]:'';
  const col=dayCols[week+'|'+day];
  if(col===undefined){notMatched.push(`${r.asp||'(ASP kosong)'} / ${day} / ${week}: pasangan kolom KM PP tidak ditemukan`);continue;}

  let target=findTarget(r);
  if(!target){
   // Tambahkan ASP baru tepat sebelum baris TOTAL, menggunakan style baris ASP terakhir.
   const at=totalRow>=0?totalRow:dataEnd;
   const idx=insertBlankRow(at);
   const newRow=rows[idx];
   const values=[[cDepo,r.depo||''],[cNopol,r.nopol||''],[cAsp,r.asp||''],[cVehicle,r.vehicle||''],[cTeam,r.team||'']];
   for(const [colIndex,value] of values){
    if(colIndex<0||value==='')continue;
    newRow[colIndex]=value;
    const addr=RPXLSX.utils.encode_cell({r:idx,c:colIndex});
    const old=ws[addr]||{};
    ws[addr]={...old,t:'s',v:String(value)};
   }
   target={i:idx,row:newRow};
   addedRows++;
  }

  const rowIndex=target.i;
  const vehicle=target.row[cVehicle]||r.vehicle||'';
  const km=Math.round((Number(r.distance||0)/1000)*100)/100;
  const {ratio,price}=fuelRule(vehicle);
  const fuelCost=ratio>0?(km/ratio)*price:0;
  const kmAddr=RPXLSX.utils.encode_cell({r:rowIndex,c:col});
  const bbmAddr=RPXLSX.utils.encode_cell({r:rowIndex,c:col+1});
  // Pertahankan style/border sel template saat mengganti nilainya.
  ws[kmAddr]={...(ws[kmAddr]||{}),t:'n',v:km,z:'#,##0.00'};
  ws[bbmAddr]={...(ws[bbmAddr]||{}),t:'n',v:Math.round(fuelCost),z:'"Rp" #,##0'};
  if(!rows[rowIndex])rows[rowIndex]=[];
  rows[rowIndex][col]=km;rows[rowIndex][col+1]=Math.round(fuelCost);
  updated++;bbmUpdated++;
 }
 workbook.Workbook=workbook.Workbook||{};
 workbook.Workbook.CalcPr={fullCalcOnLoad:true,forceFullCalc:true,calcMode:'auto'};
 return {updated,bbmUpdated,addedRows,notMatched};
}
function buildRouteDetailRows(type){
 const out=[['Jenis','ASP','Nopol','Hari','Pekan','DA','Rute DA','Urutan','Kode Customer','Nama Toko','Alamat','Kecamatan','Depo','Latitude','Longitude','Dari titik','KM segmen','Menit segmen','KM kumulatif','Total KM rute']];
 for(const r of allResults.filter(x=>x.type===type)){
  const order=r.order,legs=r.legs,totalKm=r.distance/1000;let cumulative=0;
  out.push([type,r.asp||'',r.nopol||'',r.day||'',r.week,r.da||'',r.route||'',0,'DEPO',r.depot.name||'Depo','','',r.depo,r.depot.lat,r.depot.lon,'Titik awal',0,0,0,totalKm]);
  for(let i=1;i<order.length;i++){
   const p=order[i],leg=legs[i-1]||{},km=(leg.distance||0)/1000;cumulative+=km;
   out.push([type,r.asp||'',r.nopol||'',r.day||'',r.week,(p.sourceDAs?.join(', ')||p.sales||r.da||''),p.route||r.route||'',i,p.code,p.name,p.address,p.kecamatan,p.depo,p.lat,p.lon,i===1?'Depo':order[i-1].code,Math.round(km*1000)/1000,Math.round((leg.duration||0)/60*10)/10,Math.round(cumulative*1000)/1000,totalKm]);
  }
  const ret=legs[order.length-1]||{},retKm=(ret.distance||0)/1000;cumulative+=retKm;
  out.push([type,r.asp||'',r.nopol||'',r.day||'',r.week,r.da||'',r.route||'',order.length,'KEMBALI KE DEPO',r.depot.name||'Depo','','',r.depo,r.depot.lat,r.depot.lon,order[order.length-1]?.code||'Customer terakhir',Math.round(retKm*1000)/1000,Math.round((ret.duration||0)/60*10)/10,Math.round(cumulative*1000)/1000,totalKm]);
  out.push(['RINGKASAN',r.asp||'',r.nopol||'',r.day||'',r.week,r.da||'',r.route||'','',`Total ${order.length-1} toko`,'','','',r.depo,'','','',Math.round(totalKm*100)/100,Math.round(r.duration/60*10)/10,'',Math.round(totalKm*100)/100]);
 }
 return out;
}
function makeNUKRows(){
 const out=[['kode site','kode da','kode customer','HP','NUK1','NUK2','NUK3','NUK4']];
 const siteFor=depo=>{const d=String(depo||'').toUpperCase();if(d.includes('CLC')||d.includes('2612'))return '222612';if(d.includes('PWK')||d.includes('2613'))return '222613';return '';};
 const rowsByKey=new Map();
 for(const r of allResults.filter(x=>x.type==='DA')){
  const site=siteFor(r.depo),week=String(r.week||'').replace(/\s/g,'');
  const nukRules=window.CDS_V95_ROUTE_PLANNER_NUK_RULES;
  if(!nukRules?.columnsForWeek)throw new Error('Aturan NUK tidak termuat. Muat ulang Route Planner dari aplikasi terbaru.');
  const nukSlots=nukRules.slotsForWeek(week);if(!nukSlots.length)continue;
  for(let i=1;i<r.order.length;i++){
   const p=r.order[i],key=[site,r.da||p.sales,p.code,r.route].join('|');
   if(!rowsByKey.has(key))rowsByKey.set(key,{site,da:r.da||p.sales,code:p.code,hp:r.route,nuk:['','','','']});
   const item=rowsByKey.get(key);for(const slot of nukSlots)item.nuk[slot]=String(i);
  }
 }
 for(const x of rowsByKey.values())out.push([x.site,x.da,x.code,x.hp,...x.nuk]);
 return {rows:out,unknownSite:[...new Set(allResults.filter(x=>x.type==='DA'&&!siteFor(x.depo)).map(x=>x.depo||'(depo kosong)'))]};
}

function formatKmBbmSheet(){
 const ws=workbook.Sheets['KM BBM'];
 const rows=sheetRows('KM BBM');
 const tobe=rows.findIndex(row=>(row||[]).some(v=>clean(v).toUpperCase()==='TOBE'));
 if(tobe<0)throw new Error('Penanda TOBE tidak ditemukan saat mengatur format KM BBM.');
 const headerRow=rows.findIndex((row,i)=>i>tobe&&(row||[]).some(v=>norm(v)==='depo')&&(row||[]).some(v=>norm(v)==='nopol')&&(row||[]).some(v=>norm(v)==='asp'));
 if(headerRow<0)throw new Error('Header identitas KM BBM tidak ditemukan saat mengatur format.');
 const subRow=rows.findIndex((row,i)=>i>headerRow&&i<=headerRow+8&&(row||[]).some(v=>norm(v)==='kmpp')&&(row||[]).some(v=>norm(v)==='bbm'));
 if(subRow<0)throw new Error('Header KM PP/BBM tidak ditemukan saat mengatur format.');
 const dayRow=subRow-1, weekRow=Math.max(tobe+1,headerRow-2), maxCol=Math.max(31,(rows[subRow]||[]).length-1);
 const thin={style:'thin',color:{rgb:'FF000000'}};
 const border={top:thin,bottom:thin,left:thin,right:thin};
 const red={fill:{patternType:'solid',fgColor:{rgb:'FFFF0000'}},font:{bold:true,color:{rgb:'FFFFFFFF'},name:'Arial',sz:10},alignment:{horizontal:'center',vertical:'center',wrapText:true},border};
 const yellow={fill:{patternType:'solid',fgColor:{rgb:'FFFFFF00'}},font:{bold:true,color:{rgb:'FF000000'},name:'Arial',sz:10},alignment:{horizontal:'center',vertical:'center'},border};
 const orange={fill:{patternType:'solid',fgColor:{rgb:'FFFFC000'}},font:{bold:true,color:{rgb:'FF000000'},name:'Arial',sz:10},alignment:{horizontal:'center',vertical:'center'},border};
 const green={fill:{patternType:'solid',fgColor:{rgb:'FF92D050'}},font:{bold:true,color:{rgb:'FF000000'},name:'Arial',sz:10},alignment:{horizontal:'center',vertical:'center'},border};
 const navy={fill:{patternType:'solid',fgColor:{rgb:'FF002060'}},font:{bold:true,color:{rgb:'FFFFFFFF'},name:'Arial',sz:10},alignment:{horizontal:'center',vertical:'center'},border};
 const body={font:{name:'Arial',sz:10,color:{rgb:'FF000000'}},alignment:{vertical:'center'},border};
 const total={fill:{patternType:'solid',fgColor:{rgb:'FFFFFF00'}},font:{bold:true,color:{rgb:'FF000000'},name:'Arial',sz:10},alignment:{horizontal:'center',vertical:'center'},border};
 const addr=(r,c)=>RPXLSX.utils.encode_cell({r,c});
 const putStyle=(r,c,s)=>{const a=addr(r,c);if(!ws[a])ws[a]={t:'s',v:''};ws[a].s=s;};
 // Five fixed identity columns, red header across the vertically merged header area.
 for(let r=headerRow;r<=subRow;r++)for(let c=0;c<5;c++)putStyle(r,c,red);
 // Week labels live two rows above the KM PP/BBM subheader.
 // Merge and color each complete week band: 1-3 yellow, 2-4 orange.
 const weekCells=[];
 for(let c=5;c<=maxCol;c++){
  const w=clean((rows[weekRow]||[])[c]).replace(/\\s/g,'').replace(/[–—−]/g,'-');
  if(w==='1-3'||w==='2-4')weekCells.push({week:w,start:c});
 }
 const totalCol=(rows[dayRow]||[]).findIndex(v=>clean(v).toUpperCase()==='TOTAL');
 const merges=(ws['!merges']||[]).filter(m=>!(m.s.r===weekRow&&weekCells.some(x=>x.start<=m.e.c&&x.start<=m.s.c)));
 for(let i=0;i<weekCells.length;i++){
  const item=weekCells[i],end=item.week==='1-3'&&totalCol>item.start?totalCol-1:(i+1<weekCells.length?weekCells[i+1].start-1:maxCol);
  const band=item.week==='2-4'?orange:yellow;
  const cell=addr(weekRow,item.start);
  if(!ws[cell])ws[cell]={t:'s',v:item.week};else ws[cell].v=item.week;
  for(let c=item.start;c<=end;c++)putStyle(weekRow,c,band);
  if(end>item.start)merges.push({s:{r:weekRow,c:item.start},e:{r:weekRow,c:end}});
  for(let c=item.start;c<=end;c++){
   putStyle(dayRow,c,band);
   const sub=norm((rows[subRow]||[])[c]);
   if(sub==='kmpp')putStyle(subRow,c,green);
   else if(sub==='bbm')putStyle(subRow,c,navy);
  }
 }
 if(totalCol>=0){putStyle(dayRow,totalCol,yellow);putStyle(subRow,totalCol,yellow);}
 ws['!merges']=merges;
 // Body cells and totals. Data rows are all rows between subheader and TOTAL.
 let totalRow=-1;
 for(let r=subRow+1;r<rows.length;r++){
  const row=rows[r]||[];
  if(row.some(v=>norm(v)==='total')){totalRow=r;break;}
 }
 const end=totalRow>=0?totalRow:rows.length;
 for(let r=subRow+1;r<end;r++)for(let c=0;c<=maxCol;c++)putStyle(r,c,body);
 if(totalRow>=0)for(let c=0;c<=maxCol;c++)putStyle(totalRow,c,total);
 // Match the compact table proportions and visible header hierarchy.
 ws['!cols']=[
  {wch:14},{wch:19},{wch:13},{wch:15},{wch:7},
  ...Array.from({length:Math.max(0,maxCol-4)},(_,i)=>({wch:i%2===0?10:10}))
 ];
 ws['!rows']=ws['!rows']||[];
 ws['!rows'][headerRow]={hpt:24};ws['!rows'][dayRow]={hpt:20};ws['!rows'][subRow]={hpt:20};
 for(let r=subRow+1;r<end;r++)ws['!rows'][r]={hpt:19};
 if(totalRow>=0)ws['!rows'][totalRow]={hpt:20};
}

async function exportWorkbook(){
 if(!allResults.length)return status('Belum ada hasil optimasi untuk diekspor.','error');
 try{
  await ensureRoutePlannerXlsxStyle();
  const km=writeKmBbm(allResults);
  formatKmBbmSheet();
  ['ASP','DA','REKAP DA','NUK','LOG OPTIMASI'].forEach(n=>{if(workbook.SheetNames.includes(n)){delete workbook.Sheets[n];workbook.SheetNames=workbook.SheetNames.filter(x=>x!==n)}});
  if(typeof buildRouteDetailRows!=='function')throw new Error('Modul detail rute tidak termuat. Tutup tab lama dan buka file HTML terbaru.');
  const aspRows=buildRouteDetailRows('ASP'),daRows=buildRouteDetailRows('DA');
  const daSummary=[['DA','Rute','Pekan','Depo','Jumlah Customer Unik','Total KM PP','Estimasi Menit']];
  for(const r of allResults.filter(x=>x.type==='DA'))daSummary.push([r.da,r.route,r.week,r.depo,r.order.length-1,Math.round(r.distance/10)/100,Math.round(r.duration/60)]);
  RPXLSX.utils.book_append_sheet(workbook,RPXLSX.utils.aoa_to_sheet(aspRows),'ASP');
  RPXLSX.utils.book_append_sheet(workbook,RPXLSX.utils.aoa_to_sheet(daRows),'DA');
  RPXLSX.utils.book_append_sheet(workbook,RPXLSX.utils.aoa_to_sheet(daSummary),'REKAP DA');
  const nuk=makeNUKRows();
  RPXLSX.utils.book_append_sheet(workbook,RPXLSX.utils.aoa_to_sheet(nuk.rows),'NUK');
  const log=[['Jenis','Keterangan'],['Metode sumber',sourceMetadata.label||sourceMetadata.method||'Import Excel asli'],['Depo sumber',sourceMetadata.depo||'Workbook Excel'],['DB LL',sourceMetadata.dbllSource||'Workbook Customer Aktif'],['Area ASP',sourceMetadata.areaScenario||'Workbook AREA ASP'],['Skenario Trafik',sourceMetadata.trafficScenario||'Workbook TRAFIK'],['Nama simulasi',sourceMetadata.planName||sourceMetadata.fileName||''],['Rute ASP berhasil',allResults.filter(x=>x.type==='ASP').length],['Rute DA berhasil',allResults.filter(x=>x.type==='DA').length],['Baris NUK dibuat',nuk.rows.length-1],['KM PP terisi',km.updated],['Baris ASP baru ditambahkan',km.addedRows],['Rute dilewati',skippedTasks.length],...nuk.unknownSite.map(x=>['KODE SITE BELUM DIKENALI',x]),...skippedTasks.map(x=>['DILEWATI',x.task+' — '+x.reason]),...km.notMatched.map(x=>['KM BBM tidak ditemukan',x])];
  RPXLSX.utils.book_append_sheet(workbook,RPXLSX.utils.aoa_to_sheet(log),'LOG OPTIMASI');
  RPXLSX.writeFile(workbook,'Route_Planner_ASP_DA_Hasil.xlsx');
  status(`Export selesai. Sheet ASP, DA, REKAP DA, dan NUK dibuat. ${nuk.rows.length-1} baris NUK; KM PP terisi ${km.updated} sel dan BBM terhitung ${km.bbmUpdated} sel. ${km.addedRows} baris ASP baru ditambahkan. ${km.notMatched.length} jadwal belum cocok.`,(km.notMatched.length||nuk.unknownSite.length)?'':'ok');
 }catch(err){status('Export gagal: '+err.message,'error')}
}
$('exportXlsx').addEventListener('click',exportWorkbook);
$('export').addEventListener('click',()=>{if(!optimizedRows.length)return;let rows=[['Urutan','Kode Customer','Nama Toko','DA','Rute','Pekan','Depo','Latitude','Longitude','Jarak (km)','Durasi (menit)']];optimizedRows.forEach((p,i)=>rows.push([i===0?'DEPO':i,p.code,p.name,p.sales,p.route,p.week,p.depo,p.lat,p.lon,(p.distance/1000).toFixed(3),(p.duration/60).toFixed(1)]));let csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');let blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='hasil_route_planner_ASP.csv';a.click();URL.revokeObjectURL(a.href)});
$('reset').addEventListener('click',()=>{workbook=null;customerRows=[];trafficBlocks=[];activeStops=[];optimizedRows=[];allResults=[];skippedTasks=[];sourceMetadata={method:$('methodSelect').value||'EXCEL',label:$('methodSelect').value==='STUDIO'?'CustomerStudio V95':'Import Excel asli'};$('file').value='';$('aspSelect').innerHTML='<option value="">Import workbook terlebih dahulu</option>';$('aspSelect').disabled=true;$('daySelect').disabled=true;$('weekSelect').disabled=true;$('daSelect').innerHTML='<option value="">Ambil data DB LL terlebih dahulu</option>';$('daSelect').disabled=true;$('optimizeDASelected').disabled=true;$('daSelectInfo').textContent='Daftar DA berasal dari sumber DB LL yang dipilih, tidak bergantung pada pilihan ASP atau jadwal Trafik.';$('count').value=0;$('sStops').textContent='0';$('sDistance').textContent='— km';$('sDuration').textContent='—';$('sRoute').textContent='—';$('daPreview').textContent='Belum ada jadwal dipilih.';$('export').disabled=true;$('exportXlsx').disabled=true;$('resultRouteSelect').innerHTML='<option value="">Belum ada hasil optimasi</option>';$('resultRouteSelect').disabled=true;$('openGoogleMaps').disabled=true;$('mapTypeFilter').value='ALL';$('mapTypeFilter').disabled=true;$('mapDaFilter').innerHTML='<option value="">Semua DA</option>';$('mapDaFilter').disabled=true;$('mapRouteFilter').innerHTML='<option value="">Semua rute</option>';$('mapRouteFilter').disabled=true;$('sheetInfo').className='status';$('sheetInfo').textContent='Belum ada workbook.';clearMap();status('Data direset.')});

window.v95RoutePlannerSetStandaloneMode=function(enabled){
 const select=$('methodSelect');
 if(!select)return;
 const studioOption=[...select.options].find(option=>option.value==='STUDIO');
 if(studioOption){studioOption.hidden=!!enabled;studioOption.disabled=!!enabled;}
 if(enabled){
  if(select.value!=='EXCEL'){select.value='EXCEL';setMethodView();}
  $('studioSourcePanel').hidden=true;
  $('excelSourcePanel').hidden=false;
  const info=$('sheetInfo');
  if(info&&!workbook){info.className='status';info.textContent='Akun ini menggunakan Route Planner mandiri. Import workbook Excel asli untuk mulai; database CustomerStudio tidak dimuat.';}
 }else{
  if(studioOption){studioOption.hidden=false;studioOption.disabled=false;}
  setMethodView();
 }
};
window.v95RoutePlannerOpen=function(){
 try{
  if(window.v95RoutePlannerStandaloneOnly)window.v95RoutePlannerSetStandaloneMode(true);
  setTimeout(()=>scheduleRouteMapLayout(true),240);
  setTimeout(()=>scheduleRouteMapLayout(false),520);
  if($('methodSelect')?.value==='STUDIO')refreshStudioControls().catch(err=>{if($('studioSourceStatus')){$('studioSourceStatus').className='status error';$('studioSourceStatus').textContent=err.message||String(err)}});
 }catch(e){console.warn('Route Planner:',e);}
};

})();
