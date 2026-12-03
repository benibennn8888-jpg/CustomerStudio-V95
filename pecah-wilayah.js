(function(){
'use strict';
const pw$=id=>document.getElementById(id);
const pwBooks={};
let pwSharedBook=null;
let pwAreaEditMode=false,pwCurrentRunId=null,pwReviewCache=[];
const pwModCfg={
 usulan:{file:'pwUsulanFile',sheet:'pwUsulanSheet',meta:'pwUsulanFileMeta',badge:'pwUsulanBadge',summary:'pwUsulanSummary',rows:'pwUsulanRows',module:'usulan',defaultSheet:'Usulan'},
 naikturun:{file:'pwNaikFile',sheet:'pwNaikSheet',meta:'pwNaikFileMeta',badge:'pwNaikBadge',summary:'pwNaikSummary',rows:'pwNaikRows',module:'naikturun',defaultSheet:'RKP naik turun'},
 gabung:{file:'pwGabungFile',sheet:'pwGabungSheet',meta:'pwGabungFileMeta',badge:'pwGabungBadge',summary:'pwGabungSummary',rows:'pwGabungRows',module:'gabung',defaultSheet:'gabung'},
 area:{file:'pwAreaFile',sheet:'pwAreaSheet',meta:'pwAreaFileMeta',badge:'pwAreaBadge',module:'area',defaultSheet:'DA-KEC'}
};
function pwEscape(v){return esc(v??'')}
function pwRequireDB(){if(!db)throw new Error('Buka database SQLite Customer Data Studio terlebih dahulu.');pwEnsureStore()}
function pwEnsureStore(){
 if(!db)return;
 db.exec(`
 CREATE TABLE IF NOT EXISTS pw_uploads(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,source_name TEXT,sheet_name TEXT,imported_at TEXT,row_count INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS pw_records(id INTEGER PRIMARY KEY AUTOINCREMENT,module TEXT NOT NULL,upload_id INTEGER,source_row INTEGER,customer_code TEXT,customer_label TEXT,customer_tobe_code TEXT,customer_tobe_label TEXT,divisi TEXT,depo TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,rute_tobe TEXT,pekan_tobe TEXT,reason TEXT,status TEXT,raw_json TEXT);
 CREATE INDEX IF NOT EXISTS idx_pw_records_module ON pw_records(module);
 CREATE INDEX IF NOT EXISTS idx_pw_records_customer ON pw_records(customer_code,divisi);
 CREATE INDEX IF NOT EXISTS idx_pw_records_lookup_latest ON pw_records(module,customer_code,divisi,id DESC);
 CREATE INDEX IF NOT EXISTS idx_pw_records_lookup_customer_latest ON pw_records(module,customer_code,id DESC);

 CREATE TABLE IF NOT EXISTS pw_area_map(id INTEGER PRIMARY KEY AUTOINCREMENT,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe TEXT,applied_da_tobe TEXT,bp TEXT,ll_value TEXT,active INTEGER DEFAULT 1,source_order INTEGER,updated_at TEXT);
 CREATE INDEX IF NOT EXISTS idx_pw_area_key ON pw_area_map(divisi,team,kec2);
 CREATE INDEX IF NOT EXISTS idx_pw_area_active_scope ON pw_area_map(active,depo,divisi,team,kec2,id);
 CREATE INDEX IF NOT EXISTS idx_assignments_pw_scope ON assignments(depo,divisi,team,hp,da_code,kecamatan,minggu);
 CREATE INDEX IF NOT EXISTS idx_assignments_pw_customer_div ON assignments(customer_code,divisi);
 CREATE INDEX IF NOT EXISTS idx_assignments_pw_route_summary ON assignments(depo,divisi,team,da_code,hp,minggu,kecamatan,customer_code);
 CREATE INDEX IF NOT EXISTS idx_sales_pw_da_order ON sales(da_code,display_order);

 CREATE TABLE IF NOT EXISTS pw_area_history(id INTEGER PRIMARY KEY AUTOINCREMENT,applied_at TEXT,action TEXT,map_id INTEGER,wil TEXT,depo TEXT,kec1 TEXT,kec2 TEXT,podes TEXT,divisi TEXT,team TEXT,da_asis TEXT,da_tobe_before TEXT,da_tobe TEXT,bp TEXT);
 CREATE TABLE IF NOT EXISTS pw_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT,run_type TEXT,total_candidates INTEGER DEFAULT 0,summary TEXT);
 CREATE TABLE IF NOT EXISTS pw_pw_review(id INTEGER PRIMARY KEY AUTOINCREMENT,run_id INTEGER,map_id INTEGER,customer_code TEXT,customer_label TEXT,divisi TEXT,team TEXT,kecamatan TEXT,da_asis TEXT,da_tobe TEXT,route_asis TEXT,week_asis TEXT,decision TEXT DEFAULT 'PW',exception_scope TEXT DEFAULT 'SEMENTARA',note TEXT,created_at TEXT,updated_at TEXT);
 CREATE INDEX IF NOT EXISTS idx_pw_review_run ON pw_pw_review(run_id,decision);
 CREATE TABLE IF NOT EXISTS pw_exclusions(id INTEGER PRIMARY KEY AUTOINCREMENT,customer_code TEXT NOT NULL,divisi TEXT NOT NULL,active INTEGER DEFAULT 1,note TEXT,created_at TEXT,updated_at TEXT);
 CREATE TABLE IF NOT EXISTS pw_range_settings(setting_key TEXT PRIMARY KEY,b1 INTEGER,b2 INTEGER,b3 INTEGER,updated_at TEXT);
 CREATE TABLE IF NOT EXISTS pw_area_adjustment_approval(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL,
  map_id INTEGER NOT NULL,
  customer_code TEXT NOT NULL,
  divisi TEXT NOT NULL,
  depo TEXT,
  team TEXT,
  kecamatan TEXT,
  da_asis TEXT,
  da_tobe TEXT,
  approval_status TEXT NOT NULL DEFAULT 'PENDING',
  approval_ref TEXT,
  updated_at TEXT
 );
 CREATE UNIQUE INDEX IF NOT EXISTS idx_pw_area_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id);
 CREATE INDEX IF NOT EXISTS idx_pw_area_approval_status ON pw_area_adjustment_approval(approval_status,customer_code,divisi);
 CREATE INDEX IF NOT EXISTS idx_pw_approval_assignment_map ON pw_area_adjustment_approval(assignment_id,map_id,customer_code,divisi,da_tobe,approval_status);
 CREATE UNIQUE INDEX IF NOT EXISTS idx_pw_exclusions_key ON pw_exclusions(customer_code,divisi);
 `);
 const recordCols=rows('PRAGMA table_info(pw_records)').map(x=>x.name);
 if(!recordCols.includes('customer_tobe_code'))db.run('ALTER TABLE pw_records ADD COLUMN customer_tobe_code TEXT');
 if(!recordCols.includes('customer_tobe_label'))db.run('ALTER TABLE pw_records ADD COLUMN customer_tobe_label TEXT');
 const historyCols=rows('PRAGMA table_info(pw_area_history)').map(x=>x.name);
 if(!historyCols.includes('da_tobe_before'))db.run('ALTER TABLE pw_area_history ADD COLUMN da_tobe_before TEXT');
 const mapCols=rows('PRAGMA table_info(pw_area_map)').map(x=>x.name);
 if(!mapCols.includes('applied_da_tobe'))db.run('ALTER TABLE pw_area_map ADD COLUMN applied_da_tobe TEXT');
 if(!mapCols.includes('kemendagri'))db.run('ALTER TABLE pw_area_map ADD COLUMN kemendagri TEXT');
 db.run('UPDATE pw_area_map SET applied_da_tobe=da_asis WHERE applied_da_tobe IS NULL');
}
function pwNow(){return new Date().toISOString()}
function pwNorm(v){return String(v??'').trim().toLowerCase().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'')}
function pwNormHeader(v){return pwNorm(v).replace(/[^a-z0-9]/g,'')}
function pwCleanCode(v){let s=String(v??'').trim();if(!s)return '';s=s.replace(/^#/,'');if(s.includes('#'))s=s.split('#').pop().trim();return s}
function pwCustomerCode(v){let s=pwCleanCode(v);if(/^AB[0-9]/i.test(s))s=s.slice(3);return s.replace(/[^0-9]/g,'')||s}
function pwDaCode(v){let s=String(v??'').trim();if(!s)return '';return s.split('-')[0].trim()}
function pwDistrictKey(v){let s=String(v??'').trim();if(s.includes('-'))s=s.slice(s.indexOf('-')+1);return pwNorm(s).toUpperCase()}
function pwFindHeader(vals,module){
 const must=module==='gabung'?['kdsite','kdcust','daasis','kdcusttobe','datobe']:module==='naikturun'?['kdcustomer','divisi','rute']:module==='usulan'?['kdcustomer','kdda','divisi','keterangan']:[];
 for(let i=0;i<Math.min(vals.length,30);i++){const h=(vals[i]||[]).map(pwNormHeader);const gabungOk=module==='gabung'&&must.every(k=>h.includes(k));const usulanOk=module==='usulan'&&must.every(k=>h.includes(k));if((module==='gabung'&&gabungOk)||(module==='usulan'&&usulanOk)||(module!=='gabung'&&module!=='usulan'&&must.filter(k=>h.includes(k)).length>=Math.min(2,must.length)))return i;}
 return module==='gabung'?0:module==='area'?2:2;
}
function pwCol(headers,aliases){const h=headers.map(pwNormHeader);for(const a of aliases){const i=h.indexOf(pwNormHeader(a));if(i>=0)return i;}return -1}
function pwGet(row,headers,aliases){const i=pwCol(headers,aliases);return i>=0?String(row[i]??'').trim():''}
function pwExcelColName(index){let n=index+1,out='';while(n){const r=(n-1)%26;out=String.fromCharCode(65+r)+out;n=Math.floor((n-1)/26)}return out}
function pwUsulanLookup(customerCode,divisi){
 if(!db||!customerCode)return {customer:{},assignment:{},active:false};
 let hit={};
 if(divisi){
  hit=val(`SELECT c.customer_code AS c_code,c.customer_label AS c_label,c.alamat AS c_alamat,c.kecamatan AS c_kecamatan,c.kelurahan AS c_kelurahan,
   a.assignment_id AS a_id,a.customer_code AS a_code,a.customer_label AS a_label,a.da_code AS a_da_code,a.hp AS a_hp,a.depo AS a_depo,a.nama_da AS a_nama_da,a.alamat AS a_alamat,a.kecamatan AS a_kecamatan,a.kelurahan AS a_kelurahan
   FROM customers c LEFT JOIN assignments a ON trim(a.customer_code)=trim(c.customer_code) AND upper(trim(a.divisi))=upper(trim(?))
   WHERE trim(c.customer_code)=? ORDER BY CASE WHEN CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END,a.assignment_id LIMIT 1`,[divisi,customerCode]);
 }
 let customer={},assignment={};
 if(hit.c_code){
  customer={customer_code:hit.c_code,customer_label:hit.c_label,alamat:hit.c_alamat,kecamatan:hit.c_kecamatan,kelurahan:hit.c_kelurahan};
  if(hit.a_code)assignment={customer_code:hit.a_code,customer_label:hit.a_label,da_code:hit.a_da_code,hp:hit.a_hp,depo:hit.a_depo,nama_da:hit.a_nama_da,alamat:hit.a_alamat,kecamatan:hit.a_kecamatan,kelurahan:hit.a_kelurahan};
 }else if(divisi){
  assignment=val(`SELECT a.* FROM assignments a WHERE trim(a.customer_code)=? AND upper(trim(a.divisi))=upper(trim(?)) ORDER BY CASE WHEN CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END,a.assignment_id LIMIT 1`,[customerCode,divisi]);
 }
 const hp=Number.parseInt(String(assignment.hp??''),10);
 return {customer,assignment,active:Boolean(assignment.customer_code)&&Number.isFinite(hp)&&hp>=1&&hp<=6};
}
function pwDaNameLabel(assignment){
 const code=pwDaCode(assignment?.da_code||'');
 const name=String(assignment?.nama_da||'').trim();
 if(!code)return name;
 if(!name)return code;
 const upperName=name.toUpperCase(),upperCode=code.toUpperCase();
 if(upperName===upperCode||upperName.startsWith(upperCode+'-')||upperName.startsWith(upperCode+' '))return name;
 return code+'-'+name;
}
function pwLookupUsulanDaLabel(customerCode,divisi){
 const lookup=pwUsulanLookup(customerCode,divisi);
 return pwDaNameLabel(lookup.assignment||{});
}
function pwGabungCustomerName(code){
 if(!code)return '';
 let hit={};
 try{hit=val('SELECT customer_label FROM customers WHERE trim(customer_code)=? LIMIT 1',[code])||{}}catch(_){}
 if(!hit.customer_label){
  try{hit=val('SELECT customer_label FROM assignments WHERE trim(customer_code)=? ORDER BY assignment_id LIMIT 1',[code])||{}}catch(_){}
 }
 return pwCustomerDisplayName(hit.customer_label||'',code);
}
function pwCustomerDisplayName(v,code){
 let s=String(v??'').trim();if(!s)return '';
 const c=String(code??'').trim();
 if(c&&s.toUpperCase().startsWith((c+'-').toUpperCase()))s=s.slice(c.length+1).trim();
 else if(c&&s.toUpperCase().startsWith((c+' ').toUpperCase()))s=s.slice(c.length).trim();
 return s;
}
async function pwLoadWorkbook(module){
 const cfg=pwModCfg[module],file=pw$ (cfg.file).files[0];
 if(!file)throw new Error('Pilih file Excel/CSV terlebih dahulu.');
 if(!window.XLSX)throw new Error('Library Excel belum siap. Periksa koneksi internet.');
 const cacheKey=[file.name,file.size,file.lastModified].join('|');let wb;
 if(pwSharedBook&&pwSharedBook.key===cacheKey){wb=pwSharedBook.wb;}
 else{
  const buf=await file.arrayBuffer();wb=XLSX.read(buf,{type:'array',cellDates:false,raw:false});
  pwSharedBook={key:cacheKey,wb};
  Object.keys(pwBooks).forEach(k=>delete pwBooks[k]);
 }
 pwBooks[module]={wb,file,key:cacheKey};const sel=pw$(cfg.sheet),wanted=cfg.defaultSheet;
 sel.innerHTML=wb.SheetNames.map(n=>`<option value="${pwEscape(n)}">${pwEscape(n)}</option>`).join('');
 if(wb.SheetNames.includes(wanted))sel.value=wanted;
 pw$(cfg.meta).textContent=`${file.name} · ${(file.size/1048576).toFixed(1)} MB · ${wb.SheetNames.length} sheet terbaca. Pilih sheet yang akan diimport.`;
}
function pwSheetRows(module){const cfg=pwModCfg[module],book=pwBooks[module];if(!book)throw new Error('Pilih file terlebih dahulu.');const name=pw$(cfg.sheet).value,ws=book.wb.Sheets[name];if(!ws)throw new Error('Sheet tidak ditemukan.');return {name,rows:XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:false})};}


const pwRkpKeteranganOptions=[
 'BTG AB2','NAIK BTG AB2','TURUN R7 BTG AB2','TURUN OT2','OT2',
 'BTG AB3','NAIK BTG AB3','TURUN R7 BTG AB3','TURUN R7 BTG','TURUN OT3','OT3'
];
function pwRkpDivisiFromKeterangan(value){
 const k=String(value??'').trim().toUpperCase().replace(/\s+/g,' ');
 const ab2=['BTG AB2','NAIK BTG AB2','TURUN R7 BTG AB2','TURUN OT2','OT2'];
 const ab3=['BTG AB3','NAIK BTG AB3','TURUN R7 BTG AB3','TURUN R7 BTG','TURUN OT3','OT3'];
 return ab2.includes(k)?'AB2':ab3.includes(k)?'AB3':'';
}
function pwRkpDepoShort(value){
 const d=String(value??'').trim().toUpperCase();
 if(d==='2612-CLC'||d.startsWith('2612-CLC-'))return 'CLP';
 if(d==='2613-PWK'||d.startsWith('2613-PWK-'))return 'PWK';
 return String(value??'').trim();
}
function pwRkpLookupManualFields(customerCode,keterangan){
 const code=pwCustomerCode(customerCode);
 const divisi=pwRkpDivisiFromKeterangan(keterangan);
 if(!code)return {found:false,customer_label:'',kecamatan:'',divisi,depo:''};
 let c={};
 try{c=val(`SELECT customer_code,customer_label,kecamatan FROM customers WHERE trim(customer_code)=? LIMIT 1`,[code])||{};}catch(_){}
 let a={};
 try{
  if(divisi){
   a=val(`SELECT depo,divisi,hp,assignment_id,customer_label,kecamatan FROM assignments
    WHERE trim(customer_code)=? AND upper(trim(divisi))=upper(trim(?))
    ORDER BY CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END,assignment_id
    LIMIT 1`,[code,divisi])||{};
  }
  if(!a.depo){
   a=val(`SELECT depo,divisi,hp,assignment_id,customer_label,kecamatan FROM assignments
    WHERE trim(customer_code)=?
    ORDER BY CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END,assignment_id
    LIMIT 1`,[code])||a||{};
  }
 }catch(_){}
 const customerLabel=pwCustomerDisplayName(c.customer_label||'',code)||pwCustomerDisplayName(a.customer_label||'',code);
 return {
  found:Boolean(c.customer_code||a.customer_code),
  customer_label:customerLabel,
  kecamatan:String(c.kecamatan||a.kecamatan||'').trim(),
  divisi,
  depo:pwRkpDepoShort(a.depo||''),
  depo_full:String(a.depo||'').trim()
 };
}


function pwRkpIsTurunR7Bintang(keterangan){
 const k=String(keterangan??'').trim().toUpperCase().replace(/\s+/g,' ');
 return k==='TURUN R7 BTG AB2'||k==='TURUN R7 BTG AB3';
}
function pwRkpResolveBintangR7(customerCode,keterangan,customerInfo){
 const k=String(keterangan??'').trim().toUpperCase().replace(/\s+/g,' ');
 const divisi=k==='TURUN R7 BTG AB2'?'AB2':k==='TURUN R7 BTG AB3'?'AB3':'';
 if(!divisi)return {special:false,da:'',rute:'',pekan:'',daFound:false,weekFound:false};
 const depoShort=customerInfo?.depo||'';
 const candidates=rows(`SELECT da_code,depo,area,nama_da,team,divisi
  FROM sales
  WHERE upper(trim(divisi))=upper(trim(?))
   AND instr(' '||replace(upper(trim(team)),'-',' ')||' ',' BINTANG ')>0
  ORDER BY COALESCE(display_order,rowid),rowid`,[divisi]);
 const bintang=candidates.find(s=>depoShort&&pwRkpDepoShort(s.depo)===depoShort);
 if(!bintang){
  return {special:true,divisi,depo:depoShort,da:'',rute:'7',pekan:'',daFound:false,weekFound:false,
   message:`Tidak ditemukan DA Bintang ${divisi} untuk Depo ${depoShort||'customer ini'} di Master Sales.`};
 }
 const code=pwCustomerCode(customerCode),da=pwDaCode(bintang.da_code);
 let assignment={};
 try{
  assignment=val(`SELECT minggu,hp,depo,divisi,da_code FROM assignments
   WHERE trim(customer_code)=? AND upper(trim(da_code))=upper(trim(?))
    AND upper(trim(divisi))=upper(trim(?)) AND trim(COALESCE(minggu,''))<>''
   ORDER BY CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER)=7 THEN 0 ELSE 1 END,assignment_id
   LIMIT 1`,[code,da,divisi])||{};
 }catch(_){}
 const week=String(assignment.minggu||'').trim();
 return {
  special:true,divisi,depo:depoShort,da,rute:'7',pekan:week,
  daFound:Boolean(da),weekFound:Boolean(week),sales:bintang,assignment,
  message:!week?`DA Bintang ${da} ditemukan untuk Depo ${depoShort}, tetapi pekan customer tidak ditemukan pada assignment DA tersebut.`:''
 };
}
function pwRkpManualDerived(customerCode,keterangan){
 const customer=pwRkpLookupManualFields(customerCode,keterangan);
 const bintang=pwRkpResolveBintangR7(customerCode,keterangan,customer);
 return {customer,bintang};
}

function pwRkpSalesLookup(daCode){
 const code=pwDaCode(daCode);
 if(!db||!code)return {};
 try{return val(`SELECT da_code,area,nama_da,team,divisi,depo FROM sales WHERE upper(trim(da_code))=upper(trim(?)) ORDER BY COALESCE(display_order,rowid),rowid LIMIT 1`,[code])||{};}
 catch(_){return {};}
}
function pwRkpFlagTeam(team,divisi){
 const raw=String(team??'').trim(),clean=raw.toUpperCase().replace(/^\s*\d+\s*[-–]\s*/,'').replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
 const d=String(divisi||'').toUpperCase().replace(/\s+/g,' ').trim();
 const dm=(clean.match(/AB\s*([234])/i)||d.match(/AB\s*([234])/i)||[])[1];
 if(/\bOT\b/.test(clean)&&dm)return 'OT'+dm;
 if(/\bBINTANG\b/.test(clean)&&dm)return 'BTG AB'+dm;
 return raw;
}
function pwRkpDaLabel(sales,daCode){
 const code=pwDaCode(daCode),area=String(sales?.area||'').trim(),name=String(sales?.nama_da||'').trim();
 if(!code)return '';
 if(!name)return area?code+'-'+area:code;
 const up=name.toUpperCase(),uc=code.toUpperCase(),ua=area.toUpperCase();
 if(up===uc||up.startsWith(uc+'-')||up.startsWith(uc+' '))return name;
 if(area&&up.startsWith(ua+'-'))return code+'-'+name;
 return [code,area,name].filter(Boolean).join('-');
}
function pwRkpDayName(route){
 const days={1:'Senin',2:'Selasa',3:'Rabu',4:'Kamis',5:'Jumat',6:'Sabtu',7:'Minggu'};
 const n=Number.parseInt(String(route??'').trim(),10);
 return days[n]||'';
}
function pwRkpWeekLabel(week){
 const s=String(week??'').trim().toUpperCase().replace(/\s+/g,'').replace(/[–—]/g,'-');
 if(!s)return '';
 const parts=s.split('-').filter(Boolean).map(x=>x.replace(/^P/,''));
 if(!parts.length||parts.some(x=>!/^[1-4]$/.test(x)))return '';
 return parts.map(x=>'P'+x).join('-');
}
function pwRkpBuildRecord(input,rowNo){
 const no=String(input.no??'').trim();
 const codeRaw=String(input.customer_code??'').trim();
 const customerCode=pwCleanCode(codeRaw);
 const customerName=String(input.customer_label??'').trim();
 const kecamatan=String(input.kecamatan??'').trim();
 const keterangan=String(input.keterangan??'').trim();
 const divisi=String(input.divisi??'').trim();
 const depo=String(input.depo??'').trim();
 const alasan=String(input.alasan??'').trim();
 const daRaw=String(input.da??'').trim();
 const daCode=pwDaCode(daRaw);
 const route=String(input.rute??'').trim();
 const week=String(input.pekan??'').trim();
 const sales=pwRkpSalesLookup(daCode);
 const flagTeam=pwRkpFlagTeam(sales.team||'',divisi||sales.divisi||'');
 const daLabel=pwRkpDaLabel(sales,daCode);
 const day=pwRkpDayName(route);
 const weekLabel=pwRkpWeekLabel(week);
 const raw={
  'A · No':no,
  'B · Kd Customer':codeRaw,
  'C · Nama Customer':customerName,
  'D · Kecamatan':kecamatan,
  'E · Keterangan':keterangan,
  'F · Divisi':divisi,
  'G · Depo':depo,
  'H · Alasan':alasan,
  'I · DA':daRaw,
  'J · RUTE':route,
  'K · PEKAN':week,
  'L · FLAG TIM':flagTeam,
  'M · KODE DA':daLabel,
  'N · HARI KUNJUNG AB2':day,
  'O · PEKAN KUNJUNG AB2':weekLabel,
  'P · KETERANGAN':keterangan,
  'Status Lookup Master Sales':sales.da_code?'Ditemukan':'Tidak ditemukan'
 };
 return {
  module:'naikturun',source_row:rowNo??null,customer_code:customerCode,
  customer_label:customerName,customer_tobe_code:'',customer_tobe_label:'',
  divisi,depo,team:String(sales.team||''),kecamatan,
  da_asis:daCode,da_tobe:daCode,rute_tobe:route,pekan_tobe:week,
  reason:alasan,status:keterangan,raw_json:JSON.stringify(raw)
 };
}

function pwNextRkpNo(){
 let maxNo=0;
 const stored=rows("SELECT raw_json FROM pw_records WHERE module='naikturun'");
 for(const item of stored){
  try{
   const raw=JSON.parse(item.raw_json||'{}');
   const n=Number(raw['A · No']??raw['No']??0);
   if(Number.isFinite(n)&&n>maxNo)maxNo=n;
  }catch(_){}
 }
 return String(maxNo+1);
}
function pwExistingRkpNo(record){
 if(!record)return '';
 try{
  const raw=JSON.parse(record.raw_json||'{}');
  const n=String(raw['A · No']??raw['No']??'').trim();
  return n;
 }catch(_){return ''}
}

function pwRkpRecordFromStored(record){
 let raw={};try{raw=JSON.parse(record.raw_json||'{}')}catch(_){}
 const get=(letter,label,fallback='')=>raw[`${letter} · ${label}`]??raw[label]??fallback;
 return pwRkpBuildRecord({
  no:get('A','No',''),
  customer_code:get('B','Kd Customer',record.customer_code||''),
  customer_label:get('C','Nama Customer',record.customer_label||''),
  kecamatan:get('D','Kecamatan',record.kecamatan||''),
  keterangan:get('E','Keterangan',record.status||''),
  divisi:get('F','Divisi',record.divisi||''),
  depo:get('G','Depo',record.depo||''),
  alasan:get('H','Alasan',record.reason||''),
  da:get('I','DA',record.da_tobe||record.da_asis||''),
  rute:get('J','RUTE',record.rute_tobe||''),
  pekan:get('K','PEKAN',record.pekan_tobe||'')
 },record.source_row??null);
}

function pwParseRecord(module,row,headers,rowNo){
 let raw={};headers.forEach((h,i)=>{const label=String(h||'').trim()||('Kolom '+(i+1));const key=module==='usulan'?`${pwExcelColName(i)} · ${label}`:label;raw[key]=row[i]??''});
 let o={module,source_row:rowNo,customer_code:'',customer_label:'',customer_tobe_code:'',customer_tobe_label:'',divisi:'',depo:'',team:'',kecamatan:'',da_asis:'',da_tobe:'',rute_tobe:'',pekan_tobe:'',reason:'',status:'',raw_json:JSON.stringify(raw)};
 if(module==='usulan'){
  // Template unduhan berisi 6 kolom manual; header-based mapping juga tetap menerima template lama A:P.
  const sourceCode=pwGet(row,headers,['Kd Customer','Kode Customer','Customer']);
  const code=pwCustomerCode(sourceCode);
  const kdDaInput=pwGet(row,headers,['Kd DA','Kode DA','DA Tobe']);
  const divisiInput=pwGet(row,headers,['Divisi']);
  const reason=pwGet(row,headers,['Keterangan']);
  const acc=pwGet(row,headers,['ACC']);
  const dataNote=pwGet(row,headers,['Keterangan data']);
  const lookup=pwUsulanLookup(code,divisiInput),c=lookup.customer||{},a=lookup.assignment||{};
  const codeDb=String(c.customer_code||a.customer_code||pwGet(row,headers,['KODE COST'])||sourceCode).trim();
  const nameDb=pwCustomerDisplayName(c.customer_label||a.customer_label||pwGet(row,headers,['NAMA COST']),codeDb);
  const addressDb=String(c.alamat||a.alamat||pwGet(row,headers,['ALAMAT'])).trim();
  const kecDb=String(c.kecamatan||a.kecamatan||pwGet(row,headers,['KEC'])).trim();
  const kelDb=String(c.kelurahan||a.kelurahan||pwGet(row,headers,['KEL'])).trim();
  const daDb=a.da_code?pwDaNameLabel(a):pwGet(row,headers,['DA']);
  const daTobe=kdDaInput||pwGet(row,headers,['DA Tobe']);
  const lookupKey=(divisiInput+sourceCode).trim();
  const simulReason=([reason,daTobe].filter(Boolean).join(' ')).trim();
  const routeStatus=lookup.active?'Aktif':'Rute 7';
  o.customer_code=code;
  o.customer_label=nameDb;
  o.divisi=divisiInput;
  o.depo=String(a.depo||'').trim();
  o.kecamatan=kecDb;
  o.da_asis=pwDaCode(daDb);
  o.da_tobe=pwDaCode(daTobe);
  o.reason=reason;
  o.status=acc;
  // Simpan kembali ke struktur internal 16 kolom A:P, meskipun file sumber hanya meminta 6 kolom manual.
  raw={
   'A · Kunci Lookup':lookupKey,
   'B · Kd Customer':sourceCode,
   'C · Kd DA':kdDaInput,
   'D · Divisi':divisiInput,
   'E · KODE COST':codeDb,
   'F · NAMA COST':nameDb,
   'G · ALAMAT':addressDb,
   'H · KEC':kecDb,
   'I · KEL':kelDb,
   'J · DA':daDb,
   'K · DA Tobe':daTobe,
   'L · Keterangan':reason,
   'M · ACC':acc,
   'N · Keterangan di simulasi':simulReason,
   'O · Keterangan data':dataNote,
   'P · Status Rute':routeStatus,
   'Status Lookup Database':c.customer_code||a.customer_code?'Ditemukan':'Tidak ditemukan'
  };
  o.raw_json=JSON.stringify(raw);
 }else if(module==='naikturun'){
  // Only yellow columns A-K are accepted from the workbook; red columns L-P are generated here.
  const rkp=pwRkpBuildRecord({
   no:pwGet(row,headers,['No']),
   customer_code:pwGet(row,headers,['Kd Customer','Kode Customer','Customer']),
   customer_label:pwGet(row,headers,['Nama Customer','Nama Cost']),
   kecamatan:pwGet(row,headers,['Kecamatan']),
   keterangan:pwGet(row,headers,['Keterangan']),
   divisi:pwGet(row,headers,['Divisi']),
   depo:pwGet(row,headers,['Depo']),
   alasan:pwGet(row,headers,['Alasan']),
   da:pwGet(row,headers,['DA']),
   rute:pwGet(row,headers,['RUTE']),
   pekan:pwGet(row,headers,['PEKAN'])
  },rowNo);
  Object.assign(o,rkp);
 }else if(module==='gabung'){
  // Lima kolom manual mengikuti template Gabung terbaru; F-H dibuat otomatis.
  const site=pwGet(row,headers,['Kd Site','Kode Site']);
  const asis=pwGet(row,headers,['Kd Cust','Customer ASIS']);
  const daAsis=pwGet(row,headers,['DA Asis','DA ASIS']);
  const tobe=pwGet(row,headers,['Kd Cust Tobe','Kode Customer Tobe','Cust Tobe Code']);
  const daTobe=pwGet(row,headers,['DA Tobe','DA TOBE']);
  o.customer_code=pwCustomerCode(asis);
  o.customer_tobe_code=pwCustomerCode(tobe);
  o.depo=site;
  o.da_asis=pwDaCode(daAsis);
  o.da_tobe=pwDaCode(daTobe);
  o.customer_tobe_label=pwGabungCustomerName(o.customer_tobe_code);
  o.reason='GABUNG DL ke '+o.customer_tobe_code+(o.customer_tobe_label?'-'+o.customer_tobe_label:'');
  o.status=o.customer_tobe_code;
  raw={
   'A · Kd Site':site,
   'B · Kd Cust':asis,
   'C · DA Asis':daAsis,
   'D · Kd Cust Tobe':tobe,
   'E · DA Tobe':daTobe,
   'F · Keterangan':o.reason,
   'G · Kd Cust asis':asis,
   'H · Nama Cust Tobe':o.customer_tobe_label,
   'Status Lookup Nama Tobe':o.customer_tobe_label?'Ditemukan':'Tidak ditemukan'
  };
  o.raw_json=JSON.stringify(raw);
 }
 return o;
}

function pwRecordKeyWhere(module){
 if(module==='gabung')return `module='gabung' AND COALESCE(depo,\'\')=? AND customer_code=? AND COALESCE(da_asis,'')=? AND COALESCE(customer_tobe_code,'')=? AND COALESCE(da_tobe,'')=?`;
 return `module=? AND customer_code=? AND COALESCE(da_tobe,'')=? AND upper(trim(COALESCE(divisi,'')))=upper(trim(?))`;
}
function pwRecordKeyArgs(module,o){
 return module==='gabung'?[o.depo||'',o.customer_code||'',o.da_asis||'',o.customer_tobe_code||'',o.da_tobe||'']:[module,o.customer_code||'',o.da_tobe||'',o.divisi||''];
}
function pwRecordValues(module,o,uploadId){
 return [uploadId??null,o.source_row??null,o.customer_code||'',o.customer_label||'',o.customer_tobe_code||'',o.customer_tobe_label||'',o.divisi||'',o.depo||'',o.team||'',o.kecamatan||'',o.da_asis||'',o.da_tobe||'',o.rute_tobe||'',o.pekan_tobe||'',o.reason||'',o.status||'',o.raw_json||'{}'];
}
function pwUpsertRecord(module,o,uploadId){
 const where=pwRecordKeyWhere(module),args=pwRecordKeyArgs(module,o);
 const found=val(`SELECT id FROM pw_records WHERE ${where} ORDER BY id LIMIT 1`,args);
 const v=pwRecordValues(module,o,uploadId);
 if(found&&found.id){
  db.run(`UPDATE pw_records SET upload_id=?,source_row=?,customer_code=?,customer_label=?,customer_tobe_code=?,customer_tobe_label=?,divisi=?,depo=?,team=?,kecamatan=?,da_asis=?,da_tobe=?,rute_tobe=?,pekan_tobe=?,reason=?,status=?,raw_json=? WHERE id=?`,[...v,found.id]);
  // Remove any older duplicate records with the same natural key.
  db.run(`DELETE FROM pw_records WHERE ${where} AND id<>?`,[...args,found.id]);
  return 'update';
 }
 db.run(`INSERT INTO pw_records(module,upload_id,source_row,customer_code,customer_label,customer_tobe_code,customer_tobe_label,divisi,depo,team,kecamatan,da_asis,da_tobe,rute_tobe,pekan_tobe,reason,status,raw_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
 [module,...v]);
 return 'insert';
}
function pwUpdateRecordById(id,o){
 const v=pwRecordValues(o.module,o,null);
 db.run(`UPDATE pw_records SET upload_id=?,source_row=?,customer_code=?,customer_label=?,customer_tobe_code=?,customer_tobe_label=?,divisi=?,depo=?,team=?,kecamatan=?,da_asis=?,da_tobe=?,rute_tobe=?,pekan_tobe=?,reason=?,status=?,raw_json=? WHERE id=?`,[...v,id]);
 const where=pwRecordKeyWhere(o.module),args=pwRecordKeyArgs(o.module,o);
 db.run(`DELETE FROM pw_records WHERE ${where} AND id<>?`,[...args,id]);
}

const pwUsulanReasonOptions=[
 'Tutup Permanen','Bangkrut','Alih Usaha','Toko Kecewa',
 'Tidak Potensi','Tidak Potensi Satu Divisi','Fiktif','Blacklist','LTT'
];
function pwDialogEscape(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function pwDialogDAs(){
 if(!db)return [];
 try{return rows(`SELECT da_code,nama_da FROM sales WHERE trim(COALESCE(da_code,''))<>'' ORDER BY COALESCE(display_order,rowid),rowid`);}
 catch(_){return [];}
}
function pwResolveUsulanDivisi(daValue){
 const raw=String(daValue??'').trim();
 if(!raw)return '';
 const norm=raw.toUpperCase().replace(/\s+/g,' ');
 const known=['AB2','AB3','AB4','AB23','SPC BB','HGT'];
 if(known.includes(norm))return norm;
 try{
  const hit=val(`SELECT divisi FROM sales WHERE upper(trim(da_code))=upper(trim(?)) AND trim(COALESCE(divisi,''))<>'' ORDER BY COALESCE(display_order,rowid),rowid LIMIT 1`,[raw]);
  return String(hit?.divisi||'').trim();
 }catch(_){return ''}
}
function pwDialogDAListHtml(){
 const seen=new Set(),list=pwDialogDAs().filter(x=>{const k=String(x.da_code||'').trim();if(!k||seen.has(k))return false;seen.add(k);return true;});
 return list.map(x=>`<option value="${pwDialogEscape(x.da_code)}" label="${pwDialogEscape([x.da_code,x.nama_da].filter(Boolean).join(' — '))}"></option>`).join('');
}
function pwDialogField(field,value){
 const val=pwDialogEscape(value??''),required=field.required?' required':'',placeholder=field.placeholder?` placeholder="${pwDialogEscape(field.placeholder)}"`:'';
 let input='';
 if(field.type==='select'){
  input=`<select name="${field.name}"${required}>${field.options.map(x=>`<option value="${pwDialogEscape(x)}" ${String(value??'')===x?'selected':''}>${pwDialogEscape(x)}</option>`).join('')}</select>`;
 }else{
  let list='';
  if(field.type==='da')list=' list="pwEditorDAList" autocomplete="off"';
  if(field.type==='reason')list=' list="pwEditorReasonList" autocomplete="off"';
  input=`<input type="${field.inputType||'text'}" name="${field.name}" value="${val}"${required}${placeholder}${list}${field.readOnly?' readonly':''}>`;
 }
 const help=field.help?`<small>${pwDialogEscape(field.help)}</small>`:'';
 return `<div class="pw-editor-field ${field.full?'full':''}"><label>${pwDialogEscape(field.label)}${field.required?' <span class="pw-editor-required">*</span>':''}${input}${help}</label></div>`;
}
function pwDialogFields(module,x){
 if(module==='usulan'){
  let raw={};try{raw=JSON.parse(x.raw_json||'{}')}catch(_){}
  return [
   {name:'customer_code',label:'Kd Customer',required:true,placeholder:'Contoh: 22000896'},
   {name:'da_tobe',label:'Kd DA / DA TOBE',type:'da',required:true,help:'Pilih DA aktif dari Master Sales atau ketik kode DA lain.'},
   {name:'divisi',label:'Divisi TOBE (otomatis)',required:true,readOnly:true,placeholder:'Terisi otomatis dari Kd DA / Master Sales',help:'Otomatis mengikuti Divisi jika kamu mengetik AB2/SPC BB, atau mengikuti Divisi pada Master Sales jika memasukkan kode DA.'},
   {name:'reason',label:'Keterangan',type:'reason',required:true,help:'Pilih keterangan umum atau ketik keterangan lain.'},
   {name:'status',label:'ACC',type:'select',options:['','Sudah','Belum']},
   {name:'dataNote',label:'Keterangan data',type:'select',full:true,required:true,options:['','Survey STE','Usulan Penjualan','Surat Kawil']}
  ].map(f=>pwDialogField(f,f.name==='dataNote'?(raw['O · Keterangan data']||''):f.name==='divisi'?(pwResolveUsulanDivisi(x.da_tobe)||x.divisi||''):x[f.name]||'')).join('');
 }
 if(module==='naikturun'){
  let raw={};try{raw=JSON.parse(x.raw_json||'{}')}catch(_){}
  const get=(letter,label,fallback='')=>raw[`${letter} · ${label}`]??raw[label]??fallback;
  const initialCode=get('B','Kd Customer',x.customer_code||'');
  const initialKeterangan=get('E','Keterangan',x.status||'');
  const derived=pwRkpManualDerived(initialCode,initialKeterangan);
  const auto=derived.customer,special=derived.bintang;
  return [
   {name:'customer_code',label:'Kd Customer',required:true,placeholder:'Contoh: 22461421'},
   {name:'customer_label',label:'Nama Customer (otomatis)',readOnly:true,placeholder:'Lookup dari Data Customer'},
   {name:'kecamatan',label:'Kecamatan (otomatis)',readOnly:true,placeholder:'Lookup dari Data Customer'},
   {name:'keterangan',label:'Keterangan',type:'select',required:true,options:['',...pwRkpKeteranganOptions]},
   {name:'divisi',label:'Divisi (otomatis)',required:true,readOnly:true,placeholder:'Mengikuti Keterangan'},
   {name:'depo',label:'Depo (otomatis)',readOnly:true,placeholder:'Lookup Depo customer'},
   {name:'alasan',label:'Alasan',full:true,placeholder:'Alasan naik/turun toko'},
   {name:'da',label:special.special?'DA Bintang (otomatis)':'DA',type:'da',readOnly:special.special,required:true,help:special.special?'Dicari dari Master Sales sesuai Divisi Bintang dan Depo customer.': 'Pilih DA dari Master Sales atau ketik kode DA manual.'},
   {name:'rute',label:special.special?'RUTE (otomatis)':'RUTE',inputType:'number',readOnly:special.special,required:true,placeholder:'1–7'},
   special.special
    ?{name:'pekan',label:'PEKAN (otomatis dari DA Bintang)',readOnly:true,required:true,placeholder:'Lookup pekan customer pada DA Bintang'}
    :{name:'pekan',label:'PEKAN',type:'select',required:true,options:['','1-3','2-4','1-2-3-4']}
  ].map(f=>pwDialogField(f,({
   customer_code:initialCode,customer_label:auto.customer_label,kecamatan:auto.kecamatan,
   keterangan:initialKeterangan,divisi:auto.divisi,depo:auto.depo,
   alasan:get('H','Alasan',x.reason||''),
   da:special.special?special.da:get('I','DA',x.da_tobe||x.da_asis||''),
   rute:special.special?'7':get('J','RUTE',x.rute_tobe||''),
   pekan:special.special?special.pekan:get('K','PEKAN',x.pekan_tobe||'')
  })[f.name])).join('');
 }
 return [
  {name:'depo',label:'Kd Site',required:true,placeholder:'Contoh: 222612'},
  {name:'customer_code',label:'Kd Cust / Customer ASIS',required:true,placeholder:'Contoh: 22445920'},
  {name:'da_asis',label:'DA Asis',type:'da',required:true,help:'Pilih DA aktif dari Master Sales atau ketik kode DA lain.'},
  {name:'customer_tobe_code',label:'Kd Cust Tobe',required:true,placeholder:'Contoh: 22462295'},
  {name:'da_tobe',label:'DA Tobe',type:'da',required:true,help:'Pilih DA aktif dari Master Sales atau ketik kode DA lain.'}
 ].map(f=>pwDialogField(f,x[f.name]||'')).join('');
}
function pwBuildManualRecord(module,values,existing){
 const x=existing||{};
 const o={module,source_row:null,customer_code:'',customer_label:'',customer_tobe_code:'',customer_tobe_label:'',divisi:'',depo:'',team:'',kecamatan:'',da_asis:'',da_tobe:'',rute_tobe:'',pekan_tobe:'',reason:'',status:'',raw_json:'{}'};
 if(module==='usulan'){
  const code=String(values.customer_code||'').trim(),da=String(values.da_tobe||'').trim(),div=pwResolveUsulanDivisi(da),reason=String(values.reason||'').trim(),acc=String(values.status||'').trim(),note=String(values.dataNote||'').trim();
  o.customer_code=pwCustomerCode(code);o.da_tobe=pwDaCode(da);o.divisi=div;o.reason=reason;o.status=acc;
  const lookup=pwUsulanLookup(o.customer_code,div),c=lookup.customer||{},a=lookup.assignment||{};
  o.customer_label=pwCustomerDisplayName(c.customer_label||a.customer_label,o.customer_code);
  o.depo=a.depo||'';o.kecamatan=c.kecamatan||a.kecamatan||'';o.da_asis=pwDaCode(a.da_code||'');
  o.raw_json=JSON.stringify({
   'A · Kunci Lookup':div+code,'B · Kd Customer':code,'C · Kd DA':da,'D · Divisi':div,
   'E · KODE COST':c.customer_code||a.customer_code||'','F · NAMA COST':o.customer_label,
   'G · ALAMAT':c.alamat||a.alamat||'','H · KEC':o.kecamatan,'I · KEL':c.kelurahan||a.kelurahan||'',
   'J · DA':pwDaNameLabel(a),'K · DA Tobe':da,'L · Keterangan':reason,'M · ACC':acc,
   'N · Keterangan di simulasi':[reason,da].filter(Boolean).join(' '),'O · Keterangan data':note,
   'P · Status Rute':lookup.active?'Aktif':'Rute 7',
   'Status Lookup Database':c.customer_code||a.customer_code?'Ditemukan':'Tidak ditemukan'
  });
  if(!o.customer_code||!da||!reason)throw new Error('Kd Customer, Kd DA, dan Keterangan wajib diisi.');
  if(!div)throw new Error(`Divisi TOBE tidak dapat ditentukan dari kode DA "${da}". Pastikan kode DA tersedia di Master Sales, atau isi langsung kode Divisi seperti AB2 atau SPC BB pada kolom Kd DA.`);
 }else if(module==='naikturun'){
  const seq=(existing&&pwExistingRkpNo(existing))||pwNextRkpNo();
  const derived=pwRkpManualDerived(values.customer_code,values.keterangan);
  const auto=derived.customer,special=derived.bintang;
  if(!auto.found)throw new Error(`Kode customer "${pwCustomerCode(values.customer_code)}" tidak ditemukan di Data Customer. Periksa kembali kode customer.`);
  if(!auto.divisi)throw new Error('Pilih Keterangan untuk menentukan Divisi otomatis.');
  if(!auto.depo)throw new Error('Depo customer tidak ditemukan pada data penugasan.');
  if(special.special&&!special.daFound)throw new Error(special.message||'DA Bintang sesuai Depo tidak ditemukan di Master Sales.');
  if(special.special&&!special.weekFound)throw new Error(special.message||'Pekan customer pada DA Bintang tidak ditemukan.');
  const rkp=pwRkpBuildRecord({
   no:seq,customer_code:values.customer_code,customer_label:auto.customer_label,kecamatan:auto.kecamatan,
   keterangan:values.keterangan,divisi:auto.divisi,depo:auto.depo,alasan:values.alasan,
   da:special.special?special.da:values.da,
   rute:special.special?'7':values.rute,
   pekan:special.special?special.pekan:values.pekan
  },null);
  Object.assign(o,rkp);
  if(!o.customer_code||!o.divisi||!o.da_tobe||!o.rute_tobe||!o.pekan_tobe)throw new Error('Kd Customer, Keterangan, DA, RUTE, dan PEKAN wajib diisi.');
 }else{
  const site=String(values.depo||'').trim(),code=String(values.customer_code||'').trim(),da=String(values.da_asis||'').trim();
  const tobe=String(values.customer_tobe_code||'').trim(),daT=String(values.da_tobe||'').trim();
  o.depo=site;o.customer_code=pwCustomerCode(code);o.da_asis=pwDaCode(da);
  o.customer_tobe_code=pwCustomerCode(tobe);o.da_tobe=pwDaCode(daT);
  o.customer_tobe_label=pwGabungCustomerName(o.customer_tobe_code);
  o.reason='GABUNG DL ke '+o.customer_tobe_code+(o.customer_tobe_label?'-'+o.customer_tobe_label:'');
  o.status=o.customer_tobe_code;
  o.raw_json=JSON.stringify({
   'A · Kd Site':site,'B · Kd Cust':code,'C · DA Asis':da,'D · Kd Cust Tobe':tobe,
   'E · DA Tobe':daT,'F · Keterangan':o.reason,'G · Kd Cust asis':code,
   'H · Nama Cust Tobe':o.customer_tobe_label,'Status Lookup Nama Tobe':o.customer_tobe_label?'Ditemukan':'Tidak ditemukan'
  });
  if(!site||!o.customer_code||!da||!o.customer_tobe_code||!daT)throw new Error('Kelima kolom input Gabung wajib diisi.');
 }
 return o;
}
function pwEnsureRecordDialog(){
 let modal=pw$('pwRecordEditorModal');if(modal)return modal;
 modal=document.createElement('div');modal.id='pwRecordEditorModal';modal.className='pw-raw-modal pw-editor-modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
 modal.innerHTML=`<div class="pw-raw-box">
  <div class="pw-raw-head"><div><b id="pwRecordEditorTitle">Tambah Data</b><div class="pw-muted" id="pwRecordEditorSub"></div></div><button type="button" id="pwRecordEditorClose">Tutup</button></div>
  <form id="pwRecordEditorForm">
   <div class="pw-raw-body"><div class="pw-editor-grid" id="pwRecordEditorFields"></div>
    <datalist id="pwEditorDAList">${pwDialogDAListHtml()}</datalist>
    <datalist id="pwEditorReasonList">${pwUsulanReasonOptions.map(v=>`<option value="${pwDialogEscape(v)}"></option>`).join('')}</datalist>
    <div class="pw-editor-footnote" id="pwRecordEditorFootnote"></div>
    <div class="pw-editor-error" id="pwRecordEditorError" role="alert"></div>
   </div>
   <div class="pw-editor-actions"><button type="button" id="pwRecordEditorCancel">Batal</button><button type="submit" class="primary" id="pwRecordEditorSave">Simpan Data</button></div>
  </form>
 </div>`;
 document.body.appendChild(modal);
 const close=()=>modal.classList.remove('show');
 modal.addEventListener('click',e=>{if(e.target===modal)close()});
 modal.querySelector('#pwRecordEditorClose').addEventListener('click',close);
 modal.querySelector('#pwRecordEditorCancel').addEventListener('click',close);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('show'))close()});
 modal.querySelector('#pwRecordEditorForm').addEventListener('submit',e=>{
  e.preventDefault();
  const module=modal.dataset.module,id=Number(modal.dataset.recordId)||null;
  const values=Object.fromEntries(new FormData(e.currentTarget).entries());
  const error=modal.querySelector('#pwRecordEditorError');error.textContent='';
  try{
   pwRequireDB();
   const old=id?val('SELECT * FROM pw_records WHERE id=? AND module=?',[id,module]):null;
   if(id&&!old)throw new Error('Data yang akan diedit tidak ditemukan.');
   const record=pwBuildManualRecord(module,values,old);
   if(id)pwUpdateRecordById(id,record);else{
    const act=pwUpsertRecord(module,record,null);
    modal.dataset.saveAction=act;
   }
   const action=modal.dataset.saveAction|| (id?'update':'insert');
   close();
   persist().then(()=>{pwRefreshAll();toast(action==='update'?'Data berhasil diperbarui.':'Data berhasil disimpan.')});
  }catch(err){error.textContent=err.message||String(err)}
 });
 return modal;
}
function pwOpenManualDialog(module,id){
 try{
  pwRequireDB();
  const existing=id?val('SELECT * FROM pw_records WHERE id=? AND module=?',[id,module]):null;
  if(id&&!existing)throw new Error('Data tidak ditemukan.');
  const modal=pwEnsureRecordDialog(),form=modal.querySelector('#pwRecordEditorForm');
  const title={usulan:'Usulan',naikturun:'RKP Naik Turun',gabung:'Gabung Langganan'}[module]||'Data';
  modal.dataset.module=module;modal.dataset.recordId=id||'';modal.dataset.saveAction='';
  modal.querySelector('#pwRecordEditorTitle').textContent=(id?'Edit ':'Tambah ')+title;
  modal.querySelector('#pwRecordEditorSub').textContent='Isi seluruh kolom pada jendela ini, lalu simpan.';
  modal.querySelector('#pwRecordEditorFields').innerHTML=pwDialogFields(module,existing||{});
  if(module==='usulan'){
   const daInput=modal.querySelector('[name="da_tobe"]'),divInput=modal.querySelector('[name="divisi"]');
   const syncDivision=()=>{if(divInput)divInput.value=pwResolveUsulanDivisi(daInput?.value||'');};
   daInput?.addEventListener('input',syncDivision);daInput?.addEventListener('change',syncDivision);syncDivision();
  }else if(module==='naikturun'){
   const codeInput=modal.querySelector('[name="customer_code"]');
   const reasonInput=modal.querySelector('[name="keterangan"]');
   const nameInput=modal.querySelector('[name="customer_label"]');
   const kecInput=modal.querySelector('[name="kecamatan"]');
   const divInput=modal.querySelector('[name="divisi"]');
   const depoInput=modal.querySelector('[name="depo"]');
   const daInput=modal.querySelector('[name="da"]');
   const routeInput=modal.querySelector('[name="rute"]');
   const daField=daInput?.closest('.pw-editor-field');
   const routeField=routeInput?.closest('.pw-editor-field');
   const weekField=modal.querySelector('[name="pekan"]')?.closest('.pw-editor-field');
   let manualDA=daInput?.value||'';
   let manualRoute=routeInput?.value||'';
   const initialWeek=modal.querySelector('[name="pekan"]');
   let manualWeek=initialWeek?.value||'';
   let currentSpecial=pwRkpIsTurunR7Bintang(reasonInput?.value||'');
   if(currentSpecial){manualDA='';manualRoute='';manualWeek='';}
   const setLabel=(field,text)=>{
    const label=field?.querySelector('label');
    if(label&&label.firstChild)label.firstChild.textContent=text;
   };
   const buildWeekControl=(special,value)=>{
    const old=modal.querySelector('[name="pekan"]');
    if(!old)return;
    const isInput=old.tagName==='INPUT';
    if(special&&isInput){
     old.value=value||'';
     old.readOnly=true;
     old.placeholder='Pekan dari assignment customer pada DA Bintang';
     return;
    }
    if(!special&&!isInput){
     old.value=['1-3','2-4','1-2-3-4'].includes(manualWeek)?manualWeek:'';
     return;
    }
    const ctl=document.createElement(special?'input':'select');
    ctl.name='pekan';ctl.required=true;
    if(special){
     ctl.type='text';ctl.readOnly=true;ctl.value=value||'';
     ctl.placeholder='Pekan otomatis dari DA Bintang';
    }else{
     ['','1-3','2-4','1-2-3-4'].forEach(v=>{
      const option=document.createElement('option');option.value=v;option.textContent=v||'Pilih Pekan';ctl.appendChild(option);
     });
     ctl.value=['1-3','2-4','1-2-3-4'].includes(manualWeek)?manualWeek:'';
     ctl.addEventListener('change',()=>{manualWeek=ctl.value});
    }
    old.replaceWith(ctl);
   };
   const syncRkpFields=()=>{
    const derived=pwRkpManualDerived(codeInput?.value||'',reasonInput?.value||'');
    const auto=derived.customer,special=derived.bintang,isSpecial=special.special;
    if(nameInput)nameInput.value=auto.customer_label;
    if(kecInput)kecInput.value=auto.kecamatan;
    if(divInput)divInput.value=auto.divisi;
    if(depoInput)depoInput.value=auto.depo;
    if(isSpecial&&!currentSpecial){
     manualDA=daInput?.value||manualDA;
     manualRoute=routeInput?.value||manualRoute;
     const w=modal.querySelector('[name="pekan"]');
     manualWeek=w?.value||manualWeek;
    }
    if(!isSpecial&&currentSpecial){
     // Do not carry the special Bintang DA or Rute 7 into a different RKP category.
     manualDA='';manualRoute='';manualWeek='';
    }
    if(daInput){
     daInput.value=isSpecial?special.da:manualDA;
     daInput.readOnly=isSpecial;
     setLabel(daField,isSpecial?'DA Bintang (otomatis)':'DA');
    }
    if(routeInput){
     routeInput.value=isSpecial?'7':manualRoute;
     routeInput.readOnly=isSpecial;
     setLabel(routeField,isSpecial?'RUTE (otomatis)':'RUTE');
    }
    buildWeekControl(isSpecial,special.pekan);
    setLabel(weekField,isSpecial?'PEKAN (otomatis dari DA Bintang)':'PEKAN');
    currentSpecial=isSpecial;
    const error=modal.querySelector('#pwRecordEditorError');
    if(isSpecial&&codeInput?.value&&(!special.daFound||!special.weekFound)){
     error.textContent=special.message||'DA Bintang atau pekan customer tidak ditemukan. Periksa Master Sales dan assignment customer.';
    }else if(!isSpecial||!codeInput?.value){
     if(error.textContent.startsWith('Tidak ditemukan DA Bintang')||error.textContent.startsWith('DA Bintang '))error.textContent='';
    }
   };
   daInput?.addEventListener('input',()=>{if(!currentSpecial)manualDA=daInput.value});
   routeInput?.addEventListener('input',()=>{if(!currentSpecial)manualRoute=routeInput.value});
   codeInput?.addEventListener('input',syncRkpFields);
   codeInput?.addEventListener('change',syncRkpFields);
   reasonInput?.addEventListener('change',syncRkpFields);
   syncRkpFields();
  }
  modal.querySelector('#pwRecordEditorError').textContent='';
  const help=modal.querySelector('#pwRecordEditorFootnote');
  help.textContent=module==='usulan'
   ?'Keterangan menyediakan pilihan umum. Kamu tetap boleh mengetik keterangan lain. Kode DA dapat dipilih dari Master Sales atau diketik manual.'
   :module==='naikturun'
    ?'Nama Customer dan Kecamatan dicari otomatis dari Data Customer. Divisi ditentukan oleh pilihan Keterangan; Depo dicari dari penugasan customer (2612-CLC menjadi CLP, 2613-PWK menjadi PWK). Pekan dipilih dari dropdown. Nomor urut dibuat otomatis dan tetap dipertahankan saat Edit.'
    :'Kode DA menyediakan pilihan dari Master Sales. Kamu tetap boleh mengetik kode DA lain bila tidak tersedia.';
  // Refresh DA suggestions whenever the dialog opens so it follows the current Master Sales.
  modal.querySelector('#pwEditorDAList').innerHTML=pwDialogDAListHtml();
  modal.classList.add('show');
  const first=modal.querySelector('input,select');if(first)first.focus();
 }catch(e){alert('Tidak dapat membuka form: '+(e.message||e))}
}
function pwAddManual(module){pwOpenManualDialog(module,null);}
function pwEditManual(module,id){pwOpenManualDialog(module,id);}
function pwDeleteManual(module,id){
 const x=val('SELECT customer_code,divisi,da_tobe,da_asis FROM pw_records WHERE id=? AND module=?',[id,module]);if(!x)return;
 if(!confirm(`Hapus data ${x.customer_code} · ${x.divisi} · DA ${module==='gabung'?x.da_asis:x.da_tobe}?`))return;
 db.run('DELETE FROM pw_records WHERE id=? AND module=?',[id,module]);persist().then(()=>{pwRefreshAll();toast('Data berhasil dihapus.')});
}
function pwImportGeneric(module){
 pwRequireDB();const {name,rows:values}=pwSheetRows(module);if(!values.length)throw new Error('Sheet kosong.');
 const headerRow=pwFindHeader(values,module),headers=(values[headerRow]||[]).map(x=>String(x??'').trim());
 if(!headers.some(Boolean))throw new Error('Baris header tidak ditemukan.');
 const parsed=[];
 for(let i=headerRow+1;i<values.length;i++){
  const r=values[i]||[];if(!r.some(x=>String(x??'').trim()))continue;
  if(module==='usulan'&&!/^\d{8}$/.test(pwCustomerCode(pwGet(r,headers,['Kd Customer','Kode Customer','Customer']))))continue;
  const o=pwParseRecord(module,r,headers,i+1);if(!o.customer_code && module!=='gabung')continue;
  if(module==='gabung'){
   const missing=[['Kd Site',o.depo],['Kd Cust',o.customer_code],['DA Asis',o.da_asis],['Kd Cust Tobe',o.customer_tobe_code],['DA Tobe',o.da_tobe]].filter(x=>!String(x[1]??'').trim()).map(x=>x[0]);
   if(missing.length)throw new Error(`Baris ${i+1}: kolom ${missing.join(', ')} wajib diisi.`);
  }
  parsed.push(o);
 }
 if(!parsed.length)throw new Error('Tidak ditemukan baris data dengan kode customer. Periksa sheet/header yang dipilih.');
 const file=pwBooks[module].file,now=pwNow();let inserted=0,updated=0,lookupMiss=0;
 db.run('BEGIN');
 try{
  db.run('INSERT INTO pw_uploads(module,source_name,sheet_name,imported_at,row_count) VALUES(?,?,?,?,?)',[module,file.name,name,now,parsed.length]);
  const uploadId=val('SELECT last_insert_rowid() id').id;
  parsed.forEach(o=>{const action=pwUpsertRecord(module,o,uploadId);if(action==='insert')inserted++;else updated++;if(module==='gabung'&&!o.customer_tobe_label)lookupMiss++;});
  db.run('COMMIT');
 }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
 persist().then(()=>{pwRefreshAll();const miss=module==='gabung'&&lookupMiss?` · ${lookupMiss.toLocaleString('id-ID')} nama Cust Tobe tidak ditemukan di database` : '';toast(`Import ${module}: ${inserted.toLocaleString('id-ID')} data baru, ${updated.toLocaleString('id-ID')} diperbarui${miss}. Tidak membuat duplikat identik.`)});
}
function pwImportArea(){
 pwRequireDB();
 const {name,rows:values}=pwSheetRows('area');
 if(values.length<3)throw new Error('Sheet DA-KEC minimal berisi dua baris header dan data mulai baris 3.');
 const first=(values[0]||[]).map(pwNormHeader);
 const newLayout=first.includes('wil')&&first.includes('depo')&&first.includes('kemendagri')&&first.includes('podes');
 const oldHeader=values[1]||[];
 const coverHeader=newLayout?(values[1]||[]):(values[2]||[]);
 const dataStart=newLayout?2:3;
 const findHeader=(arr,key)=>arr.findIndex(x=>pwNormHeader(x)===pwNormHeader(key));
 const idx={
  wil:newLayout?findHeader(values[0]||[],'Wil'):0,
  depo:newLayout?findHeader(values[0]||[],'Depo'):1,
  kec1:newLayout?findHeader(values[0]||[],'Nama Kecamatan1'):2,
  kec2:newLayout?findHeader(values[0]||[],'Nama Kecamatan2'):3,
  kemendagri:newLayout?findHeader(values[0]||[],'KEMENDAGRI'):-1,
  podes:newLayout?findHeader(values[0]||[],'PODES'):findHeader(oldHeader,'PODES')
 };
 if(idx.podes<0)idx.podes=5;
 const coverDefs=[];
 for(let c=6;c<=10&&c<coverHeader.length;c++){
  const team=String(coverHeader[c]??'').trim();
  if(!team)continue;
  const d=(team.match(/AB\s*([234])/i)||[])[1];
  if(!d)continue;
  coverDefs.push({col:c,divisi:'AB'+d,team});
 }
 if(!coverDefs.length)throw new Error('Kolom COVER pada G–K tidak ditemukan. Pastikan baris kedua berisi nama tim cover.');
 const prepared=[];
 for(let i=dataStart;i<values.length;i++){
  const r=values[i]||[];
  if(!String(r[idx.kec1]??'').trim()&&!String(r[idx.kec2]??'').trim())continue;
  for(const def of coverDefs){
   const da=String(r[def.col]??'').trim();if(!da)continue;
   prepared.push({
    wil:String(r[idx.wil]??'').trim(),
    depo:String(r[idx.depo]??'').trim(),
    kec1:String(r[idx.kec1]??'').trim(),
    kec2:String(r[idx.kec2]??'').trim(),
    kemendagri:idx.kemendagri>=0?String(r[idx.kemendagri]??'').trim():'',
    podes:String(r[idx.podes]??'').trim(),
    divisi:def.divisi,team:def.team,da_asis:pwDaCode(da),da_tobe:pwDaCode(da),
    bp:'',ll_value:'',source_order:i+1
   });
  }
 }
 if(!prepared.length)throw new Error('Tidak ada baris COVER yang dapat dibaca.');
 const file=pwBooks.area.file,now=pwNow();
 db.run('BEGIN');
 try{
  db.run('INSERT INTO pw_uploads(module,source_name,sheet_name,imported_at,row_count) VALUES(?,?,?,?,?)',['area',file.name,name,now,prepared.length]);
  db.run('DELETE FROM pw_area_map');
  const st=db.prepare('INSERT INTO pw_area_map(wil,depo,kec1,kec2,kemendagri,podes,divisi,team,da_asis,da_tobe,applied_da_tobe,bp,ll_value,active,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)');
  prepared.forEach(o=>st.run([o.wil,o.depo,o.kec1,o.kec2,o.kemendagri,o.podes,o.divisi,o.team,o.da_asis,o.da_tobe,o.da_asis,o.bp,o.ll_value,o.source_order,now]));
  st.free();db.run('COMMIT');
 }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
 persist().then(()=>{pwAreaEditMode=false;pwRefreshAll();toast(`DA-KEC berhasil diimport: ${prepared.length.toLocaleString('id-ID')} pemetaan.`)});
}
function pwCount(module){return Number(val('SELECT COUNT(*) n FROM pw_records WHERE module=?',[module]).n||0)}
function pwRenderUploads(){
 if(!db)return;const h=rows('SELECT module,source_name,sheet_name,imported_at,row_count FROM pw_uploads ORDER BY id DESC LIMIT 12');
 const names={usulan:'Usulan',naikturun:'Naik Turun',gabung:'Gabung',area:'DA-KEC'};
 pw$('pwUploadHistory').innerHTML=h.length?h.map(x=>`<tr><td>${pwEscape(names[x.module]||x.module)}</td><td>${pwEscape(x.source_name)}</td><td>${pwEscape(x.sheet_name)}</td><td>${Number(x.row_count).toLocaleString('id-ID')}</td><td>${pwEscape(new Date(x.imported_at).toLocaleString('id-ID'))}</td></tr>`).join(''):'<tr><td colspan="5" class="pw-empty">Belum ada riwayat import.</td></tr>';
 pw$('pwLastImportInfo').textContent=h.length?`${h.length} riwayat terakhir`:'Belum ada import.';
}
function pwRenderGeneric(module){
 if(!db)return;const cfg=pwModCfg[module],n=pwCount(module),searchId={usulan:'pwUsulanSearch',naikturun:'pwNaikSearch',gabung:'pwGabungSearch'}[module],term=searchId?String(pw$(searchId)?.value||'').trim():'',like='%'+term+'%',records=rows(`SELECT id,customer_code,customer_label,customer_tobe_code,customer_tobe_label,divisi,depo,team,kecamatan,da_asis,da_tobe,rute_tobe,pekan_tobe,reason,status,raw_json FROM pw_records WHERE module=? AND (?='' OR customer_code LIKE ? OR customer_tobe_code LIKE ? OR divisi LIKE ? OR da_asis LIKE ? OR da_tobe LIKE ?) ORDER BY id DESC LIMIT 500`,[module,term,like,like,like,like,like]);
 const total=Number(val('SELECT COUNT(*) n FROM pw_records WHERE module=?',[module]).n||0);
 if(pw$(cfg.summary))pw$(cfg.summary).textContent=`${total.toLocaleString('id-ID')} baris · ditampilkan maksimal 500`;
 if(pw$(cfg.badge)){pw$(cfg.badge).textContent=n?`${n.toLocaleString('id-ID')} data`:'Belum diimport';pw$(cfg.badge).className='pw-pill '+(n?'ok':'')}
 const body=pw$(cfg.rows);if(!body)return;
 if(!records.length){body.innerHTML=`<tr><td colspan="${module==='gabung'?7:9}" class="pw-empty">Belum ada data.</td></tr>`;return}
 const actions=x=>`<td class="pw-row-actions"><button type="button" data-pw-edit="${x.id}" data-pw-module="${module}">Edit</button><button type="button" class="danger" data-pw-delete="${x.id}" data-pw-module="${module}">Hapus</button></td>`;
 if(module==='usulan')body.innerHTML=records.map(x=>{let r={};try{r=JSON.parse(x.raw_json||'{}')}catch(_){}const daLabel=pwLookupUsulanDaLabel(x.customer_code,x.divisi)||r['J · DA']||'';r['J · DA']=daLabel;const get=k=>pwEscape(r[k]??'');return `<tr><td>${get('A · Kunci Lookup')}</td><td>${get('B · Kd Customer')}</td><td>${get('C · Kd DA')}</td><td>${get('D · Divisi')}</td><td>${get('E · KODE COST')}</td><td>${get('F · NAMA COST')}</td><td title="${get('G · ALAMAT')}">${get('G · ALAMAT')}</td><td>${get('H · KEC')}</td><td>${get('I · KEL')}</td><td>${get('J · DA')}</td><td>${get('K · DA Tobe')}</td><td>${get('L · Keterangan')}</td><td>${get('M · ACC')}</td><td>${get('N · Keterangan di simulasi')}</td><td>${get('O · Keterangan data')}</td><td>${get('P · Status Rute')}</td>${actions(x)}</tr>`}).join('');
 if(module==='naikturun')body.innerHTML=records.map(x=>`<tr><td>${pwEscape(x.customer_code)}</td><td>${pwEscape(x.customer_label)}</td><td>${pwEscape(x.divisi)}</td><td>${pwEscape(x.team)}</td><td>${pwEscape(x.da_tobe)}</td><td>${pwEscape(x.rute_tobe)}</td><td>${pwEscape(x.pekan_tobe)}</td><td>${pwEscape(x.reason)}</td>${actions(x)}</tr>`).join('');
 if(module==='gabung')body.innerHTML=records.map(x=>`<tr><td>${pwEscape(x.depo)}</td><td>${pwEscape(x.customer_code)}</td><td>${pwEscape(x.da_asis)}</td><td>${pwEscape(x.customer_tobe_code||x.status)}</td><td>${pwEscape(x.da_tobe)}</td><td>${pwEscape(x.reason)}</td>${actions(x)}</tr>`).join('');
}
const pwAreaCoverSlots=[
 {key:'ab2_bintang',divisi:'AB2',kind:'bintang',header:'72-BINTANG AB2'},
 {key:'ab3_bintang',divisi:'AB3',kind:'bintang',header:'73-BINTANG AB3'},
 {key:'ab2_ot',divisi:'AB2',kind:'ot',header:'A5-TIM OT AB2'},
 {key:'ab3_ot',divisi:'AB3',kind:'ot',header:'A6-TIM OT AB3'},
 {key:'ab4_pilot',divisi:'AB4',kind:'ab4',header:'B6-PILOT AB4 PRINCIPLE'}
];
function pwAreaSlotMatches(map,slot){
 const div=String(map?.divisi||'').toUpperCase().replace(/\s+/g,' ').trim();
 const team=String(map?.team||'').toUpperCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
 if(div!==slot.divisi)return false;
 if(slot.kind==='bintang')return /\bBINTANG\b/.test(team);
 if(slot.kind==='ot')return /\bOT\b/.test(team);
 return slot.kind==='ab4';
}
function pwAreaCols(){
 return pwAreaCoverSlots.map(slot=>({...slot}));
}
function pwAreaDaLabel(code){
 const da=pwDaCode(code);
 if(!da)return '';
 try{
  // Do not persist a DA name snapshot in DA-KEC: always read the live name/area from Master Sales.
  const sales=pwRkpSalesLookup(da);
  if(!sales||!sales.da_code)return da;
  return pwRkpDaLabel(sales,da)||da;
 }catch(_){return da}
}
function pwAreaRefreshExportDepo(){
 const el=pw$('pwAreaExportDepo');if(!el||!db)return;
 const prior=el.value;
 const depots=rows("SELECT DISTINCT depo FROM pw_area_map WHERE active=1 AND trim(COALESCE(depo,\'\'))<>'' ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE").map(x=>x.depo);
 el.innerHTML='<option value="">Semua Depo</option>'+depots.map(d=>`<option value="${pwEscape(d)}">${pwEscape(d)}</option>`).join('');
 if(depots.includes(prior))el.value=prior;
}


function pwAreaTeamMatches(sales,slot){
 const team=String(sales?.team||'').toUpperCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
 if(slot.kind==='bintang')return /\bBINTANG\b/.test(team);
 if(slot.kind==='ot')return /\bOT\b/.test(team);
 if(slot.kind==='ab4')return /\bPILOT\b/.test(team)||/\bPRINCIPLE\b/.test(team)||/\bPRINCIPAL\b/.test(team);
 return false;
}
function pwAreaActiveSalesForSlot(depo,slot){
 if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
 const all=rows(`SELECT da_code,nama_da,area,team,divisi,depo,status_da,display_order,rowid
  FROM sales
  WHERE upper(trim(COALESCE(depo,\'\')))=upper(trim(?))
   AND upper(trim(COALESCE(divisi,'')))=upper(trim(?))
   AND COALESCE(NULLIF(upper(trim(COALESCE(status_da,''))),''),CASE
    WHEN upper(trim(COALESCE(divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT')
    THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
  ORDER BY COALESCE(display_order,rowid),rowid`,[depo,slot.divisi]);
 return all.filter(s=>pwAreaTeamMatches(s,slot));
}
function pwAreaFillCoverEditor(groupMaps,depo){
 const bySlot=new Map();
 for(const slot of pwAreaCoverSlots){
  const map=groupMaps.find(m=>pwAreaSlotMatches(m,slot));
  bySlot.set(slot.key,map||null);
  const el=pw$('pwAreaEditDA_'+slot.key);
  const candidates=pwAreaActiveSalesForSlot(depo,slot);
  const current=pwDaCode(map?.da_tobe||map?.da_asis||'');
  const opts=['<option value="">— Tidak ditetapkan —</option>'];
  if(current&&!candidates.some(s=>pwDaCode(s.da_code)===current)){
   const old=pwRkpSalesLookup(current);
   opts.push(`<option value="${pwEscape(current)}">${pwEscape(pwAreaDaLabel(current))} · saat ini tidak aktif/tidak sesuai tim</option>`);
  }
  candidates.forEach(s=>{
   const code=pwDaCode(s.da_code);
   opts.push(`<option value="${pwEscape(code)}">${pwEscape([code,s.area,s.nama_da].filter(Boolean).join('-'))}</option>`);
  });
  el.innerHTML=opts.join('');
  el.value=current;
  el.dataset.mapId=map?.id||'';
  el.dataset.team=candidates.find(s=>pwDaCode(s.da_code)===current)?.team||map?.team||'';
  el.dataset.slot=slot.key;
  el.disabled=!candidates.length&&!current;
  el.title=candidates.length?`${candidates.length} DA aktif untuk ${slot.header} di ${depo}`:`Tidak ada DA aktif yang cocok untuk ${slot.header} di ${depo}`;
 }
}

function pwOpenAreaKecamatanEditor(ids,kec1,kec2){
 const modal=pw$('pwAreaKecModal');
 const list=String(ids||'').split(',').map(x=>Number(x)).filter(x=>Number.isInteger(x)&&x>0);
 const maps=list.length?rows(`SELECT * FROM pw_area_map WHERE active=1 AND id IN (${list.map(()=>'?').join(',')})`,list):[];
 const depo=maps[0]?.depo||'';
 pw$('pwAreaKecIds').value=String(ids||'');
 pw$('pwAreaEditKec1').value=String(kec1||'');
 pw$('pwAreaEditKec2').value=String(kec2||'');
 pw$('pwAreaKecError').textContent='';
 pw$('pwAreaKecModal').dataset.depo=depo;
 pw$('pwAreaKecModal').dataset.mapIds=String(ids||'');
 pwAreaFillCoverEditor(maps,depo);
 modal.classList.add('show');
 pw$('pwAreaEditKec1').focus();
}
function pwCloseAreaKecamatanEditor(){
 pw$('pwAreaKecModal').classList.remove('show');
}
async function pwSaveAreaKecamatan(){
 try{
  pwRequireDB();
  const ids=pw$('pwAreaKecIds').value.split(',').map(x=>Number(x)).filter(x=>Number.isInteger(x)&&x>0);
  if(!ids.length)throw new Error('Baris kecamatan tidak valid.');
  const kec1=pw$('pwAreaEditKec1').value.trim(),kec2=pw$('pwAreaEditKec2').value.trim();
  if(!kec1||!kec2)throw new Error('Nama Kecamatan 1 dan Nama Kecamatan 2 wajib diisi.');
  const marks=ids.map(()=>'?').join(',');
  const maps=rows(`SELECT * FROM pw_area_map WHERE active=1 AND id IN (${marks})`,ids);
  if(!maps.length)throw new Error('Pemetaan kecamatan tidak ditemukan.');
  const depo=maps[0].depo;
  const other=rows(`SELECT kec1,kec2 FROM pw_area_map WHERE active=1 AND upper(trim(depo))=upper(trim(?)) AND id NOT IN (${marks})`,[depo,...ids]);
  const newKeys=[pwDistrictKey(kec1),pwDistrictKey(kec2)].filter(Boolean);
  const oldKeys=[pwDistrictKey(maps[0].kec1),pwDistrictKey(maps[0].kec2)].filter(Boolean);
  const conflict=other.some(r=>[pwDistrictKey(r.kec1),pwDistrictKey(r.kec2)].some(k=>k&&newKeys.some(n=>n===k)&&!oldKeys.includes(k)));
  if(conflict)throw new Error('Nama kecamatan tersebut sudah digunakan pada pemetaan lain di depo yang sama.');
  const depoForSave=maps[0].depo,now=pwNow();
  const selected=[];
  for(const slot of pwAreaCoverSlots){
   const el=pw$('pwAreaEditDA_'+slot.key),code=pwDaCode(el.value);
   if(!code){selected.push({slot,code:'',team:''});continue;}
   const candidates=pwAreaActiveSalesForSlot(depo,slot);
   const found=candidates.find(s=>pwDaCode(s.da_code)===code);
   if(!found)throw new Error(`${code} bukan DA AKTIF pada Depo ${depoForSave}, Divisi ${slot.divisi}, dan Tim ${slot.header}.`);
   selected.push({slot,code,team:found.team});
  }
  db.run('BEGIN');
  try{
   db.run(`UPDATE pw_area_map SET kec1=?,kec2=?,updated_at=? WHERE id IN (${marks})`,[kec1,kec2,now,...ids]);
   for(const item of selected){
    const slot=item.slot;
    let map=maps.find(m=>pwAreaSlotMatches(m,slot));
    if(map){
     db.run('UPDATE pw_area_map SET da_tobe=?,team=?,updated_at=? WHERE id=?',[item.code,item.team||map.team,now,map.id]);
    }else if(item.code){
     const base=maps[0];
     db.run(`INSERT INTO pw_area_map(wil,depo,kec1,kec2,kemendagri,podes,divisi,team,da_asis,da_tobe,applied_da_tobe,bp,ll_value,active,source_order,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      [base.wil,base.depo,kec1,kec2,base.kemendagri||'',base.podes||'',slot.divisi,item.team,item.code,item.code,'', '', '',base.source_order,now]);
    }
   }
   db.run('COMMIT');
  }catch(err){try{db.run('ROLLBACK')}catch(_){}throw err}
  await persist();
  pwCloseAreaKecamatanEditor();
  pwRefreshAll();
  toast(`Kecamatan dan pemetaan DA COVER berhasil disimpan untuk ${maps.length} pemetaan awal.`);

 }catch(e){
  pw$('pwAreaKecError').textContent=e.message||String(e);
 }
}
function pwAreaSyncNames(){
 if(!db)return;
 const all=rows("SELECT da_asis,da_tobe FROM pw_area_map WHERE active=1");
 const codes=[...new Set(all.flatMap(x=>[pwDaCode(x.da_asis),pwDaCode(x.da_tobe)]).filter(Boolean))];
 const missing=codes.filter(code=>!pwRkpSalesLookup(code)?.da_code);
 pwRenderArea();
 const status=`Sinkron nama DA selesai: ${codes.length-missing.length} dari ${codes.length} kode DA ditemukan di Master Sales.${missing.length?` Kode belum ditemukan: ${missing.join(', ')}.`:' Semua nama ditampilkan mengikuti data Master Sales terbaru.'}`;
 pw$('pwAreaSyncStatus').textContent=status;
 if(missing.length)toast(`${missing.length} kode DA tidak ditemukan di Master Sales.`);
 else toast(`Nama DA tersinkron dari Master Sales · ${codes.length} kode.`);
}


function pwAreaBuildStickyHeader(){
 const table=pw$('pwAreaTable'),wrap=pw$('pwAreaTableWrap');
 if(!table||!wrap||!table.tHead)return;
 const old=wrap.querySelector('.pw-area-sticky-clone');
 if(old)old.remove();
 const originalHead=table.tHead;
 const header=originalHead.cloneNode(true);
 header.style.display='table-header-group';
 header.removeAttribute('id');
 header.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
 const widths=[];
 const bodyRow=table.tBodies[0]?.rows[0];
 if(bodyRow&&bodyRow.cells.length===12){
  Array.from(bodyRow.cells).forEach(cell=>widths.push(Math.max(30,cell.getBoundingClientRect().width)));
 }else{
  const row1=originalHead.rows[0],row2=originalHead.rows[1];
  if(row1&&row2){
   for(let i=0;i<6;i++)widths.push(Math.max(45,row1.cells[i]?.getBoundingClientRect().width||80));
   Array.from(row2.cells).forEach(cell=>widths.push(Math.max(70,cell.getBoundingClientRect().width)));
   widths.push(Math.max(130,row1.cells[row1.cells.length-1]?.getBoundingClientRect().width||150));
  }else return;
 }
 let colgroup=table.querySelector(':scope > colgroup');
 if(!colgroup){
  colgroup=document.createElement('colgroup');
  widths.forEach(()=>colgroup.appendChild(document.createElement('col')));
  table.insertBefore(colgroup,table.firstChild);
 }
 Array.from(colgroup.children).forEach((col,i)=>{
  if(widths[i])col.style.width=`${widths[i]}px`;
 });
 const cloneWrap=document.createElement('div');
 cloneWrap.className='pw-area-sticky-clone';
 cloneWrap.setAttribute('aria-hidden','true');
 const cloneTable=document.createElement('table');
 cloneTable.className=table.className;
 cloneTable.removeAttribute('id');
 cloneTable.style.width=`${widths.reduce((a,b)=>a+b,0)}px`;
 cloneTable.style.minWidth=`${widths.reduce((a,b)=>a+b,0)}px`;
 cloneTable.style.maxWidth='none';
 const cloneCols=colgroup.cloneNode(true);
 cloneTable.appendChild(cloneCols);
 cloneTable.appendChild(header);
 cloneWrap.appendChild(cloneTable);
 wrap.insertBefore(cloneWrap,table);
 originalHead.style.display='none';
}

function pwRenderArea(){
 if(!db)return;
 const total=Number(val('SELECT COUNT(*) n FROM pw_area_map WHERE active=1').n||0);
 const changed=Number(val('SELECT COUNT(*) n FROM pw_area_map WHERE active=1 AND trim(COALESCE(applied_da_tobe,da_asis))<>trim(da_tobe)').n||0);
 pw$('pwAreaBadge').textContent=total?`${total.toLocaleString('id-ID')} cover`:'Belum diimport';
 pw$('pwAreaBadge').className='pw-pill '+(total?'ok':'');
 pw$('pwAreaDirtyInfo').textContent='Perubahan Area dilakukan melalui Edit Kecamatan pada masing-masing baris. Kolom DA COVER mengikuti Master Sales.';
 const divSel=pw$('pwAreaDivFilter'),old=divSel.value;
 const divs=rows("SELECT DISTINCT divisi FROM pw_area_map WHERE active=1 ORDER BY CASE divisi WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 ELSE 9 END");
 divSel.innerHTML='<option value="">Semua Divisi</option>'+divs.map(x=>`<option>${pwEscape(x.divisi)}</option>`).join('');
 if(divs.some(x=>x.divisi===old))divSel.value=old;
 const cols=pwAreaCols(),q=pwNorm(pw$('pwAreaSearch').value),filterDiv=divSel.value;
 const areaRows=rows('SELECT * FROM pw_area_map WHERE active=1 ORDER BY source_order,wil, CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE,kec1');
 const groups=new Map();
 for(const m of areaRows){
  const key=[m.wil,m.depo,m.kec1,m.kec2,m.kemendagri,m.podes].join('|');
  if(!groups.has(key))groups.set(key,{base:m,maps:[]});
  groups.get(key).maps.push(m);
 }
 const out=[...groups.values()].filter(g=>{
  const txt=pwNorm([g.base.wil,g.base.depo,g.base.kec1,g.base.kec2,g.base.kemendagri,g.base.podes,...g.maps.flatMap(m=>[m.da_asis,m.da_tobe,m.team])].join(' '));
  return (!q||txt.includes(q))&&(!filterDiv||g.maps.some(m=>m.divisi===filterDiv));
 });
 const baseHeads=['Wil','Depo','Nama Kecamatan1','Nama Kecamatan2','KEMENDAGRI','PODES'].map(v=>`<th rowspan="2">${pwEscape(v)}</th>`).join('');
 const coverHeads=cols.map(c=>`<th>${pwEscape(c.header)}</th>`).join('');
 pw$('pwAreaHead').innerHTML=`<tr class="pw-area-group-head">${baseHeads}<th colspan="5">COVER</th><th rowspan="2">Edit Kecamatan / Hapus</th></tr><tr class="pw-area-cover-head">${coverHeads}</tr>`;
 if(!out.length){
  pw$('pwAreaRows').innerHTML='<tr><td colspan="12" class="pw-empty">Belum ada baris yang cocok. Import DA-KEC atau ubah filter.</td></tr>';
 }else{
  pw$('pwAreaRows').innerHTML=out.map(g=>{
   const b=g.base;
   const cells=cols.map(slot=>{
    const m=g.maps.find(x=>pwAreaSlotMatches(x,slot));
    if(!m)return '<td></td>';
    const label=pwAreaDaLabel(m.da_tobe);
    const missing=label===pwDaCode(m.da_tobe);
    const asisLabel=pwAreaDaLabel(m.da_asis);
    const status=m.da_asis!==m.da_tobe?'warn':'ok';
    const content=`<span class="pw-pill ${status}" title="ASIS: ${pwEscape(asisLabel)}${missing?' · Kode belum ditemukan di Master Sales':''}">${pwEscape(label)}</span>`;
    return `<td>${content}</td>`;
   }).join('');
   const ids=g.maps.map(x=>x.id).join(',');
   return `<tr><td>${pwEscape(b.wil)}</td><td>${pwEscape(b.depo)}</td><td>${pwEscape(b.kec1)}</td><td>${pwEscape(b.kec2)}</td><td>${pwEscape(b.kemendagri||'')}</td><td>${pwEscape(b.podes||'')}</td>${cells}<td class="pw-area-actions"><button type="button" class="pw-edit-area-kec" data-ids="${pwEscape(ids)}" data-kec1="${pwEscape(b.kec1)}" data-kec2="${pwEscape(b.kec2)}">Edit Kecamatan</button><button type="button" class="pw-delete-area" data-ids="${pwEscape(ids)}">Hapus area</button></td></tr>`;
  }).join('');
 }
 pwAreaRefreshExportDepo();
 pw$('pwAreaFoot').textContent=`${out.length.toLocaleString('id-ID')} kecamatan ditampilkan · 5 kolom COVER · ${total.toLocaleString('id-ID')} pemetaan. Edit Kecamatan hanya mengubah Nama Kecamatan 1 dan 2.`;
 pwAreaBuildStickyHeader();
}
function pwRenderHistory(){
 if(!db)return;const h=rows('SELECT applied_at,wil,depo,kec2,kec1,divisi,team,da_asis,da_tobe_before,da_tobe FROM pw_area_history ORDER BY id DESC LIMIT 100');
 pw$('pwAreaHistoryCount').textContent=`${Number(val('SELECT COUNT(*) n FROM pw_area_history').n||0).toLocaleString('id-ID')} catatan`;
 pw$('pwAreaHistoryRows').innerHTML=h.length?h.map(x=>`<tr><td>${pwEscape(new Date(x.applied_at).toLocaleString('id-ID'))}</td><td>${pwEscape(x.wil)}</td><td>${pwEscape(x.depo)}</td><td>${pwEscape(x.kec2||x.kec1)}</td><td>${pwEscape(x.divisi)}</td><td>${pwEscape(x.team)}</td><td>${pwEscape(x.da_asis)}</td><td>${pwEscape(x.da_tobe_before||x.da_asis)}</td><td>${pwEscape(x.da_tobe)}</td></tr>`).join(''):'<tr><td colspan="9" class="pw-empty">Belum ada riwayat perubahan.</td></tr>';
}
function pwRenderReview(){
 if(!db)return;const runs=rows("SELECT id,created_at,total_candidates FROM pw_runs WHERE run_type='AREA' ORDER BY id DESC");const sel=pw$('pwReviewRun'),old=sel.value;
 sel.innerHTML='<option value="">Proses terakhir</option>'+runs.map(r=>`<option value="${r.id}">${pwEscape(new Date(r.created_at).toLocaleString('id-ID'))} · ${Number(r.total_candidates).toLocaleString('id-ID')} calon</option>`).join('');
 pwCurrentRunId=old&&runs.some(r=>String(r.id)===old)?Number(old):(runs[0]?.id||null);if(pwCurrentRunId)sel.value=String(pwCurrentRunId);
 const total=pwCurrentRunId?Number(val('SELECT COUNT(*) n FROM pw_pw_review WHERE run_id=?',[pwCurrentRunId]).n||0):0;
 const active=Number(val('SELECT COUNT(*) n FROM pw_exclusions WHERE active=1').n||0);
 pw$('pwReviewBadge').textContent=pwCurrentRunId?`${total.toLocaleString('id-ID')} calon PW`:'Belum ada proses';pw$('pwReviewExport').disabled=!pwCurrentRunId||!Number(val("SELECT COUNT(*) n FROM pw_pw_review WHERE run_id=? AND decision='PW'",[pwCurrentRunId]).n||0);
 const filter=pw$('pwReviewFilter').value,q=pwNorm(pw$('pwReviewSearch').value);
 let rev=pwCurrentRunId?rows('SELECT * FROM pw_pw_review WHERE run_id=? ORDER BY id',[pwCurrentRunId]):[];
 rev=rev.filter(x=>(!filter||x.decision===filter)&&(!q||pwNorm([x.customer_code,x.customer_label,x.kecamatan,x.divisi,x.team].join(' ')).includes(q)));
 pwReviewCache=rev;
 pw$('pwReviewRows').innerHTML=rev.length?rev.map(x=>`<tr data-pw-review="${x.id}"><td><b>${pwEscape(x.customer_code)}</b></td><td>${pwEscape(x.customer_label)}</td><td>${pwEscape(x.divisi)}<br><span class="pw-muted">${pwEscape(x.team)}</span></td><td>${pwEscape(x.kecamatan)}</td><td>${pwEscape(x.da_asis)}</td><td>${pwEscape(x.da_tobe)}</td><td>${pwEscape(x.route_asis)} / ${pwEscape(x.week_asis)}</td><td><select data-pw-field="decision"><option value="PW" ${x.decision==='PW'?'selected':''}>Masuk PW</option><option value="BATAL" ${x.decision==='BATAL'?'selected':''}>Batalkan PW</option></select></td><td><select data-pw-field="scope"><option value="SEMENTARA" ${x.exception_scope!=='TETAP'?'selected':''}>Sementara</option><option value="TETAP" ${x.exception_scope==='TETAP'?'selected':''}>Tetap</option></select></td><td><input data-pw-field="note" value="${pwEscape(x.note||'')}" placeholder="Alasan / catatan"></td><td><button type="button" class="pw-save-review">Simpan</button></td></tr>`).join(''):'<tr><td colspan="11" class="pw-empty">Tidak ada data untuk filter ini.</td></tr>';
 const ex=rows('SELECT customer_code,divisi,active,note,created_at FROM pw_exclusions ORDER BY updated_at DESC,id DESC LIMIT 300');
 pw$('pwExclusionRows').innerHTML=ex.length?ex.map(x=>`<tr><td>${pwEscape(x.customer_code)}</td><td>${pwEscape(x.divisi)}</td><td><span class="pw-pill ${x.active?'bad':'ok'}">${x.active?'Aktif':'Nonaktif'}</span></td><td>${pwEscape(x.note)}</td><td>${pwEscape(new Date(x.created_at).toLocaleString('id-ID'))}</td><td><button type="button" class="pw-toggle-exclusion" data-code="${pwEscape(x.customer_code)}" data-div="${pwEscape(x.divisi)}" data-active="${x.active}">${x.active?'Nonaktifkan':'Aktifkan'}</button></td></tr>`).join(''):'<tr><td colspan="6" class="pw-empty">Belum ada pengecualian tetap.</td></tr>';
}
function pwRefreshAll(){
 if(!db){pw$('pwDbBadge').textContent='Buka database utama';pw$('pwDbBadge').className='pw-pill warn';return}
 pwEnsureStore();pw$('pwDbBadge').textContent='Database SQLite aktif';pw$('pwDbBadge').className='pw-pill ok';
 pw$('pwCountUsulan').textContent=pwCount('usulan').toLocaleString('id-ID');pw$('pwCountNaik').textContent=pwCount('naikturun').toLocaleString('id-ID');pw$('pwCountGabung').textContent=pwCount('gabung').toLocaleString('id-ID');pw$('pwCountArea').textContent=Number(val('SELECT COUNT(*) n FROM pw_area_map WHERE active=1').n||0).toLocaleString('id-ID');
 ['usulan','naikturun','gabung'].forEach(pwRenderGeneric);pwRenderUploads();pwRenderArea();pwRenderHistory();pwRenderReview();if(pw$('pwDetailView')?.classList.contains('active'))pwRenderDetail();
 pw$('pwExportPW').disabled=!Number(val("SELECT COUNT(*) n FROM pw_pw_review WHERE decision='PW'").n||0);pw$('pwExportGB').disabled=!pwCount('gabung');pw$('pwExportReport').disabled=!Number(val('SELECT COUNT(*) n FROM pw_runs').n||0);
}
function pwSetTab(tab){
 const ids={home:'pwHomeView',usulan:'pwUsulanView',naikturun:'pwNaikView',gabung:'pwGabungView',area:'pwAreaView',detail:'pwDetailView',review:'pwReviewView',export:'pwExportView',rekapll:'pwRekapLLView'};
 Object.entries(ids).forEach(([k,id])=>pw$(id).classList.toggle('active',k===tab));pw$('pwSubnav').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.pwtab===tab));
 if(db){try{pwEnsureStore();if(tab==='area'){pwRenderArea();pwRenderHistory()}if(tab==='rekapll'){pwLoadRangeSettings();pwRenderRekapLL()}if(tab==='detail')pwRenderDetail();if(tab==='review')pwRenderReview();if(tab==='export')pwRefreshAll()}catch(e){console.error('Gagal membuka tab '+tab,e);alert('Tab '+tab+' gagal dibuka: '+(e.message||e))}}
}
function pwDownloadCsv(headers,records,filename,appendBlankRow=false){
 const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 let content='\uFEFF'+[headers,...records].map(r=>r.map(quote).join(';')).join('\r\n');
 if(appendBlankRow)content+='\r\n\r\n';
 const blob=new Blob([content],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
}

async function pwExportUsulanExcel(){
 try{
  if(!db)throw new Error('Database belum aktif.');
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
  const headers=['Kunci Lookup','Kd Customer','Kd DA','Divisi','KODE COST','NAMA COST','ALAMAT','KEC','KEL','DA','DA Tobe','Keterangan','ACC','Keterangan di simulasi','Keterangan data','Status Rute'];
  const records=rows("SELECT customer_code,divisi,raw_json FROM pw_records WHERE module='usulan' ORDER BY id");
  if(!records.length)throw new Error('Belum ada Data Usulan untuk diekspor.');
  const wb=new ExcelJS.Workbook();wb.creator='Customer Data Studio';wb.subject='Data Usulan';wb.title='Data Usulan';
  const ws=wb.addWorksheet('Usulan',{views:[{state:'frozen',ySplit:1,topLeftCell:'A2'}]});
  ws.addRow(headers);
  records.forEach(rec=>{
   let raw={};try{raw=JSON.parse(rec.raw_json||'{}')}catch(_){}
   raw['J · DA']=pwLookupUsulanDaLabel(rec.customer_code,rec.divisi)||raw['J · DA']||'';
   ws.addRow(headers.map((_,i)=>raw[`${String.fromCharCode(65+i)} · ${headers[i]}`]??''));
  });
  const widths=[15,16,8.57,8.14,13.14,14.14,30,26,18,42,20,28,14,36,24,22];
  ws.columns=widths.map(width=>({width}));
  ws.getRow(1).font={name:'Calibri',size:11,bold:true,color:{argb:'FF1F2937'}};
  ws.getRow(1).height=26.1;
  ws.getRow(1).alignment={vertical:'middle'};
  for(let r=2;r<=ws.rowCount;r++)ws.getRow(r).alignment={vertical:'middle'};
  ws.views=[{state:'frozen',ySplit:1,topLeftCell:'A2'}];
  ws.autoFilter='A1:P1';
  const buffer=await wb.xlsx.writeBuffer();
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Data Usulan.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  toast(`Export Data Usulan berhasil · ${records.length.toLocaleString('id-ID')} baris.`);
 }catch(e){alert('Export Data Usulan gagal: '+(e.message||e))}
}
function pwExportReview(){
 if(!db||!pwCurrentRunId)return;const data=rows("SELECT customer_code,customer_label,divisi,team,kecamatan,da_asis,da_tobe,route_asis,week_asis,note FROM pw_pw_review WHERE run_id=? AND decision='PW' ORDER BY divisi,team,kecamatan,customer_code",[pwCurrentRunId]);
 if(!data.length)return alert('Tidak ada customer dengan keputusan Masuk PW.');pwDownloadCsv(['Kode Customer','Nama Customer','Divisi','Tim','Kecamatan','DA ASIS','DA TOBE','Rute ASIS','Pekan ASIS','Catatan'],data.map(x=>[x.customer_code,x.customer_label,x.divisi,x.team,x.kecamatan,x.da_asis,x.da_tobe,x.route_asis,x.week_asis,x.note]),'PW_Perubahan_Area_Dasar.csv',true);
}
function pwExportGabung(){
 const data=rows("SELECT customer_code,da_asis,status,da_tobe,reason,depo,divisi FROM pw_records WHERE module='gabung' ORDER BY id");if(!data.length)return alert('Data Gabung belum diimport.');
 pwDownloadCsv(['Kode Site','Kode Customer ASIS','DA ASIS','Customer TOBE','DA TOBE','Keterangan','Divisi'],data.map(x=>[x.depo,x.customer_code,x.da_asis,x.status,x.da_tobe,x.reason,x.divisi]),'GB_Gabung_Langganan_Dasar.csv',true);
}
function pwExportReport(){
 if(!db)return;const runs=rows('SELECT * FROM pw_runs ORDER BY id DESC LIMIT 1')[0];if(!runs)return alert('Belum ada hasil simulasi.');
 const data=rows('SELECT customer_code,customer_label,divisi,team,kecamatan,da_asis,da_tobe,decision,exception_scope,note FROM pw_pw_review WHERE run_id=? ORDER BY divisi,team,customer_code',[runs.id]);
 pwDownloadCsv(['Kode Customer','Nama','Divisi','Tim','Kecamatan','DA ASIS','DA TOBE','Keputusan','Jenis Pengecualian','Catatan'],data.map(x=>[x.customer_code,x.customer_label,x.divisi,x.team,x.kecamatan,x.da_asis,x.da_tobe,x.decision,x.exception_scope,x.note]),'Laporan_Simulasi_Area.csv');
}
async function pwApplyArea(){
 try{
  pwRequireDB();const changed=rows('SELECT * FROM pw_area_map WHERE active=1 AND trim(COALESCE(applied_da_tobe,da_asis))<>trim(da_tobe)');if(!changed.length)throw new Error('Tidak ada perubahan DA ASIS dan DA TOBE.');
  if(!confirm(`Terapkan ${changed.length} perubahan pemetaan kecamatan? Sistem akan membuat daftar calon PW untuk diperiksa.`))return;
  const now=pwNow();db.run('BEGIN');let runId=0,candidates=0;
  try{
   changed.forEach(m=>db.run('INSERT INTO pw_area_history(applied_at,action,map_id,wil,depo,kec1,kec2,podes,divisi,team,da_asis,da_tobe,bp) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[now,'APPLY',m.id,m.wil,m.depo,m.kec1,m.kec2,m.podes,m.divisi,m.team,m.da_asis,m.da_tobe,m.bp]));
   db.run("INSERT INTO pw_runs(created_at,run_type,total_candidates,summary) VALUES(?,'AREA',0,?)",[now,`${changed.length} pemetaan kecamatan berubah`]);runId=Number(val('SELECT last_insert_rowid() id').id||0);
   const ins=db.prepare('INSERT INTO pw_pw_review(run_id,map_id,customer_code,customer_label,divisi,team,kecamatan,da_asis,da_tobe,route_asis,week_asis,decision,exception_scope,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
   const already=new Set();
   for(const m of changed){
    const k1=pwDistrictKey(m.kec1),k2=pwDistrictKey(m.kec2);
    const assign=rows(`SELECT customer_code,customer_label,da_code,hp,minggu,kecamatan FROM assignments WHERE upper(trim(divisi))=upper(?) AND upper(trim(team))=upper(?) AND upper(trim(depo))=upper(?) AND (upper(trim(kecamatan))=upper(?) OR upper(trim(kecamatan))=upper(?) OR upper(substr(trim(kecamatan),instr(trim(kecamatan),'-')+1)) IN (upper(?),upper(?)))`,[m.divisi,m.team,m.depo,m.kec1,m.kec2,k1,k2]);
    for(const a of assign){const code=String(a.customer_code||'').trim();const key=[runId,code,m.divisi].join('|');if(!code||already.has(key))continue;already.add(key);
     const ex=val('SELECT active,note FROM pw_exclusions WHERE customer_code=? AND divisi=?',[code,m.divisi]);const excluded=Number(ex.active||0)===1;
     ins.run([runId,m.id,code,a.customer_label,m.divisi,m.team,a.kecamatan||m.kec2,a.da_code,pwDaCode(m.da_tobe),a.hp,a.minggu,excluded?'BATAL':'PW',excluded?'TETAP':'SEMENTARA',excluded?(ex.note||'Pengecualian tetap aktif'):'',now,now]);candidates++;
    }
    db.run('UPDATE pw_area_map SET applied_da_tobe=da_tobe WHERE id=?',[m.id]);
   }
   ins.free();db.run('UPDATE pw_runs SET total_candidates=? WHERE id=?',[candidates,runId]);db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
  await persist();pwCurrentRunId=runId;pwSetTab('review');pwRefreshAll();pw$('pwReviewRun').value=String(runId);pwRenderReview();toast(`Perubahan area diterapkan. ${candidates.toLocaleString('id-ID')} customer masuk daftar review PW.`);
 }catch(e){alert('Gagal menerapkan perubahan area: '+e.message)}
}
async function pwSaveReviewRow(tr){
 try{
  pwRequireDB();const id=Number(tr.dataset.pwReview),decision=tr.querySelector('[data-pw-field="decision"]').value,scope=tr.querySelector('[data-pw-field="scope"]').value,note=tr.querySelector('[data-pw-field="note"]').value.trim();
  const x=val('SELECT customer_code,divisi FROM pw_pw_review WHERE id=?',[id]);if(!x.customer_code)throw new Error('Baris review tidak ditemukan.');const now=pwNow();
  db.run('UPDATE pw_pw_review SET decision=?,exception_scope=?,note=?,updated_at=? WHERE id=?',[decision,scope,note,now,id]);
  if(decision==='BATAL'&&scope==='TETAP'){
   db.run(`INSERT INTO pw_exclusions(customer_code,divisi,active,note,created_at,updated_at) VALUES(?,?,1,?,?,?) ON CONFLICT(customer_code,divisi) DO UPDATE SET active=1,note=excluded.note,updated_at=excluded.updated_at`,[x.customer_code,x.divisi,note||'Pengecualian PW tetap',now,now]);
  }else if(decision==='PW'||scope==='SEMENTARA'){
   db.run('UPDATE pw_exclusions SET active=0,updated_at=? WHERE customer_code=? AND divisi=?',[now,x.customer_code,x.divisi]);
  }
  await persist();pwRenderReview();toast('Keputusan review berhasil disimpan.');
 }catch(e){alert('Gagal menyimpan keputusan: '+e.message)}
}

async function pwToggleExclusion(code,divisi,activate){
 try{pwRequireDB();const now=pwNow();db.run('UPDATE pw_exclusions SET active=?,updated_at=? WHERE customer_code=? AND divisi=?',[activate?1:0,now,code,divisi]);await persist();pwRenderReview();toast(`Pengecualian ${code} ${activate?'diaktifkan':'dinonaktifkan'}.`)}catch(e){alert('Gagal mengubah status pengecualian: '+e.message)}
}
function pwFillSelect(id,items,placeholder,current){
 const el=pw$(id),old=current!==undefined?String(current):String(el.value||'');
 el.innerHTML=`<option value="">${pwEscape(placeholder)}</option>`+items.map(x=>`<option value="${pwEscape(x.value)}">${pwEscape(x.label)}</option>`).join('');
 if(items.some(x=>String(x.value)===old))el.value=old;
}
function pwRefreshAddDepo(){
 if(!db)return;const vals=rows("SELECT DISTINCT depo v FROM sales WHERE trim(COALESCE(depo,\'\'))<>'' ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE").map(x=>({value:x.v,label:x.v}));
 pwFillSelect('pwAddDepo',vals,'Pilih Depo dari Master Sales');pwRefreshAddDiv();
}
function pwRefreshAddDiv(){
 const depo=pw$('pwAddDepo').value;const vals=rows("SELECT DISTINCT divisi v FROM sales WHERE trim(COALESCE(divisi,''))<>'' AND (?='' OR upper(depo)=upper(?)) ORDER BY CASE upper(divisi) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 9 END,divisi",[depo,depo]).map(x=>({value:x.v,label:x.v}));
 pwFillSelect('pwAddDiv',vals,'Pilih Divisi');pwRefreshAddTeam();
}
function pwRefreshAddTeam(){
 const depo=pw$('pwAddDepo').value,div=pw$('pwAddDiv').value;const vals=rows("SELECT DISTINCT team v FROM sales WHERE trim(COALESCE(team,''))<>'' AND (?='' OR upper(depo)=upper(?)) AND (?='' OR upper(divisi)=upper(?)) ORDER BY team",[depo,depo,div,div]).map(x=>({value:x.v,label:x.v}));
 pwFillSelect('pwAddTeam',vals,'Pilih Tim');pwRefreshAddDA();
}
function pwRefreshAddDA(){
 const depo=pw$('pwAddDepo').value,div=pw$('pwAddDiv').value,team=pw$('pwAddTeam').value;
 const vals=rows("SELECT da_code,nama_da FROM sales WHERE (?='' OR upper(depo)=upper(?)) AND (?='' OR upper(divisi)=upper(?)) AND (?='' OR upper(team)=upper(?)) ORDER BY display_order,rowid",[depo,depo,div,div,team,team]).map(x=>({value:x.da_code,label:`${x.da_code}${x.nama_da?' — '+x.nama_da:''}`}));
 const asis=pw$('pwAddDAAsis').value,tobe=pw$('pwAddDATobe').value;
 pwFillSelect('pwAddDAAsis',vals,'Pilih DA ASIS',asis);pwFillSelect('pwAddDATobe',vals,'Pilih DA TOBE',tobe||asis);
 if(pw$('pwAddDAAsis').value&&!pw$('pwAddDATobe').value)pw$('pwAddDATobe').value=pw$('pwAddDAAsis').value;
 const bp=Number(val("SELECT COUNT(*) n FROM sales WHERE (?='' OR upper(depo)=upper(?)) AND (?='' OR upper(divisi)=upper(?)) AND (?='' OR upper(team)=upper(?))",[depo,depo,div,div,team,team]).n||0);
 pw$('pwAddBP').value=bp||'';
}
function pwAddArea(){
 try{
  pwRequireDB();const o={wil:pw$('pwAddWil').value.trim(),depo:pw$('pwAddDepo').value, kec1:pw$('pwAddKec1').value.trim(),kec2:pw$('pwAddKec2').value.trim(),kemendagri:pw$('pwAddKemendagri').value.trim(),podes:pw$('pwAddPodes').value.trim(),div:pw$('pwAddDiv').value,team:pw$('pwAddTeam').value,da:pwDaCode(pw$('pwAddDAAsis').value),tobe:pwDaCode(pw$('pwAddDATobe').value),bp:pw$('pwAddBP').value.trim()};
  if(!o.depo||!o.div||!o.team||!o.da||!o.tobe)throw new Error('Depo, Divisi, Tim, Kode DA ASIS, dan Kode DA TOBE harus dipilih dari Master Sales.');
  if(!o.kec1&&!o.kec2)throw new Error('Nama kecamatan harus diisi.');
  const valid=rows('SELECT da_code FROM sales WHERE upper(depo)=upper(?) AND upper(divisi)=upper(?) AND upper(team)=upper(?)',[o.depo,o.div,o.team]).map(x=>String(x.da_code));
  if(!valid.includes(o.da)||!valid.includes(o.tobe))throw new Error('Kode DA tidak sesuai dengan pilihan Depo, Divisi, dan Tim pada Master Sales.');
  const existing=rows('SELECT kec1,kec2 FROM pw_area_map WHERE active=1 AND upper(depo)=upper(?) AND upper(divisi)=upper(?) AND upper(team)=upper(?)',[o.depo,o.div,o.team]);
  const newKecs=[pwDistrictKey(o.kec1),pwDistrictKey(o.kec2)].filter(Boolean);
  if(existing.some(x=>[pwDistrictKey(x.kec1),pwDistrictKey(x.kec2)].some(k=>k&&newKecs.includes(k))))throw new Error('Pemetaan kecamatan untuk depo/divisi/tim ini sudah ada. Gunakan Perubahan Area untuk mengubah DA TOBE.');
  db.run('INSERT INTO pw_area_map(wil,depo,kec1,kec2,kemendagri,podes,divisi,team,da_asis,da_tobe,applied_da_tobe,bp,active,source_order,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1,999999,?)',[o.wil,o.depo,o.kec1,o.kec2,o.kemendagri,o.podes,o.div,o.team,o.da,o.tobe,o.da,o.bp,pwNow()]);
  persist().then(()=>{pw$('pwAreaAddPanel').classList.remove('show');pwRefreshAll();toast('Pemetaan baru ditambahkan.');});
 }catch(e){alert('Tidak dapat menambah pemetaan: '+e.message)}
}
function pwSetAreaDA(mapId,value){
 const m=val('SELECT da_asis,divisi,team,depo FROM pw_area_map WHERE id=?',[mapId]);if(!m.divisi)return;
 const options=rows('SELECT da_code FROM sales WHERE upper(divisi)=upper(?) AND upper(team)=upper(?) AND upper(depo)=upper(?)',[m.divisi,m.team,m.depo]).map(x=>String(x.da_code));
 const da=pwDaCode(value);if(!da)return;
 if(options.length&&!options.includes(da)){alert('Pilih DA dari Master Sales pada divisi dan tim yang sama.');pwRenderArea();return;}
 db.run('UPDATE pw_area_map SET da_tobe=?,updated_at=? WHERE id=?',[da,pwNow(),mapId]);pwRenderArea();
}
function pwDeleteArea(ids){if(!ids)return;if(!confirm('Hapus seluruh pemetaan cover pada kecamatan ini? Tindakan ini hanya menghapus data modul DA-KEC.'))return;const list=ids.split(',').map(Number).filter(Number.isFinite);list.forEach(id=>db.run('UPDATE pw_area_map SET active=0,updated_at=? WHERE id=?',[pwNow(),id]));persist().then(()=>{pwRefreshAll();toast('Pemetaan area dinonaktifkan.')});}
let pwDetailType='pecah',pwDetailPage=0,pwDetailLastRows=[],pwDetailLastHeaders=[];
let pwDetailFilterCacheStamp='';
let pwDetailCacheStamp='';
let pwDetailCacheReady=false;
let pwDetailCachePromise=null;
let pwDetailRenderToken=0;
let pwDetailSearchTimer=null;

let pwAreaDaLookupEnabled=false; // Always reset to OFF on a fresh page load.
async function pwDownloadUsulanTemplate(){
 if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
 const workbook=new ExcelJS.Workbook();workbook.creator='Customer Data Studio';workbook.subject='Template Import Usulan Pecah Wilayah';workbook.title='Template Import Usulan';
 const ws=workbook.addWorksheet('Usulan',{views:[{state:'frozen',ySplit:1,topLeftCell:'A2'}]});
 const headers=['Kd Customer','Kd DA','Divisi','Keterangan','ACC','Keterangan data'];
 ws.addRow(headers);
 ws.addRow(['22000896','AB2','AB2','Tidak mau update KTP','Sudah','Usulan Penjualan']);
 const widths=[18,16,16,34,14,27];
 ws.columns=widths.map(w=>({width:w}));
 ws.getRow(1).font={bold:true,color:{argb:'FF1F2937'}};
 ws.getRow(1).alignment={vertical:'middle',wrapText:true};
 ws.getRow(1).height=26;
 ws.getRow(2).alignment={vertical:'middle',wrapText:true};
 ws.getRow(2).height=22;
 const yellowFill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFFF00'}};
 for(let r=2;r<=502;r++){
  ws.getRow(r).height=20;
  for(let col=1;col<=6;col++)ws.getCell(r,col).fill=yellowFill;
 }
 ws.autoFilter='A1:F1';
 const notes=workbook.addWorksheet('Aturan');
 notes.columns=[{width:26},{width:105}];
 [
  ['Aturan Import Usulan',''],
  ['Template input','Isi hanya enam kolom pada sheet Usulan. Kolom input ditandai warna kuning.'],
  ['Kolom A — Kd Customer','Input manual. Gunakan kode customer 8 digit.'],
  ['Kolom B — Kd DA','Input manual. Ini adalah Kd DA tujuan (TOBE); isi sesuai rancangan usulan.'],
  ['Kolom C — Divisi','Input manual. Berisi Divisi tujuan (TOBE) dan menjadi acuan lookup assignment di database.'],
  ['Kolom D — Keterangan','Input manual. Keterangan usulan.'],
  ['Kolom E — ACC','Input manual, misalnya Sudah atau Belum.'],
  ['Kolom F — Keterangan data','Input manual, misalnya Usulan Penjualan, Surat Kawil, atau Survey STE.'],
  ['Lookup otomatis','Aplikasi mencari data customer dan assignment berdasarkan Kd Customer serta Divisi. Hasil lookup mengisi kolom internal KODE COST, NAMA COST, ALAMAT, KEC, KEL, DA, dan Status Rute.'],
  ['DA TOBE','Kolom DA Tobe pada struktur internal mengikuti input Kd DA dari kolom B.'],
  ['Struktur Data Usulan','Walaupun template input hanya 6 kolom, aplikasi tetap menyimpan struktur Data Usulan internal lengkap 16 kolom A–P. Kolom lookup dan hasil olah dibuat otomatis.'],
  ['Baris contoh','Baris 2 adalah contoh. Ganti dengan data usulan pertama atau hapus sebelum import agar tidak ikut dihitung. Data berikutnya diisi mulai baris 3.'],
  ['Jangan diubah','Jangan mengubah nama header pada sheet Usulan agar pemetaan import berjalan otomatis.']
 ].forEach(r=>notes.addRow(r));
 notes.getRow(1).font={bold:true,size:14,color:{argb:'FF1F2937'}};
 notes.getRow(1).height=25;
 for(let r=2;r<=notes.rowCount;r++){notes.getRow(r).alignment={vertical:'top',wrapText:true};notes.getRow(r).height=32;}
 notes.getColumn(1).font={bold:true};
 const buffer=await workbook.xlsx.writeBuffer();
 const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Template_Import_Usulan.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}


async function pwDownloadRkpTemplate(){
 if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
 const wb=new ExcelJS.Workbook();wb.creator='Customer Data Studio';wb.subject='Template Import RKP Naik Turun';wb.title='Template Import RKP Naik Turun';
 const ws=wb.addWorksheet('RKP naik turun',{views:[{state:'frozen',ySplit:1,topLeftCell:'A2'}]});
 const headers=['No','Kd Customer','Nama Customer','Kecamatan','Keterangan','Divisi','Depo','Alasan','DA','RUTE','PEKAN','FLAG TIM','KODE DA','HARI KUNJUNG AB2','PEKAN KUNJUNG AB2','KETERANGAN'];
 ws.addRow(headers);
 ws.columns=[{width:8},{width:16},{width:22},{width:22},{width:20},{width:12},{width:12},{width:44},{width:13},{width:10},{width:12},{width:14},{width:38},{width:22},{width:24},{width:20}];
 ws.getRow(1).font={name:'Calibri',size:11,bold:true,color:{argb:'FF1F2937'}};
 ws.getRow(1).height=26;
 ws.getRow(1).alignment={vertical:'middle',wrapText:true};
 const yellow={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFFF00'}};
 const red={type:'pattern',pattern:'solid',fgColor:{argb:'FFFF0000'}};
 for(let r=1;r<=502;r++){
  for(let c=1;c<=11;c++)ws.getCell(r,c).fill=yellow;
  for(let c=12;c<=16;c++)ws.getCell(r,c).fill=red;
  if(r>1)ws.getRow(r).height=20;
 }
 ws.autoFilter='A1:P1';
 const note=wb.addWorksheet('Petunjuk');
 note.columns=[{width:28},{width:110}];
 [
  ['Petunjuk Import RKP Naik Turun',''],
  ['Aturan warna','Kuning = input manual. Merah = hasil rumus/lookup dari Master Sales atau hasil konversi. Saat import, aplikasi membaca A-K dan mengabaikan nilai yang diisi di L-P.'],
  ['Kolom input manual A-K','A No; B Kd Customer; C Nama Customer; D Kecamatan; E Keterangan; F Divisi; G Depo; H Alasan; I DA; J RUTE; K PEKAN.'],
  ['FLAG TIM (L)','Lookup tim ke Master Sales berdasarkan kode DA pada kolom I. OT AB2 ditulis OT2; OT AB3 ditulis OT3; BINTANG AB2 ditulis BTG AB2; BINTANG AB3 ditulis BTG AB3.'],
  ['KODE DA (M)','Lookup kode DA pada kolom I ke Master Sales, lalu ambil nama/identitas DA. Hasil mengikuti format kode DA-area-nama DA bila tersedia pada Master Sales.'],
  ['HARI KUNJUNG AB2 (N)','Konversi kolom J menjadi nama hari: 1 Senin, 2 Selasa, 3 Rabu, 4 Kamis, 5 Jumat, 6 Sabtu, 7 Minggu.'],
  ['PEKAN KUNJUNG AB2 (O)','Konversi kolom K ke format pekan: 1-3 menjadi P1-P3; 2-4 menjadi P2-P4; 1-2-3-4 menjadi P1-P2-P3-P4.'],
  ['KETERANGAN (P)','Sama dengan isian manual kolom E.'],
  ['Kolom merah','Jangan diisi manual. Kolom L-P akan dihitung/dicari oleh aplikasi saat import atau input manual.'],
  ['Header','Jangan mengubah nama header A-P agar pemetaan import berjalan otomatis.']
 ].forEach(r=>note.addRow(r));
 note.getRow(1).font={bold:true,size:14,color:{argb:'FF1F2937'}};
 note.getRow(1).height=25;
 for(let r=2;r<=note.rowCount;r++){note.getRow(r).alignment={vertical:'top',wrapText:true};note.getRow(r).height=42;}
 note.getColumn(1).font={bold:true};
 const buffer=await wb.xlsx.writeBuffer();
 const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Template_Import_Naik_Turun.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}

async function pwDownloadGabungTemplate(){
 if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
 const wb=new ExcelJS.Workbook();wb.creator='Customer Data Studio';wb.subject='Template Import Gabung';wb.title='Template Import Gabung';
 const ws=wb.addWorksheet('gabung',{views:[{state:'frozen',ySplit:1,topLeftCell:'A2'}]});
 const headers=['Kd Site','Kd Cust','DA Asis','Kd Cust Tobe','DA Tobe'];
 ws.addRow(headers);
 // Baris contoh mengikuti contoh pada file acuan; ganti/hapus sebelum import.
 [
  [222612,22445920,'221211',22462295,'221211'],
  [222612,22445920,'221230',22462295,'221230'],
  [222612,22445920,'221263',22462295,'221263'],
  [222613,22038225,'221313',22234108,'221313']
 ].forEach(r=>ws.addRow(r));
 ws.columns=[{width:16},{width:18},{width:16},{width:20},{width:16}];
 ws.getRow(1).font={bold:true,color:{argb:'FF1F2937'}};
 ws.getRow(1).alignment={vertical:'middle',wrapText:true};
 ws.getRow(1).height=26;
 const yellow={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFFF00'}};
 for(let r=2;r<=502;r++){
  ws.getRow(r).height=20;
  for(let c=1;c<=5;c++)ws.getCell(r,c).fill=yellow;
 }
 ws.autoFilter='A1:E1';
 const note=wb.addWorksheet('Petunjuk');
 note.columns=[{width:25},{width:105}];
 [
  ['Aturan Import Gabung',''],
  ['Format input','Isi hanya lima kolom manual pada sheet gabung. Semua kolom input ditandai warna kuning.'],
  ['A — Kd Site','Input manual. Kode site/depo sesuai data yang akan diproses.'],
  ['B — Kd Cust','Input manual. Kode customer ASIS.'],
  ['C — DA Asis','Input manual. Kode DA ASIS.'],
  ['D — Kd Cust Tobe','Input manual. Kode customer tujuan hasil penggabungan.'],
  ['E — DA Tobe','Input manual. Kode DA tujuan.'],
  ['F — Keterangan','Dibentuk otomatis: kalimat "GABUNG DL ke " + Kd Cust Tobe + "-" + Nama Cust Tobe.'],
  ['G — Kd Cust asis','Dibentuk otomatis dengan menyalin nilai Kd Cust dari kolom B.'],
  ['H — Nama Cust Tobe','Lookup Kd Cust Tobe pada database customer dan mengambil nama customer.'],
  ['Struktur data internal','Walaupun template hanya berisi lima kolom, aplikasi tetap menyimpan hasil olahan F–H pada struktur data Gabung internal.'],
  ['Identitas anti-duplikat','Satu baris dianggap sama hanya bila Kd Site, Kd Cust, DA Asis, Kd Cust Tobe, dan DA Tobe semuanya sama. Jika satu saja berbeda, simpan sebagai baris berbeda.'],
  ['Baris contoh','Baris 2–5 adalah contoh sesuai file acuan. Ganti/hapus sebelum import agar tidak ikut dihitung. Data baru dapat diisi mulai baris 6.'],
  ['Jangan diubah','Jangan mengganti nama header di sheet gabung agar pemetaan import berjalan otomatis.']
 ].forEach(r=>note.addRow(r));
 note.getRow(1).font={bold:true,size:14,color:{argb:'FF1F2937'}};
 note.getRow(1).height=25;
 for(let r=2;r<=note.rowCount;r++){note.getRow(r).alignment={vertical:'top',wrapText:true};note.getRow(r).height=32;}
 note.getColumn(1).font={bold:true};
 const buffer=await wb.xlsx.writeBuffer();
 const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Template_Import_Gabung.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
async function pwDownloadTemplate(module){
 if(module==='area'){try{await pwDownloadAreaTemplate()}catch(e){alert('Tidak dapat membuat Template Area Kecamatan: '+e.message)}return}
 if(module==='usulan'){try{await pwDownloadUsulanTemplate()}catch(e){alert('Tidak dapat membuat Template Usulan: '+e.message)}return}
 if(module==='naikturun'){try{await pwDownloadRkpTemplate()}catch(e){alert('Tidak dapat membuat Template RKP: '+e.message)}return}
 if(module==='gabung'){try{await pwDownloadGabungTemplate()}catch(e){alert('Tidak dapat membuat Template Gabung: '+e.message)}return}
 if(!window.XLSX)return alert('Library Excel belum siap. Periksa koneksi internet.');
 const defs={
  naikturun:{name:'RKP naik turun',headers:['No','Kd Customer','Nama Customer','Kecamatan','Keterangan','Divisi','Depo','Alasan','DA','RUTE','PEKAN','FLAG TIM','KODE DA','HARI KUNJUNG AB2','PEKAN KUNJUNG AB2','KETERANGAN'],notes:['Isi hanya customer yang diusulkan naik/turun.','Kd Customer dapat mengikuti format sumber, misalnya AB2#22445903.','KODE DA adalah kode DA TOBE.']},
  gabung:{name:'gabung',headers:['Kd Site','Kd Cust','DA Asis','Kd Cust Tobe','DA Tobe'],notes:['Isi lima kolom manual saja; kolom hasil dibuat otomatis oleh aplikasi.']}
 };
 const wb=XLSX.utils.book_new();
 if(module==='area'){
  const data=[[null,null,1,null,null,2,null,3,null,7,9,null,null,null,null,null,null],['Wil','Depo','Nama Kecamatan1','Nama Kecamatan2',null,'PODES',null,'COVER',null,null,null,null,'LL',null,null,null,null],[null,null,null,null,null,null,'72-BINTANG AB2','A5-TIM OT AB2','73-BINTANG AB3','A6-TIM OT AB3','08-A11 AB4 NEW',null,'AB2','AB3','AB4',null,null],['HAPUS PETUNJUK INI — DATA DIMULAI BARIS 4']];
  const ws=XLSX.utils.aoa_to_sheet(data);ws['!cols']=[{wch:12},{wch:16},{wch:24},{wch:24},{wch:3},{wch:14},{wch:25},{wch:25},{wch:25},{wch:25},{wch:25},{wch:3},{wch:12},{wch:12},{wch:12},{wch:3},{wch:20}];
  XLSX.utils.book_append_sheet(wb,ws,'DA-KEC');
  const note=XLSX.utils.aoa_to_sheet([['Petunjuk Import DA-KEC'],['Pertahankan tiga baris header seperti contoh.'],['Data kecamatan mulai baris 4. Hapus teks petunjuk pada sel A4 sebelum mengisi data.'],['Kolom G-K berisi kode DA cover: Bintang AB2, OT AB2, Bintang AB3, OT AB3, dan AB4.'],['Kode DA sebaiknya dipilih dari Master Sales aplikasi.']]);XLSX.utils.book_append_sheet(wb,note,'Petunjuk');
 }else{
  const d=defs[module],ws=XLSX.utils.aoa_to_sheet([d.headers]);ws['!cols']=d.headers.map(h=>({wch:Math.min(36,Math.max(14,h.length+3))}));ws['!freeze']={xSplit:0,ySplit:1,topLeftCell:'A2',activePane:'bottomLeft',state:'frozen'};XLSX.utils.book_append_sheet(wb,ws,d.name);
  const note=XLSX.utils.aoa_to_sheet([[`Petunjuk Import ${d.name}`],...d.notes.map(x=>[x]),['Jangan mengubah nama header pada sheet sumber.']]);note['!cols']=[{wch:100}];XLSX.utils.book_append_sheet(wb,note,'Petunjuk');
 }
 const filename={usulan:'Template_Import_Usulan.xlsx',naikturun:'Template_Import_Naik_Turun.xlsx',gabung:'Template_Import_Gabung.xlsx',area:'Template_Import_DA_KEC.xlsx'}[module];
 XLSX.writeFile(wb,filename);
}
function pwDetailSql(type){
 const areaMapId=`(SELECT m.id FROM pw_area_map m
  WHERE m.active=1
   AND upper(trim(m.divisi))=upper(trim(a.divisi))
   AND upper(trim(m.team))=upper(trim(a.team))
   AND upper(trim(m.depo))=upper(trim(a.depo))
   AND upper(trim(substr(m.kec2,instr(m.kec2,'-')+1)))=upper(trim(substr(a.kecamatan,instr(a.kecamatan,'-')+1)))
  ORDER BY m.id DESC LIMIT 1)`;
 const areaMapDa=`(SELECT m.da_tobe FROM pw_area_map m WHERE m.id=${areaMapId})`;
 const areaApproval=`EXISTS(
  SELECT 1 FROM pw_area_adjustment_approval ap
  WHERE ap.assignment_id=a.assignment_id
   AND ap.map_id=${areaMapId}
   AND ap.customer_code=a.customer_code
   AND upper(trim(ap.divisi))=upper(trim(a.divisi))
   AND trim(COALESCE(ap.da_tobe,''))=trim(COALESCE(${areaMapDa},''))
   AND ap.approval_status='ACC'
 )`;
 const areaRejected=`EXISTS(
  SELECT 1 FROM pw_area_adjustment_approval ap
  WHERE ap.assignment_id=a.assignment_id
   AND ap.map_id=${areaMapId}
   AND ap.customer_code=a.customer_code
   AND upper(trim(ap.divisi))=upper(trim(a.divisi))
   AND trim(COALESCE(ap.da_tobe,''))=trim(COALESCE(${areaMapDa},''))
   AND ap.approval_status='DITOLAK'
 )`;
 const hasRkp=`EXISTS(SELECT 1 FROM pw_records rx
  WHERE rx.module='naikturun' AND rx.customer_code=a.customer_code
   AND upper(trim(rx.divisi))=upper(trim(a.divisi)))`;
 const areaPending=`CASE WHEN ${areaMapId} IS NOT NULL
  AND trim(COALESCE(${areaMapDa},''))<>trim(COALESCE(a.da_code,''))
  AND NOT ${areaApproval} AND NOT ${areaRejected} AND NOT ${hasRkp}
  THEN 1 ELSE 0 END`;
 const areaRejectedFlag=`CASE WHEN ${areaMapId} IS NOT NULL
  AND trim(COALESCE(${areaMapDa},''))<>trim(COALESCE(a.da_code,''))
  AND ${areaRejected} AND NOT ${hasRkp}
  THEN 1 ELSE 0 END`;
 // ON = apply the mapped DA to all eligible matching assignments.
 // OFF = only apply the mapped DA to customers individually marked ACC Pusat.
 const areaDaLookupExpr=pwAreaDaLookupEnabled
  ?`COALESCE(NULLIF(${areaMapDa},''),a.da_code)`
  :`CASE WHEN ${areaApproval} THEN COALESCE(NULLIF(${areaMapDa},''),a.da_code) ELSE a.da_code END`;
 const areaPendingEffective=pwAreaDaLookupEnabled?'0':areaPending;
 const areaRejectedEffective=pwAreaDaLookupEnabled?'0':areaRejectedFlag;
 if(type==='dbnaik')return `WITH active AS (
   SELECT * FROM assignments
   WHERE upper(trim(divisi)) IN ('AB2','AB3')
    AND CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6
    AND (instr(' '||replace(upper(trim(team)),'-',' ')||' ',' BINTANG ')>0 OR instr(' '||replace(upper(trim(team)),'-',' ')||' ',' OT ')>0)
  ), cust AS (
   SELECT customer_code,MAX(customer_label) customer_label
   FROM active GROUP BY customer_code
  ), a2 AS (
   SELECT customer_code,MIN(assignment_id) aid FROM active WHERE upper(trim(divisi))='AB2' GROUP BY customer_code
  ), a3 AS (
   SELECT customer_code,MIN(assignment_id) aid FROM active WHERE upper(trim(divisi))='AB3' GROUP BY customer_code
  )
  SELECT c.customer_code,c.customer_label,
   a2r.depo AS ab2_depo_asis,a2r.team AS ab2_flag_asis,a2r.da_code AS ab2_da_asis,a2r.hp AS ab2_hari_asis,a2r.minggu AS ab2_pekan_asis,
   COALESCE(NULLIF(r2.depo,''),a2r.depo) AS ab2_depo_tobe,COALESCE(NULLIF(r2.team,''),a2r.team) AS ab2_flag_tobe,COALESCE(NULLIF(r2.da_tobe,''),a2r.da_code) AS ab2_da_tobe,COALESCE(NULLIF(r2.rute_tobe,''),a2r.hp) AS ab2_hari_tobe,COALESCE(NULLIF(r2.pekan_tobe,''),a2r.minggu) AS ab2_pekan_tobe,
   a3r.depo AS ab3_depo_asis,a3r.team AS ab3_flag_asis,a3r.da_code AS ab3_da_asis,a3r.hp AS ab3_hari_asis,a3r.minggu AS ab3_pekan_asis,
   COALESCE(NULLIF(r3.depo,''),a3r.depo) AS ab3_depo_tobe,COALESCE(NULLIF(r3.team,''),a3r.team) AS ab3_flag_tobe,COALESCE(NULLIF(r3.da_tobe,''),a3r.da_code) AS ab3_da_tobe,COALESCE(NULLIF(r3.rute_tobe,''),a3r.hp) AS ab3_hari_tobe,COALESCE(NULLIF(r3.pekan_tobe,''),a3r.minggu) AS ab3_pekan_tobe,
   CASE WHEN r2.id IS NOT NULL OR r3.id IS NOT NULL THEN 'Ada di RKP' ELSE 'TOBE = ASIS' END AS sumber_tobe
  FROM cust c LEFT JOIN a2 ON a2.customer_code=c.customer_code LEFT JOIN assignments a2r ON a2r.assignment_id=a2.aid
  LEFT JOIN a3 ON a3.customer_code=c.customer_code LEFT JOIN assignments a3r ON a3r.assignment_id=a3.aid
  LEFT JOIN pw_records r2 ON r2.module='naikturun' AND r2.customer_code=c.customer_code AND upper(trim(r2.divisi))='AB2'
  LEFT JOIN pw_records r3 ON r3.module='naikturun' AND r3.customer_code=c.customer_code AND upper(trim(r3.divisi))='AB3'`;
 if(type==='pecah')return `SELECT a.assignment_id,a.customer_code,a.customer_label,a.alamat,a.kecamatan,a.kelurahan,a.lk,a.nuk,a.hp,a.minggu,a.da_code AS da_asis,a.nama_da,a.urut,a.gps,a.hb,c.no_identitas,a.status_customer,a.tipe_rute,a.depo,a.area,a.team,a.divisi,
  COALESCE(NULLIF((SELECT r.da_tobe FROM pw_records r WHERE r.module='naikturun' AND r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi)) ORDER BY r.id DESC LIMIT 1),''),${areaDaLookupExpr}) AS da_tobe,
  ${areaMapId} AS area_map_id,${areaMapDa} AS area_da_candidate,${areaPendingEffective} AS area_da_pending,${areaRejectedEffective} AS area_da_rejected,
  CASE WHEN ${areaApproval} THEN 1 ELSE 0 END AS area_da_approved,
  CASE WHEN ${pwAreaDaLookupEnabled?'1=1':'1=0'} AND ${areaMapId} IS NOT NULL AND trim(COALESCE(${areaMapDa},''))<>trim(COALESCE(a.da_code,'')) AND NOT ${hasRkp} THEN 1 ELSE 0 END AS area_da_bulk,
  a.hp AS rute_asis,COALESCE(NULLIF((SELECT r.rute_tobe FROM pw_records r WHERE r.module='naikturun' AND r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi)) ORDER BY r.id DESC LIMIT 1),''),a.hp) AS rute_tobe,
  a.minggu AS pekan_asis,COALESCE(NULLIF((SELECT r.pekan_tobe FROM pw_records r WHERE r.module='naikturun' AND r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi)) ORDER BY r.id DESC LIMIT 1),''),a.minggu) AS pekan_tobe,
  (SELECT u.reason FROM pw_records u WHERE u.module='usulan' AND u.customer_code=a.customer_code AND upper(trim(u.divisi))=upper(trim(a.divisi)) ORDER BY u.id DESC LIMIT 1) AS usulan,
  (SELECT g.customer_tobe_code FROM pw_records g WHERE g.module='gabung' AND g.customer_code=a.customer_code ORDER BY g.id DESC LIMIT 1) AS gabung_ke,
  (SELECT COUNT(*) FROM assignments z WHERE z.customer_code=a.customer_code AND upper(trim(z.divisi))=upper(trim(a.divisi))) AS cover_duplicate_count,
  (SELECT COUNT(*) FROM assignments z WHERE z.da_code=a.da_code AND z.hp=a.hp AND z.minggu=a.minggu AND z.kecamatan=a.kecamatan) AS ll_asis_count,
  (SELECT COUNT(*) FROM assignments z WHERE z.da_code=COALESCE(NULLIF((SELECT r.da_tobe FROM pw_records r WHERE r.module='naikturun' AND r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi)) ORDER BY r.id DESC LIMIT 1),''),${areaDaLookupExpr}) AND z.hp=a.hp AND z.minggu=a.minggu AND z.kecamatan=a.kecamatan) AS ll_tobe_count,
  TRIM((CASE WHEN EXISTS(SELECT 1 FROM pw_records g WHERE g.module='gabung' AND g.customer_code=a.customer_code) THEN 'Gabung · ' ELSE '' END)||
       (CASE WHEN EXISTS(SELECT 1 FROM pw_records u WHERE u.module='usulan' AND u.customer_code=a.customer_code AND upper(trim(u.divisi))=upper(trim(a.divisi))) THEN 'Usulan · ' ELSE '' END)||
       (CASE WHEN ${areaPendingEffective}=1 THEN 'Perubahan Area · MENUNGGU ACC PUSAT · ' WHEN ${areaRejectedEffective}=1 THEN 'Perubahan Area · DITOLAK PUSAT · ' WHEN ${areaApproval} THEN 'Perubahan Area · ACC PUSAT · ' ELSE '' END)||
       (CASE WHEN EXISTS(SELECT 1 FROM pw_records r WHERE r.module='naikturun' AND r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi))) THEN 'Naik Turun' ELSE '' END)) AS sumber_proses
  FROM assignments a
  LEFT JOIN customers c ON c.customer_code=a.customer_code
  WHERE CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6
  AND ((upper(trim(a.divisi)) IN ('AB2','AB3') AND
       (instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' BINTANG ')>0 OR instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' OT ')>0))
    OR upper(trim(a.divisi))='AB4' OR upper(trim(a.divisi))='SPC BB')`;
 return '';
}
function pwDetailHeaders(type){
 if(type==='rkp')return ['No','Kd Customer','Nama Customer','Kecamatan','Keterangan','Divisi','Depo','Alasan','DA','RUTE','PEKAN','FLAG TIM','KODE DA','HARI KUNJUNG AB2','PEKAN KUNJUNG AB2','KETERANGAN'];
 if(type==='usulan')return ['Kunci Lookup','Kd Customer','Kd DA','Divisi','KODE COST','NAMA COST','ALAMAT','KEC','KEL','DA','DA Tobe','Keterangan','ACC','Keterangan di simulasi','Keterangan data','Status Rute'];
 if(type==='gabung')return ['Kode Site','Customer ASIS','DA ASIS','Customer TOBE','DA TOBE','Nama TOBE','Keterangan','Detail','Aksi'];
 if(type==='dbnaik')return ['Kode Customer','Nama Customer','AB2 Depo ASIS','AB2 Flag ASIS','AB2 DA ASIS','AB2 Hari ASIS','AB2 Pekan ASIS','AB2 Flag TOBE','AB2 DA TOBE','AB2 Hari TOBE', 'AB2 Pekan TOBE','AB3 Depo ASIS','AB3 Flag ASIS','AB3 DA ASIS','AB3 Hari ASIS','AB3 Pekan ASIS','AB3 Depo TOBE','AB3 Flag TOBE','AB3 DA TOBE','AB3 Hari TOBE','AB3 Pekan TOBE','Sumber TOBE','Detail'];
 return ["DA + KECAMATAN", "DIVISI + CUSTOMER", "Customer", "Nama Customer", "Alamat", "Kecamatan", "Kelurahan", "LK", "NUK", "HP", "Minggu", "DA", "Kd DA", "DEPO", "AREA", "TEAM", "URUT", "Titik GPS", "HB", "No. Identitas", "Status Customer", "Tipe Rute", "DIV", "TGL FAKTUR", "TGL JATEM", "DA ASAL", "LPD", "DA", "RUTE", "PEKAN", "Hasil", "Keterangan", "As is", "Tobe", "DA TOBE", "R TOBE", "P TOBE", "PROSES", "Identifikasi", "Cek Final ACC", "Keputusan PROSES", "Cek Dobel rute", "data OMS", "Rt2 2023", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des", "RO Okt-Des", "Max Okt-Des", "Rt2 Okt-Des", "SC", null, "TXF", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "URUT KEC", "DA", "R", "P", "BAGI RUTE", "LL/RUTE", null, "NO", "NO COST", "NAMA COST", "ALAMAT", "KEC", "KEL", "LK", "TIPE", "RUTE", "PEKAN", "DA", "KODE DA", "DEPO", "AREA", "TEAM", null, "DA TO BE", null, "RUTE", "PEKAN", "DEPO", "AREA", "TEAM", "KET", null];
}
function pwDetailSearchWhere(type){
 const clauses=[],params=[];
 const q=pw$('pwDetailSearch').value.trim();
 if(q){
  const like='%'+q+'%';
  if(type==='usulan'||type==='gabung'||type==='rkp'){clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR divisi LIKE ? OR reason LIKE ? OR raw_json LIKE ?)');params.push(like,like,like,like,like);}
  else if(type==='dbnaik'){clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR ab2_da_asis LIKE ? OR ab2_da_tobe LIKE ? OR ab3_da_asis LIKE ? OR ab3_da_tobe LIKE ?)');params.push(like,like,like,like,like,like);}
  else {clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR depo LIKE ? OR divisi LIKE ? OR team LIKE ? OR kecamatan LIKE ? OR da_asis LIKE ? OR da_tobe LIKE ? OR sumber_proses LIKE ?)');params.push(like,like,like,like,like,like,like,like,like);}
 }
 if(type==='pecah'){
  const proc="(CASE WHEN area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN gabung_ke IS NOT NULL AND trim(gabung_ke)<>'' THEN 'GB' WHEN usulan IS NOT NULL AND trim(usulan)<>'' THEN CASE WHEN lower(usulan) LIKE '%bangkrut%' OR lower(usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN da_tobe<>da_asis THEN 'PW' WHEN CAST(rute_tobe AS TEXT)<>CAST(rute_asis AS TEXT) OR CAST(pekan_tobe AS TEXT)<>CAST(pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)";
  const selected=[['pwFilterDepo','depo'],['pwFilterDA','nama_da'],['pwFilterLPD',"''"],['pwFilterProses',proc],['pwFilterIdentifikasi','sumber_proses'],['pwFilterFinalAcc',"'-'"],['pwFilterKeputusan',proc]];
  selected.forEach(([id,col])=>{const v=pw$(id)?.value;if(v!==undefined&&v!==''){clauses.push(`COALESCE(CAST(${col} AS TEXT),'')=?`);params.push(v);}});
 }
 return {sql:clauses.length?' WHERE '+clauses.join(' AND '):'',params};
}

function pwAreaApprovalCandidates(){
 pwRequireDB();
 return rows(`SELECT a.assignment_id,a.customer_code,a.customer_label,a.divisi,a.team,a.depo,a.kecamatan,
  a.da_code da_asis,m.da_tobe da_tobe,m.id map_id,
  COALESCE(ap.approval_status,'PENDING') approval_status,COALESCE(ap.approval_ref,'') approval_ref
 FROM assignments a
 JOIN pw_area_map m ON m.active=1
  AND upper(trim(m.divisi))=upper(trim(a.divisi))
  AND upper(trim(m.team))=upper(trim(a.team))
  AND upper(trim(m.depo))=upper(trim(a.depo))
  AND upper(trim(substr(m.kec2,instr(m.kec2,'-')+1)))=upper(trim(substr(a.kecamatan,instr(a.kecamatan,'-')+1)))
 LEFT JOIN pw_area_adjustment_approval ap ON ap.assignment_id=a.assignment_id AND ap.map_id=m.id
  AND ap.customer_code=a.customer_code AND upper(trim(ap.divisi))=upper(trim(a.divisi))
  AND trim(COALESCE(ap.da_tobe,''))=trim(COALESCE(m.da_tobe,''))
 WHERE m.da_tobe IS NOT NULL AND trim(m.da_tobe)<>''
  AND trim(m.da_tobe)<>trim(a.da_code)
  AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6
  AND upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')
  AND ((upper(trim(a.divisi)) IN ('AB2','AB3') AND
       (instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' BINTANG ')>0
        OR instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' OT ')>0))
       OR upper(trim(a.divisi)) IN ('AB4','SPC BB'))
  AND NOT EXISTS(SELECT 1 FROM pw_records r WHERE r.module='naikturun'
   AND r.customer_code=a.customer_code AND upper(trim(r.divisi))=upper(trim(a.divisi)))
 ORDER BY CASE upper(trim(COALESCE(a.depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, a.depo COLLATE NOCASE,CASE upper(trim(a.divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 ELSE 4 END,
  a.team,a.kecamatan,a.customer_code`);
}
function pwRenderAreaApprovalRows(){
 const all=pwAreaApprovalCandidates(),query=pwNorm(pw$('pwAreaApprovalSearch')?.value||'');
 const filtered=query?all.filter(x=>pwNorm([x.customer_code,x.customer_label,x.depo,x.divisi,x.team,x.kecamatan,x.da_asis,x.da_tobe].join(' ')).includes(query)):all;
 pw$('pwAreaApprovalSummary').textContent=`${all.length} calon penyesuaian · ${all.filter(x=>x.approval_status==='ACC').length} ACC · ${all.filter(x=>x.approval_status==='PENDING').length} menunggu · ${all.filter(x=>x.approval_status==='DITOLAK').length} ditolak`;
 pw$('pwAreaApprovalRows').innerHTML=filtered.length?filtered.map(x=>`<tr data-area-approval-row data-assignment="${x.assignment_id}" data-map="${x.map_id}">
  <td>${pwEscape(x.customer_code)}</td><td>${pwEscape(x.customer_label)}</td><td>${pwEscape(x.depo)}</td>
  <td>${pwEscape(x.divisi)}<br><span class="pw-muted">${pwEscape(x.team)}</span></td><td>${pwEscape(x.kecamatan)}</td>
  <td>${pwEscape(x.da_asis)}</td><td><b>${pwEscape(x.da_tobe)}</b></td>
  <td><select data-area-approval-status><option value="PENDING" ${x.approval_status==='PENDING'?'selected':''}>Menunggu ACC</option><option value="ACC" ${x.approval_status==='ACC'?'selected':''}>ACC Pusat</option><option value="DITOLAK" ${x.approval_status==='DITOLAK'?'selected':''}>Ditolak</option></select></td>
  <td><input data-area-approval-ref value="${pwEscape(x.approval_ref||'')}" placeholder="Nomor surat / referensi ACC"></td>
  </tr>`).join(''):'<tr><td colspan="9" class="pw-empty">Tidak ada customer yang membutuhkan penyesuaian DA-KEC.</td></tr>';
 pw$('pwAreaApprovalError').textContent='';
}
function pwOpenAreaApprovalModal(){
 try{pwRequireDB();pwRenderAreaApprovalRows();pw$('pwAreaApprovalModal').classList.add('show')}
 catch(e){alert('Tidak dapat membuka daftar persetujuan: '+(e.message||e))}
}
function pwCloseAreaApprovalModal(){pw$('pwAreaApprovalModal').classList.remove('show')}

async function pwSaveAreaApprovalRows(){
 const err=pw$('pwAreaApprovalError');
 try{
  pwRequireDB();
  const trs=[...pw$('pwAreaApprovalRows').querySelectorAll('tr[data-area-approval-row]')];
  if(!trs.length){toast('Tidak ada perubahan persetujuan untuk disimpan.');return}
  const candidates=pwAreaApprovalCandidates();
  const byKey=new Map(candidates.map(x=>[`${x.assignment_id}|${x.map_id}`,x]));
  const changes=[];
  for(const tr of trs){
   const assignmentId=Number(tr.dataset.assignment),mapId=Number(tr.dataset.map);
   const status=tr.querySelector('[data-area-approval-status]').value;
   const reference=tr.querySelector('[data-area-approval-ref]').value.trim();
   const c=byKey.get(`${assignmentId}|${mapId}`);
   if(!c)throw new Error(`Kandidat ${tr.dataset.assignment} sudah berubah. Muat ulang sebelum menyimpan.`);
   if(status==='ACC'&&!reference)throw new Error(`Referensi ACC wajib diisi untuk customer ${c.customer_code}.`);
   changes.push({c,status,reference});
  }
  const now=pwNow();
  db.run('BEGIN');
  try{
   for(const x of changes){
    const c=x.c;
    db.run(`INSERT INTO pw_area_adjustment_approval
     (assignment_id,map_id,customer_code,divisi,depo,team,kecamatan,da_asis,da_tobe,approval_status,approval_ref,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(assignment_id,map_id) DO UPDATE SET customer_code=excluded.customer_code,divisi=excluded.divisi,
      depo=excluded.depo,team=excluded.team,kecamatan=excluded.kecamatan,da_asis=excluded.da_asis,
      da_tobe=excluded.da_tobe,approval_status=excluded.approval_status,approval_ref=excluded.approval_ref,updated_at=excluded.updated_at`,
     [c.assignment_id,c.map_id,c.customer_code,c.divisi,c.depo,c.team,c.kecamatan,c.da_asis,c.da_tobe,x.status,x.reference,now]);
   }
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
  await persist();
  pwRenderAreaApprovalRows();
  if(pwDetailType==='pecah')pwRenderDetail();
  toast(`${changes.length} persetujuan berhasil disimpan.`);
 }catch(e){if(err)err.textContent=e.message||String(e)}
}

function pwUpdateAreaLookupUi(){
 const enabled=!!pwAreaDaLookupEnabled,toggle=pw$('pwAreaDaLookupToggle'),badge=pw$('pwAreaDaLookupState'),info=pw$('pwAreaDaSafetyInfo');
 if(toggle)toggle.checked=enabled;
 if(badge){badge.textContent=enabled?'ON':'OFF';badge.className='pw-pill '+(enabled?'ok':'warn')}
 if(info)info.textContent=enabled
  ?'ON: semua customer yang cocok dengan pemetaan DA-KEC menerima DA TOBE tanpa persetujuan satu per satu.'
  :'OFF: DA-KEC tidak mengubah DA TOBE. Customer dengan usulan penyesuaian tetap ditandai menunggu ACC Pusat.';
 const bar=pw$('pwAreaDaSafetyBar');if(bar)bar.style.display=pwDetailType==='pecah'?'flex':'none';
}
function pwSetAreaLookupEnabled(enabled){
 if(enabled&&!confirm('Aktifkan lookup DA-KEC? Semua customer yang cocok dengan pemetaan DA-KEC akan menerima DA TOBE secara massal tanpa ACC satu per satu.')){pwAreaDaLookupEnabled=false;pwUpdateAreaLookupUi();return}
 pwAreaDaLookupEnabled=!!enabled;pwUpdateAreaLookupUi();if(pwDetailType==='pecah')pwRenderDetail();
}


function pwPopulateDetailFilters(force=false){
 if(pwDetailType!=='pecah'||!db||!pwDetailCacheReady)return;
 const stamp=pwDetailCacheStamp;
 if(!force&&stamp&&stamp===pwDetailFilterCacheStamp)return;
 const proc="(CASE WHEN area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN gabung_ke IS NOT NULL AND trim(gabung_ke)<>'' THEN 'GB' WHEN usulan IS NOT NULL AND trim(usulan)<>'' THEN CASE WHEN lower(usulan) LIKE '%bangkrut%' OR lower(usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN da_tobe<>da_asis THEN 'PW' WHEN CAST(rute_tobe AS TEXT)<>CAST(rute_asis AS TEXT) OR CAST(pekan_tobe AS TEXT)<>CAST(pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)";
 const defs=[
  ['pwFilterDepo','depo','Semua Depo'],
  ['pwFilterDA','nama_da','Semua DA'],
  ['pwFilterLPD',"''",'Semua LPD'],
  ['pwFilterProses',proc,'Semua Proses'],
  ['pwFilterIdentifikasi','sumber_proses','Semua Identifikasi'],
  ['pwFilterFinalAcc',"'-'",'Semua Final ACC'],
  ['pwFilterKeputusan',proc,'Semua Keputusan']
 ];
 defs.forEach(([id,expr,placeholder])=>{
  const el=pw$(id);if(!el)return;
  const prior=el.value;let vals=[];
  try{
   if(id==='pwFilterLPD')vals=[];
   else if(id==='pwFilterDA'){
    vals=rows(`SELECT COALESCE(NULLIF(trim(nama_da),''),'(Kosong)') v
      FROM pw_detail_cache GROUP BY COALESCE(NULLIF(trim(nama_da),''),'(Kosong)')
      ORDER BY MIN(da_order),MIN(da_asis) LIMIT 300`).map(x=>x.v);
   }else{
    vals=rows(`SELECT DISTINCT COALESCE(NULLIF(trim(CAST(${expr} AS TEXT)),''),'(Kosong)') v
      FROM pw_detail_cache ORDER BY v LIMIT 300`).map(x=>x.v);
   }
  }catch(e){console.warn('Filter '+id,e)}
  el.innerHTML=`<option value="">${placeholder}</option>`+vals.map(v=>`<option value="${pwEscape(v==='(Kosong)'?'':v)}">${pwEscape(v)}</option>`).join('');
  if([...el.options].some(o=>o.value===prior))el.value=prior;
 });
 pwDetailFilterCacheStamp=stamp;
}


function pwDetailChangeStamp(){
 try{return String(val('SELECT total_changes() AS n').n||0)+'|'+(pwAreaDaLookupEnabled?'1':'0')}
 catch(_){return '0|'+(pwAreaDaLookupEnabled?'1':'0')}
}
function pwDetailYield(){
 return new Promise(resolve=>setTimeout(resolve,0));
}
async function pwBuildDetailCache(){
 const batchSize=6000;
 const total=Number(val(`SELECT COUNT(*) n FROM assignments a
  WHERE CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6
   AND ((upper(trim(a.divisi)) IN ('AB2','AB3') AND
     (instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' BINTANG ')>0
      OR instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' OT ')>0))
     OR upper(trim(a.divisi)) IN ('AB4','SPC BB'))`).n||0);
 const maxRow=Number(val('SELECT COALESCE(MAX(rowid),0) n FROM assignments').n||0);
 pw$('pwDetailBadge').textContent='Menyiapkan…';
 pw$('pwDetailSummary').textContent=`Menyiapkan cache Detail Pecah Wilayah · ${total.toLocaleString('id-ID')} data`;
 pw$('pwDetailPageInfo').textContent='Membangun ringkasan dan indeks…';
 pw$('pwDetailRows').innerHTML='<tr><td colspan="40" class="pw-empty">Menyiapkan data Detail Pecah Wilayah. Proses ini dilakukan bertahap agar browser tetap responsif…</td></tr>';

 // Build one-time lookup tables. These replace repeated per-customer correlated subqueries.
 pw$('pwDetailPageInfo').textContent='Meringkas RKP Naik Turun…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_rkp;
  CREATE TEMP TABLE pw_d_rkp AS
   SELECT r.*,upper(trim(r.divisi)) AS divkey
   FROM pw_records r
   JOIN (SELECT customer_code,upper(trim(divisi)) divkey,MAX(id) max_id
         FROM pw_records WHERE module='naikturun'
         GROUP BY customer_code,upper(trim(divisi))) x ON x.max_id=r.id;
  CREATE INDEX idx_pw_d_rkp_key ON pw_d_rkp(customer_code,divkey);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Meringkas Data Usulan…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_usulan;
  CREATE TEMP TABLE pw_d_usulan AS
   SELECT r.*,upper(trim(r.divisi)) AS divkey
   FROM pw_records r
   JOIN (SELECT customer_code,upper(trim(divisi)) divkey,MAX(id) max_id
         FROM pw_records WHERE module='usulan'
         GROUP BY customer_code,upper(trim(divisi))) x ON x.max_id=r.id;
  CREATE INDEX idx_pw_d_usulan_key ON pw_d_usulan(customer_code,divkey);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Meringkas Data Gabung…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_gabung;
  CREATE TEMP TABLE pw_d_gabung AS
   SELECT r.* FROM pw_records r
   JOIN (SELECT customer_code,MAX(id) max_id FROM pw_records
         WHERE module='gabung' GROUP BY customer_code) x ON x.max_id=r.id;
  CREATE INDEX idx_pw_d_gabung_key ON pw_d_gabung(customer_code);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Menghitung customer per cover…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_cover;
  CREATE TEMP TABLE pw_d_cover AS
   SELECT customer_code,upper(trim(divisi)) divkey,COUNT(*) duplicate_count
   FROM assignments GROUP BY customer_code,upper(trim(divisi));
  CREATE INDEX idx_pw_d_cover_key ON pw_d_cover(customer_code,divkey);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Menghitung kepadatan rute dan kecamatan…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_route;
  CREATE TEMP TABLE pw_d_route AS
   SELECT depo,divisi,team,da_code,CAST(trim(hp) AS INTEGER) route_num,minggu,kecamatan,
          COUNT(DISTINCT customer_code) jumlah
   FROM assignments
   WHERE CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6
    AND upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB')
    AND ((upper(trim(divisi)) IN ('AB2','AB3') AND
       (instr(' '||replace(upper(trim(team)),'-',' ')||' ',' BINTANG ')>0
        OR instr(' '||replace(upper(trim(team)),'-',' ')||' ',' OT ')>0))
      OR upper(trim(divisi)) IN ('AB4','SPC BB'))
   GROUP BY depo,divisi,team,da_code,CAST(trim(hp) AS INTEGER),minggu,kecamatan;
  CREATE INDEX idx_pw_d_route_key ON pw_d_route(depo,divisi,team,da_code,route_num,minggu,kecamatan);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Menghitung LL per DA dan rute…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_ll;
  CREATE TEMP TABLE pw_d_ll AS
   SELECT da_code,CAST(trim(hp) AS INTEGER) route_num,minggu,kecamatan,
          COUNT(*) jumlah
   FROM assignments
   WHERE CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6
   GROUP BY da_code,CAST(trim(hp) AS INTEGER),minggu,kecamatan;
  CREATE INDEX idx_pw_d_ll_key ON pw_d_ll(da_code,route_num,minggu,kecamatan);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Menyiapkan pemetaan DA-KEC…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_area;
  CREATE TEMP TABLE pw_d_area AS
   SELECT m.*,
     upper(trim(m.divisi)) divkey,upper(trim(m.team)) teamkey,
     upper(trim(m.depo)) depokey,
     upper(trim(substr(m.kec2,instr(m.kec2,'-')+1))) keckey
   FROM pw_area_map m
   JOIN (SELECT MAX(id) max_id FROM pw_area_map WHERE active=1
     GROUP BY upper(trim(divisi)),upper(trim(team)),upper(trim(depo)),
       upper(trim(substr(kec2,instr(kec2,'-')+1)))) x ON x.max_id=m.id;
  CREATE INDEX idx_pw_d_area_key ON pw_d_area(divkey,teamkey,depokey,keckey);`);
 await pwDetailYield();
 pw$('pwDetailPageInfo').textContent='Menyiapkan urutan Master Sales…';
 db.exec(`DROP TABLE IF EXISTS temp.pw_d_sales;
  CREATE TEMP TABLE pw_d_sales AS
   SELECT da_code,MIN(COALESCE(display_order,2147483647)) da_order
   FROM sales GROUP BY da_code;
  CREATE INDEX idx_pw_d_sales_key ON pw_d_sales(da_code);`);
 await pwDetailYield();

 // The visible result cache stores only the source and calculated fields used by the 113-column layout.
 db.exec(`
  DROP TABLE IF EXISTS temp.pw_detail_cache;
  CREATE TEMP TABLE pw_detail_cache(
   assignment_id INTEGER PRIMARY KEY,
   customer_code TEXT,customer_label TEXT,alamat TEXT,kecamatan TEXT,kelurahan TEXT,lk TEXT,nuk TEXT,
   hp TEXT,minggu TEXT,da_asis TEXT,nama_da TEXT,urut TEXT,gps TEXT,hb TEXT,no_identitas TEXT,
   status_customer TEXT,tipe_rute TEXT,depo TEXT,area TEXT,team TEXT,divisi TEXT,da_tobe TEXT,
   area_map_id INTEGER,area_da_candidate TEXT,area_da_pending INTEGER,area_da_rejected INTEGER,
   area_da_approved INTEGER,area_da_bulk INTEGER,
   rute_asis TEXT,rute_tobe TEXT,pekan_asis TEXT,pekan_tobe TEXT,usulan TEXT,gabung_ke TEXT,
   cover_duplicate_count INTEGER,ll_asis_count INTEGER,ll_tobe_count INTEGER,sumber_proses TEXT,
   depo_sort TEXT,div_sort INTEGER,da_order INTEGER,route_num INTEGER,week_sort INTEGER,
   nuk_rank INTEGER,nuk_num INTEGER,nuk_sort TEXT,kec_count INTEGER
  );
 `);

 const targetExpr=`CASE
  WHEN NULLIF(q.rkp_da_tobe,'') IS NOT NULL THEN q.rkp_da_tobe
  WHEN q.area_map_id IS NOT NULL AND (${pwAreaDaLookupEnabled?'1=1':"q.area_approval_status='ACC'"})
   THEN COALESCE(NULLIF(q.area_da_candidate,''),q.da_asis)
  ELSE q.da_asis END`;
 const areaPendingExpr=`CASE WHEN q.area_map_id IS NOT NULL
  AND trim(COALESCE(q.area_da_candidate,''))<>trim(COALESCE(q.da_asis,''))
  AND COALESCE(q.area_approval_status,'') NOT IN ('ACC','DITOLAK')
  AND q.rkp_id IS NULL AND ${pwAreaDaLookupEnabled?'0':'1'}=1 THEN 1 ELSE 0 END`;
 const areaRejectedExpr=`CASE WHEN q.area_map_id IS NOT NULL
  AND trim(COALESCE(q.area_da_candidate,''))<>trim(COALESCE(q.da_asis,''))
  AND q.area_approval_status='DITOLAK' AND q.rkp_id IS NULL
  AND ${pwAreaDaLookupEnabled?'0':'1'}=1 THEN 1 ELSE 0 END`;
 const areaApprovedExpr=`CASE WHEN q.area_approval_status='ACC' AND q.rkp_id IS NULL THEN 1 ELSE 0 END`;
 const areaBulkExpr=`CASE WHEN ${pwAreaDaLookupEnabled?'1':'0'}=1 AND q.area_map_id IS NOT NULL
  AND trim(COALESCE(q.area_da_candidate,''))<>trim(COALESCE(q.da_asis,'')) AND q.rkp_id IS NULL
  THEN 1 ELSE 0 END`;
 const insertSql=`
 WITH candidates AS (
  SELECT a.assignment_id,a.customer_code,a.customer_label,a.alamat,a.kecamatan,a.kelurahan,a.lk,a.nuk,
   a.hp,a.minggu,a.hp rute_asis,a.minggu pekan_asis,a.da_code da_asis,a.nama_da,a.urut,a.gps,a.hb,c.no_identitas,a.status_customer,a.tipe_rute,
   a.depo,a.area,a.team,a.divisi,
   rkp.id rkp_id,rkp.da_tobe rkp_da_tobe,rkp.rute_tobe rkp_rute_tobe,rkp.pekan_tobe rkp_pekan_tobe,
   u.id usulan_id,u.reason usulan,g.id gabung_id,g.customer_tobe_code gabung_ke,m.id area_map_id,m.da_tobe area_da_candidate,
   ap.approval_status area_approval_status,
   COALESCE(cv.duplicate_count,1) cover_duplicate_count,
   COALESCE(k.jumlah,0) kec_count,
   COALESCE(la.jumlah,0) ll_asis_count,
   COALESCE(so.da_order,2147483647) da_order
  FROM assignments a
  LEFT JOIN customers c ON c.customer_code=a.customer_code
  LEFT JOIN temp.pw_d_rkp rkp ON rkp.customer_code=a.customer_code AND rkp.divkey=upper(trim(a.divisi))
  LEFT JOIN temp.pw_d_usulan u ON u.customer_code=a.customer_code AND u.divkey=upper(trim(a.divisi))
  LEFT JOIN temp.pw_d_gabung g ON g.customer_code=a.customer_code
  LEFT JOIN temp.pw_d_area m ON m.divkey=upper(trim(a.divisi)) AND m.teamkey=upper(trim(a.team))
   AND m.depokey=upper(trim(a.depo))
   AND m.keckey=upper(trim(substr(a.kecamatan,instr(a.kecamatan,'-')+1)))
  LEFT JOIN pw_area_adjustment_approval ap ON ap.assignment_id=a.assignment_id AND ap.map_id=m.id
   AND ap.customer_code=a.customer_code AND upper(trim(ap.divisi))=upper(trim(a.divisi))
   AND trim(COALESCE(ap.da_tobe,''))=trim(COALESCE(m.da_tobe,''))
  LEFT JOIN temp.pw_d_cover cv ON cv.customer_code=a.customer_code AND cv.divkey=upper(trim(a.divisi))
  LEFT JOIN temp.pw_d_route k ON k.depo=a.depo AND k.divisi=a.divisi AND k.team=a.team
   AND k.da_code=a.da_code AND k.route_num=CAST(trim(a.hp) AS INTEGER)
   AND k.minggu=a.minggu AND k.kecamatan=a.kecamatan
  LEFT JOIN temp.pw_d_ll la ON la.da_code=a.da_code AND la.route_num=CAST(trim(a.hp) AS INTEGER)
   AND la.minggu=a.minggu AND la.kecamatan=a.kecamatan
  LEFT JOIN temp.pw_d_sales so ON so.da_code=a.da_code
  WHERE a.rowid>? AND a.rowid<=?
   AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6
   AND ((upper(trim(a.divisi)) IN ('AB2','AB3') AND
      (instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' BINTANG ')>0
       OR instr(' '||replace(upper(trim(a.team)),'-',' ')||' ',' OT ')>0))
     OR upper(trim(a.divisi)) IN ('AB4','SPC BB'))
 ),
 resolved AS (
  SELECT q.*,
   ${targetExpr} da_tobe,
   ${areaPendingExpr} area_da_pending,
   ${areaRejectedExpr} area_da_rejected,
   ${areaApprovedExpr} area_da_approved,
   ${areaBulkExpr} area_da_bulk
  FROM candidates q
 )
 INSERT INTO pw_detail_cache(
  assignment_id,customer_code,customer_label,alamat,kecamatan,kelurahan,lk,nuk,hp,minggu,da_asis,nama_da,
  urut,gps,hb,no_identitas,status_customer,tipe_rute,depo,area,team,divisi,da_tobe,area_map_id,area_da_candidate,
  area_da_pending,area_da_rejected,area_da_approved,area_da_bulk,rute_asis,rute_tobe,pekan_asis,pekan_tobe,
  usulan,gabung_ke,cover_duplicate_count,ll_asis_count,ll_tobe_count,sumber_proses,
  depo_sort,div_sort,da_order,route_num,week_sort,nuk_rank,nuk_num,nuk_sort,kec_count
 )
 SELECT q.assignment_id,q.customer_code,q.customer_label,q.alamat,q.kecamatan,q.kelurahan,q.lk,q.nuk,
  q.hp,q.minggu,q.da_asis,q.nama_da,q.urut,q.gps,q.hb,q.no_identitas,q.status_customer,q.tipe_rute,q.depo,q.area,q.team,q.divisi,
  q.da_tobe,q.area_map_id,q.area_da_candidate,q.area_da_pending,q.area_da_rejected,q.area_da_approved,q.area_da_bulk,
  q.hp AS rute_asis,COALESCE(NULLIF(q.rkp_rute_tobe,''),q.hp) rute_tobe,
  q.minggu AS pekan_asis,COALESCE(NULLIF(q.rkp_pekan_tobe,''),q.minggu) pekan_tobe,
  q.usulan,q.gabung_ke,q.cover_duplicate_count,q.ll_asis_count,COALESCE(lt.jumlah,0) ll_tobe_count,
  TRIM((CASE WHEN q.gabung_id IS NOT NULL THEN 'Gabung · ' ELSE '' END)||
   (CASE WHEN q.usulan_id IS NOT NULL THEN 'Usulan · ' ELSE '' END)||
   (CASE WHEN q.area_da_pending=1 THEN 'Perubahan Area · MENUNGGU ACC PUSAT · '
         WHEN q.area_da_rejected=1 THEN 'Perubahan Area · DITOLAK PUSAT · '
         WHEN q.area_da_approved=1 THEN 'Perubahan Area · ACC PUSAT · ' ELSE '' END)||
   (CASE WHEN q.rkp_id IS NOT NULL THEN 'Naik Turun' ELSE '' END)) sumber_proses,
  (CAST(CASE upper(trim(COALESCE(q.depo,\'\')))
   WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END AS TEXT)
   ||'|'||upper(trim(COALESCE(q.depo,\'\')))),CASE upper(trim(q.divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 ELSE 9 END,
  q.da_order,CAST(trim(q.rute_asis) AS INTEGER),
  CASE replace(upper(trim(q.pekan_asis)),'P','') WHEN '1-3' THEN 1 WHEN '2-4' THEN 2 ELSE 3 END,
  CASE WHEN replace(upper(trim(COALESCE(q.nuk,''))),' ','')='1-1-1-1' THEN 0 ELSE 1 END,
  CASE WHEN trim(COALESCE(q.nuk,''))='' THEN 999999 ELSE CAST(substr(trim(q.nuk),1,instr(trim(q.nuk)||'-','-')-1) AS INTEGER) END,
  CAST(trim(COALESCE(q.nuk,'')) AS TEXT),q.kec_count
 FROM resolved q
 LEFT JOIN temp.pw_d_ll lt ON lt.da_code=q.da_tobe AND lt.route_num=CAST(trim(q.rute_asis) AS INTEGER)
  AND lt.minggu=q.pekan_asis AND lt.kecamatan=q.kecamatan;
 `;
 db.run('BEGIN');
 try{
  db.run('DELETE FROM pw_detail_cache');
  let lastRow=0,done=0,inserted=0;
  while(lastRow<maxRow){
   const edge=Number(val(`SELECT MAX(rowid) edge FROM (SELECT rowid FROM assignments WHERE rowid>? ORDER BY rowid LIMIT ?)`,[lastRow,batchSize]).edge||0);
   if(!edge||edge<=lastRow)break;
   db.run(insertSql,[lastRow,edge]);
   done=Number(val('SELECT changes() n').n||0);
   lastRow=edge;
   const cached=Number(val('SELECT COUNT(*) n FROM pw_detail_cache').n||0);
   pw$('pwDetailSummary').textContent=`Menyiapkan Detail Pecah Wilayah · ${cached.toLocaleString('id-ID')} / ${total.toLocaleString('id-ID')} baris`;
   pw$('pwDetailPageInfo').textContent=`Memproses assignment ${Math.min(lastRow,maxRow).toLocaleString('id-ID')} / ${maxRow.toLocaleString('id-ID')}`;
   await pwDetailYield();
  }
  db.run('COMMIT');
 }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
 db.exec(`
  CREATE INDEX IF NOT EXISTS temp.idx_pw_detail_order ON pw_detail_cache(
   depo_sort,div_sort,da_order,route_num,week_sort,nuk_rank,nuk_num,nuk_sort,kec_count DESC,kecamatan,customer_code,assignment_id);
  CREATE INDEX IF NOT EXISTS temp.idx_pw_detail_filter_depo ON pw_detail_cache(depo);
  CREATE INDEX IF NOT EXISTS temp.idx_pw_detail_filter_da ON pw_detail_cache(nama_da);
  CREATE INDEX IF NOT EXISTS temp.idx_pw_detail_filter_div ON pw_detail_cache(divisi);
  CREATE INDEX IF NOT EXISTS temp.idx_pw_detail_filter_proc ON pw_detail_cache(da_tobe,rute_tobe,pekan_tobe);
 `);
 pwDetailCacheReady=true;
 pwDetailCacheStamp=pwDetailChangeStamp();
 pwDetailFilterCacheStamp='';
}
async function pwEnsureDetailCache(){
 if(!db)return;
 const stamp=pwDetailChangeStamp();
 if(pwDetailCacheReady&&stamp===pwDetailCacheStamp)return;
 if(pwDetailCachePromise)return pwDetailCachePromise;
 pwDetailCachePromise=(async()=>{
  try{
   pwDetailCacheReady=false;
   await pwBuildDetailCache();
  }finally{pwDetailCachePromise=null}
 })();
 return pwDetailCachePromise;
}

function pwDetailCount(type,base,filter){
 if(type==='pecah'&&pwDetailCacheReady){
  return Number(val(`SELECT COUNT(*) n FROM pw_detail_cache d ${filter.sql}`,filter.params).n||0);
 }
 if(type==='usulan')return Number(val(`SELECT COUNT(*) n FROM pw_records WHERE module='usulan' AND (customer_code LIKE ? OR customer_label LIKE ? OR divisi LIKE ? OR reason LIKE ? OR raw_json LIKE ?)`,filter.params.length?filter.params:['%','','','','']).n||0);
 if(type==='gabung')return Number(val(`SELECT COUNT(*) n FROM pw_records WHERE module='gabung' AND (customer_code LIKE ? OR customer_label LIKE ? OR divisi LIKE ? OR reason LIKE ? OR raw_json LIKE ?)`,filter.params.length?filter.params:['%','','','','']).n||0);
 return Number(val(`SELECT COUNT(*) n FROM (${base}) d ${filter.sql}`,filter.params).n||0);
}
const pwDetailColumnGroups={
 asis:[1,2,8,9,15,16,17,18,19,20,21,22],
 lpd:[24,25,26,27],
 dobel:[28,29,30,31],
 ltt:[32],
 tobeee:[35,36,37,38],
 identifikasi:[39,40,41],
 dobelrute:[42],
 omset:Array.from({length:18},(_,i)=>43+i),
 llrute:[33,34],
 txf:Array.from({length:20},(_,i)=>62+i),
 simrute:Array.from({length:7},(_,i)=>82+i),
 formsimulasi:Array.from({length:25},(_,i)=>89+i)
};
const pwDetailHiddenGroups=new Set(['asis','dobel','ltt','llrute','dobelrute','omset','txf','simrute','formsimulasi']);
function pwApplyDetailColumnVisibility(){
 const active=pwDetailType==='pecah';
 const hidden=new Set();pwDetailHiddenGroups.forEach(k=>(pwDetailColumnGroups[k]||[]).forEach(n=>hidden.add(n)));
 const table=pw$('pwDetailView')?.querySelector('.pw-table');if(!table)return;
 if(active&&table.dataset.pwCompactVisible==='1'){
  document.querySelectorAll('#pwDetailColumnControls [data-col-group]').forEach(b=>{const on=pwDetailHiddenGroups.has(b.dataset.colGroup);b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  pw$('pwDetailColumnControls').style.display='flex';
  return;
 }
 // Hide/show ordinary column headers and body cells by their true column index.
 const headCols=table.querySelector('thead tr.pw-detail-columns');
 if(headCols)Array.from(headCols.children).forEach((cell,i)=>{cell.style.display=active&&hidden.has(i+1)?'none':'';});
 table.querySelectorAll('tbody tr').forEach(row=>Array.from(row.children).forEach((cell,i)=>{cell.style.display=active&&hidden.has(i+1)?'none':'';}));
 // Group header spans must shrink with visible columns; otherwise labels drift
 // over neighboring groups when individual columns are hidden.
 const top=table.querySelector('thead tr.pw-detail-groups');
 if(top){
  const groupRanges=[[1,2],[3,23],[24,27],[28,31],[32,32],[33,34],[35,38],[39,41],[42,42],[43,60],[61,61],[62,81],[82,88],[89,113]];
  Array.from(top.children).forEach((cell,i)=>{
   const range=groupRanges[i];if(!range)return;
   let visibleCount=0;
   for(let n=range[0];n<=range[1];n++)if(!(active&&hidden.has(n)))visibleCount++;
   cell.colSpan=Math.max(1,visibleCount);
   cell.style.display=active&&visibleCount===0?'none':'';
  });
 }
 document.querySelectorAll('#pwDetailColumnControls [data-col-group]').forEach(b=>{const on=pwDetailHiddenGroups.has(b.dataset.colGroup);b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 pw$('pwDetailColumnControls').style.display=active?'flex':'none';
}
function pwToggleDetailColumnGroup(group){if(pwDetailHiddenGroups.has(group))pwDetailHiddenGroups.delete(group);else pwDetailHiddenGroups.add(group);if(pwDetailType==='pecah')pwRenderDetail();else pwApplyDetailColumnVisibility();}
async function pwRenderDetail(){
 const renderToken=++pwDetailRenderToken;
 if(!db){pw$('pwDetailRows').innerHTML='<tr><td class="pw-empty">Buka database SQLite terlebih dahulu.</td></tr>';return;}
 pwEnsureStore();
 const type=pwDetailType,size=Number(pw$('pwDetailPageSize').value||50);
 let base='',filter,total=0,data=[];
 try{
  if(type==='pecah'){
   await pwEnsureDetailCache();
   if(renderToken!==pwDetailRenderToken||pwDetailType!=='pecah')return;
   pwPopulateDetailFilters();
   filter=pwDetailSearchWhere(type);
   total=pwDetailCount(type,'',filter);
   data=rows(`SELECT * FROM pw_detail_cache d ${filter.sql}
    ORDER BY depo_sort,div_sort,da_order,route_num,week_sort,nuk_rank,nuk_num,nuk_sort,
     kec_count DESC,kecamatan,customer_code,assignment_id
    LIMIT ? OFFSET ?`,[...filter.params,size,pwDetailPage*size]);
  }else{
   base=pwDetailSql(type);
   filter=pwDetailSearchWhere(type);
   if(type==='usulan'||type==='gabung'||type==='rkp'){
    const mod=type==='rkp'?'naikturun':type,q=pw$('pwDetailSearch').value.trim(),like='%'+q+'%';
    const where=q?` AND (customer_code LIKE ? OR customer_label LIKE ? OR customer_tobe_code LIKE ? OR customer_tobe_label LIKE ? OR divisi LIKE ? OR reason LIKE ? OR raw_json LIKE ?)`:'';
    const params=q?[like,like,like,like,like,like,like]:[];
    total=Number(val(`SELECT COUNT(*) n FROM pw_records WHERE module=?${where}`,[mod,...params]).n||0);
    data=rows(`SELECT * FROM pw_records WHERE module=?${where} ORDER BY id DESC LIMIT ? OFFSET ?`,[mod,...params,size,pwDetailPage*size]);
   }else{
    total=pwDetailCount(type,base,filter);
    if(type==='dbnaik'){
     data=rows(`SELECT d.* FROM (${base}) d ${filter.sql}
      ORDER BY d.customer_code LIMIT ? OFFSET ?`,[...filter.params,size,pwDetailPage*size]);
    }else{
     data=rows(`SELECT d.* FROM (${base}) d
      LEFT JOIN (SELECT depo,divisi,team,da_code,CAST(trim(hp) AS INTEGER) route_num,minggu,kecamatan,COUNT(DISTINCT customer_code) jumlah
       FROM assignments
       WHERE CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6
        AND upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB')
        AND ((upper(trim(divisi)) IN ('AB2','AB3') AND
          (instr(' '||replace(upper(trim(team)),'-',' ')||' ',' BINTANG ')>0
           OR instr(' '||replace(upper(trim(team)),'-',' ')||' ',' OT ')>0))
         OR upper(trim(divisi)) IN ('AB4','SPC BB'))
       GROUP BY depo,divisi,team,da_code,CAST(trim(hp) AS INTEGER),minggu,kecamatan) k
       ON k.depo=d.depo AND k.divisi=d.divisi AND k.team=d.team AND k.da_code=d.da_asis
        AND k.route_num=CAST(trim(d.rute_asis) AS INTEGER) AND k.minggu=d.pekan_asis AND k.kecamatan=d.kecamatan
      ${filter.sql}
      ORDER BY CASE upper(trim(COALESCE(d.depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, d.depo COLLATE NOCASE,
       CASE upper(trim(d.divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 ELSE 9 END,
       COALESCE((SELECT s.display_order FROM sales s WHERE s.da_code=d.da_asis),999999),
       CAST(trim(d.rute_asis) AS INTEGER),
       CASE replace(upper(trim(d.pekan_asis)),'P','') WHEN '1-3' THEN 1 WHEN '2-4' THEN 2 ELSE 3 END,
       CASE WHEN replace(upper(trim(COALESCE(d.nuk,''))),' ','')='1-1-1-1' THEN 0 ELSE 1 END,
       CASE WHEN trim(COALESCE(d.nuk,''))='' THEN 999999
        ELSE CAST(substr(trim(d.nuk),1,instr(trim(d.nuk)||'-','-')-1) AS INTEGER) END,
       CAST(trim(COALESCE(d.nuk,'')) AS TEXT),COALESCE(k.jumlah,0) DESC,d.kecamatan,d.customer_code
      LIMIT ? OFFSET ?`,[...filter.params,size,pwDetailPage*size]);
    }
   }
  }
 }catch(e){
  console.error('Detail Data gagal dimuat:',e);
  pw$('pwDetailRows').innerHTML=`<tr><td colspan="40" class="pw-empty">Gagal memuat Detail Data: ${pwEscape(e.message||e)}</td></tr>`;
  return;
 }
 if(renderToken!==pwDetailRenderToken)return;
 const pages=Math.max(1,Math.ceil(total/size));if(pwDetailPage>=pages){pwDetailPage=pages-1;
  if(type==='pecah')data=rows(`SELECT * FROM pw_detail_cache d ${filter.sql}
   ORDER BY depo_sort,div_sort,da_order,route_num,week_sort,nuk_rank,nuk_num,nuk_sort,kec_count DESC,kecamatan,customer_code,assignment_id LIMIT ? OFFSET ?`,[...filter.params,size,pwDetailPage*size]);
  else if(type==='usulan'||type==='gabung'||type==='rkp')data=rows(`SELECT * FROM pw_records WHERE module=? ORDER BY id DESC LIMIT ? OFFSET ?`,[type==='rkp'?'naikturun':type,size,pwDetailPage*size]);
  else if(type==='dbnaik')data=rows(`SELECT d.* FROM (${base}) d ORDER BY d.customer_code LIMIT ? OFFSET ?`,[size,pwDetailPage*size]);
  else data=rows(`SELECT d.* FROM (${base}) d
   LEFT JOIN (SELECT depo,divisi,team,da_code,CAST(trim(hp) AS INTEGER) route_num,minggu,kecamatan,COUNT(DISTINCT customer_code) jumlah
    FROM assignments
    WHERE CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6
      AND upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB')
      AND ((upper(trim(divisi)) IN ('AB2','AB3') AND
        (instr(' '||replace(upper(trim(team)),'-',' ')||' ',' BINTANG ')>0
         OR instr(' '||replace(upper(trim(team)),'-',' ')||' ',' OT ')>0))
        OR upper(trim(divisi)) IN ('AB4','SPC BB'))
    GROUP BY depo,divisi,team,da_code,CAST(trim(hp) AS INTEGER),minggu,kecamatan) k
    ON k.depo=d.depo AND k.divisi=d.divisi AND k.team=d.team AND k.da_code=d.da_asis
    AND k.route_num=CAST(trim(d.rute_asis) AS INTEGER) AND k.minggu=d.pekan_asis AND k.kecamatan=d.kecamatan
   ORDER BY CASE upper(trim(COALESCE(d.depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, d.depo COLLATE NOCASE,CASE upper(trim(d.divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 ELSE 9 END,
    COALESCE((SELECT s.display_order FROM sales s WHERE s.da_code=d.da_asis),999999),
    CAST(trim(d.rute_asis) AS INTEGER),CASE replace(upper(trim(d.pekan_asis)),'P','') WHEN '1-3' THEN 1 WHEN '2-4' THEN 2 ELSE 3 END,
    CASE WHEN replace(upper(trim(COALESCE(d.nuk,''))),' ','')='1-1-1-1' THEN 0 ELSE 1 END,
    CASE WHEN trim(COALESCE(d.nuk,''))='' THEN 999999
         ELSE CAST(substr(trim(d.nuk),1,instr(trim(d.nuk)||'-','-')-1) AS INTEGER) END,
    CAST(trim(COALESCE(d.nuk,'')) AS TEXT),
    COALESCE(k.jumlah,0) DESC,d.kecamatan,d.customer_code LIMIT ? OFFSET ?`,[size,pwDetailPage*size]);
 }
 const headers=pwDetailHeaders(type);pwDetailLastHeaders=headers;pwDetailLastRows=data;pw$('pwDetailColumnControls').style.display=type==='pecah'?'flex':'none';
 const visibleCols=type==='pecah'?Array.from({length:113},(_,i)=>i+1).filter(n=>!([...pwDetailHiddenGroups].some(g=>(pwDetailColumnGroups[g]||[]).includes(n)))):null;
 const detailTable=pw$('pwDetailTable');if(detailTable){detailTable.classList.toggle('pw-detail-usulan-table',type==='usulan');detailTable.classList.toggle('pw-detail-rkp-table',type==='rkp');detailTable.dataset.pwCompactVisible=type==='pecah'?'1':'0';}
 const exportBtn=pw$('pwDetailExport');if(exportBtn)exportBtn.textContent=(type==='usulan'||type==='rkp'||type==='gabung')?'Export Excel':'Export';
 pwUpdateAreaLookupUi();
 if(type==='pecah'){
  const bands=[['IDENTITAS GABUNGAN (DA + KECAMATAN / DIVISI + CUSTOMER)',1,2],['DATA CUSTOMER & ASIS',3,23],['LPD (TGL FAKTUR, TGL JATUH TEMPO, DA ASAL, SALDO/LPD)',24,27],['CEK DOBEL COVER',28,31],['CEK LTT 6 BLN',32,32],['LL/RUTE ASIS & TOBE',33,34],['TOBEEE (DA, RUTE, PEKAN, PROSES)',35,38],['IDENTIFIKASI + FINAL KAWIL + KEPUTUSAN PROSES',39,41],['CEK DOBEL RUTE',42,42],['OMSET + FREKUENSI TRANSAKSI',43,60],['KETERANGAN',61,61],['TXF (KOTAK KIRI)',62,81],['SIMULASI RUTE BARU',82,88],['FORM SIMULASI',89,113]];
  const groupRow=bands.map(([label,a,b])=>{const span=visibleCols.filter(n=>n>=a&&n<=b).length;return span?`<th colspan="${span}" title="${pwEscape(label)}">${pwEscape(label)}</th>`:''}).join('');
  pw$('pwDetailHead').innerHTML='<tr class="pw-detail-groups">'+groupRow+'</tr><tr class="pw-detail-columns">'+visibleCols.map(n=>`<th data-full-col="${n}">${pwEscape(headers[n-1]||'')}</th>`).join('')+'</tr>';
 }else pw$('pwDetailHead').innerHTML='<tr>'+headers.map(h=>`<th>${pwEscape(h)}</th>`).join('')+'</tr>';
 const detailBtn=(id)=>`<button type="button" class="pw-detail-open" data-pw-detail-type="${type}" data-pw-detail-row="${id}">Detail</button>`;
 if(!data.length){pw$('pwDetailRows').innerHTML=`<tr><td colspan="${headers.length}" class="pw-empty">Tidak ada data yang sesuai. Detail Pecah Wilayah hanya memuat AB2/AB3 (Tim Bintang, Motoris/Bintang, dan OT), AB4, serta SPC BB.</td></tr>`;}
 else if(type==='rkp')pw$('pwDetailRows').innerHTML=data.map(x=>{
  const rebuilt=pwRkpRecordFromStored(x);let r={};try{r=JSON.parse(rebuilt.raw_json||'{}')}catch(_){}
  const keys=headers.map((_,i)=>`${String.fromCharCode(65+i)} · ${headers[i]}`);
  return '<tr>'+keys.map(k=>`<td title="${pwEscape(r[k]??'')}">${pwEscape(r[k]??'')}</td>`).join('')+'</tr>';
 }).join('');
 else if(type==='usulan')pw$('pwDetailRows').innerHTML=data.map(x=>{
  let r={};try{r=JSON.parse(x.raw_json||'{}')}catch(_){}
  const daLabel=pwLookupUsulanDaLabel(x.customer_code,x.divisi)||r['J · DA']||'';
  r['J · DA']=daLabel;
  const keys=headers.map((_,i)=>`${String.fromCharCode(65+i)} · ${headers[i]}`);
  return '<tr>'+keys.map((k,i)=>`<td title="${pwEscape(r[k]??'')}">${pwEscape(r[k]??'')}</td>`).join('')+'</tr>';
 }).join('');
 else if(type==='gabung')pw$('pwDetailRows').innerHTML=data.map(x=>`<tr><td>${pwEscape(x.depo)}</td><td>${pwEscape(x.customer_code)}</td><td>${pwEscape(x.da_asis)}</td><td>${pwEscape(x.customer_tobe_code||x.status)}</td><td>${pwEscape(x.da_tobe)}</td><td>${pwEscape(x.customer_tobe_label||x.customer_label)}</td><td>${pwEscape(x.reason)}</td><td>${detailBtn(x.id)}</td><td class="pw-row-actions"><button type="button" data-pw-detail-edit="${x.id}" class="pw-detail-action-edit">Edit</button><button type="button" data-pw-detail-delete="${x.id}" class="pw-detail-action-delete">Hapus</button></td></tr>`).join('');
 else if(type==='dbnaik')pw$('pwDetailRows').innerHTML=data.map((x,i)=>`<tr><td>${pwEscape(x.customer_code)}</td><td>${pwEscape(x.customer_label)}</td><td>${pwEscape(x.ab2_depo_asis)}</td><td>${pwEscape(x.ab2_flag_asis)}</td><td>${pwEscape(x.ab2_da_asis)}</td><td>${pwEscape(x.ab2_hari_asis)}</td><td>${pwEscape(x.ab2_pekan_asis)}</td><td>${pwEscape(x.ab2_flag_tobe)}</td><td>${pwEscape(x.ab2_da_tobe)}</td><td>${pwEscape(x.ab2_hari_tobe)}</td><td>${pwEscape(x.ab2_pekan_tobe)}</td><td>${pwEscape(x.ab2_depo_tobe)}</td><td>${pwEscape(x.ab3_depo_asis)}</td><td>${pwEscape(x.ab3_flag_asis)}</td><td>${pwEscape(x.ab3_da_asis)}</td><td>${pwEscape(x.ab3_hari_asis)}</td><td>${pwEscape(x.ab3_pekan_asis)}</td><td>${pwEscape(x.ab3_depo_tobe)}</td><td>${pwEscape(x.ab3_flag_tobe)}</td><td>${pwEscape(x.ab3_da_tobe)}</td><td>${pwEscape(x.ab3_hari_tobe)}</td><td>${pwEscape(x.ab3_pekan_tobe)}</td><td>${pwEscape(x.sumber_tobe)}</td><td><button type="button" class="pw-detail-open" data-pw-detail-type="dbnaik" data-pw-detail-row="${i}">Detail</button></td></tr>`).join('');
 else pw$('pwDetailRows').innerHTML=data.map(x=>{
  const c=Array(113).fill(''),put=(n,v)=>c[n-1]=v==null?'':String(v);
  [[1,String(x.da_asis||'')+String(x.kecamatan||'')],[2,String(x.divisi||'')+String(x.customer_code||'')],[3,x.customer_code],[4,x.customer_label],[5,x.alamat],[6,x.kecamatan],[7,x.kelurahan],[8,x.lk],[9,x.nuk],[10,x.hp],[11,x.minggu],[12,x.nama_da],[13,x.da_asis],[14,x.depo],[15,x.area],[16,x.team],[17,x.urut],[18,x.gps],[19,x.hb],[20,x.no_identitas],[21,x.status_customer],[22,x.tipe_rute],[23,x.divisi]].forEach(([n,v])=>put(n,v));
  [24,25,26,27].forEach(n=>put(n,''));
  [[28,x.da_asis],[29,x.rute_asis],[30,x.pekan_asis],[31,Number(x.cover_duplicate_count)>1?'Dobel':'Tidak Dobel'],[32,'-'],[33,x.ll_asis_count],[34,x.ll_tobe_count],[35,x.da_tobe],[36,x.rute_tobe],[37,x.pekan_tobe]].forEach(([n,v])=>put(n,v));
  const proc=x.area_da_pending?'MENUNGGU ACC PUSAT':(x.area_da_rejected?'PENYESUAIAN AREA DITOLAK':(x.gabung_ke?'GB':(x.usulan?(/bangkrut|tutup permanen/i.test(x.usulan)?'Hapus R7':'Usulan'):(x.da_tobe!==x.da_asis?'PW':((String(x.rute_tobe)!==String(x.rute_asis)||String(x.pekan_tobe)!==String(x.pekan_asis))?'PR':'Tetap')))));
  const areaIdent=x.area_da_bulk?'Penyesuaian Area · LOOKUP ON (MASSAL)':(x.area_da_pending?'Perubahan Area · MENUNGGU ACC PUSAT':(x.area_da_rejected?'Perubahan Area · DITOLAK PUSAT':(x.area_da_approved?'Perubahan Area · ACC PUSAT':(x.sumber_proses||'-'))));
  const areaFinal=x.area_da_bulk?'LOOKUP ON':(x.area_da_pending?'BELUM ACC PUSAT':(x.area_da_rejected?'DITOLAK PUSAT':(x.area_da_approved?'ACC PUSAT':'-')));
  const areaDecision=x.area_da_bulk?'DIPROSES · LOOKUP ON':(x.area_da_pending?'DITAHAN · MENUNGGU ACC PUSAT':(x.area_da_rejected?'DITAHAN · DITOLAK PUSAT':proc));
  [[38,proc],[39,areaIdent],[40,areaFinal],[41,areaDecision],[42,Number(x.cover_duplicate_count)>1?'Dobel':'Tidak Dobel'],[43,'OMS belum dimuat']].forEach(([n,v])=>put(n,v));
  for(let n=44;n<=60;n++)put(n,'');
  [[63,x.customer_code],[64,x.da_asis],[65,1],[66,x.rute_asis],[67,0],[72,x.nama_da],[73,x.da_asis],[74,1],[75,x.rute_asis],[76,0],[82,x.urut],[83,x.da_asis],[84,x.rute_asis],[85,x.pekan_asis],[87,x.ll_asis_count],[89,1],[90,x.customer_code],[91,x.customer_label],[92,x.alamat],[93,x.kecamatan],[94,x.kelurahan],[95,x.lk],[96,x.tipe_rute],[97,x.rute_asis],[98,x.pekan_asis],[99,x.nama_da],[100,x.da_asis],[101,x.depo],[102,x.area],[103,x.team],[105,x.da_tobe],[106,x.da_tobe],[107,x.rute_tobe],[108,x.pekan_tobe],[109,x.depo],[110,x.area],[111,x.team],[112,x.usulan||''],[113,proc]].forEach(([n,v])=>put(n,v));
  return '<tr data-pw-compact-row="1">'+visibleCols.map(n=>{const v=c[n-1]??'';const s=String(v);return `<td title="${s.length>80?pwEscape(s):''}">${pwEscape(s)}</td>`}).join('')+'</tr>';
 }).join('');
 pw$('pwDetailBadge').textContent=total.toLocaleString('id-ID')+' baris';pw$('pwDetailSummary').textContent=`${total.toLocaleString('id-ID')} data · halaman ${pwDetailPage+1} dari ${pages}`;pw$('pwDetailPageInfo').textContent=`Menampilkan ${total?pwDetailPage*size+1:0}–${Math.min(total,(pwDetailPage+1)*size)} dari ${total.toLocaleString('id-ID')}`;pw$('pwDetailPrev').disabled=pwDetailPage<=0;pw$('pwDetailNext').disabled=pwDetailPage>=pages-1;
 const foot={pecah:'Detail Pecah Wilayah merupakan tampilan gabungan assignment aktif dengan sumber Usulan, RKP Naik Turun, Gabung, dan pemetaan area yang telah diterapkan. Kolom Sumber Data dapat berisi lebih dari satu jenis data; ini belum merupakan klasifikasi final CR/PR/GB/PW.',dbnaik:'DB Naik Turun dihitung dari customer unik pada AB2 dan AB3. Setiap divisi memiliki lookup RKP sendiri; jika customer tidak ditemukan pada RKP divisi tersebut, TOBE mengikuti ASIS.',rkp:'Menampilkan 16 kolom RKP Naik Turun. A-K berasal dari input manual; L-P dihitung/lookup dari Master Sales dan konversi RUTE/PEKAN.',usulan:'Menampilkan baris Usulan yang diimport. Klik Detail untuk melihat seluruh kolom sumber asli.',gabung:'Menampilkan pasangan customer ASIS dan customer TOBE. Klik Detail untuk memeriksa seluruh kolom sumber.'};pw$('pwDetailFoot').textContent=foot[type];pwApplyDetailColumnVisibility();
}
function pwShowDetailRaw(type,id){
 let obj=null;
 if(type==='usulan'||type==='gabung'){
  obj=val('SELECT * FROM pw_records WHERE id=?',[Number(id)]);
  if(obj?.raw_json){try{obj.data_sumber=JSON.parse(obj.raw_json)}catch(_){obj.data_sumber=obj.raw_json}}
 }else if(type==='dbnaik')obj=pwDetailLastRows[Number(id)]||null;
 else obj=pwDetailLastRows.find(x=>String(x.assignment_id)===String(id))||val('SELECT * FROM assignments WHERE assignment_id=?',[Number(id)]);
 if(!obj)return;
 const title=type==='dbnaik'?'DB Naik Turun':type==='usulan'?'Usulan':type==='gabung'?'Gabung':'Pecah Wilayah';
 pw$('pwRawTitle').textContent=`Detail ${title} · ${obj.customer_code||obj.customer_label||''}`;
 const labels={assignment_id:'ID Penugasan',customer_code:'Kode Customer',customer_label:'Nama Customer',depo:'Depo',divisi:'Divisi',team:'Tim',kecamatan:'Kecamatan',kelurahan:'Kelurahan',da_code:'Kode DA',nama_da:'Nama DA',da_asis:'DA ASIS',da_tobe:'DA TOBE',hp:'Rute ASIS',minggu:'Pekan ASIS',rute_asis:'Rute ASIS',rute_tobe:'Rute TOBE',pekan_asis:'Pekan ASIS',pekan_tobe:'Pekan TOBE',usulan:'Usulan',gabung_ke:'Gabung Ke',sumber_proses:'Sumber Proses',reason:'Alasan',status:'Status',customer_tobe_code:'Kode Customer TOBE',customer_tobe_label:'Nama Customer TOBE',source_row:'Baris Sumber',module:'Jenis Data',created_at:'Waktu Input',updated_at:'Waktu Update',sumber_tobe:'Sumber TOBE'};
 const nice=k=>labels[k]||k.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
 const valText=v=>v===null||v===undefined||v===''?'<span class="pw-info-empty">—</span>':typeof v==='object'?pwEscape(JSON.stringify(v)):pwEscape(String(v));
 const entries=Object.entries(obj).filter(([k])=>k!=='raw_json'&&k!=='data_sumber');
 const groups=[['Identitas',entries.filter(([k])=>/customer|assignment_id|module|source_row/i.test(k))],['Area & Penempatan ASIS',entries.filter(([k])=>/depo|divisi|team|kecamatan|kelurahan|da_asis|rute_asis|pekan_asis|^hp$|^minggu$/i.test(k))],['Penempatan TOBE',entries.filter(([k])=>/da_tobe|rute_tobe|pekan_tobe|customer_tobe/i.test(k))],['Usulan, Gabung & Sumber Proses',entries.filter(([k])=>/usulan|gabung|reason|status|sumber|flag|hari|pekan|tobe/i.test(k)&&!/(da_tobe|rute_tobe|pekan_tobe|customer_tobe)/i.test(k))],['Informasi Lain',entries.filter(([k])=>!/(customer|assignment_id|module|source_row|depo|divisi|team|kecamatan|kelurahan|da_asis|rute_asis|pekan_asis|^hp$|^minggu$|da_tobe|rute_tobe|pekan_tobe|customer_tobe|usulan|gabung|reason|status|sumber|flag|hari|tobe)/i.test(k))]].filter(g=>g[1].length);
 let html=groups.map(([name,items])=>`<section class="pw-info-section"><h3>${pwEscape(name)}</h3><div class="pw-info-grid">${items.map(([k,v])=>`<div class="pw-info-item"><small>${pwEscape(nice(k))}</small><b>${valText(v)}</b></div>`).join('')}</div></section>`).join('');
 const source=obj.data_sumber;
 if(source&&typeof source==='object')html+=`<section class="pw-info-section"><h3>Data Asli dari File Import</h3><div style="padding:12px"><pre class="pw-raw-json">${pwEscape(JSON.stringify(source,null,2))}</pre></div></section>`;
 else if(obj.raw_json)html+=`<section class="pw-info-section"><h3>Data Asli dari File Import</h3><div style="padding:12px"><pre class="pw-raw-json">${pwEscape(obj.raw_json)}</pre></div></section>`;
 pw$('pwRawBody').innerHTML=html||'<div class="pw-empty">Tidak ada detail tambahan.</div>';
 pw$('pwRawModal').classList.add('show');
}


async function pwExportRkpExcel(){
 try{
  if(!db)throw new Error('Database belum aktif.');
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
  const source=rows("SELECT * FROM pw_records WHERE module='naikturun' ORDER BY id");
  if(!source.length)throw new Error('Belum ada data RKP Naik Turun untuk diekspor.');
  const headers=['No','Kd Customer','Nama Customer','Kecamatan','Keterangan','Divisi','Depo','Alasan','DA','RUTE','PEKAN','FLAG TIM','KODE DA','HARI KUNJUNG AB2','PEKAN KUNJUNG AB2','KETERANGAN'];
  const wb=new ExcelJS.Workbook();wb.creator='Customer Data Studio';wb.subject='RKP Naik Turun';wb.title='RKP naik turun';
  const ws=wb.addWorksheet('RKP naik turun',{views:[{state:'frozen',ySplit:1,topLeftCell:'A2'}]});
  ws.addRow(headers);
  source.forEach(x=>{
   const r=pwRkpRecordFromStored(x);let raw={};try{raw=JSON.parse(r.raw_json||'{}')}catch(_){}
   ws.addRow(headers.map((label,i)=>raw[`${String.fromCharCode(65+i)} · ${label}`]??''));
  });
  ws.columns=[{width:8},{width:16},{width:22},{width:22},{width:20},{width:12},{width:12},{width:44},{width:13},{width:10},{width:12},{width:14},{width:38},{width:22},{width:24},{width:20}];
  ws.getRow(1).font={name:'Calibri',size:11,bold:true,color:{argb:'FF1F2937'}};
  ws.getRow(1).height=26;
  ws.getRow(1).alignment={vertical:'middle',wrapText:true};
  for(let r=2;r<=ws.rowCount;r++){
   ws.getRow(r).font={name:'Calibri',size:11,color:{argb:'FF000000'}};
   ws.getRow(r).alignment={vertical:'middle'};
   ws.getCell(r,1).value=/^\d+$/.test(String(ws.getCell(r,1).value??''))?Number(ws.getCell(r,1).value):ws.getCell(r,1).value;
   ws.getCell(r,2).numFmt='@';ws.getCell(r,9).numFmt='@';
  }
  ws.autoFilter='A1:P1';
  const buffer=await wb.xlsx.writeBuffer();
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='RKP naik turun.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  toast(`Export RKP naik turun berhasil · ${source.length.toLocaleString('id-ID')} baris.`);
 }catch(e){alert('Export RKP naik turun gagal: '+(e.message||e))}
}

async function pwExportGabungDetailExcel(){
 try{
  if(!db)throw new Error('Database belum aktif.');
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
  const source=rows("SELECT depo,customer_code,da_asis,customer_tobe_code,customer_tobe_label,da_tobe,reason FROM pw_records WHERE module='gabung' ORDER BY id");
  if(!source.length)throw new Error('Belum ada Data Gabung untuk diekspor.');
  const headers=['KODE SITE','CUSTOMER ASIS','DA ASIS','CUSTOMER TOBE','DA TOBE','NAMA TOBE','KETERANGAN','DETAIL'];
  const wb=new ExcelJS.Workbook();
  wb.creator='Customer Data Studio';
  wb.subject='Detail Gabung Langganan';
  wb.title='Detail Gabung';
  const ws=wb.addWorksheet('gabung',{views:[{state:'frozen',ySplit:1,topLeftCell:'A2'}]});
  ws.addRow(headers);
  source.forEach(x=>{
   const tobeName=String(x.customer_tobe_label||pwGabungCustomerName(x.customer_tobe_code)||'').trim();
   ws.addRow([x.depo||'',x.customer_code||'',x.da_asis||'',x.customer_tobe_code||'',x.da_tobe||'',tobeName,x.reason||'','']);
  });
  ws.columns=[{width:16},{width:20},{width:16},{width:20},{width:28},{width:16},{width:48},{width:14}];
  ws.getRow(1).font={name:'Calibri',size:11,bold:true,color:{argb:'FF1F2937'}};
  ws.getRow(1).height=26;
  ws.getRow(1).alignment={vertical:'middle',wrapText:true};
  for(let r=2;r<=ws.rowCount;r++){
   ws.getRow(r).font={name:'Calibri',size:11,color:{argb:'FF000000'}};
   ws.getRow(r).alignment={vertical:'middle'};
   for(let c=1;c<=6;c++)ws.getCell(r,c).numFmt='@';
  }
  ws.autoFilter='A1:H1';
  const buffer=await wb.xlsx.writeBuffer();
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='Data Gabung.xlsx';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  toast(`Export Data Gabung berhasil · ${source.length.toLocaleString('id-ID')} baris.`);
 }catch(e){alert('Export Data Gabung gagal: '+(e.message||e))}
}

function pwBuildAreaGroupedRows(depoFilter=''){
 const source=rows(`SELECT * FROM pw_area_map WHERE active=1 AND (?='' OR upper(trim(depo))=upper(trim(?))) ORDER BY source_order,wil, CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE,kec1`,[depoFilter,depoFilter]);
 const groups=new Map();
 for(const m of source){
  const key=[m.wil,m.depo,m.kec1,m.kec2,m.kemendagri,m.podes].join('|');
  if(!groups.has(key))groups.set(key,{base:m,maps:[]});
  groups.get(key).maps.push(m);
 }
 return [...groups.values()];
}
async function pwExportAreaExcel(){
 try{
  if(!db)throw new Error('Database belum aktif.');
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
  const depo=pw$('pwAreaExportDepo')?.value||'';
  const groups=pwBuildAreaGroupedRows(depo);
  if(!groups.length)throw new Error(depo?`Tidak ada data untuk Depo ${depo}.`:'Belum ada data DA-KEC untuk diekspor.');
  const cols=pwAreaCols();
  const wb=new ExcelJS.Workbook();
  wb.creator='Customer Data Studio';wb.subject='DA-KEC & Perubahan Area';wb.title='Area Kecamatan';
  const ws=wb.addWorksheet('Sheet1');
  const baseHeaders=['Wil','Depo','Nama Kecamatan1','Nama Kecamatan2','KEMENDAGRI','PODES'];
  baseHeaders.forEach((v,i)=>{ws.getCell(1,i+1).value=v;ws.mergeCells(1,i+1,2,i+1)});
  ws.mergeCells('G1:K1');ws.getCell('G1').value='COVER';
  cols.forEach((c,i)=>{ws.getCell(2,7+i).value=c.header});
  const thin={style:'thin',color:{argb:'FF000000'}};
  const border={top:thin,bottom:thin,left:thin,right:thin};
  const yellow={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFC000'}};
  for(let r=1;r<=2;r++){
   for(let c=1;c<=11;c++){
    const cell=ws.getCell(r,c);
    cell.fill=yellow;
    cell.font={name:'Aptos Narrow',size:11,bold:(r===1&&c<=6)};
    cell.alignment={vertical:'middle',horizontal:'center',wrapText:true};
    cell.border=border;
   }
  }
  ws.getRow(1).height=22;ws.getRow(2).height=21;
  groups.forEach((g,i)=>{
   const b=g.base,row=i+3;
   const mapFor=slot=>g.maps.find(m=>pwAreaSlotMatches(m,slot));
   const values=[b.wil||'',b.depo||'',b.kec1||'',b.kec2||'',b.kemendagri||'',b.podes||''];
   cols.forEach(slot=>{
    const m=mapFor(slot);
    values.push(m?pwAreaDaLabel(m.da_tobe):'');
   });
   values.forEach((v,j)=>{
    const cell=ws.getCell(row,j+1);
    if(j===5&&String(v).trim()!==''&&/^-?\d+(?:\.\d+)?$/.test(String(v)))cell.value=Number(v);
    else cell.value=v;
    cell.font={name:'Aptos Narrow',size:11,color:{argb:'FF000000'}};
    cell.alignment={vertical:'middle',horizontal:'general'};
    cell.border=border;
   });
   ws.getRow(row).height=19;
  });
  const widths=[5,12.109375,30.6640625,30.33203125,13,10,43,47.33203125,43,43,45.109375];
  widths.forEach((w,i)=>{ws.getColumn(i+1).width=w});
  const buffer=await wb.xlsx.writeBuffer();
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;
  a.download=depo?`Area Kecamatan - ${depo}.xlsx`:'Area Kecamatan - Semua Depo.xlsx';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  toast(`Export DA-KEC berhasil · ${groups.length.toLocaleString('id-ID')} kecamatan${depo?' · '+depo:' · Semua Depo'}.`);
 }catch(e){alert('Export DA-KEC gagal: '+(e.message||e))}
}
async function pwDownloadAreaTemplate(){
 if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Sheet1');
 const baseHeaders=['Wil','Depo','Nama Kecamatan1','Nama Kecamatan2','KEMENDAGRI','PODES'];
 baseHeaders.forEach((v,i)=>{ws.getCell(1,i+1).value=v;ws.mergeCells(1,i+1,2,i+1)});
 ws.mergeCells('G1:K1');ws.getCell('G1').value='COVER';
 pwAreaCoverSlots.forEach((c,i)=>{ws.getCell(2,7+i).value=c.header});
 const thin={style:'thin',color:{argb:'FF000000'}},border={top:thin,bottom:thin,left:thin,right:thin};
 const yellow={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFC000'}};
 for(let r=1;r<=2;r++)for(let c=1;c<=11;c++){
  const cell=ws.getCell(r,c);cell.fill=yellow;cell.font={name:'Aptos Narrow',size:11,bold:r===1&&c<=6};
  cell.alignment={vertical:'middle',horizontal:'center',wrapText:true};cell.border=border;
 }
 ws.getRow(1).height=22;ws.getRow(2).height=21;
 const widths=[5,12.109375,30.6640625,30.33203125,13,10,43,47.33203125,43,43,45.109375];
 widths.forEach((w,i)=>ws.getColumn(i+1).width=w);
 const buffer=await wb.xlsx.writeBuffer(),blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Template Area Kecamatan.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}

function pwExportDetail(){
 if(pwDetailType==='usulan'){pwExportUsulanExcel();return;}
 if(pwDetailType==='rkp'){pwExportRkpExcel();return;}
 if(pwDetailType==='gabung'){pwExportGabungDetailExcel();return;}
 if(!pwDetailLastRows.length)return alert('Tidak ada data pada tampilan ini.');const headers=pwDetailLastHeaders;const keys=Object.keys(pwDetailLastRows[0]);const data=pwDetailLastRows.map(x=>keys.map(k=>x[k]??''));pwDownloadCsv(keys,data,`Detail_${pwDetailType}.csv`);
}
let pwRekapTab='rute',pwRekapCache={rute:[],ruteAsis:[],ruteTobe:[],jtb:[],range:[],rangeAsis:[],rangeTobe:[]};
function pwLoadRangeSettings(){
 const defs={bintang:[8,12,15],ot:[26,28,30]};
 for(const [k,d] of Object.entries(defs)){let r=val('SELECT b1,b2,b3 FROM pw_range_settings WHERE setting_key=?',[k]);const a=[r.b1??d[0],r.b2??d[1],r.b3??d[2]];['1','2','3'].forEach((n,i)=>{const el=pw$('pwRange'+(k==='bintang'?'B':'O')+n);if(el)el.value=a[i]})}
}
function pwSaveRangeSettings(){
 const sets={bintang:['pwRangeB1','pwRangeB2','pwRangeB3'],ot:['pwRangeO1','pwRangeO2','pwRangeO3']};
 for(const [k,ids] of Object.entries(sets)){const a=ids.map(id=>Number(pw$(id).value));if(a.some(x=>!Number.isInteger(x)||x<1)||!(a[0]<a[1]&&a[1]<a[2]))throw new Error('Batas range harus berupa bilangan bulat dan berurutan naik.');db.run('INSERT OR REPLACE INTO pw_range_settings(setting_key,b1,b2,b3,updated_at) VALUES(?,?,?,?,?)',[k,...a,pwNow()])}
 persist().then(()=>{pw$('pwRangeSaveStatus').textContent='Tersimpan · '+new Date().toLocaleString('id-ID');pwRenderRekapLL();toast('Pengaturan Range LL disimpan.')}).catch(e=>alert(e.message));
}
function pwRangeDef(team,div){const t=String(team||'').toUpperCase(),d=String(div||'').toUpperCase();return (d==='AB4'||/OT/.test(t))?'ot':'bintang'}
function pwRangeLabel(n,def){const [a,b,c]=def;if(n<a)return `<${a}`;if(n<b)return `${a}–${b-1}`;if(n<c)return `${b}–${c-1}`;if(n===c)return String(c);return `>${c}`}
function pwRekapAssignments(){
 const filters={depo:pw$('pwRekapDepo')?.value||'',div:pw$('pwRekapDiv')?.value||'',team:pw$('pwRekapTeam')?.value||''};
 let q=`SELECT assignment_id,customer_code,customer_label,da_code,nama_da,depo,divisi,team,kecamatan,hp,minggu FROM assignments WHERE upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(hp) AS INTEGER) BETWEEN 1 AND 6 AND minggu IN ('1-3','2-4','1-2-3-4') AND ((upper(trim(divisi)) IN ('AB2','AB3') AND
       (instr(' '||replace(upper(trim(team)),'-',' ')||' ',' BINTANG ')>0 OR instr(' '||replace(upper(trim(team)),'-',' ')||' ',' OT ')>0))
       OR upper(trim(divisi)) IN ('AB4','SPC BB'))`,p=[];
 if(filters.depo){q+=' AND depo=?';p.push(filters.depo)}if(filters.div){q+=' AND upper(trim(divisi))=upper(?)';p.push(filters.div)}if(filters.team){q+=' AND team=?';p.push(filters.team)}
 return rows(q+" ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE,CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 ELSE 9 END,COALESCE((SELECT display_order FROM sales s WHERE s.da_code=assignments.da_code),999999),CAST(hp AS INTEGER),CASE minggu WHEN '1-3' THEN 1 WHEN '2-4' THEN 2 ELSE 3 END,kecamatan",p);
}
function pwPopulateRekapFilters(){
 const fill=(id,sql)=>{const el=pw$(id),old=el.value,vals=rows(sql).map(x=>x.v).filter(Boolean);el.innerHTML='<option value="">Semua</option>'+vals.map(v=>`<option>${pwEscape(v)}</option>`).join('');if(vals.includes(old))el.value=old};
 fill('pwRekapDepo','SELECT DISTINCT depo v FROM assignments ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE');fill('pwRekapDiv',"SELECT DISTINCT divisi v FROM assignments WHERE upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB') ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 ELSE 4 END");fill('pwRekapTeam',"SELECT DISTINCT team v FROM assignments WHERE upper(trim(divisi)) IN ('AB2','AB3','AB4','SPC BB') ORDER BY team");
 ['pwJtbDepo','pwRangeDepo'].forEach(id=>{const el=pw$(id),old=el.value;const vals=rows('SELECT DISTINCT depo v FROM assignments ORDER BY CASE upper(trim(COALESCE(depo,\'\'))) WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END, depo COLLATE NOCASE').map(x=>x.v).filter(Boolean);el.innerHTML='<option value="">Semua Depo</option>'+vals.map(v=>`<option>${pwEscape(v)}</option>`).join('');if(vals.includes(old))el.value=old});
}
function pwBuildRekap(){
 const all=pwRekapAssignments();
 const groupRows=(items,mode)=>{
  const group=new Map();
  for(const a of items){
   const da=mode==='asis'?a.da_code:(a.da_tobe||a.da_code);
   const route=String(mode==='asis'?a.hp:(a.rute_tobe??a.hp)||'').trim();
   const week=String(mode==='asis'?a.minggu:(a.pekan_tobe??a.minggu)||'').trim();
   const wk=week.replace(/^P/i,'').replace(/[–—]/g,'-').replace(/\s/g,'');
   if(!/^[1-6]$/.test(route)||!['1-3','2-4','1-2-3-4'].includes(wk))continue;
   const key=[a.depo,a.divisi,a.team,da].join('|');
   if(!group.has(key))group.set(key,{depo:a.depo,divisi:a.divisi,team:a.team,da,nama:mode==='asis'?(a.nama_da||da):(val('SELECT nama_da FROM sales WHERE da_code=?',[da])?.nama_da||a.nama_da_tobe||a.nama_da||da),counts:{},total:0});
   const g=group.get(key);
   if(wk==='1-3'||wk==='1-2-3-4'){const k=route+'|1-3';g.counts[k]=(g.counts[k]||0)+1;g.total++}
   if(wk==='2-4'||wk==='1-2-3-4'){const k=route+'|2-4';g.counts[k]=(g.counts[k]||0)+1;if(wk==='2-4'||wk==='1-2-3-4')g.total++}
  }
  return [...group.values()].sort((a,b)=>{
   const sa=Number(val('SELECT display_order FROM sales WHERE da_code=?',[a.da])?.display_order??999999);
   const sb=Number(val('SELECT display_order FROM sales WHERE da_code=?',[b.da])?.display_order??999999);
   return sa-sb||String(a.da).localeCompare(String(b.da));
  }).map(g=>{const o={...g};for(let r=1;r<=6;r++){o['p13r'+r]=g.counts[r+'|1-3']||0;o['p24r'+r]=g.counts[r+'|2-4']||0}o.llPerRute=g.total/12;return o});
 };
 const asis=groupRows(all,'asis');
 // TOBE follows the currently available source precedence: RKP Naik Turun, then applied area mapping.
 // Gabung is excluded from LL aktif TOBE (route 7); Usulan remains visible as source and is not silently interpreted as a deletion category.
 const detail=rows(pwDetailSql('pecah')+" ORDER BY assignment_id");
 const tobeInput=detail.map(d=>({
  assignment_id:d.assignment_id,customer_code:d.customer_code,customer_label:d.customer_label,
  depo:d.depo,divisi:d.divisi,team:d.team,kecamatan:d.kecamatan,
  da_code:d.da_asis,nama_da:d.da_asis,da_tobe:d.da_tobe||d.da_asis,nama_da_tobe:d.da_tobe||d.da_asis,
  hp:d.rute_asis,minggu:d.pekan_asis,rute_tobe:d.rute_tobe||d.rute_asis,pekan_tobe:d.pekan_tobe||d.pekan_asis,
  gabung_ke:d.gabung_ke,usulan:d.usulan,sumber_proses:d.sumber_proses
 })).filter(d=>all.some(a=>Number(a.assignment_id)===Number(d.assignment_id)));
 const tobe=groupRows(tobeInput,'tobe');
 pwRekapCache.ruteAsis=asis;pwRekapCache.ruteTobe=tobe;pwRekapCache.rute=asis;
 const buildRange=gs=>gs.map(g=>{
  const def=pwRangeDef(g.team,g.divisi),s=val('SELECT b1,b2,b3 FROM pw_range_settings WHERE setting_key=?',[def]);
  const bounds=def==='ot'?[s.b1??26,s.b2??28,s.b3??30]:[s.b1??8,s.b2??12,s.b3??15];
  const slotCounts=[];for(let r=1;r<=6;r++){slotCounts.push(g.counts[r+'|1-3']||0);slotCounts.push(g.counts[r+'|2-4']||0)}
  const buckets=[0,0,0,0,0];for(const n of slotCounts){if(n<bounds[0])buckets[0]++;else if(n<bounds[1])buckets[1]++;else if(n<bounds[2])buckets[2]++;else if(n===bounds[2])buckets[3]++;else buckets[4]++}
  return {...g,def,bounds,buckets,slots:12,avg:g.total/12,slotCounts};
 });
 pwRekapCache.rangeAsis=buildRange(asis);pwRekapCache.rangeTobe=buildRange(tobe);pwRekapCache.range=pwRekapCache.rangeAsis;
 const jtb=asis.map(g=>({depo:g.depo,divisi:g.divisi,da:g.da,nama:g.nama,ll_asis:g.total,naik:0,turun:0,turun_r7:0,bangkrut:0,double_customer:0,tidak_potensi:0,tutup_permanen:0,alih_usaha:0,fiktif:0,blacklist:0,ltt:0,tdk_update_ktp:0,total:0,turun_dr_btg:0,naik_ke_btg:0,ll_tobe:(tobe.find(x=>x.da===g.da&&x.divisi===g.divisi&&x.depo===g.depo)?.total||0)}));
 pwRekapCache.jtb=jtb;
}
function pwRenderRekapLL(){
 if(!db)return;
 const refresh=pw$('pwRekapRefresh'),body=pw$('pwRekapRuteRows');
 try{
  if(refresh){refresh.disabled=true;refresh.textContent='Memproses Rekap…'}
  pwPopulateRekapFilters();pwBuildRekap();pwRenderRekapPane();
 }catch(e){
  console.error('Rekap LL gagal:',e);
  if(body)body.innerHTML=`<tr><td class="pw-empty">Rekap LL gagal: ${pwEscape(e.message||e)}</td></tr>`;
  alert('Rekap LL gagal dihitung: '+(e.message||e));
 }finally{
  if(refresh){refresh.disabled=false;refresh.textContent='Hitung Ulang Rekap'}
 }
}
function pwRenderRekapPane(){
 const tab=pwRekapTab;['rute','jtb','range','settings'].forEach(k=>pw$(({rute:'pwRekapRute',jtb:'pwRekapJTB',range:'pwRekapRange',settings:'pwRekapSettings'}[k])).hidden=k!==tab);
 pw$('pwRekapTabs').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.rekaptab===tab));
 if(tab==='rute'){
  const mode=document.querySelector('#pwRekapRouteMode button.active')?.dataset.routeMode||'asis';
  const asis=pwRekapCache.ruteAsis,tobe=pwRekapCache.ruteTobe;
  const heads=['Depo','Kode DA','Nama DA','Tim','Divisi','R1','R2','R3','R4','R5','R6','R1','R2','R3','R4','R5','R6','Total LL','LL/Rute'];
  const makeHead=()=>'<tr><th rowspan="2">Depo</th><th rowspan="2">Kode DA</th><th rowspan="2">Nama DA</th><th rowspan="2">Tim</th><th rowspan="2">Divisi</th><th colspan="6" class="pw-group-asis">Pekan 1–3</th><th colspan="6" class="pw-group-tobe">Pekan 2–4</th><th rowspan="2">Total LL</th><th rowspan="2">LL/Rute</th></tr><tr>'+heads.slice(5,17).map(x=>`<th>${x}</th>`).join('')+'</tr>';
  const makeRows=data=>data.map(x=>{
   const vals=[x.p13r1,x.p13r2,x.p13r3,x.p13r4,x.p13r5,x.p13r6,x.p24r1,x.p24r2,x.p24r3,x.p24r4,x.p24r5,x.p24r6];
   const lead=[x.depo,x.da,x.nama,x.team,x.divisi].map(v=>`<td>${pwEscape(v)}</td>`).join('');
   const colored=vals.map(v=>`<td class="${rrColorClass(Number(v)||0,x.team)}" style="text-align:center;font-variant-numeric:tabular-nums">${Number(v)?pwEscape(v):'-'}</td>`).join('');
   return `<tr>${lead}${colored}<td style="font-weight:800;text-align:center">${pwEscape(x.total)}</td><td>${pwEscape(x.llPerRute.toFixed(1))}</td></tr>`;
  }).join('')||'<tr><td colspan="19" class="pw-empty">Tidak ada assignment.</td></tr>';
  if(mode==='both'){
   const key=x=>[x.depo,x.divisi,x.team,x.da].join('|');
   const am=new Map(asis.map(x=>[key(x),x])),tm=new Map(tobe.map(x=>[key(x),x]));
   const keys=[...new Set([...asis.map(key),...tobe.map(key)])];
   const block=x=>{
    if(!x)return '<td colspan="14">—</td>';
    const v=[x.p13r1,x.p13r2,x.p13r3,x.p13r4,x.p13r5,x.p13r6,x.p24r1,x.p24r2,x.p24r3,x.p24r4,x.p24r5,x.p24r6];
    return v.map(n=>`<td class="${rrColorClass(Number(n)||0,x.team)}" style="text-align:center">${Number(n)?pwEscape(n):'-'}</td>`).join('')+`<td>${pwEscape(x.total)}</td><td>${pwEscape(x.llPerRute.toFixed(1))}</td>`;
   };
   pw$('pwRekapRuteHead').innerHTML='<tr>'+['Depo','Kode DA','Nama DA','Tim','Divisi'].map(x=>`<th rowspan="3">${x}</th>`).join('')+'<th colspan="14" style="background:#fef3c7;color:#222">ASIS</th><th colspan="14" style="background:#cffafe;color:#222">TOBE</th></tr><tr>'+('<th colspan="6">Pekan 1–3</th><th colspan="6">Pekan 2–4</th><th rowspan="2">Total LL</th><th rowspan="2">LL/Rute</th>').repeat(2)+'</tr><tr>'+Array.from({length:24},(_,i)=>`<th>${['R1','R2','R3','R4','R5','R6','R1','R2','R3','R4','R5','R6'][i%12]}</th>`).join('')+'</tr>';
   pw$('pwRekapRuteRows').innerHTML=keys.map(k=>{const a=am.get(k),t=tm.get(k),x=a||t;return '<tr>'+[x.depo,x.da,x.nama,x.team,x.divisi].map(v=>`<td>${pwEscape(v)}</td>`).join('')+block(a)+block(t)+'</tr>'}).join('')||'<tr><td colspan="33" class="pw-empty">Tidak ada assignment.</td></tr>';
   pw$('pwRekapRuteHead').innerHTML='<colgroup>'+Array.from({length:33},(_,i)=>`<col style="width:${i<5?[90,90,190,120,70][i]:i%14===12||i%14===13?75:52}px">`).join('')+'</colgroup>'+pw$('pwRekapRuteHead').innerHTML;
  }else{
   const data=mode==='tobe'?tobe:asis;
   pw$('pwRekapRuteHead').innerHTML=makeHead();
   pw$('pwRekapRuteHead').innerHTML='<colgroup>'+Array.from({length:19},(_,i)=>`<col style="width:${i<5?[90,90,210,130,75][i]:(i<17?58:i===17?80:75)}px">`).join('')+'</colgroup>'+pw$('pwRekapRuteHead').innerHTML;
   pw$('pwRekapRuteRows').innerHTML=makeRows(data);
  }
 }else if(tab==='jtb'){
  const dep=pw$('pwJtbDepo').value,arr=pwRekapCache.jtb.filter(x=>!dep||x.depo===dep);const heads=['Depo','Kode DA','DA','LL ASIS','Naik','Turun','Turun R7 BTG','Bangkrut','Double Customer','Tidak Potensi','Tutup Permanen','Alih Usaha','Fiktif','Blacklist','LTT','Tidak Update KTP','Total','Turun DR BTG','Naik KE BTG','LL TOBE'];pw$('pwJtbHead').innerHTML='<tr>'+heads.map(x=>`<th>${x}</th>`).join('')+'</tr>';
  pw$('pwJtbRows').innerHTML=arr.map(x=>`<tr>${[x.depo,x.da,x.nama,x.ll_asis,x.naik,x.turun,x.turun_r7,x.bangkrut,x.double_customer,x.tidak_potensi,x.tutup_permanen,x.alih_usaha,x.fiktif,x.blacklist,x.ltt,x.tdk_update_ktp,x.total,x.turun_dr_btg,x.naik_ke_btg,x.ll_tobe].map(v=>`<td>${pwEscape(v)}</td>`).join('')}</tr>`).join('')||'<tr><td colspan="20" class="pw-empty">Tidak ada data.</td></tr>';
 }else if(tab==='range'){
  const dep=pw$('pwRangeDepo').value,div=pw$('pwRangeDiv').value;
  const left=pwRekapCache.rangeAsis.filter(x=>(!dep||x.depo===dep)&&(!div||x.divisi===div));
  const right=pwRekapCache.rangeTobe.filter(x=>(!dep||x.depo===dep)&&(!div||x.divisi===div));
  const key=x=>[x.depo,x.divisi,x.team,x.da].join('|'),map=new Map(right.map(x=>[key(x),x]));
  const bDef=left[0]?.def||'bintang';
  const labels=x=>x.def==='ot'?['LL <26','LL 26–27','LL 28–29','LL 30','LL 30 UP']:['LL <8','LL 8–11','LL 12–14','LL 15','LL 15 UP'];
  const headers=['Total LL','LL/Rute','LL < batas 1','%','Range 2','%','Range 3','%','Range 4','%','Range tertinggi','%'];
  const rangeColors=['#ffffff','#ffffff','#14532d','#86efac','#fde047','#ef4444','#111827'];
  const rangeText=['#222','#222','#ffffff','#17351f','#222','#ffffff','#ffffff'];
  const headerSide=()=>headers.map((x,i)=>{
   const color=i<2?rangeColors[i]:rangeColors[2+Math.floor((i-2)/2)];
   const text=i<2?rangeText[i]:rangeText[2+Math.floor((i-2)/2)];
   return `<th style="background:${color};color:${text};text-align:center">${x}</th>`;
  }).join('');
  const top=`<tr><th colspan="12" style="background:#fff59d;color:#222;text-align:left">ASIS · Mapping LL / Rute</th><th rowspan="2" style="background:#fff">DA</th><th colspan="12" style="background:#67e8e8;color:#222">TOBE · Mapping LL / Rute</th></tr><tr>${headerSide()}${headerSide()}</tr>`;
  pw$('pwRangeHead').innerHTML=top;
  const side=x=>{
   if(!x)return headers.map(()=>'<td>—</td>').join('');
   const names=labels(x),b=x.buckets,pc=n=>x.slots?(n/x.slots*100).toFixed(0)+'%':'0%';
   const vals=[x.total,(x.avg||0).toFixed(1),b[0],pc(b[0]),b[1],pc(b[1]),b[2],pc(b[2]),b[3],pc(b[3]),b[4],pc(b[4])];
   return vals.map((v,i)=>`<td style="${i===0?'background:#ffbf00;font-weight:800;':''}${i>=2&&i%2===0?'font-weight:750;':''}">${pwEscape(v)}</td>`).join('');
  };
  const leftMap=new Map(left.map(x=>[key(x),x])),allKeys=[...new Set([...left.map(key),...right.map(key)])];
  pw$('pwRangeRows').innerHTML=allKeys.map(k=>{const a=leftMap.get(k),t=map.get(k),label=a||t;return `<tr>${side(a)}<td style="font-weight:750;text-align:center;min-width:230px">${pwEscape(label?.nama||label?.da||'')}</td>${side(t)}</tr>`}).join('')||'<tr><td colspan="25" class="pw-empty">Tidak ada data.</td></tr>';
 }
}
function pwExcelStyleHeader(row,fill='#1f2937',fontColor='#ffffff'){
 row.eachCell(cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:fill.replace('#','FF')}};cell.font={bold:true,color:{argb:fontColor.replace('#','FF')}};cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};cell.border={top:{style:'thin',color:{argb:'FFCBD5E1'}},left:{style:'thin',color:{argb:'FFCBD5E1'}},bottom:{style:'thin',color:{argb:'FFCBD5E1'}},right:{style:'thin',color:{argb:'FFCBD5E1'}}}});
 row.height=28;
}
function pwExcelStyleBody(ws,startRow,endRow,startCol,endCol){
 for(let r=startRow;r<=endRow;r++)for(let c=startCol;c<=endCol;c++){const cell=ws.getCell(r,c);cell.alignment={vertical:'middle',wrapText:c<=5};cell.border={bottom:{style:'hair',color:{argb:'FFE2E8F0'}}};if(r%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF8FAFC'}};}
}
async function pwExcelDownload(workbook,filename){
 if(!window.ExcelJS)throw new Error('Library ExcelJS belum termuat. Periksa koneksi internet lalu refresh halaman.');
 const buf=await workbook.xlsx.writeBuffer();const blob=new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function pwExportRouteExcel(wb){
 const mode=document.querySelector('#pwRekapRouteMode button.active')?.dataset.routeMode||'asis';
 const asis=pwRekapCache.ruteAsis||[],tobe=pwRekapCache.ruteTobe||[];
 const ws=wb.addWorksheet('Rekap LL per DA',{views:[{state:'frozen',ySplit:mode==='both'?3:2,xSplit:5}]});
 const routeNames=['R1','R2','R3','R4','R5','R6'];
 const vals=x=>[x.p13r1,x.p13r2,x.p13r3,x.p13r4,x.p13r5,x.p13r6,x.p24r1,x.p24r2,x.p24r3,x.p24r4,x.p24r5,x.p24r6];
 const key=x=>[x.depo,x.divisi,x.team,x.da].join('|');
 if(mode==='both'){
  ws.mergeCells('A1:A3');ws.mergeCells('B1:B3');ws.mergeCells('C1:C3');ws.mergeCells('D1:D3');ws.mergeCells('E1:E3');
  ws.getCell('A1').value='Depo';ws.getCell('B1').value='Kode DA';ws.getCell('C1').value='Nama DA';ws.getCell('D1').value='Tim';ws.getCell('E1').value='Divisi';
  ws.mergeCells('F1:S1');ws.mergeCells('T1:AG1');ws.getCell('F1').value='REKAP ASIS';ws.getCell('T1').value='REKAP TOBE';
  for(const [a,b] of [['F2:K2','Pekan 1–3'],['L2:Q2','Pekan 2–4'],['R2:S2','Ringkasan'],['T2:Y2','Pekan 1–3'],['Z2:AE2','Pekan 2–4'],['AF2:AG2','Ringkasan']]){ws.mergeCells(a);ws.getCell(a.split(':')[0]).value=b;}
  const sub=['R1','R2','R3','R4','R5','R6','R1','R2','R3','R4','R5','R6','Total LL','LL/Rute'];
  ws.getRow(3).values=[...Array(5).fill(null),...sub,...sub];
  const am=new Map(asis.map(x=>[key(x),x])),tm=new Map(tobe.map(x=>[key(x),x]));const keys=[...new Set([...asis.map(key),...tobe.map(key)])];
  for(const k of keys){const a=am.get(k),t=tm.get(k),x=a||t;const build=z=>z?[...vals(z),z.total,Number(z.llPerRute||0)]:Array(14).fill('—');ws.addRow([x.depo,x.da,x.nama,x.team,x.divisi,...build(a),...build(t)]);}
  pwExcelStyleHeader(ws.getRow(1),'#334155');pwExcelStyleHeader(ws.getRow(2),'#475569');pwExcelStyleHeader(ws.getRow(3),'#64748b');
  ['F1:S1','T1:AG1'].forEach(r=>{ws.getCell(r.split(':')[0]).alignment={horizontal:'center',vertical:'middle'};});
  for(let c=6;c<=19;c++)ws.getCell(1,c).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFEF3C7'}};
  for(let c=20;c<=33;c++)ws.getCell(1,c).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFCFFAFE'}};
  ws.columns=[{width:14},{width:12},{width:30},{width:22},{width:12},...Array(28).fill({width:11})];
  pwExcelStyleBody(ws,4,ws.rowCount,1,33);ws.autoFilter={from:{row:3,column:1},to:{row:3,column:33}};
 }else{
  ws.mergeCells('A1:A2');ws.mergeCells('B1:B2');ws.mergeCells('C1:C2');ws.mergeCells('D1:D2');ws.mergeCells('E1:E2');
  ['Depo','Kode DA','Nama DA','Tim','Divisi'].forEach((v,i)=>ws.getCell(1,i+1).value=v);
  ws.mergeCells('F1:K1');ws.mergeCells('L1:Q1');ws.mergeCells('R1:S1');ws.getCell('F1').value='Pekan 1–3';ws.getCell('L1').value='Pekan 2–4';ws.getCell('R1').value='Ringkasan';
  ws.getRow(2).values=[...Array(5).fill(null),...routeNames,...routeNames,'Total LL','LL/Rute'];
  const data=mode==='tobe'?tobe:asis;
  for(const x of data)ws.addRow([x.depo,x.da,x.nama,x.team,x.divisi,...vals(x),x.total,Number(x.llPerRute||0)]);
  pwExcelStyleHeader(ws.getRow(1),'#334155');pwExcelStyleHeader(ws.getRow(2),'#64748b');
  ws.columns=[{width:14},{width:12},{width:30},{width:22},{width:12},...Array(12).fill({width:8}),{width:12},{width:12}];
  pwExcelStyleBody(ws,3,ws.rowCount,1,19);ws.autoFilter={from:{row:2,column:1},to:{row:2,column:19}};
 }
 ws.getColumn(1).alignment={vertical:'middle'};ws.getColumn(3).alignment={vertical:'middle',wrapText:true};
}
function pwExportJtbExcel(wb){
 const ws=wb.addWorksheet('Rekap Form JTB',{views:[{state:'frozen',ySplit:1}]});
 const dep=pw$('pwJtbDepo').value,arr=(pwRekapCache.jtb||[]).filter(x=>!dep||x.depo===dep);
 const headers=['Depo','Kode DA','DA','LL ASIS','Naik','Turun','Turun R7 BTG','Bangkrut','Double Customer','Tidak Potensi','Tutup Permanen','Alih Usaha','Fiktif','Blacklist','LTT','Tidak Update KTP','Total','Turun DR BTG','Naik KE BTG','LL TOBE'];
 ws.addRow(headers);
 for(const x of arr)ws.addRow([x.depo,x.da,x.nama,x.ll_asis,x.naik,x.turun,x.turun_r7,x.bangkrut,x.double_customer,x.tidak_potensi,x.tutup_permanen,x.alih_usaha,x.fiktif,x.blacklist,x.ltt,x.tdk_update_ktp,x.total,x.turun_dr_btg,x.naik_ke_btg,x.ll_tobe]);
 pwExcelStyleHeader(ws.getRow(1));ws.columns=headers.map((h,i)=>({width:i===2?30:Math.max(13,Math.min(24,h.length+2))}));pwExcelStyleBody(ws,2,ws.rowCount,1,headers.length);ws.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
}
function pwExportRangeExcel(wb){
 const ws=wb.addWorksheet('Rekap Range LL',{views:[{state:'frozen',ySplit:2,xSplit:12}]});
 const dep=pw$('pwRangeDepo').value,div=pw$('pwRangeDiv').value;
 const left=(pwRekapCache.rangeAsis||[]).filter(x=>(!dep||x.depo===dep)&&(!div||x.divisi===div));
 const right=(pwRekapCache.rangeTobe||[]).filter(x=>(!dep||x.depo===dep)&&(!div||x.divisi===div));
 const key=x=>[x.depo,x.divisi,x.team,x.da].join('|'),lm=new Map(left.map(x=>[key(x),x])),rm=new Map(right.map(x=>[key(x),x]));const keys=[...new Set([...left.map(key),...right.map(key)])];
 const headers=['Total LL','LL/Rute','LL < batas 1','%','Range 2','%','Range 3','%','Range 4','%','Range tertinggi','%'];
 ws.mergeCells('A1:L1');ws.mergeCells('M1:M2');ws.mergeCells('N1:Y1');ws.getCell('A1').value='ASIS · Mapping LL / Rute';ws.getCell('M1').value='DA';ws.getCell('N1').value='TOBE · Mapping LL / Rute';
 ws.getRow(2).values=[...headers,'',...headers];
 const side=x=>{if(!x)return Array(12).fill('—');const b=x.buckets||[],pc=n=>x.slots?(n/x.slots):0;return [x.total,Number(x.avg||0),b[0]||0,pc(b[0]||0),b[1]||0,pc(b[1]||0),b[2]||0,pc(b[2]||0),b[3]||0,pc(b[3]||0),b[4]||0,pc(b[4]||0)];};
 for(const k of keys){const a=lm.get(k),t=rm.get(k),x=a||t;ws.addRow([...side(a),x.nama||x.da||'',...side(t)]);}
 pwExcelStyleHeader(ws.getRow(1),'#475569');pwExcelStyleHeader(ws.getRow(2),'#64748b');
 const rangeFills=['FF14532D','FF86EFAC','FFFDE047','FFEF4444','FF111827'],rangeFonts=['FFFFFFFF','FF17351F','FF222222','FFFFFFFF','FFFFFFFF'];
 for(let sideStart of [1,14]){
  for(let col=sideStart+2;col<=sideStart+11;col+=2){const idx=Math.floor((col-(sideStart+2))/2);for(let r of [2]){const c=ws.getCell(r,col),c2=ws.getCell(r,col+1);for(const cell of [c,c2]){cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:rangeFills[idx]}};cell.font={bold:true,color:{argb:rangeFonts[idx]}};cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};}}}
 }
 ws.columns=[{width:12},{width:10},{width:14},{width:8},{width:12},{width:8},{width:12},{width:8},{width:12},{width:8},{width:16},{width:8},{width:28},...Array(12).fill(0).map((_,i)=>({width:i%2===0?14:8}))];
 for(let r=3;r<=ws.rowCount;r++){for(let c=1;c<=25;c++){const cell=ws.getCell(r,c);cell.alignment={vertical:'middle',horizontal:c===13?'left':'center'};cell.border={bottom:{style:'hair',color:{argb:'FFE2E8F0'}}};if(r%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF8FAFC'}};if([4,6,8,10,12,16,18,20,22,24].includes(c)&&typeof cell.value==='number')cell.numFmt='0%';}}
 ws.autoFilter={from:{row:2,column:1},to:{row:2,column:25}};
}
async function pwExportRekap(which){
 try{
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum termuat. Periksa koneksi internet lalu refresh halaman.');
  const wb=new ExcelJS.Workbook();wb.creator='Customer Data Studio';wb.created=new Date();
  if(which==='rute')pwExportRouteExcel(wb);else if(which==='jtb')pwExportJtbExcel(wb);else if(which==='range')pwExportRangeExcel(wb);
  await pwExcelDownload(wb,`Rekap_LL_${which.toUpperCase()}.xlsx`);toast('Rekap LL berhasil diekspor ke Excel.');
 }catch(e){console.error(e);alert('Export Excel gagal: '+(e.message||e));}
}
const pwTemplateDBName='CustomerStudioExportTemplate';
function pwTemplateDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(pwTemplateDBName,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('templates'))r.result.createObjectStore('templates')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function pwTemplateStore(blob){const x=await pwTemplateDB();await new Promise((res,rej)=>{const tx=x.transaction('templates','readwrite');tx.objectStore('templates').put(blob,'workbook-acuan');tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});x.close();}
async function pwTemplateRead(){const x=await pwTemplateDB();const v=await new Promise((res,rej)=>{const r=x.transaction('templates').objectStore('templates').get('workbook-acuan');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});x.close();return v;}
async function pwUpdateTemplateStatus(){const blob=await pwTemplateRead();const el=pw$('pwFullWorkbookStatus');if(el)el.textContent=blob?`Workbook acuan tersimpan di browser · ${(blob.size/1048576).toFixed(1)} MB. Pilih file baru untuk menggantinya.`:'Workbook acuan belum dipilih.';}
async function pwSaveFullWorkbookTemplate(){
 const f=pw$('pwFullWorkbookFile').files[0];if(!f)return alert('Pilih workbook acuan terlebih dahulu.');
 if(!/\.xlsx$/i.test(f.name))return alert('Untuk menjaga format dan rumus, gunakan file .xlsx.');
 const btn=pw$('pwSaveFullWorkbook');btn.disabled=true;
 try{await pwTemplateStore(f.slice(0,f.size,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));await pwUpdateTemplateStatus();toast('Workbook acuan tersimpan lokal.');}
 catch(e){alert('Gagal menyimpan workbook acuan: '+(e.message||e));}
 finally{btn.disabled=false;}
}
function pwFormulaDependsOnHidden(formula,hiddenNames){
 const f=String(formula||'');for(const name of hiddenNames){const esc=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const re=new RegExp("(?:'"+esc+"'|(?:^|[^A-Za-z0-9_])"+esc+")!",'i');if(re.test(f))return true;}return false;
}
async function pwExportFullWorkbook(){
 const btn=pw$('pwExportFullWorkbook'),status=pw$('pwFullWorkbookStatus');
 try{
  const blob=await pwTemplateRead();if(!blob)throw new Error('Workbook acuan belum disimpan. Pilih dan simpan file Excel awal terlebih dahulu.');
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum termuat. Periksa koneksi internet.');
  btn.disabled=true;btn.textContent='Membuka workbook…';if(status)status.textContent='Membaca workbook acuan besar… gunakan PC dan jangan tutup halaman.';
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(await blob.arrayBuffer());
  const sheets=wb.worksheets.slice();const hidden=sheets.filter(s=>s.state!=='visible');const hiddenNames=hidden.map(s=>s.name);let frozen=0,keptFormula=0;
  for(const sh of sheets){if(sh.state!=='visible')continue;
   sh.eachRow({includeEmpty:false},row=>row.eachCell({includeEmpty:false},cell=>{
    const v=cell.value;if(v&&typeof v==='object'&&(v.formula||v.sharedFormula)){
     let formula=v.formula||'';
     if(!formula&&v.sharedFormula){const master=sh.getCell(v.sharedFormula).value;formula=master&&master.formula||'';}
     if(pwFormulaDependsOnHidden(formula,hiddenNames)){const result=v.result;cell.value=result===undefined?null:result;frozen++;}else keptFormula++;
    }
   }));
  }
  for(const sh of hidden.reverse())wb.removeWorksheet(sh.id);
  const visibleNames=wb.worksheets.map(s=>s.name);
  btn.textContent='Menyimpan .xlsx…';if(status)status.textContent=`Menyiapkan ${visibleNames.length} sheet terlihat; ${frozen.toLocaleString('id-ID')} rumus ketergantungan sheet tersembunyi dijadikan nilai.`;
  const out=await wb.xlsx.writeBuffer();const outBlob=new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const url=URL.createObjectURL(outBlob);const a=document.createElement('a');a.href=url;a.download='Workbook_Simulasi_PW_Sheet_Terlihat.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  if(status)status.textContent=`Export berhasil · ${visibleNames.length} sheet terlihat · ${frozen.toLocaleString('id-ID')} rumus disimpan sebagai nilai · ${keptFormula.toLocaleString('id-ID')} rumus tetap aktif. Data sheet tetap mengikuti workbook acuan.`;
  toast('Workbook Excel berhasil dibuat.');
 }catch(e){console.error(e);if(status)status.textContent='Export workbook gagal: '+(e.message||e);alert('Export workbook gagal: '+(e.message||e));}
 finally{btn.disabled=false;btn.textContent='Export Excel · Sheet Terlihat';}
}

// ------------------------------------------------------------------
// Standalone LPD module. Raw-source transformation will be added after
// the user supplies the raw LPD workbook example.
// ------------------------------------------------------------------
const lpdHeaders=[
 'DivKdCustomer','Kd Customer','Nama Customer','Tgl Faktur','Nomor Faktur',
 'Nama DA','Kd DA','Div','DA Asal','Nama Employee','Tgl JT','Nilai Faktur',
 'Tgl Bayar','Nilai Pembayaran','Saldo','inTagih','inCancelBayar'
];
let lpdPage=0,lpdPageSize=50,lpdSearchTimer=null;

function lpdEnsureStore(){
 if(!db)return;
 db.run(`CREATE TABLE IF NOT EXISTS lpd_records(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  divkd_customer TEXT,kd_customer TEXT,nama_customer TEXT,tgl_faktur TEXT,
  nomor_faktur TEXT,nama_da TEXT,kd_da TEXT,divisi TEXT,da_asal TEXT,
  nama_employee TEXT,tgl_jt TEXT,nilai_faktur TEXT,tgl_bayar TEXT,
  nilai_pembayaran TEXT,saldo TEXT,intagih TEXT,incancelbayar TEXT,
  source_file TEXT,imported_at TEXT,source_site TEXT,source_depot TEXT,report_date TEXT
 )`);
 const cols=rows('PRAGMA table_info(lpd_records)').map(x=>String(x.name));
 if(!cols.includes('source_site'))db.run('ALTER TABLE lpd_records ADD COLUMN source_site TEXT');
 if(!cols.includes('source_depot'))db.run('ALTER TABLE lpd_records ADD COLUMN source_depot TEXT');
 if(!cols.includes('report_date'))db.run('ALTER TABLE lpd_records ADD COLUMN report_date TEXT');
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_customer ON lpd_records(kd_customer)");
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_customer_div_invoice ON lpd_records(kd_customer,divisi,tgl_faktur,nomor_faktur)");
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_da ON lpd_records(kd_da)");
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_division ON lpd_records(divisi)");
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_site_invoice ON lpd_records(source_site,nomor_faktur)");
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_depo_date ON lpd_records(source_depot,tgl_faktur)");
 db.run("CREATE INDEX IF NOT EXISTS idx_lpd_da_asal ON lpd_records(da_asal)");
}

let lpdPendingRawImport=null;
const lpdMonthMap={JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12};
function lpdCleanTextField(v){return String(v??'').replace(/\s+/g,' ').trim()}
function lpdParseReportDate(v){
 const m=String(v||'').trim().toUpperCase().match(/^(\d{1,2})\s+([A-Z]{3})\s+(\d{4})$/);
 if(!m||!lpdMonthMap[m[2]])return '';
 return `${m[3]}-${String(lpdMonthMap[m[2]]).padStart(2,'0')}-${String(Number(m[1])).padStart(2,'0')}`;
}
function lpdNormalizeDivisi(v){
 const s=lpdCleanTextField(v).toUpperCase();
 const m=s.match(/(SPC\s*BB|AB23|AB2|AB3|AB4|HGT)\s*$/);
 return m?m[1].replace(/\s+/g,' '):s;
}
function lpdReadSalesMap(){
 const map=new Map();
 rows('SELECT da_code,divisi,depo,nama_da FROM sales').forEach(s=>{
  const code=String(s.da_code??'').trim().toUpperCase();
  if(code)map.set(code,{divisi:lpdNormalizeDivisi(s.divisi),depo:String(s.depo??'').trim(),nama_da:String(s.nama_da??'').trim()});
 });
 return map;
}
function lpdParseRawText(rawText,fileName,salesMap){
 const text=String(rawText??'');
 const lines=text.split(/\r?\n/);
 const cleanLine=line=>String(line??'').replace(/\x1B[^\x1B]*/g,'').replace(/[\x00-\x1F\x7F]/g,'');
 const dateRow=/^(\d{2}\s+[A-Z]{3}\s+\d{4})\s+(\d{14})\s+/i;
 const tailPattern=/^\s*(\d{2}\s+[A-Z]{3}\s+\d{4})\s+([\d,]+\.\d{2})\s*(?:(\d{2}\s+[A-Z]{3}\s+\d{4})\s+([\d,]+\.\d{2})\s+)?([\d,]+\.\d{2})\s+(\d+)\s+(\d+)\s*$/i;
 const continuationPattern=/^\s{70,}\d{2}\s+[A-Z]{3}\s+\d{4}\s+/i;
 let reportDate='',branch='',reportSite='',continuationCount=0,ignoredSubtotal=0;
 const records=[],seen=new Set(),missingDA=new Set(),depos=new Set(),sites=new Set();
 const amount=s=>Number(String(s??'').replace(/,/g,''));
 const errors=[];
 for(let i=0;i<lines.length;i++){
  const line=cleanLine(lines[i]);
  if(!reportDate){
   const md=line.match(/Per\s+Tanggal\s*:\s*(\d{1,2}\s+[A-Z]{3}\s+\d{4})/i);
   if(md)reportDate=lpdParseReportDate(md[1]);
  }
  if(!branch){
   const mb=line.match(/^\s*(DP\s+[A-Z0-9 ._-]+?)\s{2,}\d{6}\s+\d{2}\/\d{2}\/\d{4}/i);
   if(mb)branch=lpdCleanTextField(mb[1]);
  }
  if(/Sub Total Per Bulan\s*:|Sub Total DA\s*:|^\s*Total\s+\d+\s+Lembar/i.test(line))ignoredSubtotal++;
  if(continuationPattern.test(lines[i]))continuationCount++;
  const start=line.match(dateRow);
  if(!start)continue;
  const invoiceNo=start[2];
  if(seen.has(invoiceNo)){errors.push(`Nomor faktur ganda ${invoiceNo} pada baris ${i+1}`);continue}
  seen.add(invoiceNo);
  const tail=tailPattern.exec(line.slice(151));
  if(!tail){errors.push(`Format baris faktur tidak terbaca pada baris ${i+1} (${invoiceNo})`);continue}
  const tglFaktur=lpdParseReportDate(start[1]);
  const namaDA=lpdCleanTextField(line.slice(27,58));
  const customer=lpdCleanTextField(line.slice(58,89));
  const daAsal=lpdCleanTextField(line.slice(89,120));
  const employee=lpdCleanTextField(line.slice(120,151));
  const sep=customer.indexOf('-');
  const kdCustomer=sep>=0?customer.slice(0,sep).trim():customer;
  const namaCustomer=sep>=0?lpdCleanTextField(customer.slice(sep+1)):'';
  const kdDA=(namaDA.includes('-')?namaDA.split('-',1)[0]:namaDA).trim().toUpperCase();
  const sales=salesMap.get(kdDA.toUpperCase());
  if(!sales||!sales.divisi)missingDA.add(kdDA);
  else if(sales.depo)depos.add(sales.depo);
  const sourceSite=invoiceNo.slice(0,6);
  sites.add(sourceSite);
  records.push({
   divkd_customer:(sales?.divisi||'')+kdCustomer,
   kd_customer:kdCustomer,nama_customer:namaCustomer,tgl_faktur:tglFaktur,
   nomor_faktur:invoiceNo,nama_da:namaDA,kd_da:kdDA,divisi:sales?.divisi||'',
   da_asal:daAsal,nama_employee:employee,tgl_jt:lpdParseReportDate(tail[1]),
   nilai_faktur:String(amount(tail[2])),tgl_bayar:tail[3]?lpdParseReportDate(tail[3]):'',
   nilai_pembayaran:String(tail[4]?amount(tail[4]):0),saldo:String(amount(tail[5])),
   intagih:tail[6],incancelbayar:tail[7],source_site:sourceSite,
   source_depot:sales?.depo||'',source_file:fileName,report_date:reportDate,raw_line:i+1
  });
 }
 if(errors.length)throw new Error(`${fileName}: ${errors.slice(0,5).join('; ')}${errors.length>5?` dan ${errors.length-5} kesalahan lainnya`:''}`);
 if(!records.length)throw new Error(`${fileName}: tidak ditemukan baris faktur AR025.`);
 if(sites.size!==1)throw new Error(`${fileName}: ditemukan lebih dari satu kode site (${[...sites].join(', ')}). Pisahkan file per site.`);
 if(depos.size>1)throw new Error(`${fileName}: Kd DA mengarah ke lebih dari satu Depo Master Sales (${[...depos].join(', ')}).`);
 return {
  fileName,branch,reportDate,sourceSite:[...sites][0],sourceDepot:[...depos][0]||'',
  records,invoiceCount:records.length,continuationCount,ignoredSubtotal,
  uniqueDA:new Set(records.map(x=>x.kd_da)).size,uniqueCustomer:new Set(records.map(x=>x.kd_customer)).size,
  missingDA:[...missingDA].sort()
 };
}
async function lpdParseSelectedFiles(){
 try{
  lpdEnsureStore();
  if(!db)throw new Error('Buka database utama terlebih dahulu.');
  const files=[...($('lpdRawFileInput')?.files||[])];
  if(!files.length)throw new Error('Pilih minimal satu file TXT AR025.');
  const salesMap=lpdReadSalesMap();
  if(!salesMap.size)throw new Error('Master Sales belum tersedia. Import Master Sales terlebih dahulu agar Divisi dapat di-lookup.');
  const parsed=[];
  for(const file of files){
   const raw=await file.text();
   parsed.push(lpdParseRawText(raw,file.name,salesMap));
   $('lpdRawImportStatus').textContent=`Memeriksa ${parsed.length} dari ${files.length} file…`;
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  const seen=new Set();
  for(const f of parsed){
   if(f.missingDA.length)throw new Error(`${f.fileName}: kode DA tidak ditemukan / Div kosong pada Master Sales: ${f.missingDA.join(', ')}`);
   if(!f.reportDate)throw new Error(`${f.fileName}: tanggal laporan "Per Tanggal" tidak ditemukan.`);
   for(const r of f.records){
    if(seen.has(r.nomor_faktur))throw new Error(`Nomor faktur ${r.nomor_faktur} muncul pada lebih dari satu file yang dipilih.`);
    seen.add(r.nomor_faktur);
   }
  }
  lpdPendingRawImport=parsed;
  $('lpdCommitRawButton').disabled=false;
  $('lpdRawImportStatus').textContent=`Pemeriksaan selesai · ${parsed.length} file · ${seen.size.toLocaleString('id-ID')} faktur siap diimpor.`;
  $('lpdRawPreview').innerHTML=`<div class="tablewrap"><table class="pw-table"><thead><tr><th>File</th><th>Cabang</th><th>Kode Site</th><th>Depo</th><th>Per Tanggal</th><th>Faktur</th><th>Customer Unik</th><th>DA Unik</th><th>Bayar lanjutan diabaikan</th></tr></thead><tbody>${parsed.map(f=>`<tr><td>${esc(f.fileName)}</td><td>${esc(f.branch||'-')}</td><td>${esc(f.sourceSite)}</td><td>${esc(f.sourceDepot||'-')}</td><td>${esc(lpdDateDisplay(f.reportDate))}</td><td>${f.invoiceCount.toLocaleString('id-ID')}</td><td>${f.uniqueCustomer.toLocaleString('id-ID')}</td><td>${f.uniqueDA}</td><td>${f.continuationCount}</td></tr>`).join('')}</tbody></table></div><div class="small muted" style="margin-top:6px">Subtotal bulanan/DA tidak diimpor. Baris pembayaran lanjutan diabaikan karena format hasil jadi hanya menyimpan pembayaran pertama per faktur. Nama customer dirapikan dengan menggabungkan spasi ganda.</div>`;
 }catch(e){
  lpdPendingRawImport=null;
  $('lpdCommitRawButton').disabled=true;
  $('lpdRawImportStatus').textContent='Pemeriksaan gagal: '+(e.message||e);
  $('lpdRawPreview').innerHTML=`<div class="error">${esc(e.message||String(e))}</div>`;
 }
}
async function lpdCommitRawImport(){
 try{
  if(!db)throw new Error('Database belum dibuka.');
  if(!lpdPendingRawImport?.length)throw new Error('Periksa file TXT terlebih dahulu.');
  const all=lpdPendingRawImport.flatMap(f=>f.records);
  const bySite=new Map();
  lpdPendingRawImport.forEach(f=>{
   if(!bySite.has(f.sourceSite))bySite.set(f.sourceSite,[]);
   bySite.get(f.sourceSite).push(f);
  });
  const existing=rows(`SELECT source_site,COUNT(*) jumlah FROM lpd_records
   WHERE source_site IN (${[...bySite.keys()].map(()=>'?').join(',')}) GROUP BY source_site`,[...bySite.keys()]);
  if(existing.length){
   const detail=existing.map(x=>`${x.source_site}: ${Number(x.jumlah).toLocaleString('id-ID')} baris lama`).join('\n');
   if(!confirm(`Import akan mengganti data LPD untuk site berikut:\n${detail}\nData site lain tetap dipertahankan. Lanjutkan?`))return;
  }
  const now=new Date().toISOString();
  const insert=db.prepare(`INSERT INTO lpd_records(
   divkd_customer,kd_customer,nama_customer,tgl_faktur,nomor_faktur,nama_da,kd_da,divisi,da_asal,nama_employee,
   tgl_jt,nilai_faktur,tgl_bayar,nilai_pembayaran,saldo,intagih,incancelbayar,source_file,imported_at,
   source_site,source_depot,report_date
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.run('BEGIN');
  try{
   for(const site of bySite.keys())db.run('DELETE FROM lpd_records WHERE source_site=?',[site]);
   for(const f of lpdPendingRawImport){
    for(const r of f.records){
     insert.run([r.divkd_customer,r.kd_customer,r.nama_customer,r.tgl_faktur,r.nomor_faktur,r.nama_da,r.kd_da,r.divisi,
      r.da_asal,r.nama_employee,r.tgl_jt,r.nilai_faktur,r.tgl_bayar,r.nilai_pembayaran,r.saldo,r.intagih,r.incancelbayar,
      r.source_file,now,r.source_site,r.source_depot,r.report_date]);
    }
   }
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
  insert.free();
  await persist();
  const imported=all.length,sites=[...bySite.keys()].join(', ');
  lpdPendingRawImport=null;
  $('lpdCommitRawButton').disabled=true;
  $('lpdRawImportStatus').textContent=`Import selesai · ${imported.toLocaleString('id-ID')} faktur · Site ${sites}.`;
  lpdRender();
  toast(`LPD berhasil diimpor · ${imported.toLocaleString('id-ID')} faktur.`);
 }catch(e){
  $('lpdRawImportStatus').textContent='Import gagal: '+(e.message||e);
  alert('Import LPD gagal: '+(e.message||e));
 }
}


// ------------------------------------------------------------------
// Master Sales name refresh from fixed-width DT037 "DAFTAR DA" TXT.
// Stored Nama DA is KODE- plus the complete Nama DA value from the TXT,
// e.g. 221211-CLPDP2-AKHMAD KHOERON. Existing master metadata/order
// remains untouched. Generic Employee IDs beginning with X are skipped.
// ------------------------------------------------------------------
let salesNamePendingUpdates=null;
function salesNameCleanLine(line){
 return String(line??'')
  .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g,'')
  .replace(/\x1B[@()+<M\x0F]/g,'')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,'');
}
function salesNameParseDT037(text,fileName){
 const lines=String(text??'').split(/\r?\n/);
 const fullText=lines.join('\n');
 if(!/DAFTAR\s+DA/i.test(fullText))throw new Error(`${fileName}: judul DAFTAR DA tidak ditemukan.`);
 if(!/Status\s+Aktif\s+Employee\s*:\s*Yes/i.test(fullText))throw new Error(`${fileName}: laporan bukan filter Status Aktif Employee: Yes.`);
 let reportDate='';
 for(const line of lines.slice(0,20)){
  const m=salesNameCleanLine(line).match(/\b(\d{2}\/\d{2}\/\d{4})\s+\d{2}:\d{2}\b/);
  if(m){reportDate=m[1];break}
 }
 const records=[],seen=new Map();
 let rawRows=0,skippedPlaceholder=0,skippedInvalid=0;
 for(let i=0;i<lines.length;i++){
  const line=salesNameCleanLine(lines[i]);
  const m=line.match(/^(\d{6})\s{2,}([A-Z0-9]{5,7})\s{2,}/i);
  if(!m)continue;
  rawRows++;
  const site=m[1],code=String(line.slice(8,15)||'').trim().toUpperCase();
  const fullName=String(line.slice(16,47)||'').trim().replace(/\s+/g,' ');
  const employee=String(line.slice(47,60)||'').trim().toUpperCase();
  if(!code||!fullName){skippedInvalid++;continue}
  if(!employee||/^X(?:\.|\s|$)/i.test(employee)){
   skippedPlaceholder++;continue;
  }
  const hyphen=fullName.indexOf('-');
  const areaPrefix=hyphen>=0?fullName.slice(0,hyphen).trim():'';
  // Keep the complete source label (area prefix + salesperson name), prefixed by DA code.
  const newName=`${code}-${fullName}`;
  if(!fullName){skippedInvalid++;continue}
  const item={site,code,fullName,areaPrefix,employee,newName,sourceLine:i+1};
  const prior=seen.get(code);
  if(prior){
   if(prior.newName.toUpperCase()!==item.newName.toUpperCase())
    throw new Error(`${fileName}: Kode DA ${code} memiliki dua nama berbeda di file (baris ${prior.sourceLine} dan ${item.sourceLine}).`);
   continue;
  }
  seen.set(code,item);
  records.push(item);
 }
 if(!rawRows)throw new Error(`${fileName}: tidak ditemukan baris data Kode DA dan Nama DA.`);
 if(!reportDate)throw new Error(`${fileName}: tanggal laporan tidak ditemukan pada header.`);
 const sites=[...new Set(records.map(x=>x.site))];
 return {fileName,reportDate,rawRows,records,skippedPlaceholder,skippedInvalid,sites};
}
async function salesNameCheckFiles(){
 try{
  if(!db)throw new Error('Buka database utama terlebih dahulu.');
  const files=[...($('salesNameRawFile')?.files||[])];
  if(!files.length)throw new Error('Pilih minimal satu file TXT DT037.');
  const parsed=[];
  for(let i=0;i<files.length;i++){
   const text=await files[i].text();
   parsed.push(salesNameParseDT037(text,files[i].name));
   $('salesNameStatus').textContent=`Membaca ${i+1} dari ${files.length} file…`;
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  const combined=new Map();
  for(const file of parsed){
   for(const item of file.records){
    const prior=combined.get(item.code);
    if(prior&&prior.newName.toUpperCase()!==item.newName.toUpperCase())
     throw new Error(`Kode DA ${item.code} memiliki dua usulan nama berbeda dari file terpilih.`);
    if(!prior)combined.set(item.code,{...item,sourceFiles:[file.fileName],reportDate:file.reportDate});
    else prior.sourceFiles.push(file.fileName);
   }
  }
  if(!combined.size)throw new Error('Tidak ada DA ber-Employee ID personal yang dapat diperbarui.');
  const codes=[...combined.keys()];
  const currentRows=rows(`SELECT da_code,nama_da,area,depo,team,divisi,display_order
   FROM sales WHERE upper(trim(da_code)) IN (${codes.map(()=>'?').join(',')})`,codes);
  const currentMap=new Map(currentRows.map(x=>[String(x.da_code).trim().toUpperCase(),x]));
  const preview=[...combined.values()].map(x=>{
   const current=currentMap.get(x.code);
   if(!current)return {...x,currentName:'',status:'TIDAK DITEMUKAN'};
   const existing=String(current.nama_da??'').trim();
   const same=existing.localeCompare(x.newName,undefined,{sensitivity:'accent'})===0;
   return {...x,currentName:existing,currentArea:String(current.area??''),currentDepo:String(current.depo??''),status:same?'TIDAK BERUBAH':'AKAN DIPERBARUI'};
  });
  const changes=preview.filter(x=>x.status==='AKAN DIPERBARUI');
  const missing=preview.filter(x=>x.status==='TIDAK DITEMUKAN');
  salesNamePendingUpdates={parsed,preview,changes};
  $('salesNameCommit').disabled=!changes.length;
  const allRaw=parsed.reduce((n,x)=>n+x.rawRows,0);
  const skipped=parsed.reduce((n,x)=>n+x.skippedPlaceholder,0);
  const siteLabels=[...new Set(parsed.flatMap(x=>x.sites))].join(', ');
  $('salesNameStatus').textContent=`Pemeriksaan selesai · ${allRaw} baris DA · ${preview.length} Employee personal · ${changes.length} nama berubah · ${missing.length} Kode DA tidak ditemukan.`;
  const summary=`
   <div class="sales-name-summary">
    <span><b>${allRaw.toLocaleString('id-ID')}</b> baris DA dari TXT</span>
    <span><b>${preview.length.toLocaleString('id-ID')}</b> Employee personal</span>
    <span><b>${changes.length.toLocaleString('id-ID')}</b> akan diperbarui</span>
    <span><b>${preview.length-changes.length-missing.length}</b> tidak berubah</span>
    <span><b>${missing.length}</b> tidak ditemukan</span>
    <span><b>${skipped.toLocaleString('id-ID')}</b> placeholder dilewati</span>
    <span><b>${esc(siteLabels||'-')}</b> Site</span>
    <span><b>${esc(parsed.map(x=>x.reportDate).filter(Boolean).join(', '))}</b> Tanggal laporan</span>
   </div>`;
  const table=`<div class="sales-name-table"><table><thead><tr>
   <th>Site</th><th>Kode DA</th><th>Nama DA dari TXT</th><th>Employee</th><th>Prefix Area</th>
   <th>Nama saat ini</th><th>Nama DA hasil gabungan (Kode DA-Nama File)</th><th>Status</th>
  </tr></thead><tbody>${preview.map(x=>`<tr>
   <td>${esc(x.site)}</td><td><b>${esc(x.code)}</b></td><td>${esc(x.fullName)}</td><td>${esc(x.employee)}</td>
   <td>${esc(x.areaPrefix||'-')}</td><td>${esc(x.currentName||'-')}</td><td>${esc(x.newName)}</td>
   <td class="${x.status==='AKAN DIPERBARUI'?'sales-name-changed':x.status==='TIDAK DITEMUKAN'?'sales-name-missing':'sales-name-skipped'}">${esc(x.status)}</td>
  </tr>`).join('')}</tbody></table></div>`;
  $('salesNamePreview').innerHTML=summary+table;
 }catch(e){
  salesNamePendingUpdates=null;
  $('salesNameCommit').disabled=true;
  $('salesNameStatus').textContent='Pemeriksaan gagal: '+(e.message||e);
  $('salesNamePreview').innerHTML=`<div class="error">${esc(e.message||String(e))}</div>`;
 }
}
async function salesNameCommitUpdates(){
 try{
  if(!db)throw new Error('Database belum dibuka.');
  if(!salesNamePendingUpdates)throw new Error('Periksa file DT037 terlebih dahulu.');
  const changes=salesNamePendingUpdates.changes;
  if(!changes.length){toast('Tidak ada nama sales yang perlu diperbarui.');return}
  const confirmText=`Akan memperbarui ${changes.length} nama pada Master Sales dan snapshot Data Customer.\n\nHanya kolom Nama DA yang berubah. Kode DA, Depo, Area, Tim, Divisi, Status, dan urutan tidak diubah.\n\nLanjutkan?`;
  if(!confirm(confirmText))return;
  db.run(`CREATE TABLE IF NOT EXISTS sales_name_update_log(
   id INTEGER PRIMARY KEY AUTOINCREMENT,da_code TEXT,old_name TEXT,new_name TEXT,
   employee_code TEXT,source_file TEXT,report_date TEXT,updated_at TEXT
  )`);
  const now=new Date().toISOString();
  const upSales=db.prepare('UPDATE sales SET nama_da=? WHERE da_code=? COLLATE NOCASE');
  const upAssignments=db.prepare('UPDATE assignments SET nama_da=? WHERE da_code=? COLLATE NOCASE');
  const insertLog=db.prepare(`INSERT INTO sales_name_update_log
   (da_code,old_name,new_name,employee_code,source_file,report_date,updated_at) VALUES(?,?,?,?,?,?,?)`);
  let updated=0,assignmentRows=0;
  db.run('BEGIN');
  try{
   for(const x of changes){
    upSales.run([x.newName,x.code]);
    const n=Number(val('SELECT changes() n').n||0);
    if(!n)continue;
    upAssignments.run([x.newName,x.code]);
    assignmentRows+=Number(val('SELECT changes() n').n||0);
    insertLog.run([x.code,x.currentName,x.newName,x.employee,x.sourceFiles.join('; '),x.reportDate,now]);
    updated+=n;
   }
   db.run('COMMIT');
  }catch(e){try{db.run('ROLLBACK')}catch(_){}throw e}
  upSales.free();upAssignments.free();insertLog.free();
  await persist();
  salesNamePendingUpdates=null;
  $('salesNameCommit').disabled=true;
  $('salesNameStatus').textContent=`Selesai · ${updated} nama Master Sales diperbarui · ${assignmentRows.toLocaleString('id-ID')} penugasan ikut disinkronkan.`;
  $('salesNamePreview').innerHTML=`<div class="notice">Update selesai. ${updated} nama DA diperbarui pada Master Sales dan ${assignmentRows.toLocaleString('id-ID')} baris penugasan Data Customer disinkronkan. Riwayat perubahan disimpan di sales_name_update_log.</div>`;
  try{if(typeof loadSales==='function')loadSales()}catch(e){console.warn('Refresh Master Sales:',e)}
  try{if(typeof loadCustomers==='function')loadCustomers()}catch(e){console.warn('Refresh Data Customer:',e)}
  try{if(typeof dashboard==='function')dashboard()}catch(e){console.warn('Refresh dashboard:',e)}
  try{if(typeof lpdPage!=='undefined'&&document.getElementById('lpdPage')?.classList.contains('active'))lpdRender()}catch(e){console.warn('Refresh LPD:',e)}
  toast(`Nama Sales berhasil diperbarui · ${updated} DA.`);
 }catch(e){
  $('salesNameStatus').textContent='Update gagal: '+(e.message||e);
  alert('Update Nama Sales gagal: '+(e.message||e));
 }
}
function salesNameBind(){
 $('salesNameCheck').onclick=salesNameCheckFiles;
 $('salesNameCommit').onclick=salesNameCommitUpdates;
 $('salesNameRawFile').addEventListener('change',()=>{
  salesNamePendingUpdates=null;
  $('salesNameCommit').disabled=true;
  $('salesNamePreview').innerHTML='';
  $('salesNameStatus').textContent=`${$('salesNameRawFile').files.length} file dipilih. Klik Periksa File DT037.`;
 });
}

function lpdCount(){
 return Number(val("SELECT COUNT(*) n FROM lpd_records").n||0);
}
function lpdRefreshFilters(){
 if(!db)return;
 const configs=[
  ['lpdFilterDepo',`SELECT DISTINCT source_depot v FROM lpd_records
    WHERE trim(COALESCE(source_depot,\'\'))<>''
    ORDER BY CASE upper(trim(COALESCE(source_depot,\'\')))
     WHEN \'2612-CLC\' THEN 1 WHEN \'2613-PWK\' THEN 2 WHEN \'2443-PWK\' THEN 3 ELSE 4 END,
     source_depot COLLATE NOCASE`,'Semua Depo'],
  ['lpdFilterDiv',`SELECT DISTINCT divisi v FROM lpd_records
    WHERE trim(COALESCE(divisi,''))<>'' ORDER BY divisi`,'Semua Divisi'],
  ['lpdFilterDAAsal',`SELECT DISTINCT da_asal v FROM lpd_records
    WHERE trim(COALESCE(da_asal,''))<>'' ORDER BY da_asal`,'Semua DA Asal']
 ];
 configs.forEach(([id,sql,placeholder])=>{
  const el=$(id);if(!el)return;
  const prior=el.value,items=rows(sql).map(x=>String(x.v??''));
  el.innerHTML=`<option value="">${esc(placeholder)}</option>`+
   items.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  if(items.includes(prior))el.value=prior;
 });
 const daEl=$('lpdFilterDA');
 if(daEl){
  const prior=daEl.value;
  const daItems=rows(`SELECT l.kd_da v,MIN(COALESCE(s.nama_da,'')) nama_da,
      MIN(COALESCE(s.display_order,2147483647)) da_order
    FROM lpd_records l
    LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(l.kd_da))
    WHERE trim(COALESCE(l.kd_da,''))<>''
    GROUP BY l.kd_da
    ORDER BY da_order,l.kd_da`).map(x=>({
      code:String(x.v??''),name:String(x.nama_da??'')
    }));
  daEl.innerHTML='<option value="">Semua DA</option>'+
   daItems.map(x=>{
    const label=x.name?`${x.code} — ${x.name}`:x.code;
    return `<option value="${esc(x.code)}">${esc(label)}</option>`;
   }).join('');
  if(daItems.some(x=>x.code===prior))daEl.value=prior;
 }
}
function lpdDateDisplay(value){
 const s=String(value??'').trim();if(!s)return '';
 let d=null;
 const n=Number(s);
 if(Number.isFinite(n)&&n>0&&n<100000){
  d=new Date(Date.UTC(1899,11,30)+Math.round(n)*86400000);
 }else{
  let m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if(m)d=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])));
  else{
   m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})$/);
   if(m){
    let year=Number(m[3]);if(year<100)year+=year>=70?1900:2000;
    d=new Date(Date.UTC(year,Number(m[2])-1,Number(m[1])));
   }
  }
 }
 if(!d||!Number.isFinite(d.getTime()))return s;
 const dd=String(d.getUTCDate()).padStart(2,'0');
 const mm=String(d.getUTCMonth()+1).padStart(2,'0');
 const yy=String(d.getUTCFullYear()).slice(-2);
 return `${dd}/${mm}/${yy}`;
}
function lpdAmountDisplay(value){
 const s=String(value??'').trim();if(!s)return '';
 const n=Number(s.replace(/,/g,''));
 return Number.isFinite(n)?new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n):s;
}
function lpdCurrentWhere(){
 const terms=[],params=[],q=String($('lpdSearch')?.value||'').trim();
 const depo=$('lpdFilterDepo')?.value||'';
 const div=$('lpdFilterDiv')?.value||'';
 const da=$('lpdFilterDA')?.value||'';
 const daAsal=$('lpdFilterDAAsal')?.value||'';
 const dateFrom=$('lpdDateFrom')?.value||'';
 const dateTo=$('lpdDateTo')?.value||'';
 if(q){
  const like='%'+q+'%';
  terms.push("(kd_customer LIKE ? OR nama_customer LIKE ? OR nomor_faktur LIKE ? OR nama_da LIKE ? OR kd_da LIKE ? OR da_asal LIKE ? OR nama_employee LIKE ? OR divisi LIKE ?)");
  params.push(like,like,like,like,like,like,like,like);
 }
 if(depo){terms.push("source_depot=?");params.push(depo)}
 if(div){terms.push("divisi=?");params.push(div)}
 if(da){terms.push("kd_da=?");params.push(da)}
 if(daAsal){terms.push("da_asal=?");params.push(daAsal)}
 if(dateFrom){terms.push("date(tgl_faktur)>=date(?)");params.push(dateFrom)}
 if(dateTo){terms.push("date(tgl_faktur)<=date(?)");params.push(dateTo)}
 return {sql:terms.length?'WHERE '+terms.join(' AND '):'',params};
}
function lpdRefreshSummary(){
 if(!db){
  $('lpdCountBadge').textContent='Database belum dibuka';
  $('lpdMetricRows').textContent=$('lpdMetricCustomers').textContent=$('lpdMetricDA').textContent='—';
  return;
 }
 const total=lpdCount();
 const customers=Number(val("SELECT COUNT(DISTINCT kd_customer) n FROM lpd_records WHERE trim(COALESCE(kd_customer,''))<>''").n||0);
 const das=Number(val("SELECT COUNT(DISTINCT kd_da) n FROM lpd_records WHERE trim(COALESCE(kd_da,''))<>''").n||0);
 $('lpdCountBadge').textContent=total.toLocaleString('id-ID')+' baris';
 $('lpdMetricRows').textContent=total.toLocaleString('id-ID');
 $('lpdMetricCustomers').textContent=customers.toLocaleString('id-ID');
 $('lpdMetricDA').textContent=das.toLocaleString('id-ID');
}
function lpdRender(){
 if(!db){
  $('lpdRows').innerHTML='<tr><td colspan="17" class="muted">Buka database utama terlebih dahulu.</td></tr>';
  lpdRefreshSummary();return;
 }
 lpdEnsureStore();lpdRefreshSummary();lpdRefreshFilters();
 const where=lpdCurrentWhere(),total=Number(val(`SELECT COUNT(*) n FROM lpd_records ${where.sql}`,where.params).n||0);
 const pages=Math.max(1,Math.ceil(total/lpdPageSize));
 if(lpdPage>=pages)lpdPage=pages-1;
 const offset=lpdPage*lpdPageSize;
 const data=rows(`SELECT * FROM lpd_records ${where.sql} ORDER BY COALESCE(source_site,''),id LIMIT ? OFFSET ?`,[...where.params,lpdPageSize,offset]);
 if(!data.length){
  $('lpdRows').innerHTML=`<tr><td colspan="17" class="muted">${total?'Tidak ada data yang cocok dengan filter.':'Belum ada data LPD. Format import data mentah akan disiapkan setelah contoh sumber dikirim.'}</td></tr>`;
 }else{
  $('lpdRows').innerHTML=data.map(x=>{
   const customer=String(x.kd_customer||'');
   const div=String(x.divisi||'');
   const divKd=div+customer;
   const cells=[
    divKd,customer,x.nama_customer,lpdDateDisplay(x.tgl_faktur),x.nomor_faktur,x.nama_da,
    x.kd_da,x.divisi,x.da_asal,x.nama_employee,lpdDateDisplay(x.tgl_jt),
    lpdAmountDisplay(x.nilai_faktur),lpdDateDisplay(x.tgl_bayar),
    lpdAmountDisplay(x.nilai_pembayaran),lpdAmountDisplay(x.saldo),x.intagih,x.incancelbayar
   ];
   return '<tr>'+cells.map(v=>`<td title="${esc(v)}">${esc(v)}</td>`).join('')+'</tr>';
  }).join('');
 }
 const from=total?offset+1:0,to=Math.min(total,offset+data.length);
 $('lpdPageInfo').textContent=`${total.toLocaleString('id-ID')} data · halaman ${lpdPage+1} dari ${pages}`;
 $('lpdRangeInfo').textContent=total?`Menampilkan ${from.toLocaleString('id-ID')}–${to.toLocaleString('id-ID')}`:'';
 $('lpdPagerLabel').textContent=total?`Baris ${from.toLocaleString('id-ID')}–${to.toLocaleString('id-ID')} dari ${total.toLocaleString('id-ID')}`:'Belum ada data.';
 $('lpdPrev').disabled=lpdPage<=0;$('lpdNext').disabled=lpdPage>=pages-1;
}
function lpdExcelValue(v,col){
 const s=String(v??'').trim();if(!s)return null;
 if([3,10,12].includes(col)){
  if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
  const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m){
   const d=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])));
   return (d.getTime()-Date.UTC(1899,11,30))/86400000;
  }
  return s;
 }
 if([11,13,14].includes(col)){
  const n=Number(s.replace(/,/g,''));return Number.isFinite(n)?n:s;
 }
 if(col===1&&/^\d+$/.test(s))return Number(s);
 return s;
}
async function lpdExportExcel(){
 try{
  if(!window.ExcelJS)throw new Error('Library ExcelJS belum siap. Periksa koneksi internet.');
  if(!db)throw new Error('Buka database utama terlebih dahulu.');
  lpdEnsureStore();
  const data=rows(`SELECT * FROM lpd_records ORDER BY COALESCE(source_site,''),id`);
  const wb=new ExcelJS.Workbook();wb.creator='Customer Data Studio';wb.subject='LPD';wb.title='LPD';
  const ws=wb.addWorksheet('Sheet1');
  ws.addRow([]);ws.addRow([]);ws.addRow(lpdHeaders);
  const lastRow=data.length+3;
  const widths=[18.109375,12.6640625,15.5546875,12.6640625,18,12.6640625,12.6640625,8.43,37,33.5546875,12.88671875,18.6640625,12.88671875,17,16.88671875,7.5546875,13.88671875];
  widths.forEach((w,i)=>ws.getColumn(i+1).width=w);
  ws.views=[{state:'frozen',xSplit:5,ySplit:3,topLeftCell:'F4'}];
  ws.getRow(3).font={name:'Aptos Narrow',size:11};
  ws.getRow(3).height=15;
  for(let i=0;i<data.length;i++){
   const x=data[i],r=i+4;
   const values=[
    null,lpdExcelValue(x.kd_customer,1),x.nama_customer||'',lpdExcelValue(x.tgl_faktur,3),
    String(x.nomor_faktur||''),x.nama_da||'',String(x.kd_da||''),String(x.divisi||''),
    x.da_asal||'',x.nama_employee||'',lpdExcelValue(x.tgl_jt,10),
    lpdExcelValue(x.nilai_faktur,11),lpdExcelValue(x.tgl_bayar,12),
    lpdExcelValue(x.nilai_pembayaran,13),lpdExcelValue(x.saldo,14),
    x.intagih||'',x.incancelbayar||''
   ];
   ws.addRow(values);
   ws.getRow(r).font={name:'Aptos Narrow',size:11};
   ws.getCell(r,1).value={formula:`H${r}&B${r}`,result:String(x.divisi||'')+String(x.kd_customer||'')};
  }
  ['D','K','M'].forEach(c=>{ws.getColumn(c.charCodeAt(0)-64).numFmt='dd/mm/yy'});
  ['L','N','O'].forEach(c=>{ws.getColumn(c.charCodeAt(0)-64).numFmt='_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)'});
  ws.autoFilter={from:'A3',to:{row:lastRow,column:17}};
  const buffer=await wb.xlsx.writeBuffer();
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='LPD.xlsx';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  if(typeof toast==='function')toast(`Export LPD berhasil · ${data.length.toLocaleString('id-ID')} baris.`);
 }catch(e){alert('Export LPD gagal: '+(e.message||e))}
}

function pwBind(){
 pw$('pwSubnav').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>pwSetTab(b.dataset.pwtab)));
 Object.keys(pwModCfg).forEach(module=>{const c=pwModCfg[module];pw$(c.file).addEventListener('change',()=>pwLoadWorkbook(module).catch(e=>alert(e.message)));});
 pw$('pwUsulanImport').onclick=()=>{try{pwImportGeneric('usulan')}catch(e){alert('Import Usulan gagal: '+e.message)}};
 ['pwUsulanSearch','pwNaikSearch','pwGabungSearch'].forEach(id=>pw$(id).addEventListener('input',()=>{const m=id==='pwUsulanSearch'?'usulan':id==='pwNaikSearch'?'naikturun':'gabung';pwRenderGeneric(m)}));
 pw$('pwUsulanExport').onclick=pwExportUsulanExcel;
 pw$('pwUsulanAdd').onclick=()=>pwAddManual('usulan');
 pw$('pwNaikAdd').onclick=()=>pwAddManual('naikturun');
 pw$('pwGabungAdd').onclick=()=>pwAddManual('gabung');
 ['pwUsulanRows','pwNaikRows','pwGabungRows'].forEach(id=>pw$(id).addEventListener('click',e=>{
  const edit=e.target.closest('[data-pw-edit]'),del=e.target.closest('[data-pw-delete]');
  if(edit)pwEditManual(edit.dataset.pwModule,Number(edit.dataset.pwEdit));
  if(del)pwDeleteManual(del.dataset.pwModule,Number(del.dataset.pwDelete));
 }));
 pw$('pwNaikImport').onclick=()=>{try{pwImportGeneric('naikturun')}catch(e){alert('Import RKP gagal: '+e.message)}};
 pw$('pwGabungImport').onclick=()=>{try{pwImportGeneric('gabung')}catch(e){alert('Import Gabung gagal: '+e.message)}};
 pw$('pwAreaImport').onclick=()=>{try{pwImportArea()}catch(e){alert('Import DA-KEC gagal: '+e.message)}};
 pw$('pwRefreshAll').onclick=()=>{try{pwRefreshAll();toast('Data modul dimuat ulang.')}catch(e){alert(e.message)}};
 pw$('pwAreaSyncNames').onclick=pwAreaSyncNames;
 pw$('pwAreaKecClose').onclick=pwCloseAreaKecamatanEditor;
 pw$('pwAreaKecCancel').onclick=pwCloseAreaKecamatanEditor;
 pw$('pwAreaKecModal').addEventListener('click',e=>{if(e.target.id==='pwAreaKecModal')pwCloseAreaKecamatanEditor()});
 pw$('pwAreaKecForm').addEventListener('submit',e=>{e.preventDefault();pwSaveAreaKecamatan()});
 pw$('pwAreaSearch').addEventListener('input',pwRenderArea);pw$('pwAreaDivFilter').addEventListener('change',pwRenderArea);
 pw$('pwAreaTable').addEventListener('change',e=>{const el=e.target.closest('[data-pw-map]');if(el)pwSetAreaDA(Number(el.dataset.pwMap),el.value)});
 pw$('pwAreaTable').addEventListener('click',e=>{
  const edit=e.target.closest('.pw-edit-area-kec'),del=e.target.closest('.pw-delete-area');
  try{
   if(edit){pwOpenAreaKecamatanEditor(edit.dataset.ids,edit.dataset.kec1,edit.dataset.kec2);return;}
   if(del)pwDeleteArea(del.dataset.ids);
  }catch(err){alert('Aksi DA-KEC gagal: '+(err.message||err))}
 });
 pw$('pwAreaAddToggle').onclick=()=>{pwRefreshAddDepo();pw$('pwAreaAddPanel').classList.toggle('show')};pw$('pwAreaAddCancel').onclick=()=>pw$('pwAreaAddPanel').classList.remove('show');pw$('pwAreaAddSave').onclick=pwAddArea;
 pw$('pwAddDepo').addEventListener('change',pwRefreshAddDiv);pw$('pwAddDiv').addEventListener('change',pwRefreshAddTeam);pw$('pwAddTeam').addEventListener('change',pwRefreshAddDA);pw$('pwAddDAAsis').addEventListener('change',()=>{if(!pw$('pwAddDATobe').value||pw$('pwAddDATobe').value===pw$('pwAddDAAsis').dataset.last){pw$('pwAddDATobe').value=pw$('pwAddDAAsis').value}pw$('pwAddDAAsis').dataset.last=pw$('pwAddDAAsis').value});
 ['usulan','naikturun','gabung','area'].forEach(m=>{const id={usulan:'pwUsulanTemplate',naikturun:'pwNaikTemplate',gabung:'pwGabungTemplate',area:'pwAreaTemplate'}[m];pw$(id).onclick=()=>pwDownloadTemplate(m)});
 pw$('pwDetailTabs').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{pwDetailType=b.dataset.pwdetail;pwDetailPage=0;pw$('pwDetailTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));pwRenderDetail()}));
 pw$('pwAreaDaLookupToggle').addEventListener('change',e=>pwSetAreaLookupEnabled(e.target.checked));
 pw$('pwAreaApprovalManage').onclick=pwOpenAreaApprovalModal;
 pw$('pwAreaApprovalClose').onclick=pwCloseAreaApprovalModal;
 pw$('pwAreaApprovalCloseBottom').onclick=pwCloseAreaApprovalModal;
 pw$('pwAreaApprovalRefresh').onclick=pwRenderAreaApprovalRows;
 pw$('pwAreaApprovalSaveAll').onclick=pwSaveAreaApprovalRows;
 pw$('pwAreaApprovalSearch').addEventListener('input',pwRenderAreaApprovalRows);
 pw$('pwAreaApprovalModal').addEventListener('click',e=>{if(e.target.id==='pwAreaApprovalModal')pwCloseAreaApprovalModal()});

 pw$('pwDetailSearch').addEventListener('input',()=>{pwDetailPage=0;if(pwDetailSearchTimer)clearTimeout(pwDetailSearchTimer);pwDetailSearchTimer=setTimeout(()=>{pwDetailSearchTimer=null;pwRenderDetail()},220)});['pwFilterDepo','pwFilterDA','pwFilterLPD','pwFilterProses','pwFilterIdentifikasi','pwFilterFinalAcc','pwFilterKeputusan'].forEach(id=>pw$(id).addEventListener('change',()=>{pwDetailPage=0;pwRenderDetail()}));pw$('pwDetailPageSize').onchange=()=>{pwDetailPage=0;pwRenderDetail()};pw$('pwDetailRefresh').onclick=pwRenderDetail;pw$('pwDetailPrev').onclick=()=>{pwDetailPage=Math.max(0,pwDetailPage-1);pwRenderDetail()};pw$('pwDetailNext').onclick=()=>{pwDetailPage++;pwRenderDetail()};pw$('pwDetailExport').onclick=pwExportDetail;
 pw$('pwDetailColumnControls').addEventListener('click',e=>{const b=e.target.closest('[data-col-group]');if(b){pwToggleDetailColumnGroup(b.dataset.colGroup);return;}if(e.target.closest('#pwDetailShowAll')){pwDetailHiddenGroups.clear();if(pwDetailType==='pecah')pwRenderDetail();else pwApplyDetailColumnVisibility();}});
 pw$('pwDetailRows').addEventListener('click',e=>{
  const edit=e.target.closest('[data-pw-detail-edit]');
  const del=e.target.closest('[data-pw-detail-delete]');
  const detail=e.target.closest('[data-pw-detail-row]');
  if(edit&&pwDetailType==='gabung'){pwEditManual('gabung',Number(edit.dataset.pwDetailEdit));return;}
  if(del&&pwDetailType==='gabung'){pwDeleteManual('gabung',Number(del.dataset.pwDetailDelete));return;}
  if(detail)pwShowDetailRaw(detail.dataset.pwDetailType,detail.dataset.pwDetailRow);
 });pw$('pwRawClose').onclick=()=>pw$('pwRawModal').classList.remove('show');pw$('pwRawModal').addEventListener('click',e=>{if(e.target.id==='pwRawModal')pw$('pwRawModal').classList.remove('show')});
 pw$('pwAreaHistoryBtn').onclick=()=>{pwRenderHistory();document.getElementById('pwAreaHistoryRows').scrollIntoView({behavior:'smooth',block:'nearest'})};
 pw$('pwAreaExport').onclick=pwExportAreaExcel;
 pw$('pwReviewRun').onchange=()=>{pwCurrentRunId=Number(pw$('pwReviewRun').value)||null;pwRenderReview()};pw$('pwReviewFilter').onchange=pwRenderReview;pw$('pwReviewSearch').addEventListener('input',pwRenderReview);pw$('pwReviewRefresh').onclick=pwRenderReview;pw$('pwReviewExport').onclick=pwExportReview;
 pw$('pwReviewRows').addEventListener('click',e=>{const b=e.target.closest('.pw-save-review');if(b)pwSaveReviewRow(b.closest('tr'))});
 pw$('pwExclusionRows').addEventListener('click',e=>{const b=e.target.closest('.pw-toggle-exclusion');if(b)pwToggleExclusion(b.dataset.code,b.dataset.div,Number(b.dataset.active)!==1)});
 pw$('pwRekapRefresh').onclick=pwRenderRekapLL;pw$('pwRekapTabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{pwRekapTab=b.dataset.rekaptab;pwRenderRekapPane()});pw$('pwRekapRouteMode').querySelectorAll('button').forEach(b=>b.onclick=()=>{pw$('pwRekapRouteMode').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));pwRenderRekapPane()});['pwRekapDepo','pwRekapDiv','pwRekapTeam','pwJtbDepo','pwRangeDepo','pwRangeDiv'].forEach(id=>pw$(id).addEventListener('change',pwRenderRekapLL));pw$('pwSaveRangeSettings').onclick=()=>{try{pwSaveRangeSettings()}catch(e){alert(e.message)}};pw$('pwExportRekapRute').onclick=()=>pwExportRekap('rute');pw$('pwExportJTB').onclick=()=>pwExportRekap('jtb');pw$('pwExportRange').onclick=()=>pwExportRekap('range');pw$('pwSaveFullWorkbook').onclick=pwSaveFullWorkbookTemplate;pw$('pwExportFullWorkbook').onclick=pwExportFullWorkbook;pwUpdateTemplateStatus().catch(e=>console.warn('Status workbook acuan:',e.message));
 pw$('pwExportPW').onclick=pwExportReview;pw$('pwExportGB').onclick=pwExportGabung;pw$('pwExportReport').onclick=pwExportReport;
}
const pwOldAfterOpen=afterOpen;
afterOpen=function(){pwOldAfterOpen();try{pwEnsureStore();if(pw$('pecahWilayah')?.classList.contains('active')){pwRefreshAll();persist().catch(e=>console.warn('Pecah Wilayah autosave:',e.message));}}catch(e){console.warn('Pecah Wilayah init:',e.message)}};
const pwOldSetPage=setPage;
setPage=function(p){pwOldSetPage(p);if(p==='pecahWilayah'){pw$('pageTitle').textContent='Pecah Wilayah';pw$('pageTitle').nextElementSibling.textContent='Pengolahan usulan, naik turun toko, gabung langganan, dan simulasi perubahan area.';if(db)pwRefreshAll();}};
pwBind();
if(db){try{pwEnsureStore();if(pw$('pecahWilayah')?.classList.contains('active'))pwRefreshAll()}catch(e){console.warn(e)}}

// DT037 Master Sales name update.
salesNameBind();

// LPD bindings and database lifecycle.
function lpdBind(){
 $('lpdExportExcel').onclick=lpdExportExcel;
 $('lpdOpenImport').onclick=()=>{setPage('importPage');setTimeout(()=>$('lpdRawImportPanel').scrollIntoView({behavior:'smooth',block:'start'}),80)};
 $('lpdParseRawButton').onclick=lpdParseSelectedFiles;
 $('lpdCommitRawButton').onclick=lpdCommitRawImport;
 $('lpdRawFileInput').addEventListener('change',()=>{lpdPendingRawImport=null;$('lpdCommitRawButton').disabled=true;$('lpdRawPreview').innerHTML='';$('lpdRawImportStatus').textContent=`${$('lpdRawFileInput').files.length} file dipilih. Klik Periksa File TXT.`});
 $('lpdSearch').addEventListener('input',()=>{lpdPage=0;if(lpdSearchTimer)clearTimeout(lpdSearchTimer);lpdSearchTimer=setTimeout(lpdRender,220)});
 ['lpdFilterDepo','lpdFilterDiv','lpdFilterDA','lpdFilterDAAsal','lpdDateFrom','lpdDateTo'].forEach(id=>$(id).addEventListener('change',()=>{lpdPage=0;lpdRender()}));
 $('lpdPageSize').onchange=()=>{lpdPageSize=Number($('lpdPageSize').value||50);lpdPage=0;lpdRender()};
 $('lpdReset').onclick=()=>{
  $('lpdSearch').value='';
  ['lpdFilterDepo','lpdFilterDiv','lpdFilterDA','lpdFilterDAAsal','lpdDateFrom','lpdDateTo'].forEach(id=>$(id).value='');
  lpdPage=0;lpdRender();
 };
 $('lpdPrev').onclick=()=>{lpdPage=Math.max(0,lpdPage-1);lpdRender()};
 $('lpdNext').onclick=()=>{lpdPage++;lpdRender()};
}
const lpdBaseAfterOpen=afterOpen;
afterOpen=function(){try{lpdEnsureStore()}catch(e){console.warn('LPD schema init:',e)}lpdBaseAfterOpen();try{lpdRefreshSummary();if($('lpdPage').classList.contains('active'))lpdRender()}catch(e){console.warn('LPD render:',e)}};
const lpdBaseSetPage=setPage;
setPage=function(p){lpdBaseSetPage(p);if(p==='lpdPage'){$('pageTitle').textContent='LPD';$('pageTitle').nextElementSibling.textContent='Pengolahan dan pemantauan data LPD.';if(db){lpdEnsureStore();lpdRender()}else{lpdRefreshSummary();$('lpdRows').innerHTML='<tr><td colspan="17" class="muted">Buka database utama terlebih dahulu. Data LPD disimpan di database lokal yang sama.</td></tr>'}}};
lpdBind();
if(db){try{lpdEnsureStore();if($('lpdPage')?.classList.contains('active'))lpdRender()}catch(e){console.warn('LPD first render:',e)}}
})();
