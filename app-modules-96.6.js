initSidebarToggle();
// ===== Generator Pindah Rute & Tarik Langganan Cross Divisi =====
let mvQueue=[], mvSelectedHistory=null, mvMode='manual';
const mvHeaders=['kd cust','da tobe','rt','pk','Kolom E','site asis','kd cust','da asis','tp','rt','pk','p1','p2','p3','p4','site tobe','da tobe','tp','rt','pk','p1','p2','p3','p4','Kolom Y','PROSES','Kolom AA','Nama Customer','Kolom AC','NIK','Update NIK','LL Aktif','Proses','Kolom AH','Tim','Area DA','Cek Area Sales','Kolom AL','Kecamatan'];
function mvToday(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function mvEnsureStore(){
 if(!db)throw Error('Buka database Customer Data Studio terlebih dahulu.');
 db.run(`CREATE TABLE IF NOT EXISTS move_route_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT, process_date TEXT NOT NULL, created_at TEXT NOT NULL,
  customer_code TEXT NOT NULL, target_da TEXT NOT NULL, target_route TEXT NOT NULL, target_week TEXT NOT NULL,
  result_json TEXT NOT NULL
 )`);
}
function mvModeSet(mode){
 mvMode=mode;
 $('mvManualBox').style.display=mode==='manual'?'block':'none';
 $('mvPasteBox').style.display=mode==='paste'?'block':'none';
 $('mvModeManual').classList.toggle('primary',mode==='manual');
 $('mvModePaste').classList.toggle('primary',mode==='paste');
}

function mvRefreshDAOptions(){
 if(!db||!$('mvDAOptions'))return;
 try{
  if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
  const options=rows(`SELECT da_code,nama_da,depo,divisi,team,
    CASE
     WHEN upper(trim(COALESCE(NULLIF(status_da,''),'')))<>'' THEN upper(trim(status_da))
     WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF'
     ELSE 'TIDAK AKTIF'
    END AS status_label,
    COALESCE(display_order,rowid) AS sales_order
   FROM sales
   WHERE trim(COALESCE(da_code,''))<>''
   ORDER BY CASE
     WHEN upper(trim(COALESCE(NULLIF(status_da,''),'')))='AKTIF'
       OR (trim(COALESCE(status_da,''))='' AND upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT'))
     THEN 0 ELSE 1 END,
    COALESCE(display_order,rowid),rowid`);
  $('mvDAOptions').innerHTML=options.map(x=>{
   const code=String(x.da_code||'').trim();
   const label=[code,x.nama_da,x.depo,x.divisi,x.team,x.status_label].filter(Boolean).join(' · ');
   return `<option value="${esc(code)}" label="${esc(label)}"></option>`;
  }).join('');
 }catch(e){console.warn('Dropdown DA Pindah Rute:',e.message)}
}
function mvNormalizeTargetDA(v){
 const raw=String(v??'').trim().replace(/\.0$/,'');
 if(!raw)return '';
 return raw.split(/\s*[—–-]\s*/,1)[0].trim();
}
function mvAddManualAndContinue(){
 const code=mvNormCode($('mvCustomer').value);
 const da=mvNormalizeTargetDA($('mvDA').value);
 const route=$('mvRoute').value;
 const week=$('mvWeek').value;
 mvAddRow(code,da,route,week);
 $('mvCustomer').value='';
 if($('mvKeepRef').checked){
  $('mvDA').value=da;
 }else{
  $('mvDA').value='';
  $('mvRoute').value='';
  $('mvWeek').value='';
 }
 $('mvCustomer').focus();
 const remaining=mvQueue.length;
 $('mvStatus').textContent=`${code} ditambahkan ke antrean · ${remaining.toLocaleString('id-ID')} customer menunggu proses.`;
}

function mvNormCode(v){return String(v??'').trim().replace(/\.0$/,'')}
function mvAddRow(code,da,route,week){
 code=mvNormCode(code);da=mvNormalizeTargetDA(da);route=String(route??'').trim();week=String(week??'').trim();
 if(!code||!da||!['1','2','3','4','5','6','7'].includes(route)||!['1-3','2-4'].includes(week))throw Error('Format tidak valid. Isi kode customer, DA, rute 1–7, dan pekan 1-3 atau 2-4.');
 const dup=mvQueue.find(x=>x.code===code&&x.da===da&&x.route===route&&x.week===week);
 if(dup)throw Error('Data yang sama sudah ada di antrean.');
 mvQueue.push({code,da,route,week});mvRenderQueue();
}
function mvRenderQueue(){
 $('mvQueueCount').textContent=mvQueue.length.toLocaleString('id-ID')+' customer';
 $('mvQueueBody').innerHTML=mvQueue.length?mvQueue.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.code)}</td><td>${esc(x.da)}</td><td>${esc(x.route)}</td><td>${esc(x.week)}</td><td><button type="button" class="mv-action" onclick="mvEdit(${i})">Edit</button> <button type="button" class="mv-action" onclick="mvRemove(${i})">Hapus</button></td></tr>`).join(''):'<tr><td colspan="6" class="muted">Belum ada data.</td></tr>';
}
function mvRemove(i){mvQueue.splice(i,1);mvRenderQueue()}
function mvEdit(i){
 const x=mvQueue[i];$('mvCustomer').value=x.code;$('mvDA').value=x.da;$('mvRoute').value=x.route;$('mvWeek').value=x.week;mvQueue.splice(i,1);mvRenderQueue();mvModeSet('manual');$('mvCustomer').focus();
}
function mvSiteFromDepot(depot){
 const raw=String(depot??'').toUpperCase().trim();
 const v=raw.replace(/[^A-Z0-9]/g,'');
 // Normalisasi semua variasi nama depo yang muncul pada Data Customer.
 if(v.includes('CLP')||v.includes('CLC')||v.includes('2612')||v.includes('CILACAP')||v==='12')return '222612';
 if(v.includes('PWK')||v.includes('2613')||v.includes('PURWOKERTO')||v==='13')return '222613';
 return '';
}
// Site Asis diambil dari seluruh baris Data Customer (semua divisi, semua rute,
// termasuk data tampungan/nonaktif), bukan hanya penugasan divisi aktif.
function mvGetCustomerDepot(code){
 const found=rows(`SELECT COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),'')) AS depo,
  a.divisi,a.hp,a.minggu,a.da_code,a.assignment_id
  FROM assignments a JOIN customers c USING(customer_code)
  LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
  WHERE trim(c.customer_code)=trim(?)
  ORDER BY a.assignment_id`,[code]);
 // Periksa semua penugasan tanpa membatasi divisi/rute. Jika depo di penugasan
 // kosong, gunakan depo Master Sales berdasarkan kode DA tanpa membedakan kapital.
 return found.find(x=>mvSiteFromDepot(x.depo))?.depo || found.find(x=>x.depo)?.depo || '';
}
function mvWeekFlags(w){return w==='1-3'?['yes','no','yes','no']:['no','yes','no','yes']}
function mvQuoteCsv(v){let s=String(v??'');return /[;"\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}
function mvCsv(rowsData){
 const lines=[];
 for(const r of rowsData)lines.push(r.slice(5,24).map(mvQuoteCsv).join(';'));
 // Satu baris kosong tepat setelah baris data terakhir; tanpa kolom tambahan.
 return '\uFEFF'+(lines.length?lines.join('\r\n')+'\r\n':'');
}
function mvDownloadCsv(rowsData,filename){
 const blob=new Blob([mvCsv(rowsData)],{type:'text/csv;charset=utf-8;'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function mvGetCurrentAssignment(code){
 return rows(`SELECT a.*,COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),'')) AS resolved_depo,
  c.customer_label AS master_name,c.no_identitas,c.kecamatan AS master_kecamatan,c.alamat AS master_alamat,
  s.nama_da AS sales_name,s.depo AS sales_depo,s.team AS sales_team,s.area AS sales_area,s.divisi AS sales_div,
  s.urut AS sales_urut
  FROM assignments a LEFT JOIN customers c ON c.customer_code=a.customer_code
  LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
  WHERE a.customer_code=? AND CAST(COALESCE(NULLIF(trim(a.hp),''),'0') AS INTEGER) BETWEEN 1 AND 7
  ORDER BY CASE WHEN upper(trim(COALESCE(a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 0 ELSE 1 END,
  CASE WHEN CAST(a.hp AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END,
  a.assignment_id DESC LIMIT 1`,[code])[0]||null;
}
function mvTargetAssignments(code,da){
 return rows(`SELECT a.*,s.nama_da AS sales_name,s.depo AS sales_depo,s.team AS sales_team,s.area AS sales_area,s.divisi AS sales_div
  FROM assignments a LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
  WHERE trim(a.customer_code)=trim(?) AND upper(trim(a.da_code))=upper(trim(?))
   AND CAST(COALESCE(NULLIF(trim(a.hp),''),'0') AS INTEGER) BETWEEN 1 AND 7
  ORDER BY CASE WHEN CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END,
   a.assignment_id DESC`,[code,da]);
}
function mvAreaCheck(kecamatan,daRow){
 if(!kecamatan)return 'Tidak ada data kecamatan';
 if(!daRow)return 'DA tidak ditemukan di Master Sales';
 const div=String(daRow.divisi||daRow.sales_div||'').trim().toUpperCase();
 const depot=String(daRow.depo||daRow.sales_depo||'').trim();
 const kec=String(kecamatan).trim();
 const area=rows(`SELECT * FROM area_cover WHERE upper(trim(COALESCE(depo,\'\')))=upper(trim(?))
  AND (upper(trim(COALESCE(kecamatan1,'')))=upper(trim(?)) OR upper(trim(COALESCE(kecamatan2,'')))=upper(trim(?))
  OR upper(trim(COALESCE(wil,'')))=upper(trim(?))) LIMIT 1`,[depot,kec,kec,kec])[0];
 if(!area)return 'Tidak ditemukan di Area Cover';
 let expected='';
 if(div==='AB2')expected=area.cover_ab2||'';
 else if(div==='AB3')expected=area.cover_ab3||'';
 else if(div==='AB4')expected=area.pilot_ab4||'';
 else if(div==='SPC BB')expected=area.team_ot_ab2||area.team_ot_ab3||'';
 else expected=area.cover_ab2||area.cover_ab3||area.pilot_ab4||'';
 const hay=[expected,area.team_ot_ab2,area.team_ot_ab3,area.pilot_ab4].join(' ').toUpperCase();
 return hay.includes(String(daRow.da_code||daRow.code||'').toUpperCase())||hay.includes(String(daRow.team||daRow.sales_team||'').toUpperCase())?'Sesuai':'Perlu cek Area Cover';
}
function mvBuildResult(item){
 const c=rows('SELECT * FROM customers WHERE customer_code=?',[item.code])[0]||null;
 const target=mvTargetAssignments(item.code,item.da);
 const normWeek=v=>{const z=String(v??'').trim().replace(/\s+/g,'').replace(/[–—]/g,'-');if(['1-3','1,3','1/3'].includes(z))return '1-3';if(['2-4','2,4','2/4'].includes(z))return '2-4';if(['1-2-3-4','1,2,3,4','1234','1-4'].includes(z))return 'ALL';return z};
 const exactAssignment=target.find(a=>String(a.hp||'').trim()===item.route && (normWeek(a.minggu)===item.week || normWeek(a.minggu)==='ALL'))||null;
 // For PR/Tetap, compare and display the customer's assignment on the proposed DA.
 // Only if that DA is not currently assigned do we fall back to the primary current assignment (CR).
 const asis=exactAssignment||target[0]||mvGetCurrentAssignment(item.code);
 const exact=!!exactAssignment;
 const proses=target.length?(exact?'Tetap':'PR'):'CR';
 const daTobe=rows('SELECT * FROM sales WHERE upper(trim(da_code))=upper(trim(?)) ORDER BY rowid LIMIT 1',[item.da])[0]||null;
 const name=c?.customer_label||asis?.customer_label||'';
 const kec=c?.kecamatan||asis?.kecamatan||'';
 const asisWeek=asis?.minggu||'';
 const tobeFlags=mvWeekFlags(item.week);
 const asisFlags=mvWeekFlags(asisWeek==='1-3'?'1-3':asisWeek==='2-4'?'2-4':'');
 const row=Array(39).fill('');
 row[0]=item.code;row[1]=item.da;row[2]=item.route;row[3]=item.week;
 row[5]=mvSiteFromDepot(mvGetCustomerDepot(item.code)||asis?.resolved_depo||asis?.depo||asis?.sales_depo||'');
 row[6]=item.code;
 row[7]=asis?.da_code||'';
 // Asis DA/Rute/Pekan mengikuti assignment pada DA tujuan jika sudah ada.
 row[8]=1;row[9]=asis?.hp||'';row[10]=0;
 for(let i=0;i<4;i++)row[11+i]=asisWeek?(asisFlags[i]):'';
 row[15]=mvSiteFromDepot(daTobe?.depo||daTobe?.depo_code||'');row[16]=item.da;row[17]=1;row[18]=item.route;row[19]=0;
 for(let i=0;i<4;i++)row[20+i]=tobeFlags[i];
 row[25]=proses;row[27]=name;row[29]=c?.no_identitas||asis?.no_identitas||'';row[30]='-';
 row[31]=c?.status_customer||asis?.status_customer||'';
 row[32]='Masuk';row[34]=daTobe?.team||'';row[35]=daTobe?.area||'';
 row[36]=mvAreaCheck(kec,{...daTobe,da_code:item.da});
 row[38]=kec;
 return {row,detail:{code:item.code,name,asis_da:asis?.da_code||'',asis_route:asis?.hp||'',asis_week:asisWeek,asis_site:row[5],asis_depo:mvGetCustomerDepot(item.code)||asis?.resolved_depo||asis?.depo||asis?.sales_depo||'',target_site:row[15],target_da:item.da,target_route:item.route,target_week:item.week,proses,area_check:row[36],nik:row[29],nik_status:row[29]?'Ada':'Tidak ada',customer_found:!!c}};
}
function mvSaveResults(results){
 mvEnsureStore();const date=mvToday(),now=new Date().toISOString();
 const stmt=db.prepare('INSERT INTO move_route_history(process_date,created_at,customer_code,target_da,target_route,target_week,result_json) VALUES(?,?,?,?,?,?,?)');
 for(const x of results)stmt.run([date,now,x.detail.code,x.detail.target_da,x.detail.target_route,x.detail.target_week,JSON.stringify(x)]);
 stmt.free();
}
async function mvProcess(){
 try{
  if(!db)throw Error('Buka database terlebih dahulu.');
  if(!mvQueue.length)throw Error('Antrean masih kosong.');
  const results=mvQueue.map(mvBuildResult);
  mvSaveResults(results);await persist();
  const counts=results.reduce((a,x)=>(a[x.detail.proses]=(a[x.detail.proses]||0)+1,a),{});
  $('mvStatus').textContent=`Tersimpan ${results.length} data pada ${mvToday()}. CR: ${counts.CR||0} · PR: ${counts.PR||0} · Tetap: ${counts.Tetap||0}`;
  mvQueue=[];mvRenderQueue();mvLoadHistory();toast('Proses berhasil disimpan ke riwayat.');
 }catch(e){alert('Proses gagal: '+e.message)}
}
function mvLoadHistory(){
 if(!db)return;
 mvEnsureStore();
 const dates=rows('SELECT process_date,COUNT(*) total,MAX(created_at) last_run FROM move_route_history GROUP BY process_date ORDER BY process_date DESC');
 const el=$('mvHistoryDate'),old=mvSelectedHistory||el.value;
 el.innerHTML='<option value="">Pilih tanggal proses</option>'+dates.map(d=>`<option value="${esc(d.process_date)}">${esc(d.process_date)} · ${Number(d.total).toLocaleString('id-ID')} data</option>`).join('');
 if(dates.some(d=>d.process_date===old))el.value=old;else el.value=dates[0]?.process_date||'';
 mvSelectedHistory=el.value;mvShowHistory();
}
function mvGetFilteredHistory(){
 const date=$('mvHistoryDate').value,site=$('mvHistorySite')?.value||'';
 if(!date)return [];
 let recs=rows('SELECT id,created_at,result_json FROM move_route_history WHERE process_date=? ORDER BY id',[date]).map(x=>({...JSON.parse(x.result_json),_historyId:x.id,_historyCreatedAt:x.created_at}));
 if(site)recs=recs.filter(x=>String(x.row?.[15]||x.detail?.target_site||'')===site);
 return recs;
}
function mvShowHistory(){
 if(!db||!$('mvHistoryDate').value){$('mvHistorySummary').textContent='Belum ada riwayat proses.';$('mvHistoryBody').innerHTML='<tr><td colspan="11" class="muted">Pilih tanggal untuk melihat detail.</td></tr>';$('mvExportHistory').disabled=true;$('mvDeleteHistory').disabled=true;return}
 const date=$('mvHistoryDate').value;mvSelectedHistory=date;
 const recs=mvGetFilteredHistory();
 const counts=recs.reduce((a,x)=>(a[x.detail.proses]=(a[x.detail.proses]||0)+1,a),{});
 const site=$('mvHistorySite')?.value||'';
 $('mvHistorySummary').innerHTML=`<b>${esc(date)}</b> · ${site?('Site Tobe '+esc(site)+' · '):''}${recs.length.toLocaleString('id-ID')} customer · <span class="mv-pill mv-CR">CR ${counts.CR||0}</span> <span class="mv-pill mv-PR">PR ${counts.PR||0}</span> <span class="mv-pill mv-Tetap">Tetap ${counts.Tetap||0}</span>`;
 $('mvHistoryBody').innerHTML=recs.map((x,i)=>{const d=x.detail;return `<tr><td>${i+1}</td><td>${esc(d.code)}</td><td>${esc(d.name)}</td><td>${esc(d.asis_da)}</td><td>${esc(d.asis_route)}</td><td>${esc(d.asis_week)}</td><td>${esc(d.target_da)}</td><td>${esc(d.target_route)}</td><td>${esc(d.target_week)}</td><td><b class="mv-${esc(d.proses)}">${esc(d.proses)}</b></td><td>${esc(d.area_check)}</td><td><button type="button" class="mv-action" onclick="mvOpenHistoryEdit(${x._historyId})">Edit</button> <button type="button" class="mv-action" onclick="mvDeleteHistoryRow(${x._historyId})">Hapus</button></td></tr>`}).join('')||'<tr><td colspan="12">Tidak ada data untuk filter ini.</td></tr>';
 $('mvExportHistory').disabled=!recs.some(x=>x.detail.proses==='CR'||x.detail.proses==='PR');$('mvDeleteHistory').disabled=!recs.length;
}
let mvEditingHistoryId=null;
function mvOpenHistoryEdit(id){
 const rec=rows('SELECT id,process_date,result_json FROM move_route_history WHERE id=?',[id])[0];
 if(!rec)return alert('Riwayat tidak ditemukan.');
 const x=JSON.parse(rec.result_json),d=x.detail;
 mvEditingHistoryId=id;
 $('mvEditCode').value=d.code||'';
 $('mvEditDA').value=d.target_da||'';
 $('mvEditRoute').value=String(d.target_route||'');
 $('mvEditWeek').value=d.target_week||'';
 $('mvHistoryEditModal').classList.add('show');
}
function mvCloseHistoryEdit(){ $('mvHistoryEditModal').classList.remove('show');mvEditingHistoryId=null; }
async function mvSaveHistoryEdit(){
 if(!mvEditingHistoryId)return;
 const code=mvNormCode($('mvEditCode').value),da=mvNormCode($('mvEditDA').value),route=$('mvEditRoute').value,week=$('mvEditWeek').value;
 if(!code||!da||!['1','2','3','4','5','6','7'].includes(route)||!['1-3','2-4'].includes(week))return alert('Lengkapi kode customer, DA, rute, dan pekan dengan benar.');
 try{
  const old=rows('SELECT process_date FROM move_route_history WHERE id=?',[mvEditingHistoryId])[0];
  if(!old)throw Error('Riwayat tidak ditemukan.');
  const result=mvBuildResult({code,da,route,week});
  db.run('UPDATE move_route_history SET customer_code=?,target_da=?,target_route=?,target_week=?,created_at=?,result_json=? WHERE id=?',
   [code,da,route,week,new Date().toISOString(),JSON.stringify(result),mvEditingHistoryId]);
  await persist();mvCloseHistoryEdit();mvLoadHistory();toast('Satu baris riwayat berhasil diperbarui.');
 }catch(e){alert('Gagal memperbarui riwayat: '+e.message)}
}
async function mvDeleteHistoryRow(id){
 const rec=rows('SELECT customer_code,target_da FROM move_route_history WHERE id=?',[id])[0];
 if(!rec)return alert('Riwayat tidak ditemukan.');
 if(!confirm(`Hapus hanya riwayat customer ${rec.customer_code} dengan DA Tobe ${rec.target_da}?`))return;
 db.run('DELETE FROM move_route_history WHERE id=?',[id]);await persist();mvLoadHistory();toast('Satu baris riwayat berhasil dihapus.');
}
function mvPrepareCsvRow(historyRecord){
 const row=Array.isArray(historyRecord?.row)?historyRecord.row.slice():Array(39).fill('');
 const d=historyRecord?.detail||{};
 // Recover the Asis triplet from detail metadata for old and new saved history.
 row[8]=1;
 row[9]=d.asis_route??row[9]??'';
 row[10]=0;
 const week=String(d.asis_week??'').trim().replace(/\\s+/g,'').replace(/[–—]/g,'-');
 const flags=week==='1-3'?['yes','no','yes','no']:week==='2-4'?['no','yes','no','yes']:['no','no','no','no'];
 for(let i=0;i<4;i++)row[11+i]=flags[i];
 return row;
}
function mvExportSelected(){
 const date=$('mvHistoryDate').value;if(!date)return;
 const recs=mvGetFilteredHistory();
 const exportable=['CR','PR'].filter(kind=>recs.some(x=>x.detail?.proses===kind));
 if(!exportable.length){alert('Tidak ada data CR atau PR untuk diekspor pada filter ini.');return}
 const sites=[...new Set(recs.filter(x=>exportable.includes(x.detail?.proses))
  .map(x=>String(x.row?.[15]||x.detail?.target_site||'' )).filter(Boolean))];
 const selectedSite=$('mvHistorySite')?.value||'';
 const siteCode=selectedSite==='222613'?'PWK':selectedSite==='222612'?'CLP':
  (sites.length===1?(sites[0]==='222613'?'PWK':sites[0]==='222612'?'CLP':sites[0]):'ALL');
 const dateLabel=date.slice(8,10)+date.slice(5,7)+date.slice(2,4);
 // Satu file untuk setiap jenis proses pada tanggal/filter yang dipilih.
 // Gabungkan semua batch proses di tanggal yang sama agar tidak menghasilkan
 // file PR/CR terpisah hanya karena waktu prosesnya berbeda.
 exportable.forEach((kind,i)=>{
  const subset=recs.filter(x=>x.detail?.proses===kind);
  const filename=`${kind}_${siteCode}_${dateLabel}_1.csv`;
  setTimeout(()=>mvDownloadCsv(subset.map(mvPrepareCsvRow),filename),i*500);
 });
 $('mvStatus').textContent=`Ekspor ${exportable.length} file: ${exportable.map(k=>k+'_'+siteCode).join(', ')} · ${dateLabel}.`;
}
function mvDeleteSelected(){
 const date=$('mvHistoryDate').value;if(!date)return;
 if(!confirm(`Hapus seluruh riwayat proses tanggal ${date}? Tindakan ini tidak dapat dibatalkan.`))return;
 db.run('DELETE FROM move_route_history WHERE process_date=?',[date]);persist().then(()=>{mvSelectedHistory=null;mvLoadHistory();toast('Riwayat tanggal tersebut dihapus.')});
}
$('mvModeManual').onclick=()=>mvModeSet('manual');$('mvModePaste').onclick=()=>mvModeSet('paste');
$('mvAdd').onclick=()=>{try{mvAddManualAndContinue()}catch(e){alert(e.message)}};
$('mvManualClear').onclick=()=>{['mvCustomer','mvDA','mvRoute','mvWeek'].forEach(id=>$(id).value='');$('mvCustomer').focus()};
$('mvDA').addEventListener('focus',mvRefreshDAOptions);
$('mvEditDA').setAttribute('list','mvDAOptions');
['mvCustomer','mvDA','mvRoute','mvWeek'].forEach(id=>{
 $(id).addEventListener('keydown',e=>{
  const isEnter=e.key==='Enter';
  const isWeekEnter=isEnter&&id==='mvWeek';
  const isShortcut=isEnter&&(e.ctrlKey||e.metaKey);
  if(isWeekEnter||isShortcut){
   e.preventDefault();
   try{mvAddManualAndContinue()}catch(err){alert(err.message)}
  }
 });
});
$('mvKeepRef').addEventListener('change',e=>{
 $('mvStatus').textContent=e.target.checked
  ?'Referensi DA, Rute, dan Pekan akan dipertahankan setelah setiap customer ditambahkan.'
  :'Referensi DA, Rute, dan Pekan akan dikosongkan setelah setiap customer ditambahkan.';
});

$('mvParsePaste').onclick=()=>{const lines=$('mvPaste').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);let ok=0,errors=[];lines.forEach((line,i)=>{const p=line.split('/').map(x=>x.trim());if(p.length!==4){errors.push(`Baris ${i+1}: harus 4 bagian dipisah /`);return}try{mvAddRow(...p);ok++}catch(e){errors.push(`Baris ${i+1}: ${e.message}`)}});$('mvStatus').textContent=`Berhasil masuk antrean: ${ok}. ${errors.length?errors.join(' | '):'Tidak ada kesalahan.'}`;if(errors.length)alert(errors.slice(0,12).join('\n'))};
$('mvPasteClear').onclick=()=>$('mvPaste').value='';
$('mvClearQueue').onclick=()=>{if(confirm('Hapus semua data antrean?')){mvQueue=[];mvRenderQueue()}};
$('mvRun').onclick=mvProcess;
$('mvHistoryDate').onchange=()=>mvShowHistory();$('mvHistorySite').onchange=()=>mvShowHistory();
$('mvRefreshHistory').onclick=()=>mvLoadHistory();
$('mvExportHistory').onclick=mvExportSelected;
$('mvDeleteHistory').onclick=mvDeleteSelected;$('mvSaveHistoryEdit').onclick=mvSaveHistoryEdit;
const mvOldAfterOpen=afterOpen;
afterOpen=function(){mvOldAfterOpen();try{mvEnsureStore();mvRefreshDAOptions();mvLoadHistory()}catch(e){console.warn('Riwayat pindah rute:',e.message)}};
const mvOldSetPage=setPage;
setPage=function(page){mvOldSetPage(page);if(page==='moveRoutePage'&&db)mvRefreshDAOptions()};
mvRefreshDAOptions();
