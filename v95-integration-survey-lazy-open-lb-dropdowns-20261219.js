/* V95 Input Data Langganan Baru (LB) + Survey Langganan recap/export. */
(function v95InstallLbEntryModule(){
  if(window.__v95LbEntryModuleInstalled)return;
  window.__v95LbEntryModuleInstalled=true;
  const $=id=>document.getElementById(id);
  const PHOTO_CATS=['LRR','KTP','NPWP','SPC'];
  const PHOTO_META={LRR:{title:'Foto Toko',tag:'LRR'},KTP:{title:'Foto KTP',tag:'KTP'},NPWP:{title:'Foto NPWP',tag:'NPWP'},SPC:{title:'Foto Spesimen',tag:'SPC'}};
  const selectedFiles={LRR:null,KTP:null,NPWP:null,SPC:null};
  const previewUrls={LRR:'',KTP:'',NPWP:'',SPC:''};
  let lbCurrentRows=[];
  let lbDistrictCache=null,lbDistrictCacheDepot='';
  let lbDaCache=null,lbMasterCacheDb=null,lbMasterCacheRevision=-1;
  function syncMasterCacheVersion(){
    const currentDb=typeof db!=='undefined'?db:null;
    const revision=Number(window.__v95PerfRevision||0);
    if(currentDb!==lbMasterCacheDb||revision!==lbMasterCacheRevision){
      lbDistrictCache=null;lbDistrictCacheDepot='';lbDaCache=null;
      lbMasterCacheDb=currentDb;lbMasterCacheRevision=revision;
    }
  }
  let lbIsSaving=false;
  const esc=value=>typeof v95Esc==='function'?v95Esc(value):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function jakartaDateKey(){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;
  }
  function dateLabel(value){return typeof v95DateDisplay==='function'?v95DateDisplay(value):String(value||'');}
  function setStatus(message,error=false){const node=$('v95LbSubmitStatus');if(node){node.textContent=message||'';node.style.color=error?'var(--danger,#b42318)':'var(--muted)';}}
  function setRekapStatus(message,error=false){const node=$('v95LbRekapSummary');if(node){node.textContent=message||'';node.style.color=error?'var(--danger,#b42318)':'';}}
  function safeDistrict(raw){
    let label=String(raw??'').trim().replace(/\s+/g,' ');if(!label)return null;
    if(typeof v95CustomerDistrictDisplay==='function')label=v95CustomerDistrictDisplay(label);
    const m=label.match(/^(\d+)\s*[-.]\s*(.+)$/);if(!m)return null;
    let code=m[1];const name=m[2].trim().replace(/\s+/g,' ');
    if(/^0\d{2}$/.test(code))code=code.slice(1);
    if(/^\d$/.test(code))code=code.padStart(2,'0');
    if(!/^\d{2}$/.test(code)||!name)return null;
    return {code,name,label:`${code}-${name}`};
  }
  function getDistricts(depo=''){
    syncMasterCacheVersion();
    const depoKey=String(depo||$('v95LbDepot')?.value||'').trim().toUpperCase();
    if(lbDistrictCache&&lbDistrictCacheDepot===depoKey)return lbDistrictCache;
    if(!db)throw new Error('Database lokal CustomerStudio belum siap.');
    const map=new Map();
    const source=depoKey
      ?rows("SELECT kecamatan1,kecamatan2 FROM area_cover WHERE upper(trim(COALESCE(depo,'')))=upper(trim(?))",[depoKey])
      :rows('SELECT kecamatan1,kecamatan2 FROM area_cover');
    source.forEach(row=>['kecamatan1','kecamatan2'].forEach(key=>{
      const part=safeDistrict(row[key]);if(!part)return;
      const mapKey=part.code+'|'+part.name.toUpperCase();if(!map.has(mapKey))map.set(mapKey,part);
    }));
    lbDistrictCache=[...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'id'));
    lbDistrictCacheDepot=depoKey;
    return lbDistrictCache;
  }
  function getActiveDAs(){
    syncMasterCacheVersion();
    if(lbDaCache)return lbDaCache;
    if(!db)throw new Error('Database SQLite belum dibuka. Buka database terlebih dahulu.');
    if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
    lbDaCache=rows(`SELECT da_code,nama_da,depo,area,team,divisi,status_da,display_order FROM sales
      WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
      ORDER BY COALESCE(display_order,2147483647),da_code`);
    return lbDaCache;
  }
  function fillDaOptions(){
    const daSelect=$('v95LbDA');if(!daSelect)return;
    const depo=String($('v95LbDepot')?.value||'').trim().toUpperCase();
    if(!['2612-CLC','2613-PWK'].includes(depo)){daSelect.innerHTML='<option value="">Pilih Depo terlebih dahulu…</option>';return;}
    try{
      const das=getActiveDAs().filter(x=>String(x.depo||'').trim().toUpperCase()===depo);
      daSelect.innerHTML='<option value="">Pilih DA aktif…</option>'+das.map(x=>`<option value="${esc(x.da_code)}">${esc([x.da_code,x.nama_da,x.divisi].filter(Boolean).join(' · '))}</option>`).join('');
      if(!das.length)daSelect.innerHTML=`<option value="">Tidak ada DA aktif untuk ${esc(depo)}</option>`;
    }catch(e){daSelect.innerHTML='<option value="">Gagal memuat DA aktif</option>';setStatus(e.message||String(e),true);}
  }
  function fillMasterOptions(){
    const districtSelect=$('v95LbDistrict'),daSelect=$('v95LbDA');if(!districtSelect||!daSelect)return;
    try{
      const depo=String($('v95LbDepot')?.value||'').trim().toUpperCase();
      const districts=getDistricts(depo);
      districtSelect.innerHTML='<option value="">Pilih kecamatan dari Area Cover…</option>'+districts.map(x=>`<option value="${esc(x.code+'|'+x.name)}">${esc(x.label)}</option>`).join('');
      if(!districts.length)districtSelect.innerHTML=`<option value="">Area Cover ${depo?'untuk '+esc(depo)+' ':''}belum memiliki kecamatan berkode 2 digit</option>`;
    }catch(e){districtSelect.innerHTML='<option value="">Gagal memuat Area Cover</option>';setStatus(e.message||String(e),true);}
    fillDaOptions();
  }
  function clearPreview(cat){
    if(previewUrls[cat]){try{URL.revokeObjectURL(previewUrls[cat]);}catch(_){}previewUrls[cat]='';}
    const img=$('v95LbPreview'+cat),placeholder=$('v95LbPlaceholder'+cat);if(img){img.removeAttribute('src');img.style.display='none';}if(placeholder){placeholder.style.display='block';placeholder.textContent='Belum ada foto';}
    const name=$('v95LbName'+cat);if(name)name.textContent='Belum dipilih';
  }
  function setPhoto(cat,file){
    selectedFiles[cat]=null;clearPreview(cat);
    if(!file)return;
    if(!String(file.type||'').startsWith('image/')){setStatus(`${PHOTO_META[cat].title}: file harus berupa gambar.`,true);return;}
    if(file.size>20*1024*1024){setStatus(`${PHOTO_META[cat].title}: ukuran maksimal 20 MB.`,true);return;}
    selectedFiles[cat]=file;
    const name=$('v95LbName'+cat);if(name)name.textContent=`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`;
    const url=URL.createObjectURL(file);previewUrls[cat]=url;const img=$('v95LbPreview'+cat),placeholder=$('v95LbPlaceholder'+cat);if(img){img.src=url;img.style.display='block';}if(placeholder)placeholder.style.display='none';
    setStatus(`${PHOTO_META[cat].title} siap diunggah.`);
  }
  function resetForm(){
    $('v95LbEntryForm')?.reset();if($('v95LbDate'))$('v95LbDate').value=jakartaDateKey();
    PHOTO_CATS.forEach(cat=>{selectedFiles[cat]=null;clearPreview(cat);['Camera','Gallery'].forEach(which=>{const input=$('v95Lb'+which+cat);if(input)input.value='';});});
    setStatus('Form siap untuk input Langganan Baru berikutnya. Lengkapi Foto Toko, KTP, NPWP, dan Spesimen.');
  }
  async function ensureLbFolder(token){
    let folder=await v95GetSetting('drive_folder_lb');if(folder)return folder;
    const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!root)throw new Error('Folder utama Google Drive belum disetel pada v95-config.js.');
    folder=await v95DriveFindOrCreateFolder(token,root,'Foto LB');await v95SaveSetting('drive_folder_lb',folder);return folder;
  }
  function makePhotoName(shopName,category){return `Foto ${v95SafeName(shopName)}#${category}.jpg`;}
  async function submitForm(e){
    e?.preventDefault?.();if(lbIsSaving)return;
    const depo=String($('v95LbDepot')?.value||'').trim().toUpperCase(),shopName=String($('v95LbShopName')?.value||'').trim(),address=String($('v95LbAddress')?.value||'').trim(),districtValue=String($('v95LbDistrict')?.value||''),daCode=String($('v95LbDA')?.value||'').trim(),entryDate=String($('v95LbDate')?.value||'').trim();
    const districtParts=districtValue.split('|'),districtCode=districtParts[0]||'',districtName=districtParts.slice(1).join('|');
    if(!['2612-CLC','2613-PWK'].includes(depo)||!shopName||!address||!/^\d{2}$/.test(districtCode)||!districtName||!daCode||!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)){setStatus('Lengkapi Depo, Nama Toko, Alamat, Kecamatan, DA aktif, dan Tanggal.',true);return;}
    const missingPhotos=PHOTO_CATS.filter(cat=>!selectedFiles[cat]);if(missingPhotos.length){setStatus('Lengkapi foto berikut: '+missingPhotos.join(', ')+'.',true);return;}
    if(!v95Client||!v95Session||!v95CloudReady){setStatus('Login Supabase terlebih dahulu.',true);return;}
    if(!db){setStatus('Database SQLite belum dibuka.',true);return;}
    const da=getActiveDAs().find(x=>String(x.da_code).toUpperCase()===daCode.toUpperCase()&&String(x.depo||'').trim().toUpperCase()===depo);if(!da){setStatus('DA yang dipilih tidak aktif atau tidak termasuk Depo terpilih. Muat ulang daftar DA.',true);lbDaCache=null;return;}
    lbIsSaving=true;const btn=$('v95LbSubmit');if(btn)btn.disabled=true;
    const uploaded=[];let token='';
    try{
      // Start Google OAuth in the actual Save-button gesture before any awaits.
      const tokenPromise=v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture();
      setStatus('Menghubungkan Google Drive…');token=await tokenPromise;
      const folderId=await ensureLbFolder(token);
      const photos={LRR:null,KTP:null,NPWP:null,SPC:null};
      for(const cat of PHOTO_CATS){
        const file=selectedFiles[cat];if(!file)continue;
        setStatus(`Mengompres ${PHOTO_META[cat].title}…`);const blob=await v95CompressImage(file);
        const fileName=makePhotoName(shopName,cat);setStatus(`Mengunggah ${fileName} ke Google Drive…`);
        const result=await v95DriveUpload(token,folderId,fileName,blob);uploaded.push(result.id);
        photos[cat]={drive_file_id:result.id,file_name:fileName};
      }
      const daName=String(da.nama_da||'');
      const payload={owner_id:v95Session.user.id,depo,shop_name:shopName,address,district_code:districtCode,district_name:districtName,district_label:`${districtCode}-${districtName}`,da_code:String(da.da_code),da_name:daName,entry_date:entryDate,
        photo_lrr_drive_file_id:photos.LRR.drive_file_id,photo_lrr_file_name:photos.LRR.file_name,
        photo_ktp_drive_file_id:photos.KTP?.drive_file_id||null,photo_ktp_file_name:photos.KTP?.file_name||null,
        photo_npwp_drive_file_id:photos.NPWP?.drive_file_id||null,photo_npwp_file_name:photos.NPWP?.file_name||null,
        photo_spc_drive_file_id:photos.SPC?.drive_file_id||null,photo_spc_file_name:photos.SPC?.file_name||null,
        drive_folder_id:folderId,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      setStatus('Menyimpan data Langganan Baru ke Supabase…');
      const {data,error}=await v95Client.from('customer_lb_entries').insert(payload).select('id').single();
      if(error)throw new Error(error.message||'Gagal menyimpan data LB.');
      setStatus(`Data LB ${shopName} berhasil disimpan${data?.id?' · ID '+data.id:''}. Foto tersimpan di Google Drive/Foto LB.`);
      if(typeof toast==='function')toast(`Data Langganan Baru ${shopName} berhasil disimpan.`);
      resetForm();
      setStatus(`Data LB ${shopName} berhasil disimpan. Form siap untuk input berikutnya.`);
      if(typeof window.v95LoadLbDates==='function')await window.v95LoadLbDates(true);
    }catch(err){
      for(const id of uploaded){try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}}
      setStatus('Gagal menyimpan data LB: '+(err.message||err),true);
      console.error('Input Data LB:',err);
    }finally{lbIsSaving=false;if(btn)btn.disabled=false;}
  }
  async function fetchLbRows(date){
    if(!v95Client||!v95Session||!v95CloudReady)throw new Error('Login Supabase terlebih dahulu.');
    if(!date) return [];
    const all=[];let from=0;
    for(;;){
      const {data,error}=await v95Client.from('customer_lb_entries')
        .select('id,owner_id,depo,shop_name,address,district_code,district_name,district_label,da_code,da_name,entry_date,photo_lrr_drive_file_id,photo_lrr_file_name,photo_ktp_drive_file_id,photo_ktp_file_name,photo_npwp_drive_file_id,photo_npwp_file_name,photo_spc_drive_file_id,photo_spc_file_name,drive_folder_id,created_at,updated_at')
        .eq('owner_id',v95Session.user.id).eq('entry_date',date).order('created_at',{ascending:false}).range(from,from+499);
      if(error){if(/does not exist|schema cache|could not find the table/i.test(error.message||''))throw new Error('Tabel customer_lb_entries belum tersedia. Jalankan V95_LB_Entry_Migration.sql satu kali di Supabase.');throw new Error(error.message||'Gagal mengambil rekap LB.');}
      if(!data?.length)break;all.push(...data);from+=data.length;if(data.length<500)break;
    }
    return all;
  }
  async function loadDates(selectDefault=true){
    const select=$('v95LbExportDate');if(!select)return;
    if(!v95Client||!v95Session||!v95CloudReady){select.innerHTML='<option value="">Login Supabase dahulu</option>';setRekapStatus('Login Supabase terlebih dahulu untuk melihat data LB.',true);return;}
    const old=select.value;setRekapStatus('Mengambil daftar tanggal input LB…');
    try{
      const dateSet=new Set();let from=0;
      for(;;){const {data,error}=await v95Client.from('customer_lb_entries').select('entry_date').eq('owner_id',v95Session.user.id).order('entry_date',{ascending:false}).range(from,from+999);if(error){if(/does not exist|schema cache|could not find the table/i.test(error.message||''))throw new Error('Tabel customer_lb_entries belum tersedia. Jalankan V95_LB_Entry_Migration.sql satu kali di Supabase.');throw new Error(error.message||'Gagal mengambil tanggal LB.');}if(!data?.length)break;data.forEach(x=>{if(x.entry_date)dateSet.add(String(x.entry_date));});from+=data.length;if(data.length<1000)break;}
      const dates=[...dateSet].sort((a,b)=>b.localeCompare(a));select.innerHTML='<option value="">Pilih tanggal input LB…</option>'+dates.map(d=>`<option value="${esc(d)}">${esc(dateLabel(d))}</option>`).join('');
      if(old&&dateSet.has(old))select.value=old;else if(selectDefault&&dates.length)select.value=dates[0];
      if(select.value)await loadRekap();else{lbCurrentRows=[];$('v95LbRekapTable').innerHTML='';setRekapStatus('Belum ada data Langganan Baru yang tersimpan.');$('v95LbExportZip').disabled=true;}
    }catch(e){select.innerHTML='<option value="">Gagal memuat tanggal LB</option>';setRekapStatus(e.message||String(e),true);}
  }
  async function loadRekap(){
    const date=$('v95LbExportDate')?.value||'';if(!date){lbCurrentRows=[];$('v95LbRekapTable').innerHTML='';$('v95LbExportZip').disabled=true;setRekapStatus('Pilih tanggal input LB terlebih dahulu.');return;}
    const btn=$('v95LbLoadRekap');if(btn)btn.disabled=true;setRekapStatus('Mengambil rekap Langganan Baru…');
    try{
      lbCurrentRows=await fetchLbRows(date);renderRekap();
      const photoCount=lbCurrentRows.reduce((sum,r)=>sum+PHOTO_CATS.filter(cat=>r['photo_'+cat.toLowerCase()+'_drive_file_id']).length,0);
      setRekapStatus(`${lbCurrentRows.length.toLocaleString('id-ID')} data LB pada ${dateLabel(date)} · ${photoCount.toLocaleString('id-ID')} foto terdaftar.`);
    }catch(e){setRekapStatus(e.message||String(e),true);$('v95LbRekapTable').innerHTML='';$('v95LbExportZip').disabled=true;}
    finally{if(btn)btn.disabled=false;}
  }
  function renderRekap(){
    const host=$('v95LbRekapTable'),btn=$('v95LbExportZip');if(!host)return;if(btn)btn.disabled=!lbCurrentRows.length;
    if(!lbCurrentRows.length){host.innerHTML='<div class="hint" style="padding:12px">Belum ada data LB pada tanggal yang dipilih.</div>';return;}
    host.innerHTML=`<table><thead><tr><th>No</th><th>Tanggal</th><th>Depo</th><th>Nama Toko</th><th>Alamat</th><th>Kecamatan</th><th>Kode DA</th><th>Nama DA</th><th>Foto</th></tr></thead><tbody>${lbCurrentRows.map((r,i)=>{
      const photoStatus=PHOTO_CATS.map(cat=>{const field='photo_'+cat.toLowerCase()+'_drive_file_id';return `${cat}: ${r[field]?'✓':'—'}`;}).join(' · ');
      return `<tr><td>${i+1}</td><td>${esc(dateLabel(r.entry_date))}</td><td>${esc(r.depo||'')}</td><td><b>${esc(r.shop_name)}</b></td><td>${esc(r.address)}</td><td>${esc(r.district_label||`${r.district_code||''}-${r.district_name||''}`)}</td><td>${esc(r.da_code)}</td><td>${esc(r.da_name||'')}</td><td>${esc(photoStatus)}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
  function zipUniqueName(folder,name,seen){let base=String(name||'Foto.jpg'),candidate=base,n=2;while(seen.has(candidate.toLowerCase())){const dot=candidate.toLowerCase().lastIndexOf('.');candidate=dot>0?`${base.slice(0,dot)}_${n}${base.slice(dot)}`:`${base}_${n}`;n++;}seen.add(candidate.toLowerCase());return candidate;}
  async function exportZip(){
    const date=$('v95LbExportDate')?.value||'';if(!date){alert('Pilih tanggal input LB terlebih dahulu.');return;}if(!window.JSZip||!window.ExcelJS){alert('Library Excel/ZIP belum termuat. Muat ulang halaman dan periksa koneksi internet.');return;}
    if(!lbCurrentRows.length)await loadRekap();if(!lbCurrentRows.length)return;
    const list=lbCurrentRows.slice();const hasPhotos=list.some(r=>PHOTO_CATS.some(cat=>r['photo_'+cat.toLowerCase()+'_drive_file_id']));
    // Start Drive token request immediately in the Export button gesture.
    const tokenPromise=hasPhotos?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture()):Promise.resolve('');
    const button=$('v95LbExportZip');if(button)button.disabled=true;setRekapStatus('Menyiapkan workbook Excel dan ZIP foto…');
    try{
      const token=await tokenPromise;
      const wb=new ExcelJS.Workbook();wb.creator='CustomerStudio V95';wb.subject='Data Langganan Baru';wb.title=`Data LB ${dateLabel(date)}`;wb.created=new Date();
      const ws=wb.addWorksheet('Data LB');
      ws.columns=[
        {header:'Tanggal',key:'date',width:14},{header:'Depo',key:'depo',width:16},{header:'Nama Toko',key:'shop',width:30},{header:'Alamat',key:'address',width:42},
        {header:'Kecamatan',key:'district',width:24},{header:'Kode DA',key:'da',width:16},{header:'Nama DA',key:'daName',width:28},
        {header:'Foto Toko',key:'lrr',width:34},{header:'Foto KTP',key:'ktp',width:34},{header:'Foto NPWP',key:'npwp',width:34},{header:'Foto Spesimen',key:'spc',width:34}
      ];
      ws.addRows(list.map(r=>({date:new Date(`${r.entry_date}T00:00:00+07:00`),depo:r.depo||'',shop:r.shop_name,address:r.address,district:r.district_label||`${r.district_code}-${r.district_name}`,da:r.da_code,daName:r.da_name||'',lrr:r.photo_lrr_file_name||'',ktp:r.photo_ktp_file_name||'',npwp:r.photo_npwp_file_name||'',spc:r.photo_spc_file_name||''})));
      ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1F4E78'}};ws.getRow(1).alignment={vertical:'middle',horizontal:'center',wrapText:true};ws.getRow(1).height=26;
      ws.getColumn(1).numFmt='dd/mm/yyyy';ws.views=[{state:'frozen',ySplit:1}];ws.autoFilter={from:'A1',to:'K1'};
      ws.eachRow((row,rowNumber)=>{if(rowNumber>1){row.alignment={vertical:'top',wrapText:true};row.height=30;}});
      const workbookBuffer=await wb.xlsx.writeBuffer();const zip=new JSZip();zip.file(`Data_LB_${date.replaceAll('-','')}.xlsx`,workbookBuffer);const photoFolder=zip.folder('Foto LB');const failures=[],seen=new Set();let saved=0;
      const jobs=[];for(const r of list){for(const cat of PHOTO_CATS){const id=r['photo_'+cat.toLowerCase()+'_drive_file_id'];if(!id)continue;jobs.push({r,cat,id,name:r['photo_'+cat.toLowerCase()+'_file_name']||makePhotoName(r.shop_name,cat)});}}
      let next=0;const workers=Array.from({length:Math.min(3,jobs.length)},async()=>{while(next<jobs.length){const job=jobs[next++];try{const blob=await v95DriveDownload(job.id,token);const name=zipUniqueName(photoFolder,job.name,seen);photoFolder.file(name,blob);saved++;}catch(e){failures.push(`${job.name}: ${e.message||e}`);}}});await Promise.all(workers);
      const missingPhotos=list.flatMap(r=>PHOTO_CATS.filter(cat=>!r['photo_'+cat.toLowerCase()+'_drive_file_id']).map(cat=>`${r.shop_name}: belum ada ${cat}`));
      zip.file('README.txt',[`Data Langganan Baru (LB)`,`Tanggal: ${dateLabel(date)}`,`Jumlah data: ${list.length}`,`Jumlah foto berhasil diunduh: ${saved}`,`Foto gagal diunduh: ${failures.length}`,`Foto belum tersedia: ${missingPhotos.length}`,'','Workbook Data_LB berisi ringkasan data dan nama file foto.','Folder Foto LB berisi foto yang berhasil diunduh dari Google Drive.'].join('\r\n'));
      if(failures.length)zip.file('Foto_Gagal.txt',failures.join('\r\n'));if(missingPhotos.length)zip.file('Foto_Belum_Tersedia.txt',missingPhotos.join('\r\n'));
      setRekapStatus('Membuat ZIP…');const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Data_LB_${date.replaceAll('-','')}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      setRekapStatus(`Export selesai: ${list.length} data LB · ${saved} foto berhasil dimasukkan · ${failures.length} foto gagal.`);if(typeof toast==='function')toast(`Export Data LB ${dateLabel(date)} berhasil dibuat.`);
    }catch(e){setRekapStatus('Export ZIP gagal: '+(e.message||e),true);alert('Export Data LB gagal: '+(e.message||e));}
    finally{if(button)button.disabled=!lbCurrentRows.length;}
  }
  function bind(){
    const form=$('v95LbEntryForm');if(form&&!form.dataset.bound){form.dataset.bound='1';form.addEventListener('submit',submitForm);}
    if($('v95LbDate'))$('v95LbDate').value=jakartaDateKey();
    const depotSelect=$('v95LbDepot');if(depotSelect&&!depotSelect.dataset.bound){depotSelect.dataset.bound='1';depotSelect.addEventListener('change',()=>{const districtSelect=$('v95LbDistrict'),daSelect=$('v95LbDA');if(districtSelect)districtSelect.value='';if(daSelect)daSelect.value='';lbDistrictCache=null;lbDistrictCacheDepot='';fillMasterOptions();});}
    if(!window.__v95LbOpenDelegationBound){window.__v95LbOpenDelegationBound=true;document.addEventListener('click',event=>{const trigger=event.target?.closest?.('[data-v95-open-tool="v95LbEntryTool"]');if(trigger)setTimeout(fillMasterOptions,90);},true);}
    document.querySelectorAll('[data-v95-lb-pick]').forEach(btn=>{if(btn.dataset.bound)return;btn.dataset.bound='1';btn.addEventListener('click',()=>{const [cat,which]=btn.dataset.v95LbPick.split('-');$('v95Lb'+(which==='camera'?'Camera':'Gallery')+cat)?.click();});});
    PHOTO_CATS.forEach(cat=>['Camera','Gallery'].forEach(which=>{const input=$('v95Lb'+which+cat);if(input&&!input.dataset.bound){input.dataset.bound='1';input.addEventListener('change',e=>{const file=e.target.files?.[0]||null;if(file){$('v95Lb'+(which==='camera'?'Gallery':'Camera')+cat).value='';setPhoto(cat,file);}});}}));
    $('v95LbRefreshDates')?.addEventListener('click',()=>loadDates(true));$('v95LbLoadRekap')?.addEventListener('click',loadRekap);$('v95LbExportDate')?.addEventListener('change',loadRekap);$('v95LbExportZip')?.addEventListener('click',exportZip);
    const oldSetPage=window.setPage;if(typeof oldSetPage==='function'&&!window.__v95LbSetPageWrapped){window.__v95LbSetPageWrapped=true;window.setPage=function(page,...args){const result=oldSetPage.apply(this,[page,...args]);if(page==='surveyLangganan')setTimeout(()=>loadDates(true),120);return result;};}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
  window.v95LoadLbDates=loadDates;window.v95LoadLbRekap=loadRekap;window.v95LbReloadMasterOptions=fillMasterOptions;
  const invalidateMasterOptions=()=>{lbDistrictCache=null;lbDistrictCacheDepot='';lbDaCache=null;if($('v95LbEntryTool')?.classList.contains('v95-tool-popup-open'))fillMasterOptions();};
  window.addEventListener('v95:cloud-sync-applied',invalidateMasterOptions);
  window.addEventListener('v95:offline-update-applied',invalidateMasterOptions);
})();


/* CustomerStudio V95 — lazy Input Survey activation.
   Keep the Input Survey shell responsive on entry; build the active-customer index
   only when the user starts searching/filtering or asks to refresh. */
(function installV95SurveyLazyActivation(){
 'use strict';
 if(window.__v95SurveyLazyActivationV1)return;
 window.__v95SurveyLazyActivationV1=true;
 const $=id=>document.getElementById(id);
 let loadPromise=null,debounceTimer=0,lastDb=null,lastRevision=-1;
 const activeList=()=>typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null;
 const currentDb=()=>typeof db!=='undefined'?db:null;
 const revision=()=>Number(window.__v95PerfRevision||0);
 const pageActive=()=>$('inputSurveyPage')?.classList.contains('active');
 function paintReadyList(){
  const list=activeList();if(!Array.isArray(list))return false;
  const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo');
  if(count)count.textContent=Number(list.length).toLocaleString('id-ID');
  if(info)info.textContent='Daftar customer aktif dari cache perangkat · '+Number(list.length).toLocaleString('id-ID')+' customer unik.';
  if(typeof window.v95FieldRenderCustomerResults==='function')window.v95FieldRenderCustomerResults($('v95FieldSurveySearch')?.value||'');
  return true;
 }
 function ensureLoaded(force=false){
  const database=currentDb(),rev=revision(),list=activeList();
  if(!database||!(typeof v95CloudReady!=='undefined'&&v95CloudReady)){
   const info=$('v95FieldSurveySearchInfo');if(info)info.textContent='Menunggu database lokal selesai dibuka.';
   return Promise.resolve(false);
  }
  if(!force&&database===lastDb&&rev===lastRevision&&Array.isArray(list))return Promise.resolve(paintReadyList());
  if(loadPromise)return loadPromise;
  const refresh=window.v95FieldRefreshCustomers;
  if(typeof refresh!=='function')return Promise.resolve(false);
  const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo'),results=$('v95FieldSurveyCustomerResults');
  if(count)count.textContent='Memuat…';
  if(info)info.textContent='Menyiapkan daftar customer saat diperlukan…';
  if(results)results.innerHTML='<div class="muted small">Menyiapkan daftar customer aktif…</div>';
  loadPromise=Promise.resolve().then(()=>refresh.call(window,force)).then(result=>{
   const nowList=activeList();
   if(result!==false&&Array.isArray(nowList)){
    lastDb=currentDb();lastRevision=revision();paintReadyList();return true;
   }
   return false;
  }).catch(error=>{
   if(info)info.textContent='Gagal menyiapkan daftar customer: '+(error?.message||error);
   console.error('V95 Input Survey lazy activation:',error);return false;
  }).finally(()=>{loadPromise=null;});
  return loadPromise;
 }
 function scheduleLoad(force=false){
  clearTimeout(debounceTimer);
  debounceTimer=setTimeout(()=>{if(pageActive())ensureLoaded(force);},120);
 }
 const previousOpen=window.v95FieldOpenPage;
 window.v95FieldOpenPage=function(){
  const database=currentDb();
  if(!database||!(typeof v95CloudReady!=='undefined'&&v95CloudReady)){
   if(typeof previousOpen==='function')return previousOpen.apply(this,arguments);
   const info=$('v95FieldSurveySearchInfo');if(info)info.textContent='Menunggu database lokal selesai dibuka.';
   return false;
  }
  const list=activeList();
  if(database===lastDb&&revision()===lastRevision&&Array.isArray(list))return paintReadyList();
  const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo'),results=$('v95FieldSurveyCustomerResults');
  if(count)count.textContent='—';
  if(info)info.textContent='Input Survey siap. Daftar customer dimuat saat pencarian atau filter digunakan.';
  if(results)results.innerHTML='<div class="muted small">Ketik kode/nama customer atau buka filter untuk menyiapkan daftar customer.</div>';
  return true;
 };
 document.addEventListener('focusin',event=>{
  if(['v95FieldSurveySearch','v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan'].includes(event.target?.id))scheduleLoad(false);
 });
 document.addEventListener('input',event=>{if(event.target?.id==='v95FieldSurveySearch')scheduleLoad(false);});
 document.addEventListener('change',event=>{if(['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan'].includes(event.target?.id))scheduleLoad(false);});
 document.addEventListener('click',event=>{if(event.target?.closest?.('#v95FieldToggleMap,#v95FieldUseGpsForNearby'))scheduleLoad(false);});
 function invalidateAndReload(){
  lastDb=null;lastRevision=-1;
  try{if(typeof v95FieldActiveCustomers!=='undefined')v95FieldActiveCustomers=[];if(typeof v95FieldActiveAreas!=='undefined')v95FieldActiveAreas=[];}catch(_){}
  if(typeof window.__v95InvalidateSurveyCache==='function')window.__v95InvalidateSurveyCache();
  if(pageActive())setTimeout(()=>ensureLoaded(true),260);
 }
 window.addEventListener('v95:cloud-sync-applied',invalidateAndReload);
 window.addEventListener('v95:offline-update-applied',invalidateAndReload);
 window.v95EnsureSurveyCustomersLoaded=ensureLoaded;
})();
