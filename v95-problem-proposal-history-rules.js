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
  function isNoPotentialCategory(value){
    const reason=String(value||'').trim().toLowerCase();
    return reason==='tidak potensi'||reason==='tidak potensi satu divisi';
  }
  function prepareCustomerCategoryChoice(history,incomingCategory,additionalDaCodes,choice){
    const records=Array.isArray(history)?history.slice():[];
    records.sort((a,b)=>{
      const at=a&&a.created_at?Date.parse(a.created_at):NaN;
      const bt=b&&b.created_at?Date.parse(b.created_at):NaN;
      if(Number.isFinite(at)&&Number.isFinite(bt))return at-bt;
      if(Number.isFinite(at))return -1;
      if(Number.isFinite(bt))return 1;
      return 0;
    });
    const first=records.find(record=>String(record&&record.problem_reason||'').trim());
    const firstCategory=first?String(first.problem_reason).trim():'';
    const incoming=String(incomingCategory||'').trim();
    const noPotentialEquivalent=isNoPotentialCategory(firstCategory)&&isNoPotentialCategory(incoming);
    const conflict=!!firstCategory&&!!incoming&&firstCategory!==incoming&&!noPotentialEquivalent;
    const requiresChoice=conflict&&choice!=='first'&&choice!=='new';
    const selectedCategory=conflict
      ?(choice==='first'?firstCategory:choice==='new'?incoming:'')
      :(firstCategory||incoming);
    const codes=new Set();
    records.forEach(record=>{
      const code=normalizeDaCode(record&&record.proposed_da_code);
      if(code)codes.add(code);
    });
    (Array.isArray(additionalDaCodes)?additionalDaCodes:[additionalDaCodes]).forEach(value=>{
      const code=normalizeDaCode(value);
      if(code)codes.add(code);
    });
    let category=selectedCategory;
    if(isNoPotentialCategory(category)){
      category=codes.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';
    }
    return {
      firstCategory,
      incomingCategory:incoming,
      conflict,
      requiresChoice,
      choice:conflict?choice:'',
      selectedCategory,
      category,
      daCount:codes.size,
      locked:false,
      source:conflict?(choice==='first'?'first':choice==='new'?'new':'choice-required'):(firstCategory?'history':'incoming')
    };
  }
  function resolveCustomerCategory(history,incomingCategory,additionalDaCodes){
    const records=Array.isArray(history)?history.slice():[];
    records.sort((a,b)=>{
      const at=a&&a.created_at?Date.parse(a.created_at):NaN;
      const bt=b&&b.created_at?Date.parse(b.created_at):NaN;
      if(Number.isFinite(at)&&Number.isFinite(bt))return at-bt;
      if(Number.isFinite(at))return -1;
      if(Number.isFinite(bt))return 1;
      return 0;
    });
    const first=records.find(record=>String(record&&record.problem_reason||'').trim());
    const existingCategory=first?String(first.problem_reason).trim():'';
    let category=existingCategory||String(incomingCategory||'').trim();
    const codes=new Set();
    records.forEach(record=>{
      const code=normalizeDaCode(record&&record.proposed_da_code);
      if(code)codes.add(code);
    });
    (Array.isArray(additionalDaCodes)?additionalDaCodes:[additionalDaCodes]).forEach(value=>{
      const code=normalizeDaCode(value);
      if(code)codes.add(code);
    });
    if(isNoPotentialCategory(category)){
      category=codes.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';
    }
    return {
      category,
      existingCategory,
      locked:!!existingCategory,
      daCount:codes.size,
      source:existingCategory?'history':'incoming'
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
  return Object.freeze({normalizeDaCode,findDuplicate,syntheticCustomer,previousDaCodes,isNoPotentialCategory,prepareCustomerCategoryChoice,resolveCustomerCategory});
});
