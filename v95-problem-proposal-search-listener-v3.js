/* CustomerStudio V95 — dedicated V3 Problem Proposal search event bootstrap.
   Rebinds on every evaluation and replaces stale handlers rather than trusting
   a flag that may have been set by an earlier, incomplete installer. */
(function(root){
  'use strict';
  const INPUT_ID='v95ProblemSearch';
  const INFO_ID='v95ProblemSearchInfo';
  const RESULTS_ID='v95ProblemSearchResults';
  const REGISTRY_KEY='CDS_V95ProblemProposalSearchListenersV3';

  const previous=root[REGISTRY_KEY];
  if(previous){
    try{document.removeEventListener('input',previous.input,true);}catch(_){}
    try{document.removeEventListener('keyup',previous.keyup,true);}catch(_){}
    try{document.removeEventListener('change',previous.change,true);}catch(_){}
    try{document.removeEventListener('click',previous.click,true);}catch(_){}
    try{clearTimeout(previous.timer);}catch(_){}
  }

  let timer=null;
  let lastValue=null;
  let sequence=0;

  function el(id){return document.getElementById(id);}
  function showStatus(message,isError){
    const node=el(INFO_ID);
    if(node){
      node.textContent=message||'';
      node.style.color=isError?'var(--danger,#b42318)':'var(--muted)';
    }
  }
  function getSearchInput(target){
    if(!target)return null;
    if(target.id===INPUT_ID)return target;
    if(typeof target.closest==='function')return target.closest('#'+INPUT_ID);
    return null;
  }
  function queueSearch(target){
    const input=getSearchInput(target);
    if(!input)return;
    const query=String(input.value||'').trim();
    const request=++sequence;
    if(timer!==null)clearTimeout(timer);
    if(query.length<2){
      lastValue=query;
      const host=el(RESULTS_ID);if(host)host.innerHTML='';
      showStatus('Masukkan minimal 2 karakter untuk mencari customer.',false);
      return;
    }
    if(query===lastValue&&el(INFO_ID)?.dataset.v95SearchState==='complete')return;
    lastValue=query;
    const status=el(INFO_ID);
    if(status)status.dataset.v95SearchState='loading';
    showStatus('Mencari customer dan riwayat usulan…',false);
    timer=setTimeout(async function(){
      if(request!==sequence)return;
      const search=root.CDS_V95ProblemProposalSearchV3;
      if(typeof search!=='function'){
        showStatus('Modul pencarian customer belum siap. Muat ulang halaman setelah CustomerStudio selesai dibuka.',true);
        return;
      }
      try{
        await search(query);
        if(request!==sequence)return;
        const current=el(INFO_ID);
        if(current)current.dataset.v95SearchState='complete';
      }catch(error){
        if(request!==sequence)return;
        const host=el(RESULTS_ID);if(host)host.innerHTML='';
        showStatus('Pencarian customer gagal: '+(error?.message||String(error)),true);
      }
    },140);
  }

  const onInput=function(event){queueSearch(event.target);};
  const onKeyup=function(event){
    const input=getSearchInput(event.target);
    if(!input)return;
    // Fallback for embedded WebViews that do not consistently emit input.
    if(String(input.value||'').trim()!==lastValue)queueSearch(input);
  };
  const onChange=function(event){
    const input=getSearchInput(event.target);
    if(input)queueSearch(input);
  };
  const onClick=function(event){
    const target=event.target;
    const button=target&&typeof target.closest==='function'
      ?target.closest('[data-v95-problem-customer]'):null;
    if(!button)return;
    event.preventDefault();
    const select=root.CDS_V95ProblemProposalSelectV3;
    if(typeof select!=='function'){
      showStatus('Modul pemilihan customer belum siap. Muat ulang halaman.',true);
      return;
    }
    Promise.resolve(select(button.dataset.v95ProblemCustomer)).catch(error=>{
      showStatus('Gagal membuka riwayat customer: '+(error?.message||String(error)),true);
    });
  };

  document.addEventListener('input',onInput,true);
  document.addEventListener('keyup',onKeyup,true);
  document.addEventListener('change',onChange,true);
  document.addEventListener('click',onClick,true);

  root[REGISTRY_KEY]={input:onInput,keyup:onKeyup,change:onChange,click:onClick,timer:null};
  root.CDS_V95ProblemProposalSearchListenerReadyV3=true;
})(window);
