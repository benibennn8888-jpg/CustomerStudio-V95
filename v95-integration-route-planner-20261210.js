/* CustomerStudio V95 — Route Planner ASP/DA · Dual Source
 * Sources: original Excel workbook or read-only CustomerStudio V95 data.
 * Route optimisation uses OSRM and the existing DB LL / Traffic saved plan adapter.
 */
(function installV95RoutePlanner(){
 'use strict';
 if(window.__v95RoutePlannerInstalled)return;
 window.__v95RoutePlannerInstalled=true;
 const DAY=['SENIN','SELASA','RABU','KAMIS','JUMAT','SABTU'];
 const DAY_LABEL={SENIN:'Senin',SELASA:'Selasa',RABU:'Rabu',KAMIS:'Kamis',JUMAT:'Jumat',SABTU:'Sabtu'};
 const $=id=>document.getElementById(id);
 const clean=v=>String(v??'').trim();
 const norm=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=v=>{if(typeof v==='number')return v;const n=parseFloat(String(v??'').replace(',','.'));return Number.isFinite(n)?n:NaN};
 const state={source:'excel',workbook:null,customerRows:[],trafficBlocks:[],areaRows:[],aspRoster:[],allResults:[],skipped:[],selected:null,map:null,base:null,routeLayer:null,markers:[],depotList:[]};
 const KEY_DEPOTS='routePlannerDepots';
 function setStatus(message,type=''){const el=$('rpStatus');if(el){el.textContent=message;el.className='notice '+(type==='error'?'error':type==='ok'?'success':'');}}
 function loadDepots(){try{state.depotList=JSON.parse(localStorage.getItem(KEY_DEPOTS)||'[]')||[]}catch(_){state.depotList=[]}renderDepotPicker();}
 function renderDepotPicker(){
  const el=$('rpDepotSaved');if(!el)return;
  const current=$('rpDepotCode')?.value||'';
  el.innerHTML='<option value="">Pilih depo tersimpan</option>'+state.depotList.map((d,i)=>'<option value="'+i+'">'+esc(d.code)+' — '+esc(d.name)+'</option>').join('');
  const i=state.depotList.findIndex(d=>d.code===current);if(i>=0)el.value=String(i);
 }
 function setDepot(code,name,lat,lon){
  $('rpDepotCode').value=code||'';$('rpDepotName').value=name||'Depo';
  $('rpDepotLat').value=lat??'';$('rpDepotLon').value=lon??'';
  renderDepotPicker();
 }
 function saveDepot(){
  const code=clean($('rpDepotCode').value),name=clean($('rpDepotName').value)||'Depo';
  const lat=num($('rpDepotLat').value),lon=num($('rpDepotLon').value);
  if(!code||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new Error('Kode depo, latitude, dan longitude harus diisi dengan benar.');
  const idx=state.depotList.findIndex(d=>norm(d.code)===norm(code));
  const value={code,name,lat,lon};
  if(idx>=0)state.depotList[idx]=value;else state.depotList.push(value);
  localStorage.setItem(KEY_DEPOTS,JSON.stringify(state.depotList));renderDepotPicker();
  setStatus('Koordinat depo '+code+' tersimpan di browser.','ok');
 }
 function gpsParse(value,latValue,lonValue){
  let lat=num(latValue),lon=num(lonValue);
  if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)return {lat,lon};
  const s=String(value||'').toUpperCase();
  const m=s.match(/([NS])\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]*\s*([EW])\s*(-?\d+(?:[.,]\d+)?)/);
  if(m){
   lat=num(m[2]);lon=num(m[4]);
   if(m[1]==='S')lat=-Math.abs(lat);else lat=Math.abs(lat);
   if(m[3]==='W')lon=-Math.abs(lon);else lon=Math.abs(lon);
   return Number.isFinite(lat)&&Number.isFinite(lon)?{lat,lon}:null;
  }
  const parts=s.match(/-?\d+(?:[.,]\d+)?/g);
  if(parts&&parts.length>=2){lat=num(parts[0]);lon=num(parts[1]);if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)return {lat,lon}}
  return null;
 }
 function weekNorm(v){return String(v||'').replace(/\s/g,'').replace(/[–—−]/g,'-').replace(/^PEKAN/i,'');}
 function expandWeeks(v){const w=weekNorm(v);return w==='1-2-3-4'?['1-3','2-4']:[w];}
 function uniqueCustomers(rows){
  const seen=new Map();
  for(const c of rows){const key=clean(c.code);if(!key)continue;if(!seen.has(key))seen.set(key,{...c,sourceDAs:[c.sales].filter(Boolean)});else{const old=seen.get(key);if(c.sales&&!old.sourceDAs.includes(c.sales))old.sourceDAs.push(c.sales);}}
  return [...seen.values()];
 }
 function firstHeaderRow(aoa,required){
  for(let i=0;i<Math.min(aoa.length,40);i++){
   const h=(aoa[i]||[]).map(norm);
   if(required.every(k=>h.includes(norm(k))))return i;
  }
  return -1;
 }
 function headerMap(row){const m={};(row||[]).forEach((v,i)=>{const k=norm(v);if(k&&!Object.prototype.hasOwnProperty.call(m,k))m[k]=i});return m;}
 function pick(row,map,names){for(const n of names){const i=map[norm(n)];if(i!==undefined&&i>=0)return row[i]}return '';}
 function parseCustomerSheet(aoa,scenario){
  const headerIndex=firstHeaderRow(aoa,['Customer','Kd DA','R','P'])>=0?firstHeaderRow(aoa,['Customer','Kd DA','R','P']):firstHeaderRow(aoa,['Customer','DA TOBE','R TOBE','P TOBE']);
  if(headerIndex<0)throw new Error('Header DB LL / Customer Aktif tidak ditemukan.');
  const header=aoa[headerIndex]||[],hm=headerMap(header);
  const hasDbll=hm[norm('R TOBE')]!==undefined||hm[norm('DA TOBE')]!==undefined;
  const out=[];
  for(let i=headerIndex+1;i<aoa.length;i++){
   const r=aoa[i]||[];
   const code=clean(pick(r,hm,['Customer','Kode Customer','Customer Code']));
   if(!code)continue;
   const gps=gpsParse(pick(r,hm,['Titik GPS','GPS']),pick(r,hm,['Latitude','Lat','GPS Lat']),pick(r,hm,['Longitude','Long','GPS Long']));
   if(!gps)continue;
   let da,route,week;
   if(hasDbll&&scenario==='TOBE'){
    const label=clean(pick(r,hm,['DA TOBE']));
    da=clean(pick(r,hm,['Kd DA TOBE','Kode DA TOBE']))||((label.match(/^\s*(\d{3,8})/)||[])[1]||'');
    route=clean(pick(r,hm,['R TOBE']));
    week=weekNorm(pick(r,hm,['P TOBE']));
   }else{
    da=clean(pick(r,hm,['Kd DA','DA Code']));
    if(!da){const label=clean(pick(r,hm,['DA']));da=(label.match(/^\s*(\d{3,8})/)||[])[1]||label}
    route=clean(pick(r,hm,['R','HP','Rute']));
    week=weekNorm(pick(r,hm,['P','Minggu','Pekan']));
   }
   if(!da||!route||!week)continue;
   for(const wk of expandWeeks(week)){
    if(!['1-3','2-4'].includes(wk))continue;
    out.push({
     code,name:clean(pick(r,hm,['Nama Customer','Nama Toko','Customer Label'])),
     address:clean(pick(r,hm,['Alamat'])),kecamatan:clean(pick(r,hm,['Kecamatan'])),
     kelurahan:clean(pick(r,hm,['Kelurahan'])),route:String(route),week:wk,
     sales:String(da),daName:clean(pick(r,hm,['DA','Nama DA'])),
     depo:clean(pick(r,hm,['DEPO','Depo'])),lat:gps.lat,lon:gps.lon
    });
   }
  }
  return out;
 }
 function parseTrafficSheet(aoa){
  const entries=[];
  for(let i=0;i<aoa.length;i++){
   const title=clean(aoa[i]?.[0]).toUpperCase();
   if(!/^PEKAN\s*[12]/.test(title))continue;
   const week=title.includes('2')?'2-4':'1-3';
   let headerRow=-1;
   for(let j=i+1;j<Math.min(i+6,aoa.length);j++)if(clean(aoa[j]?.[0]).toUpperCase()==='NAMA ASP'){headerRow=j;break}
   if(headerRow<0)continue;
   let end=aoa.length;
   for(let j=headerRow+1;j<aoa.length;j++)if(/^PEKAN\s*[12]/i.test(clean(aoa[j]?.[0]))){end=j;break}
   let asp='',nopol='',vehicle='',team='';
   for(let r=headerRow+2;r<end;r++){
    const row=aoa[r]||[];
    if(clean(row[0]))asp=clean(row[0]);if(clean(row[1]))nopol=clean(row[1]);
    if(clean(row[2]))team=clean(row[2]);if(clean(row[3]))vehicle=clean(row[3]);
    if(!asp)continue;
    const dayCols=[['SENIN',4],['SELASA',7],['RABU',10],['KAMIS',13],['JUMAT',16],['SABTU',19]];
    for(const [day,col] of dayCols){
     const da=clean(row[col]),routeText=clean(row[col+2]);
     const mt=routeText.match(/^(\d+)\s*\.\s*(\d+\s*-\s*\d+)$/);
     if(!da||!mt)continue;
     entries.push({asp,nopol,vehicle,team,day,da,route:mt[1],week:weekNorm(mt[2])});
    }
   }
  }
  if(!entries.length)throw new Error('Jadwal pada sheet TRAFIK tidak dapat dibaca. Pastikan blok PEKAN 1 dan PEKAN 2 memakai format DA/KEC/RUTE.');
  return ['1-3','2-4'].map(week=>({week,entries:entries.filter(e=>e.week===week)}));
 }
 async function importExcel(file){
  if(!window.XLSX)throw new Error('Library XLSX belum siap.');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellStyles:true});
  const missing=['AREA ASP','TRAFIK'].filter(n=>!wb.SheetNames.includes(n));
  const dbllName=wb.SheetNames.includes('DB LL')?'DB LL':wb.SheetNames.includes('Customer Aktif')?'Customer Aktif':'';
  if(!dbllName)missing.unshift('DB LL atau Customer Aktif');
  if(missing.length)throw new Error('Sheet sumber tidak ditemukan: '+missing.join(', '));
  const scenario=$('rpExcelScenario').value;
  const dbAoa=XLSX.utils.sheet_to_json(wb.Sheets[dbllName],{header:1,defval:''});
  const trafficAoa=XLSX.utils.sheet_to_json(wb.Sheets['TRAFIK'],{header:1,defval:''});
  const areaAoa=XLSX.utils.sheet_to_json(wb.Sheets['AREA ASP'],{header:1,defval:''});
  const customers=parseCustomerSheet(dbAoa,scenario);
  const trafficBlocks=parseTrafficSheet(trafficAoa);
  const depots=[...new Set(customers.map(x=>x.depo).filter(Boolean))];
  if(depots.length===1&&!$('rpDepotCode').value)setDepot(depots[0],'Depo', '', '');
  state.source='excel';state.workbook=wb;state.customerRows=customers;state.trafficBlocks=trafficBlocks;state.areaRows=areaAoa;state.aspRoster=[];
  state.dataInfo={depo:depots.join(', '),plan:null,scenario,dbllSheet:dbllName};
  fillScheduleControls();
  setStatus('Workbook berhasil dibaca: '+customers.length.toLocaleString('id-ID')+' customer GPS valid · '+trafficBlocks.reduce((n,b)=>n+b.entries.length,0)+' jadwal DA/ASP terdeteksi.','ok');
  return true;
 }
 function applyLiveData(data){
  if(!data||!Array.isArray(data.customers)||!Array.isArray(data.trafficBlocks))throw new Error('Respons CustomerStudio tidak lengkap.');
  state.source='customerstudio';state.workbook=null;state.customerRows=data.customers;state.trafficBlocks=data.trafficBlocks;state.areaRows=data.areaAsp||[];state.aspRoster=data.aspRoster||[];
  state.dataInfo={depo:data.depo,plan:data.plan,scenario:data.scenario,summary:data.summary};
  const saved=state.depotList.find(d=>norm(d.code)===norm(data.depo));\n  setDepot(data.depo,saved?.name||('Depo '+data.depo),saved?.lat??'',saved?.lon??'');
  fillScheduleControls();
  setStatus('Sumber CustomerStudio berhasil dimuat · '+data.customers.length.toLocaleString('id-ID')+' customer ber-GPS · '+data.trafficEntries.length.toLocaleString('id-ID')+' jadwal DA/ASP · '+data.scenario+' · '+(data.plan?.name||'Simulasi'),'ok');
 }
 function fillScheduleControls(){
  const names=[...new Set(state.trafficBlocks.flatMap(b=>b.entries.map(e=>e.asp)))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'id'));
  $('rpAsp').innerHTML='<option value="">Pilih ASP</option>'+names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('');
  $('rpAsp').disabled=!names.length;
  const das=[...new Set(state.customerRows.map(c=>c.sales).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id',{numeric:true}));
  $('rpDa').innerHTML='<option value="">Pilih DA</option>'+das.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('');
  $('rpDa').disabled=!das.length;
  ['rpDay','rpWeek','rpDaRoute','rpDaWeek'].forEach(id=>$(id).disabled=!state.customerRows.length);
  updateCounters();
 }
 function updateCounters(){
  const asp=$('rpAsp')?.value||'',day=$('rpDay')?.value||'ALL',week=$('rpWeek')?.value||'ALL';
  const entries=state.trafficBlocks.flatMap(b=>b.entries).filter(e=>(!asp||e.asp===asp)&&(day==='ALL'||e.day===day)&&(week==='ALL'||e.week===week));
  const customers=state.customerRows.filter(c=>entries.some(e=>e.da===c.sales&&e.route===c.route&&e.week===c.week));
  $('rpCustomerCount').textContent=uniqueCustomers(customers).length.toLocaleString('id-ID');
  $('rpScheduleCount').textContent=entries.length.toLocaleString('id-ID');
 }
 function scheduleFromAsp(){
  const asp=$('rpAsp').value,day=$('rpDay').value,week=$('rpWeek').value;
  if(!asp)throw new Error('Pilih ASP terlebih dahulu.');
  const entries=state.trafficBlocks.flatMap(b=>b.entries).filter(e=>e.asp===asp&&(day==='ALL'||e.day===day)&&(week==='ALL'||e.week===week));
  const groups=new Map();
  for(const e of entries){
   const key=[e.asp,e.day,e.week,e.nopol].join('|');
   if(!groups.has(key))groups.set(key,{type:'ASP',asp:e.asp,day:e.day,week:e.week,nopol:e.nopol,vehicle:e.vehicle,team:e.team,entries:[],stops:[]});
   groups.get(key).entries.push(e);
  }
  const tasks=[];
  for(const task of groups.values()){
   for(const e of task.entries)for(const c of state.customerRows)if(c.sales===e.da&&c.route===e.route&&c.week===e.week)task.stops.push({...c,asp:task.asp,nopol:task.nopol,vehicle:task.vehicle,trafficDA:e.da});
   task.stops=uniqueCustomers(task.stops);
   if(task.stops.length){const dep=[...new Set(task.stops.map(x=>x.depo).filter(Boolean))];if(dep.length===1)task.depo=dep[0];tasks.push(task);}
  }
  return tasks;
 }
 function scheduleForAllAsp(){
  const tasks=[];
  for(const block of state.trafficBlocks){
   const names=[...new Set(block.entries.map(e=>[e.asp,e.day,e.week,e.nopol].join('|')))];
   for(const key of names){
    const [asp,day,week,nopol]=key.split('|');
    const entries=block.entries.filter(e=>e.asp===asp&&e.day===day&&e.week===week&&e.nopol===nopol);
    const task={type:'ASP',asp,day,week,nopol,vehicle:entries[0]?.vehicle||'',team:entries[0]?.team||'',entries,stops:[]};
    for(const e of entries)for(const c of state.customerRows)if(c.sales===e.da&&c.route===e.route&&c.week===e.week)task.stops.push({...c,asp,nopol,vehicle:task.vehicle,trafficDA:e.da});
    task.stops=uniqueCustomers(task.stops);
    if(task.stops.length){const dep=[...new Set(task.stops.map(x=>x.depo).filter(Boolean))];if(dep.length===1)task.depo=dep[0];tasks.push(task);}
   }
  }
  return tasks;
 }
 function makeDaTasks(){
  const groups=new Map(),routeFilter=$('rpDaRoute').value,weekFilter=$('rpDaWeek').value,daFilter=$('rpDa').value;
  for(const c of state.customerRows){
   if(daFilter&&c.sales!==daFilter)continue;if(routeFilter!=='ALL'&&c.route!==routeFilter)continue;if(weekFilter!=='ALL'&&c.week!==weekFilter)continue;
   const key=[c.sales,c.route,c.week,c.depo].join('|');
   if(!groups.has(key))groups.set(key,{type:'DA',da:c.sales,route:c.route,week:c.week,depo:c.depo,stops:[]});
   groups.get(key).stops.push(c);
  }
  return [...groups.values()].map(x=>({...x,stops:uniqueCustomers(x.stops)})).filter(x=>x.stops.length);
 }
 function distanceCrow(a,b){
  const rad=x=>x*Math.PI/180,R=6371000,dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon);
  const q=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
  return 2*R*Math.asin(Math.sqrt(q));
 }
 async function optimizeTask(task){
  const depotCode=task.depo||$('rpDepotCode').value;
  if(!depotCode)throw new Error('Kode depo tidak diketahui.');
  if(!state.depotList.length)loadDepots();
  const depot=state.depotList.find(x=>norm(x.code)===norm(depotCode));
  if(!depot)throw new Error('Koordinat depo '+depotCode+' belum disimpan pada Master Koordinat Depo.');
  if(!task.stops.length)throw new Error('Tidak ada customer GPS untuk rute ini.');
  const depotPoint={code:'DEPO',name:depot.name||'Depo',depo:depotCode,lat:Number(depot.lat),lon:Number(depot.lon),isDepot:true};
  const chunks=[],remaining=task.stops.slice();
  let current=depotPoint,totalDistance=0,totalDuration=0,ordered=[depotPoint],legs=[],lineCoords=[];
  while(remaining.length){
   const batch=remaining.slice().sort((a,b)=>distanceCrow(current,a)-distanceCrow(current,b)).slice(0,97);
   const points=[current,...batch],coords=points.map(p=>p.lon+','+p.lat).join(';');
   const url='https://router.project-osrm.org/trip/v1/driving/'+coords+'?roundtrip=false&source=first&destination=last&overview=full&geometries=geojson&steps=false';
   const response=await fetch(url);if(!response.ok)throw new Error('OSRM HTTP '+response.status);
   const json=await response.json();if(json.code!=='Ok'||!json.trips?.length)throw new Error(json.message||json.code||'Rute jalan tidak ditemukan.');
   const trip=json.trips[0];
   const sorted=json.waypoints.map((w,i)=>({w,p:points[i]})).sort((a,b)=>a.w.waypoint_index-b.w.waypoint_index).map(x=>x.p);
   const chunkStops=sorted.slice(1);
   ordered.push(...chunkStops);
   legs.push(...(trip.legs||[]));
   totalDistance+=Number(trip.distance||0);totalDuration+=Number(trip.duration||0);
   if(trip.geometry?.coordinates)lineCoords.push(...trip.geometry.coordinates);
   const used=new Set(chunkStops.map(x=>x.code));
   for(let i=remaining.length-1;i>=0;i--)if(used.has(remaining[i].code))remaining.splice(i,1);
   current=ordered[ordered.length-1];
   if(batch.length===0)break;
  }
  // Close the round trip from the last customer back to depot using the road network.
  const backUrl='https://router.project-osrm.org/route/v1/driving/'+current.lon+','+current.lat+';'+depotPoint.lon+','+depotPoint.lat+'?overview=full&geometries=geojson&steps=false';
  const backRes=await fetch(backUrl);if(!backRes.ok)throw new Error('OSRM return route HTTP '+backRes.status);
  const back=await backRes.json();if(back.code==='Ok'&&back.routes?.length){
   const segment=back.routes[0];totalDistance+=Number(segment.distance||0);totalDuration+=Number(segment.duration||0);
   legs.push(...(segment.legs||[]));if(segment.geometry?.coordinates)lineCoords.push(...segment.geometry.coordinates);
  }
  ordered.push({...depotPoint,code:'KEMBALI',name:depot.name||'Depo'});
  return {...task,depo:depotCode,depot,order:ordered,legs,distance:totalDistance,duration:totalDuration,geometry:{type:'LineString',coordinates:lineCoords}};
 }
 function formatMinutes(seconds){
  const mins=Math.round(Number(seconds||0)/60);return mins>=60?Math.floor(mins/60)+' jam '+(mins%60)+' mnt':mins+' mnt';
 }
 function clearMap(){
  if(!state.map)return;
  if(state.routeLayer){state.map.removeLayer(state.routeLayer);state.routeLayer=null;}
  state.markers.forEach(x=>state.map.removeLayer(x));state.markers=[];
 }
 function renderResult(result){
  state.selected=result;clearMap();const map=state.map;if(!map)return;
  if(result.geometry?.coordinates?.length)state.routeLayer=L.geoJSON(result.geometry,{style:{color:'#2563eb',weight:4,opacity:.9}}).addTo(map);
  const pts=result.order||[];
  pts.forEach((p,i)=>{
   const isDepot=p.code==='DEPO'||p.code==='KEMBALI';
   const marker=L.circleMarker([p.lat,p.lon],{radius:isDepot?9:7,weight:2,color:'#fff',fillColor:isDepot?'#15803d':'#2563eb',fillOpacity:1}).addTo(map);
   marker.bindTooltip(isDepot?(i===pts.length-1?'Kembali ke depo':'Depo'):(String(i)+'. '+(p.code||p.name||'')),{direction:'top'});
   state.markers.push(marker);
  });
  if(pts.length){const bounds=L.latLngBounds(pts.map(p=>[p.lat,p.lon]));map.fitBounds(bounds.pad(.12));}
  else if(result.depot)map.setView([result.depot.lat,result.depot.lon],12);
  updateVisitTable(result);
  $('rpTotalKm').textContent=(result.distance/1000).toFixed(2)+' km';
  $('rpDuration').textContent=formatMinutes(result.duration);
  $('rpResultName').textContent=taskLabel(result);
  $('rpMapResultSelect').value=String(state.allResults.indexOf(result));
  setTimeout(()=>map.invalidateSize({pan:false}),100);
 }
 function taskLabel(r){return r.type==='ASP'?'ASP '+r.asp+' · '+r.day+' · '+r.week+' · '+r.order.filter(x=>x.code!=='DEPO'&&x.code!=='KEMBALI').length+' toko': 'DA '+r.da+' · Rute '+r.route+' · '+r.week+' · '+r.order.filter(x=>x.code!=='DEPO'&&x.code!=='KEMBALI').length+' toko';}
 function updateVisitTable(result){
  const rows=result.order.filter(x=>x.code!=='DEPO'&&x.code!=='KEMBALI');
  $('rpVisitBody').innerHTML=rows.map((p,i)=>{
   const leg=result.legs[i]||{},km=Number(leg.distance||0)/1000,mins=Math.round(Number(leg.duration||0)/60);
   return '<tr><td>'+(i+1)+'</td><td><b>'+esc(p.code)+'</b></td><td>'+esc(p.name)+'</td><td>'+esc(p.sales||result.da||'')+'</td><td>'+esc(p.route||result.route||'')+'</td><td>'+km.toFixed(2)+' km</td><td>'+mins+' mnt</td></tr>';
  }).join('')||'<tr><td colspan="7">Tidak ada customer.</td></tr>';
 }
 function updateResultPicker(){
  $('rpMapResultSelect').innerHTML=state.allResults.map((r,i)=>'<option value="'+i+'">'+esc(taskLabel(r))+'</option>').join('');
  $('rpMapResultSelect').disabled=!state.allResults.length;
  if(state.allResults.length)renderResult(state.allResults[0]);
 }
 async function runOptimization(tasks){
  if(!tasks.length)throw new Error('Tidak ada jadwal customer yang cocok dengan sumber data.');
  state.allResults=[];state.skipped=[];
  $('rpOptimizeAsp').disabled=$('rpOptimizeDa').disabled=$('rpOptimizeAllDa').disabled=true;
  $('rpExport').disabled=true;setStatus('Mengoptimasi '+tasks.length+' rute…');
  try{
   for(let i=0;i<tasks.length;i++){
    const task=tasks[i];setStatus('Optimasi '+(i+1)+'/'+tasks.length+': '+taskLabel({...task,order:task.stops}) );
    try{const result=await optimizeTask(task);state.allResults.push(result);}
    catch(e){state.skipped.push({task:taskLabel({...task,order:task.stops}),reason:e.message||String(e)});}
    if(i<tasks.length-1)await new Promise(resolve=>setTimeout(resolve,220));
   }
   if(!state.allResults.length)throw new Error('Tidak ada rute yang berhasil dihitung. Periksa koordinat depo, GPS, dan koneksi OSRM.');
   updateResultPicker();$('rpExport').disabled=false;
   setStatus('Selesai: '+state.allResults.length+' rute berhasil, '+state.skipped.length+' dilewati.','ok');
  }finally{$('rpOptimizeAsp').disabled=$('rpOptimizeDa').disabled=$('rpOptimizeAllDa').disabled=false;}
 }
 function exportResults(){
  if(!window.XLSX||!state.allResults.length)throw new Error('Belum ada hasil optimasi untuk diekspor.');
  const wb=state.workbook||XLSX.utils.book_new();
  ['ASP','DA','REKAP DA','LOG OPTIMASI'].forEach(n=>{if(wb.SheetNames.includes(n)){delete wb.Sheets[n];wb.SheetNames=wb.SheetNames.filter(x=>x!==n)}});
  const detail=[['Jenis','ASP','Hari','Pekan','DA','Rute','Urutan','Kode Customer','Nama Toko','Alamat','Kecamatan','Depo','Latitude','Longitude','KM Segmen','Menit Segmen','Total KM Rute']];
  for(const r of state.allResults){
   const stops=r.order.filter(x=>x.code!=='DEPO'&&x.code!=='KEMBALI');
   stops.forEach((p,i)=>{const leg=r.legs[i]||{};detail.push([r.type,r.asp||'',r.day||'',r.week,r.da||'',r.route||'',i+1,p.code,p.name,p.address,p.kecamatan,p.depo,p.lat,p.lon,Number(leg.distance||0)/1000,Math.round(Number(leg.duration||0)/60),r.distance/1000]);});
  }
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(detail),'Visit Order');
  const summary=[['Jenis','ASP / DA','Hari','Rute','Pekan','Customer','Total KM','Menit']];
  for(const r of state.allResults)summary.push([r.type,r.asp||r.da||'',r.day||'',r.route||'',r.week,r.order.length-2,r.distance/1000,Math.round(r.duration/60)]);
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(summary),'Route Summary');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Task','Alasan'],...state.skipped.map(x=>[x.task,x.reason])]),'LOG OPTIMASI');
  XLSX.writeFile(wb,'CustomerStudio_RoutePlanner_'+(state.dataInfo?.depo||'Export')+'.xlsx');
 }
 function setSourceMode(){
  const live=$('rpSourceMode').value==='customerstudio';
  $('rpExcelSource').hidden=live;$('rpLiveSource').hidden=!live;
  $('rpSourceHint').textContent=live?'Data diambil langsung dan read-only dari CustomerStudio V95. Excel asli tidak diperlukan.':'Import workbook asli yang memiliki DB LL/Customer Aktif, AREA ASP, TRAFIK, dan bila ada KM BBM.';
 }
 function renderUi(){
  const nav=document.querySelector('.nav'),trafficNav=nav?.querySelector('[data-page="trafficPage"]'),trafficPage=$('trafficPage');
  if(nav&&!nav.querySelector('[data-page="routePlannerPage"]')){
   const b=document.createElement('button');b.type='button';b.dataset.page='routePlannerPage';b.innerHTML='<span class="ico">🧭</span>Route Planner ASP/DA';
   b.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();openPage();document.getElementById('pageTitle').textContent='Route Planner ASP/DA';});
   if(trafficNav)trafficNav.insertAdjacentElement('afterend',b);else nav.appendChild(b);
  }
  if(!document.getElementById('routePlannerPage')){
   const section=document.createElement('section');section.id='routePlannerPage';section.className='page';
   section.innerHTML='<div class="sectiontitle"><div><h2>Route Planner ASP / DA</h2><span class="hint">Optimasi perjalanan harian dengan sumber Excel atau data CustomerStudio V95.</span></div></div>'+
    '<style id="v95RoutePlannerStyle">'+
    '#routePlannerPage .rp-grid{display:grid;grid-template-columns:minmax(280px,350px) minmax(0,1fr);gap:12px;align-items:start}#routePlannerPage .rp-card{background:var(--panel);border:1px solid var(--line);border-radius:11px;padding:13px;margin-bottom:12px;min-width:0}#routePlannerPage .rp-card h3{font-size:13px;margin:0 0 9px}#routePlannerPage label{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--muted);min-width:0}#routePlannerPage input,#routePlannerPage select{width:100%;box-sizing:border-box;min-width:0;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink)}#routePlannerPage button{padding:8px 11px;border-radius:8px;font-size:11px}#routePlannerPage .rp-fields{display:grid;grid-template-columns:1fr 1fr;gap:8px}#routePlannerPage .rp-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}#routePlannerPage .rp-primary{background:var(--blue,#315efb);color:#fff}#routePlannerPage .rp-source-hint{font-size:11px;color:var(--muted);margin-top:6px;line-height:1.45}#routePlannerPage .rp-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}#routePlannerPage .rp-kpi{padding:11px;border:1px solid var(--line);border-radius:9px;background:var(--panel)}#routePlannerPage .rp-kpi small{display:block;color:var(--muted);font-size:10px}#routePlannerPage .rp-kpi b{font-size:19px}#routePlannerPage #rpMap{height:510px;background:#e7eef2;border-radius:9px;z-index:1}#routePlannerPage .rp-tablewrap{max-height:340px;overflow:auto}#routePlannerPage table{width:100%;border-collapse:collapse;font-size:11px}#routePlannerPage th,#routePlannerPage td{padding:7px;border-bottom:1px solid var(--line);text-align:left}#routePlannerPage th{background:var(--head,#f2f5f9);position:sticky;top:0;z-index:2}@media(max-width:950px){#routePlannerPage .rp-grid{grid-template-columns:1fr}#routePlannerPage .rp-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}'+
    '</style><div class="rp-grid"><aside>'+
    '<div class="rp-card"><h3>1. Sumber Data</h3><label>Metode sumber<select id="rpSourceMode"><option value="excel">Import workbook Excel asli</option><option value="customerstudio">Ambil dari CustomerStudio</option></select></label><div id="rpSourceHint" class="rp-source-hint"></div><div id="rpExcelSource" style="margin-top:9px"><label>Workbook Excel<input type="file" id="rpExcelFile" accept=".xlsx,.xls"></label><label style="margin-top:8px">Skenario DB LL<select id="rpExcelScenario"><option value="TOBE">DA/R/P TOBE</option><option value="ASIS">DA/R/P ASIS</option></select></label></div><div id="rpLiveSource" hidden style="margin-top:9px"><div class="rp-fields"><label>Depo<select id="rpLiveDepo"></select></label><label>Simulasi Trafik<select id="rpLivePlan"></select></label><label>Skenario<select id="rpLiveScenario"><option value="TOBE">TOBE</option><option value="ASIS">ASIS</option></select></label></div><div class="rp-actions"><button class="rp-primary" type="button" id="rpLoadCustomerStudio">Ambil Data CustomerStudio</button><button type="button" id="rpRefreshPlans">Muat Simulasi</button></div></div></div>'+
    '<div class="rp-card"><h3>2. Master Koordinat Depo</h3><label>Depo tersimpan<select id="rpDepotSaved"></select></label><div class="rp-fields" style="margin-top:8px"><label>Kode Depo<input id="rpDepotCode" placeholder="2612-CLC"></label><label>Nama Depo<input id="rpDepotName" value="Depo"></label><label>Latitude<input id="rpDepotLat" placeholder="-7.51009"></label><label>Longitude<input id="rpDepotLon" placeholder="109.051955"></label></div><div class="rp-actions"><button type="button" id="rpSaveDepot">Simpan Koordinat Depo</button></div></div>'+
    '<div class="rp-card"><h3>3. Optimasi ASP</h3><div class="rp-fields"><label>ASP<select id="rpAsp" disabled><option>Pilih ASP</option></select></label><label>Hari<select id="rpDay" disabled><option value="ALL">Semua Hari</option>'+DAY.map(d=>'<option value="'+d+'">'+DAY_LABEL[d]+'</option>').join('')+'</select></label><label>Pekan<select id="rpWeek" disabled><option value="ALL">Semua Pekan</option><option value="1-3">Pekan 1–3</option><option value="2-4">Pekan 2–4</option></select></label></div><div class="rp-actions"><button id="rpOptimizeAsp" class="rp-primary" disabled>Optimasi ASP Terpilih</button><button id="rpOptimizeAllAsp" disabled>Optimasi Semua ASP</button></div><div class="rp-source-hint" id="rpAspSummary">Belum ada jadwal.</div></div>'+
    '<div class="rp-card"><h3>4. Optimasi DA</h3><div class="rp-fields"><label>DA<select id="rpDa" disabled><option>Pilih DA</option></select></label><label>Rute<select id="rpDaRoute" disabled><option value="ALL">Semua Rute</option>'+[1,2,3,4,5,6].map(n=>'<option value="'+n+'">Rute '+n+'</option>').join('')+'</select></label><label>Pekan<select id="rpDaWeek" disabled><option value="ALL">Semua Pekan</option><option value="1-3">Pekan 1–3</option><option value="2-4">Pekan 2–4</option></select></label></div><div class="rp-actions"><button id="rpOptimizeDa" class="rp-primary" disabled>Optimasi DA Terpilih</button><button id="rpOptimizeAllDa" disabled>Optimasi Semua DA</button></div></div>'+
    '<div class="rp-card"><div class="rp-actions"><button id="rpExport" disabled>Export Hasil Excel</button><button id="rpReset">Reset Hasil</button></div><div id="rpStatus" class="notice" style="margin-top:9px">Pilih sumber data terlebih dahulu.</div></div></aside>'+
    '<div><div class="rp-kpis"><div class="rp-kpi"><small>Total customer rute</small><b id="rpCustomerCount">0</b></div><div class="rp-kpi"><small>Total customer terjadwal</small><b id="rpScheduleCount">0</b></div><div class="rp-kpi"><small>Total jarak</small><b id="rpTotalKm">— km</b></div><div class="rp-kpi"><small>Estimasi berkendara</small><b id="rpDuration">—</b></div></div>'+
    '<div class="rp-card" style="margin-top:12px"><div class="rp-fields"><label>Pilih hasil optimasi untuk peta<select id="rpMapResultSelect" disabled></select></label><label>Jenis hasil<select id="rpMapType"><option value="ALL">Semua</option><option value="ASP">ASP</option><option value="DA">DA</option></select></label></div><div id="rpMap" style="margin-top:9px"></div></div>'+
    '<div class="rp-card"><div class="rp-actions" style="justify-content:space-between"><h3 style="margin:0">Urutan Kunjungan</h3><span id="rpResultName" class="hint">Belum ada hasil</span></div><div class="rp-tablewrap"><table><thead><tr><th>No.</th><th>Kode</th><th>Nama Toko</th><th>DA</th><th>Rute</th><th>Jarak</th><th>Durasi</th></tr></thead><tbody id="rpVisitBody"><tr><td colspan="7">Belum ada hasil optimasi.</td></tr></tbody></table></div></div></div></div>';
   trafficPage.insertAdjacentElement('afterend',section);
  }
  bind();
 }
 function openPage(){
  if(typeof window.setPage==='function')window.setPage('routePlannerPage');
  const title=$('pageTitle');if(title){title.textContent='Route Planner ASP/DA';if(title.nextElementSibling)title.nextElementSibling.textContent='Optimasi rute DA dan ASP menggunakan data Excel atau CustomerStudio.'}
  if(!state.map)initMap();else setTimeout(()=>state.map.invalidateSize({pan:false}),120);
  if($('rpSourceMode').value==='customerstudio')refreshLiveDepots();
 }
 function initMap(){
  if(!window.L)throw new Error('Leaflet belum siap.');
  state.map=L.map('rpMap').setView([-7.42,109.23],10);
  state.base=L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',{
   subdomains:'abc',maxZoom:20,attribution:'&copy; OpenStreetMap contributors · Style OSM France'
  }).addTo(state.map);
 }
 async function refreshLiveDepots(){
  if(typeof window.v95RoutePlannerListDepots!=='function')throw new Error('Adapter data Trafik CustomerStudio belum termuat. Tutup tab lama lalu refresh.');
  const depots=window.v95RoutePlannerListDepots();const el=$('rpLiveDepo');const old=el.value;
  el.innerHTML=depots.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('');
  if(old&&depots.includes(old))el.value=old;
  else if(depots.includes('2612-CLC'))el.value='2612-CLC';
  await refreshLivePlans();
 }
 async function refreshLivePlans(){
  const depo=$('rpLiveDepo').value;const el=$('rpLivePlan');
  if(!depo){el.innerHTML='<option value="">Pilih depo</option>';return}
  const plans=window.v95RoutePlannerListPlans(depo);
  el.innerHTML=plans.map(p=>'<option value="'+esc(p.id)+'" '+(!p.reference_valid?'disabled':'')+'>'+esc(p.plan_name||'Trafik')+' · '+esc(p.period_label||'')+' · '+(p.reference_valid?'Aktif':'Referensi berubah')+'</option>').join('');
  if(!plans.length)el.innerHTML='<option value="">Belum ada simulasi tersimpan</option>';
  const first=plans.find(p=>p.reference_valid);if(first)el.value=first.id;
 }
 function bind(){
  $('rpSourceMode').addEventListener('change',()=>{setSourceMode();if($('rpSourceMode').value==='customerstudio')refreshLiveDepots().catch(e=>setStatus(e.message,'error'));});
  $('rpExcelFile').addEventListener('change',async e=>{
   const f=e.target.files?.[0];if(!f)return;
   try{setStatus('Membaca workbook Excel…');await importExcel(f);}
   catch(err){setStatus(err.message||String(err),'error');}
  });
  $('rpLoadCustomerStudio').addEventListener('click',async()=>{
   try{
    const depo=$('rpLiveDepo').value,planId=$('rpLivePlan').value,scenario=$('rpLiveScenario').value;
    setStatus('Mengambil DB LL, Area ASP, dan Trafik dari CustomerStudio…');
    const data=await window.v95RoutePlannerGetData({depo,planId,scenario});
    applyLiveData(data);
   }catch(err){setStatus(err.message||String(err),'error');}
  });
  $('rpRefreshPlans').addEventListener('click',()=>refreshLivePlans().catch(e=>setStatus(e.message,'error')));
  $('rpLiveDepo').addEventListener('change',()=>refreshLivePlans().catch(e=>setStatus(e.message,'error')));
  $('rpSaveDepot').addEventListener('click',()=>{try{saveDepot()}catch(e){setStatus(e.message,'error')}});
  $('rpDepotSaved').addEventListener('change',()=>{
   const d=state.depotList[Number($('rpDepotSaved').value)];
   if(d)setDepot(d.code,d.name,d.lat,d.lon);
  });
  ['rpAsp','rpDay','rpWeek'].forEach(id=>$(id).addEventListener('change',updateCounters));
  $('rpOptimizeAsp').addEventListener('click',()=>runOptimization(scheduleFromAsp()).catch(e=>setStatus(e.message,'error')));
  $('rpOptimizeAllAsp').addEventListener('click',()=>runOptimization(scheduleForAllAsp()).catch(e=>setStatus(e.message,'error')));
  $('rpOptimizeDa').addEventListener('click',()=>runOptimization(makeDaTasks().filter(x=>x.da===$('rpDa').value)).catch(e=>setStatus(e.message,'error')));
  $('rpOptimizeAllDa').addEventListener('click',()=>runOptimization(makeDaTasks()).catch(e=>setStatus(e.message,'error')));
  $('rpDa').addEventListener('change',()=>{const d=$('rpDa').value;});
  $('rpMapResultSelect').addEventListener('change',()=>{const r=state.allResults[Number($('rpMapResultSelect').value)];if(r)renderResult(r)});
  $('rpMapType').addEventListener('change',()=>{
   const type=$('rpMapType').value;
   const results=state.allResults.filter(r=>type==='ALL'||r.type===type);
   $('rpMapResultSelect').innerHTML=results.map(r=>'<option value="'+state.allResults.indexOf(r)+'">'+esc(taskLabel(r))+'</option>').join('');
   if(results.length)renderResult(results[0]);
  });
  $('rpExport').addEventListener('click',()=>{try{exportResults();setStatus('File Excel hasil optimasi berhasil dibuat.','ok')}catch(e){setStatus(e.message,'error')}});
  $('rpReset').addEventListener('click',()=>{
   state.allResults=[];state.skipped=[];clearMap();$('rpVisitBody').innerHTML='<tr><td colspan="7">Belum ada hasil optimasi.</td></tr>';
   $('rpMapResultSelect').innerHTML='';$('rpMapResultSelect').disabled=true;$('rpExport').disabled=true;
   $('rpTotalKm').textContent='— km';$('rpDuration').textContent='—';$('rpResultName').textContent='Belum ada hasil';
   setStatus('Hasil optimasi dibersihkan. Sumber data tetap dipilih.');
  });
 }
 function finishInit(){
  renderUi();setSourceMode();loadDepots();
  const original=window.setPage;
  if(typeof original==='function'&&!original.__routePlannerWrapped){
   const wrapped=function(p){const r=original.apply(this,arguments);if(p==='routePlannerPage'){const title=$('pageTitle');if(title)title.textContent='Route Planner ASP/DA';setTimeout(()=>{if(!state.map)initMap();else state.map.invalidateSize({pan:false});},120);}return r;};
   wrapped.__routePlannerWrapped=true;window.setPage=wrapped;
  }
  const card=$('routePlannerPage');
  if(card&&typeof window.setPage==='function'&&card.classList.contains('active'))openPage();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',finishInit,{once:true});else finishInit();
})();
