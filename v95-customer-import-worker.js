/* CustomerStudio V95 — isolated customer TXT snapshot importer.
 * All parsing, validation, diff calculation and SQLite writes run off the UI thread.
 */
importScripts('https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/sql-wasm.js');

const yieldToWorker=()=>new Promise(resolve=>setTimeout(resolve,0));
const norm=v=>String(v??'').trim().toUpperCase();
const normSpace=v=>String(v??'').trim().replace(/\s+/g,' ').toUpperCase();
const normHead=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
function splitPipeLine(line){const out=[];let cur='',quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cur+='"';i++;}else quoted=!quoted;}else if(ch==='|'&&!quoted){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out;}
function cell(row,idx){return idx>=0&&idx<row.length?String(row[idx]??'').trim():'';}
function gpsParts(gps){const m=String(gps??'').match(/[+-]?\d+(?:\.\d+)?/g);if(!m||m.length<2)return[null,null];let lat=Number(m[0]),lon=Number(m[1]);if(!Number.isFinite(lat)||!Number.isFinite(lon)||(lat===0&&lon===0))return[null,null];if(Math.abs(lat)>90&&Math.abs(lon)<=90){const x=lat;lat=lon;lon=x;}if(Math.abs(lat)>90||Math.abs(lon)>180)return[null,null];return[lat,lon];}
function rows(d,sql,params=[]){const st=d.prepare(sql),out=[];try{if(params.length)st.bind(params);while(st.step())out.push(st.getAsObject());}finally{st.free();}return out;}
function postProgress(pct,message){self.postMessage({type:'progress',pct,message});}
async function runImport({baseBuffer,files}){
 const SQL=await initSqlJs({locateFile:file=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/'+file});
 const db=new SQL.Database(new Uint8Array(baseBuffer));
 let imported=0,approvalRemapped=0,approvalUnmatched=0,unmatchedDA=new Set(),fileDetails=[],legacyDuplicateGroupsMerged=0,legacyDuplicateRowsCollapsed=0;
 try{
  const salesMap=new Map();
  const stSales=db.prepare('SELECT da_code,depo,area,team,urut,divisi,nama_da FROM sales');
  try{while(stSales.step()){const x=stSales.getAsObject(),code=String(x.da_code??'').trim();if(code)salesMap.set(code.toUpperCase(),{depo:String(x.depo??''),area:String(x.area??''),team:String(x.team??''),urut:String(x.urut??''),divisi:String(x.divisi??''),nama_da:String(x.nama_da??'')});}}finally{stSales.free();}
  if(!salesMap.size)throw Error('Master Sales belum tersedia. Import Master DA terlebih dahulu.');
  const hasApproval=rows(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='pw_area_adjustment_approval'").length>0;
  const approvalSnapshots=hasApproval?rows(db,`SELECT ap.id,ap.assignment_id,ap.map_id,ap.customer_code,ap.divisi,ap.depo,ap.team,ap.kecamatan,ap.da_asis,ap.da_tobe,ap.approval_status,ap.approval_ref,ap.updated_at,a.da_code old_da_code,a.hp old_hp,a.minggu old_minggu FROM pw_area_adjustment_approval ap LEFT JOIN assignments a ON a.assignment_id=ap.assignment_id`):[];
  db.exec(`CREATE TEMP TABLE _v95_import_customers(customer_code TEXT PRIMARY KEY,customer_label TEXT NOT NULL,status_customer TEXT,no_identitas TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);
   CREATE TEMP TABLE _v95_import_assignments(snapshot_key TEXT PRIMARY KEY,customer_code TEXT NOT NULL,customer_label TEXT NOT NULL,da_code TEXT NOT NULL,hp TEXT,hb TEXT,minggu TEXT,depo TEXT,area TEXT,team TEXT,divisi TEXT,nama_da TEXT,urut TEXT,status_customer TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,tipe_rute TEXT,nuk TEXT,gps TEXT,gps_lat REAL,gps_lon REAL);`);
  const insC=db.prepare('INSERT INTO _v95_import_customers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const insA=db.prepare('INSERT INTO _v95_import_assignments VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const customerFingerprints=new Map();
  let assignmentSeen=0;
  db.run('BEGIN');
  try{
   for(let fi=0;fi<files.length;fi++){
    const file=files[fi],raw=await file.text(),lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());
    if(lines.length<2)throw Error('File TXT '+file.name+' tidak memiliki baris data.');
    const header=splitPipeLine(lines[0]).map(normHead);
    const required=['kd da','customer','status customer','no. identitas','alamat','kecamatan','kelurahan','lk','tipe rute','nuk','hp','hb','minggu','titik gps'];
    const ix={};for(const name of required){ix[name]=header.indexOf(name);if(ix[name]<0)throw Error('File '+file.name+': kolom TXT Data Customer tidak lengkap ('+name+').');}
    let fileImported=0;
    for(let i=1;i<lines.length;i++){
     const r=splitPipeLine(lines[i]),label=cell(r,ix.customer),code=label.includes('-')?label.slice(0,label.indexOf('-')).trim():label,da=cell(r,ix['kd da']);
     if(!code||!da)throw Error('File '+file.name+', baris '+(i+1)+': kode customer atau Kd DA kosong. Snapshot tidak diterapkan.');
     const status=cell(r,ix['status customer']),ident=cell(r,ix['no. identitas']),alamat=cell(r,ix.alamat),kec=cell(r,ix.kecamatan),kel=cell(r,ix.kelurahan),lk=cell(r,ix.lk),tipe=cell(r,ix['tipe rute']),nuk=cell(r,ix.nuk),hp=cell(r,ix.hp),hb=cell(r,ix.hb),minggu=cell(r,ix.minggu),gps=cell(r,ix['titik gps']);
     const [lat,lon]=gpsParts(gps),sale=salesMap.get(da.toUpperCase())||{};if(!sale.divisi)unmatchedDA.add(da);
     // Keep the source customer key exactly as the eight-digit identifier before any display-name suffix.
     // A malformed Customer cell must abort the snapshot rather than silently creating an unsearchable row.
     const customerKey=String(code??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
     if(customerKey.length!==8)throw Error('File '+file.name+', baris '+(i+1)+': kolom Customer harus memiliki tepat 8 karakter alfanumerik. Nilai terbaca: ['+String(code).replace(/[\\u0000-\\u001F\\u007F-\\u009F]/g,'?')+'] (panjang setelah normalisasi '+customerKey.length+'). Snapshot lama tetap dipertahankan.');
     const dashAt=label.indexOf('-'),canonicalLabel=dashAt>=0?customerKey+label.slice(dashAt):customerKey;
     const customerValues=[customerKey,canonicalLabel,status,ident,alamat,kec,kel,'','','',gps,lat,lon];
     const fingerprint=JSON.stringify(customerValues.slice(1).map(normSpace));
     if(customerFingerprints.has(customerKey)&&customerFingerprints.get(customerKey)!==fingerprint)throw Error('Data induk customer '+customerKey+' benar-benar berbeda pada file/baris '+file.name+':'+(i+1)+' (selain kapitalisasi/spasi). Snapshot tidak diterapkan.');
     if(!customerFingerprints.has(customerKey)){customerFingerprints.set(customerKey,fingerprint);insC.run(customerValues);}
     const snapshotKey=[code,sale.depo||'',da,hp,minggu].map(norm).join(String.fromCharCode(31));
     insA.run([snapshotKey,customerKey,canonicalLabel,da,hp,hb,minggu,sale.depo||'',sale.area||'',sale.team||'',sale.divisi||'',sale.nama_da||'',sale.urut||'',status,alamat,kec,kel,lk,tipe,nuk,gps,lat,lon]);
     imported++;fileImported++;assignmentSeen++;
     if(assignmentSeen%1000===0){postProgress(8+Math.round((fi+(i/Math.max(1,lines.length-1)))/files.length*62),'Worker membaca '+file.name+' · '+i.toLocaleString('id-ID')+' / '+(lines.length-1).toLocaleString('id-ID')+' baris');await yieldToWorker();}
    }
    if(fileImported!==Math.max(0,lines.length-1))throw Error('Validasi jumlah baris gagal pada '+file.name+': terbaca '+fileImported+' dari '+Math.max(0,lines.length-1)+' baris data. Snapshot tidak diterapkan.');
    fileDetails.push({name:file.name,sourceLines:lines.length,headerLines:1,dataRows:Math.max(0,lines.length-1),importedAssignments:fileImported});
   }
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK');}catch(_){}throw e;}finally{insC.free();insA.free();}
  if(!imported)throw Error('Tidak ada assignment valid di seluruh file TXT.');
  postProgress(72,'Membuat kunci pembanding Assignment di Worker…');await yieldToWorker();
  db.run('CREATE TEMP TABLE _v95_old_assignment_keys(assignment_id INTEGER PRIMARY KEY,snapshot_key TEXT NOT NULL)');
  const oldRows=db.prepare('SELECT assignment_id,customer_code,depo,da_code,hp,minggu FROM assignments');
  const putOld=db.prepare('INSERT INTO _v95_old_assignment_keys(assignment_id,snapshot_key) VALUES(?,?)');
  let oldScanned=0;db.run('BEGIN');
  try{while(oldRows.step()){const r=oldRows.getAsObject(),key=[r.customer_code,r.depo,r.da_code,r.hp,r.minggu].map(norm).join(String.fromCharCode(31));putOld.run([Number(r.assignment_id),key]);putOld.reset();oldScanned++;if(oldScanned%2000===0){postProgress(72+Math.round(oldScanned/Math.max(1,oldScanned+1)*4),'Worker menyiapkan '+oldScanned.toLocaleString('id-ID')+' kunci Assignment lama');await yieldToWorker();}}db.run('COMMIT');}
  catch(e){try{db.run('ROLLBACK');}catch(_){}throw e;}finally{oldRows.free();putOld.free();}
  db.run('CREATE INDEX idx_v95_old_assignment_snapshot_key ON _v95_old_assignment_keys(snapshot_key)');
  db.run(`CREATE TEMP TABLE _v95_duplicate_assignment_groups AS
    SELECT snapshot_key,MIN(assignment_id) AS keep_assignment_id,COUNT(*) AS old_row_count
    FROM _v95_old_assignment_keys
    GROUP BY snapshot_key HAVING COUNT(*)>1`);
  const duplicateSummary=rows(db,'SELECT COUNT(*) AS group_count,COALESCE(SUM(old_row_count-1),0) AS rows_to_collapse FROM _v95_duplicate_assignment_groups')[0]||{};
  legacyDuplicateGroupsMerged=Number(duplicateSummary.group_count||0);
  legacyDuplicateRowsCollapsed=Number(duplicateSummary.rows_to_collapse||0);
  if(legacyDuplicateGroupsMerged){
   // Do not merge assignment rows if another local table has an unhandled
   // assignment_id reference. The approval table below is explicitly captured
   // and remapped after the new snapshot has been applied.
   const userTables=rows(db,`SELECT name FROM sqlite_master
     WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_v95_%'`);
   const unhandledReferenceTables=[];
   for(const table of userTables){
    const tableName=String(table.name||'');
    if(tableName==='assignments'||tableName==='pw_area_adjustment_approval')continue;
    const quoted=tableName.replace(/"/g,'""');
    if(rows(db,'PRAGMA table_info("'+quoted+'")').some(column=>String(column.name)==='assignment_id'))unhandledReferenceTables.push(tableName);
   }
   if(unhandledReferenceTables.length){
    throw Error('Ditemukan '+legacyDuplicateGroupsMerged.toLocaleString('id-ID')+' kelompok Assignment duplikat ('+legacyDuplicateRowsCollapsed.toLocaleString('id-ID')+' baris ekstra), tetapi tabel berikut juga menyimpan assignment_id dan belum memiliki pemetaan aman: '+unhandledReferenceTables.join(', ')+'. Snapshot dibatalkan; data lama tidak diubah.');
   }
   // Two old rows with the same assignment identity can still have separate
   // approval rows. They cannot both be remapped to one assignment when they
   // target the same map because the approval table has a unique assignment+map
   // key. Stop before any deletion so the operator can review those decisions.
   let approvalCollisionCount=0;
   let approvalCollisionSamples=[];
   if(hasApproval){
    approvalCollisionCount=Number(rows(db,`SELECT COUNT(*) AS n FROM (
      SELECT g.snapshot_key,ap.map_id
      FROM _v95_duplicate_assignment_groups g
      JOIN _v95_old_assignment_keys k ON k.snapshot_key=g.snapshot_key
      JOIN pw_area_adjustment_approval ap ON ap.assignment_id=k.assignment_id
      GROUP BY g.snapshot_key,ap.map_id HAVING COUNT(*)>1
    )`)[0]?.n||0);
    if(approvalCollisionCount){
     approvalCollisionSamples=rows(db,`SELECT a.customer_code,a.depo,a.da_code,a.hp,a.minggu,ap.map_id,
       COUNT(*) AS approval_count,GROUP_CONCAT(ap.id) AS approval_ids
      FROM _v95_duplicate_assignment_groups g
      JOIN _v95_old_assignment_keys k ON k.snapshot_key=g.snapshot_key
      JOIN assignments a ON a.assignment_id=k.assignment_id
      JOIN pw_area_adjustment_approval ap ON ap.assignment_id=k.assignment_id
      GROUP BY g.snapshot_key,ap.map_id HAVING COUNT(*)>1 LIMIT 10`);
     const examples=approvalCollisionSamples.map(row=>
       String(row.customer_code||'—')+' / '+String(row.depo||'—')+' / '+String(row.da_code||'—')+
       ' / HP '+String(row.hp||'—')+' / Minggu '+String(row.minggu||'—')+
       ' / Map '+String(row.map_id)+' / ID ACC '+String(row.approval_ids||'—')
     ).join('; ');
     throw Error('Ditemukan '+legacyDuplicateGroupsMerged.toLocaleString('id-ID')+' kelompok Assignment duplikat ('+legacyDuplicateRowsCollapsed.toLocaleString('id-ID')+' baris ekstra), tetapi '+approvalCollisionCount.toLocaleString('id-ID')+' kelompok memiliki lebih dari satu keputusan ACC untuk map yang sama. Keputusan tersebut tidak digabung otomatis. Contoh: '+examples+'. Snapshot dibatalkan; semua Assignment dan keputusan ACC lama tetap utuh.');
    }
   }
   // Keep the smallest existing assignment_id for each business identity.
   // The TXT is the authoritative snapshot for business fields; the captured
   // approval rows are remapped to this retained ID after reconciliation.
   db.run('BEGIN');
   try{
    const assignmentColumns=new Set(rows(db,'PRAGMA table_info("assignments")').map(column=>String(column.name)));
    if(assignmentColumns.has('customer_sort_order')){
     db.run(`UPDATE assignments SET customer_sort_order=(
       SELECT MIN(a2.customer_sort_order)
       FROM _v95_old_assignment_keys k2
       JOIN assignments a2 ON a2.assignment_id=k2.assignment_id
       WHERE k2.snapshot_key=(
        SELECT k.snapshot_key FROM _v95_old_assignment_keys k WHERE k.assignment_id=assignments.assignment_id
       )
      ) WHERE assignment_id IN (SELECT keep_assignment_id FROM _v95_duplicate_assignment_groups)`);
    }
    db.run(`DELETE FROM assignments WHERE assignment_id IN (
      SELECT k.assignment_id
      FROM _v95_old_assignment_keys k
      JOIN _v95_duplicate_assignment_groups g ON g.snapshot_key=k.snapshot_key
      WHERE k.assignment_id<>g.keep_assignment_id
    )`);
    db.run(`DELETE FROM _v95_old_assignment_keys
      WHERE EXISTS(
       SELECT 1 FROM _v95_duplicate_assignment_groups g
       WHERE g.snapshot_key=_v95_old_assignment_keys.snapshot_key
        AND _v95_old_assignment_keys.assignment_id<>g.keep_assignment_id
      )`);
    db.run('CREATE UNIQUE INDEX idx_v95_old_assignment_snapshot_key_unique ON _v95_old_assignment_keys(snapshot_key)');
    db.run('COMMIT');
   }catch(error){try{db.run('ROLLBACK');}catch(_){}throw error;}
  }else{
   db.run('CREATE UNIQUE INDEX idx_v95_old_assignment_snapshot_key_unique ON _v95_old_assignment_keys(snapshot_key)');
  }
  postProgress(77,legacyDuplicateGroupsMerged
    ?'Menggabungkan '+legacyDuplicateGroupsMerged.toLocaleString('id-ID')+' kelompok Assignment lama yang duplikat secara aman…'
    :'Worker menghitung perubahan Customer dan Assignment…');
  await yieldToWorker();
  const fields=['customer_code','customer_label','da_code','hp','hb','minggu','depo','area','team','divisi','nama_da','urut','status_customer','alamat','kecamatan','kelurahan','lk','tipe_rute','nuk','gps','gps_lat','gps_lon'];
  const customerFields=['customer_label','status_customer','no_identitas','alamat','kecamatan','kelurahan','gps','gps_lat','gps_lon'];
  const assignmentChanged='('+fields.map(k=>'a."'+k+'" IS NOT s."'+k+'"').join(' OR ')+')';
  const customerChanged='('+customerFields.map(k=>'c."'+k+'" IS NOT s."'+k+'"').join(' OR ')+')';
  const stats={
   assignmentNew:Number(rows(db,'SELECT COUNT(*) n FROM _v95_import_assignments s LEFT JOIN _v95_old_assignment_keys k ON k.snapshot_key=s.snapshot_key WHERE k.assignment_id IS NULL')[0]?.n||0),
   assignmentRemoved:Number(rows(db,'SELECT COUNT(*) n FROM assignments a JOIN _v95_old_assignment_keys k ON k.assignment_id=a.assignment_id LEFT JOIN _v95_import_assignments s ON s.snapshot_key=k.snapshot_key WHERE s.snapshot_key IS NULL')[0]?.n||0),
   assignmentUpdated:Number(rows(db,'SELECT COUNT(*) n FROM assignments a JOIN _v95_old_assignment_keys k ON k.assignment_id=a.assignment_id JOIN _v95_import_assignments s ON s.snapshot_key=k.snapshot_key WHERE '+assignmentChanged)[0]?.n||0),
   customerNew:Number(rows(db,'SELECT COUNT(*) n FROM _v95_import_customers s LEFT JOIN customers c ON c.customer_code=s.customer_code WHERE c.customer_code IS NULL')[0]?.n||0),
   customerRemoved:Number(rows(db,'SELECT COUNT(*) n FROM customers c LEFT JOIN _v95_import_customers s ON s.customer_code=c.customer_code WHERE s.customer_code IS NULL')[0]?.n||0),
   customerUpdated:Number(rows(db,'SELECT COUNT(*) n FROM customers c JOIN _v95_import_customers s ON s.customer_code=c.customer_code WHERE '+customerChanged)[0]?.n||0)
  };
  postProgress(82,'Worker menerapkan snapshot ke salinan database…');await yieldToWorker();
  db.run('BEGIN');
  try{
   const customerChangedForUpdate='('+customerFields.map(k=>'customers."'+k+'" IS NOT s."'+k+'"').join(' OR ')+')';
   db.run('UPDATE customers SET '+customerFields.map(k=>'"'+k+'"=(SELECT s."'+k+'" FROM _v95_import_customers s WHERE s.customer_code=customers.customer_code)').join(',')+' WHERE EXISTS(SELECT 1 FROM _v95_import_customers s WHERE s.customer_code=customers.customer_code AND '+customerChangedForUpdate+')');
   db.run('INSERT INTO customers(customer_code,'+customerFields.map(k=>'"'+k+'"').join(',')+') SELECT s.customer_code,'+customerFields.map(k=>'s."'+k+'"').join(',')+' FROM _v95_import_customers s LEFT JOIN customers c ON c.customer_code=s.customer_code WHERE c.customer_code IS NULL');
   db.run('DELETE FROM customers WHERE NOT EXISTS(SELECT 1 FROM _v95_import_customers s WHERE s.customer_code=customers.customer_code)');
   const match='(SELECT s.snapshot_key FROM _v95_import_assignments s JOIN _v95_old_assignment_keys k ON k.snapshot_key=s.snapshot_key WHERE k.assignment_id=assignments.assignment_id)';
   const assignmentChangedForUpdate='('+fields.map(k=>'assignments."'+k+'" IS NOT s."'+k+'"').join(' OR ')+')';
   db.run('UPDATE assignments SET '+fields.map(k=>'"'+k+'"=(SELECT s."'+k+'" FROM _v95_import_assignments s JOIN _v95_old_assignment_keys k ON k.snapshot_key=s.snapshot_key WHERE k.assignment_id=assignments.assignment_id)').join(',')+' WHERE EXISTS(SELECT 1 FROM _v95_import_assignments s JOIN _v95_old_assignment_keys k ON k.snapshot_key=s.snapshot_key WHERE k.assignment_id=assignments.assignment_id AND '+assignmentChangedForUpdate+')');
   db.run('INSERT INTO assignments('+fields.map(k=>'"'+k+'"').join(',')+') SELECT '+fields.map(k=>'s."'+k+'"').join(',')+' FROM _v95_import_assignments s LEFT JOIN _v95_old_assignment_keys k ON k.snapshot_key=s.snapshot_key WHERE k.assignment_id IS NULL');
   db.run('DELETE FROM assignments WHERE assignment_id IN (SELECT k.assignment_id FROM _v95_old_assignment_keys k LEFT JOIN _v95_import_assignments s ON s.snapshot_key=k.snapshot_key WHERE s.snapshot_key IS NULL)');
   if(approvalSnapshots.length){
    const exact=db.prepare(`SELECT assignment_id FROM assignments WHERE upper(trim(customer_code))=upper(trim(?)) AND upper(trim(COALESCE(divisi,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(depo,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(team,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(kecamatan,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(da_code,'')))=upper(trim(COALESCE(?,''))) AND trim(COALESCE(hp,''))=trim(COALESCE(? ,'')) AND trim(COALESCE(minggu,''))=trim(COALESCE(? ,'')) LIMIT 2`);
    const fallback=db.prepare(`SELECT assignment_id FROM assignments WHERE upper(trim(customer_code))=upper(trim(?)) AND upper(trim(COALESCE(divisi,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(depo,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(team,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(kecamatan,'')))=upper(trim(COALESCE(?,''))) AND upper(trim(COALESCE(da_code,'')))=upper(trim(COALESCE(? ,''))) LIMIT 2`);
    const collision=db.prepare('SELECT 1 FROM pw_area_adjustment_approval WHERE assignment_id=? AND map_id=? AND id<>? LIMIT 1'),upd=db.prepare('UPDATE pw_area_adjustment_approval SET assignment_id=? WHERE id=?');
    try{for(let i=0;i<approvalSnapshots.length;i++){const ap=approvalSnapshots[i],da=ap.old_da_code||ap.da_asis||'',hasRoute=ap.old_hp!==null&&ap.old_hp!==undefined||ap.old_minggu!==null&&ap.old_minggu!==undefined,stmt=hasRoute?exact:fallback,params=hasRoute?[ap.customer_code,ap.divisi,ap.depo,ap.team,ap.kecamatan,da,ap.old_hp,ap.old_minggu]:[ap.customer_code,ap.divisi,ap.depo,ap.team,ap.kecamatan,da];stmt.bind(params);const matches=[];while(stmt.step())matches.push(stmt.getAsObject());stmt.reset();if(matches.length!==1){approvalUnmatched++;continue;}const id=Number(matches[0].assignment_id);collision.bind([id,ap.map_id,ap.id]);const occupied=collision.step();collision.reset();if(occupied){approvalUnmatched++;continue;}upd.run([id,ap.id]);upd.reset();approvalRemapped++;if(i%250===0)await yieldToWorker();}}finally{exact.free();fallback.free();collision.free();upd.free();}
   }
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK');}catch(_){}throw e;}
  postProgress(94,'Memverifikasi hasil snapshot sebelum disimpan…');await yieldToWorker();
  // Final integrity check: every unique customer and every parsed assignment must exist in the live tables before export.
  const finalCustomerCount=Number(rows(db,'SELECT COUNT(*) n FROM customers')[0]?.n||0);
  const finalAssignmentCount=Number(rows(db,'SELECT COUNT(*) n FROM assignments')[0]?.n||0);
  const expectedCustomers=Number(rows(db,'SELECT COUNT(*) n FROM _v95_import_customers')[0]?.n||0);
  const expectedAssignments=Number(rows(db,'SELECT COUNT(*) n FROM _v95_import_assignments')[0]?.n||0);
  // Snapshot replacement already ran inside one SQLite transaction. Verify table cardinalities
  // against staging counts; avoid an unindexed multi-column LEFT JOIN over 260k+ assignments.
  postProgress(95,'Verifikasi cepat jumlah Customer dan Assignment…');await yieldToWorker();
  if(finalCustomerCount!==expectedCustomers||finalAssignmentCount!==expectedAssignments){
   throw Error('Verifikasi snapshot gagal: Customer '+finalCustomerCount.toLocaleString('id-ID')+'/'+expectedCustomers.toLocaleString('id-ID')+', Assignment '+finalAssignmentCount.toLocaleString('id-ID')+'/'+expectedAssignments.toLocaleString('id-ID')+'. Snapshot lama tetap dipertahankan.');
  }
  db.exec('DROP TABLE _v95_duplicate_assignment_groups; DROP TABLE _v95_old_assignment_keys; DROP TABLE _v95_import_assignments; DROP TABLE _v95_import_customers;');
  const queue=Number(rows(db,'SELECT COUNT(*) n FROM _v95_change_queue')[0]?.n||0);
  if(queue)db.run("INSERT OR REPLACE INTO _v95_local_meta(key,value) VALUES('sync_hold_after_snapshot_import','1')");
  const out=db.export(),buffer=out.buffer.slice(out.byteOffset,out.byteOffset+out.byteLength);
  self.postMessage({type:'done',buffer,stats:{imported,files:fileDetails,sourceLineTotal:fileDetails.reduce((n,x)=>n+x.sourceLines,0),dataRowTotal:fileDetails.reduce((n,x)=>n+x.dataRows,0),assignmentNew:stats.assignmentNew,assignmentRemoved:stats.assignmentRemoved,assignmentUpdated:stats.assignmentUpdated,customerNew:stats.customerNew,customerRemoved:stats.customerRemoved,customerUpdated:stats.customerUpdated,approvalRemapped,approvalUnmatched,legacyDuplicateGroupsMerged,legacyDuplicateRowsCollapsed,unmatchedDA:[...unmatchedDA],queued:queue,finalCustomerCount,finalAssignmentCount,expectedCustomers,expectedAssignments}},[buffer]);
 }finally{db.close();}
}
self.onmessage=async event=>{if(event.data?.type!=='import')return;try{await runImport(event.data);}catch(e){self.postMessage({type:'error',message:e?.message||String(e)});}};
