let SQL=null,db=null,map=null,markers=null,page=0,pageSize=50,lastCustomerQuery='',mapReady=false;const $=id=>document.getElementById(id);
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function rows(sql,params=[]){if(!db)return[];const st=db.prepare(sql);st.bind(params);let a=[];while(st.step())a.push(st.getAsObject());st.free();return a}function val(sql,p=[]){return rows(sql,p)[0]||{}}
function idbOpen(){return new Promise((res,rej)=>{let r=indexedDB.open('CustomerStudioSQLite',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}async function idbSet(bytes){let x=await idbOpen();await new Promise((res,rej)=>{let t=x.transaction('files','readwrite');t.objectStore('files').put(bytes,'main');t.oncomplete=res;t.onerror=()=>rej(t.error)});x.close()}async function idbGet(){let x=await idbOpen();let v=await new Promise((res,rej)=>{let r=x.transaction('files').objectStore('files').get('main');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});x.close();return v}async function persist(){if(!db)return;const bytes=db.export();await idbSet(bytes);$('dbStatus').innerHTML='<b>Database aktif dan tersimpan lokal di browser.</b>'}
async function init(){try{if(!window.initSqlJs)throw Error('Library SQLite WASM tidak termuat. Periksa koneksi internet.');SQL=await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/'+f});$('runtimeStatus').textContent='SQLite WASM siap';let saved=await idbGet();if(saved){db=new SQL.Database(new Uint8Array(saved));afterOpen();$('dbStatus').innerHTML='<b>Database dipulihkan otomatis dari penyimpanan browser.</b>'}}catch(e){$('runtimeStatus').textContent='Gagal memuat SQLite: '+e.message}}
function normHead(v){return String(v??'').trim().toLowerCase().replace(/\s+/g,' ')}
function cell(row,idx){return idx>=0&&idx<row.length?String(row[idx]??'').trim():''}
function splitPipeLine(line){let out=[],cur='',quoted=false;for(let i=0;i<line.length;i++){let ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cur+='"';i++}else quoted=!quoted}else if(ch==='|'&&!quoted){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out}
function gpsParts(gps){let m=String(gps??'').match(/[+-]?\d+(?:\.\d+)?/g);if(!m||m.length<2)return [null,null];let lat=Number(m[0]),lon=Number(m[1]);return Number.isFinite(lat)&&Number.isFinite(lon)?[lat,lon]:[null,null]}
async function excelRows(file){await window.v96EnsureLibrary('xlsx');const buf=await file.arrayBuffer();let wb=XLSX.read(buf,{type:'array',cellDates:false});let ws=wb.Sheets[wb.SheetNames[0]];return XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:false})}
function progressImport(pct,msg){$('importProgressBox').style.display='block';$('importProgressBar').style.width=Math.max(0,Math.min(100,pct))+'%';$('importProgressText').textContent=msg;$('importStatus').textContent=msg}

function mainImportSelection(){
 const selected=[];
 if($('rawTxtFile').files[0])selected.push('Data Customer');
 if($('salesXlsxFile').files[0])selected.push('Master DA');
 if($('coverXlsxFile').files[0])selected.push('Area Cover');
 return selected;
}
function updateMainImportSelection(){
 const selected=mainImportSelection();
 $('mainImportSelection').textContent=selected.length
  ?`Sumber dipilih (${selected.length}): ${selected.join(' · ')}. Hanya sumber ini yang akan diperbarui.`
  :'Belum ada file dipilih. Pilih satu atau beberapa file untuk diproses.';
}
function mainCoreSchema(d){
 d.exec(`PRAGMA journal_mode=MEMORY; PRAGMA synchronous=OFF;
 CREATE TABLE IF NOT EXISTS customers(customer_code TEXT PRIMARY KEY,customer_label TEXT NOT NULL,status_customer TEXT,no_identitas TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);
 CREATE TABLE IF NOT EXISTS assignments(assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,customer_label TEXT NOT NULL,da_code TEXT NOT NULL,hp TEXT,hb TEXT,minggu TEXT,depo TEXT,area TEXT,team TEXT,divisi TEXT,nama_da TEXT,urut TEXT,status_customer TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);
 CREATE TABLE IF NOT EXISTS sales(da_code TEXT PRIMARY KEY,depo TEXT,area TEXT,team TEXT,urut TEXT,divisi TEXT,nama_da TEXT,display_order INTEGER,status_da TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS area_cover(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kecamatan1 TEXT,kecamatan2 TEXT,kode_kec TEXT,podes TEXT,cover_ab2 TEXT,cover_ab3 TEXT,team_ot_ab2 TEXT,team_ot_ab3 TEXT,pilot_ab4 TEXT);
 CREATE INDEX IF NOT EXISTS idx_assign_customer ON assignments(customer_code);
 CREATE INDEX IF NOT EXISTS idx_assign_da ON assignments(da_code);
 CREATE INDEX IF NOT EXISTS idx_assign_depo_div ON assignments(depo,divisi);
 CREATE INDEX IF NOT EXISTS idx_customer_kec ON customers(kecamatan);`);
}
function mainSalesMapFromDb(d){
 const out=new Map(),st=d.prepare('SELECT da_code,depo,area,team,urut,divisi,nama_da FROM sales');
 try{while(st.step()){const x=st.getAsObject(),code=String(x.da_code??'').trim();if(code)out.set(code.toUpperCase(),{
  depo:String(x.depo??''),area:String(x.area??''),team:String(x.team??''),
  urut:String(x.urut??''),divisi:String(x.divisi??''),nama_da:String(x.nama_da??'')
 })}}finally{st.free()}
 return out;
}
async function importSourceFiles(){
 await window.v96EnsureLibrary('xlsx');
 const txt=$('rawTxtFile').files[0],sf=$('salesXlsxFile').files[0],cf=$('coverXlsxFile').files[0];
 const selected=mainImportSelection();
 if(!selected.length){alert('Pilih minimal satu sumber: Data Customer, Master DA, atau Area Cover.');return}
 if(!SQL||!window.XLSX)throw Error('Library SQLite atau Excel belum siap. Periksa koneksi internet.');
 if(db&&!confirm(`Import akan memperbarui: ${selected.join(', ')}.\n\nSumber lain dan modul LPD/Pecah Wilayah tetap dipertahankan. Lanjutkan?`))return;
 const btn=$('startImportBtn');btn.disabled=true;
 let next=null,previous=db;
 try{
  progressImport(2,'Membaca file sumber yang dipilih…');
  let lines=null,ix=null,salesRows=null,si=null,coverRows=null;
  if(txt){
   const raw=await txt.text();lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());
   if(lines.length<2)throw Error('File TXT Data Customer tidak memiliki baris data.');
   const header=splitPipeLine(lines[0]).map(normHead);ix=name=>header.indexOf(normHead(name));
   const required=['kd da','customer','status customer','no. identitas','alamat','kecamatan','kelurahan','lk','tipe rute','nuk','hp','hb','minggu','titik gps'];
   const missing=required.filter(x=>ix(x)<0);if(missing.length)throw Error('Kolom TXT Data Customer tidak lengkap: '+missing.join(', '));
  }
  if(sf){
   salesRows=await excelRows(sf);if(salesRows.length<2)throw Error('Master DA Excel kosong.');
   const sh=salesRows[0].map(normHead);si=name=>sh.indexOf(normHead(name));
   const required=['kode baru','depo','area','team','urut','div','nama da'];
   const missing=required.filter(x=>si(x)<0);if(missing.length)throw Error('Kolom Master DA tidak ditemukan: '+missing.join(', '));
  }
  if(cf){coverRows=await excelRows(cf);if(coverRows.length<3)throw Error('Area Cover Excel tidak memiliki data.')}
  progressImport(8,'Menyiapkan database kerja…');
  next=previous?new SQL.Database(previous.export()):new SQL.Database();
  mainCoreSchema(next);

  let salesCount=Number(rowsFromDb(next,'SELECT COUNT(*) n FROM sales')[0]?.n||0);
  if(sf){
   const oldStatus=new Map();
   try{rowsFromDb(next,'SELECT da_code,status_da FROM sales').forEach(x=>oldStatus.set(String(x.da_code).toUpperCase(),String(x.status_da||'')))}catch(_){}
   next.run('DELETE FROM sales');
   const ins=next.prepare('INSERT INTO sales(da_code,depo,area,team,urut,divisi,nama_da,display_order,status_da) VALUES(?,?,?,?,?,?,?,?,?)');
   const seen=new Set();let order=0;
   try{
    for(let i=1;i<salesRows.length;i++){
     const r=salesRows[i],code=cell(r,si('Kode Baru'));if(!code)continue;
     const key=code.toUpperCase();if(seen.has(key))continue;seen.add(key);order++;
     const div=cell(r,si('DIV'));
     const status=oldStatus.get(key)||(['AB2','AB3','AB23','AB4','SPC BB','HGT'].includes(div.toUpperCase())?'AKTIF':'TIDAK AKTIF');
     ins.run([code,cell(r,si('DEPO')),cell(r,si('AREA')),cell(r,si('TEAM')),cell(r,si('URUT')),div,cell(r,si('NAMA DA')),order,status]);
    }
   }finally{ins.free()}
   salesCount=seen.size;
  }
  const salesMap=mainSalesMapFromDb(next);
  if(txt&&!salesMap.size)throw Error('Master Sales belum tersedia. Import Master DA terlebih dahulu atau pilih Master DA bersamaan dengan Data Customer.');

  let customerImported=0,customerSkipped=0,coverCount=0,approvalCleared=0;const unmatchedDA=new Set();
  if(txt){
   next.run('BEGIN');
   try{
    const hasApproval=rowsFromDb(next,"SELECT name FROM sqlite_master WHERE type='table' AND name='pw_area_adjustment_approval'").length>0;
    if(hasApproval){approvalCleared=Number(rowsFromDb(next,'SELECT COUNT(*) n FROM pw_area_adjustment_approval')[0]?.n||0);next.run('DELETE FROM pw_area_adjustment_approval')}
    next.run('DELETE FROM assignments');next.run('DELETE FROM customers');
    const insC=next.prepare('INSERT OR REPLACE INTO customers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const insA=next.prepare(`INSERT INTO assignments(customer_code,customer_label,da_code,hp,hb,minggu,depo,area,team,divisi,nama_da,urut,status_customer,alamat,kecamatan,kelurahan,lk,tipe_rute,nuk,gps,gps_lat,gps_lon) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    try{
     for(let i=1;i<lines.length;i++){
      const r=splitPipeLine(lines[i]),label=cell(r,ix('Customer'));
      const code=label.includes('-')?label.slice(0,label.indexOf('-')).trim():label,da=cell(r,ix('Kd DA'));
      if(!code||!da){customerSkipped++;continue}
      const status=cell(r,ix('Status Customer')),ident=cell(r,ix('No. Identitas')),alamat=cell(r,ix('Alamat'));
      const kec=cell(r,ix('Kecamatan')),kel=cell(r,ix('Kelurahan')),lk=cell(r,ix('LK'));
      const tipe=cell(r,ix('Tipe Rute')),nuk=cell(r,ix('NUK')),hp=cell(r,ix('HP')),hb=cell(r,ix('HB'));
      const minggu=cell(r,ix('Minggu')),gps=cell(r,ix('Titik GPS')),[lat,lon]=gpsParts(gps);
      const sale=salesMap.get(da.toUpperCase())||{};
      if(!sale.divisi)unmatchedDA.add(da);
      insC.run([code,label,status,ident,alamat,kec,kel,lk,tipe,nuk,gps,lat,lon]);
      insA.run([code,label,da,hp,hb,minggu,sale.depo||'',sale.area||'',sale.team||'',sale.divisi||'',sale.nama_da||'',sale.urut||'',status,alamat,kec,kel,lk,tipe,nuk,gps,lat,lon]);
      customerImported++;
      if(i%3000===0){progressImport(30+Math.round(i/lines.length*48),`Memproses Data Customer ${i.toLocaleString('id-ID')} / ${(lines.length-1).toLocaleString('id-ID')} baris…`);await new Promise(resolve=>setTimeout(resolve,0))}
     }
    }finally{insC.free();insA.free()}
    next.run('COMMIT');
   }catch(e){try{next.run('ROLLBACK')}catch(_){}throw e}
   next.exec('CREATE INDEX IF NOT EXISTS idx_assign_customer ON assignments(customer_code); CREATE INDEX IF NOT EXISTS idx_assign_da ON assignments(da_code); CREATE INDEX IF NOT EXISTS idx_assign_depo_div ON assignments(depo,divisi); CREATE INDEX IF NOT EXISTS idx_customer_kec ON customers(kecamatan);');
  }else if(sf){
   next.run(`UPDATE assignments SET
    depo=COALESCE((SELECT s.depo FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE),depo),
    area=COALESCE((SELECT s.area FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE),area),
    team=COALESCE((SELECT s.team FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE),team),
    divisi=COALESCE((SELECT s.divisi FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE),divisi),
    nama_da=COALESCE((SELECT s.nama_da FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE),nama_da),
    urut=COALESCE((SELECT s.urut FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE),urut)
    WHERE EXISTS(SELECT 1 FROM sales s WHERE s.da_code=assignments.da_code COLLATE NOCASE)`);
  }
  if(cf){
   progressImport(84,'Memproses Area Cover Excel…');next.run('BEGIN');
   try{
    next.run('DELETE FROM area_cover');
    const ins=next.prepare('INSERT INTO area_cover(wil,depo,kecamatan1,kecamatan2,kode_kec,podes,cover_ab2,cover_ab3,team_ot_ab2,team_ot_ab3,pilot_ab4) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
    try{for(let i=2;i<coverRows.length;i++){const r=coverRows[i];if(!cell(r,0)&&!cell(r,2)&&!cell(r,3))continue;ins.run([cell(r,0),cell(r,1),cell(r,2),cell(r,3),cell(r,4),cell(r,5),cell(r,6),cell(r,7),cell(r,8),cell(r,9),cell(r,10)]);coverCount++}}
    finally{ins.free()}
    next.run('COMMIT');
   }catch(e){try{next.run('ROLLBACK')}catch(_){}throw e}
  }
  progressImport(94,'Menyimpan pembaruan ke database browser…');
  const oldDb=previous,importedDb=next;db=importedDb;next=null;
  try{await persist()}catch(e){db=oldDb;importedDb.close();throw e}
  if(oldDb&&oldDb!==db)oldDb.close();
  afterOpen();
  const summary=[];
  if(txt)summary.push(`${customerImported.toLocaleString('id-ID')} penugasan Data Customer`);
  if(sf)summary.push(`${salesCount.toLocaleString('id-ID')} Master DA`);
  if(cf)summary.push(`${coverCount.toLocaleString('id-ID')} Area Cover`);
  if(txt)summary.push(`${customerSkipped.toLocaleString('id-ID')} baris dilewati`);
  if(txt&&unmatchedDA.size)summary.push(`${unmatchedDA.size.toLocaleString('id-ID')} kode DA tidak ditemukan di Master Sales`);
  if(txt&&approvalCleared)summary.push(`${approvalCleared.toLocaleString('id-ID')} ACC per-penugasan direset untuk mencegah ACC lama diterapkan ke assignment baru`);
  progressImport(100,'Selesai · '+summary.join(' · ')+'.');
  toast(selected.length===1?`${selected[0]} berhasil diperbarui.`:'Sumber terpilih berhasil diperbarui.');
  updateMainImportSelection();
 }catch(e){
  if(next)next.close();
  progressImport(0,'Import gagal: '+(e.message||e));
  alert('Import gagal: '+(e.message||e));
 }finally{btn.disabled=false}
}

async function openFile(file){if(!SQL)throw Error('SQLite belum siap');$('dbStatus').textContent='Membaca database…';let bytes=new Uint8Array(await file.arrayBuffer());let next=new SQL.Database(bytes);let required=['customers','assignments','sales','area_cover'];let names=rowsFromDb(next,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);for(let t of required)if(!names.includes(t))throw Error('Tabel '+t+' tidak ditemukan.');if(db)db.close();db=next;await persist();afterOpen()}
function rowsFromDb(d,s){let st=d.prepare(s),a=[];while(st.step())a.push(st.getAsObject());st.free();return a}
function afterOpen(){rrFillFilters();rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();rrBuild();const c=val('SELECT COUNT(*) n FROM customers').n,a=val('SELECT COUNT(*) n FROM assignments').n,s=val('SELECT COUNT(*) n FROM sales').n,v=val('SELECT COUNT(*) n FROM area_cover').n;$('backupBtn').disabled=false;$('exportCustomer').disabled=false;if($('exportAllExcel'))$('exportAllExcel').disabled=false;$('dbStatus').innerHTML='<b>Database aktif.</b> '+Number(c).toLocaleString('id-ID')+' customer · '+Number(a).toLocaleString('id-ID')+' penugasan';$('dbDetails').innerHTML=`<p>Customer: <b>${Number(c).toLocaleString('id-ID')}</b></p><p>Penugasan DA: <b>${Number(a).toLocaleString('id-ID')}</b></p><p>Master DA: <b>${Number(s).toLocaleString('id-ID')}</b></p><p>Area Cover: <b>${Number(v).toLocaleString('id-ID')}</b></p><p>Ukuran file saat ini: ${(db.export().length/1048576).toFixed(1)} MB</p>`;fillFilters();refreshScopedFilters('fDepo','fDiv','fTeam','fDA','assignments');refreshRouteWeekFilters('fDepo','fDiv','fTeam','fDA','fHp','fMinggu');refreshScopedFilters('salesDepo','salesDiv',null,'salesDA','sales');refreshScopedFilters('mapDepo','mapDiv',null,'mapDA','assignments');refreshRouteWeekFilters('mapDepo','mapDiv',null,'mapDA','mapHp','mapMinggu');dashboard();loadCustomers();loadSales();loadCover()}
function fill(id,sql,label){let el=$(id),old=el.value;el.innerHTML='<option value="">'+label+'</option>'+rows(sql).map(r=>`<option value="${esc(r.v)}">${esc(r.v)}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old}
function fillFilters(){fill('fDepo',"SELECT DISTINCT depo v FROM assignments WHERE depo IS NOT NULL AND depo<>'' ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE",'Semua Depo');fill('fDiv',"SELECT DISTINCT divisi v FROM assignments WHERE divisi IS NOT NULL AND divisi<>'' ORDER BY divisi",'Semua Divisi');fill('fTeam',"SELECT DISTINCT team v FROM assignments WHERE team IS NOT NULL AND team<>'' ORDER BY team",'Semua Tim');{let el=$('fDA'),old=el.value;el.innerHTML='<option value="">Semua DA</option>'+rows("SELECT a.da_code,COALESCE(MAX(s.nama_da),MAX(a.nama_da)) nama_da FROM assignments a LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE WHERE a.da_code IS NOT NULL AND a.da_code<>'' GROUP BY a.da_code ORDER BY COALESCE(MIN(s.display_order),2147483647),COALESCE(MIN(s.rowid),2147483647),a.da_code").map(r=>`<option value="${esc(r.da_code)}">${esc(r.da_code+' — '+(r.nama_da||''))}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old;}fill('fHp',"SELECT DISTINCT hp v FROM assignments WHERE hp IS NOT NULL AND hp<>'' ORDER BY CAST(hp AS INTEGER),hp",'Semua Rute/HP');fill('fMinggu',"SELECT DISTINCT minggu v FROM assignments WHERE minggu IS NOT NULL AND minggu<>'' ORDER BY minggu",'Semua Pekan/Minggu');fill('salesDepo','SELECT DISTINCT depo v FROM sales WHERE depo IS NOT NULL ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE','Semua Depo');fill('salesDiv','SELECT DISTINCT divisi v FROM sales WHERE divisi IS NOT NULL ORDER BY divisi','Semua Divisi');{let el=$('salesDA'),old=el.value;el.innerHTML='<option value="">Semua DA</option>'+rows("SELECT da_code,nama_da FROM sales ORDER BY COALESCE(display_order,rowid),rowid").map(r=>`<option value="${esc(r.da_code)}">${esc(r.da_code+' — '+(r.nama_da||''))}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old;}fill('coverDepo','SELECT DISTINCT depo v FROM area_cover WHERE depo IS NOT NULL ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE','Semua Depo');for(let id of ['mapDepo','mapDiv']){let src={mapDepo:'fDepo',mapDiv:'fDiv'}[id];$(id).innerHTML=$(src).innerHTML}fill('mapKec',"SELECT DISTINCT kecamatan v FROM customers WHERE kecamatan IS NOT NULL AND kecamatan<>'' ORDER BY kecamatan",'Semua Kecamatan');{let el=$('mapDA'),old=el.value;el.innerHTML='<option value="">Semua DA</option>'+rows("SELECT da_code,nama_da FROM sales ORDER BY COALESCE(display_order,rowid),rowid").map(r=>`<option value="${esc(r.da_code)}">${esc(r.da_code+' — '+(r.nama_da||''))}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old;}fill('mapHp',"SELECT DISTINCT hp v FROM assignments WHERE hp IS NOT NULL AND hp<>'' ORDER BY CAST(hp AS INTEGER),hp",'Semua Rute/HP');fill('mapMinggu',"SELECT DISTINCT minggu v FROM assignments WHERE minggu IS NOT NULL AND minggu<>'' ORDER BY minggu",'Semua Pekan/Minggu')}
function refreshScopedFilters(depoId,divId,teamId,daId,table='assignments'){
 const depo=$(depoId)?.value||'',div=$(divId)?.value||'',team=$(teamId)?.value||'';
 const source=table==='sales'?'sales':'assignments';
 const conditions=[],params=[];
 if(depo){conditions.push('depo=?');params.push(depo)}
 const where=conditions.length?'WHERE '+conditions.join(' AND '):'';
 const divRows=rows(`SELECT DISTINCT divisi v FROM ${source} ${where}${where?' AND':'WHERE'} divisi IS NOT NULL AND trim(divisi)<>'' ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,divisi`,params);
 const validDiv=divRows.some(x=>x.v===div);
 setFilterOptions(divId,'Semua Divisi',divRows,validDiv?div:'');
 const c2=[],p2=[];if(depo){c2.push('depo=?');p2.push(depo)}if(validDiv){c2.push('divisi=?');p2.push(div)}
 const w2=c2.length?'WHERE '+c2.join(' AND '):'';
 const teamRows=rows(`SELECT DISTINCT team v FROM ${source} ${w2}${w2?' AND':'WHERE'} team IS NOT NULL AND trim(team)<>'' ORDER BY team`,p2);
 const validTeam=teamRows.some(x=>x.v===team);setFilterOptions(teamId,'Semua Tim',teamRows,validTeam?team:'');
 const c3=[...c2],p3=[...p2];if(validTeam){c3.push('team=?');p3.push(team)}const w3=c3.length?'WHERE '+c3.join(' AND '):'';
 const daRows=rows(`SELECT da_code v,MAX(nama_da) nama_da FROM ${source} ${w3}${w3?' AND':'WHERE'} da_code IS NOT NULL AND trim(da_code)<>'' GROUP BY da_code ORDER BY ${source==='sales'?'COALESCE(MIN(display_order),2147483647),MIN(rowid),da_code':'COALESCE((SELECT MIN(s.display_order) FROM sales s WHERE s.da_code='+source+'.da_code COLLATE NOCASE),2147483647),COALESCE((SELECT MIN(s.rowid) FROM sales s WHERE s.da_code='+source+'.da_code COLLATE NOCASE),2147483647),da_code'}`,p3);
 const oldDa=$(daId).value;setFilterOptions(daId,'Semua DA',daRows.map(x=>({v:x.v,label:x.v+' — '+(x.nama_da||'')})),daRows.some(x=>x.v===oldDa)?oldDa:'');
}
function setFilterOptions(id,label,list,selected=''){
 const el=$(id);if(!el)return;el.innerHTML=`<option value="">${label}</option>`+list.map(x=>`<option value="${esc(x.v)}">${esc(x.label||x.v)}</option>`).join('');el.value=selected;
}
function refreshRouteWeekFilters(depoId,divId,teamId,daId,hpId,weekId){
 const cond=[],params=[];
 for(const [id,col] of [[depoId,'depo'],[divId,'divisi'],[teamId,'team'],[daId,'da_code']]){const v=id&&$(id)?$(id).value:'';if(v){cond.push(col+'=?');params.push(v)}}
 const base=cond.length?'WHERE '+cond.join(' AND '):'';
 const hpRows=rows(`SELECT DISTINCT hp v FROM assignments ${base}${base?' AND':'WHERE'} hp IS NOT NULL AND trim(hp)<>'' ORDER BY CAST(trim(hp) AS INTEGER),hp`,params);
 const oldHp=$(hpId).value;setFilterOptions(hpId,'Semua Rute/HP',hpRows,hpRows.some(x=>x.v===oldHp)?oldHp:'');
 const wc=[...cond],wp=[...params];if($(hpId).value){wc.push('hp=?');wp.push($(hpId).value)}
 const ww=wc.length?'WHERE '+wc.join(' AND '):'';
 const weekRows=rows(`SELECT DISTINCT minggu v FROM assignments ${ww}${ww?' AND':'WHERE'} minggu IS NOT NULL AND trim(minggu)<>'' ORDER BY minggu`,wp);
 const oldWeek=$(weekId).value;setFilterOptions(weekId,'Semua Pekan/Minggu',weekRows,weekRows.some(x=>x.v===oldWeek)?oldWeek:'');
}
function dashboard(){let c=val('SELECT COUNT(*) n FROM customers').n,a=val('SELECT COUNT(*) n FROM assignments').n,s=val('SELECT COUNT(*) n FROM sales').n,v=val('SELECT COUNT(*) n FROM area_cover').n;$('metrics').innerHTML=[[c,'Customer'],[a,'Penugasan DA'],[s,'Master DA'],[v,'Area Cover']].map((x,i)=>`<div class="card kpi" role="button" tabindex="0" onclick="setPage(['customers','customers','sales','cover'][${i}])"><div class="kpi-label">${x[1]}</div><div class="metric">${Number(x[0]).toLocaleString('id-ID')}</div><div class="hint">Lihat detail →</div></div>`).join('');$('depoStats').innerHTML=rows('SELECT depo,COUNT(*) n FROM assignments GROUP BY depo ORDER BY n DESC').map(r=>`<p>${esc(r.depo||'(kosong)')} <b style="float:right">${Number(r.n).toLocaleString('id-ID')}</b></p>`).join('');$('divStats').innerHTML=rows('SELECT divisi,COUNT(*) n FROM assignments GROUP BY divisi ORDER BY n DESC').map(r=>`<p>${esc(r.divisi||'(kosong)')} <b style="float:right">${Number(r.n).toLocaleString('id-ID')}</b></p>`).join('')}
function customerWhere(includeStatus=true){let q=$('q').value.trim(),p=[],w=[];if(q){w.push('(c.customer_code LIKE ? OR c.customer_label LIKE ? OR c.alamat LIKE ? OR c.kecamatan LIKE ? OR a.da_code LIKE ? OR a.nama_da LIKE ?)');p.push(...Array(6).fill('%'+q+'%'))}for(let [id,col] of [['fDepo','a.depo'],['fDiv','a.divisi'],['fTeam','a.team'],['fDA','a.da_code'],['fHp','a.hp'],['fMinggu','a.minggu']])if($(id).value){w.push(col+'=?');p.push($(id).value)}if(includeStatus&&$('fStatus')?.value){const st=$('fStatus').value,eligible="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')";if(st==='aktif')w.push(`${eligible} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6`);else if(st==='tidak_aktif')w.push(`${eligible} AND CAST(trim(a.hp) AS INTEGER)=7`);else if(st==='tampungan')w.push(`NOT ${eligible}`)}return {where:w.length?'WHERE '+w.join(' AND '):'',params:p}}
function loadCustomers(){if(!db)return;let base=customerWhere(false),{where,params}=customerWhere();let total=val(`SELECT COUNT(*) n FROM assignments a JOIN customers c USING(customer_code) ${where}`,params).n;let eligible="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')";let activeN=val(`SELECT COUNT(DISTINCT c.customer_code) n FROM assignments a JOIN customers c USING(customer_code) ${base.where}${base.where?' AND':'WHERE'} ${eligible} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6`,base.params).n;let route7N=val(`SELECT COUNT(DISTINCT c.customer_code) n FROM assignments a JOIN customers c USING(customer_code) ${base.where}${base.where?' AND':'WHERE'} ${eligible} AND CAST(trim(a.hp) AS INTEGER)=7`,base.params).n;let data=rows(`WITH filtered AS (SELECT c.customer_code,c.customer_label,c.kecamatan,c.kelurahan,a.da_code,COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da) AS nama_da,COALESCE(NULLIF(trim(a.depo),''),s.depo) AS depo,COALESCE(NULLIF(trim(a.divisi),''),s.divisi) AS divisi,a.hp,a.minggu,c.gps,COUNT(*) OVER(PARTITION BY COALESCE(NULLIF(trim(a.depo),''),s.depo),COALESCE(NULLIF(trim(a.divisi),''),s.divisi),a.da_code,a.hp,a.minggu,c.kecamatan) kec_count,COALESCE(s.rowid,2147483647) sales_order FROM assignments a JOIN customers c USING(customer_code) LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE ${where}) SELECT * FROM filtered ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE,CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,sales_order,CAST(trim(hp) AS INTEGER),hp,CASE WHEN minggu GLOB '[0-9]*' THEN CAST(minggu AS INTEGER) ELSE 999 END,minggu,kec_count DESC,kecamatan COLLATE NOCASE,customer_code LIMIT ? OFFSET ?`,[...params,pageSize,page*pageSize]);$('customerRows').innerHTML=data.map(r=>`<tr><td><a class="link" onclick="showCustomer('${esc(r.customer_code)}')">${esc(r.customer_code)}</a></td><td>${esc(r.customer_label.replace(r.customer_code+'-',''))}</td><td>${esc(r.kecamatan)}</td><td>${esc(r.kelurahan)}</td><td>${esc(r.da_code)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.depo)}</td><td>${esc(r.divisi)}</td><td>${esc(r.hp)}</td><td>${esc(r.minggu)}</td><td>${r.gps?`<a class="link" target="_blank" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.gps)}">Buka peta</a>`:'-'}</td></tr>`).join('')||'<tr><td colspan="11">Tidak ada data.</td></tr>';$('customerInfo').textContent=`Menampilkan ${total? page*pageSize+1:0}–${Math.min((page+1)*pageSize,total)} dari ${Number(total).toLocaleString('id-ID')} penugasan`;$('filterSummary').textContent=`${Number(total).toLocaleString('id-ID')} hasil · Aktif (${Number(activeN).toLocaleString('id-ID')} customer) · Rute 7 (${Number(route7N).toLocaleString('id-ID')} customer) · ${[...['fDepo','fDiv','fTeam','fDA','fHp','fMinggu','fStatus'].filter(id=>$(id).value).map(id=>$(id).selectedOptions[0].text),$('q').value?`kata: ${$('q').value}`:null].filter(Boolean).join(' · ')||'Tanpa filter'}`; $('prevPage').disabled=page===0;$('nextPage').disabled=(page+1)*pageSize>=total;lastCustomerQuery=JSON.stringify({where,params})}
function showCustomer(code){
 const c=rows('SELECT * FROM customers WHERE customer_code=?',[code])[0];
 const a=rows('SELECT * FROM assignments WHERE customer_code=? ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE,divisi,da_code',[code]);
 if(!c)return toast('Data customer tidak ditemukan.');
 $('detailTitle').textContent=c.customer_label;
 $('detailContent').innerHTML=`
  <div class="detailgrid">
   ${[['Kode Customer',c.customer_code],['Status',c.status_customer],['No. Identitas',c.no_identitas],['Alamat',c.alamat],['Kecamatan',c.kecamatan],['Kelurahan',c.kelurahan],['GPS',c.gps]].map(x=>`<div class="kv"><small>${x[0]}</small><b>${esc(x[1])}</b></div>`).join('')}
  </div>
   <section class="v95-photo-panel" id="v95CustomerPhotoPanel" data-customer-code="${esc(code)}">
    <div class="sectiontitle"><div><h3>Foto & Dokumen Customer</h3><div class="v95-photo-sub">Upload langsung dari kartu kategori. Foto lama dipertahankan sebagai riwayat; foto terbaru menjadi foto utama.</div></div><span class="pill">Google Drive</span></div>
    <div id="v95StorePhotoCards" class="v95-photo-grid"><div class="muted small">Memuat foto dan dokumen customer…</div></div>
    <details class="v95-photo-history"><summary>Riwayat foto toko</summary><div id="v95StorePhotoHistory" class="v95-photo-history-list"><span class="muted small">Memuat riwayat…</span></div></details>
    <div class="sectiontitle" style="margin-top:18px"><div><h3>Foto Kunjungan</h3><div class="v95-photo-sub">Dokumentasi kunjungan tersimpan berdasarkan tanggal. Tidak menimpa foto sebelumnya.</div></div></div>
    <div class="v95-photo-controls">
     <label>Foto kunjungan<input id="v95VisitPhotoFile" type="file" accept="image/*" capture="environment"></label>
     <label>Keterangan<textarea id="v95VisitNotes" rows="2" placeholder="Catatan singkat kunjungan"></textarea></label>
     <button type="button" class="primary" id="v95UploadVisitPhoto">Upload foto kunjungan</button>
    </div>
    <details class="v95-photo-history"><summary>Riwayat kunjungan</summary><div id="v95VisitPhotoHistory" class="v95-photo-history-list"><span class="muted small">Memuat riwayat…</span></div></details>
    <div id="v95DriveAutoStatus" class="v95-drive-auto-status">Google Drive akan terhubung otomatis menggunakan folder tersimpan.</div>
    <div id="v95PhotoPreview" class="v95-photo-preview"><button type="button" id="v95ClosePhotoPreview">Tutup foto</button><div id="v95PhotoPreviewName" class="small muted"></div><img id="v95PhotoPreviewImage" alt="Foto customer"></div>
   </section>
   <h3>Penugasan DA (${a.length})</h3>
  <div class="tablewrap"><table><thead><tr><th>Kode DA</th><th>Nama DA</th><th>Depo</th><th>Divisi</th><th>HP</th><th>Minggu</th><th>Team</th></tr></thead>
  <tbody>${a.map(x=>`<tr><td>${esc(x.da_code)}</td><td>${esc(x.nama_da)}</td><td>${esc(x.depo)}</td><td>${esc(x.divisi)}</td><td>${esc(x.hp)}</td><td>${esc(x.minggu)}</td><td>${esc(x.team)}</td></tr>`).join('')}</tbody></table></div>
  <div class="customer-lpd-actions">
   <button type="button" class="primary" onclick="showCustomerLPD('${esc(code)}')">Cek LPD per Divisi</button>
   <span class="hint">Memeriksa semua faktur LPD berdasarkan kode customer dan setiap divisi penugasan.</span>
  </div>
  <div id="customerLpdResult" class="customer-lpd-result" style="display:none"></div>`;
 $('detailModal').classList.add('show');
 if(typeof v95BindCustomerPhotos==='function')v95BindCustomerPhotos(code);
}

function showCustomerLPD(code){
 const host=$('customerLpdResult');
 if(!host)return;
 try{
  if(typeof lpdEnsureStore==='function')lpdEnsureStore();
  const divRows=rows(`SELECT divisi,
    MIN(CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 9 END) div_order
   FROM assignments
   WHERE trim(customer_code)=? AND trim(COALESCE(divisi,''))<>''
   GROUP BY upper(trim(divisi)),divisi
   ORDER BY div_order,divisi COLLATE NOCASE`,[code]);
  if(!divRows.length){
   host.style.display='block';
   host.innerHTML='<div class="notice">Customer ini belum memiliki penugasan divisi untuk diperiksa.</div>';
   return;
  }
  const moneyNumber=v=>{
   const s=String(v??'').trim().replace(/,/g,'');
   if(!s)return 0;
   const n=Number(s);
   return Number.isFinite(n)?n:0;
  };
  const moneyDisplay=v=>typeof lpdAmountDisplay==='function'
   ?lpdAmountDisplay(String(v))
   :new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v);
  const sections=[];
  for(const d of divRows){
   const div=String(d.divisi||'').trim();
   const invoices=rows(`SELECT kd_customer,nama_customer,tgl_faktur,nomor_faktur,da_asal,tgl_jt,nilai_faktur,saldo
    FROM lpd_records
    WHERE trim(kd_customer)=? AND upper(trim(divisi))=upper(trim(?))
    ORDER BY CASE WHEN trim(COALESCE(tgl_faktur,''))='' THEN 1 ELSE 0 END,
     tgl_faktur,nomor_faktur,id`,[code,div]);
   // Divisions without LPD invoices are intentionally omitted from the result.
   if(!invoices.length)continue;

   const totalInvoice=invoices.reduce((sum,x)=>sum+moneyNumber(x.nilai_faktur),0);
   const totalSaldo=invoices.reduce((sum,x)=>sum+moneyNumber(x.saldo),0);
   const totalRow=invoices.length>1
    ?`<tr class="customer-lpd-total-row">
       <td colspan="6"><b>TOTAL ${invoices.length.toLocaleString('id-ID')} FAKTUR · ${esc(div)}</b></td>
       <td class="customer-lpd-money"><b>${esc(moneyDisplay(totalInvoice))}</b></td>
       <td class="customer-lpd-money"><b>${esc(moneyDisplay(totalSaldo))}</b></td>
      </tr>`:'';
   sections.push(`<section class="customer-lpd-division">
    <div class="customer-lpd-division-head"><b>${esc(div)}</b><span class="customer-lpd-found-count">${invoices.length.toLocaleString('id-ID')} faktur ditemukan</span></div>
    <div class="tablewrap customer-lpd-tablewrap"><table class="customer-lpd-table">
     <thead><tr><th>Kode Customer</th><th>Nama Customer</th><th>Tgl Faktur</th><th>Nomor Faktur</th><th>DA Asal</th><th>Tgl JT</th><th>Nilai Faktur</th><th>Saldo</th></tr></thead>
     <tbody>${invoices.map(x=>`<tr>
      <td>${esc(x.kd_customer)}</td><td>${esc(x.nama_customer)}</td>
      <td>${esc(typeof lpdDateDisplay==='function'?lpdDateDisplay(x.tgl_faktur):x.tgl_faktur)}</td>
      <td>${esc(x.nomor_faktur)}</td><td>${esc(x.da_asal)}</td>
      <td>${esc(typeof lpdDateDisplay==='function'?lpdDateDisplay(x.tgl_jt):x.tgl_jt)}</td>
      <td class="customer-lpd-money">${esc(moneyDisplay(moneyNumber(x.nilai_faktur)))}</td>
      <td class="customer-lpd-money">${esc(moneyDisplay(moneyNumber(x.saldo)))}</td>
     </tr>`).join('')}${totalRow}</tbody>
    </table></div>
   </section>`);
  }
  const foundDivisions=sections.length;
  host.style.display='block';
  host.innerHTML=`<div class="customer-lpd-result-title"><h3>Hasil Pemeriksaan LPD · ${esc(code)}</h3><span>${foundDivisions} dari ${divRows.length} divisi memiliki faktur LPD</span></div>${foundDivisions?sections.join(''):'<div class="notice">Tidak ada faktur LPD untuk customer ini pada seluruh divisi penugasannya.</div>'}`;
 }catch(e){
  host.style.display='block';
  host.innerHTML=`<div class="error">Gagal memeriksa LPD: ${esc(e.message||e)}</div>`;
 }
}
function closeModal(){$('detailModal').classList.remove('show')}
let salesFormMode='add',salesOriginalCode='';
function ensureSalesStatusColumn(){
 if(!db)return;
 const cols=rows('PRAGMA table_info(sales)');
 if(!cols.some(c=>String(c.name).toLowerCase()==='status_da'))db.run("ALTER TABLE sales ADD COLUMN status_da TEXT DEFAULT ''");
 if(!cols.some(c=>String(c.name).toLowerCase()==='display_order')){
  db.run('ALTER TABLE sales ADD COLUMN display_order INTEGER');
  db.run('UPDATE sales SET display_order=rowid');
 }
}
function defaultSalesStatus(divisi){
 return ['AB2','AB3','AB23','AB4','SPC BB','HGT'].includes(String(divisi||'').trim().toUpperCase())?'AKTIF':'TIDAK AKTIF';
}

function openSalesModal(mode='add',code=''){
 if(!db)return toast('Buka database terlebih dahulu');
 ensureSalesStatusColumn();
 salesFormMode=mode;salesOriginalCode=code;
 const r=mode==='edit'?rows('SELECT * FROM sales WHERE da_code=? COLLATE NOCASE',[code])[0]:null;
 $('salesModalTitle').textContent=mode==='edit'?'Edit Data DA':'Tambah Data DA';
 $('salesFormNote').textContent=mode==='edit'?'Jika Kode DA diganti, kode pada seluruh penugasan DA terkait juga akan diperbarui.':'Tambahkan DA baru ke Master Sales.';
 $('salesFormCode').disabled=mode==='edit'&&false;
 $('salesFormCode').value=r?.da_code||'';
 $('salesFormName').value=r?.nama_da||'';
 $('salesFormDepo').value=r?.depo||'';
 $('salesFormArea').value=r?.area||'';
 $('salesFormTeam').value=r?.team||'';
 $('salesFormDiv').value=r?.divisi||'';
 $('salesFormStatus').value=r?.status_da||defaultSalesStatus(r?.divisi||'');
 $('salesModal').classList.add('show');
}
function closeSalesModal(){$('salesModal').classList.remove('show')}
function saveSalesForm(){
 if(!db)return;
 ensureSalesStatusColumn();
 const code=$('salesFormCode').value.trim(),name=$('salesFormName').value.trim(),depo=$('salesFormDepo').value.trim(),area=$('salesFormArea').value.trim(),team=$('salesFormTeam').value.trim(),divisi=$('salesFormDiv').value.trim(),statusDa=$('salesFormStatus').value;
 if(!code)return toast('Kode DA wajib diisi');
 const collision=rows('SELECT da_code FROM sales WHERE da_code=? COLLATE NOCASE AND da_code<>? COLLATE NOCASE',[code,salesOriginalCode]);
 if(collision.length)return toast('Kode DA tersebut sudah digunakan');
 try{
  if(salesFormMode==='add'){
   const next=Number(val('SELECT COALESCE(MAX(display_order),0) n FROM sales').n)||0;
   db.run('INSERT INTO sales(da_code,depo,area,team,urut,divisi,nama_da,status_da,display_order) VALUES(?,?,?,?,?,?,?,?,?)',[code,depo,area,team,String(next+1),divisi,name,statusDa,next+1]);
  }else{
   db.run('UPDATE sales SET da_code=?,depo=?,area=?,team=?,divisi=?,nama_da=?,status_da=? WHERE da_code=? COLLATE NOCASE',[code,depo,area,team,divisi,name,statusDa,salesOriginalCode]);
   // Keep Data Customer consistent with the edited Master Sales record.
   db.run('UPDATE assignments SET da_code=?,depo=?,area=?,team=?,divisi=?,nama_da=? WHERE da_code=? COLLATE NOCASE',[code,depo,area,team,divisi,name,salesOriginalCode]);
  }
  persist();closeSalesModal();fillFilters();refreshScopedFilters('salesDepo','salesDiv',null,'salesDA','sales');refreshScopedFilters('fDepo','fDiv','fTeam','fDA','assignments');loadSales();loadCustomers();dashboard();toast(salesFormMode==='add'?'DA berhasil ditambahkan':'Data DA berhasil diperbarui');
 }catch(e){toast('Gagal menyimpan data DA: '+e.message)}
}
function loadSales(){
 ensureSalesStatusColumn();
 let q=$('salesQ').value.trim(),d=$('salesDepo').value,v=$('salesDiv').value,da=$('salesDA').value,status=$('salesStatus').value,w=[],p=[];
 if(q){w.push('(s.da_code LIKE ? OR s.nama_da LIKE ?)');p.push('%'+q+'%','%'+q+'%')}
 if(d){w.push('s.depo=?');p.push(d)}if(v){w.push('s.divisi=?');p.push(v)}if(da){w.push('s.da_code=?');p.push(da)}
 if(status){w.push("COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(s.divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)=?");p.push(status)}
 let where=w.length?'WHERE '+w.join(' AND '):'';
 let a=rows(`SELECT s.*,COALESCE(x.active_n,0) active_n,COALESCE(x.route7_n,0) route7_n,COALESCE(x.total_n,0) total_n FROM sales s LEFT JOIN (SELECT da_code,COUNT(DISTINCT CASE WHEN CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6 THEN customer_code END) active_n,COUNT(DISTINCT CASE WHEN CAST(trim(hp) AS INTEGER)=7 THEN customer_code END) route7_n,COUNT(DISTINCT CASE WHEN CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 7 THEN customer_code END) total_n FROM assignments GROUP BY da_code) x ON x.da_code=s.da_code COLLATE NOCASE ${where} ORDER BY COALESCE(s.display_order,s.rowid),s.rowid LIMIT 1500`,p);
 const canDrag=!q&&!d&&!v&&!da&&!status;
 $('salesRows').innerHTML=a.map(r=>`<tr draggable="${canDrag?'true':'false'}" data-da="${esc(r.da_code)}" class="${canDrag?'sales-draggable':''}"><td>${esc(r.da_code)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.depo)}</td><td>${esc(r.area)}</td><td>${esc(r.team)}</td><td>${esc(r.divisi)}</td><td>${String(r.status_da||defaultSalesStatus(r.divisi))==='AKTIF'?'<span class="da-status da-active">AKTIF</span>':'<span class="da-status da-inactive">TIDAK AKTIF</span>'}</td><td>${esc(r.urut)}</td><td><a class="link" onclick="showSalesCustomers('${String(r.da_code).replace(/'/g,'&#39;')}','${String(r.nama_da).replace(/'/g,'&#39;')}','active')"><b>${Number(r.active_n).toLocaleString('id-ID')}</b></a></td><td><a class="link" onclick="showSalesCustomers('${String(r.da_code).replace(/'/g,'&#39;')}','${String(r.nama_da).replace(/'/g,'&#39;')}','route7')">${Number(r.route7_n).toLocaleString('id-ID')}</a></td><td><a class="link" onclick="showSalesCustomers('${String(r.da_code).replace(/'/g,'&#39;')}','${String(r.nama_da).replace(/'/g,'&#39;')}','total')">${Number(r.total_n).toLocaleString('id-ID')}</a></td><td><button type="button" class="tiny" onclick="openSalesModal('edit','${esc(r.da_code)}')">Edit</button> <span class="drag-handle" title="Tarik untuk mengurutkan">⠿</span></td></tr>`).join('');
 $('salesCount').textContent=`${a.length.toLocaleString('id-ID')} data (maks. 1.500 baris)${canDrag?' · Seret baris untuk mengurutkan':' · Hapus filter untuk drag & drop'}`;
}
function enableSalesDragDrop(){
 const body=$('salesRows');let dragging=null;
 body.addEventListener('dragstart',e=>{const tr=e.target.closest('tr[data-da]');if(!tr||tr.getAttribute('draggable')!=='true'){e.preventDefault();return}dragging=tr;tr.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',tr.dataset.da)});
 body.addEventListener('dragover',e=>{if(!dragging)return;e.preventDefault();const target=e.target.closest('tr[data-da]');if(!target||target===dragging)return;const r=target.getBoundingClientRect();body.insertBefore(dragging,e.clientY<r.top+r.height/2?target:target.nextSibling)});
 body.addEventListener('drop',e=>{if(!dragging)return;e.preventDefault();const order=[...body.querySelectorAll('tr[data-da]')].map(x=>x.dataset.da);try{db.run('BEGIN');order.forEach((code,i)=>db.run('UPDATE sales SET display_order=? WHERE da_code=? COLLATE NOCASE',[i+1,code]));db.run('COMMIT');persist();loadSales();toast('Urutan Master Sales disimpan')}catch(err){try{db.run('ROLLBACK')}catch(_){}toast('Gagal menyimpan urutan: '+err.message)}});
 body.addEventListener('dragend',()=>{if(dragging)dragging.classList.remove('dragging');dragging=null});
}
let salesDetailState={rows:[],page:0,pageSize:50,daCode:'',daName:'',kind:'',routeLabel:''};
function showSalesCustomers(daCode,daName,kind='active'){
 if(!db)return;
 let routeSql=kind==='active'?'BETWEEN 1 AND 6':kind==='route7'?'=7':'BETWEEN 1 AND 7';
 let routeLabel=kind==='active'?'Cust Aktif (HP 1–6)':kind==='route7'?'Rute 7 (HP 7)':'Total Customer (HP 1–7)';
 let data=rows(`SELECT DISTINCT c.customer_code,c.customer_label,c.alamat,c.kecamatan,c.kelurahan,c.gps,a.da_code,a.nama_da,a.depo,a.divisi,a.hp,a.minggu FROM assignments a JOIN customers c USING(customer_code) WHERE a.da_code=? AND CAST(trim(a.hp) AS INTEGER) ${routeSql} ORDER BY c.customer_code,a.hp`,[daCode]);
 salesDetailState={rows:data,page:0,pageSize:50,daCode,daName,kind,routeLabel};
 $('detailTitle').textContent=`${routeLabel} — ${daName}`;
 const kec=[...new Set(data.map(r=>r.kecamatan).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'));
 const div=[...new Set(data.map(r=>r.divisi).filter(Boolean))].sort();
 $('detailContent').innerHTML=`<div class="detailgrid" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-top:12px">
 <div class="kv"><small>Total hasil awal</small><b id="sdTotal">${data.length.toLocaleString('id-ID')}</b></div>
 <div class="kv"><small>Jumlah kecamatan</small><b>${kec.length.toLocaleString('id-ID')}</b></div>
 <div class="kv"><small>Jumlah divisi</small><b>${div.length.toLocaleString('id-ID')}</b></div>
 <div class="kv"><small>Jenis data</small><b>${esc(routeLabel)}</b></div></div>
 <div class="filters" style="grid-template-columns:2fr 1fr 1fr 1fr;margin:12px 0">
 <input id="sdSearch" placeholder="Cari kode, nama toko, alamat, kecamatan…" oninput="renderSalesDetail()">
 <select id="sdKec" onchange="renderSalesDetail()"><option value="">Semua Kecamatan</option>${kec.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>
 <select id="sdDiv" onchange="renderSalesDetail()"><option value="">Semua Divisi</option>${div.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>
 <select id="sdHp" onchange="renderSalesDetail()"><option value="">Semua HP/Rute</option>${[1,2,3,4,5,6,7].filter(n=>data.some(r=>Number(r.hp)===n)).map(n=>`<option value="${n}">HP ${n}</option>`).join('')}</select><button type="button" onclick="resetSalesDetailFilters()">Reset filter</button>
 </div>
 <div class="actions" style="margin:0 0 12px"><button onclick="exportSalesDetail(false)">⇩ Export hasil filter CSV</button><button onclick="exportSalesDetailExcel()">▣ Export hasil filter Excel</button><button onclick="exportSalesDetail(true)">⇩ Export semua data DA CSV</button><button onclick="copySalesDetail()">▣ Salin tabel</button><label class="small muted" style="margin-left:auto">Urutkan <select id="sdSort" onchange="renderSalesDetail()"><option value="customer_code">Kode Customer</option><option value="customer_label">Nama Toko</option><option value="kecamatan">Kecamatan</option><option value="hp">HP/Rute</option><option value="minggu">Minggu</option></select></label></div>
 <div class="muted small" id="sdInfo" style="margin:0 0 8px"></div><div class="tablewrap"><table style="min-width:1100px"><thead><tr><th>Kode Customer</th><th>Nama Customer</th><th>Alamat</th><th>Kecamatan</th><th>Kelurahan</th><th>Divisi</th><th>HP</th><th>Minggu</th><th>Peta</th></tr></thead><tbody id="sdRows"></tbody></table></div>
 <div class="pager"><span id="sdPageInfo" class="muted small"></span><div class="actions"><button id="sdPrev" onclick="salesDetailPage(-1)">← Sebelumnya</button><button id="sdNext" onclick="salesDetailPage(1)">Berikutnya →</button></div></div>`;
 renderSalesDetail();
 $('detailModal').classList.add('show');
}
function getSalesDetailFiltered(){
 const s=salesDetailState;let q=($('sdSearch')?.value||'').trim().toLocaleLowerCase('id'),k=$('sdKec')?.value||'',d=$('sdDiv')?.value||'',h=$('sdHp')?.value||'',sort=$('sdSort')?.value||'customer_code';
 let a=s.rows.filter(r=>(!q||[r.customer_code,r.customer_label,r.alamat,r.kecamatan,r.kelurahan].some(v=>String(v??'').toLocaleLowerCase('id').includes(q)))&&(!k||r.kecamatan===k)&&(!d||r.divisi===d)&&(!h||String(r.hp)===h));
 a.sort((x,y)=>{let A=x[sort]??'',B=y[sort]??'';return sort==='hp'||sort==='minggu'?(Number(A)-Number(B)):String(A).localeCompare(String(B),'id',{numeric:true,sensitivity:'base'})});return a;
}
function resetSalesDetailFilters(){['sdSearch','sdKec','sdDiv','sdHp'].forEach(id=>{const el=$(id);if(el)el.value=''});renderSalesDetail()}
function renderSalesDetail(){
 const all=getSalesDetailFiltered(),s=salesDetailState;if(!s.rows.length)return;
 const pages=Math.max(1,Math.ceil(all.length/s.pageSize));s.page=Math.min(s.page,pages-1);let shown=all.slice(s.page*s.pageSize,(s.page+1)*s.pageSize);
 $('sdTotal').textContent=all.length.toLocaleString('id-ID');$('sdInfo').textContent=`${all.length.toLocaleString('id-ID')} hasil setelah filter · ${s.rows.length.toLocaleString('id-ID')} data awal · klik kode customer untuk detail lengkap`;
 $('sdRows').innerHTML=shown.map(r=>`<tr><td><a class="link" onclick="showCustomer('${String(r.customer_code).replace(/'/g,"&#39;")}')">${esc(r.customer_code)}</a></td><td>${esc(String(r.customer_label??'').replace(r.customer_code+'-',''))}</td><td>${esc(r.alamat)}</td><td>${esc(r.kecamatan)}</td><td>${esc(r.kelurahan)}</td><td>${esc(r.divisi)}</td><td>${esc(r.hp)}</td><td>${esc(r.minggu)}</td><td>${r.gps?`<a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.gps)}">Peta</a>`:'-'}</td></tr>`).join('')||'<tr><td colspan="9" class="empty">Tidak ada customer yang cocok dengan filter.</td></tr>';
 $('sdPageInfo').textContent=`Halaman ${s.page+1} dari ${pages} · menampilkan ${shown.length} dari ${all.length}`;$('sdPrev').disabled=s.page===0;$('sdNext').disabled=s.page>=pages-1;
}
function salesDetailPage(delta){salesDetailState.page+=delta;renderSalesDetail()}
function exportSalesDetail(allRows=false){let data=allRows?salesDetailState.rows:getSalesDetailFiltered();if(!data.length)return alert('Tidak ada data untuk diekspor.');let cols=['customer_code','customer_label','alamat','kecamatan','kelurahan','divisi','hp','minggu','da_code','nama_da','depo'];let csv=[cols.join(';'),...data.map(r=>cols.map(k=>'"'+String(r[k]??'').replace(/"/g,'""')+'"').join(';'))].join('\r\n');download(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),`Customer_${salesDetailState.daCode}_${allRows?'Semua':'Filter'}.csv`)}
function exportSalesDetailExcel(){
 const data=getSalesDetailFiltered();
 if(!data.length)return alert('Tidak ada data hasil filter untuk diekspor.');
 if(!window.XLSX)return alert('Library Excel belum termuat. Periksa koneksi internet lalu refresh halaman.');
 const headers=['Kode Customer','Nama Customer','Alamat','Kecamatan','Kelurahan','Divisi','HP/Rute','Minggu','Kode DA','Nama DA','Depo'];
 const keys=['customer_code','customer_label','alamat','kecamatan','kelurahan','divisi','hp','minggu','da_code','nama_da','depo'];
 const rows=[headers,...data.map(r=>keys.map(k=>r[k]??''))];
 const ws=XLSX.utils.aoa_to_sheet(rows);
 ws['!cols']=[{wch:16},{wch:30},{wch:48},{wch:22},{wch:22},{wch:12},{wch:10},{wch:10},{wch:14},{wch:28},{wch:14}];
 ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:rows.length-1,c:headers.length-1}})};
 ws['!freeze']={xSplit:0,ySplit:1};
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Hasil Filter');
 const safe=String(salesDetailState.daCode||'DA').replace(/[^a-z0-9_-]/gi,'_');
 XLSX.writeFile(wb,`Customer_${safe}_Hasil_Filter.xlsx`,{compression:true});
 toast(`Berhasil menyiapkan ${data.length.toLocaleString('id-ID')} baris Excel`);
}
function copySalesDetail(){let data=getSalesDetailFiltered();let cols=['customer_code','customer_label','alamat','kecamatan','kelurahan','divisi','hp','minggu'];let txt=[cols.join('\t'),...data.map(r=>cols.map(k=>String(r[k]??'')).join('\t'))].join('\n');if(navigator.clipboard?.writeText){navigator.clipboard.writeText(txt).then(()=>toast('Tabel berhasil disalin')).catch(()=>alert('Clipboard tidak dapat diakses browser.'))}else alert('Fitur salin memerlukan izin clipboard browser.')}
function coverDistrictName(value){let s=String(value??'').trim();return s.includes('-')?s.slice(s.indexOf('-')+1).trim():s}
function coverDistrictLink(value,depo){let name=coverDistrictName(value);return name?`<a class="link" onclick="showCoverCustomers('${esc(name).replace(/'/g, '&#39;')}','${esc(depo).replace(/'/g, '&#39;')}')">${esc(value)}</a>`:'-' }
function coverDaLink(value,district,depo){let name=String(value??'').trim();return name?`<a class="link" title="Lihat customer aktif DA ini di kecamatan ${esc(district)}" onclick="showCoverCustomers('${esc(district).replace(/'/g, '&#39;')}','${esc(depo).replace(/'/g, '&#39;')}','${esc(name).replace(/'/g, '&#39;')}')">${esc(name)}</a>`:'-' }
function showCoverCustomers(district,depo,daName=''){
 if(!db)return;
 let params=[depo,'%'+district+'%'],daClause='';
 if(daName){daClause=' AND (a.da_code=? OR upper(trim(a.nama_da))=upper(trim(?)) OR a.nama_da LIKE ?)'}
 let daParts=String(daName||'').split('-').filter(Boolean), daCode=daParts.length>1?daParts[0].trim():'', daLabel=daParts.length>1?daParts[daParts.length-1].trim():String(daName||'').trim();
 let data=rows(`SELECT c.customer_code,c.customer_label,c.alamat,c.kecamatan,c.kelurahan,a.da_code,a.nama_da,a.divisi,a.hp,a.minggu,a.depo FROM assignments a JOIN customers c USING(customer_code) WHERE a.depo=? AND upper(trim(substr(c.kecamatan,instr(c.kecamatan,'-')+1)))=upper(trim(?)) AND upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6${daClause} ORDER BY a.nama_da,c.customer_code`,[depo,district,...(daName?[daCode,daLabel,'%'+daLabel+'%']:[])]);
 let title=`Customer Aktif — ${district}${daName?' · '+daName:''}`;
 $('detailTitle').textContent=title;
 $('detailContent').innerHTML=`<p class="muted small">Depo: <b>${esc(depo)}</b> · Kecamatan: <b>${esc(district)}</b>${daName?' · DA: <b>'+esc(daName)+'</b>':''}</p><p><b>${data.length.toLocaleString('id-ID')}</b> penugasan customer aktif. Kriteria: divisi AB2/AB3/AB4/SPC BB dan HP/Rute 1–6.</p><div class="tablewrap"><table><thead><tr><th>Kode Customer</th><th>Nama Customer</th><th>Alamat</th><th>Kecamatan</th><th>DA</th><th>Kode DA</th><th>Divisi</th><th>HP</th><th>Minggu</th></tr></thead><tbody>${data.map(r=>`<tr><td><a class="link" onclick="showCustomer('${String(r.customer_code).replace(/'/g, '&#39;')}')">${esc(r.customer_code)}</a></td><td>${esc(String(r.customer_label??'').replace(r.customer_code+'-',''))}</td><td>${esc(r.alamat)}</td><td>${esc(r.kecamatan)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.da_code)}</td><td>${esc(r.divisi)}</td><td>${esc(r.hp)}</td><td>${esc(r.minggu)}</td></tr>`).join('')||'<tr><td colspan="9" class="empty">Tidak ada customer aktif untuk pilihan ini.</td></tr>'}</tbody></table></div>`;
 $('detailModal').classList.add('show');
}
function loadCover(){let q=$('coverQ').value.trim(),d=$('coverDepo').value,w=[],p=[];if(q){w.push('(ac.kecamatan1 LIKE ? OR ac.kecamatan2 LIKE ? OR ac.kode_kec LIKE ? OR ac.cover_ab2 LIKE ? OR ac.cover_ab3 LIKE ? OR ac.team_ot_ab2 LIKE ? OR ac.team_ot_ab3 LIKE ? OR ac.pilot_ab4 LIKE ?)');p.push(...Array(8).fill('%'+q+'%'))}if(d){w.push('ac.depo=?');p.push(d)}let a=rows(`WITH active_by_district AS (SELECT a.depo,upper(trim(substr(c.kecamatan,instr(c.kecamatan,'-')+1))) district,COUNT(DISTINCT c.customer_code) active_customers FROM assignments a JOIN customers c USING(customer_code) WHERE upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6 AND c.kecamatan IS NOT NULL AND instr(c.kecamatan,'-')>0 GROUP BY a.depo,upper(trim(substr(c.kecamatan,instr(c.kecamatan,'-')+1)))) SELECT ac.*,COALESCE(MAX(x.active_customers),0) active_customers FROM area_cover ac LEFT JOIN active_by_district x ON x.depo=ac.depo AND x.district IN (upper(trim(substr(ac.kecamatan1,instr(ac.kecamatan1,'-')+1))),upper(trim(substr(ac.kecamatan2,instr(ac.kecamatan2,'-')+1)))) ${w.length?'WHERE '+w.join(' AND '):''} GROUP BY ac.id ORDER BY CASE upper(trim(COALESCE(ac.depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, ac.depo COLLATE NOCASE,ac.kecamatan1`,p);let total=a.reduce((n,r)=>n+Number(r.active_customers||0),0);$('coverActiveSummary').textContent=`${Number(total).toLocaleString('id-ID')} customer aktif terhitung pada ${a.length} baris area cover yang sedang ditampilkan. Angka per kecamatan bersifat unik; customer dengan beberapa DA tidak dihitung berulang dalam kecamatan yang sama.`;$('coverRows').innerHTML=a.map(r=>`<tr data-cover-id="${esc(r.id)}"><td>${esc(r.wil)}</td><td>${esc(r.depo)}</td><td>${coverDistrictLink(r.kecamatan1,r.depo)}</td><td>${coverDistrictLink(r.kecamatan2,r.depo)}</td><td>${esc(r.kode_kec)}</td><td><b>${Number(r.active_customers||0).toLocaleString('id-ID')}</b></td><td>${coverDaLink(r.cover_ab2,coverDistrictName(r.kecamatan1),r.depo)}</td><td>${coverDaLink(r.cover_ab3,coverDistrictName(r.kecamatan1),r.depo)}</td><td>${coverDaLink(r.team_ot_ab2,coverDistrictName(r.kecamatan1),r.depo)}</td><td>${coverDaLink(r.team_ot_ab3,coverDistrictName(r.kecamatan1),r.depo)}</td><td>${coverDaLink(r.pilot_ab4,coverDistrictName(r.kecamatan1),r.depo)}</td></tr>`).join('');$('coverCount').textContent=`${a.length} baris`}
function exportCsv(){let {where,params}=customerWhere();let a=rows(`WITH filtered AS (SELECT c.customer_code,c.customer_label,c.status_customer,c.no_identitas,c.alamat,c.kecamatan,c.kelurahan,c.gps,a.da_code,a.nama_da,a.hp,a.hb,a.minggu,a.depo,a.area,a.team,a.divisi,a.urut,COUNT(*) OVER(PARTITION BY a.depo,a.divisi,a.da_code,a.hp,a.minggu,c.kecamatan) kec_count,COALESCE(s.rowid,2147483647) sales_order FROM assignments a JOIN customers c USING(customer_code) LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE ${where}) SELECT * FROM filtered ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE,CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,sales_order,CAST(trim(hp) AS INTEGER),hp,CASE WHEN minggu GLOB '[0-9]*' THEN CAST(minggu AS INTEGER) ELSE 999 END,minggu,kec_count DESC,kecamatan COLLATE NOCASE,customer_code`,params);if(!a.length)return alert('Tidak ada data untuk diekspor.');let keys=Object.keys(a[0]),csv=[keys.join(';'),...a.map(r=>keys.map(k=>'"'+String(r[k]??'').replace(/"/g,'""')+'"').join(';'))].join('\r\n');download(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),'Customer_Filtered.csv')}

function formatGpsForExport(value){
 const raw=String(value??'').trim();
 if(!raw) return '';
 // Terima format koordinat desimal bertanda maupun format huruf arah.
 const nums=raw.match(/[+-]?\d+(?:\.\d+)?/g);
 if(!nums || nums.length<2) return raw;
 const lat=Number(nums[0]), lon=Number(nums[1]);
 if(!Number.isFinite(lat)||!Number.isFinite(lon)) return raw;
 const latText=Math.abs(lat).toString(), lonText=Math.abs(lon).toString();
 return `${lat<0?'s':'n'}${latText} ${lon<0?'w':'e'}${lonText}`;
}

async function exportAllExcel(){
 await window.v96EnsureLibrary('xlsx');
 if(!db)return alert('Buka database terlebih dahulu.');
 if(!window.XLSX)return alert('Library Excel belum termuat. Periksa koneksi internet lalu refresh halaman.');
 const btn=$('exportAllExcel'),box=$('exportAllProgress'),label=$('exportAllLabel'),bar=$('exportAllBar'),info=$('exportAllInfo');
 const total=Number(val('SELECT COUNT(*) n FROM assignments').n||0);
 if(!total)return alert('Tidak ada data penugasan untuk diekspor.');
 if(total>1048575)return alert('Jumlah baris melebihi batas Excel satu sheet (1.048.576 baris termasuk header).');
 if(!confirm(`Export seluruh ${total.toLocaleString('id-ID')} baris penugasan ke Excel dengan format LL Update.xlsx? Proses dapat memerlukan beberapa saat.`))return;
 btn.disabled=true;box.style.display='block';let data=[['Customer','Nama Customer','Alamat','Kecamatan','Kelurahan','LK','NUK','HP','Minggu','DA','Kd DA','DEPO','AREA','TEAM','URUT','Titik GPS','HB','No. Identitas','Status Customer','Tipe Rute','DIV']];
 const sql=`SELECT a.customer_code AS customer, CASE WHEN instr(a.customer_label,'-')>0 THEN substr(a.customer_label,instr(a.customer_label,'-')+1) ELSE a.customer_label END AS nama_customer, a.alamat, a.kecamatan, a.kelurahan, a.lk, a.nuk, a.hp, a.minggu, COALESCE(NULLIF(a.nama_da,''),s.nama_da,'') AS da, a.da_code AS kd_da, a.depo, a.area, a.team, a.urut, a.gps AS titik_gps, a.hb, c.no_identitas, COALESCE(a.status_customer,c.status_customer,'') AS status_customer, a.tipe_rute, a.divisi AS div FROM assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE ORDER BY a.assignment_id`;
 let st=null,done=0;try{
  st=db.prepare(sql);
  while(st.step()){
   const r=st.getAsObject();
   data.push([r.customer,r.nama_customer,r.alamat,r.kecamatan,r.kelurahan,r.lk,r.nuk,r.hp,r.minggu,r.da,r.kd_da,r.depo,r.area,r.team,r.urut,formatGpsForExport(r.titik_gps),r.hb,r.no_identitas,r.status_customer,r.tipe_rute,r.div].map(v=>v==null?'':v));
   done++;
   if(done%2500===0){let pct=Math.min(95,Math.round(done/total*95));label.textContent=`Mengambil data… ${done.toLocaleString('id-ID')} / ${total.toLocaleString('id-ID')}`;bar.style.width=pct+'%';info.textContent='Mengambil seluruh penugasan, termasuk customer yang memiliki beberapa DA. Filter tabel tidak diterapkan.';await new Promise(resolve=>setTimeout(resolve,0));}
  }
  st.free();st=null;
  label.textContent='Menyusun file Excel…';bar.style.width='97%';await new Promise(resolve=>setTimeout(resolve,0));
  const ws=XLSX.utils.aoa_to_sheet(data);
  ws['!cols']=[{wch:14},{wch:28},{wch:48},{wch:24},{wch:28},{wch:14},{wch:14},{wch:10},{wch:12},{wch:38},{wch:12},{wch:14},{wch:28},{wch:24},{wch:9},{wch:25},{wch:10},{wch:22},{wch:18},{wch:14},{wch:12}];
  ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:data.length-1,c:20}})};
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'LL Update');
  XLSX.writeFile(wb,'LL_Update_Semua_Data.xlsx',{compression:true});
  bar.style.width='100%';label.textContent='Export berhasil';info.textContent=`${done.toLocaleString('id-ID')} baris berhasil diekspor · 21 kolom · Format mengikuti LL Update.xlsx.`;toast(`Export berhasil: ${done.toLocaleString('id-ID')} baris`);
 }catch(e){if(st)try{st.free()}catch(_){};label.textContent='Export gagal';info.textContent=e.message||String(e);alert('Export Excel gagal: '+(e.message||e));}
 finally{btn.disabled=false;setTimeout(()=>{if(label.textContent==='Export berhasil')box.style.display='none'},7000)}
}
function download(blob,name){let u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
function backup(){if(!db)return;download(new Blob([db.export()],{type:'application/x-sqlite3'}),'CustomerStudio_Backup.sqlite')}

function rrFillFilters(){
 if(!db)return;
 const defs=[['rrDepo',"SELECT DISTINCT depo v FROM sales WHERE depo<>'' ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE",'Semua Depo'],
 ['rrDiv',"SELECT DISTINCT divisi v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY CASE divisi WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 ELSE 4 END",'Semua Divisi'],
 ['rrTeam',"SELECT DISTINCT team v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') AND team<>'' ORDER BY team",'Semua Tim'],
 ['rrDA',"SELECT da_code v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY COALESCE(display_order,rowid),rowid",'Semua DA']];
 defs.forEach(([id,sql,label])=>{let el=$(id),old=el.value;el.innerHTML=`<option value="">${label}</option>`+rows(sql).map(r=>`<option value="${esc(r.v)}">${esc(r.v)}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old});
}

const rrDefaultRanges={b:[9,11,14,15],o:[25,27,29,30]};
let rrRanges=JSON.parse(localStorage.getItem('cds-rr-ranges')||'null')||rrDefaultRanges;
let rrHiddenDA=new Set(JSON.parse(localStorage.getItem('cds-rr-hidden-da')||'[]'));
function rrLoadSettings(){const ids=['rrB1','rrB2','rrB3','rrB4','rrO1','rrO2','rrO3','rrO4'];[...rrRanges.b,...rrRanges.o].forEach((v,i)=>$(ids[i]).value=v)}
function rrIntervalLabels(a){return [`0–${a[0]}`,`${a[0]+1}–${a[1]}`,`${a[1]+1}–${a[2]}`,`${a[2]+1}–${a[3]}`,`>${a[3]}`]}
function rrUpdateLegend(){const b=rrIntervalLabels(rrRanges.b),o=rrIntervalLabels(rrRanges.o),colors=['#146b3a','#b9e7a7','#ffe45c','#e52329','#111827'];const group=(title,labels)=>`<strong>${title}:</strong> ${labels.map((v,i)=>`<span><i style="background:${colors[i]}"></i>${v}</span>`).join('')}`;$('rrLegend').innerHTML=group('Tim Bintang',b)+group('Tim OT / AB4 / SPC BB',o)}
function rrReadRanges(){
 const b=['rrB1','rrB2','rrB3','rrB4'].map(id=>Number($(id).value));
 const o=['rrO1','rrO2','rrO3','rrO4'].map(id=>Number($(id).value));
 for(const a of [b,o])if(a.some((v,i)=>!Number.isFinite(v)||v<0||(i>0&&v<=a[i-1])))return null;
 return {b,o};
}
function rrColorClass(count,team){const a=String(team||'').toUpperCase().includes('BINTANG')?rrRanges.b:rrRanges.o;if(count<=a[0])return 'rr-darkgreen';if(count<=a[1])return 'rr-lightgreen';if(count<=a[2])return 'rr-yellow';if(count<=a[3])return 'rr-red';return 'rr-black'}
function rrSaveSettings(){const v=rrReadRanges();if(!v){alert('Range harus berupa angka dan urut naik dari hijau tua sampai merah.');return}rrRanges=v;localStorage.setItem('cds-rr-ranges',JSON.stringify(v));rrUpdateLegend();rrBuild();toast('Range warna disimpan')}
function rrSaveHidden(){localStorage.setItem('cds-rr-hidden-da',JSON.stringify([...rrHiddenDA]))}
function rrRefreshAddDA(){if(!db)return;const el=$('rrAddDA');el.innerHTML='<option value="">Pilih DA dari Master Sales</option>'+rows("SELECT da_code,nama_da FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY COALESCE(display_order,rowid),rowid").filter(x=>!rrHiddenDA.has(String(x.da_code))).map(x=>`<option value="${esc(x.da_code)}">${esc(x.da_code)} — ${esc(x.nama_da)}</option>`).join('');$('rrHiddenCount').textContent=rrHiddenDA.size?`${rrHiddenDA.size} DA dikeluarkan dari rekap`:'Semua DA ditampilkan'}
function rrBuild(){
 if(!db)return;
 const depo=$('rrDepo').value,div=$('rrDiv').value,team=$('rrTeam').value,da=$('rrDA').value,q=($('rrSearch').value||'').trim().toLowerCase();
 let cond=["upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')","CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6","a.minggu IN ('1-3','2-4','1-2-3-4')"],params=[];
 if(depo){cond.push('s.depo=?');params.push(depo)}
 if(div){cond.push('s.divisi=?');params.push(div)}
 if(team){cond.push('s.team=?');params.push(team)}
 if(da){cond.push('s.da_code=?');params.push(da)}
 if(q){cond.push("(lower(s.da_code) LIKE ? OR lower(s.nama_da) LIKE ? OR lower(s.team) LIKE ?)");params.push('%'+q+'%','%'+q+'%','%'+q+'%')}
 if(rrHiddenDA.size){cond.push(`s.da_code NOT IN (${[...rrHiddenDA].map(()=>'?').join(',')})`);params.push(...rrHiddenDA)}
 const where=cond.join(' AND ');
 const salesRows=rows(`SELECT s.da_code,s.nama_da,s.team,s.divisi,s.depo,s.urut FROM sales s WHERE s.divisi IN ('AB2','AB3','AB4','SPC BB') ${depo?'AND s.depo=?':''} ${div?'AND s.divisi=?':''} ${team?'AND s.team=?':''} ${da?'AND s.da_code=?':''} AND s.da_code NOT IN (${[...rrHiddenDA].map(()=>'?').join(',')}) ORDER BY COALESCE(s.display_order,s.rowid),s.rowid`,[...([depo,div,team,da].filter(Boolean)),...rrHiddenDA]);
 const counts=rows(`WITH base AS (
  SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,a.minggu
  FROM assignments a JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
  WHERE ${where}
 ), expanded AS (
  SELECT da_code,customer_code,rute,'1-3' pekan FROM base WHERE minggu IN ('1-3','1-2-3-4')
  UNION ALL
  SELECT da_code,customer_code,rute,'2-4' pekan FROM base WHERE minggu IN ('2-4','1-2-3-4')
 )
 SELECT da_code,pekan,rute,COUNT(DISTINCT customer_code) jumlah
 FROM expanded GROUP BY da_code,pekan,rute`,params);
 const districts=rows(`WITH base AS (
  SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,a.minggu,
         COALESCE(NULLIF(trim(a.kecamatan),''),'(Kecamatan tidak tercatat)') kecamatan
  FROM assignments a JOIN sales s ON s.da_code = a.da_code COLLATE NOCASE
  WHERE ${where}
 ), expanded AS (
  SELECT da_code,customer_code,rute,'1-3' pekan,kecamatan FROM base WHERE minggu IN ('1-3','1-2-3-4')
  UNION ALL
  SELECT da_code,customer_code,rute,'2-4' pekan,kecamatan FROM base WHERE minggu IN ('2-4','1-2-3-4')
 )
 SELECT da_code,pekan,rute,kecamatan,COUNT(DISTINCT customer_code) jumlah
 FROM expanded GROUP BY da_code,pekan,rute,kecamatan
 ORDER BY da_code,pekan,rute,jumlah DESC,kecamatan COLLATE NOCASE`,params);
 const districtMap=new Map();
 districts.forEach(r=>{const k=`${r.da_code}|${r.pekan}|${r.rute}`;if(!districtMap.has(k))districtMap.set(k,{name:r.kecamatan,count:Number(r.jumlah)||0})});
 const map=new Map();counts.forEach(r=>map.set(`${r.da_code}|${r.pekan}|${r.rute}`,Number(r.jumlah)||0));
 const tbody=$('rrBody');let totalCols=Array(12).fill(0),grand=0;
 if(!salesRows.length){tbody.innerHTML='<tr><td colspan="31" class="empty">Tidak ada DA yang cocok dengan filter.</td></tr>'}
 else{
 let htmlRows=salesRows.map(d=>{
  let vals=[],sum=0,destinations=[];
  for(const w of ['1-3','2-4'])for(let r=1;r<=6;r++){let n=map.get(`${d.da_code}|${w}|${r}`)||0;vals.push(n);sum+=n;const dst=districtMap.get(`${d.da_code}|${w}|${r}`);destinations.push(dst?`${dst.name} (${dst.count})`:'-')}
  vals.forEach((v,i)=>totalCols[i]+=v);grand+=sum;
  return `<tr><td><b>${esc(d.da_code)}</b></td><td>${esc(d.nama_da)}</td><td>${esc(d.team)}</td><td>${esc(d.divisi)}</td><td>${esc(d.depo)}</td>${vals.map(v=>`<td class="${rrColorClass(v,d.team)}" style="text-align:center;font-variant-numeric:tabular-nums">${v? v.toLocaleString('id-ID'):'-'}</td>`).join('')}<td style="text-align:center;font-weight:800">${sum.toLocaleString('id-ID')}</td>${destinations.map(v=>`<td class="rr-destination" title="${esc(v)}">${esc(v)}</td>`).join('')}<td><button class="rr-remove-da" data-da="${esc(d.da_code)}" style="padding:5px 8px">Keluarkan</button></td></tr>`;
 });
 htmlRows.push(`<tr style="font-weight:800;background:#eaf0fb"><td colspan="5">TOTAL</td>${totalCols.map(v=>`<td style="text-align:center">${v.toLocaleString('id-ID')}</td>`).join('')}<td style="text-align:center">${grand.toLocaleString('id-ID')}</td><td colspan="12"></td><td></td></tr>`);
 tbody.innerHTML=htmlRows.join('');
 }
 $('rrCountDA').textContent=salesRows.length.toLocaleString('id-ID');
 $('rrCountAssignments').textContent=grand.toLocaleString('id-ID');
 $('rrStatus').textContent=`${salesRows.length} DA · ${counts.length} kombinasi DA-Rute-Pekan berisi data`;
 $('rrBody').querySelectorAll('.rr-remove-da').forEach(btn=>btn.onclick=()=>{rrHiddenDA.add(btn.dataset.da);rrSaveHidden();rrRefreshAddDA();rrBuild()});
}
function rrExport(){
 if(!db||!window.XLSX)return alert('Database atau modul Excel belum siap.');
 const heads=['Kode DA','Nama DA','Tim','Divisi','Depo',...['1-3','2-4'].flatMap(w=>[1,2,3,4,5,6].map(r=>`Pekan ${w} - Rute ${r}`)),'Jumlah',...['1-3','2-4'].flatMap(w=>[1,2,3,4,5,6].map(r=>`Kecamatan Pekan ${w} - Rute ${r}`))];
 const table=$('rrTable'),data=[heads];
 table.querySelectorAll('tbody tr').forEach(tr=>{const cells=[...tr.children];if(cells.length===31)data.push(cells.slice(0,30).map(c=>c.innerText.trim()))});
 const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(data);
 ws['!cols']=[{wch:13},{wch:38},{wch:25},{wch:13},{wch:13},...Array(12).fill({wch:12}),{wch:14},...Array(12).fill({wch:28})];
 XLSX.utils.book_append_sheet(wb,ws,'Rekap Rute DA');
 XLSX.writeFile(wb,'Rekap_Rute_DA_Customer_Aktif.xlsx');
}

function initSidebarToggle(){
 const btn=$('sidebarToggle');if(!btn)return;
 const key='cds-sidebar-hidden';
 function paint(hidden){
  document.body.classList.toggle('sidebar-hidden',hidden);
  btn.textContent=hidden?'›':'‹';
  btn.title=hidden?'Tampilkan sidebar':'Sembunyikan sidebar';
  btn.setAttribute('aria-label',btn.title);
  btn.setAttribute('aria-pressed',hidden?'true':'false');
 }
 let hidden=false;try{hidden=localStorage.getItem(key)==='1'}catch(e){}
 paint(hidden);
 btn.onclick=()=>{hidden=!document.body.classList.contains('sidebar-hidden');paint(hidden);try{localStorage.setItem(key,hidden?'1':'0')}catch(e){}};
}
function setPage(p){const titles={dashboard:'Dashboard',customers:'Data Customer',importPage:'Import Data',sales:'Master Sales',routeRecap:'Rekap Rute DA',cover:'Area Cover',mapPage:'Peta Persebaran',myMapsPage:'My Maps Generator',moveRoutePage:'Pindah Rute & Cross Divisi',about:'Status & Bantuan'};if($('pageTitle'))$('pageTitle').textContent=titles[p]||'Customer Data Studio';document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===p));document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('active',x.dataset.page===p));if(p==='mapPage')setTimeout(()=>{if(map)map.invalidateSize(true)},250);if(p==='moveRoutePage'&&db){try{mvLoadHistory()}catch(e){console.warn(e)}}}
function initMap(){
 if(map||!window.L)return;
 map=L.map('map',{preferCanvas:true}).setView([-7.45,109.25],10);
 // Peta terang gratis tanpa API key: OpenStreetMap France (OSM Carto).
 // Cadangan: OpenStreetMap Germany. Keduanya memakai tile raster dan kompatibel dengan Leaflet.
 const primary=L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',{
  subdomains:'abc',maxZoom:20,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Style <a href="https://www.openstreetmap.fr/">OSM France</a>'
 });
 let fallbackUsed=false;
 primary.on('tileerror',()=>{
  if(fallbackUsed)return;
  fallbackUsed=true;
  if(map.hasLayer(primary))map.removeLayer(primary);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png',{
   maxZoom:20,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · OSM Germany'
  }).addTo(map);
  $('mapInfo').textContent='Peta utama tidak tersedia; menggunakan peta terang cadangan.';
 });
 primary.addTo(map);
 markers=L.layerGroup().addTo(map);
}
async function drawMap(){
 await window.v96EnsureLibrary('leaflet');
 if(!db)return alert('Buka database terlebih dahulu.');initMap();markers.clearLayers();
 let w=[],p=[];
 for(let [id,col] of [['mapDepo','a.depo'],['mapDiv','a.divisi'],['mapKec','c.kecamatan'],['mapDA','a.da_code'],['mapHp','a.hp'],['mapMinggu','a.minggu']])if($(id).value){w.push(col+'=?');p.push($(id).value)}
 const activeDivision="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')";
 if($('mapStatus').value==='aktif')w.push(`${activeDivision} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6`);
 else if($('mapStatus').value==='tidak_aktif')w.push(`${activeDivision} AND CAST(trim(a.hp) AS INTEGER)=7`);
 else if($('mapStatus').value==='tampungan')w.push(`NOT ${activeDivision}`);
 let a=rows(`SELECT c.customer_code,c.customer_label,c.gps_lat,c.gps_lon,c.kecamatan,a.da_code,a.depo,a.divisi,a.hp,a.minggu,coalesce(nullif(a.status_customer,''),c.status_customer,'') status_customer FROM assignments a JOIN customers c USING(customer_code) WHERE c.gps_lat IS NOT NULL AND c.gps_lon IS NOT NULL ${w.length?'AND '+w.join(' AND '):''} GROUP BY c.customer_code ORDER BY c.customer_code LIMIT 3000`,p);
 let bounds=[];a.forEach(r=>{let label=`${r.customer_code}-${r.customer_label||''}`;let m=L.marker([r.gps_lat,r.gps_lon]).bindTooltip(esc(label),{permanent:true,direction:'right',offset:[9,-12],className:'map-customer-label'}).bindPopup(`<b>${esc(label)}</b><br>${esc(r.kecamatan)}<br>${esc(r.da_code)} · ${esc(r.depo)}<br>${esc(r.divisi||'')} · HP ${esc(r.hp||'')} · Minggu ${esc(r.minggu||'')}<br>Status: ${esc(r.status_customer||'Tidak diketahui')}`);m.addTo(markers);bounds.push([r.gps_lat,r.gps_lon])});
 if(bounds.length)map.fitBounds(bounds,{padding:[24,24]});$('mapInfo').textContent=`Menampilkan ${a.length.toLocaleString('id-ID')} titik (maksimal 3.000)`
}
$('startImportBtn').onclick=()=>importSourceFiles().catch(e=>alert('Import gagal: '+e.message));
['rawTxtFile','salesXlsxFile','coverXlsxFile'].forEach(id=>$(id).addEventListener('change',updateMainImportSelection));
$('clearMainImportFiles').onclick=()=>{['rawTxtFile','salesXlsxFile','coverXlsxFile'].forEach(id=>$(id).value='');updateMainImportSelection()};
updateMainImportSelection();$('openDbBtn').onclick=()=>$('dbFile').click();$('dbFile').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{await openFile(f)}catch(x){alert('Gagal membuka database: '+x.message)}e.target.value=''};$('backupBtn').onclick=backup;$('restoreBtn').onclick=()=>$('restoreFile').click();$('restoreFile').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{await openFile(f);alert('Database berhasil dipulihkan.')}catch(x){alert('Gagal memulihkan: '+x.message)}};

let myMapsResults=[],myMapsMissing=[];
function fillMyMapsFilters(){
 if(!db)return;
 const set=(id,sql,first)=>{const el=$(id),old=el.value;el.innerHTML=`<option value="">${first}</option>`+rows(sql).map(r=>`<option value="${esc(r.v)}">${esc(r.label??r.v)}</option>`).join('');if([...el.options].some(o=>o.value===old))el.value=old};
 set('mmDepo',"SELECT DISTINCT depo v FROM assignments WHERE trim(COALESCE(depo,\'\'))<>'' ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE",'Semua Depo');
 set('mmDiv',"SELECT DISTINCT divisi v FROM assignments WHERE upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB','HGT') ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 END",'Semua Divisi aktif');
 refreshScopedFilters('mmDepo','mmDiv',null,'mmDA','assignments');
 refreshMyMapsRouteWeek();
}
function refreshMyMapsRouteWeek(){
 refreshRouteWeekFilters('mmDepo','mmDiv',null,'mmDA','mmHp','mmMinggu');
 const hp=$('mmHp'),selected=hp.value;
 [...hp.options].forEach(o=>{if(o.value && Number(o.value)!==1 && Number(o.value)!==2 && Number(o.value)!==3 && Number(o.value)!==4 && Number(o.value)!==5 && Number(o.value)!==6)o.remove()});
 if(selected && ![...hp.options].some(o=>o.value===selected))hp.value='';
}
function parseGpsParts(g){
 const m=String(g||'').match(/[+-]?\d+(?:\.\d+)?/g);if(!m||m.length<2)return['',''];
 const a=Number(m[0]),b=Number(m[1]);
 return[(a<0?'S':'N')+Math.abs(a),(b<0?'W':'E')+Math.abs(b)];
}
let myMapsMode='filter';
function setMyMapsMode(mode){
 myMapsMode=mode;
 $('mmPasteBox').style.display=mode==='paste'?'block':'none';$('mmBatchBox').style.display=mode==='filter'?'block':'none';
 $('mmModeFilter').classList.toggle('primary',mode==='filter');
 $('mmModePaste').classList.toggle('primary',mode==='paste');
 $('mmModeHelp').textContent=mode==='filter'
 ?'Metode 1: pilih Depo, Divisi, DA, Rute/HP, dan Minggu. Sistem mengambil seluruh customer dengan penugasan yang sesuai.'
 :'Metode 2: paste kode customer atau import TXT. Urutan input dan kode berulang tetap dipertahankan; penugasan diambil sesuai filter yang dipilih.';
}
function processMyMapsByFilter(){
 try{
  if(!db){toast('Buka database terlebih dahulu');return}
  const f={depo:$('mmDepo').value,divisi:$('mmDiv').value,da_code:$('mmDA').value,hp:$('mmHp').value,minggu:$('mmMinggu').value};
  const norm=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' ');
  const digits=v=>String(v??'').replace(/\D/g,'');
  const allowed=new Set(['AB2','AB3','AB4','SPC BB','HGT']);
  let assignments=rows('SELECT * FROM assignments').filter(a=>allowed.has(norm(a.divisi)));
  if(f.depo)assignments=assignments.filter(a=>norm(a.depo)===norm(f.depo));
  if(f.divisi)assignments=assignments.filter(a=>norm(a.divisi)===norm(f.divisi));
  if(f.da_code)assignments=assignments.filter(a=>norm(a.da_code)===norm(f.da_code));
  if(f.hp)assignments=assignments.filter(a=>norm(a.hp)===norm(f.hp));
  if(f.minggu)assignments=assignments.filter(a=>norm(a.minggu)===norm(f.minggu));
  const customers=rows('SELECT * FROM customers');
  const cmap=new Map(customers.map(c=>[digits(c.customer_code),c]));
  myMapsResults=[];myMapsMissing=[];
  for(const a of assignments){
   const c=cmap.get(digits(a.customer_code));if(!c)continue;
   const gps=(c.gps&&String(c.gps).trim())?c.gps:(c.gps_lat!=null&&c.gps_lon!=null?`${c.gps_lat},${c.gps_lon}`:(a.gps||''));
   const [lat,long]=parseGpsParts(gps);
   myMapsResults.push({customer:`${c.customer_code}-${String(c.customer_label||'').replace(String(c.customer_code)+'-','')}`,alamat:c.alamat||a.alamat||'',kecamatan:c.kecamatan||a.kecamatan||'',kelurahan:c.kelurahan||a.kelurahan||'',keterangan:'-',da:a.nama_da||a.da_code||'',rute_pekan:`${String(a.hp||'').trim()}.${String(a.minggu||'').trim()}`,lat,long,status:lat&&long?'GPS tersedia':'GPS kosong',_code:c.customer_code});
  }
  $('mmSummary').textContent=`${assignments.length} penugasan sesuai filter · ${myMapsResults.length} customer/penugasan ditemukan · ${myMapsResults.filter(x=>!x.lat||!x.long).length} GPS kosong`;
  $('mmRows').innerHTML=myMapsResults.map(r=>`<tr><td>${esc(r.customer)}</td><td>${esc(r.alamat)}</td><td>${esc(r.kecamatan)}</td><td>${esc(r.kelurahan)}</td><td>-</td><td>${esc(r.da)}</td><td>${esc(r.rute_pekan)}</td><td>${esc(r.lat)}</td><td>${esc(r.long)}</td><td>${esc(r.status)}</td></tr>`).join('')||'<tr><td colspan="10" class="empty">Tidak ada penugasan yang cocok dengan filter.</td></tr>';
  $('mmExport').disabled=!myMapsResults.length;$('mmExportMissing').disabled=true;$('mmBatchExport').disabled=!myMapsResults.length;
  if(!myMapsResults.length)toast('Tidak ada penugasan yang cocok. Periksa filter Depo/Divisi/DA/HP/Minggu.');
 }catch(e){$('mmSummary').textContent='Gagal memproses: '+e.message;toast('Gagal: '+e.message);console.error(e)}
}
function parseMyMapsCustomerCodes(rawText){
 const lines=String(rawText??'').replace(/^\uFEFF/,'').split(/\r?\n/);
 const codes=[];
 const invalid=[];
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!line)continue;
  // Accept code alone or code followed by hyphen/name, ignoring the name entirely.
  const match=line.match(/^(\d{8})(?=\s*(?:-|$|\s))/);
  if(match){codes.push(match[1]);continue}
  // Tolerate separators after the 8-digit code such as tabs or multiple spaces.
  const fallback=line.match(/^(\d{8})/);
  if(fallback)codes.push(fallback[1]);
  else invalid.push({line:i+1,value:line});
 }
 return {codes,invalid};
}
function processMyMaps(){
 try{
  if(!db){toast('Database belum terbuka. Klik Buka database terlebih dahulu.');return}
  const parsedCodes=parseMyMapsCustomerCodes($('mmCodes').value);
  const codes=parsedCodes.codes;
  if(!codes.length){toast('Masukkan kode customer terlebih dahulu');return}
  const f={depo:$('mmDepo').value,divisi:$('mmDiv').value,da_code:$('mmDA').value,hp:$('mmHp').value,minggu:$('mmMinggu').value};
  const norm=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' ');
  const digits=v=>String(v??'').replace(/\D/g,'');
  const allowed=new Set(['AB2','AB3','AB4','SPC BB','HGT']);
  const depotRank=v=>{
   const d=norm(v);
   return d==='2612-CLC'?1:d==='2613-PWK'?2:d==='2443-PWK'?3:4;
  };
  const divisionRank=v=>{
   const d=norm(v);
   return d==='AB2'?1:d==='AB3'?2:d==='AB4'?3:d==='SPC BB'?4:d==='HGT'?5:9;
  };
  const salesOrder=new Map(rows('SELECT da_code,display_order FROM sales')
   .map(s=>[norm(s.da_code),Number(s.display_order??2147483647)]));
  const assignmentOrder=(a,b)=>{
   return depotRank(a.depo)-depotRank(b.depo)
    ||String(a.depo||'').localeCompare(String(b.depo||''),'id')
    ||divisionRank(a.divisi)-divisionRank(b.divisi)
    ||(salesOrder.get(norm(a.da_code))??2147483647)-(salesOrder.get(norm(b.da_code))??2147483647)
    ||(Number(a.hp)||99)-(Number(b.hp)||99)
    ||String(a.minggu||'').localeCompare(String(b.minggu||''))
    ||(Number(a.assignment_id)||0)-(Number(b.assignment_id)||0);
  };
  const cs=rows('SELECT * FROM customers');
  const customerMap=new Map(cs.map(c=>[digits(c.customer_code),c]));
  const as=rows('SELECT * FROM assignments');
  const byCustomer=new Map();
  for(const a of as){const k=digits(a.customer_code);if(!byCustomer.has(k))byCustomer.set(k,[]);byCustomer.get(k).push(a)}
  myMapsResults=[];myMapsMissing=[];
  let assignmentMatches=0,foundCount=0;
  for(const code of codes){
   const c=customerMap.get(digits(code));
   if(!c){myMapsMissing.push(code);continue}
   foundCount++;
   let list=(byCustomer.get(digits(code))||[]).filter(a=>allowed.has(norm(a.divisi)));
   if(f.depo)list=list.filter(a=>norm(a.depo)===norm(f.depo));
   if(f.divisi)list=list.filter(a=>norm(a.divisi)===norm(f.divisi));
   if(f.da_code)list=list.filter(a=>norm(a.da_code)===norm(f.da_code));
   if(f.hp)list=list.filter(a=>norm(a.hp)===norm(f.hp));
   if(f.minggu)list=list.filter(a=>norm(a.minggu)===norm(f.minggu));
   if(list.length){
    // In paste mode, return one map pin per input occurrence, not one per assignment.
    // If multiple assignments match, choose the first using the app's depot/division/DA order.
    list.sort(assignmentOrder);
    const a=list[0];
    assignmentMatches++;
    let gpsValue=(c.gps&&String(c.gps).trim())?c.gps:(c.gps_lat!=null&&c.gps_lon!=null?`${c.gps_lat},${c.gps_lon}`:(a.gps||''));
    let [lat,long]=parseGpsParts(gpsValue);
    myMapsResults.push({customer:`${c.customer_code}-${String(c.customer_label||'').replace(String(c.customer_code)+'-','')}`,alamat:c.alamat||a.alamat||'',kecamatan:c.kecamatan||a.kecamatan||'',kelurahan:c.kelurahan||a.kelurahan||'',keterangan:'-',da:(f.da_code||f.hp||f.minggu)?(a.nama_da||a.da_code):'',rute_pekan:(f.da_code||f.hp||f.minggu)?`HP ${a.hp||''} / ${a.minggu||''}`:'',lat,long,status:lat&&long?'GPS tersedia':'GPS kosong',_code:code});
   }else{
    const gpsValue=(c.gps&&String(c.gps).trim())?c.gps:(c.gps_lat!=null&&c.gps_lon!=null?`${c.gps_lat},${c.gps_lon}`:'');
    const [lat,long]=parseGpsParts(gpsValue);
    myMapsResults.push({customer:`${c.customer_code}-${String(c.customer_label||'').replace(String(c.customer_code)+'-','')}`,alamat:c.alamat||'',kecamatan:c.kecamatan||'',kelurahan:c.kelurahan||'',keterangan:'-',da:'',rute_pekan:'',lat,long,status:'Customer ditemukan · tidak ada penugasan sesuai filter',_code:code});
   }
  }
  $('mmSummary').textContent=`${codes.length} kode input · ${foundCount} customer ditemukan · ${assignmentMatches} penugasan dipilih · ${myMapsResults.length} baris hasil · ${myMapsMissing.length} kode tidak ditemukan · ${parsedCodes.invalid.length} baris format tidak terbaca · ${myMapsResults.filter(x=>!x.lat||!x.long).length} GPS kosong`;
  $('mmRows').innerHTML=myMapsResults.map(r=>`<tr><td>${esc(r.customer)}</td><td>${esc(r.alamat)}</td><td>${esc(r.kecamatan)}</td><td>${esc(r.kelurahan)}</td><td>-</td><td>${esc(r.da)}</td><td>${esc(r.rute_pekan)}</td><td>${esc(r.lat)}</td><td>${esc(r.long)}</td><td>${esc(r.status)}</td></tr>`).join('')||'<tr><td colspan="10" class="empty">Tidak ada hasil.</td></tr>';
  $('mmExport').disabled=!myMapsResults.length;$('mmExportMissing').disabled=!myMapsMissing.length;
  if(!assignmentMatches)toast(`Customer ditemukan ${foundCount}; tidak ada penugasan yang cocok dengan filter. Periksa pilihan DA/HP/Minggu.`);
 }catch(e){$('mmSummary').textContent='Gagal memproses: '+e.message;toast('Gagal memproses: '+e.message);console.error(e)}
}
function exportMyMapsBatch(){
 if(myMapsMode!=='filter'){toast('Batch Export hanya tersedia pada Metode 1.');return}
 if(!$('mmDA').value){toast('Pilih satu DA terlebih dahulu agar batch tidak tercampur antar-DA.');return}
 if(!myMapsResults.length||!window.XLSX)return;
 const mode=$('mmBatchMode').value;
 const keyOf=r=>{
  const rp=String(r.rute_pekan||'').split('.');
  const hp=(rp[0]||'').trim(),week=(rp[1]||'').trim();
  return mode==='route_week'?`${hp}|${week}`:mode==='route'?hp:week;
 };
 const groups=new Map();
 for(const r of myMapsResults){
  const k=keyOf(r);if(!k||k==='|')continue;
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
 }
 if(!groups.size){toast('Tidak ada kelompok Rute/Pekan untuk diekspor.');return}
 const safe=v=>String(v||'').trim().replace(/[\\/:*?"<>|]/g,'_').replace(/\s+/g,'');
 const da=safe($('mmDA').value)||'TanpaKodeDA';
 let n=0;
 for(const [key,list] of groups){
  const [hp,week]=key.split('|');
  const filename=mode==='route_week'
   ?`Maps ${da} R${hp}.${week}.xlsx`
   :mode==='route'
    ?`Maps ${da} R${hp}.xlsx`
    :`Maps ${da} P${week}.xlsx`;
  const aoa=[['Customer','Alamat','Kecamatan','Kelurahan','Keterangan','DA','Rute/Pekan','Lat','Long'],
   ...list.map(r=>[r.customer,r.alamat,r.kecamatan,r.kelurahan,'-',r.da,r.rute_pekan,r.lat,r.long])];
  const ws=XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols']=[{wch:30},{wch:48},{wch:22},{wch:22},{wch:14},{wch:25},{wch:20},{wch:16},{wch:16}];
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'GPS My Maps');
  XLSX.writeFile(wb,filename);n++;
 }
 $('mmBatchHint').textContent=`Dibuat ${n} file Excel untuk DA ${da}. Jika browser meminta izin beberapa unduhan, pilih Izinkan.`;
 toast(`Batch export: ${n} file Excel disiapkan.`);
}
function exportMyMapsExcel(){
 if(!myMapsResults.length||!window.XLSX)return;
 const aoa=[['Customer','Alamat','Kecamatan','Kelurahan','Keterangan','DA','Rute/Pekan','Lat','Long'],...myMapsResults.map(r=>[r.customer,r.alamat,r.kecamatan,r.kelurahan,'-',r.da,r.rute_pekan,r.lat,r.long])];
 const ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=[{wch:30},{wch:48},{wch:22},{wch:22},{wch:14},{wch:25},{wch:20},{wch:16},{wch:16}];
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'GPS My Maps');
 let filename='My_Maps_Customer.xlsx';
 if(myMapsMode==='filter'){
  const clean=v=>String(v||'').trim().replace(/[\\/:*?"<>|]/g,'_').replace(/\\s+/g,'');
  const da=clean($('mmDA').value)||'SemuaDA';
  const route=clean($('mmHp').value);
  const week=clean($('mmMinggu').value);
  const routePart=route?`R${route}`:'SemuaRute';
  const weekPart=week?`.${week}`:'';
  filename=`Maps ${da} ${routePart}${weekPart}.xlsx`;
 }
 XLSX.writeFile(wb,filename);
}

function exportMyMapsMissing(){if(!myMapsMissing.length)return;const ws=XLSX.utils.aoa_to_sheet([['Kode Customer Tidak Ditemukan'],...myMapsMissing.map(x=>[x])]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Tidak Ditemukan');XLSX.writeFile(wb,'Kode_Tidak_Ditemukan.xlsx')}

document.querySelectorAll('.nav button').forEach(b=>b.onclick=()=>{setPage(b.dataset.page);if(b.dataset.page==='myMapsPage')fillMyMapsFilters()});
['mmDepo','mmDiv','mmDA','mmHp'].forEach(id=>$(id).addEventListener('change',()=>{if(id==='mmDepo'||id==='mmDiv')refreshScopedFilters('mmDepo','mmDiv',null,'mmDA','assignments');refreshMyMapsRouteWeek()}));
window.processMyMaps=processMyMaps;$('mmProcess').onclick=()=>myMapsMode==='filter'?processMyMapsByFilter():processMyMaps();$('mmModeFilter').onclick=()=>setMyMapsMode('filter');$('mmModePaste').onclick=()=>setMyMapsMode('paste');setMyMapsMode('filter');$('mmExport').onclick=exportMyMapsExcel;$('mmOpenGoogleMaps').onclick=()=>window.open('https://www.google.com/maps/d/u/0/','_blank','noopener');$('mmBatchExport').onclick=exportMyMapsBatch;$('mmExportMissing').onclick=exportMyMapsMissing;$('mmClear').onclick=()=>{$('mmCodes').value='';myMapsResults=[];myMapsMissing=[];$('mmRows').innerHTML='<tr><td colspan="10" class="empty">Belum ada hasil.</td></tr>';$('mmSummary').textContent='Belum diproses.';$('mmExport').disabled=$('mmExportMissing').disabled=true};
$('mmTxt').addEventListener('change',async e=>{const f=e.target.files[0];if(f)$('mmCodes').value=await f.text()});
let searchTimer;['q','fDepo','fDiv','fTeam','fDA','fHp','fMinggu','fStatus'].forEach(id=>$(id).addEventListener(id==='q'?'input':'change',()=>{page=0;if(id==='fDepo'||id==='fDiv'||id==='fTeam')refreshScopedFilters('fDepo','fDiv','fTeam','fDA','assignments');if(['fDepo','fDiv','fTeam','fDA','fHp'].includes(id))refreshRouteWeekFilters('fDepo','fDiv','fTeam','fDA','fHp','fMinggu');if(id==='q'){clearTimeout(searchTimer);searchTimer=setTimeout(loadCustomers,220)}else loadCustomers()}));$('prevPage').onclick=()=>{page=Math.max(0,page-1);loadCustomers()};$('nextPage').onclick=()=>{page++;loadCustomers()};$('exportCustomer').onclick=exportCsv;$('exportAllExcel').onclick=exportAllExcel;['salesQ','salesDepo','salesDiv','salesDA','salesStatus'].forEach(id=>$(id).addEventListener(id==='salesQ'?'input':'change',()=>{if(id==='salesDepo'||id==='salesDiv')refreshScopedFilters('salesDepo','salesDiv',null,'salesDA','sales');loadSales()}));$('openAddSales').onclick=()=>openSalesModal('add');$('saveSalesForm').onclick=saveSalesForm;enableSalesDragDrop();$('resetSalesFilters').onclick=()=>{['salesQ','salesDepo','salesDiv','salesDA','salesStatus'].forEach(id=>$(id).value='');if(db)loadSales();toast('Filter Master Sales direset')};['coverQ','coverDepo'].forEach(id=>$(id).addEventListener(id==='coverQ'?'input':'change',loadCover));$('resetCoverFilters').onclick=()=>{['coverQ','coverDepo'].forEach(id=>$(id).value='');if(db)loadCover();toast('Filter Area Cover direset')};$('resetMapFilters').onclick=()=>{['mapDepo','mapDiv','mapKec','mapStatus','mapDA','mapHp','mapMinggu'].forEach(id=>$(id).value='');if(db){refreshScopedFilters('mapDepo','mapDiv',null,'mapDA','assignments');refreshRouteWeekFilters('mapDepo','mapDiv',null,'mapDA','mapHp','mapMinggu')}if(map&&markers)markers.clearLayers();$('mapInfo').textContent='Filter peta direset. Klik Tampilkan titik.';toast('Filter peta direset')};$('drawMap').onclick=drawMap;['mapDepo','mapDiv','mapDA','mapHp'].forEach(id=>$(id).addEventListener('change',()=>{if(id==='mapDepo'||id==='mapDiv')refreshScopedFilters('mapDepo','mapDiv',null,'mapDA','assignments');refreshRouteWeekFilters('mapDepo','mapDiv',null,'mapDA','mapHp','mapMinggu');}));

// Interaksi tambahan: tema, reset filter, ukuran halaman, toast, dan shortcut
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(window.__toastTimer);window.__toastTimer=setTimeout(()=>t.classList.remove('show'),2600)}
$('themeBtn').onclick=()=>{document.body.classList.toggle('dark');localStorage.setItem('cds-theme',document.body.classList.contains('dark')?'dark':'light');$('themeBtn').textContent=document.body.classList.contains('dark')?'☀ Tema':'☾ Tema'};
if(localStorage.getItem('cds-theme')==='dark'){document.body.classList.add('dark');$('themeBtn').textContent='☀ Tema'}
$('resetFilters').onclick=()=>{['q','fDepo','fDiv','fTeam','fDA','fHp','fMinggu','fStatus'].forEach(id=>$(id).value='');if(db){refreshScopedFilters('fDepo','fDiv','fTeam','fDA','assignments');refreshRouteWeekFilters('fDepo','fDiv','fTeam','fDA','fHp','fMinggu')}page=0;if(db)loadCustomers();toast('Semua filter telah direset')};
$('pageSize').onchange=()=>{pageSize=Number($('pageSize').value);page=0;if(db)loadCustomers();toast(`Menampilkan ${pageSize} baris per halaman`)};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPage('customers');$('q').focus()}if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){e.preventDefault();setPage('customers');$('q').focus()}});
$('detailModal').addEventListener('click',e=>{if(e.target===$('detailModal'))closeModal()});


['rrDepo','rrDiv','rrTeam','rrDA'].forEach(id=>$(id).addEventListener('change',()=>{if(id==='rrDepo'||id==='rrDiv')rrFillFilters();rrBuild()}));
let rrTimer; $('rrSearch').addEventListener('input',()=>{clearTimeout(rrTimer);rrTimer=setTimeout(rrBuild,180)});
$('rrReset').onclick=()=>{['rrDepo','rrDiv','rrTeam','rrDA','rrSearch'].forEach(id=>$(id).value='');rrFillFilters();rrBuild()};
$('rrExport').onclick=rrExport;
$('rrSaveRanges').onclick=rrSaveSettings;
$('rrSettingsOpen').onclick=()=>{$('rrSettingsModal').classList.add('open');$('rrSettingsModal').setAttribute('aria-hidden','false')};
function rrCloseSettings(){$('rrSettingsModal').classList.remove('open');$('rrSettingsModal').setAttribute('aria-hidden','true')}
$('rrSettingsClose').onclick=rrCloseSettings;
$('rrSettingsDone').onclick=rrCloseSettings;
$('rrSettingsBackdrop').onclick=rrCloseSettings;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('rrSettingsModal').classList.contains('open'))rrCloseSettings()});
$('rrAddDAButton').onclick=()=>{const code=$('rrAddDA').value;if(!code)return;rrHiddenDA.delete(code);rrSaveHidden();rrRefreshAddDA();rrBuild();toast('DA ditambahkan ke rekap')};
$('rrRestoreDA').onclick=()=>{rrHiddenDA.clear();rrSaveHidden();rrRefreshAddDA();rrBuild();toast('Semua DA ditampilkan kembali')};


// V95: initialization moved to v95-integration-96.6.js after all V94 modules are loaded.
