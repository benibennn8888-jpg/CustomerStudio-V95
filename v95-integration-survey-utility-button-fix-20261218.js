/* CustomerStudio V95 — PR #167: robust Survey Langganan utility modal launchers. */
(function installV95SurveyUtilityLauncherFix(){
  'use strict';
  if(window.__v95SurveyUtilityLauncherFixV1)return;
  window.__v95SurveyUtilityLauncherFixV1=true;

  const $=id=>document.getElementById(id);
  const page=()=> $('surveyLangganan');
  function closeAll(){
    document.querySelectorAll('#surveyLangganan .v95-survey-utility-panel').forEach(panel=>{
      panel.classList.remove('is-open');
      panel.setAttribute('aria-hidden','true');
      panel.style.removeProperty('display');
    });
    const backdrop=$('v95SurveyUtilityBackdrop');
    if(backdrop){
      backdrop.classList.remove('is-open');
      backdrop.setAttribute('aria-hidden','true');
      backdrop.style.removeProperty('display');
    }
  }
  function open(id,trigger){
    const root=page(),panel=$(id),backdrop=$('v95SurveyUtilityBackdrop');
    if(!root||!panel||!root.contains(panel)){
      console.error('Survey Langganan: panel utility tidak ditemukan:',id);
      if(typeof window.toast==='function')window.toast('Panel Survey Langganan tidak ditemukan. Muat ulang aplikasi.');
      return false;
    }
    closeAll();
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden','false');
    panel.style.setProperty('display','block','important');
    panel.style.setProperty('visibility','visible','important');
    if(backdrop){
      backdrop.classList.add('is-open');
      backdrop.setAttribute('aria-hidden','false');
      backdrop.style.setProperty('display','block','important');
    }
    document.body.classList.add('v95-survey-utility-modal-open');
    const closeButton=panel.querySelector('[data-v95-survey-utility-close]');
    if(closeButton)closeButton.focus({preventScroll:true});
    else panel.scrollTop=0;
    // The Problem Proposal archive must refresh every time it is opened.
    // Previously the modal stayed on its initial "Klik Muat Rekap" message,
    // which looked like saved proposals had disappeared until users knew to
    // press the separate load button.
    if(id==='v95ProblemProposalRekapPanel'){
      const status=$('v95ProblemRekapStatus');
      if(status)status.textContent='Panel dibuka · mengambil rekap usulan tersimpan dari database cloud…';
      setTimeout(()=>{
        if(!panel.classList.contains('is-open'))return;
        if(typeof window.v95LoadProblemProposalRekap==='function'){
          Promise.resolve(window.v95LoadProblemProposalRekap()).catch(error=>{
            if(status)status.textContent='Rekap tidak dapat dimuat: '+(error?.message||error);
          });
        }else if(status){
          status.textContent='Modul rekap belum siap. Tutup panel, lalu buka kembali setelah aplikasi selesai dimuat.';
        }
      },0);
    }
    return true;
  }
  function handleClick(event){
    const target=event.target instanceof Element?event.target:null;
    if(!target)return;
    const opener=target.closest('[data-v95-survey-utility-open]');
    if(opener){
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      open(opener.getAttribute('data-v95-survey-utility-open'),opener);
      return;
    }
    if(target.closest('[data-v95-survey-utility-close]')){
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      closeAll();
      document.body.classList.remove('v95-survey-utility-modal-open');
      return;
    }
    if(target===$('v95SurveyUtilityBackdrop')){
      closeAll();
      document.body.classList.remove('v95-survey-utility-modal-open');
    }
  }
  function bind(){
    if(!page())return;
    // Capture phase ensures launchers still work if another module replaces
    // or stops bubbling listeners on the Survey Langganan page.
    document.addEventListener('click',handleClick,true);
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&document.querySelector('#surveyLangganan .v95-survey-utility-panel.is-open')){
        closeAll();
        document.body.classList.remove('v95-survey-utility-modal-open');
      }
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
  else bind();
})();