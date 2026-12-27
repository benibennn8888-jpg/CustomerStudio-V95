/* Move Route: prefer active ASIS assignment from the target DA's own division.
   Warn visually when the customer is already covered by another DA in that division. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root&&root.document)api.install(root);
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';

  function normCode(value){
    return String(value??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
  }
  function normDivision(value){
    return String(value??'').trim().toUpperCase().replace(/\s+/g,' ');
  }
  function normWeek(value){
    const week=String(value??'').trim().toUpperCase()
      .replace(/[–—−]/g,'-').replace(/\s+/g,'')
      .replace(/^PEKAN/,'').replace(/^P(?=\d)/,'');
    if(['1-3','1,3','1/3'].includes(week))return '1-3';
    if(['2-4','2,4','2/4'].includes(week))return '2-4';
    if(['1-2-3-4','1,2,3,4','1/2/3/4','1234','1-4','ALL','SEMUA'].includes(week))return 'ALL';
    return week;
  }
  function weekRank(assignmentWeek,targetWeek){
    const current=normWeek(assignmentWeek),target=normWeek(targetWeek);
    if(current===target)return 0;
    if(current==='ALL')return 1;
    if(target==='ALL'&&current!=='')return 2;
    return 3;
  }
  function activeRoute(value){
    const route=Number(String(value??'').trim());
    return Number.isInteger(route)&&route>=1&&route<=6;
  }
  function selectSameDivisionAssignment(assignments,options={}){
    const targetDa=normCode(options.targetDa);
    const targetDivision=normDivision(options.targetDivision);
    const targetWeek=normWeek(options.targetWeek);
    if(!targetDa||!targetDivision)return null;
    const all=assignments||[];
    // If the target DA already has an active assignment, the caller's normal
    // DA-specific match remains authoritative; this is not a same-division conflict.
    if(all.some(row=>normCode(row.da_code)===targetDa&&activeRoute(row.hp)))return null;
    const list=all.filter(row=>
      normCode(row.da_code)!==targetDa&&
      normDivision(row.effective_divisi||row.divisi)===targetDivision&&
      activeRoute(row.hp)
    );
    if(!list.length)return null;
    list.sort((a,b)=>
      weekRank(a.minggu,targetWeek)-weekRank(b.minggu,targetWeek)||
      (Number(a.sales_urut??a.urut)||999999)-(Number(b.sales_urut??b.urut)||999999)||
      Number(b.assignment_id||0)-Number(a.assignment_id||0)
    );
    return list[0]||null;
  }
  function weekFlags(value){
    const week=normWeek(value);
    if(week==='1-3')return ['yes','no','yes','no'];
    if(week==='2-4')return ['no','yes','no','yes'];
    if(week==='ALL')return ['yes','yes','yes','yes'];
    return ['no','no','no','no'];
  }
  function classifyProcess(currentProcess,sameDivisionCover){
    return sameDivisionCover?'PW':String(currentProcess||'');
  }
  function applySameDivisionProcess(detail,row){
    if(!detail||!detail.same_division_cover)return detail;
    detail.proses=classifyProcess(detail.proses,true);
    if(Array.isArray(row))row[25]='PW';
    return detail;
  }

  function statusDetail(assignment,targetDa,targetDivision){
    return 'Customer sudah memiliki penugasan aktif pada DA '+String(assignment.da_code||'')+
      ' di divisi '+targetDivision+
      ' (Rute '+String(assignment.hp||'-')+' · Pekan '+String(assignment.minggu||'-')+
      '). DA tujuan usulan: '+targetDa+'. Periksa agar tidak terjadi dobel cover dalam satu divisi.';
  }

  function install(win){
    if(win.__cdsMoveRouteDivisionPriorityInstalled)return;
    win.__cdsMoveRouteDivisionPriorityInstalled=true;
    const style=win.document.createElement('style');
    style.id='cds-moveroute-division-priority-style';
    style.textContent='#moveRoutePage .mv-db-same-division{display:inline-block;border-radius:999px;padding:4px 9px;background:#dbeafe;color:#1d4ed8;border:1px solid #93c5fd;font-size:10px;font-weight:850;white-space:normal}'+
      '#moveRoutePage tr.mv-same-division-row td{background:#eff6ff!important}'+
      '#moveRoutePage tr.mv-same-division-row td:nth-child(12){box-shadow:inset 0 0 0 1px #bfdbfe}'+'#moveRoutePage .mv-PW{color:#1d4ed8}';
    win.document.head.appendChild(style);

    function query(sql,params){
      if(typeof win.rows!=='function')return [];
      return win.rows(sql,params||[])||[];
    }
    function getPreferredSameDivision(code,targetDa,targetWeek){
      const sales=query(
        'SELECT da_code,divisi,depo FROM sales '+
        'WHERE upper(trim(da_code))=upper(trim(?)) ORDER BY rowid LIMIT 1',
        [targetDa]
      )[0];
      const targetDivision=normDivision(sales?.divisi);
      if(!targetDivision)return null;
      const candidates=query(
        'SELECT a.*,'+
          "COALESCE(NULLIF(trim(s.divisi),''),NULLIF(trim(a.divisi),''),'') AS effective_divisi,"+
          "COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),''),'') AS resolved_depo,"+
          'COALESCE(s.urut,a.urut,999999) AS sales_urut,s.nama_da AS sales_name '+
        'FROM assignments a '+
        'LEFT JOIN sales s ON upper(trim(s.da_code))=upper(trim(a.da_code)) '+
        'WHERE trim(a.customer_code)=trim(?) '+
          "AND CAST(COALESCE(NULLIF(trim(a.hp),''),'0') AS INTEGER) BETWEEN 1 AND 6 "+
        'ORDER BY a.assignment_id DESC',
        [code]
      );
      const selected=selectSameDivisionAssignment(candidates,{
        targetDa:targetDa,targetDivision:targetDivision,targetWeek:targetWeek
      });
      return selected?{assignment:selected,targetDivision:targetDivision,sales:sales}:null;
    }
    function enrichResult(result,item){
      if(!result||!result.detail||!item)return result;
      const detail=result.detail;
      const targetDa=String(detail.target_da||item.da||'').trim();
      const currentAsisDa=normCode(detail.asis_da);
      // Preserve any assignment already belonging to the requested DA. This
      // priority is a fallback only when the proposed DA has no assignment.
      if(!targetDa||currentAsisDa===normCode(targetDa))return result;
      let preferred=null;
      try{preferred=getPreferredSameDivision(detail.code||item.code,targetDa,detail.target_week||item.week);}
      catch(error){console.warn('Lookup DA Asis divisi yang sama gagal:',error);return result;}
      if(!preferred)return result;
      const assignment=preferred.assignment;
      const daAsis=String(assignment.da_code||'').trim();
      if(!daAsis||normCode(daAsis)===normCode(targetDa))return result;

      detail.asis_assignment_id=assignment.assignment_id||null;
      detail.asis_da=daAsis;
      detail.asis_route=String(assignment.hp??'').trim();
      detail.asis_week=String(assignment.minggu??'').trim();
      detail.asis_depo=assignment.resolved_depo||assignment.depo||preferred.sales?.depo||'';
      detail.asis_divisi=preferred.targetDivision;
      detail.same_division_cover=true;
      detail.same_division_cover_da=daAsis;
      detail.same_division_cover_route=detail.asis_route;
      detail.same_division_cover_week=detail.asis_week;
      detail.same_division_cover_division=preferred.targetDivision;
      detail.customer_status_label='Garap DA 1 divisi';
      detail.customer_status_detail=statusDetail(assignment,targetDa,preferred.targetDivision);
      applySameDivisionProcess(detail,result.row);

      if(Array.isArray(result.row)){
        const asisSite=typeof win.mvSiteFromDepot==='function'?win.mvSiteFromDepot(detail.asis_depo):'';
        if(asisSite)result.row[5]=asisSite;
        detail.asis_site=result.row[5]||detail.asis_site||'';
        result.row[7]=daAsis;
        result.row[8]=1;
        result.row[9]=detail.asis_route;
        result.row[10]=0;
        weekFlags(detail.asis_week).forEach((flag,index)=>{result.row[11+index]=flag;});
      }
      return result;
    }

    // New proposals use the division-aware ASIS selection before being saved.
    if(typeof win.mvBuildResult==='function'){
      const originalBuild=win.mvBuildResult;
      win.mvBuildResult=function(item){
        return enrichResult(originalBuild.apply(this,arguments),item);
      };
    }

    // Normalize legacy and new same-division records to PW before any
    // history counts, export eligibility, or apply eligibility are calculated.
    if(typeof win.mvGetFilteredHistory==='function'){
      const originalGetFilteredHistory=win.mvGetFilteredHistory;
      win.mvGetFilteredHistory=function(){
        const records=originalGetFilteredHistory.apply(this,arguments)||[];
        records.forEach(record=>{
          if(record?.detail?.same_division_cover)
            applySameDivisionProcess(record.detail,record.row);
        });
        return records;
      };
    }

    function paintSameDivisionStatuses(){
      const body=win.document.getElementById('mvHistoryBody');
      if(!body||typeof win.mvGetFilteredHistory!=='function')return;
      let records=[];
      try{records=win.mvGetFilteredHistory()||[];}catch(_){return;}
      records.forEach((record,index)=>{
        const detail=record?.detail||{};
        if(!detail.same_division_cover)return;
        const tr=body.children[index];
        const cell=tr?.children?.[11];
        if(!tr||!cell)return;
        tr.classList.add('mv-same-division-row');
        const title=String(detail.customer_status_detail||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
        cell.innerHTML='<span class="mv-db-same-division" title="'+title+'">⚠ Garap DA 1 divisi</span>';
      });
    }
    if(typeof win.mvShowHistory==='function'){
      const originalShow=win.mvShowHistory;
      win.mvShowHistory=function(){
        const result=originalShow.apply(this,arguments);
        paintSameDivisionStatuses();
        const records=typeof win.mvGetFilteredHistory==='function'?win.mvGetFilteredHistory():[];
        const pwCount=records.filter(record=>String(record?.detail?.proses||'').toUpperCase()==='PW').length;
        const summary=win.document.getElementById('mvHistorySummary');
        if(summary&&pwCount){
          const pill='<span class="mv-pill mv-PW">PW '+pwCount+'</span>';
          if(!summary.innerHTML.includes('mv-PW')){
            const prBadgeEnd=summary.innerHTML.indexOf('</span>',summary.innerHTML.indexOf('mv-pill mv-PR'));
            if(prBadgeEnd>=0)summary.innerHTML=summary.innerHTML.slice(0,prBadgeEnd+7)+' '+pill+summary.innerHTML.slice(prBadgeEnd+7);
          }
        }
        return result;
      };
    }

    // Applying a CR/PR for a customer already covered by another DA in the
    // same division requires an explicit confirmation to avoid accidental duplication.
    win.document.addEventListener('click',event=>{
      const button=event.target?.closest?.('#mvApplyToCustomer');
      if(!button||typeof win.mvGetFilteredHistory!=='function')return;
      let records=[];
      try{records=win.mvGetFilteredHistory()||[];}catch(_){return;}
      const conflicts=records.filter(record=>
        record?.detail?.same_division_cover&&
        ['CR','PR'].includes(String(record.detail.proses||'').toUpperCase())&&
        !record?._dbCheck?.match&&!record.detail?.data_applied
      );
      if(!conflicts.length)return;
      const summary=conflicts.slice(0,8).map(record=>{
        const d=record.detail||{};
        return d.code+' · sudah digarap DA '+d.asis_da+' ('+d.same_division_cover_division+')';
      }).join('\n');
      const approved=win.confirm(
        'PERINGATAN DOBEL COVER DALAM SATU DIVISI\n\n'+
        conflicts.length+' customer sudah memiliki penugasan aktif pada DA lain dalam divisi yang sama.\n\n'+
        summary+
        (conflicts.length>8?'\n…dan '+(conflicts.length-8)+' customer lainnya.':'')+
        '\n\nMelanjutkan penerapan dapat menambah penugasan ganda. Tetap lanjutkan?'
      );
      if(!approved){
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    },true);

    if(typeof win.mvShowHistory==='function'&&win.document.getElementById('mvHistoryDate')?.value){
      try{paintSameDivisionStatuses();}catch(_){}
    }
    win.CDS_V95_MOVEROUTE_DIVISION_PRIORITY=api;
  }

  return Object.freeze({
    normCode,normDivision,normWeek,weekRank,activeRoute,
    selectSameDivisionAssignment,weekFlags,classifyProcess,applySameDivisionProcess,statusDetail,install
  });
});
