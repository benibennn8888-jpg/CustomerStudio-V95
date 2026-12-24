/* Pure date/route rule for Pindah Rute PR export naming.
   Anchor follows the approved operating cycle: 27 Oct 2026 = Rute 2, Pekan 1-3.
   The pekan changes only when the 7-day route cycle returns to Rute 1. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.CDS_V95_MOVE_ROUTE_EXPORT_RULES=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const DAY_MS=86400000;
  const ANCHOR_DATE_UTC=Date.UTC(2026,9,27);
  const ANCHOR_ROUTE_INDEX=1; // zero-based: Rute 2
  function parseISODate(value){
    const match=String(value||'').trim().match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
    if(!match)return null;
    const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
    const time=Date.UTC(year,month-1,day);
    const check=new Date(time);
    return check.getUTCFullYear()===year&&check.getUTCMonth()===month-1&&check.getUTCDate()===day?time:null;
  }
  function deriveRouteWeek(date){
    const timestamp=parseISODate(date);
    if(timestamp===null)return null;
    const delta=Math.round((timestamp-ANCHOR_DATE_UTC)/DAY_MS);
    const routeIndex=ANCHOR_ROUTE_INDEX+delta;
    const route=((routeIndex%7)+7)%7+1;
    const weekCycle=Math.floor(routeIndex/7);
    const week=((weekCycle%2)+2)%2===0?'1-3':'2-4';
    return {route,week,weekCycle};
  }
  function normalizeRoute(value){
    const normalized=String(value??'').trim().toUpperCase().replace(/^R(?:UTE)?\\s*/,'').replace(/\\s+/g,'');
    return /^\\d+$/.test(normalized)?String(Number(normalized)):'';
  }
  function normalizeWeek(value){
    const normalized=String(value??'').trim().toUpperCase()
      .replace(/^PEKAN\\s*/,'').replace(/^P\\s*/,'').replace(/[–—]/g,'-').replace(/\\s+/g,'');
    if(['1,3','1/3','1-3'].includes(normalized))return '1-3';
    if(['2,4','2/4','2-4'].includes(normalized))return '2-4';
    if(['1-2-3-4','1-4','1234','ALL'].includes(normalized))return 'ALL';
    return normalized;
  }
  function isPahPR(record,date){
    const detail=record?.detail||{};
    if(String(detail.proses||'').trim().toUpperCase()!=='PR')return false;
    const today=deriveRouteWeek(date);
    if(!today)return false;
    return normalizeRoute(detail.asis_route)===String(today.route)&&
      normalizeWeek(detail.asis_week)===today.week;
  }
  function splitPahPRRows(records,date){
    const pah=[],regular=[];
    for(const record of records||[])(isPahPR(record,date)?pah:regular).push(record);
    return {pah,regular,routeWeek:deriveRouteWeek(date)};
  }
  return Object.freeze({deriveRouteWeek,normalizeRoute,normalizeWeek,isPahPR,splitPahPRRows});
});
