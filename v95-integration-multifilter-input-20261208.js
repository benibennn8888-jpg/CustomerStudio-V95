/* CustomerStudio V95 — editable route/week inputs + Excel-style multi-select filters.
   This add-on deliberately leaves data-entry and process selectors single-choice. */
(function v95InstallMultiFilterInput(){
  'use strict';
  if (window.__v95MultiFilterInputInstalled) return;
  window.__v95MultiFilterInputInstalled = true;

  const FILTER_IDS = [
    'rrDepo','rrDiv','rrTeam','rrDA',
    'fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus',
    'salesDepo','salesDiv','salesDA','salesStatus','coverDepo',
    'mapDepo','mapDiv','mapKec','mapStatus','mapDA','mapHp','mapMinggu',
    'mvHistorySite',
    'mmDepo','mmDiv','mmDA','mmHp','mmMinggu',
    'lpdFilterDepo','lpdFilterDA','lpdFilterDiv','lpdFilterDAAsal',
    'pwAreaDivFilter','pwAreaExportDepo',
    'pwFilterDepo','pwFilterDA','pwFilterLPD','pwFilterProses','pwFilterIdentifikasi','pwFilterFinalAcc','pwFilterKeputusan',
    'pwReviewFilter','pwRekapDepo','pwRekapDiv','pwRekapTeam','pwJtbDepo','pwRangeDepo','pwRangeDiv',
    'v95FieldFilterDepo','v95FieldFilterKecamatan','v95FieldFilterKelurahan','v95FieldSurveyStatusFilter',
    // Created only when the Sales Customer detail dialog is opened.
    'sdKec','sdDiv','sdHp'
  ];
  const PREFIX = '__V95_MULTI_FILTER__';
  const state = new Map();
  const controls = new Map();
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const $ = id => document.getElementById(id);

  // Compact Excel-like control; native select remains in the DOM for V95 handlers.
  if (!document.getElementById('v95-multi-filter-style')) {
    const style = document.createElement('style');
    style.id = 'v95-multi-filter-style';
    style.textContent = `
      select.v95-multi-native{position:absolute!important;width:1px!important;height:1px!important;min-height:1px!important;opacity:0!important;pointer-events:none!important;clip:rect(0 0 0 0)!important;clip-path:inset(50%)!important;overflow:hidden!important;padding:0!important;margin:0!important;border:0!important}
      .v95-multi-filter{position:relative;display:flex;flex:1 1 150px;min-width:145px;max-width:100%;font-size:12px}
      .v95-multi-trigger{display:flex!important;align-items:center;gap:4px;width:100%;min-width:0;min-height:32px;height:32px;padding:5px 7px!important;border:1px solid var(--line,#d7deea)!important;border-radius:8px!important;background:var(--panel,#fff)!important;color:var(--ink,#1f2937)!important;text-align:left!important;font-size:12px!important;font-weight:500!important;box-shadow:none!important;cursor:pointer}
      .v95-multi-trigger-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;font-size:11px;letter-spacing:-.08px}
      .v95-multi-counter[hidden]{display:none!important}
      .v95-multi-counter{flex:none;color:var(--muted,#667085);font-size:10px;white-space:nowrap}
      .v95-multi-chevron{flex:none;color:var(--muted,#667085);font-size:12px}
      .v95-multi-trigger.has-selection{border-color:var(--primary,#315efb)!important;background:var(--soft,#f4f7ff)!important}
      .v95-multi-menu{position:absolute;z-index:15000;top:calc(100% + 5px);left:0;width:min(340px,calc(100vw - 28px));min-width:min(260px,calc(100vw - 28px));max-height:min(390px,68vh);display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--line,#d7deea);border-radius:11px;background:var(--panel,#fff);color:var(--ink,#1f2937);box-shadow:0 14px 36px rgba(15,23,42,.2)}
      .v95-multi-menu[hidden]{display:none!important}
      /* Open menus are portalled to BODY so sticky/overflow/transform ancestors
         cannot clip them or paint them underneath tables and mobile navigation. */
      .v95-multi-menu.v95-multi-menu-portal{position:fixed!important;z-index:2147483000!important;left:var(--v95-filter-left,10px)!important;right:auto!important;top:var(--v95-filter-top,10px)!important;bottom:auto!important;width:var(--v95-filter-width,340px)!important;min-width:0!important;max-width:calc(100vw - 20px)!important;max-height:var(--v95-filter-max-height,390px)!important;overflow-y:auto!important;overscroll-behavior:contain;isolation:isolate;}
      .v95-multi-menu[data-align=right]{left:auto;right:0}
      .v95-multi-search input{width:100%;min-height:36px;padding:7px 9px;border:1px solid var(--line,#d7deea);border-radius:7px;background:var(--bg,#fff);color:var(--ink,#1f2937);font-size:12px}
      .v95-multi-actions{display:flex;gap:7px}
      .v95-multi-actions button,.v95-multi-footer button{min-height:30px;padding:6px 9px;border:1px solid var(--line,#d7deea);border-radius:7px;background:var(--soft,#f4f6fa);color:var(--ink,#1f2937);font-size:11px;font-weight:600}
      .v95-multi-list{display:flex;flex-direction:column;gap:2px;overflow:auto;overscroll-behavior:contain;min-height:38px;max-height:230px;padding:2px}
      .v95-multi-option{display:flex;align-items:center;gap:8px;min-height:32px;padding:5px 7px;border-radius:6px;cursor:pointer;font-size:12px;line-height:1.25}
      .v95-multi-option:hover{background:var(--soft,#f4f6fa)}
      .v95-multi-option input{width:16px;height:16px;flex:none;accent-color:var(--primary,#315efb)}
      .v95-multi-option span{min-width:0;overflow-wrap:anywhere}
      .v95-multi-empty{padding:12px;text-align:center;color:var(--muted,#667085);font-size:11px}
      .v95-multi-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:7px;border-top:1px solid var(--line,#e5e7eb);color:var(--muted,#667085);font-size:10px}
      .v95-multi-footer button{background:var(--primary,#315efb);border-color:var(--primary,#315efb);color:#fff}
      @media(max-width:650px){.v95-multi-menu{position:fixed;left:10px!important;right:10px!important;top:auto;bottom:12px;width:auto;min-width:0;max-height:min(62vh,460px)}.v95-multi-list{max-height:calc(62vh - 155px)}.v95-multi-trigger{min-height:32px;height:32px}}
      .v95-field-survey-page .v95-multi-filter{min-height:32px;height:32px;max-height:32px;flex:1 1 auto;width:100%;align-self:start;}
      .v95-field-filter-grid .v95-multi-filter{min-height:32px;height:32px;max-height:32px;}
      .v95-field-survey-page .v95-multi-trigger{min-height:32px!important;height:32px!important;padding:5px 8px!important;font-size:11px!important;}
      .v95-field-survey-page .v95-multi-counter{font-size:9px!important;}
      .v95-field-survey-page .v95-multi-option{min-height:29px;font-size:11px;}
    `;
    document.head.appendChild(style);
  }

  function isMarker(value){ return typeof value === 'string' && value.startsWith(PREFIX); }
  function decodeMarker(value){
    if(!isMarker(value)) return null;
    try { const parsed=JSON.parse(value.slice(PREFIX.length)); return Array.isArray(parsed)?parsed.map(String):[]; }
    catch(_){ return []; }
  }
  function encodeMarker(values){ return values.length ? PREFIX + JSON.stringify(values) : ''; }
  function optionsFor(select){
    return [...(select?.options||[])].filter(o=>String(o.value??'')!=='');
  }
  function valuesForSelect(select){
    if(!select) return [];
    const current=state.get(select.id);
    if(Array.isArray(current)) return current.slice();
    if(nativeValue){
      const v=nativeValue.get.call(select);
      return v ? [String(v)] : [];
    }
    return [];
  }
  function setValues(select, values, dispatch=false){
    if(!select) return;
    const valid = new Set(optionsFor(select).map(o=>String(o.value)));
    const clean=[...new Set((values||[]).map(v=>String(v??'').trim()).filter(v=>v && valid.has(v)))];
    state.set(select.id, clean);
    // The native select is retained for compatibility with existing V95 code and events.
    select.multiple=true;
    for(const option of [...select.options]) option.selected = option.value ? clean.includes(String(option.value)) : clean.length===0;
    refreshControl(select);
    if(dispatch) select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function getValues(id){
    const el=typeof id==='string'?$(id):id;
    return valuesForSelect(el);
  }
  window.v95MultiFilterValues = getValues;
  window.v95SetMultiFilterValues = (id,values,dispatch=false)=>setValues($(id),values,dispatch);
  window.v95MultiFilterMarker = values=>encodeMarker(values||[]);

  function makeSafeId(id){ return String(id).replace(/[^a-z0-9_-]/gi,'_'); }
  function placeholderFor(select){
    const empty=[...select.options].find(o=>String(o.value??'')==='');
    return empty?.textContent?.trim() || 'Semua pilihan';
  }
  function selectedLabels(select){
    const picked=new Set(getValues(select));
    return optionsFor(select).filter(o=>picked.has(String(o.value))).map(o=>o.textContent.trim());
  }
  function refreshControl(select){
    const ui=controls.get(select.id); if(!ui) return;
    const labels=selectedLabels(select), total=optionsFor(select).length;
    const displayText = !labels.length ? placeholderFor(select)
      : labels.length===1 ? labels[0] : `${labels.length.toLocaleString('id-ID')} pilihan dipilih`;
    ui.buttonText.textContent = displayText;
    ui.counter.textContent = labels.length ? `${labels.length}/${total}` : '';
    ui.counter.hidden = labels.length===0;
    ui.button.title = displayText;
    ui.button.setAttribute('aria-label',`${select.labels?.[0]?.textContent?.trim()||select.id}: ${displayText}`);
    ui.button.classList.toggle('has-selection',labels.length>0);
    if(!ui.menu.hidden) renderOptions(select);
  }
  function renderOptions(select){
    const ui=controls.get(select.id); if(!ui) return;
    const query=ui.search.value.trim().toLocaleLowerCase('id-ID');
    const selected=new Set(getValues(select));
    const opts=optionsFor(select).filter(o=>!query || o.textContent.toLocaleLowerCase('id-ID').includes(query) || String(o.value).toLocaleLowerCase('id-ID').includes(query));
    ui.list.innerHTML=opts.map(o=>{
      const v=String(o.value), checked=selected.has(v);
      return `<label class="v95-multi-option"><input type="checkbox" data-v95-multi-option="${escapeHtml(v)}" ${checked?'checked':''}><span>${escapeHtml(o.textContent.trim())}</span></label>`;
    }).join('') || '<div class="v95-multi-empty">Tidak ada pilihan yang cocok.</div>';
    ui.list.querySelectorAll('[data-v95-multi-option]').forEach(input=>{
      input.addEventListener('change',()=>{
        const v=input.getAttribute('data-v95-multi-option');
        const next=getValues(select);
        let updated=input.checked ? [...next,v] : next.filter(x=>x!==v);
        // Input Survey has an explicit 'all' option; treat it as a shortcut,
        // not as a value that can mask a narrower status selection.
        if(select.id==='v95FieldSurveyStatusFilter'){
          if(v==='all'&&input.checked)updated=['all'];
          else if(v!=='all'&&input.checked)updated=[...next.filter(x=>x!=='all'),v];
        }
        setValues(select,updated,true);
      });
    });
  }
  function escapeHtml(value){
    return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function restoreMenuToFilter(ui){
    if(!ui)return;
    if(ui.menu.parentElement===document.body){
      ui.wrap.appendChild(ui.menu);
    }
    ui.menu.classList.remove('v95-multi-menu-portal');
    ui.menu.style.removeProperty('--v95-filter-left');
    ui.menu.style.removeProperty('--v95-filter-top');
    ui.menu.style.removeProperty('--v95-filter-width');
    ui.menu.style.removeProperty('--v95-filter-max-height');
  }
  function positionPortalMenu(button,menu){
    if(!button||!menu)return;
    const rect=button.getBoundingClientRect();
    const vw=Math.max(320,document.documentElement.clientWidth||window.innerWidth||320);
    const vh=Math.max(320,window.innerHeight||document.documentElement.clientHeight||320);
    const margin=10;
    let left=margin,top=margin,width=Math.min(340,vw-margin*2),maxHeight=Math.min(390,vh-margin*2);
    if(vw<=650){
      // On phones use a readable bottom sheet. This avoids menus being hidden
      // behind the sticky navigation or clipped by horizontally scrolling panels.
      width=vw-margin*2;
      maxHeight=Math.min(460,Math.round(vh*.62));
      left=margin;
      top=Math.max(margin,vh-maxHeight-margin);
    }else{
      left=Math.max(margin,Math.min(rect.left,vw-width-margin));
      const below=Math.max(0,vh-rect.bottom-margin);
      const above=Math.max(0,rect.top-margin);
      const preferred=Math.min(390,Math.max(230,menu.scrollHeight||300));
      if(below>=Math.min(preferred,190)||below>=above){
        top=Math.min(vh-margin-120,rect.bottom+5);
        maxHeight=Math.max(120,Math.min(390,vh-top-margin));
      }else{
        maxHeight=Math.max(120,Math.min(390,above));
        top=Math.max(margin,rect.top-maxHeight-5);
      }
    }
    menu.classList.add('v95-multi-menu-portal');
    menu.style.setProperty('--v95-filter-left',`${Math.round(left)}px`);
    menu.style.setProperty('--v95-filter-top',`${Math.round(top)}px`);
    menu.style.setProperty('--v95-filter-width',`${Math.round(width)}px`);
    menu.style.setProperty('--v95-filter-max-height',`${Math.round(maxHeight)}px`);
  }
  function closeAll(exceptId=''){
    for(const [id,ui] of controls){
      if(id===exceptId)continue;
      ui.menu.hidden=true;
      ui.button.setAttribute('aria-expanded','false');
      restoreMenuToFilter(ui);
    }
  }
  function repositionOpenMenus(){
    for(const ui of controls.values()){
      if(!ui.menu.hidden&&ui.menu.parentElement===document.body)positionPortalMenu(ui.button,ui.menu);
    }
  }
  function initializeSelect(select){
    if(!select || select.dataset.v95MultiReady==='1') return;
    if(!FILTER_IDS.includes(select.id)) return;
    select.dataset.v95MultiReady='1';
    const initial=nativeValue ? nativeValue.get.call(select) : '';
    state.set(select.id, initial ? [String(initial)] : []);
    select.multiple=true;
    Object.defineProperty(select,'value',{
      configurable:true,
      get(){ const values=getValues(select); return values.length ? encodeMarker(values) : ''; },
      set(value){
        if(isMarker(value)){setValues(select,decodeMarker(value),false);return;}
        if(value===null||value===undefined||String(value)===''){setValues(select,[],false);return;}
        setValues(select,[String(value)],false);
      }
    });
    select.classList.add('v95-multi-native');
    select.setAttribute('aria-hidden','true');
    select.tabIndex=-1;
    const wrap=document.createElement('div');
    wrap.className='v95-multi-filter';
    wrap.dataset.v95MultiFor=select.id;
    const button=document.createElement('button');
    button.type='button';button.className='v95-multi-trigger';button.setAttribute('aria-haspopup','true');button.setAttribute('aria-expanded','false');
    button.innerHTML='<span class="v95-multi-trigger-text"></span><span class="v95-multi-counter"></span><span class="v95-multi-chevron">▾</span>';
    const menu=document.createElement('div');menu.className='v95-multi-menu';menu.hidden=true;
    menu.innerHTML='<div class="v95-multi-search"><input type="search" placeholder="Cari pilihan…" autocomplete="off"></div><div class="v95-multi-actions"><button type="button" data-v95-multi-all>Pilih semua</button><button type="button" data-v95-multi-clear>Kosongkan</button></div><div class="v95-multi-list"></div><div class="v95-multi-footer"><span>Centang satu atau beberapa nilai</span><button type="button" data-v95-multi-done>Selesai</button></div>';
    wrap.append(button,menu);
    select.insertAdjacentElement('afterend',wrap);
    const ui={wrap,button,buttonText:button.querySelector('.v95-multi-trigger-text'),counter:button.querySelector('.v95-multi-counter'),menu,search:menu.querySelector('input'),list:menu.querySelector('.v95-multi-list')};
    controls.set(select.id,ui);
    button.addEventListener('click',()=>{
      const open=menu.hidden;
      closeAll(select.id);
      if(!open){
        menu.hidden=true;
        button.setAttribute('aria-expanded','false');
        restoreMenuToFilter(ui);
        return;
      }
      menu.hidden=false;
      button.setAttribute('aria-expanded','true');
      // Legacy V95 cascades lazily load native options on focus.
      select.dispatchEvent(new Event('focus'));
      // Move the visible menu to BODY. A large z-index alone cannot escape
      // overflow clipping or a transformed/sticky stacking context.
      document.body.appendChild(menu);
      ui.search.value='';
      positionPortalMenu(button,menu);
      setTimeout(()=>{
        refreshControl(select);
        renderOptions(select);
        positionPortalMenu(button,menu);
        try{ui.search.focus({preventScroll:true});}catch(_){ui.search.focus();}
      },0);
    });
    ui.search.addEventListener('input',()=>renderOptions(select));
    menu.querySelector('[data-v95-multi-all]').addEventListener('click',()=>setValues(select,optionsFor(select).map(o=>String(o.value)),true));
    menu.querySelector('[data-v95-multi-clear]').addEventListener('click',()=>setValues(select,[],true));
    menu.querySelector('[data-v95-multi-done]').addEventListener('click',()=>{
      menu.hidden=true;button.setAttribute('aria-expanded','false');restoreMenuToFilter(ui);button.focus();
    });
    refreshControl(select);
  }
  function refreshSelect(select){
    if(!select || !FILTER_IDS.includes(select.id)) return;
    if(select.dataset.v95MultiReady!=='1'){initializeSelect(select);return;}
    const valid=new Set(optionsFor(select).map(o=>String(o.value)));
    const kept=getValues(select).filter(v=>valid.has(v));
    // When a cascade rebuilds a select, keep selections that still exist and drop only invalid values.
    setValues(select,kept,false);
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest('.v95-multi-filter')&&!e.target.closest('.v95-multi-menu'))closeAll();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAll();});
  window.addEventListener('resize',repositionOpenMenus,{passive:true});
  document.addEventListener('scroll',repositionOpenMenus,true);
  function scan(root=document){
    if(root===document){for(const id of FILTER_IDS){const el=$(id);if(el)refreshSelect(el);}return;}
    if(root instanceof HTMLSelectElement && FILTER_IDS.includes(root.id))refreshSelect(root);
    if(root.querySelectorAll)root.querySelectorAll('select[id]').forEach(el=>{if(FILTER_IDS.includes(el.id))refreshSelect(el);});
  }
  scan();
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type!=='childList')continue;
      // Ignore the checkbox-list updates created by this add-on itself.
      if(record.target instanceof Element && (record.target.closest('.v95-multi-filter')||record.target.closest('.v95-multi-menu')))continue;
      for(const node of [...record.addedNodes]){
        if(node instanceof Element)scan(node);
      }
    }
  });
  observer.observe(document.body,{subtree:true,childList:true});

  // Convert selected multi-value sentinels into SQLite IN predicates.
  function countQuestionMarks(sql,until){
    let count=0,quote=null;
    for(let i=0;i<until;i++){
      const c=sql[i];
      if(quote){
        if(c===quote){ if(sql[i+1]===quote){i++;} else quote=null; }
        continue;
      }
      if(c==="'"||c==='"'||c==='`'){quote=c;continue;}
      if(c==='?')count++;
    }
    return count;
  }
  function expandMultiParams(sql,params){
    if(!Array.isArray(params)||!params.some(isMarker)) return {sql,params};
    const patterns=[
      /(?<![<>!])=\s*UPPER\s*\(\s*TRIM\s*\(\s*\?\s*\)\s*\)/gi,
      /(?<![<>!])=\s*UPPER\s*\(\s*\?\s*\)/gi,
      /(?<![<>!])=\s*\?\s*(?:COLLATE\s+NOCASE)?/gi
    ];
    const replacements=[];
    for(const rx of patterns){
      let match;
      while((match=rx.exec(sql))!==null){
        const qOffset=match[0].indexOf('?');
        const placeholderIndex=countQuestionMarks(sql,match.index+qOffset);
        const value=params[placeholderIndex];
        if(!isMarker(value)) continue;
        const values=decodeMarker(value);
        if(!values.length) continue;
        const upperTrim=/UPPER\s*\(\s*TRIM/i.test(match[0]);
        const upper=/UPPER\s*\(/i.test(match[0]);
        const noCase=/COLLATE\s+NOCASE/i.test(match[0]);
        const expr=values.map(()=>upperTrim?'UPPER(TRIM(?))':upper?'UPPER(?)':noCase?'? COLLATE NOCASE':'?').join(',');
        // Keep a trailing space because the matched pattern may consume whitespace after '?'.
        replacements.push({start:match.index,end:match.index+match[0].length,text:` IN (${expr}) `,placeholderIndex,values});
      }
    }
    if(!replacements.length) return {sql,params};
    // Apply SQL replacements from right to left to preserve offsets.
    let rewritten=sql;
    replacements.sort((a,b)=>b.start-a.start).forEach(r=>{rewritten=rewritten.slice(0,r.start)+r.text+rewritten.slice(r.end);});
    // Parameter order is positional. Expand markers only for placeholders that were rewritten.
    const byIndex=new Map(replacements.map(r=>[r.placeholderIndex,r.values]));
    const next=[];
    for(let i=0;i<params.length;i++){
      const values=byIndex.get(i);
      if(values)next.push(...values); else next.push(params[i]);
    }
    return {sql:rewritten,params:next};
  }
  if(typeof window.rows==='function' && !window.__v95RowsMultiWrapped){
    window.__v95RowsMultiWrapped=true;
    const originalRows=window.rows;
    window.rows=function(sql,params=[]){
      const expanded=expandMultiParams(String(sql),params||[]);
      return originalRows(expanded.sql,expanded.params);
    };
  }

  // Keep dependent options populated without throwing away still-valid selections.
  if(typeof window.setFilterOptions==='function'){
    const originalSetFilterOptions=window.setFilterOptions;
    window.setFilterOptions=function(id,label,list,selected=''){
      if(!FILTER_IDS.includes(id)) return originalSetFilterOptions.apply(this,arguments);
      const el=$(id);if(!el)return;
      const prior=getValues(el);
      const offered=(list||[]).map(x=>typeof x==='object'?String(x.v??''):String(x)).filter(Boolean);
      const requested=decodeMarker(selected)|| (selected? [String(selected)] : []);
      const base=prior.length?prior:requested;
      el.innerHTML=`<option value="">${escapeHtml(label)}</option>`+(list||[]).map(x=>{
        const v=typeof x==='object'?x.v:x,txt=typeof x==='object'?(x.label||x.v):x;
        return `<option value="${escapeHtml(v)}">${escapeHtml(txt)}</option>`;
      }).join('');
      setValues(el,base.filter(v=>offered.includes(v)),false);
    };
  }

  // Customer filter: multi-value union semantics, including status and district filters.
  window.customerWhere=function(includeStatus=true){
    const q=$('q')?.value?.trim()||'',p=[],w=[];
    if(q){w.push('(c.customer_code LIKE ? OR c.customer_label LIKE ? OR c.alamat LIKE ? OR c.kecamatan LIKE ? OR a.da_code LIKE ? OR a.nama_da LIKE ?)');p.push(...Array(6).fill('%'+q+'%'));}
    const map=[['fDepo','a.depo'],['fDiv','a.divisi'],['fTeam','a.team'],['fDA','a.da_code'],['fHp','a.hp'],['fMinggu','a.minggu']];
    for(const [id,col] of map){const selected=getValues(id);if(selected.length){w.push(`${col} IN (${selected.map(()=>'?').join(',')})`);p.push(...selected);}}
    const districts=getValues('fKecamatan');
    if(districts.length){
      const districtValue="COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')";
      const parts=v95CustomerDistrictSqlParts(districtValue);
      const group=[];
      for(const district of districts){group.push(`(${parts.canonical}=? OR ${parts.name}=?)`);p.push(v95CustomerDistrictDisplay(district).toUpperCase(),v95NormCustomerDistrict(district));}
      w.push('('+group.join(' OR ')+')');
    }
    if(includeStatus){
      const statuses=getValues('fStatus'),eligible="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')",groups=[];
      if(statuses.includes('aktif'))groups.push(`(${eligible} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6)`);
      if(statuses.includes('tidak_aktif'))groups.push(`(${eligible} AND CAST(trim(a.hp) AS INTEGER)=7)`);
      if(statuses.includes('tampungan'))groups.push(`(NOT ${eligible})`);
      if(groups.length)w.push('('+groups.join(' OR ')+')');
    }
    return {where:w.length?'WHERE '+w.join(' AND '):'',params:p};
  };

  // Map: all six standard filters and all selected status groups combine as OR within each filter.
  window.drawMap=function(){
    if(!db)return alert('Buka database terlebih dahulu.');
    initMap();markers.clearLayers();
    const w=[],p=[];
    for(const [id,col] of [['mapDepo','a.depo'],['mapDiv','a.divisi'],['mapKec','c.kecamatan'],['mapDA','a.da_code'],['mapHp','a.hp'],['mapMinggu','a.minggu']]){
      const selected=getValues(id);if(selected.length){w.push(`${col} IN (${selected.map(()=>'?').join(',')})`);p.push(...selected);}
    }
    const activeDivision="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')";
    const statuses=getValues('mapStatus'),parts=[];
    if(statuses.includes('aktif'))parts.push(`(${activeDivision} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6)`);
    if(statuses.includes('tidak_aktif'))parts.push(`(${activeDivision} AND CAST(trim(a.hp) AS INTEGER)=7)`);
    if(statuses.includes('tampungan'))parts.push(`NOT ${activeDivision}`);
    if(parts.length)w.push('('+parts.join(' OR ')+')');
    const data=rows(`SELECT c.customer_code,c.customer_label,c.gps_lat,c.gps_lon,c.kecamatan,a.da_code,a.depo,a.divisi,a.hp,a.minggu,coalesce(nullif(a.status_customer,''),c.status_customer,'') status_customer FROM assignments a JOIN customers c USING(customer_code) WHERE c.gps_lat IS NOT NULL AND c.gps_lon IS NOT NULL ${w.length?'AND '+w.join(' AND '):''} GROUP BY c.customer_code ORDER BY c.customer_code LIMIT 3000`,p);
    const bounds=[];data.forEach(r=>{const label=`${r.customer_code}-${r.customer_label||''}`;const marker=L.marker([r.gps_lat,r.gps_lon]).bindTooltip(escapeHtml(label),{permanent:true,direction:'right',offset:[9,-12],className:'map-customer-label'}).bindPopup(`<b>${escapeHtml(label)}</b><br>${escapeHtml(r.kecamatan)}<br>${escapeHtml(r.da_code)} · ${escapeHtml(r.depo)}<br>${escapeHtml(r.divisi||'')} · HP ${escapeHtml(r.hp||'')} · Minggu ${escapeHtml(r.minggu||'')}<br>Status: ${escapeHtml(r.status_customer||'Tidak diketahui')}`);marker.addTo(markers);bounds.push([r.gps_lat,r.gps_lon]);});
    if(bounds.length)map.fitBounds(bounds,{padding:[24,24]});$('mapInfo').textContent=`Menampilkan ${data.length.toLocaleString('id-ID')} titik (maksimal 3.000)`;
  };

  // My Maps generator — direct JS filters use arrays, not a single first-selected value.
  function getMyMapsFilterState(){return {depo:getValues('mmDepo'),divisi:getValues('mmDiv'),da_code:getValues('mmDA'),hp:getValues('mmHp'),minggu:getValues('mmMinggu')};}
  window.processMyMapsByFilter=function(){
    try{
      if(!db){toast('Buka database terlebih dahulu');return;}
      const f=getMyMapsFilterState(),norm=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' '),digits=v=>String(v??'').replace(/\D/g,'');
      const allowed=new Set(['AB2','AB3','AB4','SPC BB','HGT']);
      let assignments=rows('SELECT * FROM assignments').filter(a=>allowed.has(norm(a.divisi)));
      if(f.depo.length)assignments=assignments.filter(a=>f.depo.some(v=>norm(a.depo)===norm(v)));
      if(f.divisi.length)assignments=assignments.filter(a=>f.divisi.some(v=>norm(a.divisi)===norm(v)));
      if(f.da_code.length)assignments=assignments.filter(a=>f.da_code.some(v=>norm(a.da_code)===norm(v)));
      if(f.hp.length)assignments=assignments.filter(a=>f.hp.some(v=>norm(a.hp)===norm(v)));
      if(f.minggu.length)assignments=assignments.filter(a=>f.minggu.some(v=>norm(a.minggu)===norm(v)));
      const customers=rows('SELECT * FROM customers'),cmap=new Map(customers.map(c=>[digits(c.customer_code),c]));
      myMapsResults=[];myMapsMissing=[];
      for(const a of assignments){
        const c=cmap.get(digits(a.customer_code));if(!c)continue;
        const gps=(c.gps&&String(c.gps).trim())?c.gps:(c.gps_lat!=null&&c.gps_lon!=null?`${c.gps_lat},${c.gps_lon}`:(a.gps||''));
        const [lat,long]=parseGpsParts(gps);
        myMapsResults.push({customer:`${c.customer_code}-${String(c.customer_label||'').replace(String(c.customer_code)+'-','')}`,alamat:c.alamat||a.alamat||'',kecamatan:c.kecamatan||a.kecamatan||'',kelurahan:c.kelurahan||a.kelurahan||'',keterangan:'-',da:a.nama_da||a.da_code||'',rute_pekan:`${String(a.hp||'').trim()}.${String(a.minggu||'').trim()}`,lat,long,status:lat&&long?'GPS tersedia':'GPS kosong',_code:c.customer_code});
      }
      $('mmSummary').textContent=`${assignments.length} penugasan sesuai filter · ${myMapsResults.length} customer/penugasan ditemukan · ${myMapsResults.filter(x=>!x.lat||!x.long).length} GPS kosong`;
      $('mmRows').innerHTML=myMapsResults.map(r=>`<tr><td>${escapeHtml(r.customer)}</td><td>${escapeHtml(r.alamat)}</td><td>${escapeHtml(r.kecamatan)}</td><td>${escapeHtml(r.kelurahan)}</td><td>-</td><td>${escapeHtml(r.da)}</td><td>${escapeHtml(r.rute_pekan)}</td><td>${escapeHtml(r.lat)}</td><td>${escapeHtml(r.long)}</td><td>${escapeHtml(r.status)}</td></tr>`).join('')||'<tr><td colspan="10" class="empty">Tidak ada penugasan yang cocok dengan filter.</td></tr>';
      $('mmExport').disabled=!myMapsResults.length;$('mmExportMissing').disabled=true;$('mmBatchExport').disabled=!myMapsResults.length;
      if(!myMapsResults.length)toast('Tidak ada data yang cocok dengan kombinasi filter My Maps.');
    }catch(e){$('mmSummary').textContent='Gagal memproses: '+e.message;toast('Gagal: '+e.message);console.error(e);}
  };
  window.processMyMaps=function(){
    try{
      if(!db){toast('Database belum terbuka. Klik Buka database terlebih dahulu.');return;}
      const parsed=parseMyMapsCustomerCodes($('mmCodes').value),codes=parsed.codes;
      if(!codes.length){toast('Masukkan kode customer terlebih dahulu');return;}
      const f=getMyMapsFilterState(),norm=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' '),digits=v=>String(v??'').replace(/\D/g,'');
      const allowed=new Set(['AB2','AB3','AB4','SPC BB','HGT']);
      const depotRank=v=>{const d=norm(v);return d==='2612-CLC'?1:d==='2613-PWK'?2:d==='2443-PWK'?3:4;};
      const divisionRank=v=>{const d=norm(v);return d==='AB2'?1:d==='AB3'?2:d==='AB4'?3:d==='SPC BB'?4:d==='HGT'?5:9;};
      const salesOrder=new Map(rows('SELECT da_code,display_order FROM sales').map(s=>[norm(s.da_code),Number(s.display_order??2147483647)]));
      const assignmentOrder=(a,b)=>depotRank(a.depo)-depotRank(b.depo)||String(a.depo||'').localeCompare(String(b.depo||''),'id')||divisionRank(a.divisi)-divisionRank(b.divisi)||(salesOrder.get(norm(a.da_code))??2147483647)-(salesOrder.get(norm(b.da_code))??2147483647)||(Number(a.hp)||99)-(Number(b.hp)||99)||String(a.minggu||'').localeCompare(String(b.minggu||''))||(Number(a.assignment_id)||0)-(Number(b.assignment_id)||0);
      const cs=rows('SELECT * FROM customers'),customerMap=new Map(cs.map(c=>[digits(c.customer_code),c])),as=rows('SELECT * FROM assignments'),byCustomer=new Map();
      for(const a of as){const k=digits(a.customer_code);if(!byCustomer.has(k))byCustomer.set(k,[]);byCustomer.get(k).push(a);}
      myMapsResults=[];myMapsMissing=[];let assignmentMatches=0,foundCount=0;
      for(const code of codes){
        const c=customerMap.get(digits(code));if(!c){myMapsMissing.push(code);continue;}foundCount++;
        let list=(byCustomer.get(digits(code))||[]).filter(a=>allowed.has(norm(a.divisi)));
        if(f.depo.length)list=list.filter(a=>f.depo.some(v=>norm(a.depo)===norm(v)));
        if(f.divisi.length)list=list.filter(a=>f.divisi.some(v=>norm(a.divisi)===norm(v)));
        if(f.da_code.length)list=list.filter(a=>f.da_code.some(v=>norm(a.da_code)===norm(v)));
        if(f.hp.length)list=list.filter(a=>f.hp.some(v=>norm(a.hp)===norm(v)));
        if(f.minggu.length)list=list.filter(a=>f.minggu.some(v=>norm(a.minggu)===norm(v)));
        if(list.length){
          list.sort(assignmentOrder);const a=list[0];assignmentMatches++;
          const gpsValue=(c.gps&&String(c.gps).trim())?c.gps:(c.gps_lat!=null&&c.gps_lon!=null?`${c.gps_lat},${c.gps_lon}`:(a.gps||''));const [lat,long]=parseGpsParts(gpsValue);
          myMapsResults.push({customer:`${c.customer_code}-${String(c.customer_label||'').replace(String(c.customer_code)+'-','')}`,alamat:c.alamat||a.alamat||'',kecamatan:c.kecamatan||a.kecamatan||'',kelurahan:c.kelurahan||a.kelurahan||'',keterangan:'-',da:(f.da_code.length||f.hp.length||f.minggu.length)?(a.nama_da||a.da_code):'',rute_pekan:(f.da_code.length||f.hp.length||f.minggu.length)?`HP ${a.hp||''} / ${a.minggu||''}`:'',lat,long,status:lat&&long?'GPS tersedia':'GPS kosong',_code:code});
        }else{
          const gpsValue=(c.gps&&String(c.gps).trim())?c.gps:(c.gps_lat!=null&&c.gps_lon!=null?`${c.gps_lat},${c.gps_lon}`:'');const [lat,long]=parseGpsParts(gpsValue);
          myMapsResults.push({customer:`${c.customer_code}-${String(c.customer_label||'').replace(String(c.customer_code)+'-','')}`,alamat:c.alamat||'',kecamatan:c.kecamatan||'',kelurahan:c.kelurahan||'',keterangan:'-',da:'',rute_pekan:'',lat,long,status:'Customer ditemukan · tidak ada penugasan sesuai filter',_code:code});
        }
      }
      $('mmSummary').textContent=`${codes.length} kode input · ${foundCount} customer ditemukan · ${assignmentMatches} penugasan dipilih · ${myMapsResults.length} baris hasil · ${myMapsMissing.length} kode tidak ditemukan · ${parsed.invalid.length} baris format tidak terbaca · ${myMapsResults.filter(x=>!x.lat||!x.long).length} GPS kosong`;
      $('mmRows').innerHTML=myMapsResults.map(r=>`<tr><td>${escapeHtml(r.customer)}</td><td>${escapeHtml(r.alamat)}</td><td>${escapeHtml(r.kecamatan)}</td><td>${escapeHtml(r.kelurahan)}</td><td>-</td><td>${escapeHtml(r.da)}</td><td>${escapeHtml(r.rute_pekan)}</td><td>${escapeHtml(r.lat)}</td><td>${escapeHtml(r.long)}</td><td>${escapeHtml(r.status)}</td></tr>`).join('')||'<tr><td colspan="10" class="empty">Tidak ada hasil.</td></tr>';
      $('mmExport').disabled=!myMapsResults.length;$('mmExportMissing').disabled=!myMapsMissing.length;
      if(!assignmentMatches)toast(`Customer ditemukan ${foundCount}; tidak ada penugasan yang cocok dengan filter. Periksa pilihan DA/HP/Minggu.`);
    }catch(e){$('mmSummary').textContent='Gagal memproses: '+e.message;toast('Gagal memproses: '+e.message);console.error(e);}
  };
  
  // Sales detail filter is also multi-select (the dialog is generated on demand).
  window.getSalesDetailFiltered=function(){
    const s=salesDetailState,q=($('sdSearch')?.value||'').trim().toLocaleLowerCase('id'),k=getValues('sdKec'),d=getValues('sdDiv'),h=getValues('sdHp'),sort=$('sdSort')?.value||'customer_code';
    let data=s.rows.filter(r=>(!q||[r.customer_code,r.customer_label,r.alamat,r.kecamatan,r.kelurahan].some(v=>String(v??'').toLocaleLowerCase('id').includes(q)))&&(!k.length||k.includes(r.kecamatan))&&(!d.length||d.includes(r.divisi))&&(!h.length||h.includes(String(r.hp))));
    data.sort((a,b)=>{const A=a[sort]??'',B=b[sort]??'';return sort==='hp'||sort==='minggu'?(Number(A)-Number(B)):String(A).localeCompare(String(B),'id',{numeric:true,sensitivity:'base'});});
    return data;
  };

  // Pindah Rute history site filter uses the same multi-select state while keeping CR/PR status metadata.
  if(typeof window.mvCheckCurrentDatabase==='function'){
    window.mvGetFilteredHistory=function(){
      const date=$('mvHistoryDate')?.value,sites=getValues('mvHistorySite');
      if(!date||!db)return [];
      let records=rows('SELECT id,created_at,result_json FROM move_route_history WHERE process_date=? ORDER BY created_at,id',[date]).map(rec=>{
        let item={};try{item=JSON.parse(rec.result_json||'{}')}catch(_){}
        item.detail=item.detail||{};item._historyId=Number(rec.id);item._historyCreatedAt=rec.created_at;
        item._dbCheck=mvCheckCurrentDatabase(item.detail);item._manualProcessed=!!item.detail.manual_processed;item._dataApplied=!!item.detail.data_applied;
        item._done=item._dbCheck.match||item._manualProcessed||item._dataApplied;return item;
      });
      if(sites.length)records=records.filter(x=>sites.includes(String(x.row?.[15]||x.detail?.target_site||'')));
      return records;
    };
  }

  // Input Survey: support multi-value cascades and union semantics.
  window.v95FieldFillOneFilter=function(id,values,placeholder){
    const el=$(id);if(!el)return;
    const prior=getValues(id),clean=[...new Set((values||[]).filter(Boolean).map(x=>String(x).trim()))].sort((a,b)=>a.localeCompare(b,'id'));
    el.innerHTML=`<option value="">${escapeHtml(placeholder)}</option>`+clean.map(x=>`<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('');
    setValues(el,prior.filter(v=>clean.includes(v)),false);
  };
  window.v95FieldUpdateCascadingFilters=function(){
    const depots=getValues('v95FieldFilterDepo'),kecs=getValues('v95FieldFilterKecamatan');
    const areas=(Array.isArray(v95FieldActiveAreas)&&v95FieldActiveAreas.length?v95FieldActiveAreas:(v95FieldActiveCustomers||[]).flatMap(x=>v95FieldAreaRows(x)));
    const norm=v=>v95FieldNormAreaValue(v);
    const byDepo=areas.filter(a=>!depots.length||depots.some(v=>norm(a.depo)===norm(v)));
    v95FieldFillOneFilter('v95FieldFilterKecamatan',byDepo.map(a=>a.kecamatan),'Semua Kecamatan');
    const keptKec=getValues('v95FieldFilterKecamatan');
    const byArea=byDepo.filter(a=>!keptKec.length||keptKec.some(v=>norm(a.kecamatan)===norm(v)));
    v95FieldFillOneFilter('v95FieldFilterKelurahan',byArea.map(a=>a.kelurahan),'Semua Kelurahan');
  };
  window.v95FieldSelectedFilterValues=function(){return {depo:getValues('v95FieldFilterDepo'),kecamatan:getValues('v95FieldFilterKecamatan'),kelurahan:getValues('v95FieldFilterKelurahan')};};
  // Cache normalized coverage strings per customer object. The list may contain
  // tens of thousands of customers; rebuilding and lowercasing every area on
  // every keypress creates avoidable allocations and UI stalls.
  const v95FieldSurveyFilterIndex=new WeakMap();
  function getFieldSurveyIndex(customer){
    let cached=v95FieldSurveyFilterIndex.get(customer);if(cached)return cached;
    const areas=v95FieldAreaRows(customer).map(a=>({
      row:a,depo:v95FieldNormAreaValue(a.depo),kecamatan:v95FieldNormAreaValue(a.kecamatan),kelurahan:v95FieldNormAreaValue(a.kelurahan),
      text:[a.depo,a.kecamatan,a.kelurahan].map(v=>String(v||'').toLocaleLowerCase('id')).join(' ')
    }));
    cached={areas,customerText:[customer.customer_code,customer.customer_label,customer.divisi].map(v=>String(v||'').toLocaleLowerCase('id')).join(' ')};
    v95FieldSurveyFilterIndex.set(customer,cached);return cached;
  }
  window.v95FieldFilteredCustomers=function(searchText=''){
    const q=String(searchText||'').trim().toLocaleLowerCase('id'),f=window.v95FieldSelectedFilterValues();
    const depots=new Set(f.depo.map(v95FieldNormAreaValue)),kecs=new Set(f.kecamatan.map(v95FieldNormAreaValue)),kels=new Set(f.kelurahan.map(v95FieldNormAreaValue));
    const statuses=getValues('v95FieldSurveyStatusFilter');
    const statusAll=!statuses.length||statuses.includes('all')||(statuses.includes('surveyed')&&statuses.includes('unsurveyed'));
    const list=[];
    for(const x of (v95FieldActiveCustomers||[])){
      const lastSurveyDate=v95FieldSurveyStatusByCustomer.get(String(x.customer_code))||'';
      if(!statusAll&&statuses.includes('surveyed')&&!lastSurveyDate)continue;
      if(!statusAll&&statuses.includes('unsurveyed')&&lastSurveyDate)continue;
      const indexed=getFieldSurveyIndex(x),matching=[];let areaTextMatch=!q;
      for(const item of indexed.areas){
        if(depots.size&&!depots.has(item.depo))continue;
        if(kecs.size&&!kecs.has(item.kecamatan))continue;
        if(kels.size&&!kels.has(item.kelurahan))continue;
        matching.push(item.row);
        if(q&&!areaTextMatch&&item.text.includes(q))areaTextMatch=true;
      }
      if(!matching.length)continue;
      if(q&&!areaTextMatch&&!indexed.customerText.includes(q))continue;
      x._matchedCoverage=matching;list.push(x);
    }
    if(v95FieldPhoneGps){
      for(const x of list)x.distanceKm=x.lat===null?null:v95FieldHaversineKm(v95FieldPhoneGps,{lat:x.lat,lon:x.lon});
      list.sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
    }
    return list;
  };

  // Keep Data Customer option cascades from discarding multi-selected values that remain valid.
  window.refreshScopedFilters=function(depoId,divId,teamId,daId,table='assignments'){
    if(!db)return;
    const source=table==='sales'?'sales':'assignments';
    const deps=depoId?getValues(depoId):[], divs=divId?getValues(divId):[], teams=teamId?getValues(teamId):[];
    const clause=(column,values)=>values.length?`${column} IN (${values.map(()=>'?').join(',')})`:'';
    const where=values=>values.filter(Boolean).join(' AND ');
    const c1=[clause('depo',deps)].filter(Boolean).join(' AND '), p1=deps;
    const divRows=rows(`SELECT DISTINCT divisi v FROM ${source} ${c1?'WHERE '+c1+' AND':'WHERE'} divisi IS NOT NULL AND trim(divisi)<>'' ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,divisi`,p1);
    const validDivs=divs.filter(v=>divRows.some(x=>x.v===v));
    const divWhere=clause('divisi',validDivs),c2=[c1,divWhere].filter(Boolean).join(' AND '),p2=[...deps,...validDivs];
    const teamRows=rows(`SELECT DISTINCT team v FROM ${source} ${c2?'WHERE '+c2+' AND':'WHERE'} team IS NOT NULL AND trim(team)<>'' ORDER BY team`,p2);
    const validTeams=teams.filter(v=>teamRows.some(x=>x.v===v));
    const c3=[c2,clause('team',validTeams)].filter(Boolean).join(' AND ');
    // DA choices are sourced from the much smaller Master Sales table. Only
    // selected Depo/Divisi/Tim scopes are applied; assignments are not grouped.
    const salesDaWhere=[],salesDaParams=[];
    for(const [column,values] of [['depo',deps],['divisi',validDivs],['team',validTeams]]){
      if(values.length){salesDaWhere.push(`upper(trim(COALESCE(s.${column},''))) IN (${values.map(()=> 'upper(trim(?))').join(',')})`);salesDaParams.push(...values);}
    }
    const salesDaSql=salesDaWhere.length?'WHERE '+salesDaWhere.join(' AND '):'';
    const daRows=rows(`SELECT s.da_code v,MAX(NULLIF(trim(s.nama_da),'')) nama_da,
        COALESCE(MIN(s.display_order),2147483647) ord
      FROM sales s ${salesDaSql}${salesDaSql?' AND':'WHERE'} s.da_code IS NOT NULL AND trim(s.da_code)<>''
      GROUP BY s.da_code ORDER BY ord,s.da_code`,salesDaParams);
    if(divId)window.setFilterOptions(divId,'Semua Divisi',divRows.map(x=>({v:x.v,label:x.v})),encodeMarker(validDivs));
    if(teamId){const opts=teamRows.map(x=>({v:x.v,label:x.v}));window.setFilterOptions(teamId,'Semua Tim',opts,encodeMarker(validTeams));}
    if(daId){const selectedDa=getValues(daId).filter(v=>daRows.some(x=>x.v===v));window.setFilterOptions(daId,'Semua DA',daRows.map(x=>({v:x.v,label:x.v+' — '+(x.nama_da||'')})),encodeMarker(selectedDa));}
  };
  window.refreshRouteWeekFilters=function(depoId,divId,teamId,daId,hpId,weekId){
    const params=[],clauses=[];
    for(const [id,col] of [[depoId,'depo'],[divId,'divisi'],[teamId,'team'],[daId,'da_code']]){
      const selected=id?getValues(id):[];if(selected.length){clauses.push(`${col} IN (${selected.map(()=>'?').join(',')})`);params.push(...selected);}
    }
    const base=clauses.length?'WHERE '+clauses.join(' AND '):'';
    const hpRows=rows(`SELECT DISTINCT hp v FROM assignments ${base}${base?' AND':'WHERE'} hp IS NOT NULL AND trim(hp)<>'' ORDER BY CAST(trim(hp) AS INTEGER),hp`,params);
    const oldHp=getValues(hpId).filter(v=>hpRows.some(x=>x.v===v));
    if(hpId)window.setFilterOptions(hpId,'Semua Rute/HP',hpRows,encodeMarker(oldHp));
    const hps=getValues(hpId),wc=[...clauses],wp=[...params];
    if(hps.length){wc.push(`hp IN (${hps.map(()=>'?').join(',')})`);wp.push(...hps);}
    const ww=wc.length?'WHERE '+wc.join(' AND '):'';
    const weekRows=rows(`SELECT DISTINCT minggu v FROM assignments ${ww}${ww?' AND':'WHERE'} minggu IS NOT NULL AND trim(minggu)<>'' ORDER BY minggu`,wp);
    const oldWeeks=getValues(weekId).filter(v=>weekRows.some(x=>x.v===v));
    if(weekId)window.setFilterOptions(weekId,'Semua Pekan/Minggu',weekRows,encodeMarker(oldWeeks));
  };

  // My Maps export is designed for one DA per batch file; a multi-DA selection remains valid for the normal combined export.
  if(typeof window.exportMyMapsBatch==='function'){
    const originalBatch=window.exportMyMapsBatch;
    window.exportMyMapsBatch=function(){
      const das=getValues('mmDA');
      if(das.length!==1){toast('Batch Export per DA memerlukan tepat satu DA. Untuk beberapa DA, gunakan Ekspor Excel gabungan.');return;}
      return originalBatch.apply(this,arguments);
    };
  }
  if(typeof window.exportMyMapsExcel==='function'){
    const originalExport=window.exportMyMapsExcel;
    window.exportMyMapsExcel=function(){const result=originalExport.apply(this,arguments);return result;};
  }

  // Clear only the changed filter and update its rendered label; original app event handlers still run.
  scan();
  window.v95MultiFilterReady=true;
})();
