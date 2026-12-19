/* CustomerStudio V95 — progressive Input Survey customer loading.
   Keyset-paged SQLite reads keep the search field responsive while the list is prepared.
   No TiDB/SQLite schema or persisted rows are changed. */
(function installV95SurveyProgressiveSearch(){
 'use strict';
 if(window.__v95SurveyProgressiveSearchV1)return;
 window.__v95SurveyProgressiveSearchV1=true;
 const $=id=>document.getElementById(id),PAGE_SIZE=350,PAINT_EVERY=5;
 let task=null,activeRun=0,debounce=0,lastDb=null,lastRevision=-1,renderTimer=0;
 const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleUpperCase('id-ID');
 const currentDb=()=>typeof db!=='undefined'?db:null,revision=()=>Number(window.__v95PerfRevision||0);
 const pageActive=()=>$('inputSurveyPage')?.classList.contains('active');
 const nextFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
 function makeAccumulator(){return {customers:new Map(),areas:new Map(),lastId:0,raw:0};}
 function addRows(state,batch){
  for(const r of batch){
   const code=String(r.customer_code||'').trim();if(!code)continue;
   let x=state.customers.get(code);
   if(!x){
    let label=String(r.customer_label||code).trim();
    if(label.toLocaleUpperCase('id').startsWith(code.toLocaleUpperCase('id')))label=label.slice(code.length).replace(/^[-\s]+/,'').trim();
    label=label||code;
    x={customer_code:code,customer_label:label,depos:new Set(),divisions:new Set(),kecamatans:new Set(),kelurahans:new Set(),coverage:[],coverageKeys:new Set(),lat:null,lon:null};
    state.customers.set(code,x);
   }
   const depo=String(r.depo||'').trim(),kec=String(r.kecamatan||'').trim(),kel=String(r.kelurahan||'').trim();
   if(depo)x.depos.add(depo);if(r.divisi)x.divisions.add(String(r.divisi).trim());
   if(kec)x.kecamatans.add(kec);if(kel)x.kelurahans.add(kel);
   const key=JSON.stringify([norm(depo),norm(kec),norm(kel)]);
   if(!x.coverageKeys.has(key)){
    x.coverageKeys.add(key);const area={depo,kecamatan:kec,kelurahan:kel};x.coverage.push(area);
    if(depo&&!state.areas.has(key))state.areas.set(key,area);
   }
   if(x.lat===null||x.lon===null){
    const point=typeof v95FieldParseCoordinates==='function'?v95FieldParseCoordinates(r.gps_lat,r.gps_lon,r.gps):null;
    if(point){x.lat=point.lat;x.lon=point.lon;}
   }
   state.lastId=Math.max(state.lastId,Number(r._assignment_id)||0);state.raw++;
  }
 }
 function snapshot(state){
  return [...state.customers.values()].map(x=>({
   customer_code:x.customer_code,customer_label:x.customer_label,
   depo:[...x.depos].join(', '),divisi:[...x.divisions].join(', '),
   depos:[...x.depos].sort((a,b)=>a.localeCompare(b,'id')),divisions:[...x.divisions].sort((a,b)=>a.localeCompare(b,'id')),
   kecamatan:[...x.kecamatans].join(', '),kelurahan:[...x.kelurahans].join(', '),
   kecamatans:[...x.kecamatans].sort((a,b)=>a.localeCompare(b,'id')),kelurahans:[...x.kelurahans].sort((a,b)=>a.localeCompare(b,'id')),
   coverage:x.coverage,lat:x.lat,lon:x.lon
  }));
 }
 function sqlPage(){
  return 'SELECT a.assignment_id AS _assignment_id,c.customer_code,c.customer_label,'+
   "upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,''))) AS depo,"+
   "upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) AS divisi,"+
   "COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'') AS kecamatan,"+
   "COALESCE(NULLIF(trim(c.kelurahan),''),NULLIF(trim(a.kelurahan),''),'') AS kelurahan,"+
   "COALESCE(c.gps_lat,a.gps_lat) AS gps_lat,COALESCE(c.gps_lon,a.gps_lon) AS gps_lon,"+
   "COALESCE(NULLIF(trim(c.gps),''),NULLIF(trim(a.gps),''),'') AS gps "+
   'FROM assignments a JOIN customers c ON c.customer_code=a.customer_code '+
   'JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE '+
   "WHERE upper(trim(COALESCE(c.status_customer,'')))='AKTIF' "+
   "AND COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF' "+
   "AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6 "+
   "AND (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,''))) IN ('AB2','AB3','AB4','SPC BB') "+
   "OR (upper(trim(COALESCE(NULLIF(trim(s.divisi),''),a.divisi,'')))='AB23' AND upper(trim(COALESCE(NULLIF(trim(s.depo),''),a.depo,'')))='2443-PWK')) "+
   'AND a.assignment_id>? ORDER BY a.assignment_id LIMIT ?';
 }
 function setPartial(state,done=false){
  const list=snapshot(state);
  if(typeof v95FieldActiveCustomers!=='undefined')v95FieldActiveCustomers=list;
  if(typeof v95FieldActiveAreas!=='undefined')v95FieldActiveAreas=[...state.areas.values()];
  if(done&&typeof v95FieldPopulateFilters==='function')v95FieldPopulateFilters();
  const count=$('v95FieldSurveyActiveCount'),info=$('v95FieldSurveySearchInfo');
  if(count)count.textContent=list.length.toLocaleString('id-ID')+(done?'':' +');
  if(info)info.textContent=done?'Daftar customer aktif selesai dimuat bertahap · '+list.length.toLocaleString('id-ID')+' customer unik.':'Memuat bertahap dari database lokal · '+list.length.toLocaleString('id-ID')+' customer unik sementara. Pencarian tetap bisa digunakan.';
  if(typeof window.v95FieldRenderCustomerResults==='function')window.v95FieldRenderCustomerResults($('v95FieldSurveySearch')?.value||'');
 }
 async function loadProgressively(force=false){
  const database=currentDb(),rev=revision();
  if(!database||!(typeof v95CloudReady!=='undefined'&&v95CloudReady)){const info=$('v95FieldSurveySearchInfo');if(info)info.textContent='Menunggu database lokal selesai dibuka.';return false;}
  if(!force&&database===lastDb&&rev===lastRevision&&Array.isArray(typeof v95FieldActiveCustomers!=='undefined'?v95FieldActiveCustomers:null))return true;
  if(task&&!force)return task;
  const run=++activeRun,state=makeAccumulator();
  if(force){if(typeof v95FieldActiveCustomers!=='undefined')v95FieldActiveCustomers=[];if(typeof v95FieldActiveAreas!=='undefined')v95FieldActiveAreas=[];}
  const info=$('v95FieldSurveySearchInfo'),count=$('v95FieldSurveyActiveCount');
  if(count)count.textContent='0 +';if(info)info.textContent='Menyiapkan daftar customer secara bertahap…';
  task=(async()=>{
   try{
    for(;;){
     if(run!==activeRun||currentDb()!==database||revision()!==rev)return false;
     const batch=rows(sqlPage(),[state.lastId,PAGE_SIZE]);if(!batch.length)break;
     addRows(state,batch);
     if(Math.floor(state.raw/PAGE_SIZE)%PAINT_EVERY===0||batch.length<PAGE_SIZE)setPartial(state,false);
     await nextFrame();if(batch.length<PAGE_SIZE)break;
    }
    if(run!==activeRun||currentDb()!==database||revision()!==rev)return false;
    setPartial(state,true);lastDb=database;lastRevision=rev;
    if(typeof v95FieldRestoreSurveyStatusCache==='function')v95FieldRestoreSurveyStatusCache();
    if(typeof v95FieldSurveyStatusPaintState==='function')v95FieldSurveyStatusPaintState();
    if(typeof v95FieldLoadSurveyStatusMap==='function')v95FieldLoadSurveyStatusMap(false).catch(e=>console.warn('Status survey:',e));
    return true;
   }catch(error){if(info)info.textContent='Gagal memuat daftar customer: '+(error?.message||error);console.error('V95 progressive survey loading:',error);return false;}
   finally{if(run===activeRun)task=null;}
  })();
  return task;
 }
 window.v95FieldFilteredCustomers=function(searchText=''){
  const list=typeof v95FieldActiveCustomers!=='undefined'&&Array.isArray(v95FieldActiveCustomers)?v95FieldActiveCustomers:[];
  const q=String(searchText||'').trim().toLocaleLowerCase('id'),filters=typeof v95FieldSelectedFilterValues==='function'?v95FieldSelectedFilterValues():{};
  const depo=norm(filters.depo),kec=norm(filters.kecamatan),kel=norm(filters.kelurahan);
  const statusValues=typeof window.v95MultiFilterValues==='function'?window.v95MultiFilterValues('v95FieldSurveyStatusFilter'):[],statuses=statusValues?.length?statusValues:[$('v95FieldSurveyStatusFilter')?.value||'all'];
  const statusAll=statuses.includes('all')||(statuses.includes('surveyed')&&statuses.includes('unsurveyed'));
  const statusMap=typeof v95FieldSurveyStatusByCustomer!=='undefined'?v95FieldSurveyStatusByCustomer:null,phoneGps=typeof v95FieldPhoneGps!=='undefined'?v95FieldPhoneGps:null,out=[];
  for(const customer of list){
   const code=String(customer.customer_code||''),label=String(customer.customer_label||'');
   if(q&&!code.toLocaleLowerCase('id').includes(q)&&!label.toLocaleLowerCase('id').includes(q)&&!String(customer.divisi||'').toLocaleLowerCase('id').includes(q))continue;
   if(!statusAll&&statusMap){const has=!!(statusMap.get(code)||'');if(statuses.includes('surveyed')&&!has)continue;if(statuses.includes('unsurveyed')&&has)continue;}
   const matching=(Array.isArray(customer.coverage)?customer.coverage:[]).filter(a=>(!depo||norm(a.depo)===depo)&&(!kec||norm(a.kecamatan)===kec)&&(!kel||norm(a.kelurahan)===kel));
   if(!matching.length)continue;customer._matchedCoverage=matching;
   if(phoneGps&&customer.lat!==null&&customer.lon!==null)customer.distanceKm=v95FieldHaversineKm(phoneGps,{lat:customer.lat,lon:customer.lon});else if(Object.prototype.hasOwnProperty.call(customer,'distanceKm'))delete customer.distanceKm;
   out.push(customer);
  }
  if(phoneGps)out.sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));return out;
 };
 const originalRender=window.v95FieldRenderCustomerResults;
 if(typeof originalRender==='function')window.v95FieldRenderCustomerResults=function(...args){
  clearTimeout(renderTimer);const delay=document.activeElement?.id==='v95FieldSurveySearch'?90:0;
  renderTimer=setTimeout(()=>originalRender.apply(this,args),delay);
 };
 const previousOpen=window.v95FieldOpenPage;
 window.v95FieldOpenPage=function(...args){
  const result=typeof previousOpen==='function'?previousOpen.apply(this,args):true;
  setTimeout(()=>{if(pageActive())loadProgressively(false);},100);return result;
 };
 window.v95FieldRefreshCustomers=function(force=false){return loadProgressively(!!force);};
 document.addEventListener('input',event=>{
  if(event.target?.id!=='v95FieldSurveySearch')return;clearTimeout(debounce);
  debounce=setTimeout(()=>{if(pageActive()&&(!lastDb||lastDb!==currentDb()||lastRevision!==revision()))loadProgressively(false);else if(typeof window.v95FieldRenderCustomerResults==='function')window.v95FieldRenderCustomerResults(event.target.value);},90);
 });
 document.addEventListener('change',event=>{
  if(['v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan'].includes(event.target?.id)&&(!lastDb||lastDb!==currentDb()||lastRevision!==revision()))loadProgressively(false);
 });
 function invalidate(){
  activeRun++;task=null;lastDb=null;lastRevision=-1;
  if(typeof v95FieldActiveCustomers!=='undefined')v95FieldActiveCustomers=[];if(typeof v95FieldActiveAreas!=='undefined')v95FieldActiveAreas=[];
  if(pageActive())setTimeout(()=>loadProgressively(true),180);
 }
 window.addEventListener('v95:cloud-sync-applied',invalidate);window.addEventListener('v95:offline-update-applied',invalidate);
 window.v95EnsureSurveyCustomersLoaded=loadProgressively;
})();