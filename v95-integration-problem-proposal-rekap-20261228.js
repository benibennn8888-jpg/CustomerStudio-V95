/* V95: Rekap Usulan Toko Bermasalah — DA aktif, edit/hapus, Excel LL Update + foto ZIP. */
(function v95InstallProblemProposalRekap(){
  if(typeof window.v95LoadProblemProposalRekap==='function')return;
  const $=id=>document.getElementById(id);
  function problemRekapOwnerId(){
    let context={};
    try{context=window.v95GetAccessContext?.()||{};}catch(_){}
    return String(context.owner_id||context.access?.owner_id||context.profile?.owner_id||v95Session?.user?.id||'').trim();
  }
  const esc=v=>typeof v95Esc==='function'?v95Esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const problemOptions=typeof V95_FIELD_SURVEY_PROBLEM_OPTIONS!=='undefined'&&Array.isArray(V95_FIELD_SURVEY_PROBLEM_OPTIONS)?V95_FIELD_SURVEY_PROBLEM_OPTIONS:['Tutup Permanen','Bangkrut','Alih Usaha','Toko Kecewa','Tidak Mau Update KTP','Tidak Potensi','Tidak Potensi Satu Divisi','Toko Kasus','Fiktif','Blacklist','LTT'];
  let allRows=[],filteredRows=[],editing=null,activeDaCache=null,photoPreviewUrl='',loading=false;
  const LL_HEADERS=['Customer','Nama Customer','Alamat','Kecamatan','Kelurahan','LK','NUK','HP','Minggu','DA','Kd DA','DEPO','AREA','TEAM','URUT','Titik GPS','HB','No. Identitas','Status Customer','Tipe Rute','DIV'];
  const LL_WIDTHS=[14,28,34,20,23,13,12,8,12,27,13,15,19,18,9,22,10,22,16,13,10];
  function status(message,error=false){const el=$('v95ProblemRekapStatus');if(el){el.textContent=message||'';el.style.color=error?'#b42318':'';}}
  function localDateText(value){if(!value)return'—';const d=new Date(value);if(!Number.isFinite(d.getTime()))return String(value);return d.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});}
  function effectiveProblemReason(record){return String(record&&record._effective_problem_reason||record&&record.problem_reason||'—');}
  function applyEffectiveCustomerCategories(list){
    const groups=new Map();
    (list||[]).forEach(record=>{
      const key=String(record.customer_code||'');
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(record);
    });
    groups.forEach(records=>{
      const resolver=window.CDS_V95_PROBLEM_PROPOSAL_HISTORY_RULES?.resolveCustomerCategory;
      let category='';
      if(typeof resolver==='function')category=resolver(records,'',[]).category||'';
      if(!category){
        const ordered=records.slice().sort((a,b)=>(Date.parse(a.created_at)||Infinity)-(Date.parse(b.created_at)||Infinity));
        category=String(ordered.find(row=>String(row.problem_reason||'').trim())?.problem_reason||'');
        const codes=new Set(records.map(row=>String(row.proposed_da_code||'').trim().toUpperCase()).filter(Boolean));
        if(category==='Tidak Potensi'||category==='Tidak Potensi Satu Divisi')category=codes.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';
      }
      records.forEach(record=>{record._effective_problem_reason=category||record.problem_reason||'';});
    });
  }
  function localDateKey(value){if(!value)return'';const d=new Date(value);if(!Number.isFinite(d.getTime()))return String(value).slice(0,10);const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}
  function activeDAs(){
    if(activeDaCache)return activeDaCache;
    if(!db)throw new Error('Database SQLite belum dibuka.');
    if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
    activeDaCache=rows(`SELECT da_code,nama_da,depo,area,team,divisi,urut,status_da,display_order FROM sales
      WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
      ORDER BY COALESCE(display_order,2147483647),da_code`);
    return activeDaCache;
  }
  function daLabel(x){return [x.da_code,x.nama_da,x.depo,x.divisi].filter(Boolean).join(' · ');}
  function setSelectOptions(select,selected=''){
    const list=activeDAs();select.innerHTML='<option value="">Pilih DA aktif…</option>'+list.map(x=>`<option value="${esc(x.da_code)}">${esc(daLabel(x))}</option>`).join('');
    if(selected&&list.some(x=>String(x.da_code).toUpperCase()===String(selected).toUpperCase()))select.value=String(selected);
  }
  function getFiltered(){
    const q=String($('v95ProblemRekapSearch')?.value||'').trim().toLowerCase();
    const from=$('v95ProblemRekapFrom')?.value||'',to=$('v95ProblemRekapTo')?.value||'';
    return allRows.filter(r=>{
      const date=localDateKey(r.created_at);
      if(from&&date<from)return false;if(to&&date>to)return false;
      if(q&&!([r.customer_code,r.customer_label,r.proposed_da_code,r.proposed_da_name,effectiveProblemReason(r),r.other_reason].some(x=>String(x||'').toLowerCase().includes(q))))return false;
      return true;
    });
  }
  function render(){
    filteredRows=getFiltered();const host=$('v95ProblemRekapTable'),btn=$('v95ProblemRekapExport');if(btn)btn.disabled=!filteredRows.length;
    if(!host)return;
    if(!filteredRows.length){host.innerHTML='<div class="hint" style="padding:12px">Tidak ada usulan yang cocok dengan filter.</div>';return;}
    host.innerHTML=`<table><thead><tr><th>No</th><th>Tanggal</th><th>Customer</th><th>Kode DA Usulan</th><th>Nama DA</th><th>Keterangan</th><th>Alasan lainnya</th><th>Foto</th><th>Aksi</th></tr></thead><tbody>${filteredRows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(localDateText(r.created_at))}</td><td><b>${esc(r.customer_code)}</b><br>${esc(r.customer_label||'')}</td><td>${esc(r.proposed_da_code||'—')}</td><td>${esc(r.proposed_da_name||'—')}</td><td>${esc(effectiveProblemReason(r))}</td><td>${esc(r.other_reason||'—')}</td><td>${esc(r.photo_file_name||`${r.customer_code}.jpg`)}</td><td><div class="v95-problem-rekap-actions"><button type="button" data-v95-problem-edit="${esc(r.id)}">Edit</button><button type="button" class="danger" data-v95-problem-delete="${esc(r.id)}">Hapus</button></div></td></tr>`).join('')}</tbody></table>`;
  }
  async function load(){
    if(loading)return;
    if(!v95Client||!v95CloudReady||!v95Session){status('Sesi database belum siap. Muat ulang setelah status Turso Online.',true);return;}
    const tenantOwner=String(problemRekapOwnerId()||'').trim();
    if(!tenantOwner){status('Identitas pemilik data belum siap. Periksa sesi login dan hak akses akun.',true);return;}
    const button=$('v95ProblemRekapLoad');if(button)button.disabled=true;
    loading=true;
    status('Mengambil rekap usulan dari database cloud untuk pemilik data aktif…');
    try{
      const result=[];let from=0;
      for(;;){
        const {data,error}=await v95Client.from('customer_problem_proposals')
          .select('id,owner_id,customer_code,customer_label,proposed_da_code,proposed_da_name,problem_reason,other_reason,photo_drive_file_id,photo_file_name,drive_folder_id,created_at,updated_at')
          .eq('owner_id',tenantOwner)
          .order('created_at',{ascending:false})
          .range(from,from+999);
        if(error){
          if(/proposed_da_code|column/i.test(error.message||''))throw new Error('Kolom Kode DA Usulan belum tersedia. Jalankan V95_Tool_Usulan_Toko_Bermasalah_DA_Rekap_Migration.sql satu kali.');
          throw new Error('Gagal membaca customer_problem_proposals: '+(error.message||'kesalahan database tidak diketahui.'));
        }
        if(!data?.length)break;
        result.push(...data);from+=data.length;
        if(data.length<1000)break;
      }
      allRows=result;applyEffectiveCustomerCategories(allRows);render();
      status(result.length
        ?`${result.length.toLocaleString('id-ID')} usulan ditemukan pada pemilik data aktif. ${filteredRows.length.toLocaleString('id-ID')} sesuai filter.`
        :'0 usulan ditemukan pada pemilik data aktif. Tidak ada record yang dihapus oleh proses Muat Rekap. Jika sebelumnya pernah ada, periksa akun Owner yang digunakan dan status migrasi tabel customer_problem_proposals.');
    }catch(e){
      // Keep the last successful result on screen; a temporary network or
      // permission failure must not be mistaken for an empty/deleted archive.
      status('Rekap tidak dapat dimuat: '+(e.message||String(e)),true);
    }finally{
      loading=false;if(button)button.disabled=false;
    }
  }
  function openEditor(id){
    const record=allRows.find(x=>String(x.id)===String(id));if(!record)return;
    if(!db){alert('Buka database SQLite terlebih dahulu untuk memuat daftar DA aktif.');return;}
    try{
      editing=record;activeDaCache=null;setSelectOptions($('v95ProblemProposalEditDA'),record.proposed_da_code||'');
      $('v95ProblemProposalEditReason').innerHTML='<option value="">Pilih keterangan…</option>'+problemOptions.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
      $('v95ProblemProposalEditReason').value=effectiveProblemReason(record)||'';$('v95ProblemProposalEditOther').value=record.other_reason||'';
      $('v95ProblemProposalEditCustomer').textContent=`${record.customer_code} — ${record.customer_label||''}`;
      $('v95ProblemProposalEditPhoto').value='';$('v95ProblemProposalEditPhotoName').textContent=`Foto saat ini: ${record.photo_file_name||record.customer_code+'.jpg'}. Pilih file hanya jika ingin mengganti foto.`;
      $('v95ProblemProposalEditStatus').textContent='Perubahan disimpan ke Supabase; foto pengganti akan memperbarui file di Google Drive.';
      $('v95ProblemProposalEditModal').classList.add('show');
    }catch(e){alert('Gagal membuka edit usulan: '+(e.message||e));}
  }
  function closeEditor(){editing=null;$('v95ProblemProposalEditModal')?.classList.remove('show');}
  async function saveEdit(e){
    e.preventDefault();if(!editing)return;
    const daCode=String($('v95ProblemProposalEditDA').value||'').trim(),reason=String($('v95ProblemProposalEditReason').value||'').trim(),other=String($('v95ProblemProposalEditOther').value||'').trim(),photo=$('v95ProblemProposalEditPhoto').files?.[0]||null;
    const da=activeDAs().find(x=>String(x.da_code).toUpperCase()===daCode.toUpperCase());
    if(!da){$('v95ProblemProposalEditStatus').textContent='Pilih Kode DA Usulan yang masih aktif.';return;}
    if(!problemOptions.includes(reason)){$('v95ProblemProposalEditStatus').textContent='Pilih Keterangan toko bermasalah.';return;}
    const save=$('v95ProblemProposalEditSave');save.disabled=true;$('v95ProblemProposalEditStatus').textContent='Menyimpan perubahan…';
    try{
      let newPhotoId=editing.photo_drive_file_id||'';let token='';
      if(photo){
        if(!String(photo.type||'').startsWith('image/'))throw new Error('File pengganti harus berupa foto.');
        if(photo.size>20*1024*1024)throw new Error('Ukuran foto maksimal 20 MB.');
        token=v95GoogleTokenIsValid()?v95GoogleAccessToken:await v95RequestGoogleTokenFromGesture();
        const blob=await v95CompressImage(photo);const fileName=`${editing.customer_code}.jpg`;
        if(newPhotoId){
          const response=await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(newPhotoId)}?uploadType=media`,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'image/jpeg'},body:blob});
          if(!response.ok){let msg='';try{msg=(await response.json()).error?.message||''}catch(_){}throw new Error(msg||`Gagal memperbarui foto Google Drive (${response.status}).`);}
        }else{
          let folder=editing.drive_folder_id||'';
          if(!folder){const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!root)throw new Error('Folder Drive utama belum disetel.');folder=await v95DriveFindOrCreateFolder(token,root,'Toko Bermasalah');}
          const up=await v95DriveUpload(token,folder,fileName,blob);newPhotoId=up.id;editing.drive_folder_id=folder;
        }
      }
      const customerRows=allRows.filter(row=>String(row.customer_code)===String(editing.customer_code));
    const uniqueDaCodes=new Set(customerRows.map(row=>String(row.proposed_da_code||'').trim().toUpperCase()).filter(Boolean));uniqueDaCodes.add(String(da.da_code).trim().toUpperCase());
    const normalizedReason=(reason==='Tidak Potensi'||reason==='Tidak Potensi Satu Divisi')?(uniqueDaCodes.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi'):reason;
    const update={proposed_da_code:String(da.da_code),proposed_da_name:String(da.nama_da||''),problem_reason:normalizedReason,other_reason:other||null,updated_at:new Date().toISOString()};
      if(photo){update.photo_drive_file_id=newPhotoId;update.photo_file_name=`${editing.customer_code}.jpg`;}
      if(!v95Client||!v95Session)throw new Error('Sesi Supabase tidak tersedia.');
      const {error}=await v95Client.from('customer_problem_proposals').update(update).eq('id',editing.id).eq('owner_id',problemRekapOwnerId());
      if(error)throw new Error(error.message||'Gagal menyimpan perubahan.');
      const harmonize=await v95Client.from('customer_problem_proposals').update({problem_reason:normalizedReason}).eq('customer_code',editing.customer_code).eq('owner_id',problemRekapOwnerId());
      if(harmonize.error)throw new Error('Baris yang diedit tersimpan, tetapi penyamaan keterangan semua DA gagal: '+(harmonize.error.message||'kesalahan database'));
      if(photo&&editing.photo_drive_file_id&&newPhotoId!==editing.photo_drive_file_id){try{await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(editing.photo_drive_file_id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}}
      closeEditor();toast('Usulan toko bermasalah berhasil diperbarui.');await load();
    }catch(err){$('v95ProblemProposalEditStatus').textContent='Gagal menyimpan: '+(err.message||err);}
    finally{save.disabled=false;}
  }
  async function deleteRow(id){
    const r=allRows.find(x=>String(x.id)===String(id));if(!r)return;
    if(!confirm(`Hapus usulan ${r.customer_code} — ${r.customer_label||''} beserta foto Google Drive-nya? Data customer dan hasil Input Survey tidak dihapus.`))return;
    try{
      // Start Drive OAuth immediately from the delete-button gesture. If it fails,
      // keep the Supabase row intact instead of deleting only half the record.
      const tokenPromise=r.photo_drive_file_id?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture()):Promise.resolve('');
      const token=await tokenPromise;
      const {error}=await v95Client.from('customer_problem_proposals').delete().eq('id',r.id).eq('owner_id',problemRekapOwnerId());
      if(error)throw new Error(error.message||'Gagal menghapus usulan.');
      let warning='';
      if(r.photo_drive_file_id){
        const resp=await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(r.photo_drive_file_id)}`,{method:'DELETE',headers:{Authorization:'Bearer '+token}});
        if(!resp.ok&&resp.status!==404){let msg='';try{msg=(await resp.json()).error?.message||''}catch(_){}warning=' Data usulan terhapus, tetapi foto Google Drive belum terhapus: '+(msg||resp.status);}
      }
      toast('Usulan dihapus.'+warning);await load();
    }catch(e){alert('Hapus usulan gagal: '+(e.message||e));}
  }
  function addWorkbookRows(ws,headers,rowsData,widths){
    ws.columns=headers.map((header,i)=>({header,key:'c'+i,width:widths[i]||18}));
    const numericColumns=new Set([5,7,14,16]); // LK, HP, URUT, HB follow the numeric types in LL Update.xlsx.
    rowsData.forEach(r=>ws.addRow(r.map((v,i)=>{if(v==null||v==='')return'';if(numericColumns.has(i)&&Number.isFinite(Number(v)))return Number(v);return String(v);})));
    if(ws.name==='LL Update'){ws.getColumn(6).numFmt='#,##0';ws.getColumn(8).numFmt='0';ws.getColumn(15).numFmt='0';ws.getColumn(17).numFmt='#,##0';}
    const h=ws.getRow(1);h.height=24;h.font={bold:true,color:{argb:'FF000000'}};h.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFC000'}};h.alignment={vertical:'middle',horizontal:'center',wrapText:true};
    ws.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,rowsData.length+1),column:headers.length}};ws.views=[{state:'frozen',ySplit:1}];
    ws.eachRow((row,rowNumber)=>{if(rowNumber>1){row.height=20;row.alignment={vertical:'middle',wrapText:false};}});
  }
  function customerAssignmentsFor(codes,proposalRows){
    const customers=new Map(),assignments=new Map(),sales=new Map();
    for(let i=0;i<codes.length;i+=400){const batch=codes.slice(i,i+400),ph=batch.map(()=>'?').join(',');
      rows(`SELECT * FROM customers WHERE customer_code IN (${ph})`,batch).forEach(x=>customers.set(String(x.customer_code),x));
      rows(`SELECT * FROM assignments WHERE customer_code IN (${ph}) ORDER BY assignment_id`,batch).forEach(x=>{const k=String(x.customer_code);if(!assignments.has(k))assignments.set(k,[]);assignments.get(k).push(x);});
    }
    const daCodes=[...new Set(proposalRows.map(x=>String(x.proposed_da_code||'').trim()).filter(Boolean))];
    for(let i=0;i<daCodes.length;i+=400){const batch=daCodes.slice(i,i+400),ph=batch.map(()=>'?').join(',');rows(`SELECT * FROM sales WHERE da_code IN (${ph})`,batch).forEach(x=>sales.set(String(x.da_code).toUpperCase(),x));}
    return {customers,assignments,sales};
  }
  function llRow(p,maps){
    const code=String(p.customer_code||''),c=maps.customers.get(code)||{},alist=maps.assignments.get(code)||[];
    const a=alist.find(x=>String(x.da_code||'').toUpperCase()===String(p.proposed_da_code||'').toUpperCase())||alist[0]||{};
    const da=maps.sales.get(String(p.proposed_da_code||'').toUpperCase())||{};
    let name=String(c.customer_label||p.customer_label||code);if(name.toLowerCase().startsWith(code.toLowerCase()))name=name.slice(code.length).replace(/^[-\s]+/,'').trim();
    let daName=String(da.nama_da||p.proposed_da_name||'');if(daName&&!daName.toUpperCase().startsWith(String(p.proposed_da_code||'').toUpperCase()))daName=`${p.proposed_da_code}-${daName}`;
    let gps=c.gps||a.gps||'';try{if(typeof formatGpsForExport==='function')gps=formatGpsForExport(gps);}catch(_){}
    return [code,name,a.alamat||c.alamat||'',a.kecamatan||c.kecamatan||'',a.kelurahan||c.kelurahan||'',a.lk??c.lk??'',a.nuk??c.nuk??'',a.hp??'',a.minggu??'',daName,p.proposed_da_code||'',da.depo||a.depo||'',da.area||a.area||'',da.team||a.team||'',da.urut||a.urut||'',gps,a.hb??'',c.no_identitas||'',c.status_customer||a.status_customer||'',a.tipe_rute||'',da.divisi||a.divisi||''];
  }
  async function exportZip(){
    if(!filteredRows.length){alert('Tidak ada usulan untuk diekspor.');return;}
    if(!db){alert('Buka database SQLite sebelum export agar 21 kolom LL Update dapat diisi.');return;}
    if(!window.ExcelJS||!window.JSZip){alert('Library Excel/ZIP belum termuat. Periksa koneksi lalu refresh.');return;}
    const btn=$('v95ProblemRekapExport');btn.disabled=true;status('Menyiapkan workbook LL Update dan foto dari Google Drive…');
    try{
      const list=filteredRows.slice().sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
      const codes=[...new Set(list.map(x=>String(x.customer_code)))];const maps=customerAssignmentsFor(codes,list);
      const uniquePhotos=new Map();for(const p of list){const code=String(p.customer_code);if(p.photo_drive_file_id){const prior=uniquePhotos.get(code);const t=new Date(p.updated_at||p.created_at||0).getTime()||0;const pt=prior?(new Date(prior.updated_at||prior.created_at||0).getTime()||0):0;if(!prior||t>=pt)uniquePhotos.set(code,p);}}
      // Request Drive scope before the first awaited workbook/network operation.
      const hasPhotos=uniquePhotos.size>0;const driveTokenPromise=hasPhotos?(v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture()):Promise.resolve('');
      const driveToken=await driveTokenPromise;
      const wb=new ExcelJS.Workbook();wb.creator='CustomerStudio V95';wb.subject='Rekap Usulan Toko Bermasalah';wb.title='LL Update - Toko Bermasalah';wb.created=new Date();
      const ws=wb.addWorksheet('LL Update');addWorkbookRows(ws,LL_HEADERS,list.map(p=>llRow(p,maps)),LL_WIDTHS);
      const detail=wb.addWorksheet('Rekap Usulan');
      const detailHeaders=['Tanggal Usulan','Customer','Nama Customer','Kode DA Usulan','Nama DA Usulan','Keterangan','Alasan Lainnya','Foto'];
      const detailRows=list.map(p=>[localDateText(p.created_at),p.customer_code,p.customer_label||'',p.proposed_da_code||'',p.proposed_da_name||'',effectiveProblemReason(p),p.other_reason||'',`${p.customer_code}.jpg`]);
      addWorkbookRows(detail,detailHeaders,detailRows,[22,14,28,16,28,28,42,20]);
      const xlsx=await wb.xlsx.writeBuffer();
      const zip=new JSZip();zip.file('LL_Update_Toko_Bermasalah.xlsx',xlsx);const photosFolder=zip.folder('Foto Toko Bermasalah');const missing=[];let saved=0;
      const jobs=[...uniquePhotos.entries()];let next=0;
      const workers=Array.from({length:Math.min(3,jobs.length)},async()=>{while(next<jobs.length){const [code,p]=jobs[next++];try{const blob=await v95DriveDownload(p.photo_drive_file_id,driveToken);photosFolder.file(`${code}.jpg`,blob);saved++;}catch(e){missing.push(`${code}.jpg — ${e.message||e}`);}}});await Promise.all(workers);
      const dateStamp=new Date().toISOString().slice(0,10).replaceAll('-','');
      zip.file('README.txt',[`Rekap Usulan Toko Bermasalah`,`Jumlah baris usulan: ${list.length}`,`Jumlah foto customer unik: ${uniquePhotos.size}`,`Foto berhasil dimasukkan: ${saved}`,`Foto gagal: ${missing.length}`,'','Workbook: LL_Update_Toko_Bermasalah.xlsx','Sheet LL Update berisi 21 kolom mengikuti workbook LL Update.xlsx.','Sheet Rekap Usulan berisi rincian keterangan, alasan, DA usulan, tanggal, dan nama file foto.','Foto disimpan pada folder Foto Toko Bermasalah dengan nama kode_customer.jpg.'].join('\r\n'));
      if(missing.length)zip.file('Foto_Gagal.txt',missing.join('\r\n'));
      status('Membuat ZIP…');const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Usulan_Toko_Bermasalah_${dateStamp}.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      status(`Export selesai: ${list.length} baris, ${saved} foto berhasil, ${missing.length} foto gagal.`);toast(`ZIP usulan toko bermasalah berhasil dibuat (${saved} foto).`);
    }catch(e){status('Export gagal: '+(e.message||e),true);alert('Export gagal: '+(e.message||e));}
    finally{btn.disabled=!filteredRows.length;}
  }
  function bind(){
    const panel=$('v95ProblemProposalRekapPanel');if(!panel||panel.dataset.v95Bound)return;panel.dataset.v95Bound='1';
    $('v95ProblemRekapNewProposal')?.addEventListener('click',()=>{
      // Close the recap first so its backdrop/z-index cannot cover the proposal form.
      const close=$('v95ProblemProposalRekapPanel')?.querySelector('[data-v95-survey-utility-close]');
      if(close)close.click();
      const open=window.CDS_V95OpenInputSurveyTool;
      if(typeof open==='function'&&open('v95ProblemProposalTool'))return;
      // Compatibility fallback for a page still running the previous popup bundle.
      const launcher=document.querySelector('[data-v95-open-tool="v95ProblemProposalTool"]');
      if(launcher){launcher.click();return;}
      status('Tool Usulan Toko Bermasalah belum siap dibuka. Muat ulang CustomerStudio setelah database selesai dimuat.',true);
    });
    $('v95ProblemRekapLoad')?.addEventListener('click',load);$('v95ProblemRekapExport')?.addEventListener('click',exportZip);
    ['v95ProblemRekapSearch','v95ProblemRekapFrom','v95ProblemRekapTo'].forEach(id=>$(id)?.addEventListener('input',render));
    $('v95ProblemRekapTable')?.addEventListener('click',e=>{const edit=e.target.closest('[data-v95-problem-edit]'),del=e.target.closest('[data-v95-problem-delete]');if(edit)openEditor(edit.dataset.v95ProblemEdit);if(del)deleteRow(del.dataset.v95ProblemDelete);});
    $('v95ProblemProposalEditClose')?.addEventListener('click',closeEditor);$('v95ProblemProposalEditCancel')?.addEventListener('click',closeEditor);
    $('v95ProblemProposalEditForm')?.addEventListener('submit',saveEdit);
    $('v95ProblemProposalEditPhoto')?.addEventListener('change',e=>{$('v95ProblemProposalEditPhotoName').textContent=e.target.files?.[0]?`Foto pengganti: ${e.target.files[0].name}`:`Foto lama tetap digunakan.`;});
    const oldSetPage=window.setPage;if(typeof oldSetPage==='function'&&!window.__v95ProblemRekapSetPageWrapped){window.__v95ProblemRekapSetPageWrapped=true;window.setPage=function(page,...args){const result=oldSetPage.apply(this,[page,...args]);if(page==='surveyLangganan')setTimeout(()=>load(),100);return result;};}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
  window.v95LoadProblemProposalRekap=load;
  window.__v95ProblemProposalRekapStandaloneV1=true;
})();
