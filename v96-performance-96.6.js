/* V96 performance, dashboard and linked-filter layer */
/* CustomerStudio V96 performance layer.
   Cache-first SQLite + Supabase delta sync, fast active dashboard and linked area filters.
   Loaded by v95-integration-96.6.js after V95 declarations but before init().
*/
(function(){
'use strict';

const V96_TABLES = V95_TABLES;
let v96DeltaPromise = null;
let v96DeltaEnabled = false;
let v96PollTimer = null;
let v96DashboardAt = 0;
let v96DashboardValue = null;
let v96ApplyingRemote = false;
const v96BaseAutoPersistSchedule = v95ScheduleAutoPersist;
v95ScheduleAutoPersist = function(statement){ if(v96ApplyingRemote)return; return v96BaseAutoPersistSchedule(statement); };
const V96_FILTER_GROUPS = {
  customer: {
    ids:['fDepo','fDiv','fTeam','fDA','fKec','fKel','fDACover','fHp','fMinggu'],
    cols:{fDepo:'a.depo',fDiv:'a.divisi',fTeam:'a.team',fDA:'a.da_code',fKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",fKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",fDACover:'a.da_code',fHp:'a.hp',fMinggu:'a.minggu'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  map: {
    ids:['mapDepo','mapDiv','mapDA','mapKec','mapKel','mapDACover','mapHp','mapMinggu'],
    cols:{mapDepo:"COALESCE(NULLIF(trim(s.depo),''),a.depo)",mapDiv:"COALESCE(NULLIF(trim(s.divisi),''),a.divisi)",mapDA:'a.da_code',mapKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",mapKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",mapDACover:'a.da_code',mapHp:'a.hp',mapMinggu:'a.minggu'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  maps: {
    ids:['mmDepo','mmDiv','mmDA','mmKec','mmKel','mmDACover','mmHp','mmMinggu'],
    cols:{mmDepo:'a.depo',mmDiv:'a.divisi',mmDA:'a.da_code',mmKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",mmKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",mmDACover:'a.da_code',mmHp:'a.hp',mmMinggu:'a.minggu'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  route: {
    ids:['rrDepo','rrDiv','rrTeam','rrDA','rrKec','rrKel','rrDACover'],
    cols:{rrDepo:"COALESCE(NULLIF(trim(s.depo),''),a.depo)",rrDiv:"COALESCE(NULLIF(trim(s.divisi),''),a.divisi)",rrTeam:"COALESCE(NULLIF(trim(s.team),''),a.team)",rrDA:'a.da_code',rrKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",rrKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",rrDACover:'a.da_code'},
    base:'assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))'
  },
  sales: {
    ids:['salesDepo','salesDiv','salesDA','salesKec','salesKel','salesDACover'],
    cols:{salesDepo:'s.depo',salesDiv:'s.divisi',salesDA:'s.da_code',salesKec:"COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)",salesKel:"COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)",salesDACover:'s.da_code'},
    base:'sales s JOIN assignments a ON upper(trim(a.da_code))=upper(trim(s.da_code)) JOIN customers c ON c.customer_code=a.customer_code'
  },
  cover: {
    ids:['coverDepo','coverKec','coverDA'],
    cols:{coverDepo:'depo',coverKec:'kecamatan',coverDA:'da_code'},
    base:'area_cover ac'
  },
  lpd: {
    ids:['lpdFilterDepo','lpdFilterDiv','lpdFilterDA','lpdFilterDAAsal','lpdFilterKec','lpdFilterKel','lpdFilterDACover'],
    cols:{lpdFilterDepo:'source_depot',lpdFilterDiv:'divisi',lpdFilterDA:'kd_da',lpdFilterDAAsal:'da_asal',lpdFilterKec:'kecamatan',lpdFilterKel:'kelurahan',lpdFilterDACover:'kd_da'},
    base:'lpd_records l LEFT JOIN customers c ON c.customer_code=l.kd_customer'
  },
  pw: {
    ids:['pwFilterDepo','pwFilterDA','pwFilterKec','pwFilterKel','pwFilterDACover'],
    cols:{pwFilterDepo:'d.depo',pwFilterDA:'d.nama_da',pwFilterKec:'d.kecamatan',pwFilterKel:'c.kelurahan',pwFilterDACover:'d.da_tobe'},
    base:'pw_detail_cache d LEFT JOIN customers c ON c.customer_code=d.customer_code'
  }
};
const V96_COLUMNS = {
 fDepo:'a.depo',fDiv:'a.divisi',fTeam:'a.team',fDA:'a.da_code',fKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',fKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',fDACover:'a.da_code',fHp:'a.hp',fMinggu:'a.minggu',
 mapDepo:'COALESCE(NULLIF(trim(s.depo),\'\'),a.depo)',mapDiv:'COALESCE(NULLIF(trim(s.divisi),\'\'),a.divisi)',mapDA:'a.da_code',mapKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',mapKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',mapDACover:'a.da_code',mapHp:'a.hp',mapMinggu:'a.minggu',
 mmDepo:'a.depo',mmDiv:'a.divisi',mmDA:'a.da_code',mmKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',mmKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',mmDACover:'a.da_code',mmHp:'a.hp',mmMinggu:'a.minggu',
 rrDepo:'COALESCE(NULLIF(trim(s.depo),\'\'),a.depo)',rrDiv:'COALESCE(NULLIF(trim(s.divisi),\'\'),a.divisi)',rrTeam:'COALESCE(NULLIF(trim(s.team),\'\'),a.team)',rrDA:'a.da_code',rrKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',rrKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',rrDACover:'a.da_code',
 salesDepo:'s.depo',salesDiv:'s.divisi',salesDA:'s.da_code',salesKec:'COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)',salesKel:'COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)',salesDACover:'s.da_code',
 coverDepo:'ac.depo',coverKec:'ac.kecamatan1',coverDA:'ac.cover_ab2',
 lpdFilterDepo:'l.source_depot',lpdFilterDiv:'l.divisi',lpdFilterDA:'l.kd_da',lpdFilterDAAsal:'l.da_asal',lpdFilterKec:'c.kecamatan',lpdFilterKel:'c.kelurahan',lpdFilterDACover:'l.kd_da',
 pwFilterDepo:'d.depo',pwFilterDA:'d.nama_da',pwFilterLPD:"''",pwFilterProses:"(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)",pwFilterIdentifikasi:'d.sumber_proses',pwFilterFinalAcc:"'-'",pwFilterKeputusan:"(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)",pwFilterKec:'d.kecamatan',pwFilterKel:'c.kelurahan',pwFilterDACover:'d.da_tobe'
};

function v96Values(id){const el=document.getElementById(id);return el&&el.value?[String(el.value)]:[];}
function v96Esc(v){return typeof v95Esc==='function'?v95Esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function v96GetAssignmentColumns(){return new Set(rows('PRAGMA table_info("assignments")').map(x=>x.name));}
function v96EnsureFilter(id,label,afterId){
 if(document.getElementById(id))return;
 const anchor=document.getElementById(afterId);if(!anchor)return;
 const el=document.createElement('select');el.id=id;el.title=label;el.innerHTML='<option value="">'+label+'</option>';
 anchor.insertAdjacentElement('afterend',el);
}
function v96AddRegionalFilters(){
 [['fKec','Semua Kecamatan','fTeam'],['fKel','Semua Kelurahan','fKec'],['fDACover','Semua DA Cover','fDA'],
  ['mapKel','Semua Kelurahan','mapKec'],['mapDACover','Semua DA Cover','mapDA'],
  ['mmKec','Semua Kecamatan','mmDiv'],['mmKel','Semua Kelurahan','mmKec'],['mmDACover','Semua DA Cover','mmDA'],
  ['rrKec','Semua Kecamatan','rrTeam'],['rrKel','Semua Kelurahan','rrKec'],['rrDACover','Semua DA Cover','rrDA'],
  ['salesKec','Semua Kecamatan','salesDiv'],['salesKel','Semua Kelurahan','salesKec'],['salesDACover','Semua DA Cover','salesDA'],
  ['coverKec','Semua Kecamatan','coverDepo'],['coverDA','Semua DA Cover','coverKec'],
  ['lpdFilterKec','Semua Kecamatan','lpdFilterDiv'],['lpdFilterKel','Semua Kelurahan','lpdFilterKec'],['lpdFilterDACover','Semua DA Cover','lpdFilterDA'],
  ['pwFilterKec','Semua Kecamatan','pwFilterDA'],['pwFilterKel','Semua Kelurahan','pwFilterKec'],['pwFilterDACover','Semua DA Cover','pwFilterKel']
 ].forEach(x=>v96EnsureFilter(...x));
}
function v96SetSelectOptions(id,label,values){
 const el=document.getElementById(id);if(!el)return;
 const previous=el.value;
 const unique=[...new Set((values||[]).map(x=>String(x??'').trim()).filter(Boolean))];
 el.innerHTML='<option value="">'+v96Esc(label)+'</option>'+unique.map(v=>'<option value="'+v96Esc(v)+'">'+v96Esc(v)+'</option>').join('');
 if(unique.includes(previous))el.value=previous;
}
function v96FilterWhere(group,omitId){
 const g=V96_FILTER_GROUPS[group],clauses=[],params=[];
 for(const id of g.ids){if(id===omitId)continue;const v=v96Values(id)[0];if(!v)continue;
  if(id==='coverKec'){clauses.push('(ac.kecamatan1=? OR ac.kecamatan2=?)');params.push(v,v);continue;}
  if(id==='coverDA'){clauses.push('(ac.cover_ab2 LIKE ? OR ac.cover_ab3 LIKE ? OR ac.team_ot_ab2 LIKE ? OR ac.team_ot_ab3 LIKE ? OR ac.pilot_ab4 LIKE ?)');params.push(...Array(5).fill('%'+v+'%'));continue;}
  if(id.endsWith('DACover')){const predicate=v96DaCoverPredicate(group,v);if(predicate){clauses.push(predicate.sql);params.push(...predicate.params);}continue;}
  const col=V96_COLUMNS[id];if(!col)continue;
  if(id==='pwFilterProses'||id==='pwFilterKeputusan'){const expr="(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)";clauses.push(expr+'=?');params.push(v);continue;}
  clauses.push(col+'=?');params.push(v);
 }
 if(group==='route'){clauses.push("upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')");clauses.push('CAST(trim(COALESCE(a.hp,\'\')) AS INTEGER) BETWEEN 1 AND 6');}
 return {sql:clauses.length?'WHERE '+clauses.join(' AND '):'',params};
}
function v96CoverDaCodes(){
 if(!db)return [];
 const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
 const found=new Set();
 try{const data=rows('SELECT '+fields.join(',')+' FROM area_cover');for(const r of data)for(const field of fields){const raw=String(r[field]||'');const matches=raw.match(/[A-Za-z0-9]{6}/g);if(matches)matches.forEach(x=>found.add(x.toUpperCase()));}}
 catch(e){console.warn('Baca DA Cover:',e.message||e);}
 return [...found];
}
const v96CoverLocationMemo=new Map();
function v96NormDistrict(value){return String(value||'').trim().toUpperCase().replace(/^\d+\s*[-.]\s*/, '').replace(/\s+/g,' ');}
function v96ExtractCoverCodes(row){
 const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'],out=new Set();
 for(const f of fields){const raw=String(row?.[f]||'');const matches=raw.match(/[A-Za-z0-9]{6}/g)||[];matches.forEach(x=>out.add(x.toUpperCase()));}
 return out;
}
function v96CoverCodesForLocation(depo,kecamatan){
 if(!db||!depo||!kecamatan)return [];
 const depot=String(depo).trim().toUpperCase(),district=v96NormDistrict(kecamatan),key=depot+'|'+district,out=new Set();
 if(v96CoverLocationMemo.has(key))return [...v96CoverLocationMemo.get(key)];
 try{
  const rowsForDepot=rows('SELECT * FROM area_cover WHERE upper(trim(COALESCE(depo,\'\'))) = ?',[depot]);
  for(const r of rowsForDepot){
   const names=[r.kecamatan1,r.kecamatan2].map(v96NormDistrict);
   if(names.includes(district))for(const code of v96ExtractCoverCodes(r))out.add(code);
  }
 }catch(e){console.warn('Lookup DA Cover:',e.message||e);}
 v96CoverLocationMemo.set(key,new Set(out));return [...out];
}
function v96DaCoverPredicate(group,selected){
 const v=String(selected||'').trim();if(!v)return null;
 const region={
  customer:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  map:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  maps:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  route:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  sales:["COALESCE(NULLIF(trim(s.depo),''),a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  lpd:["l.source_depot","c.kecamatan"],
  pw:["d.depo","d.kecamatan"]
 }[group];
 if(group==='lpdOuter'){
  const district="upper(trim(CASE WHEN instr(ac.kecamatan1,'-')>0 THEN substr(ac.kecamatan1,instr(ac.kecamatan1,'-')+1) ELSE ac.kecamatan1 END))=upper(trim(CASE WHEN instr(c_cov.kecamatan,'-')>0 THEN substr(c_cov.kecamatan,instr(c_cov.kecamatan,'-')+1) ELSE c_cov.kecamatan END)) OR upper(trim(CASE WHEN instr(ac.kecamatan2,'-')>0 THEN substr(ac.kecamatan2,instr(ac.kecamatan2,'-')+1) ELSE ac.kecamatan2 END))=upper(trim(CASE WHEN instr(c_cov.kecamatan,'-')>0 THEN substr(c_cov.kecamatan,instr(c_cov.kecamatan,'-')+1) ELSE c_cov.kecamatan END))";
  const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
  const contains=fields.map(f=>"instr(upper(COALESCE(ac."+f+",'')),upper(?))>0").join(' OR ');
  return {sql:`EXISTS (SELECT 1 FROM customers c_cov JOIN area_cover ac ON upper(trim(ac.depo))=upper(trim(lpd_records.source_depot)) AND (${district}) WHERE c_cov.customer_code=lpd_records.kd_customer AND (${contains}))`,params:[v,v,v,v,v]};
 }
 if(!region)return null;
 const [depoExpr,kecExpr]=region;
 const district="upper(trim(CASE WHEN instr(ac.kecamatan1,'-')>0 THEN substr(ac.kecamatan1,instr(ac.kecamatan1,'-')+1) ELSE ac.kecamatan1 END))=upper(trim(CASE WHEN instr(("+kecExpr+"),'-')>0 THEN substr(("+kecExpr+"),instr(("+kecExpr+"),'-')+1) ELSE ("+kecExpr+") END)) OR upper(trim(CASE WHEN instr(ac.kecamatan2,'-')>0 THEN substr(ac.kecamatan2,instr(ac.kecamatan2,'-')+1) ELSE ac.kecamatan2 END))=upper(trim(CASE WHEN instr(("+kecExpr+"),'-')>0 THEN substr(("+kecExpr+"),instr(("+kecExpr+"),'-')+1) ELSE ("+kecExpr+") END))";
 const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
 const contains=fields.map(f=>"instr(upper(COALESCE(ac."+f+",'')),upper(?))>0").join(' OR ');
 return {sql:`EXISTS (SELECT 1 FROM area_cover ac WHERE upper(trim(ac.depo))=upper(trim(${depoExpr})) AND (${district}) AND (${contains}))`,params:[v,v,v,v,v]};
}
function v96DaCoverOptionsForGroup(group,filter){
 const region={
  customer:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  map:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  maps:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  route:["COALESCE(a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  sales:["COALESCE(NULLIF(trim(s.depo),''),a.depo,'')","COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')"],
  lpd:["l.source_depot","c.kecamatan"],pw:["d.depo","d.kecamatan"]
 }[group];
 if(!region)return v96CoverDaCodes();
 const [depoExpr,kecExpr]=region,g=V96_FILTER_GROUPS[group];
 const regionRows=rows(`SELECT DISTINCT ${depoExpr} AS depo,${kecExpr} AS kecamatan FROM ${g.base} ${filter.sql}`,filter.params);
 const out=new Set();
 for(const r of regionRows)for(const code of v96CoverCodesForLocation(r.depo,r.kecamatan))out.add(code);
 return [...out].sort();
}
const v96FilterRefreshAt=new Map();
function v96FilterPlaceholder(id){
 if(id==='coverKec')return 'Semua Kecamatan';
 if(id==='coverDA'||id.endsWith('DACover'))return 'Semua DA Cover';
 if(id==='lpdFilterDAAsal')return 'Semua DA Asal';
 if(id==='fDA'||id==='mapDA'||id==='mmDA'||id==='rrDA'||id==='salesDA'||id==='lpdFilterDA'||id==='pwFilterDA')return 'Semua DA';
 if(id.endsWith('Depo'))return 'Semua Depo';
 if(id.endsWith('Div'))return 'Semua Divisi';
 if(id.endsWith('Team'))return 'Semua Tim';
 if(id.endsWith('Kec'))return 'Semua Kecamatan';
 if(id.endsWith('Kel'))return 'Semua Kelurahan';
 if(id.endsWith('Hp'))return 'Semua Rute/HP';
 if(id.endsWith('Minggu'))return 'Semua Pekan/Minggu';
 return 'Semua';
}
function v96RefreshFilterGroup(group,force=false){
 if(!db||!V96_FILTER_GROUPS[group])return;
 const now=Date.now(),last=v96FilterRefreshAt.get(group)||0;
 if(!force&&now-last<2500)return;
 v96FilterRefreshAt.set(group,now);
 const g=V96_FILTER_GROUPS[group];
 for(const id of g.ids){
  const filter=v96FilterWhere(group,id),col=V96_COLUMNS[id];
  try{
   let list=[];
   if(id==='coverKec'){
    const data=rows('SELECT kecamatan1,kecamatan2 FROM area_cover ac '+filter.sql,filter.params);
    list=[...new Set(data.flatMap(x=>[x.kecamatan1,x.kecamatan2]).map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
   }else if(id==='coverDA'){
    const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
    const data=rows('SELECT '+fields.join(',')+' FROM area_cover ac '+filter.sql,filter.params);const set=new Set();
    data.forEach(r=>v96ExtractCoverCodes(r).forEach(x=>set.add(x)));list=[...set].sort();
   }else if(id.endsWith('DACover'))list=v96DaCoverOptionsForGroup(group,filter);
   else{
    let sql='SELECT DISTINCT '+col+' AS v FROM '+g.base+' '+filter.sql+(filter.sql?' AND ':' WHERE ')+'trim(COALESCE(CAST('+col+' AS TEXT),\'\'))<>\'\'';
    if(id==='mmHp')sql+=' AND CAST('+col+' AS INTEGER) BETWEEN 1 AND 6';
    sql+=' ORDER BY v COLLATE NOCASE LIMIT 3000';
    list=rows(sql,filter.params).map(x=>x.v);
   }
   v96SetSelectOptions(id,v96FilterPlaceholder(id),list);
  }catch(e){console.warn('V96 filter '+id+':',e.message||e);}
 }
}

function v96RefreshSimpleFilter(id,label,sql){try{v96SetSelectOptions(id,label,rows(sql).map(x=>x.v));}catch(e){console.warn(e);}}
function v96RefreshAllFilterOptions(){
 if(!db)return;
 ['customer','map','maps','route','sales','cover','lpd','pw'].forEach(v96RefreshFilterGroup);
}
const V96_FILTER_ORDER={
 customer:['fDepo','fDiv','fTeam','fKec','fKel','fDA','fDACover','fHp','fMinggu'],
 map:['mapDepo','mapDiv','mapKec','mapKel','mapDA','mapDACover','mapHp','mapMinggu'],
 maps:['mmDepo','mmDiv','mmKec','mmKel','mmDA','mmDACover','mmHp','mmMinggu'],
 route:['rrDepo','rrDiv','rrTeam','rrKec','rrKel','rrDA','rrDACover'],
 sales:['salesDepo','salesDiv','salesKec','salesKel','salesDA','salesDACover'],
 cover:['coverDepo','coverKec','coverDA'],
 lpd:['lpdFilterDepo','lpdFilterDiv','lpdFilterKec','lpdFilterKel','lpdFilterDAAsal','lpdFilterDA','lpdFilterDACover'],
 pw:['pwFilterDepo','pwFilterKec','pwFilterKel','pwFilterDA','pwFilterDACover']
};
function v96ClearDescendantFilters(group,changedId){
 const order=V96_FILTER_ORDER[group]||[],index=order.indexOf(changedId);
 if(index<0)return;
 for(const id of order.slice(index+1)){const el=document.getElementById(id);if(el)el.value='';}
}
function v96BindFilterEvents(){
 const groups={fDepo:'customer',fDiv:'customer',fTeam:'customer',fDA:'customer',fKec:'customer',fKel:'customer',fDACover:'customer',fHp:'customer',fMinggu:'customer',
  mapDepo:'map',mapDiv:'map',mapDA:'map',mapKec:'map',mapKel:'map',mapDACover:'map',mapHp:'map',mapMinggu:'map',
  mmDepo:'maps',mmDiv:'maps',mmDA:'maps',mmKec:'maps',mmKel:'maps',mmDACover:'maps',mmHp:'maps',mmMinggu:'maps',
  rrDepo:'route',rrDiv:'route',rrTeam:'route',rrDA:'route',rrKec:'route',rrKel:'route',rrDACover:'route',
  salesDepo:'sales',salesDiv:'sales',salesDA:'sales',salesKec:'sales',salesKel:'sales',salesDACover:'sales',
  coverDepo:'cover',coverKec:'cover',coverDA:'cover',
  lpdFilterDepo:'lpd',lpdFilterDiv:'lpd',lpdFilterDA:'lpd',lpdFilterDAAsal:'lpd',lpdFilterKec:'lpd',lpdFilterKel:'lpd',lpdFilterDACover:'lpd',
  pwFilterDepo:'pw',pwFilterDA:'pw',pwFilterKec:'pw',pwFilterKel:'pw',pwFilterDACover:'pw'};
 Object.entries(groups).forEach(([id,group])=>{
  const el=document.getElementById(id);if(!el||el.dataset.v96Bound)return;el.dataset.v96Bound='1';
  el.addEventListener('change',event=>{
   event.stopImmediatePropagation();
   v96ClearDescendantFilters(group,id);
   v96FilterRefreshAt.delete(group);
   v96RefreshFilterGroup(group,true);
   if(group==='customer'){page=0;loadCustomers();}
   else if(group==='map'){try{drawMap();}catch(e){console.warn('Refresh peta:',e);}}
   else if(group==='maps'){try{if(typeof myMapsMode==='undefined'||myMapsMode==='filter')processMyMapsByFilter();}catch(e){console.warn('Refresh My Maps:',e);}}
   else if(group==='route'){try{rrBuild();}catch(e){console.warn(e);}}
   else if(group==='sales')loadSales();else if(group==='cover')loadCover();else if(group==='lpd'){lpdPage=0;lpdRender();}else if(group==='pw'){pwDetailPage=0;pwRenderDetail();}
  },true);
 });
 ['pwFilterLPD','pwFilterProses','pwFilterIdentifikasi','pwFilterFinalAcc','pwFilterKeputusan'].forEach(id=>{const el=document.getElementById(id);if(!el||el.dataset.v96Bound)return;el.dataset.v96Bound='1';el.addEventListener('change',event=>{event.stopImmediatePropagation();pwDetailPage=0;pwRenderDetail();},true);});
}
function v96SetFilterStyles(){
 if(document.getElementById('v96-filter-style'))return;
 const style=document.createElement('style');style.id='v96-filter-style';style.textContent='.filters select,.pw-detail-searchline select{min-width:125px;max-width:100%}@media(max-width:760px){.filters select,.pw-detail-searchline select{width:100%;min-height:38px}}';document.head.appendChild(style);
}

/* ---------- IndexedDB cache-first and row-level delta synchronization ---------- */
function v96EnsureMeta(target){
 target.run("CREATE TABLE IF NOT EXISTS _v96_sync_meta(meta_key TEXT PRIMARY KEY,meta_value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS _v96_flags(id INTEGER PRIMARY KEY CHECK(id=1),remote_apply INTEGER NOT NULL DEFAULT 0); INSERT OR IGNORE INTO _v96_flags(id,remote_apply) VALUES(1,0);");
}
function v96Cursor(){try{return Number(rows("SELECT meta_value FROM _v96_sync_meta WHERE meta_key='remote_cursor'")[0]?.meta_value||0);}catch(e){return 0;}}
function v96SetCursor(n){db.run("INSERT OR REPLACE INTO _v96_sync_meta(meta_key,meta_value) VALUES('remote_cursor',?),('cache_initialized','1')",[String(Number(n)||0)]);}
function v96CacheInitialized(target){try{return rowsFromDb(target,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='cache_initialized'")[0]?.meta_value==='1';}catch(e){return false;}}
function v96InstallGuardedQueue(target,hooksAlreadyInstalled=false){
 const hasQueue=rowsFromDb(target,"SELECT name FROM sqlite_master WHERE type='table' AND name='_v95_change_queue'").length>0;
 if(!hasQueue)v95InstallChangeQueue(target);else if(!hooksAlreadyInstalled)v95InstallAutoPersistHooks(target);
 v96EnsureMeta(target);
 const expected=Object.keys(V96_TABLES).length*3;
 const installed=rowsFromDb(target,"SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'v95q_%'").length;
 const marker=rowsFromDb(target,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='guarded_queue_version'")[0]?.meta_value;
 if(marker==='2'&&installed>=expected)return;
 for(const [table,meta] of Object.entries(V96_TABLES)){
  const pk=meta.pk,ti='"'+table+'"',pi='"'+pk+'"',base='v95q_'+table.replace(/[^a-z0-9_]/gi,'_');
  target.run('DROP TRIGGER IF EXISTS "'+base+'_i"; DROP TRIGGER IF EXISTS "'+base+'_u"; DROP TRIGGER IF EXISTS "'+base+'_d";');
  target.run(`CREATE TRIGGER "${base}_i" AFTER INSERT ON ${ti} WHEN COALESCE((SELECT remote_apply FROM _v96_flags WHERE id=1),0)=0 BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U') ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
  target.run(`CREATE TRIGGER "${base}_u" AFTER UPDATE ON ${ti} WHEN COALESCE((SELECT remote_apply FROM _v96_flags WHERE id=1),0)=0 BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) SELECT '${table}',json_quote(OLD.${pi}),'D' WHERE OLD.${pi} IS NOT NEW.${pi} ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D'; INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(NEW.${pi}),'U') ON CONFLICT(table_name,pk_json) DO UPDATE SET op='U'; END;`);
  target.run(`CREATE TRIGGER "${base}_d" AFTER DELETE ON ${ti} WHEN COALESCE((SELECT remote_apply FROM _v96_flags WHERE id=1),0)=0 BEGIN INSERT INTO _v95_change_queue(table_name,pk_json,op) VALUES('${table}',json_quote(OLD.${pi}),'D') ON CONFLICT(table_name,pk_json) DO UPDATE SET op='D'; END;`);
 }
 target.run("INSERT OR REPLACE INTO _v96_sync_meta(meta_key,meta_value) VALUES('guarded_queue_version','2')");
}

function v96ValidateCache(candidate){
 const list=rowsFromDb(candidate,"SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name);
 if(!Object.keys(V96_TABLES).every(t=>list.includes(t)))return false;
 const required={assignments:['assignment_id','customer_code','da_code','hp','depo','divisi','team','minggu','kecamatan','kelurahan'],customers:['customer_code','customer_label','status_customer','no_identitas','kecamatan','kelurahan'],sales:['da_code','depo','divisi','team','nama_da','display_order','status_da'],area_cover:['id','depo','kecamatan1','kecamatan2','cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4']};
 for(const [table,cols] of Object.entries(required)){const actual=new Set(rowsFromDb(candidate,`PRAGMA table_info("${table}")`).map(x=>x.name));if(cols.some(c=>!actual.has(c)))return false;}
 return true;
}
async function v96RemoteMax(){
 const {data,error}=await v95Client.from('v96_sync_changes').select('id').order('id',{ascending:false}).limit(1);
 if(error)throw new Error(error.message);return Number(data?.[0]?.id||0);
}
function v96Chunks(items,size){const out=[];for(let i=0;i<items.length;i+=size)out.push(items.slice(i,i+size));return out;}
async function v96SyncDelta(){
 if(!v96DeltaEnabled||!v95CloudReady||!db||!v95Client||!v95Session)return {changes:0,disabled:!v96DeltaEnabled};
 if(v96DeltaPromise)return v96DeltaPromise;
 v96DeltaPromise=(async()=>{
  const cursor=v96Cursor();let offset=0,high=cursor;const latest=new Map();
  for(;;){
   const {data,error}=await v95Client.from('v96_sync_changes').select('id,table_name,pk_value,operation').gt('id',cursor).order('id',{ascending:true}).range(offset,offset+499);
   if(error)throw new Error('Delta Supabase: '+error.message);
   if(!data?.length)break;
   for(const r of data){high=Math.max(high,Number(r.id)||0);if(!V96_TABLES[r.table_name])continue;latest.set(r.table_name+'|'+String(r.pk_value),{table:r.table_name,key:String(r.pk_value),op:r.operation});}
   offset+=data.length;if(data.length<500)break;
  }
  if(high===cursor)return {changes:0};
  const localPending=new Set(rows('SELECT table_name,pk_json FROM _v95_change_queue').map(x=>x.table_name+'|'+String(JSON.parse(x.pk_json))));
  const grouped=new Map();for(const x of latest.values()){if(localPending.has(x.table+'|'+x.key))continue;if(!grouped.has(x.table))grouped.set(x.table,[]);grouped.get(x.table).push(x);}
  let count=0,coreChanged=false;
  v96ApplyingRemote=true;
  db.run('UPDATE _v96_flags SET remote_apply=1 WHERE id=1');
  try{
   for(const [table,items] of grouped){
    const pk=V96_TABLES[table].pk;
    const deletes=items.filter(x=>x.op==='D').map(x=>x.key);
    for(const part of v96Chunks(deletes,150))if(part.length)db.run(`DELETE FROM "${table}" WHERE "${pk}" IN (${part.map(()=>'?').join(',')})`,part);
    const updates=items.filter(x=>x.op!=='D').map(x=>x.key);
    for(const part of v96Chunks(updates,100)){
     if(!part.length)continue;
     const {data,error}=await v95Client.from(table).select('*').in(pk,part);
     if(error)throw new Error(table+': '+error.message);
     const cols=rows('PRAGMA table_info("'+table+'")').map(x=>x.name);
     const stmt=db.prepare('INSERT OR REPLACE INTO "'+table+'" ('+cols.map(c=>'"'+c+'"').join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')');
     try{for(const r of data||[])stmt.run(cols.map(c=>r[c]===undefined?null:r[c]));}finally{stmt.free();}
    }
    count+=items.length;if(['assignments','customers','sales','area_cover'].includes(table))coreChanged=true;
   }
   v96SetCursor(high);
  }finally{db.run('UPDATE _v96_flags SET remote_apply=0 WHERE id=1');v96ApplyingRemote=false;}
  await v95OriginalPersist();
  if(coreChanged){v96CoverLocationMemo.clear();v96FilterRefreshAt.clear();try{afterOpen();}catch(e){console.warn('Refresh cache setelah update cloud:',e.message||e);}}
  return {changes:count,cursor:high};
 })();
 try{return await v96DeltaPromise;}finally{v96DeltaPromise=null;}
}
function v96StartSyncWatch(){
 if(!v96DeltaEnabled)return;
 if(v96PollTimer)clearInterval(v96PollTimer);
 v96PollTimer=setInterval(()=>{if(v95CloudReady&&document.visibilityState==='visible')v96SyncDelta().catch(e=>{v95SetCloudStatus('Online · sinkronisasi tertunda',false);console.warn('V96 delta polling:',e.message||e);});},45000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&v95CloudReady)v96SyncDelta().catch(e=>console.warn(e));});
}
const v96OriginalBoot=v95BootSession;
v95BootSession=async function(session){
 let candidate=null;
 try{
  const saved=await idbGet();
  if(saved){candidate=new SQL.Database(new Uint8Array(saved));if(v96ValidateCache(candidate)){
   v96EnsureMeta(candidate);
   const meta=rowsFromDb(candidate,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='remote_cursor'")[0];
   if(v96CacheInitialized(candidate)){
    if(db){try{db.close();}catch(e){}}
    db=candidate;candidate=null;v95Session=session;v95Hydrating=false;v95CloudReady=true;v96DeltaEnabled=true;
    v96InstallGuardedQueue(db,false);
    v95ShowAuthWall(false);
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    const login=document.getElementById('v95LoginForm');if(login)login.style.display='none';
    const signout=document.getElementById('v95SignOut');if(signout)signout.disabled=false;
    const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
    const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
    const runtime=document.getElementById('runtimeStatus');if(runtime)runtime.textContent='Cache SQLite lokal aktif · memeriksa perubahan Supabase';
    v95SetCloudStatus('Online · membuka cache lokal',true);
    afterOpen();
    v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
    v95PreloadGoogleIdentity().catch(e=>console.warn(e));v95AutoConnectDrive().catch(e=>console.warn(e));
    // Do not block the UI on network refresh. Local data is visible immediately.
    Promise.resolve().then(async()=>{try{await v95SyncChanges();const result=await v96SyncDelta();v95SetCloudStatus('Online · cache tersinkron'+(result.changes?' · '+result.changes+' perubahan':''),true);if(result.changes){dashboard();}}catch(e){v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda',false);console.warn('V96 background sync:',e.message||e);}});
    v96StartSyncWatch();
    return;
   }
  }}
 }catch(e){console.warn('Cache V96 tidak dapat dipakai; lanjut baseline cloud:',e.message||e);}
 try{candidate?.close();}catch(e){}
 // Record the high-water mark before the full baseline pull. Changes made while the
 // baseline is loading will be replayed after the initial download.
 let watermark=null;try{watermark=await v96RemoteMax();}catch(e){console.warn('Migrasi SQL V96 belum aktif; baseline tetap dapat dimuat:',e.message||e);}
 await v96OriginalBoot(session);
 if(db){
  try{
   v96InstallGuardedQueue(db,true);
   if(watermark!==null){v96DeltaEnabled=true;v96SetCursor(watermark);const delta=await v96SyncDelta();v95SetCloudStatus('Online · baseline tersimpan, delta sync aktif',true);if(delta.changes)afterOpen();}
   else{v96DeltaEnabled=false;v95SetCloudStatus('Online · jalankan migrasi SQL V96 untuk mengaktifkan cache cepat',false);}
   await v95OriginalPersist();
   v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
   if(v96DeltaEnabled)v96StartSyncWatch();
   v96RenderActiveDashboard(true).catch(e=>console.warn(e));
  }catch(e){console.warn('Aktivasi optimasi V96:',e.message||e);}
 }
};
const v96PreviousPersist=persist;
persist=async function(){
 v96DashboardAt=0;v96DashboardValue=null;
 await v96PreviousPersist();
 if(v95CloudReady){try{await v96SyncDelta();}catch(e){console.warn('Delta setelah simpan:',e.message||e);}}
};

/* ---------- Customer-activity dashboard ---------- */
async function v96FetchRelatedRows(table,columns,codes,extra){
 const out=[];for(const group of v96Chunks(codes,200)){
  if(!group.length)continue;let q=v95Client.from(table).select(columns).in('customer_code',group);if(extra)q=extra(q);
  const {data,error}=await q;if(error)throw error;if(data?.length)out.push(...data);
 }return out;
}
async function v96ComputeDashboardLocal(){
 const ac=v96GetAssignmentColumns(),cc=new Set(rows('PRAGMA table_info("customers")').map(x=>x.name)),sc=new Set(rows('PRAGMA table_info("sales")').map(x=>x.name));
 const hp=ac.has('hp')?'a.hp':ac.has('rute')?'a.rute':"''";
 const statusCustomer=cc.has('status_customer')?"upper(trim(COALESCE(c.status_customer,'')))='AKTIF'":"1=1";
 const statusDa=sc.has('status_da')?"COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'":"upper(trim(COALESCE(s.divisi,a.divisi,''))) IN ('AB2','AB3','AB4','AB23','SPC BB')";
 const depoExpr=sc.has('depo')?"COALESCE(NULLIF(trim(s.depo),''),a.depo,'')":"COALESCE(a.depo,'')";
 const divExpr=sc.has('divisi')?"COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')":"COALESCE(a.divisi,'')";
 const active=rows(`SELECT DISTINCT c.customer_code,COALESCE(c.no_identitas,'') no_identitas,upper(trim(${depoExpr})) depo,upper(trim(${divExpr})) divisi FROM assignments a JOIN customers c ON c.customer_code=a.customer_code JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE ${statusCustomer} AND ${statusDa} AND CAST(trim(COALESCE(${hp},'')) AS INTEGER) BETWEEN 1 AND 6 AND (upper(trim(${divExpr})) IN ('AB2','AB3','AB4','SPC BB') OR (upper(trim(${divExpr}))='AB23' AND upper(trim(${depoExpr}))='2443-PWK'))`);
 const customerMap=new Map(),divMap=new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])),depoMap=new Map();
 for(const r of active){const code=String(r.customer_code);customerMap.set(code,String(r.no_identitas||''));if(!depoMap.has(r.depo||'(kosong)'))depoMap.set(r.depo||'(kosong)',new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])));if(divMap.has(r.divisi)){divMap.get(r.divisi).add(code);depoMap.get(r.depo||'(kosong)').get(r.divisi).add(code);}}
 const codes=[...customerMap.keys()];let photoRows=[],surveyRows=[];
 if(codes.length){
  const settled=await Promise.allSettled([
   v96FetchRelatedRows('customer_photos','customer_code,photo_type,category,is_latest',codes,q=>q.eq('photo_type','STORE').eq('is_latest',true)),
   v96FetchRelatedRows('customer_survey_history','customer_code,survey_date',codes)
  ]);
  if(settled[0].status==='fulfilled')photoRows=settled[0].value;else console.warn('Metadata foto dashboard:',settled[0].reason?.message||settled[0].reason);
  if(settled[1].status==='fulfilled')surveyRows=settled[1].value;else console.warn('Metadata survey dashboard:',settled[1].reason?.message||settled[1].reason);
 }
 const photoMap=new Map();for(const p of photoRows){if(!photoMap.has(String(p.customer_code)))photoMap.set(String(p.customer_code),new Set());if(['LRR','DLM','CHL','PJG'].includes(p.category))photoMap.get(String(p.customer_code)).add(p.category);}
 const surveyed=new Set(surveyRows.map(x=>String(x.customer_code)));let missingId=0,noPhoto=0,noSurvey=0,noPhotoOrSurvey=0,incomplete=0;
 for(const [code,nik] of customerMap){if(!String(nik).trim()||String(nik).trim()==='0')missingId++;const cats=photoMap.get(code)||new Set(),any=cats.size>0,all=['LRR','DLM','CHL','PJG'].every(x=>cats.has(x)),survey=surveyed.has(code);if(!any)noPhoto++;if(!survey)noSurvey++;if(!any||!survey)noPhotoOrSurvey++;if(!all)incomplete++;}
 const order=['2612-CLC','2613-PWK','2443-PWK'];const depoRows=[...depoMap.entries()].sort((a,b)=>{let x=order.indexOf(a[0]),y=order.indexOf(b[0]);return (x<0?9:x)-(y<0?9:y)||a[0].localeCompare(b[0]);}).map(([depo,counts])=>({depo,...Object.fromEntries(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,counts.get(d).size])),total:new Set([...counts.values()].flatMap(s=>[...s])).size}));
 const divRows=['AB2','AB3','AB4','SPC BB','AB23'].map(divisi=>({divisi,total:divMap.get(divisi).size})).filter(x=>x.total>0);
 return {depoRows,divRows,totalUnique:customerMap.size,missingId,noPhoto,noSurvey,noPhotoOrSurvey,incomplete};
}
function v96ComputeDashboardCoreLocal(){
 const ac=v96GetAssignmentColumns(),cc=new Set(rows('PRAGMA table_info("customers")').map(x=>x.name)),sc=new Set(rows('PRAGMA table_info("sales")').map(x=>x.name));
 const hp=ac.has('hp')?'a.hp':ac.has('rute')?'a.rute':"''";
 const statusCustomer=cc.has('status_customer')?"upper(trim(COALESCE(c.status_customer,'')))='AKTIF'":"1=1";
 const statusDa=sc.has('status_da')?"COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'":"upper(trim(COALESCE(s.divisi,a.divisi,''))) IN ('AB2','AB3','AB4','AB23','SPC BB')";
 const depoExpr=sc.has('depo')?"COALESCE(NULLIF(trim(s.depo),''),a.depo,'')":"COALESCE(a.depo,'')";
 const divExpr=sc.has('divisi')?"COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')":"COALESCE(a.divisi,'')";
 const active=rows(`SELECT DISTINCT c.customer_code,COALESCE(c.no_identitas,'') no_identitas,upper(trim(${depoExpr})) depo,upper(trim(${divExpr})) divisi FROM assignments a JOIN customers c ON c.customer_code=a.customer_code JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE ${statusCustomer} AND ${statusDa} AND CAST(trim(COALESCE(${hp},'')) AS INTEGER) BETWEEN 1 AND 6 AND (upper(trim(${divExpr})) IN ('AB2','AB3','AB4','SPC BB') OR (upper(trim(${divExpr}))='AB23' AND upper(trim(${depoExpr}))='2443-PWK'))`);
 const customerMap=new Map(),divMap=new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])),depoMap=new Map();
 for(const r of active){const code=String(r.customer_code);customerMap.set(code,String(r.no_identitas||''));if(!depoMap.has(r.depo||'(kosong)'))depoMap.set(r.depo||'(kosong)',new Map(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,new Set()])));if(divMap.has(r.divisi)){divMap.get(r.divisi).add(code);depoMap.get(r.depo||'(kosong)').get(r.divisi).add(code);}}
 const order=['2612-CLC','2613-PWK','2443-PWK'];
 const depoRows=[...depoMap.entries()].sort((a,b)=>{const x=order.indexOf(a[0]),y=order.indexOf(b[0]);return (x<0?9:x)-(y<0?9:y)||a[0].localeCompare(b[0]);}).map(([depo,counts])=>({depo,...Object.fromEntries(['AB2','AB3','AB4','SPC BB','AB23'].map(d=>[d,counts.get(d).size])),total:new Set([...counts.values()].flatMap(v=>[...v])).size}));
 const divRows=['AB2','AB3','AB4','SPC BB','AB23'].map(divisi=>({divisi,total:divMap.get(divisi).size})).filter(x=>x.total>0);
 let missingId=0;for(const v of customerMap.values())if(!String(v).trim()||String(v).trim()==='0')missingId++;
 return {depoRows,divRows,totalUnique:customerMap.size,missingId,noPhoto:null,noSurvey:null,noPhotoOrSurvey:null,incomplete:null};
}
function v96PaintDashboardCore(data){
 const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
 host.innerHTML=`<table><thead><tr><th>Depo</th><th>AB2</th><th>AB3</th><th>AB4</th><th>SPC BB</th><th>AB23</th><th>Total customer unik</th></tr></thead><tbody>${data.depoRows.map(r=>`<tr><td>${v96Esc(r.depo)}</td>${['AB2','AB3','AB4','SPC BB','AB23'].map(d=>`<td>${v95FormatNumber(r[d])}</td>`).join('')}<td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')||'<tr><td colspan="7">Tidak ada data customer aktif.</td></tr>'}</tbody></table>`;
 divHost.innerHTML=`<table><thead><tr><th>Divisi</th><th>Customer aktif unik</th></tr></thead><tbody>${data.divRows.map(r=>`<tr><td>${v96Esc(r.divisi)}</td><td><b>${v95FormatNumber(r.total)}</b></td></tr>`).join('')}</tbody></table><div class="notice" style="margin-top:8px"><b>Total single counting seluruh depo/divisi: ${v95FormatNumber(data.totalUnique)} customer.</b> Customer yang muncul pada lebih dari satu divisi hanya dihitung satu kali pada total gabungan.</div>`;
 const metrics=[['Customer aktif unik',data.totalUnique],['No. Identitas kosong',data.missingId],['Belum ada foto toko','Memuat…'],['Belum disurvei','Memuat…'],['Belum ada foto ATAU belum disurvei','Memuat…'],['Foto toko belum lengkap','Memuat…']];
 quality.innerHTML=metrics.map(([label,n])=>`<div class="card"><div class="kpi-label">${label}</div><div class="metric">${typeof n==='number'?v95FormatNumber(n):n}</div></div>`).join('');
}
let v96DashboardPromise=null;
async function v96RenderActiveDashboard(force=false){
 if(!db||!v95Client||!v95Session)return;
 const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');if(!host||!divHost||!quality)return;
 if(v96DashboardPromise&&!force)return v96DashboardPromise;
 if(!force&&v96DashboardValue&&Date.now()-v96DashboardAt<45000){v95PaintActiveDashboard(v96DashboardValue);return;}
 try{const core=v96ComputeDashboardCoreLocal();v96PaintDashboardCore(core);}catch(e){console.error('Dashboard lokal V96:',e);host.innerHTML='<div class="notice">Gagal menghitung rekap customer aktif: '+v96Esc(e.message||e)+'</div>';}
 v96DashboardPromise=(async()=>{
  try{
   let data=null;
   try{const r=await v95Client.rpc('v96_dashboard_active_summary');if(!r.error&&r.data)data=Array.isArray(r.data)?r.data[0]:r.data;else if(r.error)console.warn('RPC dashboard V96:',r.error.message);}catch(e){console.warn('RPC dashboard V96:',e.message||e);}
   if(!data)data=await v96ComputeDashboardLocal();
   if(!data||!Array.isArray(data.depoRows)||!Array.isArray(data.divRows))throw new Error('Struktur rekap dashboard tidak sesuai.');
   v96DashboardValue=data;v96DashboardAt=Date.now();v95PaintActiveDashboard(data);return data;
  }catch(e){
   quality.innerHTML=`<div class="notice">Rekap customer aktif berhasil dihitung, tetapi kelengkapan foto/survey belum dapat dimuat: ${v96Esc(e.message||e)}</div>`;
   console.error('Dashboard V96:',e);return null;
  }finally{v96DashboardPromise=null;}
 })();
 return v96DashboardPromise;
}

v95RenderActiveDashboard=v96RenderActiveDashboard;
const v96LegacyMetricsDashboard=(typeof v95DashboardBeforeRelease==='function'?v95DashboardBeforeRelease:dashboard);
dashboard=function(){
 const result=v96LegacyMetricsDashboard.apply(this,arguments);
 if(v95Client&&v95Session&&v95CloudReady){v96RenderActiveDashboard(false).catch(e=>console.warn('Dashboard V96:',e));}
 return result;
};
const v96OldSetPage=setPage;
setPage=function(p){
 const result=v96OldSetPage.apply(this,arguments);
 setTimeout(()=>{try{v96LoadPage(p);}catch(e){console.warn('Muat modul '+p+':',e.message||e);}},0);
 return result;
};

/* ---------- Main customer filters use the shared, cascading dimensions ---------- */
customerWhere=function(includeStatus=true){
 const q=$('q').value.trim(),w=[],p=[];if(q){w.push('(c.customer_code LIKE ? OR c.customer_label LIKE ? OR c.alamat LIKE ? OR c.kecamatan LIKE ? OR a.da_code LIKE ? OR a.nama_da LIKE ?)');p.push(...Array(6).fill('%'+q+'%'));}
 const map=[['fDepo','a.depo'],['fDiv','a.divisi'],['fTeam','a.team'],['fDA','a.da_code'],['fKec','COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)'],['fKel','COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)'],['fHp','a.hp'],['fMinggu','a.minggu']];
 for(const [id,col] of map){const v=v96Values(id)[0];if(v){w.push(col+'=?');p.push(v);}}
 const cover=v96Values('fDACover')[0];if(cover){const cp=v96DaCoverPredicate('customer',cover);if(cp){w.push(cp.sql);p.push(...cp.params);}}
 if(includeStatus){const status=$('fStatus').value;if(status==='aktif')w.push("upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6");else if(status==='tidak_aktif')w.push("upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB') AND CAST(trim(a.hp) AS INTEGER)=7");else if(status==='tampungan')w.push("upper(trim(a.divisi)) NOT IN ('AB2','AB3','AB4','SPC BB')");}
 return {where:w.length?'WHERE '+w.join(' AND '):'',params:p};
};

/* Map filters: the same region context as customer list. */
drawMap=function(){
 if(!db)return alert('Buka database terlebih dahulu.');initMap();markers.clearLayers();const w=[],p=[];
 for(const [id,col] of [['mapDepo',"COALESCE(NULLIF(trim(s.depo),''),a.depo)"],['mapDiv',"COALESCE(NULLIF(trim(s.divisi),''),a.divisi)"],['mapDA','a.da_code'],['mapKec','COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)'],['mapKel','COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)'],['mapHp','a.hp'],['mapMinggu','a.minggu']]){const v=v96Values(id)[0];if(v){w.push(col+'=?');p.push(v);}}
 const mapCover=v96Values('mapDACover')[0];if(mapCover){const cp=v96DaCoverPredicate('map',mapCover);if(cp){w.push(cp.sql);p.push(...cp.params);}}
 const active="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')",st=$('mapStatus').value;if(st==='aktif')w.push(active+' AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6');else if(st==='tidak_aktif')w.push(active+' AND CAST(trim(a.hp) AS INTEGER)=7');else if(st==='tampungan')w.push('NOT '+active);
 const data=rows(`SELECT c.customer_code,c.customer_label,c.gps_lat,c.gps_lon,c.kecamatan,c.kelurahan,a.da_code,a.depo,a.divisi,a.hp,a.minggu,COALESCE(NULLIF(a.status_customer,''),c.status_customer,'') status_customer FROM assignments a JOIN customers c USING(customer_code) LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE c.gps_lat IS NOT NULL AND c.gps_lon IS NOT NULL ${w.length?'AND '+w.join(' AND '):''} GROUP BY c.customer_code ORDER BY c.customer_code LIMIT 3000`,p);
 const bounds=[];data.forEach(r=>{const label=r.customer_code+'-'+(r.customer_label||'');const m=L.circleMarker([r.gps_lat,r.gps_lon],{radius:5,color:'#2457d6',weight:1,fillColor:'#4385ff',fillOpacity:.8}).bindTooltip(v96Esc(label)).bindPopup('<b>'+v96Esc(label)+'</b><br>'+v96Esc(r.kecamatan)+' · '+v96Esc(r.kelurahan)+'<br>'+v96Esc(r.da_code)+' · '+v96Esc(r.depo)+'<br>'+v96Esc(r.divisi)+' · HP '+v96Esc(r.hp)+' · Minggu '+v96Esc(r.minggu));m.addTo(markers);bounds.push([r.gps_lat,r.gps_lon]);});if(bounds.length)map.fitBounds(bounds,{padding:[24,24]});$('mapInfo').textContent='Menampilkan '+data.length.toLocaleString('id-ID')+' titik (maksimal 3.000)';
};

/* My Maps generator also accepts the shared location/cover filters. */
processMyMapsByFilter=function(){
 try{if(!db){toast('Buka database terlebih dahulu');return;}const vals={depo:v96Values('mmDepo')[0],divisi:v96Values('mmDiv')[0],da_code:v96Values('mmDA')[0],hp:v96Values('mmHp')[0],minggu:v96Values('mmMinggu')[0],kecamatan:v96Values('mmKec')[0],kelurahan:v96Values('mmKel')[0],daCover:v96Values('mmDACover')[0]};const clauses=["upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB','HGT')"],params=[];for(const [key,col] of [['depo','a.depo'],['divisi','a.divisi'],['da_code','a.da_code'],['hp','a.hp'],['minggu','a.minggu'],['kecamatan','COALESCE(NULLIF(trim(c.kecamatan),\'\'),a.kecamatan)'],['kelurahan','COALESCE(NULLIF(trim(c.kelurahan),\'\'),a.kelurahan)']])if(vals[key]){clauses.push(col+'=?');params.push(vals[key]);}
 if(vals.daCover){const cp=v96DaCoverPredicate('maps',vals.daCover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}
 const data=rows('SELECT c.customer_code,c.customer_label,c.alamat,c.kecamatan,c.kelurahan,c.gps,c.gps_lat,c.gps_lon,a.gps a_gps,a.da_code,a.nama_da,a.hp,a.minggu,a.depo,a.divisi FROM assignments a JOIN customers c ON c.customer_code=a.customer_code WHERE '+clauses.join(' AND ')+' ORDER BY c.customer_code',params);myMapsResults=[];myMapsMissing=[];const seen=new Set();for(const a of data){if(seen.has(a.customer_code))continue;seen.add(a.customer_code);const gps=a.gps||((a.gps_lat!=null&&a.gps_lon!=null)?a.gps_lat+','+a.gps_lon:a.a_gps||'');const parts=parseGpsParts(gps);myMapsResults.push({customer:a.customer_code+'-'+String(a.customer_label||'').replace(a.customer_code+'-',''),alamat:a.alamat||'',kecamatan:a.kecamatan||'',kelurahan:a.kelurahan||'',keterangan:'-',da:a.nama_da||a.da_code||'',rute_pekan:String(a.hp||'')+'.'+String(a.minggu||''),lat:parts[0],long:parts[1],status:parts[0]&&parts[1]?'GPS tersedia':'GPS kosong',_code:a.customer_code});}
 $('mmSummary').textContent=data.length.toLocaleString('id-ID')+' penugasan sesuai filter · '+myMapsResults.length.toLocaleString('id-ID')+' customer unik · '+myMapsResults.filter(x=>!x.lat||!x.long).length+' GPS kosong';$('mmRows').innerHTML=myMapsResults.map(r=>'<tr><td>'+v96Esc(r.customer)+'</td><td>'+v96Esc(r.alamat)+'</td><td>'+v96Esc(r.kecamatan)+'</td><td>'+v96Esc(r.kelurahan)+'</td><td>-</td><td>'+v96Esc(r.da)+'</td><td>'+v96Esc(r.rute_pekan)+'</td><td>'+v96Esc(r.lat)+'</td><td>'+v96Esc(r.long)+'</td><td>'+v96Esc(r.status)+'</td></tr>').join('')||'<tr><td colspan="10">Tidak ada penugasan sesuai filter.</td></tr>';$('mmExport').disabled=!myMapsResults.length;$('mmExportMissing').disabled=true;$('mmBatchExport').disabled=!myMapsResults.length;
 }catch(e){$('mmSummary').textContent='Gagal memproses: '+e.message;toast('Gagal: '+e.message);console.error(e);}
};

/* LPD is linked to master customer location and DA cover dimensions. */
lpdCurrentWhere=function(){
 const clauses=[],params=[],q=String($('lpdSearch')?.value||'').trim();if(q){const like='%'+q+'%';clauses.push('(kd_customer LIKE ? OR nama_customer LIKE ? OR nomor_faktur LIKE ? OR nama_da LIKE ? OR kd_da LIKE ? OR da_asal LIKE ? OR nama_employee LIKE ? OR divisi LIKE ?)');params.push(...Array(8).fill(like));}
 for(const [id,col] of [['lpdFilterDepo','source_depot'],['lpdFilterDiv','divisi'],['lpdFilterDA','kd_da'],['lpdFilterDAAsal','da_asal']]){const v=document.getElementById(id)?.value;if(v){clauses.push(col+'=?');params.push(v);}}
 const lpdCover=document.getElementById('lpdFilterDACover')?.value;if(lpdCover){const cp=v96DaCoverPredicate('lpdOuter',lpdCover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}
 for(const [id,col] of [['lpdFilterKec','c.kecamatan'],['lpdFilterKel','c.kelurahan']]){const v=document.getElementById(id)?.value;if(v){clauses.push('EXISTS (SELECT 1 FROM customers c WHERE c.customer_code=lpd_records.kd_customer AND '+col+'=?)');params.push(v);}}
 const from=$('lpdDateFrom')?.value||'',to=$('lpdDateTo')?.value||'';if(from){clauses.push('date(tgl_faktur)>=date(?)');params.push(from);}if(to){clauses.push('date(tgl_faktur)<=date(?)');params.push(to);}return {sql:clauses.length?'WHERE '+clauses.join(' AND '):'',params};
};

/* Pecah Wilayah detail uses the same district/subdistrict and DA cover context. */
pwDetailSearchWhere=function(type){
 const clauses=[],params=[],q=pw$('pwDetailSearch').value.trim();if(q){const like='%'+q+'%';if(type==='usulan'||type==='gabung'||type==='rkp'){clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR divisi LIKE ? OR reason LIKE ? OR raw_json LIKE ?)');params.push(like,like,like,like,like);}else if(type==='dbnaik'){clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR ab2_da_asis LIKE ? OR ab2_da_tobe LIKE ? OR ab3_da_asis LIKE ? OR ab3_da_tobe LIKE ?)');params.push(...Array(6).fill(like));}else{clauses.push('(customer_code LIKE ? OR customer_label LIKE ? OR depo LIKE ? OR divisi LIKE ? OR team LIKE ? OR kecamatan LIKE ? OR da_asis LIKE ? OR da_tobe LIKE ? OR sumber_proses LIKE ?)');params.push(...Array(9).fill(like));}}
 if(type==='pecah'){const proc="(CASE WHEN d.area_da_pending=1 THEN 'MENUNGGU ACC PUSAT' WHEN d.area_da_rejected=1 THEN 'PENYESUAIAN AREA DITOLAK' WHEN d.gabung_ke IS NOT NULL AND trim(d.gabung_ke)<>'' THEN 'GB' WHEN d.usulan IS NOT NULL AND trim(d.usulan)<>'' THEN CASE WHEN lower(d.usulan) LIKE '%bangkrut%' OR lower(d.usulan) LIKE '%tutup permanen%' THEN 'Hapus R7' ELSE 'Usulan' END WHEN d.da_tobe<>d.da_asis THEN 'PW' WHEN CAST(d.rute_tobe AS TEXT)<>CAST(d.rute_asis AS TEXT) OR CAST(d.pekan_tobe AS TEXT)<>CAST(d.pekan_asis AS TEXT) THEN 'PR' ELSE 'Tetap' END)";for(const [id,col] of [['pwFilterDepo','d.depo'],['pwFilterDA','d.nama_da'],['pwFilterLPD',"''"],['pwFilterProses',proc],['pwFilterIdentifikasi','d.sumber_proses'],['pwFilterFinalAcc',"'-'"],['pwFilterKeputusan',proc],['pwFilterKec','d.kecamatan']]){const v=pw$(id)?.value;if(v){clauses.push('COALESCE(CAST('+col+' AS TEXT),\'\')=?');params.push(v);}}const kel=pw$('pwFilterKel')?.value;if(kel){clauses.push('EXISTS (SELECT 1 FROM customers c WHERE c.customer_code=d.customer_code AND c.kelurahan=?)');params.push(kel);}const cover=pw$('pwFilterDACover')?.value;if(cover){const cp=v96DaCoverPredicate('pw',cover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}}
 return {sql:clauses.length?' WHERE '+clauses.join(' AND '):'',params};
};

/* Input Survey Android: connect Depo, Kecamatan, Kelurahan, DA and DA Cover filters. */
function v96AddInputSurveyFilters(){
 v96EnsureFilter('v95FieldFilterDA','Semua DA','v95FieldFilterKelurahan');
 v96EnsureFilter('v95FieldFilterDACover','Semua DA Cover','v95FieldFilterDA');
}
const v96OldBuildSurveyCustomers=v95FieldBuildUniqueCustomers;
v95FieldActiveQuery=function(){
 return rows(`SELECT DISTINCT c.customer_code,c.customer_label,a.da_code,
  upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,
  upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi,
  COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,
  COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,
  COALESCE(c.gps_lat,a.gps_lat) AS gps_lat,COALESCE(c.gps_lon,a.gps_lon) AS gps_lon,
  COALESCE(NULLIF(trim(c.gps),''),NULLIF(trim(a.gps),''),'') AS gps
  FROM assignments a JOIN customers c ON c.customer_code=a.customer_code
  JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))
  WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF'
   AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF'
   AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
   AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')
    OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK'))`);
};
v95FieldBuildUniqueCustomers=function(){
 const raw=v95FieldActiveQuery(),map=new Map();
 for(const r of raw){
  const code=String(r.customer_code||'').trim();if(!code)continue;
  let x=map.get(code);
  if(!x){let label=String(r.customer_label||code).trim();label=label.replace(new RegExp('^'+code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[-\\s]*','i'),'').trim()||code;x={customer_code:code,customer_label:label,depos:new Set(),divisions:new Set(),kecamatans:new Set(),kelurahans:new Set(),das:new Set(),daCovers:new Set(),lat:null,lon:null};map.set(code,x);}
  if(r.depo)x.depos.add(String(r.depo).trim());if(r.divisi)x.divisions.add(String(r.divisi).trim());if(r.kecamatan){x.kecamatans.add(String(r.kecamatan).trim());v96CoverCodesForLocation(r.depo,r.kecamatan).forEach(d=>x.daCovers.add(d));}if(r.kelurahan)x.kelurahans.add(String(r.kelurahan).trim());if(r.da_code)x.das.add(String(r.da_code).trim());
  if(x.lat===null||x.lon===null){const point=v95FieldParseCoordinates(r.gps_lat,r.gps_lon,r.gps);if(point){x.lat=point.lat;x.lon=point.lon;}}
 }
 return [...map.values()].map(x=>({customer_code:x.customer_code,customer_label:x.customer_label,depo:[...x.depos].join(', '),divisi:[...x.divisions].join(', '),depos:[...x.depos].sort(),divisions:[...x.divisions].sort(),kecamatan:[...x.kecamatans].join(', '),kelurahan:[...x.kelurahans].join(', '),kecamatans:[...x.kecamatans].sort(),kelurahans:[...x.kelurahans].sort(),das:[...x.das].sort(),daCovers:[...x.daCovers].sort(),lat:x.lat,lon:x.lon}));
};
v95FieldSelectedFilterValues=function(){return {
 depo:document.getElementById('v95FieldFilterDepo')?.value||'',
 kecamatan:document.getElementById('v95FieldFilterKecamatan')?.value||'',
 kelurahan:document.getElementById('v95FieldFilterKelurahan')?.value||'',
 da:document.getElementById('v95FieldFilterDA')?.value||'',
 daCover:document.getElementById('v95FieldFilterDACover')?.value||''
};};
v95FieldPopulateFilters=function(){
 const selected=v95FieldSelectedFilterValues();
 const specs=[
  ['v95FieldFilterDepo','depo','depos','Semua Depo'],
  ['v95FieldFilterKecamatan','kecamatan','kecamatans','Semua Kecamatan'],
  ['v95FieldFilterKelurahan','kelurahan','kelurahans','Semua Kelurahan'],
  ['v95FieldFilterDA','da','das','Semua DA'],
  ['v95FieldFilterDACover','daCover','daCovers','Semua DA Cover']
 ];
 for(const [id,key,field,label] of specs){
  let list=v95FieldActiveCustomers.filter(x=>specs.every(([otherId,otherKey,otherField])=>{if(otherId===id||!selected[otherKey])return true;if(otherKey==='da')return (x.das||[]).includes(selected[otherKey]);if(otherKey==='daCover')return (x.daCovers||[]).includes(selected[otherKey]);return (x[otherField]||[]).includes(selected[otherKey]);}));
  let values=list.flatMap(x=>x[field]||[]);
  v95FieldFillOneFilter(id,values,label);
 }
};
v95FieldFilteredCustomers=function(searchText=''){
 const q=String(searchText||'').trim().toLowerCase(),f=v95FieldSelectedFilterValues();
 let list=v95FieldActiveCustomers.filter(x=>(!q||[x.customer_code,x.customer_label,x.depo,x.divisi,x.kecamatan,x.kelurahan,(x.das||[]).join(' ')].some(v=>String(v||'').toLowerCase().includes(q)))&&
  (!f.depo||(x.depos||[]).includes(f.depo))&&(!f.kecamatan||(x.kecamatans||[]).includes(f.kecamatan))&&(!f.kelurahan||(x.kelurahans||[]).includes(f.kelurahan))&&(!f.da||(x.das||[]).includes(f.da))&&(!f.daCover||(x.daCovers||[]).includes(f.daCover)));
 if(v95FieldPhoneGps)list=list.map(x=>({...x,distanceKm:x.lat===null?null:v95FieldHaversineKm(v95FieldPhoneGps,{lat:x.lat,lon:x.lon})})).sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
 return list;
};
function v96BindInputSurveyFilters(){
 v96AddInputSurveyFilters();
 for(const id of ['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan','v95FieldFilterDA','v95FieldFilterDACover']){
  const el=document.getElementById(id);if(!el||el.dataset.v96Bound)return;el.dataset.v96Bound='1';el.addEventListener('change',event=>{event.stopImmediatePropagation();
   const order=['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan','v95FieldFilterDA','v95FieldFilterDACover'],idx=order.indexOf(id);
   if(idx>=0)for(const child of order.slice(idx+1)){const node=document.getElementById(child);if(node)node.value='';}
   v95FieldPopulateFilters();v95FieldRenderCustomerResults(document.getElementById('v95FieldSurveySearch')?.value||'');
  },true);
 }
}

/* Apply the additional shared dimensions to existing modules that have their own legacy renderers. */
const v96OldLoadSales=loadSales;
loadSales=function(){
 v96OldLoadSales();
 const kec=$('salesKec')?.value||'',kel=$('salesKel')?.value||'',cover=$('salesDACover')?.value||'';
 if(!kec&&!kel&&!cover)return;
 const clauses=[],params=[];if(kec){clauses.push("COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)=?");params.push(kec);}if(kel){clauses.push("COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)=?");params.push(kel);}if(cover){const cp=v96DaCoverPredicate('sales',cover);if(cp){clauses.push(cp.sql);params.push(...cp.params);}}
 const allowed=new Set(rows('SELECT DISTINCT a.da_code FROM assignments a JOIN customers c ON c.customer_code=a.customer_code LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE '+clauses.join(' AND '),params).map(x=>String(x.da_code)));
 document.querySelectorAll('#salesRows tr[data-da]').forEach(tr=>tr.hidden=!allowed.has(tr.dataset.da));
};
const v96OldLoadCover=loadCover;
loadCover=function(){
 v96OldLoadCover();
 const depo=$('coverDepo')?.value||'',kec=$('coverKec')?.value||'',da=$('coverDA')?.value||'';
 const where=[],params=[];
 if(depo){where.push('upper(trim(ac.depo))=upper(trim(?))');params.push(depo);}
 if(kec){where.push('(upper(trim(ac.kecamatan1))=upper(trim(?)) OR upper(trim(ac.kecamatan2))=upper(trim(?)))');params.push(kec,kec);}
 if(da){const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];where.push('('+fields.map(f=>"instr(upper(COALESCE(ac."+f+",'')),upper(?))>0").join(' OR ')+')');params.push(...Array(fields.length).fill(da));}
 const allowed=new Set(rows('SELECT ac.id FROM area_cover ac'+(where.length?' WHERE '+where.join(' AND '):''),params).map(r=>String(r.id)));
 document.querySelectorAll('#coverRows tr[data-cover-id]').forEach(tr=>tr.hidden=!allowed.has(String(tr.dataset.coverId)));
};

const v96OldRrBuild=rrBuild;
rrBuild=function(){
 v96OldRrBuild();
 const kec=$('rrKec')?.value||'',kel=$('rrKel')?.value||'',cover=$('rrDACover')?.value||'';
 if(!kec&&!kel&&!cover)return;
 const body=$('rrBody');if(!body)return;
 const allRows=[...body.querySelectorAll('tr')].filter(tr=>tr.querySelector('.rr-remove-da'));
 const codes=allRows.map(tr=>tr.querySelector('.rr-remove-da')?.dataset.da||tr.cells[0]?.textContent?.trim()).filter(Boolean);
 if(!codes.length){if($('rrCountDA'))$('rrCountDA').textContent='0';if($('rrCountAssignments'))$('rrCountAssignments').textContent='0';return;}
 const where=[`a.da_code IN (${codes.map(()=>'?').join(',')})`,"upper(trim(COALESCE(s.divisi,a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB')","CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6","a.minggu IN ('1-3','2-4','1-2-3-4')"],params=[...codes];
 if(kec){where.push("COALESCE(NULLIF(trim(c.kecamatan),''),a.kecamatan)=?");params.push(kec);}
 if(kel){where.push("COALESCE(NULLIF(trim(c.kelurahan),''),a.kelurahan)=?");params.push(kel);}
 if(cover){const cp=v96DaCoverPredicate('route',cover);if(cp){where.push(cp.sql);params.push(...cp.params);}}
 const base=`FROM assignments a JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) LEFT JOIN customers c ON c.customer_code=a.customer_code WHERE ${where.join(' AND ')}`;
 const counts=rows(`WITH base AS (SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,a.minggu ${base}), expanded AS (
  SELECT da_code,customer_code,rute,'1-3' pekan FROM base WHERE minggu IN ('1-3','1-2-3-4')
  UNION ALL SELECT da_code,customer_code,rute,'2-4' pekan FROM base WHERE minggu IN ('2-4','1-2-3-4')
 ) SELECT da_code,pekan,rute,COUNT(DISTINCT customer_code) jumlah FROM expanded GROUP BY da_code,pekan,rute`,params);
 const districts=rows(`WITH base AS (SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,a.minggu,COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'(Kecamatan tidak tercatat)') kecamatan ${base}), expanded AS (
  SELECT da_code,customer_code,rute,'1-3' pekan,kecamatan FROM base WHERE minggu IN ('1-3','1-2-3-4')
  UNION ALL SELECT da_code,customer_code,rute,'2-4' pekan,kecamatan FROM base WHERE minggu IN ('2-4','1-2-3-4')
 ) SELECT da_code,pekan,rute,kecamatan,COUNT(DISTINCT customer_code) jumlah FROM expanded GROUP BY da_code,pekan,rute,kecamatan ORDER BY da_code,pekan,rute,jumlah DESC,kecamatan COLLATE NOCASE`,params);
 const countMap=new Map(counts.map(r=>[`${r.da_code}|${r.pekan}|${r.rute}`,Number(r.jumlah)||0]));
 const districtMap=new Map();for(const r of districts){const key=`${r.da_code}|${r.pekan}|${r.rute}`;if(!districtMap.has(key))districtMap.set(key,`${r.kecamatan} (${Number(r.jumlah)||0})`);}
 const totalCols=Array(12).fill(0);let grand=0,combo=0,visible=0;
 for(const tr of allRows){
  const code=tr.querySelector('.rr-remove-da')?.dataset.da||tr.cells[0]?.textContent?.trim();let sum=0,any=false;
  let index=0;
  for(const week of ['1-3','2-4'])for(let route=1;route<=6;route++,index++){
   const key=`${code}|${week}|${route}`,n=countMap.get(key)||0;sum+=n;totalCols[index]+=n;if(n){any=true;combo++;}
   if(tr.cells[5+index])tr.cells[5+index].textContent=n?n.toLocaleString('id-ID'):'-';
   if(tr.cells[18+index]){const dest=districtMap.get(key)||'-';tr.cells[18+index].textContent=dest;tr.cells[18+index].title=dest;}
  }
  if(tr.cells[17])tr.cells[17].textContent=sum?sum.toLocaleString('id-ID'):'-';
  tr.hidden=!any;if(any){visible++;grand+=sum;}
 }
 const total=[...body.querySelectorAll('tr')].find(tr=>!tr.querySelector('.rr-remove-da')&&tr.cells[0]?.colSpan>=5);
 if(total){for(let i=0;i<12;i++)if(total.cells[1+i])total.cells[1+i].textContent=totalCols[i]?totalCols[i].toLocaleString('id-ID'):'-';if(total.cells[13])total.cells[13].textContent=grand.toLocaleString('id-ID');}
 if($('rrCountDA'))$('rrCountDA').textContent=visible.toLocaleString('id-ID');
 if($('rrCountAssignments'))$('rrCountAssignments').textContent=grand.toLocaleString('id-ID');
 if($('rrStatus'))$('rrStatus').textContent=`${visible} DA · ${combo} kombinasi DA-Rute-Pekan berisi data sesuai filter wilayah`;
};

/* Pecah Wilayah / LPD are lazy-loaded. Do not resolve their functions during login.
   Install the wrappers only after pecah-wilayah-96.6.js has actually loaded. */
function v96InstallPecahHooks(){
 if(typeof pwRenderDetail==='function' && !pwRenderDetail.__v96Wrapped){
  const original=pwRenderDetail;
  const wrapped=function(){
   const result=original.apply(this,arguments);
   Promise.resolve(result).finally(()=>setTimeout(()=>{v96FilterRefreshAt.delete('pw');v96RefreshFilterGroup('pw',true);},0));
   return result;
  };
  wrapped.__v96Wrapped=true;
  pwRenderDetail=wrapped;
 }
 if(typeof lpdRefreshFilters==='function' && !lpdRefreshFilters.__v96Wrapped){
  const original=lpdRefreshFilters;
  const wrapped=function(){original.apply(this,arguments);v96RefreshFilterGroup('lpd');};
  wrapped.__v96Wrapped=true;
  lpdRefreshFilters=wrapped;
 }
}
window.v96PatchPecahHooks=v96InstallPecahHooks;

/* Install regional filters after initial V95 render and after every cache re-open. */
function v96CurrentPageGroup(pageId){
 return ({customers:'customer',mapPage:'map',myMapsPage:'maps',routeRecap:'route',sales:'sales',cover:'cover',lpdPage:'lpd',pecahWilayah:'pw'})[pageId]||null;
}
function v96RefreshCurrentPageFilters(pageId){
 const group=v96CurrentPageGroup(pageId);if(group){v96FilterRefreshAt.delete(group);v96RefreshFilterGroup(group,true);}
}
function v96LoadPage(pageId){
 if(!db)return;
 if(pageId==='pecahWilayah'&&typeof pwEnsureStore==='function')pwEnsureStore();
 if(pageId==='lpdPage'&&typeof lpdEnsureStore==='function')lpdEnsureStore();
 v96AddRegionalFilters();v96BindInputSurveyFilters();v96BindFilterEvents();v96BindResetControls();
 if(pageId==='routeRecap')rrFillFilters();
 v96RefreshCurrentPageFilters(pageId);
 if(pageId==='dashboard')dashboard();
 else if(pageId==='customers'){page=0;loadCustomers();}
 else if(pageId==='sales')loadSales();
 else if(pageId==='routeRecap'){rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();rrBuild();}
 else if(pageId==='cover')loadCover();
 else if(pageId==='mapPage'){/* map draws when the user presses the map button or changes a filter */}
 else if(pageId==='inputSurveyPage'){/* V95 setPage wrapper refreshes Input Survey once. */}
 else if(pageId==='lpdPage'){/* Existing V95 setPage wrapper initializes and renders LPD. */}
 else if(pageId==='pecahWilayah'){/* Existing V95 setPage wrapper prepares Pecah Wilayah and its local cache. */}
}
const v96OldAfterOpen=afterOpen;
afterOpen=function(){
 if(!db)return v96OldAfterOpen.apply(this,arguments);
 const c=val('SELECT COUNT(*) n FROM customers').n,a=val('SELECT COUNT(*) n FROM assignments').n,salesCount=val('SELECT COUNT(*) n FROM sales').n,v=val('SELECT COUNT(*) n FROM area_cover').n;
 if($('backupBtn'))$('backupBtn').disabled=false;if($('exportCustomer'))$('exportCustomer').disabled=false;if($('exportAllExcel'))$('exportAllExcel').disabled=false;
 if($('dbStatus'))$('dbStatus').innerHTML='<b>Database aktif.</b> '+Number(c).toLocaleString('id-ID')+' customer · '+Number(a).toLocaleString('id-ID')+' penugasan';
 if($('dbDetails'))$('dbDetails').innerHTML=`<p>Customer: <b>${Number(c).toLocaleString('id-ID')}</b></p><p>Penugasan DA: <b>${Number(a).toLocaleString('id-ID')}</b></p><p>Master DA: <b>${Number(salesCount).toLocaleString('id-ID')}</b></p><p>Area Cover: <b>${Number(v).toLocaleString('id-ID')}</b></p><p>Cache lokal aktif; ukuran database diperbarui saat backup.</p><p><b>Sumber utama:</b> Supabase Cloud · <b>Cache:</b> SQLite lokal / IndexedDB</p>`;
 try{rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();}catch(e){console.warn('Persiapan rekap rute:',e.message||e);}
 v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
 const active=document.querySelector('.page.active')?.id||'dashboard';
 if(active==='dashboard')dashboard();else v96LoadPage(active);
};

function v96WrapReset(id,extraIds,refresh){
 const button=document.getElementById(id);if(!button||button.dataset.v96ResetBound)return;
 const old=button.onclick;button.dataset.v96ResetBound='1';
 button.onclick=event=>{if(typeof old==='function')old.call(button,event);for(const fid of extraIds){const el=document.getElementById(fid);if(el)el.value='';}if(refresh){refresh();} };
}
function v96BindResetControls(){
 v96WrapReset('resetFilters',['fKec','fKel','fDACover'],()=>{v96FilterRefreshAt.delete('customer');v96RefreshFilterGroup('customer',true);page=0;loadCustomers();});
 v96WrapReset('resetMapFilters',['mapKel','mapDACover'],()=>{v96FilterRefreshAt.delete('map');v96RefreshFilterGroup('map',true);if(map)drawMap();});
 v96WrapReset('rrReset',['rrKec','rrKel','rrDACover'],()=>{v96FilterRefreshAt.delete('route');v96RefreshFilterGroup('route',true);rrBuild();});
 v96WrapReset('resetSalesFilters',['salesKec','salesKel','salesDACover'],()=>{v96FilterRefreshAt.delete('sales');v96RefreshFilterGroup('sales',true);loadSales();});
 v96WrapReset('resetCoverFilters',['coverKec','coverDA'],()=>{v96FilterRefreshAt.delete('cover');v96RefreshFilterGroup('cover',true);loadCover();});
 v96WrapReset('lpdReset',['lpdFilterKec','lpdFilterKel','lpdFilterDACover'],()=>{v96FilterRefreshAt.delete('lpd');v96RefreshFilterGroup('lpd',true);lpdPage=0;lpdRender();});
}
function v96BootUi(){v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',v96BootUi,{once:true});else v96BootUi();

// Keep the existing Sync button, but include both local outbox upload and server delta pull.
async function v96ManualSync(){
 const button=document.getElementById('v95SyncNow');if(button){button.disabled=true;button.textContent='Menyinkronkan…';}
 try{
  await v95SyncChanges();
  if(!v96DeltaEnabled){v95SetCloudStatus('Online · perubahan lokal tersimpan; jalankan migrasi SQL V96 untuk cache dan delta sync',false);if(typeof toast==='function')toast('Perubahan terkirim. Migrasi SQL V96 diperlukan untuk sinkronisasi delta.');return {changes:0,disabled:true};}
  const result=await v96SyncDelta();
  v95SetCloudStatus('Online · sinkronisasi selesai'+(result.changes?' · '+result.changes+' perubahan diterapkan':''),true);
  if(result.changes){v96DashboardAt=0;v96DashboardValue=null;dashboard();}
  if(typeof toast==='function')toast('Sinkronisasi selesai.');
  return result;
 }finally{if(button){button.disabled=false;button.textContent='↥ Sinkronkan';}}
}
const v96OriginalInit=init;
init=async function(){await v96OriginalInit.apply(this,arguments);const button=document.getElementById('v95SyncNow');if(button)button.onclick=()=>v96ManualSync().catch(e=>{alert('Sinkronisasi gagal: '+e.message);console.error(e);});};
window.__v96InitWrapped = true;
window.v96SyncNow=v96ManualSync;

/* ================= V96.3 LITE PERFORMANCE LAYER =================
   - Do not eagerly render every module after opening the database.
   - Load LPD / route-history / Pecah Wilayah tables only when those modules open.
   - First baseline fetches only core tables when the V96 change-log migration exists.
   - Dashboard uses the server aggregate RPC and a small cached summary; no large
     synchronous DISTINCT scan on the browser main thread.
   - Filter option refreshes are cached and cascade only to dependent filters.
*/
let v96LoadingTables = false;
let v96TableLoadQueue = Promise.resolve();
let v96LoadedTableNames = new Set();
let v96DashboardLitePromise = null;
let v96PendingChangedFilter = '';

function v96SetLoadedTables(target, names){
  const list=[...new Set((names||[]).filter(x=>V96_TABLES[x]))];
  target.run("INSERT OR REPLACE INTO _v96_sync_meta(meta_key,meta_value) VALUES('loaded_tables',?)",[JSON.stringify(list)]);
  return new Set(list);
}
function v96ReadLoadedTables(target){
  try{
    const row=rowsFromDb(target,"SELECT meta_value FROM _v96_sync_meta WHERE meta_key='loaded_tables'")[0];
    // V96.2 caches had a full baseline and no loaded_tables marker.
    if(!row)return new Set(Object.keys(V96_TABLES));
    const parsed=JSON.parse(row.meta_value||'[]');
    return new Set(Array.isArray(parsed)?parsed.filter(x=>V96_TABLES[x]):[]);
  }catch(e){return new Set(Object.keys(V96_TABLES));}
}
function v96SetRuntime(message){
  const el=document.getElementById('runtimeStatus');
  if(el)el.textContent=message;
}
function v96SetCloudUiReady(){
  v95ShowAuthWall(false);
  const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
  const login=document.getElementById('v95LoginForm');if(login)login.style.display='none';
  const signout=document.getElementById('v95SignOut');if(signout)signout.disabled=false;
  const open=document.getElementById('openDbBtn');if(open)open.disabled=true;
  const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=true;
}
function v96SetDatabaseInfo(){
  if(!db)return;
  const c=Number(val('SELECT COUNT(*) n FROM customers').n||0);
  const a=Number(val('SELECT COUNT(*) n FROM assignments').n||0);
  const s=Number(val('SELECT COUNT(*) n FROM sales').n||0);
  const v=Number(val('SELECT COUNT(*) n FROM area_cover').n||0);
  if($('backupBtn'))$('backupBtn').disabled=false;
  if($('exportCustomer'))$('exportCustomer').disabled=false;
  if($('exportAllExcel'))$('exportAllExcel').disabled=false;
  if($('dbStatus'))$('dbStatus').innerHTML='<b>Database aktif.</b> '+c.toLocaleString('id-ID')+' customer · '+a.toLocaleString('id-ID')+' penugasan';
  if($('dbDetails'))$('dbDetails').innerHTML=`<p>Customer: <b>${c.toLocaleString('id-ID')}</b></p><p>Penugasan DA: <b>${a.toLocaleString('id-ID')}</b></p><p>Master DA: <b>${s.toLocaleString('id-ID')}</b></p><p>Area Cover: <b>${v.toLocaleString('id-ID')}</b></p><p>Modul tambahan dimuat saat dibuka.</p><p><b>Sumber utama:</b> Supabase Cloud · <b>Cache:</b> SQLite lokal / IndexedDB</p>`;
}

// Serialize lazy table loads and pause delta application while a table snapshot is replaced.
async function v96EnsureTables(tableNames){
  const wanted=[...new Set((tableNames||[]).filter(t=>V96_TABLES[t]))];
  const task=async()=>{
    const missing=wanted.filter(t=>!v96LoadedTableNames.has(t));
    if(!missing.length)return;
    if(v96DeltaPromise){try{await v96DeltaPromise;}catch(e){console.warn('Menunggu delta sync:',e.message||e);}}
    v96LoadingTables=true;
    try{
      for(let index=0;index<missing.length;index++){
        const table=missing[index];
        v96SetRuntime(`Membuka data ${table}…`);
        const flagTable=rowsFromDb(db,"SELECT name FROM sqlite_master WHERE type='table' AND name='_v96_flags'").length>0;
        if(flagTable)db.run('UPDATE _v96_flags SET remote_apply=1 WHERE id=1');
        try{
          db.run(`DELETE FROM "${table}"`);
          await v95LoadRemoteTable(db,table,index,missing.length);
          v96LoadedTableNames.add(table);
          v96SetLoadedTables(db,v96LoadedTableNames);
        }finally{
          if(flagTable)db.run('UPDATE _v96_flags SET remote_apply=0 WHERE id=1');
        }
      }
      // Export once after the module's required tables have all loaded.
      await v95OriginalPersist();
    }finally{v96LoadingTables=false;}
    v96SetRuntime('SQLite lokal aktif · data modul dimuat sesuai kebutuhan');
    if(v96DeltaEnabled){try{await v96SyncDelta();}catch(e){console.warn('Delta setelah lazy-load:',e.message||e);}}
  };
  const run=v96TableLoadQueue.then(task,task);
  v96TableLoadQueue=run.catch(()=>{});
  return run;
}

// Replace the old full-baseline boot. Existing V96.2 caches are preserved as-is;
// fresh installations download only core data and fetch specialist tables on demand.
const v96CoreTables=['customers','sales','assignments','area_cover'];
const v96PecahTables=['pw_area_adjustment_approval','pw_area_history','pw_area_map','pw_exclusions','pw_pw_review','pw_range_settings','pw_records','pw_runs','pw_uploads'];
const v96AllTableNames=Object.keys(V96_TABLES);
const v96BootBeforeLite=v95BootSession;
v95BootSession=async function(session){
  let candidate=null;
  try{
    const saved=await idbGet();
    if(saved){
      candidate=new SQL.Database(new Uint8Array(saved));
      if(v96ValidateCache(candidate)){
        v96EnsureMeta(candidate);
        if(v96CacheInitialized(candidate)){
          if(db){try{db.close();}catch(_){}}
          db=candidate;candidate=null;
          v96LoadedTableNames=v96ReadLoadedTables(db);
          // V96.2 caches are complete. Persist the marker once so they remain complete.
          v96SetLoadedTables(db,v96LoadedTableNames);
          v95Session=session;v95Hydrating=false;v95CloudReady=true;v96DeltaEnabled=true;
          v96InstallGuardedQueue(db,false);
          v96SetCloudUiReady();
          v96SetCloudStatus('Online · cache lokal aktif',true);
          v96SetRuntime('Cache SQLite lokal aktif · menyegarkan perubahan Supabase di latar belakang');
          afterOpen();
          await v95OriginalPersist();
          v96StartSyncWatch();
          // Network work runs after the page has been painted.
          setTimeout(()=>{
            Promise.resolve().then(async()=>{
              try{
                await v95SyncChanges();
                const result=await v96SyncDelta();
                v95SetCloudStatus('Online · cache tersinkron'+(result.changes?' · '+result.changes+' perubahan':''),true);
              }catch(e){v95SetCloudStatus('Cache lokal aktif · sinkronisasi tertunda',false);console.warn('V96.3 background sync:',e.message||e);}
            });
          },0);
          return;
        }
      }
    }
  }catch(e){console.warn('Cache V96.3 tidak dapat dibuka; membuat baseline baru:',e.message||e);}
  try{candidate?.close();}catch(_){}

  let watermark=null;
  try{watermark=await v96RemoteMax();}
  catch(e){
    // Without the SQL change-log migration, retain the known V96 full-baseline path.
    console.warn('Migrasi delta V96 belum aktif; memakai baseline kompatibel:',e.message||e);
    await v96BootBeforeLite(session);
    if(db){
      v96EnsureMeta(db);v96LoadedTableNames=new Set(v96AllTableNames);v96SetLoadedTables(db,v96LoadedTableNames);
      v96InstallGuardedQueue(db,true);v96DeltaEnabled=false;
      await v95OriginalPersist();
      v96SetRuntime('Database aktif · jalankan migrasi SQL V96 untuk cache delta');
    }
    return;
  }

  const nextDb=new SQL.Database();
  try{
    nextDb.exec(V95_SQLITE_SCHEMA);
    v95Hydrating=true;v95CloudReady=false;v95Session=session;
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='block';
    const login=document.getElementById('v95LoginForm');if(login)login.style.display='none';
    v95SetLoadProgress(2,'Menyiapkan database inti CustomerStudio…');
    let total=0;
    for(let i=0;i<v96CoreTables.length;i++){
      const table=v96CoreTables[i];
      total+=await v95LoadRemoteTable(nextDb,table,i,v96CoreTables.length);
    }
    if(db){try{db.close();}catch(_){}}
    db=nextDb;
    v96EnsureMeta(db);
    v96LoadedTableNames=new Set(v96CoreTables);
    v96SetLoadedTables(db,v96LoadedTableNames);
    v96SetCursor(watermark);
    v96InstallGuardedQueue(db,false);
    v95Hydrating=false;v95CloudReady=true;v96DeltaEnabled=true;
    v96SetCloudUiReady();
    v96SetCloudStatus('Online · database inti aktif',true);
    v96SetRuntime(`Database inti aktif · ${total.toLocaleString('id-ID')} baris · modul tambahan dimuat saat dibuka`);
    await v95OriginalPersist();
    afterOpen();
    v96StartSyncWatch();
    setTimeout(()=>{
      Promise.resolve().then(async()=>{
        try{
          await v95SyncChanges();
          const result=await v96SyncDelta();
          v95SetCloudStatus('Online · database tersinkron'+(result.changes?' · '+result.changes+' perubahan':''),true);
        }catch(e){v95SetCloudStatus('Database lokal aktif · sinkronisasi tertunda',false);console.warn('V96.3 initial delta:',e.message||e);}
      });
    },0);
  }catch(e){
    v95Hydrating=false;v95CloudReady=false;v96DeltaEnabled=false;
    try{nextDb.close();}catch(_){}
    v95ShowAuthWall(true);
    const form=document.getElementById('v95LoginForm');if(form)form.style.display='block';
    const progress=document.getElementById('v95LoadProgress');if(progress)progress.style.display='none';
    v95SetAuthStatus('Gagal memuat database inti: '+(e.message||String(e)),true);
    throw e;
  }
};

// Do not let delta polling run while a lazily loaded table is being replaced.
const v96SyncDeltaBeforeLite=v96SyncDelta;
v96SyncDelta=async function(){
  if(v96LoadingTables)return {changes:0,paused:true};
  return v96SyncDeltaBeforeLite.apply(this,arguments);
};

// Dashboard: paint a tiny local snapshot immediately, then refresh through the
// server-side RPC. Never scan/iterate 100k+ assignments synchronously in the browser.
function v96DashboardStorageKey(){return 'customerstudio-v96-dashboard-'+String(v95Session?.user?.id||'guest');}
function v96ReadDashboardStorage(){
  try{const raw=localStorage.getItem(v96DashboardStorageKey());if(!raw)return null;const x=JSON.parse(raw);if(!x||!Array.isArray(x.depoRows)||!Array.isArray(x.divRows))return null;return x;}catch(_){return null;}
}
function v96ShowDashboardLoading(message){
  const host=document.getElementById('v95ActiveByDepo');
  if(host)host.innerHTML=`<div class="muted" style="padding:12px">${v96Esc(message)}</div>`;
  const d=document.getElementById('v95ActiveByDivision');if(d&&!d.innerHTML.trim())d.innerHTML='<div class="muted">Menunggu ringkasan…</div>';
}
v96RenderActiveDashboard=async function(force=false){
  if(!db||!v95Client||!v95Session)return;
  const host=document.getElementById('v95ActiveByDepo'),divHost=document.getElementById('v95ActiveByDivision'),quality=document.getElementById('v95ActiveQuality');
  if(!host||!divHost||!quality)return;
  if(v96DashboardLitePromise&&!force)return v96DashboardLitePromise;
  let cached=v96DashboardValue||v96ReadDashboardStorage();
  if(cached){v96DashboardValue=cached;v95PaintActiveDashboard(cached);}
  else v96ShowDashboardLoading('Mengambil rekap customer aktif dari Supabase…');
  if(!force&&cached&&Date.now()-v96DashboardAt<45000)return cached;
  v96DashboardLitePromise=(async()=>{
    try{
      const {data,error}=await v95Client.rpc('v96_dashboard_active_summary');
      if(error)throw new Error(error.message||'RPC dashboard tidak tersedia');
      const value=Array.isArray(data)?data[0]:data;
      if(!value||!Array.isArray(value.depoRows)||!Array.isArray(value.divRows))throw new Error('Format ringkasan dashboard tidak sesuai. Pastikan migrasi SQL V96 sudah dijalankan.');
      v96DashboardValue=value;v96DashboardAt=Date.now();
      try{localStorage.setItem(v96DashboardStorageKey(),JSON.stringify(value));}catch(_){ }
      v95PaintActiveDashboard(value);
      return value;
    }catch(e){
      if(!cached){
        host.innerHTML=`<div class="notice">Rekap customer aktif belum dapat dimuat: ${v96Esc(e.message||e)}. Periksa migrasi SQL V96 dan koneksi Supabase.</div>`;
      }else{
        host.insertAdjacentHTML('beforeend',`<div class="hint">Menampilkan rekap tersimpan. Pembaruan cloud tertunda: ${v96Esc(e.message||e)}</div>`);
      }
      console.warn('Dashboard V96.3:',e.message||e);
      return cached||null;
    }finally{v96DashboardLitePromise=null;}
  })();
  return v96DashboardLitePromise;
};
v95RenderActiveDashboard=v96RenderActiveDashboard;

// Lazy module dependency map. Tables outside the core are downloaded only on entry.
const v96PageTables={
  importPage:['sales_name_update_log'],
  moveRoutePage:['move_route_history'],
  lpdPage:['lpd_records'],
  pecahWilayah:v96PecahTables
};

let v96PecahModulePromise = null;
function v96EnsurePecahModule(){
  if(window.__v96PecahModuleReady) return Promise.resolve();
  if(v96PecahModulePromise) return v96PecahModulePromise;
  v96PecahModulePromise = new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='pecah-wilayah-96.6.js'; script.async=true;
    script.onload=()=>{
      window.__v96PecahModuleReady=true;
      try{window.v96PatchPecahHooks?.();}catch(e){console.warn('V96 lazy module hooks:',e);}
      resolve();
    };
    script.onerror=()=>reject(new Error('Gagal memuat modul Pecah Wilayah / LPD (pecah-wilayah-96.6.js).'));
    document.head.appendChild(script);
  });
  return v96PecahModulePromise;
}

v96LoadPage=async function(pageId){
  if(!db)return;
  try{
    const required=v96PageTables[pageId]||[];
    if(required.length)await v96EnsureTables(required);
    if(!document.getElementById(pageId)?.classList.contains('active'))return;
    if(pageId==='importPage') await window.v96EnsureLibrary('xlsx');
    if(pageId==='mapPage') await window.v96EnsureLibrary('leaflet');
    if(pageId==='surveyLangganan'){
      await window.v96EnsureLibrary('xlsx');
      await window.v96EnsureLibrary('jszip');
    }
    if(pageId==='pecahWilayah'){
      await window.v96EnsureLibrary('xlsx');
      await window.v96EnsureLibrary('exceljs');
      await v96EnsurePecahModule();
    }
    if(pageId==='lpdPage'){
      await window.v96EnsureLibrary('exceljs');
      await v96EnsurePecahModule();
    }
    if(pageId==='exportPage') await window.v96EnsureLibrary('xlsx');
    v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
    v96RefreshCurrentPageFilters(pageId);
    if(pageId==='dashboard')dashboard();
    else if(pageId==='customers'){page=0;loadCustomers();}
    else if(pageId==='sales')loadSales();
    else if(pageId==='routeRecap'){rrFillFilters();rrLoadSettings();rrUpdateLegend();rrRefreshAddDA();rrBuild();}
    else if(pageId==='cover')loadCover();
    else if(pageId==='mapPage'){if(map)setTimeout(()=>map.invalidateSize(true),100);}
    else if(pageId==='myMapsPage'){if(typeof fillMyMapsFilters==='function')fillMyMapsFilters();}
    else if(pageId==='moveRoutePage'){if(typeof mvLoadHistory==='function')mvLoadHistory();if(typeof mvRefreshDAOptions==='function')mvRefreshDAOptions();}
    else if(pageId==='lpdPage'){/* Module script initializes LPD after lazy-load. */}
    else if(pageId==='pecahWilayah'){/* Module script initializes Pecah Wilayah after lazy-load. */}
    else if(pageId==='inputSurveyPage')v95FieldOpenPage();
    else if(pageId==='surveyLangganan')v95SurveyRefreshDates().catch(e=>console.warn('Survey Langganan:',e.message||e));
    else if(pageId==='importPage')updateMainImportSelection();
  }catch(e){
    console.error('Gagal membuka modul '+pageId+':',e);
    if(typeof toast==='function')toast('Gagal memuat modul '+pageId+': '+(e.message||e));
    v96SetRuntime('Modul '+pageId+' gagal dimuat: '+(e.message||e));
  }
};

// Replace nested setPage wrappers with one lightweight navigator. Module data is
// loaded before expensive module rendering begins.
setPage=function(p){
  const titles={dashboard:'Dashboard',customers:'Data Customer',importPage:'Import Data',sales:'Master Sales',routeRecap:'Rekap Rute DA',cover:'Area Cover',mapPage:'Peta Persebaran',myMapsPage:'My Maps Generator',moveRoutePage:'Pindah Rute & Cross Divisi',pecahWilayah:'Pecah Wilayah',lpdPage:'LPD',surveyLangganan:'Survey Langganan',inputSurveyPage:'Input Survey',about:'Status & Bantuan'};
  const subtitles={
    dashboard:'Ringkasan data customer, sales, dan persebaran wilayah.',
    customers:'Cari, filter, dan lihat detail setiap customer.',
    routeRecap:'Rekap penugasan DA berdasarkan rute dan pekan.',
    pecahWilayah:'Pengolahan usulan, naik turun toko, gabung langganan, dan simulasi perubahan area.',
    lpdPage:'Pengolahan dan pemantauan data LPD.',
    inputSurveyPage:'Aplikasi survey customer aktif · tampilan Android / mobile.',
    surveyLangganan:'Import tanggal survey dari web pusat dan export foto toko berdasarkan tanggal.'
  };
  if($('pageTitle'))$('pageTitle').textContent=titles[p]||'Customer Data Studio';
  if($('pageTitle')?.nextElementSibling)$('pageTitle').nextElementSibling.textContent=subtitles[p]||'Kelola dan analisis data customer.';
  document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===p));
  document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('active',x.dataset.page===p));
  setTimeout(()=>v96LoadPage(p),0);
  if(p==='mapPage')setTimeout(()=>{if(map)map.invalidateSize(true)},250);
};

// A lightweight afterOpen updates only database totals and the currently visible page.
afterOpen=function(){
  if(!db)return;
  v96SetDatabaseInfo();
  v96AddRegionalFilters();v96BindInputSurveyFilters();v96SetFilterStyles();v96BindFilterEvents();v96BindResetControls();
  const active=document.querySelector('.page.active')?.id||'dashboard';
  if(active==='dashboard')dashboard();
  else v96LoadPage(active);
};

// Longer filter cache; on change, only descendants of the changed selector are refreshed.
function v96RefreshOneFilter(group,id){
  const g=V96_FILTER_GROUPS[group];if(!g||!g.ids.includes(id))return;
  const filter=v96FilterWhere(group,id),col=V96_COLUMNS[id];
  try{
    let list=[];
    if(id==='coverKec'){
      const data=rows('SELECT kecamatan1,kecamatan2 FROM area_cover ac '+filter.sql,filter.params);
      list=[...new Set(data.flatMap(x=>[x.kecamatan1,x.kecamatan2]).map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    }else if(id==='coverDA'){
      const fields=['cover_ab2','cover_ab3','team_ot_ab2','team_ot_ab3','pilot_ab4'];
      const data=rows('SELECT '+fields.join(',')+' FROM area_cover ac '+filter.sql,filter.params);const set=new Set();
      data.forEach(r=>v96ExtractCoverCodes(r).forEach(x=>set.add(x)));list=[...set].sort();
    }else if(id.endsWith('DACover'))list=v96DaCoverOptionsForGroup(group,filter);
    else{
      let sql='SELECT DISTINCT '+col+' AS v FROM '+g.base+' '+filter.sql+(filter.sql?' AND ':' WHERE ')+'trim(COALESCE(CAST('+col+' AS TEXT),\'\'))<>\'\'';
      if(id==='mmHp')sql+=' AND CAST('+col+' AS INTEGER) BETWEEN 1 AND 6';
      sql+=' ORDER BY v COLLATE NOCASE LIMIT 3000';
      list=rows(sql,filter.params).map(x=>x.v);
    }
    v96SetSelectOptions(id,v96FilterPlaceholder(id),list);
  }catch(e){console.warn('V96 filter '+id+':',e.message||e);}
}
const v96RefreshGroupBase=v96RefreshFilterGroup;
document.addEventListener('change',event=>{
  const id=event.target?.id||'';
  if(Object.values(V96_FILTER_GROUPS).some(g=>g.ids.includes(id)))v96PendingChangedFilter=id;
},true);
v96RefreshFilterGroup=function(group,force=false){
  const changed=v96PendingChangedFilter;v96PendingChangedFilter='';
  const ids=V96_FILTER_GROUPS[group]?.ids||[];
  if(changed&&ids.includes(changed)){
    const order=V96_FILTER_ORDER[group]||ids;
    const start=order.indexOf(changed);
    const descendants=start>=0?order.slice(start+1):[];
    descendants.forEach(id=>v96RefreshOneFilter(group,id));
    v96FilterRefreshAt.set(group,Date.now());
    return;
  }
  const last=v96FilterRefreshAt.get(group)||0;
  if(!force&&Date.now()-last<30000)return;
  v96RefreshGroupBase(group,true);
  v96FilterRefreshAt.set(group,Date.now());
};
v96RefreshCurrentPageFilters=function(pageId){
  const group=v96CurrentPageGroup(pageId);
  if(group)v96RefreshFilterGroup(group,false);
};

// Debounce background snapshots; edits still sync to Supabase and persist locally,
// but a burst of keystrokes/updates no longer exports the entire SQLite database repeatedly.
v95ScheduleAutoPersist=function(statement){
  const text=String(statement||'').trim();
  if(!/^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(text)||/_v95_change_queue/i.test(text))return;
  if(v95Hydrating||!v95CloudReady||v96LoadingTables||v96ApplyingRemote)return;
  if(v95LocalTransactionOpen){v95PendingWrite=true;return;}
  if(v95AutoPersistTimer)clearTimeout(v95AutoPersistTimer);
  v95AutoPersistTimer=setTimeout(()=>{
    v95AutoPersistTimer=null;
    persist().catch(e=>console.warn('V96.3 autosave tertunda:',e.message||e));
  },4000);
};

v96SetRuntime('CustomerStudio V96.6 · cache-bust / fail-open');

})();
window.__v96PerformanceReady = true;
