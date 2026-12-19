/* CustomerStudio V95 — PR #182: restore Input Survey additional-tools launchers.
   Uses delegated click handling so the launchers work on desktop and Android/mobile,
   including when the page content is re-rendered. */
(function installV95InputSurveyToolsLauncher(){
  'use strict';
  if(window.__v95InputSurveyToolsLauncherV2)return;
  window.__v95InputSurveyToolsLauncherV2=true;

  const byId=id=>document.getElementById(id);
  let activeTool=null;

  function setExpanded(id,expanded){
    document.querySelectorAll('[data-v95-open-tool]').forEach(button=>{
      button.setAttribute('aria-expanded',
        button.dataset.v95OpenTool===id&&expanded?'true':'false');
    });
  }

  function closeTool(id){
    const panel=id?byId(id):activeTool;
    if(!panel)return;
    panel.classList.remove('v95-tool-popup-open');
    panel.setAttribute('aria-hidden','true');
    setExpanded(panel.id,false);
    if(activeTool===panel)activeTool=null;

    const backdrop=byId('v95InputSurveyToolsBackdrop');
    if(!activeTool){
      if(backdrop)backdrop.hidden=true;
      document.body.classList.remove('v95-tools-modal-open');
    }
  }

  function openTool(id){
    const panel=byId(id);
    if(!panel){
      console.error('Input Survey: panel tools tidak ditemukan:',id);
      return;
    }
    if(activeTool&&activeTool!==panel)closeTool(activeTool.id);
    activeTool=panel;
    panel.classList.add('v95-tool-popup-open');
    panel.setAttribute('aria-hidden','false');

    const backdrop=byId('v95InputSurveyToolsBackdrop');
    if(backdrop)backdrop.hidden=false;
    document.body.classList.add('v95-tools-modal-open');
    setExpanded(id,true);

    const search=panel.querySelector('input[type="search"]');
    const focusTarget=search||panel.querySelector('button:not([data-v95-close-tool])');
    if(focusTarget){
      requestAnimationFrame(()=>{
        try{focusTarget.focus({preventScroll:true});}
        catch(_){focusTarget.focus();}
      });
    }
  }

  document.addEventListener('click',event=>{
    const openButton=event.target.closest?.('[data-v95-open-tool]');
    if(openButton){
      event.preventDefault();
      openTool(openButton.dataset.v95OpenTool);
      return;
    }

    const closeButton=event.target.closest?.('[data-v95-close-tool]');
    if(closeButton){
      event.preventDefault();
      closeTool(closeButton.dataset.v95CloseTool);
      return;
    }

    if(event.target?.id==='v95InputSurveyToolsBackdrop')closeTool();
  });

  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&activeTool)closeTool();
  });
})();