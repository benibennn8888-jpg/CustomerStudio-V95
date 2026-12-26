/* Route Planner NUK output rules.
   Customer pekan 1-2-3-4 / 1-4 / ALL must be written to all four NUK columns. */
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
  function columnsForWeek(value){
    const week=normalizeWeek(value);
    if(['1-3','1,3','1/3'].includes(week))return [4,6];
    if(['2-4','2,4','2/4'].includes(week))return [5,7];
    if(['1-2-3-4','1,2,3,4','1/2/3/4','1-4','ALL','SEMUA'].includes(week))return [4,5,6,7];
    return [];
  }
  return Object.freeze({normalizeWeek,columnsForWeek});
});
