/* Pindah Rute & Cross Divisi: PW export and archive.
   Archive metadata is stored in move_route_history.result_json, so it follows
   the existing synchronized Move Route history without a new SQL table. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root&&root.document)api.install(root);
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function isPWRecord(record){
    const d=record?.detail||{};
    return d.same_division_cover===true||String(d.proses||'').toUpperCase()==='PW';
  }
  function ensurePWProcess(record){
    if(record?.detail?.same_division_cover===true){
      record.detail.proses='PW';
      if(Array.isArray(record.row))record.row[25]='PW';
    }
    return record;
  }
  function createPWArchiveSnapshot(record,customer={},date='',archivedAt=new Date().toISOString()){
    ensurePWProcess(record);
    const d=record?.detail||{},r=Array.isArray(record?.row)?record.row:[];
    const old=d.pw_archive||{};
    return {
      archived:true,archived_at:old.archived_at||archivedAt,
      process_date:String(date||old.process_date||''),
      customer_code:String(d.code||r[0]||''),
      customer_name:String(d.name||r[27]||customer.customer_label||''),
      kecamatan:String(customer.kecamatan||d.kecamatan||r[38]||''),
      kelurahan:String(customer.kelurahan||d.kelurahan||''),
      da_asis:String(d.asis_da||r[7]||''),rute_asis:String(d.asis_route||r[9]||''),
      pekan_asis:String(d.asis_week||''),da_tobe:String(d.target_da||r[16]||''),
      rute_tobe:String(d.target_route||r[18]||''),pekan_tobe:String(d.target_week||r[3]||''),
      reason:String(old.reason||''),reason_updated_at:String(old.reason_updated_at||'')
    };
  }
  function buildPWArchiveExcelRows(entries){
    const headers=['Tanggal Proses','Kode Customer','Nama Customer','Kecamatan','Kelurahan',
      'DA Asis','Rute Asis','Pekan Asis','DA Tobe','Rute Tobe','Pekan Tobe','Alasan PW'];
    const data=(entries||[]).map(entry=>{
      const a=entry.archive||entry.detail?.pw_archive||{};
      return [a.process_date||entry.process_date||'',a.customer_code||entry.detail?.code||'',
        a.customer_name||entry.detail?.name||'',a.kecamatan||'',a.kelurahan||'',
        a.da_asis||entry.detail?.asis_da||'',a.rute_asis||entry.detail?.asis_route||'',
        a.pekan_asis||entry.detail?.asis_week||'',a.da_tobe||entry.detail?.target_da||'',
        a.rute_tobe||entry.detail?.target_route||'',a.pekan_tobe||entry.detail?.target_week||'',a.reason||''];
    });
    return [headers,...data];
  }
  function install(win){
    if(win.__cdsMoveRoutePWArchiveInstalled)return;
    if(typeof win.mvGetFilteredHistory!=='function'||typeof win.mvSaveHistoryRecord!=='function')return;
    win.__cdsMoveRoutePWArchiveInstalled=true;
    const $=id=>win.document.getElementById(id);
    const esc=v=>typeof win.esc==='function'?win.esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const style=win.document.createElement('style');
    style.id='mv-pw-archive-style';
    style.textContent=[
      '#mvPWArchivePanel{margin-top:12px}',
      '#mvPWArchivePanel .mv-pw-archive-table{min-width:1180px}',
      '#mvPWArchivePanel .mv-pw-reason{width:250px;min-width:220px;min-height:58px;padding:7px;font-size:12px;resize:vertical}',
      '#mvPWArchivePanel .mv-pw-save-reason{padding:6px 9px;font-size:11px}',
      '#mvPWArchivePanel .mv-pw-archive-status{font-size:11px;color:var(--muted)}',
      '#mvPWArchivePanel .mv-pw-tag{display:inline-block;background:#dbeafe;color:#1d4ed8;border:1px solid #93c5fd;border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800}',
      '#mvPWArchivePanel .mv-pw-reason-cell{min-width:290px;white-space:normal}',
      '#mvExportPWHistory,#mvSavePWArchive{background:#e8efff;color:#244bd6}'
    ].join('');
    win.document.head.appendChild(style);
    function ensureUI(){
      const exportButton=$('mvExportHistory');
      if(exportButton&&!$('mvExportPWHistory'))exportButton.insertAdjacentHTML('afterend',
        '<button type="button" id="mvExportPWHistory" disabled>Ekspor PW per Depo</button>'+
        '<button type="button" id="mvSavePWArchive" disabled>Simpan PW ke Rekap Arsip</button>');
      if($('mvPWArchivePanel'))return;
      const card=$('mvHistoryTable')?.closest('.card');if(!card)return;
      const html=[
        '<div class="card" id="mvPWArchivePanel"><div class="sectiontitle"><div><h3>4. Rekap Arsip PW</h3>',
        '<div class="hint">Arsip khusus customer berstatus Garap DA 1 divisi. Alasan PW dapat diisi dan disimpan manual.</div></div>',
        '<span class="mv-pw-tag">PW</span></div>',
        '<div class="filters" style="grid-template-columns:minmax(180px,280px) auto">',
        '<label class="hint">Filter tanggal arsip<select id="mvPWArchiveDate"><option value="">Semua tanggal</option></select></label>',
        '<div class="actions"><button type="button" class="primary" id="mvPWArchiveExport">⇩ Export Excel</button>',
        '<span class="mv-pw-archive-status" id="mvPWArchiveCount">0 arsip PW</span></div></div>',
        '<div class="tablewrap"><table class="mv-pw-archive-table"><thead><tr><th>No</th><th>Tanggal</th>',
        '<th>Kode Customer</th><th>Nama Customer</th><th>Kecamatan</th><th>Kelurahan</th><th>DA Asis</th>',
        '<th>Rute Asis</th><th>Pekan Asis</th><th>DA Tobe</th><th>Rute Tobe</th><th>Pekan Tobe</th><th>Alasan PW</th>',
        '</tr></thead><tbody id="mvPWArchiveBody"><tr><td colspan="13" class="muted">Belum ada arsip PW.</td></tr></tbody></table></div>',
        '<div class="hint small" style="margin-top:8px">Perubahan alasan disimpan ke riwayat Pindah Rute dan mengikuti sinkronisasi database yang sama. Arsip PW tidak mengubah Data Customer.</div></div>'
      ].join('');
      card.insertAdjacentHTML('afterend',html);
    }
    function currentPW(){
      return (win.mvGetFilteredHistory()||[]).map(ensurePWProcess).filter(x=>
        isPWRecord(x)&&String(x.detail?.proses||'').toUpperCase()==='PW');
    }
    function updateButtons(){
      ensureUI();const list=currentPW();
      const exportButton=$('mvExportPWHistory'),saveButton=$('mvSavePWArchive');
      if(exportButton)exportButton.disabled=!list.some(x=>!x.detail?.processed);
      if(saveButton)saveButton.disabled=!list.some(x=>!x.detail?.pw_archive?.archived);
    }
    function allArchived(){
      if(!win.db||typeof win.rows!=='function')return [];
      const source=win.rows('SELECT id,process_date,created_at,result_json FROM move_route_history ORDER BY process_date DESC,id DESC');
      const out=[];
      for(const row of source){
        let record;try{record=JSON.parse(row.result_json||'{}');}catch(_){continue;}
        const d=record.detail||{},a=d.pw_archive;
        if(!a?.archived)continue;
        out.push({id:Number(row.id),process_date:String(a.process_date||row.process_date||''),
          archive:a,detail:d});
      }
      return out;
    }
    function renderArchive(){
      ensureUI();const select=$('mvPWArchiveDate'),body=$('mvPWArchiveBody');
      if(!select||!body)return;
      const all=allArchived(),dates=[...new Set(all.map(x=>x.process_date).filter(Boolean))].sort((a,b)=>b.localeCompare(a));
      const previous=select.value;
      select.innerHTML='<option value="">Semua tanggal</option>'+dates.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('');
      if(dates.includes(previous))select.value=previous;
      const filtered=all.filter(x=>!select.value||x.process_date===select.value);
      $('mvPWArchiveCount').textContent=filtered.length.toLocaleString('id-ID')+' arsip PW';
      body.innerHTML=filtered.length?filtered.map((entry,i)=>{
        const a=entry.archive,id=entry.id;
        return '<tr><td>'+(i+1)+'</td><td>'+esc(entry.process_date)+'</td>'+
          '<td>'+esc(a.customer_code||entry.detail.code||'')+'</td><td>'+esc(a.customer_name||entry.detail.name||'')+'</td>'+
          '<td>'+esc(a.kecamatan||'')+'</td><td>'+esc(a.kelurahan||'')+'</td>'+
          '<td>'+esc(a.da_asis||entry.detail.asis_da||'')+'</td><td>'+esc(a.rute_asis||entry.detail.asis_route||'')+'</td>'+
          '<td>'+esc(a.pekan_asis||entry.detail.asis_week||'')+'</td><td>'+esc(a.da_tobe||entry.detail.target_da||'')+'</td>'+
          '<td>'+esc(a.rute_tobe||entry.detail.target_route||'')+'</td><td>'+esc(a.pekan_tobe||entry.detail.target_week||'')+'</td>'+
          '<td class="mv-pw-reason-cell"><textarea class="mv-pw-reason" data-pw-reason="'+id+'" placeholder="Tulis alasan customer diproses PW...">'+
          esc(a.reason||'')+'</textarea><div style="margin-top:4px"><button type="button" class="mv-pw-save-reason" data-pw-save-reason="'+id+'">Simpan keterangan</button></div></td></tr>';
      }).join(''):'<tr><td colspan="13" class="muted" style="padding:22px;text-align:center">Belum ada arsip PW untuk filter ini.</td></tr>';
    }
    async function saveArchive(){
      const date=$('mvHistoryDate')?.value||'';
      if(!date)return win.alert('Pilih tanggal riwayat Pindah Rute terlebih dahulu.');
      const list=currentPW().filter(x=>!x.detail?.pw_archive?.archived);
      if(!list.length)return win.alert('Tidak ada data PW baru untuk disimpan ke arsip pada tanggal dan filter depo ini.');
      const stamp=new Date().toISOString();
      for(const record of list){
        const code=String(record.detail.code||'');
        const customer=win.rows('SELECT customer_code,customer_label,kecamatan,kelurahan FROM customers WHERE trim(customer_code)=trim(?) LIMIT 1',[code])[0]||{};
        record.detail.pw_archive=createPWArchiveSnapshot(record,customer,date,stamp);
        record.detail.proses='PW';
        if(Array.isArray(record.row))record.row[25]='PW';
        win.mvSaveHistoryRecord(record);
      }
      await win.persist();renderArchive();updateButtons();
      if(typeof win.toast==='function')win.toast(list.length+' data PW berhasil disimpan ke Rekap Arsip.');
      else win.alert(list.length+' data PW berhasil disimpan ke Rekap Arsip.');
    }
    async function saveReason(id,reason){
      const record=typeof win.mvGetHistoryById==='function'?win.mvGetHistoryById(id):null;
      if(!record||!record.detail?.pw_archive?.archived)throw new Error('Arsip PW tidak ditemukan.');
      record.detail.pw_archive.reason=String(reason??'').trim();
      record.detail.pw_archive.reason_updated_at=new Date().toISOString();
      win.mvSaveHistoryRecord(record);await win.persist();
      if(typeof win.toast==='function')win.toast('Keterangan alasan PW berhasil disimpan.');
      renderArchive();
    }
    async function exportPWByDepot(){
      const date=$('mvHistoryDate')?.value||'';
      if(!date)return win.alert('Pilih tanggal riwayat Pindah Rute terlebih dahulu.');
      const list=currentPW().filter(x=>!x.detail?.processed);
      if(!list.length)return win.alert('Tidak ada PW yang belum ditandai Sudah Proses untuk diekspor.');
      const dateObj=new Date(date+'T00:00:00');
      const label=[String(dateObj.getDate()).padStart(2,'0'),String(dateObj.getMonth()+1).padStart(2,'0'),String(dateObj.getFullYear()).slice(-2)].join('');
      const groups=new Map();
      for(const item of list){
        const site=win.mvSiteFromTargetDA(item.detail?.target_da)||String(item.row?.[15]||'');
        const depot=site==='222612'?'CLC':site==='222613'?'PWK':'';
        if(depot){if(!groups.has(depot))groups.set(depot,[]);groups.get(depot).push(item);}
      }
      if(!groups.size)return win.alert('Tidak ada PW dengan DA Tobe depo CLC atau PWK.');
      const button=$('mvExportPWHistory');if(button)button.disabled=true;
      try{
        const directory=await win.mvChooseExportDirectory(),saved=[];
        for(const [depot,items] of groups){
          const file=await win.mvWriteExportFile(directory,'PW_'+depot+'_'+label,
            items.map(item=>win.mvPrepareCsvRow(item)));
          saved.push(file);
        }
        if($('mvStatus'))$('mvStatus').textContent='Export PW berhasil: '+saved.join(', ');
        if(typeof win.toast==='function')win.toast('Export PW berhasil · '+saved.length+' file disimpan per depo.');
      }catch(error){
        if(error?.name==='AbortError'){if($('mvStatus'))$('mvStatus').textContent='Export PW dibatalkan.';return;}
        if($('mvStatus'))$('mvStatus').textContent='Export PW gagal: '+(error.message||error);
        win.alert('Export PW gagal: '+(error.message||error));
      }finally{if(button)button.disabled=false;updateButtons();}
    }
    function exportArchiveExcel(){
      const all=allArchived(),date=$('mvPWArchiveDate')?.value||'';
      const list=all.filter(x=>!date||x.process_date===date);
      if(!list.length)return win.alert('Tidak ada data pada Rekap Arsip PW untuk diekspor.');
      if(!win.XLSX)return win.alert('Library Excel belum siap. Periksa koneksi internet lalu muat ulang aplikasi.');
      const aoa=buildPWArchiveExcelRows(list),ws=win.XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols']=[{wch:14},{wch:16},{wch:32},{wch:22},{wch:22},{wch:14},{wch:11},{wch:13},{wch:14},{wch:11},{wch:13},{wch:42}];
      ws['!autofilter']={ref:win.XLSX.utils.encode_range({s:{r:0,c:0},e:{r:aoa.length-1,c:aoa[0].length-1}})};
      const wb=win.XLSX.utils.book_new();win.XLSX.utils.book_append_sheet(wb,ws,'Rekap Arsip PW');
      const stamp=date?date.replace(/-/g,''):new Date().toISOString().slice(0,10).replace(/-/g,'');
      win.XLSX.writeFile(wb,'Rekap_Arsip_PW_'+stamp+'.xlsx',{compression:true});
      if(typeof win.toast==='function')win.toast('Excel Rekap Arsip PW berhasil dibuat · '+list.length+' baris.');
    }
    function refresh(){ensureUI();updateButtons();renderArchive();}
    ensureUI();
    const originalShow=win.mvShowHistory;
    if(typeof originalShow==='function'&&!originalShow.__pwArchiveWrapped){
      const wrapped=function(){
        const result=originalShow.apply(this,arguments);
        try{refresh();}catch(error){console.warn('Refresh Arsip PW:',error);}
        return result;
      };
      wrapped.__pwArchiveWrapped=true;win.mvShowHistory=wrapped;
    }
    win.document.addEventListener('click',event=>{
      const target=event.target;
      if(target?.closest?.('#mvExportPWHistory')){exportPWByDepot().catch(error=>win.alert('Export PW gagal: '+error.message));return;}
      if(target?.closest?.('#mvSavePWArchive')){saveArchive().catch(error=>win.alert('Simpan Arsip PW gagal: '+error.message));return;}
      const save=target?.closest?.('[data-pw-save-reason]');
      if(save){
        const id=Number(save.getAttribute('data-pw-save-reason'));
        const textarea=win.document.querySelector('[data-pw-reason="'+id+'"]');
        save.disabled=true;
        saveReason(id,textarea?.value||'').catch(error=>win.alert('Gagal menyimpan alasan PW: '+error.message))
          .finally(()=>{save.disabled=false;});
      }
      if(target?.closest?.('#mvPWArchiveExport'))exportArchiveExcel();
    });
    win.document.addEventListener('change',event=>{
      if(event.target?.id==='mvPWArchiveDate')renderArchive();
    });
    win.CDS_V95_MOVEROUTE_PW_ARCHIVE=api;
    refresh();
  }
  return Object.freeze({isPWRecord,ensurePWProcess,createPWArchiveSnapshot,buildPWArchiveExcelRows,install});
});
