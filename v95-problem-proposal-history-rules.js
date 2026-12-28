/* Pure rules for Survey Problem Proposal history and duplicate prevention. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.CDS_V95_PROBLEM_PROPOSAL_HISTORY_RULES=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function normalizeDaCode(value){
    return String(value??'').trim().toUpperCase().replace(/\s+/g,'');
  }
  function findDuplicate(history,daCode){
    const wanted=normalizeDaCode(daCode);
    if(!wanted)return null;
    return (history||[]).find(record=>normalizeDaCode(record.proposed_da_code)===wanted)||null;
  }
  function syntheticCustomer(code,history){
    const latest=(history||[])[0]||{};
    return {
      customer_code:String(code||latest.customer_code||'').trim(),
      customer_label:String(latest.customer_label||code||'').trim(),
      status_customer:'Pernah diusulkan',
      kecamatan:'',
      kelurahan:'',
      alamat:''
    };
  }
  function previousDaCodes(history){
    const seen=new Set(),result=[];
    for(const record of history||[]){
      const code=String(record.proposed_da_code||'').trim();
      const key=normalizeDaCode(code);
      if(key&&!seen.has(key)){seen.add(key);result.push(code);}
    }
    return result;
  }
  return Object.freeze({normalizeDaCode,findDuplicate,syntheticCustomer,previousDaCodes});
});
