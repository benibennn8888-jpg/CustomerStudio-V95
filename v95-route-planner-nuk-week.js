/* Route Planner NUK output rules.
   Pekan 1-2-3-4 is expanded into two independent visits: 1-3 and 2-4. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.CDS_V95_ROUTE_PLANNER_NUK_RULES=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function normalizeWeek(value){
    return String(value??'').trim().toUpperCase()
      .replace(/[–—−]/g,'-')
      .replace(/^PEKAN\s*/,'')
      .replace(/^P\s*/,'')
      .replace(/\s+/g,'');
  }
  function expandWeekGroups(value){
    const week=normalizeWeek(value);
    if(['1-2-3-4','1,2,3,4','1/2/3/4','1-4','ALL','SEMUA'].includes(week))return ['1-3','2-4'];
    return slotsForWeek(week).length?[week]:[];
  }
  function slotsForWeek(value){
    const week=normalizeWeek(value);
    if(['1-3','1,3','1/3'].includes(week))return [0,2];
    if(['2-4','2,4','2/4'].includes(week))return [1,3];
    // All-week records must be expanded before visit numbers are assigned.
    if(['1-2-3-4','1,2,3,4','1/2/3/4','1-4','ALL','SEMUA'].includes(week))return [];
    return [];
  }
  function columnsForWeek(value){
    return slotsForWeek(value).map(slot=>slot+4);
  }
  function applyVisitNumber(nukValues,week,visitNumber){
    if(!Array.isArray(nukValues)||nukValues.length!==4)throw new TypeError('NUK harus berupa array empat kolom.');
    for(const slot of slotsForWeek(week))nukValues[slot]=String(visitNumber);
    return nukValues;
  }
  return Object.freeze({normalizeWeek,expandWeekGroups,slotsForWeek,columnsForWeek,applyVisitNumber});
});
