/* Problem Proposal reason options are owned by this tool, not borrowed from the Survey module scope. */
(function(root){
  'use strict';
  const fallback=["Tutup Permanen","Bangkrut","Alih Usaha","Toko Kecewa","Tidak Mau Update KTP","Tidak Potensi","Tidak Potensi Satu Divisi","Toko Kasus","Fiktif","Blacklist","LTT"];
  const choices=Array.isArray(root.CDS_V95_PROBLEM_REASON_OPTIONS)&&root.CDS_V95_PROBLEM_REASON_OPTIONS.length
    ?root.CDS_V95_PROBLEM_REASON_OPTIONS.slice()
    :fallback;
  root.CDS_V95_PROBLEM_REASON_OPTIONS=choices;
  root.CDS_V95EnsureProblemReasonOptions=function(){
    const select=document.getElementById('v95ProblemReason');
    if(!select)return false;
    const existing=new Set(Array.from(select.options||[]).map(option=>String(option.value||'')));
    choices.forEach(value=>{
      if(existing.has(value))return;
      const option=document.createElement('option');
      option.value=value;option.textContent=value;select.appendChild(option);
    });
    select.disabled=false;
    return choices.length>0;
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',root.CDS_V95EnsureProblemReasonOptions,{once:true});
  else root.CDS_V95EnsureProblemReasonOptions();
})(window);

/* CustomerStudio V95 — independent fallback installer for Tool Usulan Toko Bermasalah.
   Loaded after the core CustomerStudio database runtime and before the V3 input listener.
   The matching installer embedded in the optional integration bundle remains guarded;
   this file supplies the same API when that bundle did not export it.
*/
/* Standalone V4 installer — Tool Usulan Toko Bermasalah.
   This copy is a load-order fallback so the proposal search API remains available
   even if the larger optional integration bundle fails to initialize.
   It reads current active customers from CustomerStudio's local `customers` table.
*/
(function v95InstallProblemProposalTool(){
  // V3 must still initialize when an earlier V2 installer already ran.
  // The previous guard returned before exporting the search/select APIs used
  // by the standalone V3 listener, leaving the input permanently idle.
  if(window.__v95ProblemProposalToolInstalledV3 &&
     typeof window.CDS_V95ProblemProposalSearchV3==='function' &&
     typeof window.CDS_V95ProblemProposalSelectV3==='function')return;
  window.__v95ProblemProposalToolInstalledV3=true;
  const problemReasonOptions=Array.isArray(window.CDS_V95_PROBLEM_REASON_OPTIONS)?window.CDS_V95_PROBLEM_REASON_OPTIONS:["Tutup Permanen","Bangkrut","Alih Usaha","Toko Kecewa","Tidak Mau Update KTP","Tidak Potensi","Tidak Potensi Satu Divisi","Toko Kasus","Fiktif","Blacklist","LTT"];
  let selected=null,selectedFile=null,searchTimer=null,previewUrl='',searchSequence=0,proposalHistory=[],historyLoadError='',historyLoading=false,submitting=false,selectionSequence=0,historyPhotoUrls=[],proposalCategoryChoice='';
  const byId=id=>document.getElementById(id);
  const escText=value=>typeof v95Esc==='function'?v95Esc(value):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cleanLabel=row=>{
    const code=String(row?.customer_code||'').trim();
    let label=String(row?.customer_label||code).trim();
    if(code&&label.toLowerCase().startsWith(code.toLowerCase()))label=label.slice(code.length).replace(/^[-\\s]+/,'').trim();
    return label||code;
  };
  function setInfo(message,isError=false){const el=byId('v95ProblemSubmitStatus');if(el){el.textContent=message||'';el.style.color=isError?'var(--danger,#b42318)':'var(--muted)';}}
  const historyRules=window.CDS_V95_PROBLEM_PROPOSAL_HISTORY_RULES||{
    findDuplicate:function(list,da){const key=String(da||'').trim().toUpperCase();return (list||[]).find(x=>String(x.proposed_da_code||'').trim().toUpperCase()===key)||null;},
    syntheticCustomer:function(code,list){return {customer_code:code,customer_label:list&&list[0]&&list[0].customer_label||code,status_customer:'Pernah diusulkan',kecamatan:'',kelurahan:'',alamat:''};},
    previousDaCodes:function(list){return Array.from(new Set((list||[]).map(x=>String(x.proposed_da_code||'').trim()).filter(Boolean)));},
    prepareCustomerCategoryChoice:function(history,incoming,codes,choice){const list=Array.isArray(history)?history:[];const first=list.slice().sort((a,b)=>(Date.parse(a.created_at)||Infinity)-(Date.parse(b.created_at)||Infinity)).find(x=>String(x.problem_reason||'').trim());const firstCategory=String(first&&first.problem_reason||'').trim();const noPot=x=>['tidak potensi','tidak potensi satu divisi'].includes(String(x||'').trim().toLowerCase());const conflict=!!firstCategory&&!!incoming&&firstCategory!==incoming&&!(noPot(firstCategory)&&noPot(incoming));const all=new Set(list.map(x=>String(x.proposed_da_code||'').trim().toUpperCase()).filter(Boolean));(Array.isArray(codes)?codes:[codes]).forEach(x=>{if(String(x||'').trim())all.add(String(x).trim().toUpperCase());});const selected=conflict?(choice==='first'?firstCategory:choice==='new'?incoming:''):(firstCategory||incoming);let category=selected;if(noPot(category))category=all.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';return {firstCategory,incomingCategory:incoming,conflict,requiresChoice:conflict&&choice!=='first'&&choice!=='new',category,daCount:all.size,locked:false};}
  };
  function proposalOwnerId(){
    const value=typeof v95DataOwnerId==='function'?v95DataOwnerId():(v95Session&&v95Session.user?v95Session.user.id:'');
    return String(value||'').trim();
  }
  async function fetchProposalHistory(code){
    if(!v95Client||!v95Session)throw new Error('Sesi akun cloud belum siap untuk membaca riwayat usulan.');
    const customerCode=String(code||'').trim();
    if(!customerCode)throw new Error('Kode customer kosong; riwayat tidak dapat diperiksa.');
    /*
      The database's duplicate guard is for a customer + DA pair. Read every
      row for this customer that the current session is allowed to see, rather
      than filtering by owner_id and accidentally hiding an existing pair
      written under a previous owner scope. Row-level security still applies.
    */
    const history=[];let offset=0;
    for(;;){
      const result=await v95Client.from('customer_problem_proposals')
        .select('id,customer_code,customer_label,proposed_da_code,proposed_da_name,problem_reason,other_reason,created_at,updated_at,photo_drive_file_id,photo_file_name')
        .eq('customer_code',customerCode)
        .order('created_at',{ascending:false}).range(offset,offset+499);
      if(result.error)throw new Error(result.error.message||'Gagal membaca riwayat usulan customer.');
      const page=Array.isArray(result.data)?result.data:[];history.push(...page);offset+=page.length;
      if(page.length<500)break;
    }
    return history;
  }
  function prepareProposalCategory(history,incomingCategory,additionalDaCodes,choice){
    return historyRules.prepareCustomerCategoryChoice(history,incomingCategory,additionalDaCodes,choice);
  }
  function ensureProposalCategoryChoicePanel(){
    ensureProposalHistoryPanel();
    const historyPanel=byId('v95ProblemExistingHistory');
    if(!historyPanel)return null;
    let panel=byId('v95ProblemCategoryChoice');
    if(!panel){
      historyPanel.insertAdjacentHTML('afterend','<div id="v95ProblemCategoryChoice" aria-live="polite" hidden></div>');
      panel=byId('v95ProblemCategoryChoice');
    }
    if(panel&&!byId('v95ProblemCategoryChoiceStyle')){
      const style=document.createElement('style');style.id='v95ProblemCategoryChoiceStyle';
      style.textContent='#v95ProblemCategoryChoice{margin:8px 0 12px;padding:11px 13px;border:1px solid #f0c36d;background:#fffaf0;border-radius:9px;color:#7c4a03;font-size:12px}#v95ProblemCategoryChoice label{display:grid;gap:6px;font-weight:700}#v95ProblemCategoryChoice select{width:100%;margin-top:4px}#v95ProblemCategoryChoice small{display:block;margin-top:6px;color:#6b5a3c}';
      document.head.appendChild(style);
    }
    return panel;
  }
  function updateProposalCategoryFromHistory(){
    const select=byId('v95ProblemReason');
    if(!select)return null;
    const daCode=String(byId('v95ProblemDA')&&byId('v95ProblemDA').value||'').trim();
    const decision=prepareProposalCategory(proposalHistory,select.value,daCode?[daCode]:[],proposalCategoryChoice);
    const panel=ensureProposalCategoryChoicePanel();
    if(panel){
      if(decision.conflict){
        panel.hidden=false;
        panel.innerHTML='<b>Keterangan customer sebelumnya: '+escText(decision.firstCategory)+'.</b><label>Bagaimana menyamakan seluruh laporan customer ini?<select id="v95ProblemCategoryChoiceSelect"><option value="">Pilih cara penyelarasan…</option><option value="first">Gunakan keterangan pertama: '+escText(decision.firstCategory)+'</option><option value="new">Gunakan keterangan usulan baru: '+escText(decision.incomingCategory)+'</option></select></label><small>Pilihan ini akan diterapkan ke semua baris DA, termasuk riwayat yang sudah tersimpan.</small>';
        const choice=byId('v95ProblemCategoryChoiceSelect');if(choice)choice.value=proposalCategoryChoice;
      }else{
        panel.hidden=true;panel.innerHTML='';proposalCategoryChoice='';
      }
    }
    select.disabled=false;
    return decision;
  }
  function ensureProposalHistoryPanel(){
    const selectedPanel=byId('v95ProblemSelected');
    if(!selectedPanel||byId('v95ProblemExistingHistory'))return;
    const form=selectedPanel.querySelector('.v95-problem-form-grid');
    if(!form)return;
    form.insertAdjacentHTML('beforebegin','<div id="v95ProblemExistingHistory" class="v95-problem-existing-history" aria-live="polite"><b>Riwayat usulan customer</b><div class="v95-problem-history-content">Memeriksa riwayat usulan sebelumnya…</div></div>');
    if(!byId('v95ProblemExistingHistoryStyle')){
      const style=document.createElement('style');style.id='v95ProblemExistingHistoryStyle';
      style.textContent=[
        '#v95ProblemExistingHistory{margin:10px 0 14px;padding:11px 13px;border:1px solid #bfdbfe;background:#eff6ff;border-radius:10px;color:#1e3a8a;font-size:12px}',
        '#v95ProblemExistingHistory .v95-problem-history-content{margin-top:7px;display:grid;gap:6px}',
        '#v95ProblemExistingHistory .v95-problem-history-item{display:grid;grid-template-columns:minmax(110px,150px) minmax(0,1fr);gap:8px;padding:7px 8px;background:#fff;border:1px solid #dbeafe;border-radius:7px}',
        '#v95ProblemExistingHistory .v95-problem-history-da{font-weight:800;color:#1d4ed8}',
        '#v95ProblemExistingHistory .v95-problem-history-meta{color:#475569}',
        '#v95ProblemExistingHistory .v95-problem-history-empty{color:#475569}',
        '#v95ProblemExistingHistory .v95-problem-history-photo{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:7px}',
        '#v95ProblemExistingHistory .v95-problem-history-photo button{font-size:11px;padding:6px 9px}',
        '#v95ProblemExistingHistory .v95-problem-history-photo img{display:block;max-width:180px;max-height:150px;object-fit:contain;border:1px solid #dbeafe;border-radius:7px;background:#fff}',
        '#v95ProblemExistingHistory .v95-problem-history-photo img[hidden]{display:none}',
        '#v95ProblemExistingHistory .v95-problem-history-photo-status{font-size:11px;color:#475569}',
        '@media(max-width:600px){#v95ProblemExistingHistory .v95-problem-history-item{grid-template-columns:1fr}}'
      ].join('');
      document.head.appendChild(style);
    }
  }
  function renderProposalHistory(){
    ensureProposalHistoryPanel();
    const panel=byId('v95ProblemExistingHistory');
    const body=panel&&panel.querySelector('.v95-problem-history-content');
    if(!body)return;
    clearHistoryPhotoPreviews();
    if(historyLoading){body.textContent='Memeriksa riwayat usulan sebelumnya…';return;}
    if(historyLoadError){body.textContent='Riwayat belum dapat dibaca: '+historyLoadError+'. Pengiriman ditahan sampai pemeriksaan berhasil.';return;}
    if(!proposalHistory.length){body.innerHTML='<div class="v95-problem-history-empty">Belum ada riwayat usulan untuk customer ini.</div>';return;}
    const customerCode=String(selected&&selected.customer_code||'');
    body.innerHTML=proposalHistory.map(function(record,index){
      const date=record.created_at?new Date(record.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'Tanggal tidak tersedia';
      const photo=record.photo_drive_file_id
        ?'<div class="v95-problem-history-photo"><button type="button" data-v95-problem-history-photo data-customer-code="'+escText(customerCode)+'" data-file-id="'+escText(record.photo_drive_file_id)+'">Lihat Foto Usulan</button><img alt="Foto usulan customer '+escText(customerCode)+'" hidden><small class="v95-problem-history-photo-status">'+escText(record.photo_file_name||'Foto tersimpan di Google Drive')+'</small></div>'
        :'<small class="v95-problem-history-meta">Tidak ada foto pada usulan ini.</small>';
      return '<div class="v95-problem-history-item" data-history-index="'+index+'"><div><div class="v95-problem-history-da">DA '+escText(record.proposed_da_code||'—')+'</div><small class="v95-problem-history-meta">'+escText(date)+'</small></div><div><b>'+escText(record.problem_reason||'Tanpa keterangan')+'</b>'+
        (record.other_reason?'<div class="v95-problem-history-meta">'+escText(record.other_reason)+'</div>':'')+
        (record.proposed_da_name?'<small class="v95-problem-history-meta">'+escText(record.proposed_da_name)+'</small>':'')+photo+'</div></div>';
    }).join('')+'<div class="v95-problem-history-empty">Riwayat dan foto di atas hanya milik customer '+escText(customerCode)+'. Usulan dari DA berbeda tetap diperbolehkan. DA yang sudah pernah mengusulkan customer ini tidak dapat mengirim ulang.</div>';
    const canAutoPreview=typeof v95GoogleTokenIsValid==='function'&&v95GoogleTokenIsValid()&&typeof v95GoogleDriveReadScopeInSession==='function'&&v95GoogleDriveReadScopeInSession();
    if(canAutoPreview){
      Array.from(body.querySelectorAll('[data-v95-problem-history-photo]')).slice(0,3).forEach(button=>loadProposalHistoryPhoto(button));
    }
  }
  function currentDaDuplicate(){
    const da=String(byId('v95ProblemDA')&&byId('v95ProblemDA').value||'').trim();
    return da?historyRules.findDuplicate(proposalHistory,da):null;
  }
  function updateProposalDuplicateNotice(){
    const categoryDecision=updateProposalCategoryFromHistory();
    const button=byId('v95ProblemSubmit');
    if(historyLoading||historyLoadError){
      if(button)button.disabled=true;
      if(historyLoadError)setInfo('Riwayat usulan belum dapat diverifikasi. Pengajuan ditahan agar tidak terjadi input dobel.',true);
      return;
    }
    if(categoryDecision&&categoryDecision.requiresChoice){if(button)button.disabled=true;setInfo('Pilih penyelarasan: gunakan keterangan pertama atau keterangan usulan baru.',true);return;}
    const duplicate=currentDaDuplicate();
    if(duplicate){
      if(button)button.disabled=true;
      const date=duplicate.created_at?new Date(duplicate.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'tanggal sebelumnya';
      setInfo('Data sudah diinput oleh DA '+duplicate.proposed_da_code+' pada '+date+'. Pilih DA berbeda untuk mengajukan customer ini.',true);
      return;
    }
    if(button&&!submitting)button.disabled=false;
    if(proposalHistory.length){
      setInfo('Customer pernah diusulkan oleh DA '+historyRules.previousDaCodes(proposalHistory).join(', ')+'. Pengajuan oleh DA berbeda diperbolehkan.');
    }
  }
  async function refreshProposalHistory(code,request=selectionSequence){
    historyLoading=true;historyLoadError='';renderProposalHistory();updateProposalDuplicateNotice();
    try{
      const history=await fetchProposalHistory(code);
      if(request!==selectionSequence)return [];
      proposalHistory=history;
    }catch(error){
      if(request!==selectionSequence)return [];
      historyLoadError=error.message||String(error);proposalHistory=[];
    }finally{
      if(request===selectionSequence){historyLoading=false;renderProposalHistory();updateProposalDuplicateNotice();}
    }
    if(request!==selectionSequence)return [];
    if(historyLoadError)throw new Error(historyLoadError);
    return proposalHistory;
  }

  function clearPreview(){if(previewUrl){try{URL.revokeObjectURL(previewUrl)}catch(_){}previewUrl='';}const img=byId('v95ProblemPhotoImage'),placeholder=byId('v95ProblemPhotoPlaceholder');if(img){img.removeAttribute('src');img.style.display='none';}if(placeholder){placeholder.textContent='Belum ada foto yang dipilih';placeholder.style.display='block';}}
  function setPhoto(file){
    selectedFile=file||null;clearPreview();
    const name=byId('v95ProblemPhotoName');
    if(!file){if(name)name.textContent='Pilih satu foto toko.';return;}
    if(!String(file.type||'').startsWith('image/')){selectedFile=null;if(name)name.textContent='File harus berupa gambar.';setInfo('Pilih file gambar JPG, PNG, atau format foto yang didukung.',true);return;}
    if(file.size>20*1024*1024){selectedFile=null;if(name)name.textContent='Ukuran foto melebihi 20 MB.';setInfo('Ukuran file terlalu besar. Pilih foto maksimal 20 MB.',true);return;}
    if(name)name.textContent=`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`;
    previewUrl=URL.createObjectURL(file);const img=byId('v95ProblemPhotoImage'),placeholder=byId('v95ProblemPhotoPlaceholder');
    if(img){img.src=previewUrl;img.style.display='block';}if(placeholder)placeholder.style.display='none';
    setInfo('Foto siap diunggah.');
  }
  function clearHistoryPhotoPreviews(){
    for(const url of historyPhotoUrls){try{URL.revokeObjectURL(url);}catch(_){}}
    historyPhotoUrls=[];
  }
  function resetProposalDraft(){
    proposalCategoryChoice='';
    const choicePanel=byId('v95ProblemCategoryChoice');if(choicePanel){choicePanel.hidden=true;choicePanel.innerHTML='';}
    const reason=byId('v95ProblemReason');if(reason){reason.value='';reason.disabled=false;}
    const other=byId('v95ProblemOtherReason');if(other)other.value='';
    const da=byId('v95ProblemDA');if(da)da.value='';
    const camera=byId('v95ProblemPhotoCamera');if(camera)camera.value='';
    const gallery=byId('v95ProblemPhotoGallery');if(gallery)gallery.value='';
    setPhoto(null);
    const submit=byId('v95ProblemSubmit');if(submit)submit.disabled=true;
    setInfo('');
  }
  async function loadProposalHistoryPhoto(button){
    if(!button||!button.isConnected)return;
    const customerCode=String(button.dataset.customerCode||'');
    const fileId=String(button.dataset.fileId||'');
    if(!fileId||!selected||String(selected.customer_code||'')!==customerCode)return;
    const request=selectionSequence;
    const row=button.closest('.v95-problem-history-photo');
    const image=row&&row.querySelector('img');
    const note=row&&row.querySelector('.v95-problem-history-photo-status');
    if(!image)return;
    button.disabled=true;
    if(note)note.textContent='Memuat foto dari Google Drive…';
    try{
      if(typeof v95DriveDownload!=='function')throw new Error('Fungsi pembaca Google Drive belum siap.');
      const blob=await v95DriveDownload(fileId);
      if(request!==selectionSequence||!selected||String(selected.customer_code||'')!==customerCode||!button.isConnected)return;
      const url=URL.createObjectURL(blob);
      historyPhotoUrls.push(url);
      image.src=url;image.hidden=false;
      if(note)note.textContent='Foto milik customer '+customerCode+'.';
      button.textContent='Muat Ulang Foto';
    }catch(error){
      if(request!==selectionSequence||!button.isConnected)return;
      if(note)note.textContent='Foto tidak dapat dimuat: '+(error.message||String(error));
    }finally{
      if(button.isConnected)button.disabled=false;
    }
  }
  async function searchCustomers(query){
    const host=byId('v95ProblemSearchResults'),info=byId('v95ProblemSearchInfo');
    if(!host||!info)return;
    const q=String(query||'').trim(),request=++searchSequence;
    const canSearchLocal=typeof db!=='undefined'&&!!db&&typeof rows==='function';
    const canSearchCloud=!!(v95Client&&v95Session);
    if(!canSearchLocal&&!canSearchCloud){
      host.innerHTML='';
      info.textContent='Database CustomerStudio belum siap. Login dan tunggu database customer aktif selesai dimuat.';
      return;
    }
    if(q.length<2){host.innerHTML='';info.textContent='Masukkan minimal 2 karakter untuk mencari customer.';return;}
    if(!canSearchLocal&&!/^\\d{8}$/.test(q)){
      host.innerHTML='';
      info.textContent='Database customer aktif CustomerStudio belum siap. Tunggu sinkronisasi data customer selesai, lalu cari kembali.';
      return;
    }
    info.textContent='Mencari master customer dan riwayat usulan…';
    host.innerHTML='<div class="notice" style="grid-column:1/-1">Mencari master customer dan riwayat usulan…</div>';
    try{
      const like='%'+q+'%',prefix=q+'%';
      const found=canSearchLocal?rows('SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat FROM customers WHERE upper(customer_code) LIKE upper(?) OR upper(customer_label) LIKE upper(?) OR upper(COALESCE(alamat,\'\')) LIKE upper(?) ORDER BY CASE WHEN upper(trim(customer_code))=upper(trim(?)) THEN 0 WHEN upper(customer_code) LIKE upper(?) THEN 1 WHEN upper(customer_label) LIKE upper(?) THEN 2 ELSE 3 END,customer_label COLLATE NOCASE,customer_code LIMIT 30',[like,like,like,q,prefix,prefix]):[];
      let history=[],historyError='';
      if(/^\d{8}$/.test(q)&&canSearchCloud){
        try{history=await fetchProposalHistory(q);}
        catch(error){historyError=error.message||String(error);}
      }
      if(request!==searchSequence)return;
      const merged=found.slice();
      if(!merged.some(x=>String(x.customer_code)===q)&&history.length){
        merged.unshift(historyRules.syntheticCustomer(q,history));
      }
      if(!merged.length){
        host.innerHTML='<div class="notice" style="grid-column:1/-1">'+
          (historyError?'Riwayat usulan cloud gagal dibaca: '+escText(historyError):'Customer dan riwayat usulannya tidak ditemukan. Periksa kembali kode customer.')+'</div>';
        info.textContent=historyError?'Pencarian belum lengkap karena riwayat cloud gagal dibaca.':'0 customer ditemukan.';
        return;
      }
      const prior=history.length?'<small style="display:block;color:#1d4ed8;font-weight:700">Riwayat usulan: DA '+historyRules.previousDaCodes(history).map(escText).join(', ')+'</small>':'';
      host.innerHTML=merged.map(function(row){
        const isExact=String(row.customer_code)===q;
        return '<button type="button" class="v95-ktp-customer-result" data-v95-problem-customer="'+escText(row.customer_code)+'"><b>'+escText(row.customer_code)+' — '+escText(cleanLabel(row))+'</b><small>'+escText(row.status_customer||'Status tidak tersedia')+(row.kecamatan?' · '+escText(row.kecamatan):'')+(row.kelurahan?' · '+escText(row.kelurahan):'')+'</small>'+(isExact?prior:'')+'</button>';
      }).join('');
      info.textContent=historyError
        ?'Master customer ditemukan, tetapi riwayat cloud gagal dibaca: '+historyError
        :'Menampilkan '+merged.length+' hasil. Riwayat DA sebelumnya ditampilkan bila tersedia.';
    }catch(err){
      if(request!==searchSequence)return;
      host.innerHTML='<div class="notice">Pencarian gagal: '+escText(err.message||err)+'</div>';
      info.textContent='Gagal mencari customer.';
    }
  }
  function fillProposalDAOptions(selectedCode=''){
    const select=byId('v95ProblemDA');if(!select)return;
    try{
      if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
      const active=rows(`SELECT da_code,nama_da,depo,area,team,divisi,urut,display_order FROM sales
        WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
        ORDER BY COALESCE(display_order,2147483647),da_code`);
      select.innerHTML='<option value="">Pilih DA aktif untuk usulan…</option>'+active.map(x=>{const code=String(x.da_code||'');const label=[code,x.nama_da||'',x.depo||'',x.divisi||''].filter(Boolean).join(' · ');return `<option value="${escText(code)}">${escText(label)}</option>`;}).join('');
      if(selectedCode&&active.some(x=>String(x.da_code).toUpperCase()===String(selectedCode).toUpperCase()))select.value=String(selectedCode);
      if(!active.length)select.innerHTML='<option value="">Tidak ada DA aktif di master sales</option>';
    }catch(e){select.innerHTML='<option value="">Gagal memuat DA aktif</option>';console.warn('DA aktif untuk usulan:',e);}
  }
  async function selectCustomer(code){
    const customerCode=String(code||'').trim();
    const request=++selectionSequence;
    clearHistoryPhotoPreviews();
    resetProposalDraft();
    const localRow=(typeof db!=='undefined'&&db&&typeof rows==='function')?(rows('SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat FROM customers WHERE customer_code=?',[customerCode])[0]||null):null;
    selected=localRow||{customer_code:customerCode,customer_label:customerCode,status_customer:'Pernah diusulkan',kecamatan:'',kelurahan:'',alamat:''};
    proposalHistory=[];historyLoadError='';historyLoading=true;
    byId('v95ProblemSelected').hidden=false;
    byId('v95ProblemCustomerName').textContent=customerCode+' — '+cleanLabel(selected);
    byId('v95ProblemCustomerMeta').textContent=[selected.status_customer,selected.kecamatan,selected.kelurahan].filter(Boolean).join(' · ');
    byId('v95ProblemSearchResults').innerHTML='';
    byId('v95ProblemSearchInfo').textContent='Customer dipilih. Memeriksa riwayat usulan sebelumnya…';
    ensureProposalHistoryPanel();renderProposalHistory();updateProposalDuplicateNotice();
    const currentDa=(typeof db!=='undefined'&&db&&typeof rows==='function')?(rows('SELECT da_code FROM assignments WHERE customer_code=? ORDER BY assignment_id LIMIT 1',[customerCode])[0]?.da_code||''):'';
    fillProposalDAOptions(currentDa);
    try{
      await refreshProposalHistory(customerCode,request);
      if(request!==selectionSequence)return;
      if(!localRow&&!proposalHistory.length){
        selected=null;
        byId('v95ProblemSelected').hidden=true;
        setInfo('Customer tidak ditemukan di master lokal maupun riwayat usulan cloud.',true);
        return;
      }
      if(!localRow&&proposalHistory.length){
        selected=historyRules.syntheticCustomer(customerCode,proposalHistory);
        byId('v95ProblemCustomerName').textContent=customerCode+' — '+cleanLabel(selected);
        byId('v95ProblemCustomerMeta').textContent='Customer ditemukan dari riwayat usulan cloud.';
      }
    }catch(error){
      if(request!==selectionSequence)return;
      if(!localRow){
        selected=null;
        byId('v95ProblemSelected').hidden=true;
        setInfo('Customer ditemukan pada daftar usulan, tetapi riwayat cloud belum dapat dibaca: '+(error.message||error),true);
        return;
      }
    }
    if(request!==selectionSequence)return;
    byId('v95ProblemSearchInfo').textContent='Riwayat dan foto usulan yang tampil hanya untuk customer '+customerCode+'.';
    updateProposalDuplicateNotice();
  }
  async function ensureProblemFolder(token){
    const saved=await v95GetSetting('drive_folder_problem_store');if(saved)return saved;
    const root=String(V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!root)throw new Error('Folder utama Google Drive belum disetel pada v95-config.js.');
    const folder=await v95DriveFindOrCreateFolder(token,root,'Toko Bermasalah');
    await v95SaveSetting('drive_folder_problem_store',folder);return folder;
  }
  async function submitProposal(){
    if(submitting)return;
    if(!selected){setInfo('Pilih customer terlebih dahulu.',true);return;}
    if(!v95Client||!v95Session||!v95CloudReady){setInfo('Login database cloud terlebih dahulu.',true);return;}
    const reason=String(byId('v95ProblemReason')?.value||'').trim();
    const other=String(byId('v95ProblemOtherReason')?.value||'').trim();
    const proposedDaCode=String(byId('v95ProblemDA')?.value||'').trim();
    const proposedDa=proposedDaCode?rows("SELECT da_code,nama_da,depo,area,team,divisi,urut,status_da FROM sales WHERE da_code=? COLLATE NOCASE AND COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'",[proposedDaCode])[0]:null;
    if(!proposedDa){setInfo('Pilih Kode DA Usulan dari daftar DA aktif.',true);byId('v95ProblemDA')?.focus();return;}
    if(!problemReasonOptions.includes(reason)){setInfo('Pilih Keterangan toko bermasalah.',true);byId('v95ProblemReason')?.focus();return;}
    const code=String(selected.customer_code||'').trim();
    if(!/^[A-Za-z0-9_-]+$/.test(code)){setInfo('Kode customer tidak sesuai format.',true);return;}

    submitting=true;
    const button=byId('v95ProblemSubmit');if(button)button.disabled=true;
    let uploaded=null,activeToken='',savedToCloud=false;
    try{
      // Always recheck the cloud immediately before upload; history in the UI
      // is informational, while this request is the authoritative duplicate guard.
      setInfo('Memeriksa riwayat customer dan DA usulan…');
      let latestHistory;
      try{latestHistory=await fetchProposalHistory(code);}
      catch(error){throw new Error('Riwayat belum dapat diverifikasi. Pengiriman ditahan untuk menghindari input dobel: '+(error.message||error));}
      proposalHistory=latestHistory;historyLoadError='';historyLoading=false;
      renderProposalHistory();updateProposalDuplicateNotice();
      const duplicate=historyRules.findDuplicate(latestHistory,proposedDaCode);
      if(duplicate){
        updateProposalDuplicateNotice();
        return;
      }
      const categoryDecision=prepareProposalCategory(latestHistory,reason,[proposedDaCode],proposalCategoryChoice);
      if(categoryDecision.requiresChoice)throw new Error('Pilih apakah seluruh keterangan mengikuti keterangan pertama atau keterangan usulan baru.');
      const resolvedReason=categoryDecision.category||reason;
      if(!selectedFile)throw new Error('Pilih foto toko terlebih dahulu.');

      // OAuth and Drive upload start only after the duplicate check passed.
      const tokenPromise=v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture();
      setInfo('Menghubungkan Google Drive…');
      const token=await tokenPromise;activeToken=token;
      setInfo('Menyiapkan folder Toko Bermasalah…');
      const folderId=await ensureProblemFolder(token);
      setInfo('Mengompres foto toko…');
      const blob=await v95CompressImage(selectedFile);
      const fileName=code+'.jpg';
      setInfo('Mengunggah '+fileName+' ke Google Drive…');
      uploaded=await v95DriveUpload(token,folderId,fileName,blob);
      setInfo('Menyimpan detail usulan ke database cloud…');
      const now=new Date().toISOString();
      const payload={
        owner_id:proposalOwnerId(),
        customer_code:code,
        customer_label:cleanLabel(selected),
        proposed_da_code:String(proposedDa.da_code),
        proposed_da_name:String(proposedDa.nama_da||''),
        problem_reason:resolvedReason,
        other_reason:other||null,
        photo_drive_file_id:uploaded.id,
        photo_file_name:fileName,
        drive_folder_id:folderId,
        created_at:now,
        updated_at:now
      };
      const result=await v95Client.from('customer_problem_proposals').insert(payload);
      if(result.error){
        if(/duplicate|unique|23505/i.test([result.error.message,result.error.details,result.error.hint,result.error.constraint].filter(Boolean).join(' '))){
          const databaseErrorText=[result.error.message,result.error.details,result.error.hint,result.error.constraint].filter(Boolean).join(' | ');
          if(/customer_problem_proposals_pkey/i.test(databaseErrorText)){
            const primaryKeyColumn=(databaseErrorText.match(/Key \(([^)]+)\)=/i)||[])[1]||'tidak disebutkan oleh database';
            throw new Error('Benturan PRIMARY KEY pada tabel customer_problem_proposals (kolom: '+primaryKeyColumn+'). Ini bukan bukti bahwa customer '+code+' dan DA '+proposedDaCode+' pernah diinput. Kemungkinan sequence/auto-number primary key tidak sinkron setelah impor atau pemindahan database. Jalankan skrip read-only sql/diagnose_customer_problem_proposals_primary_key.sql di SQL Editor PostgreSQL dan kirimkan hasil ketiga query sebelum mengubah sequence/database. Detail database: '+databaseErrorText);
          }
          let conflictHistory=[];
          let historyReadError='';
          try{conflictHistory=await fetchProposalHistory(code);}
          catch(historyError){historyReadError=historyError.message||String(historyError);}
          if(conflictHistory.length){
            proposalHistory=conflictHistory;historyLoadError='';historyLoading=false;renderProposalHistory();
            const existing=historyRules.findDuplicate(conflictHistory,proposedDaCode);
            if(existing){
              const date=existing.created_at?new Date(existing.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'tanggal sebelumnya';
              throw new Error('Customer '+code+' sudah pernah diusulkan oleh DA '+String(existing.proposed_da_code||'').trim()+' pada '+date+'. Riwayat sudah diperbarui; pilih DA berbeda.');
            }
          }
          const constraint=result.error.constraint||result.error.code||'aturan unik database';
          throw new Error('Database menolak usulan karena benturan '+constraint+', tetapi riwayat yang dapat dibaca tidak menemukan pasangan customer '+code+' dan DA '+proposedDaCode+'.'+(historyReadError?' Riwayat gagal dibaca: '+historyReadError+'.':' Periksa kemungkinan record lama berada di luar akses akun atau format kode yang berbeda.')+' Detail: '+databaseErrorText);
        }
        throw new Error(result.error.message||'Gagal menyimpan data usulan.');
      }
      savedToCloud=true;uploaded=null;
      let categorySyncWarning='';
      const categorySync=await v95Client.from('customer_problem_proposals').update({problem_reason:resolvedReason}).eq('customer_code',code);
      if(categorySync.error)categorySyncWarning=' Keterangan baru tersimpan, tetapi penyamaan keterangan pada riwayat lama gagal: '+(categorySync.error.message||'kesalahan database')+'.';
      byId('v95ProblemReason').value='';byId('v95ProblemReason').disabled=false;
      byId('v95ProblemOtherReason').value='';
      setPhoto(null);
      byId('v95ProblemPhotoCamera').value='';
      byId('v95ProblemPhotoGallery').value='';
      let refreshWarning=categorySyncWarning;
      try{
        proposalHistory=await fetchProposalHistory(code);
        historyLoadError='';
      }catch(error){
        historyLoadError=error.message||String(error);
        refreshWarning=' Data tersimpan, tetapi riwayat terbaru belum dapat dimuat ulang.';
      }
      historyLoading=false;
      renderProposalHistory();
      const duplicateNow=currentDaDuplicate();
      if(button)button.disabled=!!historyLoadError||!!duplicateNow;
      setInfo('Usulan '+code+' berhasil disimpan. Foto tersimpan di Drive/Toko Bermasalah/'+fileName+'.'+refreshWarning);
      if(typeof toast==='function')toast('Usulan toko bermasalah '+code+' berhasil disimpan.');
    }catch(err){
      if(uploaded?.id&&!savedToCloud){
        try{await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(uploaded.id),{method:'DELETE',headers:{Authorization:'Bearer '+(activeToken||(v95GoogleTokenIsValid()?v95GoogleAccessToken:''))}});}catch(_){}
      }
      setInfo('Usulan belum tersimpan: '+(err.message||err),true);
    }finally{
      submitting=false;
      if(button)button.disabled=!!historyLoadError||!!currentDaDuplicate();
    }
  }
  function bind(){
    const root=byId('v95ProblemProposalTool');if(!root||root.dataset.problemProposalBoundV2)return;root.dataset.problemProposalBoundV2='1';
    root.addEventListener('click',event=>{
      const photoButton=event.target.closest('[data-v95-problem-history-photo]');
      if(photoButton){event.preventDefault();loadProposalHistoryPhoto(photoButton);}
    });
    root.addEventListener('change',event=>{
      if(event.target.id==='v95ProblemCategoryChoiceSelect'){proposalCategoryChoice=event.target.value;updateProposalDuplicateNotice();}
      else if(event.target.id==='v95ProblemReason'){proposalCategoryChoice='';updateProposalDuplicateNotice();}
    });
    byId('v95ProblemDA')?.addEventListener('change',updateProposalDuplicateNotice);
    byId('v95ProblemChangeCustomer')?.addEventListener('click',()=>{selectionSequence++;selected=null;proposalHistory=[];historyLoadError='';historyLoading=false;clearHistoryPhotoPreviews();resetProposalDraft();byId('v95ProblemSelected').hidden=true;byId('v95ProblemSearch').value='';byId('v95ProblemSearchResults').innerHTML='';byId('v95ProblemSearchInfo').textContent='Masukkan minimal 2 karakter untuk mencari customer.';byId('v95ProblemSearch').focus();});
    window.CDS_V95EnsureProblemReasonOptions?.();
    root.querySelectorAll('[data-v95-problem-pick]').forEach(b=>b.addEventListener('click',()=>{const src=b.dataset.v95ProblemPick;const input=byId(src==='camera'?'v95ProblemPhotoCamera':'v95ProblemPhotoGallery');input?.click();}));
    byId('v95ProblemPhotoCamera')?.addEventListener('change',e=>{if(e.target.files?.[0]){byId('v95ProblemPhotoGallery').value='';setPhoto(e.target.files[0]);}});
    byId('v95ProblemPhotoGallery')?.addEventListener('change',e=>{if(e.target.files?.[0]){byId('v95ProblemPhotoCamera').value='';setPhoto(e.target.files[0]);}});
    byId('v95ProblemClearPhoto')?.addEventListener('click',()=>{setPhoto(null);byId('v95ProblemPhotoCamera').value='';byId('v95ProblemPhotoGallery').value='';});
    byId('v95ProblemSubmit')?.addEventListener('click',submitProposal);
  }
  // Public bridge used by the isolated V3 event bootstrap.
  // Search/selection logic remains here so it can reuse the local SQLite
  // customer snapshot, tenant owner scope, and existing form validation.
  window.CDS_V95ProblemProposalSearchV3=function(query){return searchCustomers(query);};
  window.CDS_V95ProblemProposalSelectV3=function(code){return selectCustomer(code);};
  window.CDS_V95ProblemProposalToolReadyV3=true;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();


