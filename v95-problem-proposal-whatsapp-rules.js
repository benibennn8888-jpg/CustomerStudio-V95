(function(root,factory){
const api=factory(); if(typeof module!=='undefined'&&module.exports)module.exports=api; if(root)root.CDS_V95_PROBLEM_PROPOSAL_WHATSAPP_RULES=api;
})(typeof window!=='undefined'?window:globalThis,function(){
'use strict';
function detectDepot(value){const text=String(value||'').toLowerCase();if(/\b(?:depo\s*)?(?:pwk|purwokerto)\b/.test(text))return 'PWK';if(/\b(?:depo\s*)?(?:clc|clp|cilacap)\b/.test(text))return 'CLC';return '';}
function normalizeDaCode(value,depot){const code=String(value??'').trim().replace(/\.0$/,'').replace(/\s+/g,'').toUpperCase();if(/^22[A-Z]{2}\d{2}$/.test(code)||/^\d{6}$/.test(code))return code;if(/^\d{3}$/.test(code))return '221'+code;if(/^\d{2}$/.test(code))return depot==='PWK'?'2213'+code:depot==='CLC'?'2212'+code:'';return '';}
function normalizeText(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function extractDaContext(line){const match=String(line||'').match(/\bda\b/i);if(!match)return null;const tail=String(line).slice(match.index+match[0].length);const tokens=tail.match(/(?<!\d)(?:22[A-Z]{2}\d{2}|\d{6}|\d{3}|\d{2})(?!\d)/gi)||[];const unique=Array.from(new Set(tokens.map(x=>String(x).toUpperCase())));const name=tail.replace(/(?<!\d)(?:22[A-Z]{2}\d{2}|\d{6}|\d{3}|\d{2})(?!\d)/gi,' ').replace(/\b(?:tobe|tujuan|baru|asal|usulan|og|dan|atau)\b/gi,' ').replace(/[\/&|,;:#=()\-]+/g,' ').replace(/\s+/g,' ').trim();return {tokens:unique,name};}
function cleanCustomerLabel(line,code){let value=String(line||'').replace(/\([^)]*\)/g,' ');value=value.replace(new RegExp('(?<!\\d)'+String(code)+'(?!\\d)','g'),' ');value=value.replace(/\b(?:hapus|usulan|toko)\b/gi,' ').replace(/[\/|,:;()\-]+/g,' ').replace(/\s+/g,' ').trim();return value;}
function inlineReason(line){const text=String(line||'');const parentheses=Array.from(text.matchAll(/\(([^)]*)\)/g));if(parentheses.length)return parentheses[parentheses.length-1][1].trim();const marker=/(?:hapus|ket(?:erangan)?\.?|tutup|bangkrut|kecewa|tidak\s*potensi|kemampuan|dropsize|alih\s+usaha|tidak\s+mau\s+update\s+ktp|fiktif|blacklist|ltt|toko\s+kasus)/i.exec(text);return marker?text.slice(marker.index).trim():'';}
function parse(value){
 const lines=String(value||'').replace(/\r/g,'').split('\n');
 const context={depot:'',daTokens:[],daName:''};
 const items=[],errors=[];
 let pending=null,pendingReason='';
 lines.forEach((raw,index)=>{
  const line=String(raw||'').trim();
  if(!line)return;
  const depot=detectDepot(line);
  if(depot)context.depot=depot;
  const daContext=extractDaContext(line);
  if(daContext){
   context.daTokens=daContext.tokens;
   context.daName=daContext.name;
  }
  if(/\b(?:pak\s*)?mohon\s+persetujuan\b/i.test(line)){
   pending=null;
   pendingReason='';
  }
  const customerCodes=Array.from(new Set(Array.from(line.matchAll(/(?<!\d)(\d{8})(?!\d)/g)).map(match=>match[1])));
  if(customerCodes.length){
   customerCodes.forEach(code=>{
    const item={
     customerCode:code,
     customerLabel:cleanCustomerLabel(line,code),
     depot:context.depot,
     daTokens:context.daTokens.slice(),
     daName:context.daName,
     rawReason:inlineReason(line)||pendingReason,
     sourceLine:index+1,
     sourceText:line
    };
    items.push(item);
    pending=item;
   });
   pendingReason='';
   return;
  }
  // In common WhatsApp captions, the DA's six-digit sales code is sent
  // on its own line (without the word "DA"). Attach it to the current
  // customer and keep it as context for subsequent customer rows.
  if(/^\d{6}$/.test(line)){
   const daCode=line.toUpperCase();
   if(!context.daTokens.some(code=>String(code).toUpperCase()===daCode))context.daTokens.push(daCode);
   context.daName='';
   if(pending){
    if(!Array.isArray(pending.daTokens))pending.daTokens=[];
    if(!pending.daTokens.some(code=>String(code).toUpperCase()===daCode))pending.daTokens.push(daCode);
    pending.daName='';
   }
   return;
  }
  const ket=line.match(/^\s*ket(?:erangan)?\.?\s*[:=-]?\s*(.*)$/i);
  if(ket){
   const reason=String(ket[1]||'').trim();
   if(pending)pending.rawReason=reason;
   else if(reason)pendingReason=reason;
   return;
  }
  const reason=inlineReason(line);
  if(reason){
   if(pending)pending.rawReason=reason;
   else pendingReason=reason;
  }
  if(/\bterima\s*kasih\b/i.test(line))pending=null;
 });
 if(!items.length)errors.push({line:0,message:'Tidak menemukan kode customer 8 digit pada teks WhatsApp.'});
 return {items,errors};
}
function stripLeadingNoise(value){return String(value||'').replace(/^\s*ket(?:erangan)?\.?\s*[:=-]?\s*/i,'').replace(/\b(?:hapus|mohon\s+persetujuan|usulan)\b/gi,' ').replace(/^[\s,;:|.\-]+|[\s,;:|.\-]+$/g,'').replace(/\s+/g,' ').trim();}
function cleanOther(value){return String(value||'').replace(/^[\s,;:|.\-]+|[\s,;:|.\-]+$/g,'').replace(/\s+/g,' ').trim();}
function formatWibDate(value){
 const date=new Date(value);
 if(!value||Number.isNaN(date.getTime()))return 'waktu tidak tersedia';
 const datePart=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'numeric'}).format(date);
 const timePart=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
 const normalizedTime=timePart.replace(/\./g,':');
 return datePart+' '+normalizedTime;
}
function getProposalDaCode(row){
 if(!row)return '';
 if(row.sale&&row.sale.da_code!=null)return String(row.sale.da_code).trim().toUpperCase();
 if(row.proposed_da_code!=null)return String(row.proposed_da_code).trim().toUpperCase();
 if(row.da_code!=null)return String(row.da_code).trim().toUpperCase();
 if(row.raw!=null)return String(row.raw).trim().toUpperCase();
 return '';
}
function annotateDaRows(daRows,historyRows){
 const latestByCode=new Map();
 (Array.isArray(historyRows)?historyRows:[]).forEach(row=>{
  const code=getProposalDaCode(row);
  if(code){const current=latestByCode.get(code);const currentTime=current&&current.created_at?Date.parse(current.created_at):0;const nextTime=row&&row.created_at?Date.parse(row.created_at):0;if(!current||nextTime>currentTime)latestByCode.set(code,row);}
 });
 return (Array.isArray(daRows)?daRows:[]).map(row=>{
  const existing=latestByCode.get(getProposalDaCode(row))||null;
  return Object.assign({},row,{
   existingProposal:existing,
   duplicateAt:existing&&existing.created_at?existing.created_at:null,
   isDuplicate:!!existing
  });
 });
}
function getNewDaRows(daRows,historyRows){
 const existing=new Set((Array.isArray(historyRows)?historyRows:[]).map(getProposalDaCode).filter(Boolean));
 const seen=new Set();
 return (Array.isArray(daRows)?daRows:[]).filter(row=>{
  const code=getProposalDaCode(row);
  if(!code||existing.has(code)||seen.has(code))return false;
  seen.add(code);return true;
 });
}
function isNoPotentialCategory(value){
 const reason=String(value||'').trim().toLowerCase();
 return reason==='tidak potensi'||reason==='tidak potensi satu divisi';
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
 const codes=new Set();
 records.forEach(record=>{const code=normalizeDaCode(record&&record.proposed_da_code,'');if(code)codes.add(code);});
 (Array.isArray(additionalDaCodes)?additionalDaCodes:[additionalDaCodes]).forEach(value=>{const code=normalizeDaCode(value,'');if(code)codes.add(code);});
 let category=existingCategory||String(incomingCategory||'').trim();
 if(isNoPotentialCategory(category))category=codes.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';
 return {category,existingCategory,locked:!!existingCategory,daCount:codes.size,source:existingCategory?'history':'incoming'};
}
function isNoPotentialCategory(value){return ['tidak potensi','tidak potensi satu divisi'].includes(String(value||'').trim().toLowerCase());}
function prepareCustomerCategoryChoice(history,incomingCategory,additionalDaCodes,choice){
 const records=Array.isArray(history)?history.slice():[];
 records.sort((a,b)=>{const at=a&&a.created_at?Date.parse(a.created_at):NaN;const bt=b&&b.created_at?Date.parse(b.created_at):NaN;if(Number.isFinite(at)&&Number.isFinite(bt))return at-bt;if(Number.isFinite(at))return -1;if(Number.isFinite(bt))return 1;return 0;});
 const first=records.find(record=>String(record&&record.problem_reason||'').trim());
 const firstCategory=first?String(first.problem_reason).trim():'';
 const incoming=String(incomingCategory||'').trim();
 const equivalent=isNoPotentialCategory(firstCategory)&&isNoPotentialCategory(incoming);
 const conflict=!!firstCategory&&!!incoming&&firstCategory!==incoming&&!equivalent;
 const requiresChoice=conflict&&choice!=='first'&&choice!=='new';
 const selected=conflict?(choice==='first'?firstCategory:choice==='new'?incoming:''):(firstCategory||incoming);
 const codes=new Set(records.map(row=>normalizeDaCode(row&&row.proposed_da_code,'')).filter(Boolean));
 (Array.isArray(additionalDaCodes)?additionalDaCodes:[additionalDaCodes]).forEach(value=>{const code=normalizeDaCode(value,'');if(code)codes.add(code);});
 let category=selected;if(isNoPotentialCategory(category))category=codes.size>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';
 return {firstCategory,incomingCategory:incoming,conflict,requiresChoice,choice:conflict?choice:'',selectedCategory:selected,category,daCount:codes.size,locked:false,source:conflict?(choice==='first'?'first':choice==='new'?'new':'choice-required'):(firstCategory?'history':'incoming')};
}
function classifyReason(rawReason,daCount){const source=stripLeadingNoise(rawReason);const lower=source.toLowerCase();if(!source)return {category:'',otherReason:'',isNoPotential:false};const noPotential=/tidak\s*potensi|kemampuan.{0,40}\bdown\b|tidak\s*mampu.{0,35}dropsize|dropsize/i.test(source);if(noPotential){let other=source;if(/^tidak\s*potensi(?:\s*satu\s*divisi)?[.! ]*$/i.test(source)||/^toko\s+tidak\s*potensi[.! ]*$/i.test(source))other='Tidak mampu minimal dropsize';else if(/tidak\s*mampu.{0,35}dropsize/i.test(source))other=source.replace(/^toko\s+/i,'');const category=Number(daCount)>1?'Tidak Potensi':'Tidak Potensi Satu Divisi';return {category,otherReason:cleanOther(other),isNoPotential:true};}
if(/\bbangkrut\b/i.test(lower)){let other=source.replace(/^toko\s+/i,'').replace(/\btutup\s+bangkrut\b/i,'').replace(/\bbangkrut\b/i,'');return {category:'Bangkrut',otherReason:cleanOther(other),isNoPotential:false};}
if(/\b(?:tutup\s+permanen|toko\s+tutup|tutup\s+sejak|tutup\s+lama)\b/i.test(lower)){let other=source.replace(/^toko\s+/i,'').replace(/\bpermanen\b/i,'');other=cleanOther(other);if(/^tutup$/i.test(other))other='';return {category:'Tutup Permanen',otherReason:other,isNoPotential:false};}
if(/\btoko\s+kecewa\b|\bkecewa\b/i.test(lower))return {category:'Toko Kecewa',otherReason:cleanOther(source.replace(/^toko\s+kecewa\b/i,'')),isNoPotential:false};
if(/\balih\s+usaha\b/i.test(lower))return {category:'Alih Usaha',otherReason:source,isNoPotential:false};
if(/tidak\s+mau\s+update\s+ktp|update\s+ktp/i.test(lower))return {category:'Tidak Mau Update KTP',otherReason:cleanOther(source.replace(/^toko\s+/i,'').replace(/tidak\s+mau\s+update\s+ktp/i,'')),isNoPotential:false};
if(/\btoko\s+kasus\b|\bkasus\b/i.test(lower))return {category:'Toko Kasus',otherReason:cleanOther(source.replace(/^toko\s+kasus\b/i,'')),isNoPotential:false};
if(/\bfiktif\b/i.test(lower))return {category:'Fiktif',otherReason:cleanOther(source.replace(/\bfiktif\b/i,'')),isNoPotential:false};
if(/\bblacklist\b/i.test(lower))return {category:'Blacklist',otherReason:cleanOther(source.replace(/\bblacklist\b/i,'')),isNoPotential:false};
if(/\bltt\b/i.test(lower))return {category:'LTT',otherReason:cleanOther(source.replace(/\bltt\b/i,'')),isNoPotential:false};
return {category:'',otherReason:source,isNoPotential:false};}
return Object.freeze({detectDepot,normalizeDaCode,normalizeText,extractDaContext,cleanCustomerLabel,parse,classifyReason,annotateDaRows,getNewDaRows,formatWibDate,isNoPotentialCategory,resolveCustomerCategory,prepareCustomerCategoryChoice});
});
