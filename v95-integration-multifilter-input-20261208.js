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
      .v95-multi-filter{position:relative;display:flex;flex:1 1 150px;min-width:0;max-width:100%;font-size:12px}
      .v95-multi-trigger{display:flex!important;align-items:center;gap:8px;width:100%;min-width:0;min-height:38px;padding:8px 10px!important;border:1px solid var(--line,#d7deea)!important;border-radius:8px!important;background:var(--panel,#fff)!important;color:var(--ink,#1f2937)!important;text-align:left!important;font-size:12px!important;font-weight:500!important;box-shadow:none!important;cursor:pointer}
      .v95-multi-trigger-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
      .v95-multi-counter{flex:none;color:var(--muted,#667085);font-size:10px;white-space:nowrap}
      .v95-multi-chevron{flex:none;color:var(--muted,#667085);font-size:12px}
      .v95-multi-trigger.has-selection{border-color:var(--primary,#315efb)!important;background:var(--soft,#f4f7ff)!important}
      .v95-multi-menu{position:absolute;z-index:15000;top:calc(100% + 5px);left:0;width:min(340px,calc(100vw - 28px));min-width:min(260px,calc(100vw - 28px));max-height:min(390px,68vh);display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--line,#d7deea);border-radius:11px;background:var(--panel,#fff);color:var(--ink,#1f2937);box-shadow:0 14px 36px rgba(15,23,42,.2)}
      .v95-multi-menu[hidden]{display:none!important}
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
      @media(max-width:650px){.v95-multi-menu{position:fixed;left:10px!important;right:10px!important;top:auto;bottom:12px;width:auto;min-width:0;max-height:min(62vh,460px)}.v95-multi-list{max-height:calc(62vh - 155px)}.v95-multi-trigger{min-height:34px}}
      /* Compact controls; wrappers must not inherit a 150px vertical flex basis from form labels. */
      .v95-multi-filter{flex:0 1 auto;min-height:32px;height:auto;align-self:stretch}
      .v95-multi-trigger{min-height:32px;height:32px;padding:5px 8px!important;gap:6px;font-size:11px!important;line-height:1.15}
      .v95-multi-trigger-text{font-size:11px;line-height:1.15}
      .v95-multi-counter{font-size:9px}
      .v95-multi-chevron{font-size:10px}
      .v95-multi-menu{gap:6px;padding:8px}
      .v95-multi-search input{min-height:32px;padding:5px 8px;font-size:11px}
      .v95-multi-actions button,.v95-multi-footer button{min-height:27px;padding:4px 8px;font-size:10px}
      .v95-multi-option{min-height:29px;padding:4px 6px;font-size:11px}
      .v95-multi-option input{width:14px;height:14px}
      /* Input Survey uses a column label; keep its multi-select trigger compact rather than stretching vertically. */
      .v95-field-filter-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;align-items:start}
      .v95-field-filter-grid>.v95-field-label{min-width:0;min-height:0;align-self:start;gap:4px;font-size:10px}
      .v95-field-filter-grid .v95-multi-filter{display:block;flex:none;width:100%;height:32px;min-height:32px;min-width:0;max-width:100%;}
      .v95-field-filter-grid .v95-multi-trigger{width:100%;height:32px;min-height:32px;padding:4px 6px!important;font-size:10px!important}
      .v95-field-filter-grid .v95-multi-counter{font-size:8px}
      .v95-field-filter-grid .v95-multi-trigger-text{font-size:10px}
      @media(max-width:760px){.v95-field-filter-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.v95-field-filter-grid .v95-multi-filter{flex:none}}
      @media(max-width:380px){.v95-field-filter-grid{grid-template-columns:1fr!important}}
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
    ui.buttonText.textContent = !labels.length ? placeholderFor(select)
      : labels.length===1 ? labels[0] : `${labels.length.toLocaleString('id-ID')} pilihan dipilih`;
    ui.counter.textContent = labels.length ? `${labels.length}/${total}` : `${total} opsi`;
    ui.button.classList.toggle('has-selection',labels.length>0);
    renderOptions(select);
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
  function closeAll(exceptId=''){
    for(const [id,ui] of controls){ if(id!==exceptId){ui.menu.hidden=true;ui.button.setAttribute('aria-expanded','false');} }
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
      const open=menu.hidden;closeAll(select.id);menu.hidden=!open;button.setAttribute('aria-expanded',open?'true':'false');
      if(open){
        const rect=button.getBoundingClientRect();
        menu.dataset.align=(rect.left+Math.min(340,window.innerWidth-28)>window.innerWidth-12)?'right':'left';
        ui.search.value='';renderOptions(select);setTimeout(()=>ui.search.focus({preventScroll:true}),0);
      }
    });
    ui.search.addEventListener('input',()=>renderOptions(select));
    menu.querySelector('[data-v95-multi-all]').addEventListener('click',()=>setValues(select,optionsFor(select).map(o=>String(o.value)),true));
    menu.querySelector('[data-v95-multi-clear]').addEventListener('click',()=>setValues(select,[],true));
    menu.querySelector('[data-v95-multi-done]').addEventListener('click',()=>{menu.hidden=true;button.setAttribute('aria-expanded','false');button.focus();});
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
    if(!e.target.closest('.v95-multi-filter'))closeAll();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAll();});
  function scan(){ for(const id of FILTER_IDS){const el=$(id);if(el)refreshSelect(el);} }
  scan();
  const observer=new MutationObserver(records=>{
    let shouldScan=false;
    for(const record of records){
      if(record.type!=='childList')continue;
      // Rendering our checkbox list changes child nodes repeatedly; ignore it to prevent observer loops.
      if(record.target instanceof Element && record.target.closest('.v95-multi-filter'))continue;
      if(record.target instanceof HTMLSelectElement && FILTER_IDS.includes(record.target.id)){
        refreshSelect(record.target);
        continue;
      }
      for(const node of [...record.addedNodes]){
        if(!(node instanceof Element))continue;
        if(node.matches('select[id]')&&FILTER_IDS.includes(node.id)){refreshSelect(node);continue;}
        if(node.querySelector&&FILTER_IDS.some(id=>node.querySelector('#'+id))){shouldScan=true;break;}
      }
    }
    if(shouldScan)scan();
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
  window.v95FieldFilteredCustomers=function(searchText=''){
    const q=String(searchText||'').trim().toLowerCase(),f=window.v95FieldSelectedFilterValues();
    const statuses=getValues('v95FieldSurveyStatusFilter');
    const statusAll=!statuses.length||statuses.includes('all')|| (statuses.includes('surveyed')&&statuses.includes('unsurveyed'));
    let list=(v95FieldActiveCustomers||[]).filter(x=>{
      const lastSurveyDate=v95FieldSurveyStatusByCustomer.get(String(x.customer_code))||'';
      if(!statusAll&&statuses.includes('surveyed')&&!lastSurveyDate)return false;
      if(!statusAll&&statuses.includes('unsurveyed')&&lastSurveyDate)return false;
      const areas=v95FieldAreaRows(x);
      const matching=areas.filter(a=>(!f.depo.length||f.depo.some(v=>v95FieldNormAreaValue(a.depo)===v95FieldNormAreaValue(v)))&&(!f.kecamatan.length||f.kecamatan.some(v=>v95FieldNormAreaValue(a.kecamatan)===v95FieldNormAreaValue(v)))&&(!f.kelurahan.length||f.kelurahan.some(v=>v95FieldNormAreaValue(a.kelurahan)===v95FieldNormAreaValue(v))));
      if(!matching.length)return false;
      const matchedText=matching.flatMap(a=>[a.depo,a.kecamatan,a.kelurahan]);
      const textMatch=!q||[x.customer_code,x.customer_label,x.divisi,...matchedText].some(v=>String(v||'').toLowerCase().includes(q));
      if(!textMatch)return false;x._matchedCoverage=matching;return true;
    });
    if(v95FieldPhoneGps)list=list.map(x=>({...x,distanceKm:x.lat===null?null:v95FieldHaversineKm(v95FieldPhoneGps,{lat:x.lat,lon:x.lon})})).sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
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
    const c3=[c2,clause('team',validTeams)].filter(Boolean).join(' AND '),p3=[...p2,...validTeams];
    const daRows=rows(`SELECT da_code v,MAX(nama_da) nama_da FROM ${source} ${c3?'WHERE '+c3+' AND':'WHERE'} da_code IS NOT NULL AND trim(da_code)<>'' GROUP BY da_code ORDER BY ${source==='sales'?'COALESCE(MIN(display_order),2147483647),MIN(rowid),da_code':'COALESCE((SELECT MIN(s.display_order) FROM sales s WHERE s.da_code='+source+'.da_code COLLATE NOCASE),2147483647),COALESCE((SELECT MIN(s.rowid) FROM sales s WHERE s.da_code='+source+'.da_code COLLATE NOCASE),2147483647),da_code'}`,p3);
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


/* V95 Performance + Multi-filter behavior patch — Data Customer, Master Sales, Rekap Rute DA.
   Loaded after the Excel-style multi-filter controller. No schema or Supabase migration. */
(function v95InstallFilterAndPagePerformanceFix(){
  'use strict';
  if(window.__v95FilterAndPagePerformanceFix)return;
  window.__v95FilterAndPagePerformanceFix=true;
  const $=id=>document.getElementById(id);
  const values=id=>typeof window.v95MultiFilterValues==='function'?window.v95MultiFilterValues(id):($(id)?.value?[String($(id).value)]:[]);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=v=>String(v??'').trim().toUpperCase();
  const rowsFn=(sql,p=[])=>window.rows(sql,p);
  const valFn=(sql,p=[])=>window.val(sql,p);
  const hasDB=()=>typeof db!=='undefined'&&!!db;
  let lastDbRef=null;
  const salesAggCache=new Map();
  let salesRenderToken=0;
  let rrRenderToken=0;
  const rrAggCache=new Map();

  function resetCachesIfDbChanged(){
    if(lastDbRef!==(hasDB()?db:null)){salesAggCache.clear();rrAggCache.clear();lastDbRef=hasDB()?db:null;}
  }

  // Invalidate small in-memory aggregate caches whenever the app persists a local DB mutation.
  if(typeof window.persist==='function'&&!window.__v95PerformancePersistWrapped){
    window.__v95PerformancePersistWrapped=true;
    const originalPersist=window.persist;
    window.persist=function(...args){
      salesAggCache.clear();rrAggCache.clear();
      return originalPersist.apply(this,args);
    };
  }

  function options(id,label,list){
    if(typeof window.setFilterOptions==='function')window.setFilterOptions(id,label,list);
    else if($(id)){
      const el=$(id),prior=el.value;
      el.innerHTML=`<option value="">${esc(label)}</option>`+(list||[]).map(x=>`<option value="${esc(x.v??x)}">${esc(x.label??x.v??x)}</option>`).join('');
      if(prior)el.value=prior;
    }
  }
  function ensureCustomerFilterOptions(){
    if(!hasDB())return;
    const depot=rowsFn("SELECT DISTINCT trim(depo) v FROM assignments WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,trim(depo) COLLATE NOCASE");
    const div=rowsFn("SELECT DISTINCT trim(divisi) v FROM assignments WHERE trim(COALESCE(divisi,''))<>'' ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,trim(divisi)");
    const team=rowsFn("SELECT DISTINCT trim(team) v FROM assignments WHERE trim(COALESCE(team,''))<>'' ORDER BY trim(team)");
    const da=rowsFn("SELECT a.da_code v,COALESCE(MAX(NULLIF(trim(s.nama_da),'')),MAX(NULLIF(trim(a.nama_da),'')),'') nama_da FROM assignments a LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) WHERE trim(COALESCE(a.da_code,''))<>'' GROUP BY a.da_code ORDER BY COALESCE(MIN(s.display_order),2147483647),a.da_code");
    const hp=rowsFn("SELECT DISTINCT trim(hp) v FROM assignments WHERE trim(COALESCE(hp,''))<>'' ORDER BY CAST(trim(hp) AS INTEGER),trim(hp)");
    const weeks=rowsFn("SELECT DISTINCT trim(minggu) v FROM assignments WHERE trim(COALESCE(minggu,''))<>'' ORDER BY trim(minggu)");
    options('fDepo','Semua Depo',depot);
    options('fDiv','Semua Divisi',div);
    options('fTeam','Semua Tim',team);
    options('fDA','Semua DA',da.map(x=>({v:x.v,label:`${x.v} — ${x.nama_da||''}`})));
    options('fHp','Semua Rute/HP',hp);
    options('fMinggu','Semua Pekan/Minggu',weeks);
  }
  function ensureSalesFilterOptions(){
    if(!hasDB())return;
    const depot=rowsFn("SELECT DISTINCT trim(depo) v FROM sales WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,trim(depo) COLLATE NOCASE");
    const div=rowsFn("SELECT DISTINCT trim(divisi) v FROM sales WHERE trim(COALESCE(divisi,''))<>'' ORDER BY CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,trim(divisi)");
    const da=rowsFn("SELECT da_code v,COALESCE(nama_da,'') nama_da FROM sales WHERE trim(COALESCE(da_code,''))<>'' ORDER BY COALESCE(display_order,rowid),rowid");
    options('salesDepo','Semua Depo',depot);
    options('salesDiv','Semua Divisi',div);
    options('salesDA','Semua DA',da.map(x=>({v:x.v,label:`${x.v} — ${x.nama_da}`})));
  }
  function ensureMapFilterOptions(){
    if(!hasDB())return;
    const ds=rowsFn("SELECT DISTINCT trim(depo) v FROM assignments WHERE trim(COALESCE(depo,''))<>'' ORDER BY trim(depo)");
    const vs=rowsFn("SELECT DISTINCT trim(divisi) v FROM assignments WHERE trim(COALESCE(divisi,''))<>'' ORDER BY trim(divisi)");
    const kec=rowsFn("SELECT DISTINCT trim(kecamatan) v FROM customers WHERE trim(COALESCE(kecamatan,''))<>'' ORDER BY trim(kecamatan)");
    const das=rowsFn("SELECT da_code v,COALESCE(nama_da,'') nama_da FROM sales WHERE trim(COALESCE(da_code,''))<>'' ORDER BY COALESCE(display_order,rowid),rowid");
    const hp=rowsFn("SELECT DISTINCT trim(hp) v FROM assignments WHERE trim(COALESCE(hp,''))<>'' ORDER BY CAST(trim(hp) AS INTEGER),trim(hp)");
    const weeks=rowsFn("SELECT DISTINCT trim(minggu) v FROM assignments WHERE trim(COALESCE(minggu,''))<>'' ORDER BY trim(minggu)");
    options('mapDepo','Semua Depo',ds);options('mapDiv','Semua Divisi',vs);options('mapKec','Semua Kecamatan',kec);
    options('mapDA','Semua DA',das.map(x=>({v:x.v,label:`${x.v} — ${x.nama_da}`})));
    options('mapHp','Semua Rute/HP',hp);options('mapMinggu','Semua Pekan/Minggu',weeks);
  }

  // The previous select.value marker could bypass the original global customerWhere binding
  // in some browser/module combinations. Build every IN/OR predicate from the selected arrays.
  function buildCustomerWhere(includeStatus=true){
    const q=$('q')?.value?.trim()||'',w=[],p=[];
    if(q){w.push('(c.customer_code LIKE ? OR c.customer_label LIKE ? OR c.alamat LIKE ? OR c.kecamatan LIKE ? OR a.da_code LIKE ? OR a.nama_da LIKE ?)');p.push(...Array(6).fill('%'+q+'%'));}
    for(const [id,col] of [['fDepo','a.depo'],['fDiv','a.divisi'],['fTeam','a.team'],['fDA','a.da_code'],['fHp','a.hp'],['fMinggu','a.minggu']]){
      const picked=values(id);if(picked.length){w.push(`${col} IN (${picked.map(()=>'?').join(',')})`);p.push(...picked);}
    }
    const districts=values('fKecamatan');
    if(districts.length&&typeof window.v95CustomerDistrictSqlParts==='function'){
      const expr="COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')";
      const parts=window.v95CustomerDistrictSqlParts(expr),groups=[];
      for(const d of districts){
        const display=typeof window.v95CustomerDistrictDisplay==='function'?window.v95CustomerDistrictDisplay(d):d;
        const name=typeof window.v95NormCustomerDistrict==='function'?window.v95NormCustomerDistrict(d):String(d).toUpperCase();
        groups.push(`(${parts.canonical}=? OR ${parts.name}=?)`);p.push(display.toUpperCase(),name);
      }
      w.push('('+groups.join(' OR ')+')');
    }
    if(includeStatus){
      const statuses=values('fStatus'),eligible="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')",groups=[];
      if(statuses.includes('aktif'))groups.push(`(${eligible} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6)`);
      if(statuses.includes('tidak_aktif'))groups.push(`(${eligible} AND CAST(trim(a.hp) AS INTEGER)=7)`);
      if(statuses.includes('tampungan'))groups.push(`(NOT ${eligible})`);
      if(groups.length)w.push('('+groups.join(' OR ')+')');
    }
    return {where:w.length?'WHERE '+w.join(' AND '):'',params:p};
  }
  window.customerWhere=buildCustomerWhere;

  window.loadCustomers=function v95LoadCustomersMultiSafe(){
    if(!hasDB())return;
    const base=buildCustomerWhere(false),filtered=buildCustomerWhere(true);
    const eligible="upper(trim(a.divisi)) IN ('AB2','AB3','AB4','SPC BB')";
    const statuses=values('fStatus'),statusParts=[];
    if(statuses.includes('aktif'))statusParts.push(`(${eligible} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6)`);
    if(statuses.includes('tidak_aktif'))statusParts.push(`(${eligible} AND CAST(trim(a.hp) AS INTEGER)=7)`);
    if(statuses.includes('tampungan'))statusParts.push(`(NOT ${eligible})`);
    const totalExpr=statusParts.length?`COUNT(CASE WHEN (${statusParts.join(' OR ')}) THEN 1 END)`:'COUNT(*)';
    const summary=valFn(`SELECT ${totalExpr} total_n,
      COUNT(DISTINCT CASE WHEN ${eligible} AND CAST(trim(a.hp) AS INTEGER) BETWEEN 1 AND 6 THEN c.customer_code END) active_n,
      COUNT(DISTINCT CASE WHEN ${eligible} AND CAST(trim(a.hp) AS INTEGER)=7 THEN c.customer_code END) route7_n
      FROM assignments a JOIN customers c USING(customer_code) ${base.where}`,base.params);
    const total=Number(summary?.total_n||0),activeN=Number(summary?.active_n||0),route7N=Number(summary?.route7_n||0);
    const currentPage=Math.max(0,Number(page)||0),size=Math.max(1,Number(pageSize)||50);
    const data=rowsFn(`WITH filtered AS (
      SELECT c.customer_code,c.customer_label,c.kecamatan,c.kelurahan,a.da_code,
       COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da,'') AS nama_da,
       COALESCE(NULLIF(trim(a.depo),''),s.depo,'') AS depo,
       COALESCE(NULLIF(trim(a.divisi),''),s.divisi,'') AS divisi,
       a.hp,a.minggu,c.gps,
       COUNT(*) OVER(PARTITION BY COALESCE(NULLIF(trim(a.depo),''),s.depo),COALESCE(NULLIF(trim(a.divisi),''),s.divisi),a.da_code,a.hp,a.minggu,c.kecamatan) kec_count,
       COALESCE(s.display_order,2147483647) sales_order
      FROM assignments a JOIN customers c USING(customer_code)
      LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))
      ${filtered.where}
    )
    SELECT * FROM filtered
    ORDER BY CASE upper(trim(COALESCE(depo,''))) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,
      depo COLLATE NOCASE,
      CASE upper(trim(divisi)) WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 WHEN 'SPC BB' THEN 4 WHEN 'HGT' THEN 5 ELSE 6 END,
      sales_order,CAST(trim(hp) AS INTEGER),hp,CASE WHEN minggu GLOB '[0-9]*' THEN CAST(minggu AS INTEGER) ELSE 999 END,
      minggu,kec_count DESC,kecamatan COLLATE NOCASE,customer_code
    LIMIT ? OFFSET ?`,[...filtered.params,size,currentPage*size]);
    const host=$('customerRows');if(!host)return;
    host.innerHTML=data.map(r=>`<tr><td><a class="link" onclick="showCustomer('${esc(r.customer_code)}')">${esc(r.customer_code)}</a></td><td>${esc(String(r.customer_label||'').replace(String(r.customer_code)+'-',''))}</td><td>${esc(typeof window.v95CustomerDistrictDisplay==='function'?window.v95CustomerDistrictDisplay(r.kecamatan):r.kecamatan)}</td><td>${esc(r.kelurahan)}</td><td>${esc(r.da_code)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.depo)}</td><td>${esc(r.divisi)}</td><td>${esc(r.hp)}</td><td>${esc(r.minggu)}</td><td>${r.gps?`<a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.gps)}">Buka peta</a>`:'-'}</td></tr>`).join('')||'<tr><td colspan="11">Tidak ada data.</td></tr>';
    const start=total?currentPage*size+1:0,end=Math.min((currentPage+1)*size,total);
    if($('customerInfo'))$('customerInfo').textContent=`Menampilkan ${start}–${end} dari ${total.toLocaleString('id-ID')} penugasan`;
    const summaryParts=[];
    for(const id of ['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus']){
      const picked=values(id);if(!picked.length)continue;
      const trigger=$(id)?.nextElementSibling?.querySelector('.v95-multi-trigger-text');
      summaryParts.push(trigger?.textContent||`${picked.length} dipilih`);
    }
    if($('q')?.value.trim())summaryParts.push(`kata: ${$('q').value.trim()}`);
    if($('filterSummary'))$('filterSummary').textContent=`${total.toLocaleString('id-ID')} hasil · Aktif (${activeN.toLocaleString('id-ID')} customer) · Rute 7 (${route7N.toLocaleString('id-ID')} customer) · ${summaryParts.join(' · ')||'Tanpa filter'}`;
    if($('prevPage'))$('prevPage').disabled=currentPage===0;
    if($('nextPage'))$('nextPage').disabled=(currentPage+1)*size>=total;
    lastCustomerQuery=JSON.stringify({where:filtered.where,params:filtered.params});
    window.__v95CustomerFilterApplied=true;
  };

  // If an older Data Customer change handler aborts during a cascading refresh,
  // schedule one guarded fallback render. When the normal handler already ran,
  // the load counter prevents a duplicate query.
  const oldLoadCounter=()=>Number(window.__v95CustomerLoadCounter||0);
  const originalLoad=window.loadCustomers;
  window.loadCustomers=function(...args){window.__v95CustomerLoadCounter=oldLoadCounter()+1;return originalLoad.apply(this,args);};
  ['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus'].forEach(id=>{
    $(id)?.addEventListener('change',()=>{
      const before=oldLoadCounter();
      setTimeout(()=>{if(oldLoadCounter()===before){page=0;window.loadCustomers();}},30);
    },true);
  });

  // Master Sales: use arrays for every multi-filter and aggregate assignment counts in
  // small indexed DA batches after the basic Sales rows are already visible.
  function selectedWhereSales(){
    const w=[],p=[];
    for(const [id,col] of [['salesDepo','s.depo'],['salesDiv','s.divisi'],['salesDA','s.da_code']]){
      const picked=values(id);if(picked.length){w.push(`${col} IN (${picked.map(()=>'?').join(',')})`);p.push(...picked);}
    }
    const statuses=values('salesStatus');
    if(statuses.length){w.push(`COALESCE(NULLIF(upper(trim(s.status_da)),''),CASE WHEN upper(trim(s.divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END) IN (${statuses.map(()=>'?').join(',')})`);p.push(...statuses);}
    const q=$('salesQ')?.value.trim()||'';
    if(q){w.push('(s.da_code LIKE ? OR s.nama_da LIKE ?)');p.push('%'+q+'%','%'+q+'%');}
    return {where:w.length?'WHERE '+w.join(' AND '):'',params:p,q};
  }
  window.loadSales=function v95LoadSalesFast(){
    if(!hasDB())return;
    resetCachesIfDbChanged();
    if(typeof window.ensureSalesStatusColumn==='function')window.ensureSalesStatusColumn();
    const {where,params,q}=selectedWhereSales();
    const list=rowsFn(`SELECT s.* FROM sales s ${where} ORDER BY COALESCE(s.display_order,s.rowid),s.rowid LIMIT 1500`,params);
    const canDrag=!q&&!values('salesDepo').length&&!values('salesDiv').length&&!values('salesDA').length&&!values('salesStatus').length;
    const body=$('salesRows');if(!body)return;
    body.innerHTML=list.map(r=>{
      const code=String(r.da_code||'');const cached=salesAggCache.get(code);
      const count=v=>cached?Number(cached[v]||0).toLocaleString('id-ID'):'…';
      return `<tr draggable="${canDrag?'true':'false'}" data-da="${esc(code)}" class="${canDrag?'sales-draggable':''}">
        <td>${esc(code)}</td><td>${esc(r.nama_da)}</td><td>${esc(r.depo)}</td><td>${esc(r.area)}</td><td>${esc(r.team)}</td><td>${esc(r.divisi)}</td>
        <td>${String(r.status_da|| (typeof window.defaultSalesStatus==='function'?window.defaultSalesStatus(r.divisi):''))==='AKTIF'?'<span class="da-status da-active">AKTIF</span>':'<span class="da-status da-inactive">TIDAK AKTIF</span>'}</td>
        <td>${esc(r.urut)}</td>
        <td data-sales-count="active"><a class="link" data-v95-sales-detail="active" data-da="${esc(code)}" data-name="${esc(r.nama_da)}">${count('active_n')}</a></td>
        <td data-sales-count="route7"><a class="link" data-v95-sales-detail="route7" data-da="${esc(code)}" data-name="${esc(r.nama_da)}">${count('route7_n')}</a></td>
        <td data-sales-count="total"><a class="link" data-v95-sales-detail="total" data-da="${esc(code)}" data-name="${esc(r.nama_da)}">${count('total_n')}</a></td>
        <td><button type="button" class="tiny" onclick="openSalesModal('edit','${esc(code).replace(/'/g,'&#39;')}')">Edit</button> <span class="drag-handle" title="Tarik untuk mengurutkan">⠿</span></td>
      </tr>`;
    }).join('');
    $('salesCount').textContent=`${list.length.toLocaleString('id-ID')} data${list.length?' · menyiapkan hitungan penugasan…':''}${canDrag?' · Seret baris untuk mengurutkan':' · Hapus filter untuk drag & drop'}`;
    if(!body.dataset.v95SalesDetailBound){
      body.dataset.v95SalesDetailBound='1';
      body.addEventListener('click',e=>{const a=e.target.closest('[data-v95-sales-detail]');if(a&&typeof window.showSalesCustomers==='function')window.showSalesCustomers(a.dataset.da,a.dataset.name,a.dataset.v95SalesDetail);});
    }
    const missing=list.map(r=>String(r.da_code||'')).filter(code=>code&&!salesAggCache.has(code));
    const token=++salesRenderToken;
    let offset=0;const batchSize=100;
    function runBatch(){
      if(token!==salesRenderToken)return;
      const part=missing.slice(offset,offset+batchSize);if(!part.length){$('salesCount').textContent=`${list.length.toLocaleString('id-ID')} data${canDrag?' · Seret baris untuk mengurutkan':' · Hapus filter untuk drag & drop'}`;return;}
      const ph=part.map(()=>'?').join(',');
      const aggregate=rowsFn(`SELECT da_code,
        COUNT(DISTINCT CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER) BETWEEN 1 AND 6 THEN customer_code END) active_n,
        COUNT(DISTINCT CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER)=7 THEN customer_code END) route7_n,
        COUNT(DISTINCT CASE WHEN CAST(trim(COALESCE(hp,'')) AS INTEGER) BETWEEN 1 AND 7 THEN customer_code END) total_n
        FROM assignments WHERE da_code IN (${ph}) GROUP BY da_code`,part);
      for(const x of aggregate)salesAggCache.set(String(x.da_code),{active_n:Number(x.active_n)||0,route7_n:Number(x.route7_n)||0,total_n:Number(x.total_n)||0});
      // A DA with no assignment is still cached as zero so it is not queried repeatedly.
      for(const code of part)if(!salesAggCache.has(code))salesAggCache.set(code,{active_n:0,route7_n:0,total_n:0});
      const inPage=new Set(part);
      body.querySelectorAll('tr[data-da]').forEach(tr=>{
        if(!inPage.has(tr.dataset.da))return;const item=salesAggCache.get(tr.dataset.da);if(!item)return;
        tr.querySelector('[data-sales-count="active"] a').textContent=item.active_n.toLocaleString('id-ID');
        tr.querySelector('[data-sales-count="route7"] a').textContent=item.route7_n.toLocaleString('id-ID');
        tr.querySelector('[data-sales-count="total"] a').textContent=item.total_n.toLocaleString('id-ID');
      });
      offset+=part.length;setTimeout(runBatch,0);
    }
    if(missing.length) setTimeout(runBatch,0);
  };

  // Rekap Rute DA: one grouped SQLite scan replaces separate count and district scans.
  window.rrFillFilters=function v95FillRouteRecapFilters(){
    if(!hasDB())return;
    const specs=[
      ['rrDepo','Semua Depo',"SELECT DISTINCT depo v FROM sales WHERE trim(COALESCE(depo,''))<>'' ORDER BY CASE upper(trim(depo)) WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 ELSE 4 END,depo COLLATE NOCASE"],
      ['rrDiv','Semua Divisi',"SELECT DISTINCT divisi v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY CASE divisi WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB4' THEN 3 ELSE 4 END"],
      ['rrTeam','Semua Tim',"SELECT DISTINCT team v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') AND trim(COALESCE(team,''))<>'' ORDER BY team"],
      ['rrDA','Semua DA',"SELECT da_code v FROM sales WHERE divisi IN ('AB2','AB3','AB4','SPC BB') ORDER BY COALESCE(display_order,rowid),rowid"]
    ];
    for(const [id,label,sql] of specs)options(id,label,rowsFn(sql));
  };
  window.rrBuild=function v95BuildRouteRecapFast(){
    if(!hasDB())return;
    resetCachesIfDbChanged();
    const deps=values('rrDepo'),divs=values('rrDiv'),teams=values('rrTeam'),das=values('rrDA');
    const q=String($('rrSearch')?.value||'').trim().toLowerCase();
    const hidden=[...(typeof rrHiddenDA!=='undefined'?rrHiddenDA:[])].map(String);
    const filters=[],p=[];
    filters.push("upper(trim(s.divisi)) IN ('AB2','AB3','AB4','SPC BB')");
    for(const [picked,col] of [[deps,'s.depo'],[divs,'s.divisi'],[teams,'s.team'],[das,'s.da_code']]){
      if(picked.length){filters.push(`${col} IN (${picked.map(()=>'?').join(',')})`);p.push(...picked);}
    }
    if(q){filters.push('(lower(s.da_code) LIKE ? OR lower(s.nama_da) LIKE ? OR lower(s.team) LIKE ?)');p.push('%'+q+'%','%'+q+'%','%'+q+'%');}
    if(hidden.length){filters.push(`s.da_code NOT IN (${hidden.map(()=>'?').join(',')})`);p.push(...hidden);}
    const where=filters.join(' AND ');
    const salesRows=rowsFn(`SELECT s.da_code,s.nama_da,s.team,s.divisi,s.depo,s.urut
      FROM sales s WHERE ${where} ORDER BY COALESCE(s.display_order,s.rowid),s.rowid`,p);
    const body=$('rrBody');if(!body)return;
    if(!body.dataset.v95RrRemoveBound){
      body.dataset.v95RrRemoveBound='1';
      body.addEventListener('click',e=>{
        const btn=e.target.closest('.rr-remove-da');if(!btn)return;
        if(typeof rrHiddenDA!=='undefined')rrHiddenDA.add(btn.dataset.da);
        if(typeof rrSaveHidden==='function')rrSaveHidden();
        if(typeof rrRefreshAddDA==='function')rrRefreshAddDA();
        if(typeof window.rrBuild==='function')window.rrBuild();
      });
    }
    const token=++rrRenderToken;
    const exportBtn=$('rrExport');if(exportBtn)exportBtn.disabled=true;
    body.innerHTML='<tr><td colspan="31" class="empty">Menghitung ringkasan rute dan kecamatan…</td></tr>';
    $('rrCountDA').textContent=salesRows.length.toLocaleString('id-ID');
    $('rrCountAssignments').textContent='…';$('rrStatus').textContent=`Menyiapkan rekap ${salesRows.length.toLocaleString('id-ID')} DA…`;
    setTimeout(()=>{
      if(token!==rrRenderToken)return;
      try{
        const data=rowsFn(`WITH base AS (
          SELECT a.da_code,a.customer_code,CAST(trim(a.hp) AS INTEGER) rute,trim(a.minggu) minggu,
            COALESCE(NULLIF(trim(a.kecamatan),''),'(Kecamatan tidak tercatat)') kecamatan
          FROM assignments a JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code))
          WHERE ${where}
            AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER) BETWEEN 1 AND 6
            AND a.minggu IN ('1-3','2-4','1-2-3-4')
        ), expanded AS (
          SELECT da_code,customer_code,rute,'1-3' pekan,kecamatan FROM base WHERE minggu IN ('1-3','1-2-3-4')
          UNION ALL
          SELECT da_code,customer_code,rute,'2-4' pekan,kecamatan FROM base WHERE minggu IN ('2-4','1-2-3-4')
        ), counts AS (
          SELECT da_code,pekan,rute,COUNT(DISTINCT customer_code) jumlah
          FROM expanded GROUP BY da_code,pekan,rute
        ), districts AS (
          SELECT da_code,pekan,rute,kecamatan,COUNT(DISTINCT customer_code) jumlah
          FROM expanded GROUP BY da_code,pekan,rute,kecamatan
        )
        SELECT 'count' kind,da_code,pekan,rute,'' kecamatan,jumlah FROM counts
        UNION ALL
        SELECT 'district' kind,da_code,pekan,rute,kecamatan,jumlah FROM districts
        ORDER BY kind,da_code,pekan,rute,jumlah DESC,kecamatan COLLATE NOCASE`,p);
        const districtMap=new Map(),countMap=new Map();
        for(const r of data){
          const key=`${r.da_code}|${r.pekan}|${r.rute}`;
          const count=Number(r.jumlah)||0;
          if(r.kind==='count'){countMap.set(key,count);continue;}
          const old=districtMap.get(key);if(!old||count>old.count)districtMap.set(key,{name:r.kecamatan,count});
        }
        const prepared=salesRows.map(d=>{
          const vals=[],destinations=[];let sum=0;
          for(const week of ['1-3','2-4'])for(let route=1;route<=6;route++){
            const key=`${d.da_code}|${week}|${route}`,n=countMap.get(key)||0,dist=districtMap.get(key);
            vals.push(n);sum+=n;destinations.push(dist?`${dist.name} (${dist.count})`:'-');
          }
          return {d,vals,destinations,sum};
        });
        const totalCols=Array(12).fill(0);let grand=0;
        for(const x of prepared){x.vals.forEach((v,i)=>totalCols[i]+=v);grand+=x.sum;}
        $('rrCountAssignments').textContent=grand.toLocaleString('id-ID');
        $('rrStatus').textContent=`${salesRows.length} DA · ${countMap.size.toLocaleString('id-ID')} kombinasi DA-Rute-Pekan`;
        body.innerHTML='';
        const batch=45;let offset=0;
        function paint(){
          if(token!==rrRenderToken)return;
          const chunk=prepared.slice(offset,offset+batch);
          if(chunk.length){
            body.insertAdjacentHTML('beforeend',chunk.map(x=>{
              const d=x.d;
              return `<tr><td><b>${esc(d.da_code)}</b></td><td>${esc(d.nama_da)}</td><td>${esc(d.team)}</td><td>${esc(d.divisi)}</td><td>${esc(d.depo)}</td>${x.vals.map(v=>`<td class="${typeof window.rrColorClass==='function'?window.rrColorClass(v,d.team):''}" style="text-align:center;font-variant-numeric:tabular-nums">${v?v.toLocaleString('id-ID'):'-'}</td>`).join('')}<td style="text-align:center;font-weight:800">${x.sum.toLocaleString('id-ID')}</td>${x.destinations.map(v=>`<td class="rr-destination" title="${esc(v)}">${esc(v)}</td>`).join('')}<td><button type="button" class="rr-remove-da" data-da="${esc(d.da_code)}" style="padding:5px 8px">Keluarkan</button></td></tr>`;
            }).join(''));
            offset+=chunk.length;
            $('rrStatus').textContent=`Merender DA ${Math.min(offset,prepared.length).toLocaleString('id-ID')} dari ${prepared.length.toLocaleString('id-ID')}…`;
            setTimeout(paint,0);return;
          }
          body.insertAdjacentHTML('beforeend',`<tr style="font-weight:800;background:#eaf0fb"><td colspan="5">TOTAL</td>${totalCols.map(v=>`<td style="text-align:center">${v.toLocaleString('id-ID')}</td>`).join('')}<td style="text-align:center">${grand.toLocaleString('id-ID')}</td><td colspan="12"></td><td></td></tr>`);
          $('rrStatus').textContent=`${prepared.length.toLocaleString('id-ID')} DA · ${countMap.size.toLocaleString('id-ID')} kombinasi DA-Rute-Pekan berisi data`;
          if(exportBtn)exportBtn.disabled=false;
        }
        paint();
      }catch(e){
        body.innerHTML=`<tr><td colspan="31" class="empty">Gagal menghitung rekap: ${esc(e.message||e)}</td></tr>`;
        $('rrStatus').textContent='Rekap gagal dihitung.';if(exportBtn)exportBtn.disabled=false;
      }
    },0);
  };

  // Make the first page visit populate only the filters required by that module.
  // The old global fillFilters() performed a dozen unrelated DISTINCT scans on first open.
  if(typeof window.setPage==='function'&&!window.__v95PerformanceSetPageWrapped){
    window.__v95PerformanceSetPageWrapped=true;
    const previousSetPage=window.setPage;
    window.setPage=function(pageName,...args){
      if(hasDB()){
        resetCachesIfDbChanged();
        if(['customers','sales','cover','mapPage','myMapsPage','routeRecap'].includes(pageName))window.__v95BaseFiltersReady=true;
        if(pageName==='customers')ensureCustomerFilterOptions();
        else if(pageName==='sales')ensureSalesFilterOptions();
        else if(pageName==='cover'){
          const depots=rowsFn("SELECT DISTINCT depo v FROM area_cover WHERE trim(COALESCE(depo,''))<>'' ORDER BY depo");options('coverDepo','Semua Depo',depots);
        }else if(pageName==='mapPage')ensureMapFilterOptions();
      }
      return previousSetPage.apply(this,[pageName,...args]);
    };
  }

  // The multi-filter select controls are created before/after page navigation;
  // ensure their labels refresh when their native option lists are rebuilt.
  if(typeof window.v95MultiFilterValues==='function'){
    ['fDepo','fDiv','fTeam','fDA','fKecamatan','fHp','fMinggu','fStatus','salesDepo','salesDiv','salesDA','salesStatus','rrDepo','rrDiv','rrTeam','rrDA'].forEach(id=>{
      const el=$(id);if(el){el.dispatchEvent(new Event('v95-filter-refresh'));}
    });
  }
})();
