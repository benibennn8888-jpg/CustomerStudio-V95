/* Compact Route Planner WhatsApp target notation.
   r6m1 and r6p1 both mean Route 6, Week 1-3.
   r6m2 and r6p2 both mean Route 6, Week 2-4. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.CDS_V95_MOVEROUTE_COMPACT_TARGET=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function parseCompactTarget(value){
    const text=String(value??'');
    const match=text.match(/\b(?:rute|route|rt|r)\s*([1-7])\s*(?:m|p)\s*([12])\b/i);
    if(!match)return null;
    return Object.freeze({
      route:match[1],
      week:match[2]==='1'?'1-3':'2-4',
      notation:match[0].replace(/\s+/g,'').toLowerCase()
    });
  }
  return Object.freeze({parseCompactTarget});
});
