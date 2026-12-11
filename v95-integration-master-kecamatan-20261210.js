/* CustomerStudio V95 V20.12.26 — Master Kecamatan lookup API and ASP integration
   Loads a compact district master on demand and creates optional mapping scaffolds.
   Existing DA-KEC / Area Cover / ASP mappings are never mass-overwritten.
*/
(function(){
 'use strict';
 const PAGE='masterKecamatanPage';
 window.__v95MasterKecamatanVersion='20.12.26';
 const PAGE_SIZE=50;
 const state={page:0,pageSize:PAGE_SIZE,selected:new Set(),searchTimer:null,loaded:false,opening:null,seedPromise:null,rows:[],districts:[],datalistReady:false,tableDb:null};
 const $mk=id=>document.getElementById(id);
 const mkEsc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const mkNorm=value=>String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/^\s*KECAMATAN\s+/,'').replace(/^\s*\d+\s*[-.]\s*/,'').replace(/[^A-Z0-9]+/g,' ').trim().replace(/\s+/g,' ');
 const mkCode=value=>String(value??'').trim().replace(/\s+/g,'').toUpperCase();
 const mkNow=()=>new Date().toISOString();
 const mkUid=()=>window.crypto?.randomUUID?window.crypto.randomUUID():`mk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
 const mkOwner=()=>{try{return String(localStorage.getItem('cdsV95CacheOwner')||'').trim();}catch(_){return '';}};
 const mkStableId=(scope,key)=>{const owner=mkOwner();return owner?`mk:${owner}:${scope}:${String(key||'').trim()}`:`mk:${scope}:${mkUid()}`;};
 const mkStableIntegerId=(scope,key)=>{const source=`${mkOwner()||'offline'}|${scope}|${String(key||'').trim()}`;let a=2166136261,b=2246822519;for(let i=0;i<source.length;i++){const c=source.charCodeAt(i);a=Math.imul(a^c,16777619)>>>0;b=Math.imul(b^(c+i),3266489917)>>>0;}return -((a&0xffffff)*16777216+(b&0xffffff)+1);};
 const mkRows=(sql,params=[])=>rows(sql,params);
 const mkStatus=(message,isError=false)=>{
  const el=$mk('mkStatus');if(el){el.textContent=message;el.classList.toggle('error',!!isError);}
  if(isError)console.warn('[Master Kecamatan]',message);
 };
 const mkNotify=message=>{if(typeof toast==='function')toast(message);else mkStatus(message);};
 function mkEnsureLocalTable(){
  if(!db)throw new Error('Database CustomerStudio belum aktif.');
  if(state.tableDb===db)return;
  db.exec(`CREATE TABLE IF NOT EXISTS master_kecamatan(
   id TEXT PRIMARY KEY, province TEXT, county TEXT, district TEXT NOT NULL,
   kemendagri TEXT, podes TEXT, depo_cover TEXT, village_count INTEGER DEFAULT 0,
   village_list TEXT, source_file TEXT, source_rows INTEGER DEFAULT 0, updated_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_master_kecamatan_district ON master_kecamatan(district,county);
  CREATE INDEX IF NOT EXISTS idx_master_kecamatan_depo ON master_kecamatan(depo_cover,county,district);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_master_kecamatan_kemendagri ON master_kecamatan(kemendagri) WHERE COALESCE(TRIM(kemendagri),'')<>'';`);
  state.tableDb=db;
 }
 function mkRecordByCode(code){return mkRows('SELECT * FROM master_kecamatan WHERE kemendagri=? LIMIT 1',[code])[0]||null;}
 function mkUpsertRecords(records,sourceName){
  mkEnsureLocalTable();
  const stamp=mkNow();let inserted=0,updated=0,skipped=0;
  db.run('BEGIN');
  try{
   for(const raw of records){
    const district=String(raw.district||'').trim(),code=mkCode(raw.kemendagri);
    if(!district||!code){skipped++;continue;}
    const villages=[...new Set((raw.village_list||[]).map(x=>String(x||'').trim()).filter(Boolean))];
    const existing=mkRecordByCode(code);
    const depoSource=String(raw.depo_cover||'').trim();
    const depoFinal=depoSource||String(existing?.depo_cover||'').trim();
    let preservedVillages=[];try{preservedVillages=JSON.parse(existing?.village_list||'[]')}catch(_){}
    const finalVillages=villages.length?villages:preservedVillages;
    const values=[
     String(raw.province||existing?.province||'').trim(),String(raw.county||existing?.county||'').trim(),district,
     code,String(raw.podes||existing?.podes||'').trim(),depoFinal,villages.length||Number(raw.village_count||existing?.village_count||0),
     JSON.stringify(finalVillages),
     sourceName||raw.source_file||existing?.source_file||'Master Kecamatan.xlsx',Number(raw.source_rows||villages.length||1),stamp
    ];
    if(existing){
     db.run(`UPDATE master_kecamatan SET province=?,county=?,district=?,kemendagri=?,podes=?,depo_cover=?,village_count=?,village_list=?,source_file=?,source_rows=?,updated_at=? WHERE id=?`,[...values,existing.id]);updated++;
    }else{
     db.run(`INSERT INTO master_kecamatan(id,province,county,district,kemendagri,podes,depo_cover,village_count,village_list,source_file,source_rows,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,[mkStableId('district',code),...values]);inserted++;
    }
   }
   db.run('COMMIT');
  }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
  return {inserted,updated,skipped};
 }
 async function mkLoadBundledSeed(){
  if(state.seedPromise)return state.seedPromise;
  state.seedPromise=(async()=>{
   mkEnsureLocalTable();
   const before=Number(mkRows('SELECT COUNT(*) n FROM master_kecamatan')[0]?.n||0);
   if(before){state.loaded=true;return {inserted:0,updated:0,skipped:0,existing:true};}
   mkStatus('Master Kecamatan belum ada. Memuat referensi bawaan…');
   const url=new URL('./master-kecamatan.json',document.baseURI);
   url.searchParams.set('v','20261210-v1');
   const response=await fetch(url.href,{cache:'no-store'});
   if(!response.ok)throw new Error(`File master-kecamatan.json gagal dibaca (${response.status}).`);
   const payload=await response.json();
   if(payload?.type!=='CustomerStudioMasterKecamatan'||!Array.isArray(payload.districts))throw new Error('Struktur master-kecamatan.json tidak valid.');
   const result=mkUpsertRecords(payload.districts,'Master Kecamatan.xlsx');
   await persist();
   state.loaded=true;
   return result;
  })();
  try{return await state.seedPromise;}finally{state.seedPromise=null;}
 }
 function mkHeaderKey(value){return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
 function mkParseWorkbook(file){
  if(!window.XLSX)throw new Error('Library Excel belum siap. Refresh halaman lalu coba kembali.');
  const book=XLSX.read(file,{type:'array',cellDates:false,raw:false});
  if(!book.SheetNames?.length)throw new Error('Workbook tidak memiliki sheet.');
  const sheet=book.Sheets[book.SheetNames[0]],matrix=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
  if(!matrix.length)throw new Error('Sheet pertama kosong.');
  let headerAt=-1,idx={};
  const aliases={
   province:['PROPINSI TOKO','PROVINSI TOKO','PROPINSI','PROVINSI'],
   county:['KOTA TOKO','KABUPATEN TOKO','KOTA','KABUPATEN'],
   district:['KECAMATAN TOKO','KECAMATAN'],
   village:['KELURAHAN TOKO','KELURAHAN','DESA KELURAHAN'],
   kemendagri:['KEMENDAGRI','KODE KEMENDAGRI','KODE KECAMATAN'],
   podes:['PODES','KODE PODES'],
   depo_cover:['DEPO COVER','DEPO COVER TOKO','DEPO']
  };
  for(let r=0;r<Math.min(matrix.length,20);r++){
   const row=(matrix[r]||[]).map(mkHeaderKey),candidate={};
   for(const [key,names] of Object.entries(aliases))candidate[key]=row.findIndex(cell=>names.map(mkHeaderKey).includes(cell));
   if(['province','county','district','kemendagri','podes'].every(k=>candidate[k]>=0)){headerAt=r;idx=candidate;break;}
  }
  if(headerAt<0)throw new Error('Header tidak dikenali. Diperlukan kolom PROPINSI TOKO, KOTA TOKO, KECAMATAN TOKO, Kemendagri, dan Podes.');
  const grouped=new Map();let validRows=0;
  for(let r=headerAt+1;r<matrix.length;r++){
   const row=matrix[r]||[];const get=k=>idx[k]>=0?String(row[idx[k]]??'').trim():'';
   const rec={province:get('province'),county:get('county'),district:get('district'),village:get('village'),kemendagri:mkCode(get('kemendagri')),podes:get('podes'),depo_cover:get('depo_cover')};
   if(!rec.district&&!rec.kemendagri&&!rec.village)continue;
   if(!rec.district||!rec.kemendagri)continue;
   validRows++;
   let g=grouped.get(rec.kemendagri);
   if(!g){g={province:rec.province,county:rec.county,district:rec.district,kemendagri:rec.kemendagri,podes:rec.podes,depo_cover:rec.depo_cover,village_list:[],source_rows:0,conflicts:[]};grouped.set(rec.kemendagri,g);}
   if(mkNorm(g.district)!==mkNorm(rec.district)||mkNorm(g.county)!==mkNorm(rec.county))g.conflicts.push(`Baris ${r+1}: kode ${rec.kemendagri} memiliki nama kecamatan/kabupaten berbeda.`);
   if(g.podes&&rec.podes&&mkCode(g.podes)!==mkCode(rec.podes))g.conflicts.push(`Baris ${r+1}: kode PODES berbeda untuk ${rec.kemendagri}.`);
   if(g.depo_cover&&rec.depo_cover&&mkCode(g.depo_cover)!==mkCode(rec.depo_cover))g.conflicts.push(`Baris ${r+1}: Depo Cover berbeda untuk ${rec.kemendagri}.`);
   if(!g.podes)g.podes=rec.podes;if(!g.depo_cover)g.depo_cover=rec.depo_cover;
   if(rec.village)g.village_list.push(rec.village);g.source_rows++;
  }
  const conflicts=[...grouped.values()].flatMap(x=>x.conflicts);
  if(conflicts.length)throw new Error(`Ditemukan ${conflicts.length} konflik data. Periksa kode Kemendagri, PODES, nama kecamatan, dan Depo Cover sebelum impor. Contoh: ${conflicts.slice(0,3).join(' ')}`);
  const records=[...grouped.values()].map(x=>({...x,village_list:[...new Set(x.village_list)]}));
  if(!records.length)throw new Error('Tidak ada baris kecamatan valid pada workbook.');
  return {records,validRows,sourceName:file.name||'Master Kecamatan.xlsx',sheetName:book.SheetNames[0]};
 }
 function mkBuildDepotOptions(){
  const list=mkRows(`SELECT depo FROM sales WHERE COALESCE(TRIM(depo),'')<>'' UNION SELECT depo_cover AS depo FROM master_kecamatan WHERE COALESCE(TRIM(depo_cover),'')<>'' UNION SELECT depo FROM traffic_asp WHERE COALESCE(TRIM(depo),'')<>'' UNION SELECT depo FROM traffic_asp_tobe WHERE COALESCE(TRIM(depo),'')<>'' ORDER BY depo`).map(x=>x.depo).filter(Boolean);
  const preferred=['2612-CLC','2613-PWK'];list.sort((a,b)=>{const ia=preferred.indexOf(String(a).toUpperCase()),ib=preferred.indexOf(String(b).toUpperCase());return (ia<0?99:ia)-(ib<0?99:ib)||String(a).localeCompare(String(b));});
  const opts='<option value="">Gunakan Depo Cover pada Master</option>'+[...new Set(list)].map(x=>`<option value="${mkEsc(x)}">${mkEsc(x)}</option>`).join('');
  for(const id of ['mkTargetDepot','mkAspDepot']){const el=$mk(id);if(!el)continue;const previous=el.value;el.innerHTML=(id==='mkTargetDepot'?opts:'<option value="">Pilih depo untuk Area ASP</option>'+[...new Set(list)].map(x=>`<option value="${mkEsc(x)}">${mkEsc(x)}</option>`).join(''));if([...el.options].some(o=>o.value===previous))el.value=previous;}
  mkFillAspOptions();
 }
 function mkFillAspOptions(){
  const depot=$mk('mkAspDepot')?.value||'',el=$mk('mkAspSelect');if(!el)return;
  const scenario=$mk('mkAspScenario')?.value||'TOBE';const table=scenario==='ASIS'?'traffic_asp':'traffic_asp_tobe';
  const list=depot?mkRows(`SELECT asp_code,asp_name FROM ${table} WHERE active=1 AND upper(trim(depo))=upper(trim(?)) ORDER BY display_order,asp_code`,[depot]):[];
  el.innerHTML='<option value="">Pilih ASP</option>'+list.map(x=>`<option value="${mkEsc(x.asp_code)}">${mkEsc(x.asp_code)} · ${mkEsc(x.asp_name||'')}</option>`).join('');
 }
 function mkCurrentFilters(){
  const q=String($mk('mkSearch')?.value||'').trim(),province=$mk('mkProvince')?.value||'',county=$mk('mkCounty')?.value||'',depo=$mk('mkFilterDepot')?.value||'',missing=!!$mk('mkOnlyMissingDepot')?.checked;
  const where=[],params=[];
  if(q){where.push('(district LIKE ? OR county LIKE ? OR province LIKE ? OR kemendagri LIKE ? OR podes LIKE ? OR village_list LIKE ?)');params.push(...Array(6).fill(`%${q}%`));}
  if(province){where.push('province=?');params.push(province);}
  if(county){where.push('county=?');params.push(county);}
  if(depo){where.push('depo_cover=?');params.push(depo);}
  if(missing)where.push("COALESCE(TRIM(depo_cover),'')=''");
  return {sql:where.length?'WHERE '+where.join(' AND '):'',params};
 }
 function mkRefreshFilterOptions(){
  const prov=$mk('mkProvince'),county=$mk('mkCounty'),depo=$mk('mkFilterDepot');if(!prov||!county||!depo)return;
  const oldP=prov.value,oldC=county.value,oldD=depo.value;
  const provinces=mkRows("SELECT DISTINCT province FROM master_kecamatan WHERE COALESCE(TRIM(province),'')<>'' ORDER BY province").map(x=>x.province);
  const counties=mkRows("SELECT DISTINCT county FROM master_kecamatan WHERE COALESCE(TRIM(county),'')<>'' ORDER BY county").map(x=>x.county);
  const depos=mkRows("SELECT DISTINCT depo_cover FROM master_kecamatan WHERE COALESCE(TRIM(depo_cover),'')<>'' ORDER BY depo_cover").map(x=>x.depo_cover);
  prov.innerHTML='<option value="">Semua Provinsi</option>'+provinces.map(x=>`<option value="${mkEsc(x)}">${mkEsc(x)}</option>`).join('');
  county.innerHTML='<option value="">Semua Kabupaten/Kota</option>'+counties.map(x=>`<option value="${mkEsc(x)}">${mkEsc(x)}</option>`).join('');
  depo.innerHTML='<option value="">Semua Depo Cover</option>'+depos.map(x=>`<option value="${mkEsc(x)}">${mkEsc(x)}</option>`).join('');
  if(provinces.includes(oldP))prov.value=oldP;if(counties.includes(oldC))county.value=oldC;if(depos.includes(oldD))depo.value=oldD;
 }
 function mkSelectedRecords(){
  if(!state.selected.size)return [];
  const ids=[...state.selected],chunks=[];for(let i=0;i<ids.length;i+=300)chunks.push(ids.slice(i,i+300));
  return chunks.flatMap(part=>mkRows(`SELECT * FROM master_kecamatan WHERE id IN (${part.map(()=>'?').join(',')})`,part));
 }
 function mkRender(){
  if(!db)return;
  mkEnsureLocalTable();const f=mkCurrentFilters();
  const total=Number(mkRows(`SELECT COUNT(*) n FROM master_kecamatan ${f.sql}`,f.params)[0]?.n||0);
  const depotCount=Number(mkRows(`SELECT COUNT(*) n FROM master_kecamatan ${f.sql}${f.sql?' AND ':'WHERE '}COALESCE(TRIM(depo_cover),'')<>''`,f.params)[0]?.n||0);
  const villages=Number(mkRows(`SELECT COALESCE(SUM(village_count),0) n FROM master_kecamatan ${f.sql}`,f.params)[0]?.n||0);
  const pageCount=Math.max(1,Math.ceil(total/state.pageSize));if(state.page>=pageCount)state.page=pageCount-1;
  const pageRows=mkRows(`SELECT * FROM master_kecamatan ${f.sql} ORDER BY province,county,district LIMIT ? OFFSET ?`,[...f.params,state.pageSize,state.page*state.pageSize]);
  state.rows=pageRows;
  $mk('mkSummary').innerHTML=`<div class="mk-kpi"><b>${total.toLocaleString('id-ID')}</b><span>Kecamatan pada filter</span></div><div class="mk-kpi"><b>${depotCount.toLocaleString('id-ID')}</b><span>Memiliki Depo Cover</span></div><div class="mk-kpi"><b>${villages.toLocaleString('id-ID')}</b><span>Kelurahan/desa</span></div>`;
  $mk('mkRows').innerHTML=pageRows.length?pageRows.map(r=>{
   let villageList=[];try{villageList=JSON.parse(r.village_list||'[]')}catch(_){}
   const checked=state.selected.has(String(r.id))?'checked':'';
   return `<tr><td><input class="mk-row-check" type="checkbox" data-mk-select="${mkEsc(r.id)}" ${checked} aria-label="Pilih ${mkEsc(r.district)}"></td><td><b>${mkEsc(r.district)}</b><small>${mkEsc(r.county)}</small></td><td>${mkEsc(r.province)}</td><td>${mkEsc(r.kemendagri)}</td><td>${mkEsc(r.podes)}</td><td>${mkEsc(r.depo_cover||'—')}</td><td>${Number(r.village_count||villageList.length).toLocaleString('id-ID')}</td><td><details><summary>Lihat ${villageList.length} kelurahan</summary><div class="mk-villages">${villageList.map(mkEsc).join('<br>')}</div></details></td></tr>`;
  }).join(''):'<tr><td colspan="8" class="muted">Tidak ada kecamatan yang cocok.</td></tr>';
  $mk('mkPageInfo').textContent=`Halaman ${state.page+1} dari ${pageCount} · ${total.toLocaleString('id-ID')} kecamatan · ${state.selected.size} dipilih`;
  $mk('mkPrev').disabled=state.page<=0;$mk('mkNext').disabled=state.page>=pageCount-1;
  $mk('mkSelectedInfo').textContent=state.selected.size?`${state.selected.size.toLocaleString('id-ID')} kecamatan dipilih. Aksi pemetaan tidak mengubah baris yang sudah ada.`:'Pilih kecamatan untuk mengisi pemetaan.';
 }
 function mkAttachDatalistInputs(){
  document.querySelectorAll('#pwAddKec1,#pwAddKec2,#pwAreaEditKec1,#pwAreaEditKec2,#v95TrafficAreaDistrictTobe').forEach(el=>{
   if(el.dataset.mkDatalist==='1')return;el.setAttribute('list','mkDistrictDatalist');el.dataset.mkDatalist='1';
   el.addEventListener('change',()=>mkAutofillDistrict(el));
   el.addEventListener('blur',()=>mkAutofillDistrict(el));
  });
 }
 function mkRefreshDatalist(){
  if(!db)return;
  const list=mkRows('SELECT district,county,kemendagri,podes,depo_cover FROM master_kecamatan ORDER BY district');
  const host=$mk('mkDistrictDatalist');if(host)host.innerHTML=list.map(x=>`<option value="${mkEsc(x.district)}" label="${mkEsc([x.county,x.kemendagri].filter(Boolean).join(' · '))}"></option>`).join('');
  state.districts=list;state.datalistReady=true;mkAttachDatalistInputs();
 }
 function mkAutofillDistrict(el){
  const key=mkNorm(el.value);if(!key)return;
  const exact=state.districts.filter(x=>mkCode(x.district)===mkCode(el.value));
  const matches=exact.length?exact:state.districts.filter(x=>mkNorm(x.district)===key);
  if(matches.length!==1)return;
  const found=matches[0];
  const code=$mk('pwAddKemendagri'),podes=$mk('pwAddPodes');
  if(code)code.value=found.kemendagri||code.value;
  if(podes)podes.value=found.podes||podes.value;
  const depo=$mk('pwAddDepo');
  if(depo&&found.depo_cover&&[...depo.options].some(o=>o.value===found.depo_cover)&&!depo.value){
   depo.value=found.depo_cover;
   // Auto-fill the Depo selector and fire its change event so the five
   // team-specific active-DA lists populate immediately after a district is chosen.
   depo.dispatchEvent(new Event('change',{bubbles:true}));
  }
 }
 function mkBindAutocompleteObserver(){
  if(window.__v95MasterKecamatanObserver)return;
  const observer=new MutationObserver(mutations=>{
   let found=false;
   for(const m of mutations){for(const node of m.addedNodes){if(node.nodeType!==1)continue;if(node.id==='v95TrafficAreaDistrictTobe'||node.querySelector?.('#v95TrafficAreaDistrictTobe'))found=true;}}
   if(found&&state.datalistReady)mkAttachDatalistInputs();
  });
  observer.observe($mk('v95TrafficModule')||document.body,{childList:true,subtree:true});window.__v95MasterKecamatanObserver=observer;
 }
 async function mkEnsureReady(){
  if(!db)throw new Error('Database CustomerStudio belum aktif.');
  mkEnsureLocalTable();
  const result=await mkLoadBundledSeed();
  mkRefreshDatalist();mkBindAutocompleteObserver();
  const districts=mkRows("SELECT province,county,district,kemendagri,COALESCE(NULLIF(TRIM(podes),''),'0') podes,depo_cover FROM master_kecamatan ORDER BY province,county,district");
  return {result,districts};
 }
 async function mkPrepareAutocomplete(){
  if(!db)return;
  try{await mkEnsureReady();}
  catch(error){console.warn('[Master Kecamatan] Autocomplete referensi belum tersedia:',error.message||error);}
 }
 async function mkOpen(){
  if(!db){mkStatus('Buka database utama terlebih dahulu sebelum menggunakan Master Kecamatan.',true);return;}
  if(state.opening)return state.opening;
  state.opening=(async()=>{
   mkEnsureLocalTable();mkStatus('Memeriksa referensi kecamatan…');
   const ready=await mkEnsureReady(),result=ready.result;
   mkRefreshFilterOptions();mkBuildDepotOptions();mkRender();
   if(result.inserted)mkStatus(`Referensi bawaan dimuat: ${result.inserted.toLocaleString('id-ID')} kecamatan. Pemetaan operasional belum diubah.`);
   else mkStatus(`${Number(mkRows('SELECT COUNT(*) n FROM master_kecamatan')[0]?.n||0).toLocaleString('id-ID')} kecamatan siap digunakan.`);
   return result;
  })().catch(error=>{mkStatus(error.message||String(error),true);throw error;}).finally(()=>{state.opening=null;});
  return state.opening;
 }
 function mkGetSelectedOrAlert(){
  const selected=mkSelectedRecords();if(!selected.length){mkStatus('Pilih minimal satu kecamatan terlebih dahulu.',true);return null;}return selected;
 }
 async function mkImportFile(){
  const input=$mk('mkFile'),file=input?.files?.[0];if(!file)return mkStatus('Pilih file Master Kecamatan.xlsx terlebih dahulu.',true);
  const btn=$mk('mkImportBtn');btn.disabled=true;btn.textContent='Membaca workbook…';
  try{
   const parsed=mkParseWorkbook(await file.arrayBuffer());parsed.sourceName=file.name||parsed.sourceName;
   mkStatus(`Memvalidasi ${parsed.validRows.toLocaleString('id-ID')} baris dari ${parsed.sourceName}…`);
   const result=mkUpsertRecords(parsed.records,parsed.sourceName);
   await persist();state.selected.clear();state.page=0;mkRefreshFilterOptions();mkBuildDepotOptions();mkRefreshDatalist();mkRender();
   mkStatus(`Impor selesai: ${result.inserted.toLocaleString('id-ID')} kecamatan baru, ${result.updated.toLocaleString('id-ID')} diperbarui, ${result.skipped.toLocaleString('id-ID')} baris dilewati.`);
   window.v95MasterAspMasterKecamatanUpdated?.();mkNotify('Master Kecamatan berhasil diperbarui. Dropdown Kecamatan Cover pada Master ASP ikut diperbarui; pemetaan aktif tidak ditimpa.');input.value='';
  }catch(error){mkStatus(error.message||String(error),true);}
  finally{btn.disabled=false;btn.textContent='Impor / Perbarui Master';}
 }
 async function mkSaveDepotCover(){
  const list=mkGetSelectedOrAlert();if(!list)return;
  const depot=$mk('mkTargetDepot').value;if(!depot)return mkStatus('Pilih Depo Cover tujuan terlebih dahulu.',true);
  const stamp=mkNow();db.run('BEGIN');
  try{for(const rec of list)db.run('UPDATE master_kecamatan SET depo_cover=?,updated_at=? WHERE id=?',[depot,stamp,rec.id]);db.run('COMMIT');}
  catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
  await persist();mkRefreshFilterOptions();mkBuildDepotOptions();mkRender();mkStatus(`Depo Cover ${depot} disimpan untuk ${list.length.toLocaleString('id-ID')} kecamatan. Belum diterapkan ke tabel pemetaan sampai aksi berikutnya dijalankan.`);
 }
 function mkTargetDepotFor(rec){return String($mk('mkTargetDepot')?.value||rec.depo_cover||'').trim();}
 function mkMapMatchesDistrict(map,rec){
  const code=mkCode(rec.kemendagri),podes=mkCode(rec.podes),key=mkNorm(rec.district);
  const mCode=mkCode(map.kemendagri),mPodes=mkCode(map.podes);
  const nameMatch=[map.kec1,map.kec2].some(v=>mkNorm(v)===key);
  if(mCode)return !!code&&code===mCode;
  if(mPodes)return !!podes&&podes===mPodes&&nameMatch;
  return nameMatch;
 }
 const slots=[
  {divisi:'AB2',team:'72-BINTANG AB2'},
  {divisi:'AB3',team:'73-BINTANG AB3'},
  {divisi:'AB2',team:'A5-TIM OT AB2'},
  {divisi:'AB3',team:'A6-TIM OT AB3'},
  {divisi:'AB4',team:'B6-PILOT AB4 PRINCIPLE'}
 ];
 function mkSlotKey(map){
  const div=String(map.divisi||'').toUpperCase().trim(),team=String(map.team||'').toUpperCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
  if(div==='AB2'&&team.includes('BINTANG'))return 'AB2|BINTANG';
  if(div==='AB3'&&team.includes('BINTANG'))return 'AB3|BINTANG';
  if(div==='AB2'&&/\bOT\b/.test(team))return 'AB2|OT';
  if(div==='AB3'&&/\bOT\b/.test(team))return 'AB3|OT';
  if(div==='AB4')return 'AB4|PILOT';
  return '';
 }
 function mkRefreshMappingViews(depos){
  try{if(typeof pwAreaInvalidateRenderData==='function')pwAreaInvalidateRenderData();}catch(_){}
  try{if(typeof pwRenderArea==='function')pwRenderArea();}catch(error){console.warn('Refresh DA-KEC:',error);}
  try{if(typeof pwRenderHistory==='function')pwRenderHistory();}catch(_){}
  try{if(typeof loadCover==='function'&&$mk('cover')?.classList.contains('active'))loadCover();}catch(_){}
  try{window.v95TrafficRefresh?.(depos?.length===1?depos[0]:'*');}catch(error){console.warn('Refresh Area ASP:',error);}
 }
 async function mkCreateDaKec(){
  const list=mkGetSelectedOrAlert();if(!list)return;
  const maps=mkRows('SELECT * FROM pw_area_map WHERE active=1');
  const wil=String($mk('mkWilOverride')?.value||'').trim();
  const maxOrder=Number(mkRows('SELECT COALESCE(MAX(source_order),0) n FROM pw_area_map')[0]?.n||0);let order=maxOrder,inserted=0,skipped=0,metadataUpdated=0;const affected=new Set();
  db.run('BEGIN');
  try{
   for(const rec of list){
    const depo=mkTargetDepotFor(rec);if(!depo){skipped++;continue;}
    const related=maps.filter(m=>String(m.depo||'').toUpperCase()===depo.toUpperCase()&&mkMapMatchesDistrict(m,rec));
    if(wil){for(const m of related){if(!String(m.wil||'').trim()){db.run('UPDATE pw_area_map SET wil=?,updated_at=? WHERE id=?',[wil,mkNow(),m.id]);metadataUpdated++;}}}
    const existingSlots=new Set(related.map(mkSlotKey).filter(Boolean));
    const already=related.length>0;
    for(const slot of slots){const k=slot.divisi+'|'+(slot.team.includes('BINTANG')?'BINTANG':slot.team.includes('OT')?'OT':'PILOT');if(existingSlots.has(k))continue;
     order++;
     const stableMapId=mkStableIntegerId('pw-area-map',`${depo}|${rec.kemendagri}|${slot.divisi}|${slot.team}`);
     db.run(`INSERT INTO pw_area_map(id,wil,depo,kec1,kec2,podes,divisi,team,da_asis,da_tobe,applied_da_tobe,bp,ll_value,active,source_order,updated_at,kemendagri,asp_cover) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,[stableMapId,wil,depo,rec.district,rec.district,rec.podes,slot.divisi,slot.team,'','','','','',1,order,mkNow(),rec.kemendagri,'']);
     inserted++;existingSlots.add(k);
    }
    if(already&&existingSlots.size===related.map(mkSlotKey).filter(Boolean).length)skipped++;
    affected.add(depo);
   }
   db.run('COMMIT');
  }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
  if(inserted||metadataUpdated){await persist();mkRefreshMappingViews([...affected]);}
  mkStatus(`DA-KEC: ${inserted.toLocaleString('id-ID')} slot kosong dibuat untuk ${affected.size.toLocaleString('id-ID')} depo; ${skipped.toLocaleString('id-ID')} kecamatan dilewati / sudah lengkap. Slot belum diberi DA ASIS/TOBE. Wilayah operasional opsional dari kolom di atas diterapkan ke baris baru; nilai Wil pada pemetaan lama hanya diisi bila masih kosong.`);
 }
 async function mkCreateAreaCover(){
  const list=mkGetSelectedOrAlert();if(!list)return;
  const wil=String($mk('mkWilOverride')?.value||'').trim();
  const existing=mkRows('SELECT * FROM area_cover');let inserted=0,skipped=0,metadataUpdated=0;const affected=new Set();
  db.run('BEGIN');
  try{
   for(const rec of list){const depo=mkTargetDepotFor(rec);if(!depo){skipped++;continue;}
    const key=mkNorm(rec.district),code=mkCode(rec.kemendagri),podes=mkCode(rec.podes);
    const found=existing.find(x=>{if(String(x.depo||'').toUpperCase()!==depo.toUpperCase())return false;const xCode=mkCode(x.kode_kec),xPodes=mkCode(x.podes),nameMatch=[x.kecamatan1,x.kecamatan2].some(v=>mkNorm(v)===key);if(xCode)return !!code&&xCode===code;if(xPodes)return !!podes&&xPodes===podes&&nameMatch;return nameMatch;});
    if(found){if(wil&&!String(found.wil||'').trim()){db.run('UPDATE area_cover SET wil=? WHERE id=?',[wil,found.id]);metadataUpdated++;}skipped++;continue;}
    const stableCoverId=mkStableIntegerId('area-cover',`${depo}|${rec.kemendagri}`);
    db.run('INSERT INTO area_cover(id,wil,depo,kecamatan1,kecamatan2,kode_kec,podes,cover_ab2,cover_ab3,team_ot_ab2,team_ot_ab3,pilot_ab4) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[stableCoverId,wil,depo,rec.district,rec.district,rec.kemendagri,rec.podes,'','','','','']);
    existing.push({depo,kecamatan1:rec.district,kecamatan2:rec.district,kode_kec:rec.kemendagri,podes:rec.podes});inserted++;affected.add(depo);
   }
   db.run('COMMIT');
  }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
  if(inserted||metadataUpdated){await persist();if($mk('cover')?.classList.contains('active'))loadCover();}
  mkStatus(`Area Cover: ${inserted.toLocaleString('id-ID')} kecamatan baru ditambahkan; ${skipped.toLocaleString('id-ID')} dilewati karena Depo tidak tersedia atau pemetaan sudah ada. Wil diisi dari kolom Wilayah operasional bila diberikan; jika kosong, tetap kosong karena file sumber tidak memuat kode JTB/JTS.`);
 }
 async function mkCreateAreaAsp(){
  const list=mkGetSelectedOrAlert();if(!list)return;
  const depo=$mk('mkAspDepot')?.value||'',asp=$mk('mkAspSelect')?.value||'',scenario=$mk('mkAspScenario')?.value||'TOBE';
  const areaTable=scenario==='ASIS'?'traffic_asp_area':'traffic_asp_area_tobe',metaTable=scenario==='ASIS'?'traffic_asp':'traffic_asp_tobe';
  if(!depo||!asp)return mkStatus('Pilih Depo dan ASP terlebih dahulu.',true);
  const roster=mkRows(`SELECT * FROM ${metaTable} WHERE active=1 AND upper(trim(depo))=upper(trim(?)) AND upper(trim(asp_code))=upper(trim(?))`,[depo,asp])[0];
  if(!roster)return mkStatus(`ASP ${scenario} tidak ditemukan pada depo yang dipilih.`,true);
  const existing=mkRows(`SELECT * FROM ${areaTable} WHERE depo=? AND upper(trim(asp_code))=upper(trim(?))`,[depo,asp]);
  let inserted=0,skipped=0,order=Number(mkRows(`SELECT COALESCE(MAX(source_order),0) n FROM ${areaTable} WHERE depo=?`,[depo])[0]?.n||0);
  db.run('BEGIN');
  try{
   for(const rec of list){const key=mkNorm(rec.district),podes=mkCode(rec.podes);
    const found=existing.some(x=>{const nameMatch=mkNorm(x.district_label)===key,xPodes=mkCode(x.podes);if(xPodes)return !!podes&&xPodes===podes&&nameMatch;return nameMatch;});
    if(found){skipped++;continue;}
    order++;const identity=mkCode(rec.kemendagri)||podes||key;const id=mkStableId(`asp:${scenario}:${depo}:${asp}`,identity);
    db.run(`INSERT INTO ${areaTable}(id,asp_code,depo,district_label,district_key,podes,kine,distance_km,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,[id,asp,depo,rec.district,key,rec.podes,'',0,order,mkNow()]);
    existing.push({asp_code:asp,depo,district_label:rec.district,district_key:key,podes:rec.podes});inserted++;
   }
   db.run('COMMIT');
  }catch(error){try{db.run('ROLLBACK')}catch(_){}throw error;}
  if(inserted){await persist();mkRefreshMappingViews([depo]);}
  mkStatus(`Area ASP ${scenario}: ${inserted.toLocaleString('id-ID')} kecamatan ditambahkan ke ${asp} · ${depo}; ${skipped.toLocaleString('id-ID')} sudah terdaftar.`);
 }
 function mkBind(){
  $mk('mkImportBtn').addEventListener('click',mkImportFile);
  $mk('mkSaveDepot').addEventListener('click',()=>mkSaveDepotCover().catch(e=>mkStatus(e.message||String(e),true)));
  $mk('mkCreateDaKec').addEventListener('click',()=>mkCreateDaKec().catch(e=>mkStatus(e.message||String(e),true)));
  $mk('mkCreateAreaCover').addEventListener('click',()=>mkCreateAreaCover().catch(e=>mkStatus(e.message||String(e),true)));
  $mk('mkCreateAspArea').addEventListener('click',()=>mkCreateAreaAsp().catch(e=>mkStatus(e.message||String(e),true)));
  $mk('mkAspDepot').addEventListener('change',mkFillAspOptions);
  $mk('mkAspScenario').addEventListener('change',mkFillAspOptions);
  $mk('mkRows').addEventListener('change',event=>{const cb=event.target.closest('[data-mk-select]');if(!cb)return;const id=cb.dataset.mkSelect;if(cb.checked)state.selected.add(id);else state.selected.delete(id);$mk('mkSelectedInfo').textContent=`${state.selected.size.toLocaleString('id-ID')} kecamatan dipilih. Aksi pemetaan tidak mengubah baris yang sudah ada.`;$mk('mkPageInfo').textContent=`Halaman ${state.page+1} · ${state.selected.size} dipilih`;});
  $mk('mkSelectPage').addEventListener('click',()=>{for(const r of state.rows)state.selected.add(String(r.id));mkRender();});
  $mk('mkClearSelection').addEventListener('click',()=>{state.selected.clear();mkRender();});
  $mk('mkSearch').addEventListener('input',()=>{if(state.searchTimer)clearTimeout(state.searchTimer);state.searchTimer=setTimeout(()=>{state.page=0;mkRender();},220);});
  ['mkProvince','mkCounty','mkFilterDepot','mkOnlyMissingDepot'].forEach(id=>$mk(id).addEventListener('change',()=>{state.page=0;mkRender();}));
  $mk('mkPrev').addEventListener('click',()=>{state.page=Math.max(0,state.page-1);mkRender();});
  $mk('mkNext').addEventListener('click',()=>{state.page++;mkRender();});
  $mk('mkPageSize').addEventListener('change',()=>{state.pageSize=Math.max(25,Math.min(200,Number($mk('mkPageSize').value)||50));state.page=0;mkRender();});
 }
 function mkInstallUI(){
  const nav=document.querySelector('.nav'),coverNav=nav?.querySelector('[data-page="cover"]');
  if(nav&&coverNav&&!nav.querySelector(`[data-page="${PAGE}"]`)){
   const button=document.createElement('button');button.type='button';button.dataset.page=PAGE;button.innerHTML='<span class="ico">⌖</span>Master Kecamatan';button.onclick=()=>window.setPage?.(PAGE);coverNav.after(button);
  }
  if(!$mk(PAGE)){
   const coverPage=$mk('cover');
   const section=document.createElement('section');section.id=PAGE;section.className='page';
   section.innerHTML=`
    <div class="sectiontitle"><h2>Master Kecamatan</h2><span class="muted">Referensi wilayah untuk DA-KEC, Perubahan Area, Area Cover, dan Area ASP.</span></div>
    <div class="card mk-intro"><b>Master referensi wilayah</b><p>Master ini menyimpan satu data per kecamatan beserta kode Kemendagri, PODES, Depo Cover, dan daftar kelurahan/desa. Data master tidak otomatis mengganti pemetaan aktif. Gunakan tombol aksi di bawah untuk membuat pemetaan baru secara terpisah.</p><div class="mk-status" id="mkStatus">Buka modul untuk memuat referensi kecamatan.</div></div>
    <div class="panel"><div class="panelhead"><div><h3>Impor / Perbarui Master Kecamatan</h3><span class="muted small">Mendukung file Master Kecamatan.xlsx dengan kolom PROPINSI TOKO, KOTA TOKO, KECAMATAN TOKO, KELURAHAN TOKO, Kemendagri, Podes, dan DEPO COVER.</span></div></div><div class="mk-import-row"><input id="mkFile" type="file" accept=".xlsx,.xls,.xlsm"><button id="mkImportBtn" type="button" class="primary">Impor / Perbarui Master</button></div><div class="muted small">Impor menggabungkan berdasarkan kode Kemendagri. Bila DEPO COVER pada file kosong, nilai Depo Cover yang sudah ada di Master dipertahankan.</div></div>
    <div class="panel"><div class="panelhead"><div><h3>Daftar Kecamatan</h3><span class="muted small">Pilih satu atau beberapa kecamatan untuk mengisi pemetaan.</span></div><span class="pill" id="mkSelectedInfo">Belum ada pilihan.</span></div>
     <div class="filters mk-filters"><input id="mkSearch" placeholder="Cari kecamatan, kabupaten, kode Kemendagri, PODES, kelurahan…"><select id="mkProvince"><option value="">Semua Provinsi</option></select><select id="mkCounty"><option value="">Semua Kabupaten/Kota</option></select><select id="mkFilterDepot"><option value="">Semua Depo Cover</option></select><label class="mk-check"><input id="mkOnlyMissingDepot" type="checkbox"> Belum ada Depo Cover</label></div>
     <div class="mk-summary" id="mkSummary"></div><div class="actions mk-actions"><button id="mkSelectPage" type="button">Pilih halaman ini</button><button id="mkClearSelection" type="button">Kosongkan pilihan</button><label>Baris/halaman <select id="mkPageSize"><option>50</option><option>100</option><option>200</option></select></label><span id="mkPageInfo" class="muted small"></span></div>
     <div class="tablewrap"><table class="mk-table"><thead><tr><th>Pilih</th><th>Kecamatan / Kabupaten</th><th>Provinsi</th><th>Kemendagri</th><th>PODES</th><th>Depo Cover</th><th>Jumlah Kelurahan</th><th>Daftar Kelurahan</th></tr></thead><tbody id="mkRows"><tr><td colspan="8" class="muted">Memuat master…</td></tr></tbody></table></div><div class="actions mk-actions"><button id="mkPrev" type="button">Sebelumnya</button><button id="mkNext" type="button">Berikutnya</button></div>
    </div>
    <div class="panel"><div class="panelhead"><div><h3>Isi Pemetaan dari Kecamatan Terpilih</h3><span class="muted small">Aksi hanya menambah pemetaan yang belum ada. Pemetaan DA/ASP yang telah terisi tidak ditimpa.</span></div></div>
     <label class="mk-wil-label">Wilayah operasional (opsional)<input id="mkWilOverride" placeholder="Contoh: JTB / JTS"></label><div class="mk-action-grid">
      <div class="mk-action-card"><b>1. Depo Cover Master</b><label>Depo tujuan<select id="mkTargetDepot"><option value="">Gunakan Depo Cover pada Master</option></select></label><button id="mkSaveDepot" type="button">Simpan Depo Cover ke Master</button><small>Untuk menetapkan atau mengubah depo referensi pada kecamatan yang dipilih.</small></div>
      <div class="mk-action-card"><b>2. DA-KEC & Perubahan Area</b><button id="mkCreateDaKec" type="button">Buat slot DA-KEC kosong</button><small>Membuat lima slot tim AB2/AB3/AB4 yang belum ada. DA ASIS/TOBE tetap kosong agar diisi melalui Edit Kecamatan pada modul DA-KEC. Wilayah operasional opsional dari kolom di atas diterapkan ke baris baru; nilai Wil pada pemetaan lama hanya diisi bila masih kosong.</small></div>
      <div class="mk-action-card"><b>3. Area Cover</b><button id="mkCreateAreaCover" type="button">Tambahkan ke Area Cover</button><small>Menambah baris kecamatan jika belum ada untuk Depo Cover pada Master atau Depo tujuan di atas. Kolom penugasan DA tetap kosong.</small></div>
      <div class="mk-action-card"><b>4. Area ASP</b><label>Jenis pemetaan<select id="mkAspScenario"><option value="TOBE">ASP TOBE</option><option value="ASIS">ASP ASIS</option></select></label><label>Depo ASP tujuan<select id="mkAspDepot"><option value="">Pilih depo untuk Area ASP</option></select></label><label>ASP<select id="mkAspSelect"><option value="">Pilih ASP</option></select></label><button id="mkCreateAspArea" type="button">Tambahkan ke Area ASP</button><small>Memasukkan kecamatan terpilih ke cover ASP ASIS atau TOBE yang dipilih; duplikat pada ASP/depo yang sama dilewati.</small></div>
     </div>
    </div>
    <datalist id="mkDistrictDatalist"></datalist>`;
   if(coverPage)coverPage.after(section);else document.querySelector('main')?.append(section);
  }
  const style=document.createElement('style');style.textContent=`
   #${PAGE} .mk-intro p{margin:7px 0;color:var(--muted);font-size:12px;line-height:1.5}
   #${PAGE} .mk-status{margin-top:9px;padding:9px 11px;border-radius:8px;background:var(--soft);font-size:12px;color:var(--text)}
   #${PAGE} .mk-status.error{background:#fff1f2;color:#be123c}
   #${PAGE} .mk-import-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0}
   #${PAGE} .mk-import-row input{flex:1;min-width:220px}
   #${PAGE} .mk-filters{grid-template-columns:2fr repeat(3,minmax(150px,1fr)) auto}
   #${PAGE} .mk-check{display:flex;align-items:center;gap:7px;white-space:nowrap;font-size:12px}
   #${PAGE} .mk-check input{width:16px;min-height:16px}
   #${PAGE} .mk-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}
   #${PAGE} .mk-kpi{padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--soft);display:flex;flex-direction:column;gap:3px}
   #${PAGE} .mk-kpi b{font-size:20px;color:var(--text)}#${PAGE} .mk-kpi span{font-size:11px;color:var(--muted)}
   #${PAGE} .mk-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}
   #${PAGE} .mk-actions label{display:flex;align-items:center;gap:6px;font-size:11px}
   #${PAGE} .mk-actions select{width:auto;min-width:70px}
   #${PAGE} .mk-table{min-width:1050px}#${PAGE} .mk-table small{display:block;color:var(--muted);font-size:10px;margin-top:3px}
   #${PAGE} .mk-table details summary{cursor:pointer;color:var(--accent);font-size:11px}
   #${PAGE} .mk-villages{padding:7px;max-height:160px;overflow:auto;white-space:normal;font-size:10px;line-height:1.45}
   #${PAGE} .mk-wil-label{display:flex;flex-direction:column;gap:5px;max-width:320px;margin:0 0 10px;font-size:11px}#${PAGE} .mk-action-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
   #${PAGE} .mk-action-card{border:1px solid var(--line);background:var(--soft);padding:12px;border-radius:10px;display:flex;flex-direction:column;gap:8px;min-width:0}
   #${PAGE} .mk-action-card b{font-size:13px}#${PAGE} .mk-action-card small{color:var(--muted);line-height:1.45;font-size:10px}
   #${PAGE} .mk-action-card label{display:flex;flex-direction:column;gap:5px;font-size:11px}
   @media(max-width:760px){#${PAGE} .mk-filters{grid-template-columns:1fr 1fr!important}#${PAGE} .mk-filters input{grid-column:1/-1}#${PAGE} .mk-summary{grid-template-columns:1fr 1fr}#${PAGE} .mk-action-grid{grid-template-columns:1fr}#${PAGE} .mk-import-row button{width:100%}}
  `;
  document.head.append(style);
  mkBind();
 }
 window.v95MasterKecamatanEnsureReady=mkEnsureReady;
window.v95MasterKecamatanGetDistricts=()=>{
 if(!db)return [];
 mkEnsureLocalTable();
 return mkRows("SELECT province,county,district,kemendagri,COALESCE(NULLIF(TRIM(podes),''),'0') podes,depo_cover FROM master_kecamatan ORDER BY province,county,district");
};
const previousSetPage=window.setPage;
 if(typeof previousSetPage==='function'&&!window.__v95MasterKecamatanSetPageWrapped){
  window.setPage=function(page){previousSetPage(page);if(page===PAGE){const title=$mk('pageTitle');if(title){title.textContent='Master Kecamatan';if(title.nextElementSibling)title.nextElementSibling.textContent='Referensi kecamatan untuk DA-KEC, Perubahan Area, Area Cover, dan Area ASP.';}mkOpen().catch(error=>mkStatus(error.message||String(error),true));}else if(page==='pecahWilayah'||page==='trafficPage'){mkPrepareAutocomplete();}};
  window.__v95MasterKecamatanSetPageWrapped=true;
 }
 mkInstallUI();
})();
