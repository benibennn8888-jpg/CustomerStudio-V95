/* CustomerStudio V95 — second Problem Proposal input method: paste WhatsApp text.
 * Existing one-customer manual input remains unchanged.
 */
(function(root){
'use strict';
if(root.__v95ProblemProposalWhatsAppInputV1)return;
root.__v95ProblemProposalWhatsAppInputV1=true;
const RULES=root.CDS_V95_PROBLEM_PROPOSAL_WHATSAPP_RULES;
const REASON_REFERENCE=root.CDS_V95_PROBLEM_REASON_REFERENCE;
if(!RULES){console.error('WhatsApp Problem Proposal rules are not loaded.');return;}
const PANEL_ID='v95ProblemProposalWhatsAppTool';
const REASONS=['Tutup Permanen','Bangkrut','Alih Usaha','Toko Kecewa','Tidak Mau Update KTP','Tidak Potensi','Tidak Potensi Satu Divisi','Toko Kasus','Fiktif','Blacklist','LTT'];
const $=id=>document.getElementById(id);
const esc=value=>typeof v95Esc==='function'?v95Esc(value):String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=value=>RULES.normalizeText(value);
let groups=[],sales=[],salesByCode=new Map(),parsedErrors=[],isBusy=false,uploadedFiles=[],historyMap=new Map(),historyLoaded=false,historyError='',reasonReferenceMap=new Map(),reasonReferenceError='';
function status(message,error){const el=$('v95ProblemWhatsAppStatus');if(el){el.textContent=message||'';el.style.color=error?'var(--danger,#b42318)':'var(--muted)';}}
function activeSales(){
 if(typeof ensureSalesStatusColumn==='function')ensureSalesStatusColumn();
 return rows("SELECT da_code,nama_da,depo,area,team,divisi,urut,status_da FROM sales WHERE COALESCE(NULLIF(upper(trim(status_da)),''),CASE WHEN upper(trim(divisi)) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF' ELSE 'TIDAK AKTIF' END)='AKTIF' ORDER BY COALESCE(display_order,2147483647),da_code");
}
function saleByName(name){
 const wanted=norm(name);if(!wanted)return null;
 const candidates=sales.filter(row=>{const full=norm(row.nama_da);return full===wanted||full.startsWith(wanted+' ')||wanted.startsWith(full+' ')||full.includes(wanted)||wanted.includes(full);});
 return candidates.length===1?candidates[0]:null;
}
function saleByInput(value,depot){
 const text=String(value||'').trim();
 const codeMatch=text.match(/^(22[A-Za-z]{2}\d{2}|\d{6}|\d{3}|\d{2})\b/i)||text.match(/\b(22[A-Za-z]{2}\d{2}|\d{6})\b/i);
 if(codeMatch){const code=RULES.normalizeDaCode(codeMatch[1],depot);return code?salesByCode.get(code.toUpperCase())||null:null;}
 return saleByName(text);
}
function resolveInitialDa(group,item){
 const codes=Array.from(new Set((item.daTokens||[]).map(token=>RULES.normalizeDaCode(token,item.depot)).filter(Boolean)));
 if(codes.length){codes.forEach(code=>group.daRows.push({raw:code,sale:salesByCode.get(code.toUpperCase())||null}));return;}
 const byName=saleByName(item.daName);
 if(byName)group.daRows.push({raw:String(byName.da_code),sale:byName});
 else group.daRows.push({raw:item.daName||'',sale:null});
}
function refreshNoPotentialCategory(group){
 if(!group)return;
 const codes=group.daRows.map(row=>String(row.sale&&row.sale.da_code||RULES.normalizeDaCode(row.raw,group.depot)||row.raw||'').trim().toUpperCase()).filter(Boolean);
 const decision=RULES.prepareCustomerCategoryChoice(historyMap.get(group.code)||[],group.incomingCategory||group.category,codes,group.categoryChoice);
 group.categoryDecision=decision;group.categoryFirst=decision.firstCategory||'';group.categoryConflict=!!decision.conflict;group.categoryNeedsChoice=!!decision.requiresChoice;
 group.category=decision.category||group.incomingCategory||group.category;
 group.categoryLocked=false;group.isNoPotential=RULES.isNoPotentialCategory(group.category);
}
function mergeParsedItems(items){
 const map=new Map();
 for(const item of items){
  let group=map.get(item.customerCode);
  if(!group){group={code:item.customerCode,label:item.customerLabel||item.customerCode,customer:null,depot:item.depot||'',daRows:[],rawReasons:[],category:'',incomingCategory:'',categoryChoice:'',categoryFirst:'',categoryNeedsChoice:false,categoryDecision:null,categoryManuallySelected:false,referenceMatched:false,otherReason:'',file:null,fileName:'',sourceLines:[],reasonConflict:false,saveState:'',isNoPotential:false};map.set(item.customerCode,group);}
  if(item.customerLabel&&!group.label)group.label=item.customerLabel;
  if(item.depot&&!group.depot)group.depot=item.depot;
  if(item.rawReason&&!group.rawReasons.includes(item.rawReason))group.rawReasons.push(item.rawReason);
  group.sourceLines.push(item.sourceLine);
  const temp={daRows:[]};resolveInitialDa(temp,item);
  for(const row of temp.daRows){
   const key=row.sale?String(row.sale.da_code).toUpperCase():String(row.raw||'').toUpperCase();
   if(!group.daRows.some(x=>(x.sale&&String(x.sale.da_code).toUpperCase()||String(x.raw||'').toUpperCase())===key))group.daRows.push(row);
  }
 }
 const result=Array.from(map.values());
 result.forEach(group=>{group.reasonConflict=group.rawReasons.length>1;if(group.reasonConflict){group.category='';group.incomingCategory='';group.otherReason='';group.isNoPotential=false;return;}const daCount=new Set(group.daRows.map(row=>String(row.sale&&row.sale.da_code||RULES.normalizeDaCode(row.raw,group.depot)||row.raw||'').trim().toUpperCase()).filter(Boolean)).size||1;const classified=RULES.classifyReason(group.rawReasons[0]||'',daCount);group.category=classified.category;group.incomingCategory=classified.category;group.otherReason=classified.otherReason;group.isNoPotential=classified.isNoPotential;refreshNoPotentialCategory(group);});
 return result;
}
function queryCustomerMaster(){
 if(!groups.length||typeof rows!=='function')return;
 const codes=groups.map(group=>group.code),placeholders=codes.map(()=>'?').join(',');
 const found=rows('SELECT customer_code,customer_label,status_customer,kecamatan,kelurahan,alamat FROM customers WHERE customer_code IN ('+placeholders+')',codes)||[];
 const map=new Map(found.map(row=>[String(row.customer_code),row]));
 groups.forEach(group=>{group.customer=map.get(group.code)||null;if(group.customer){const label=String(group.customer.customer_label||'').trim();if(label)group.label=label.replace(new RegExp('^'+group.code+'[-\\s]*','i'),'').trim()||group.label;}});
}
function salesDatalist(){
 return '<datalist id="v95ProblemWhatsAppSalesList">'+sales.map(row=>'<option value="'+esc(String(row.da_code||'')+' · '+(row.nama_da||''))+'"></option>').join('')+'</datalist>';
}
function reasonOptions(value){return '<option value="">Pilih keterangan toko bermasalah…</option>'+REASONS.map(reason=>'<option value="'+esc(reason)+'" '+(reason===value?'selected':'')+'>'+esc(reason)+'</option>').join('');}

function renderDaRows(group,index){
 if(!group.daRows.length)group.daRows.push({raw:'',sale:null});
 return group.daRows.map((row,rowIndex)=>{
  if(row.sale){
   const code=String(row.sale.da_code||'');
   const duplicate=!!row.isDuplicate;
   const note=duplicate
    ?'<small class="v95-wa-da-status v95-wa-da-duplicate">Sudah diinput tanggal '+esc(RULES.formatWibDate(row.duplicateAt||row.existingProposal&&row.existingProposal.created_at))+' WIB</small>'
    :historyLoaded?'<small class="v95-wa-da-status v95-wa-da-new">Belum pernah diusulkan — akan ditambahkan</small>':'<small class="v95-wa-da-status">Menunggu pemeriksaan riwayat…</small>';
   return '<div class="v95-wa-da-entry '+(duplicate?'is-duplicate':'is-new')+'"><div class="v95-wa-da-main"><span class="v95-wa-chip">'+esc(code)+' · '+esc(row.sale.nama_da||'')+' · '+esc(row.sale.depo||'')+' · '+esc(row.sale.divisi||'')+'</span>'+note+'</div>'+
    (duplicate?'<span class="v95-wa-duplicate-label">Sudah ada</span>':'<button type="button" class="tiny" data-wa-remove-da="'+index+'" data-wa-da-index="'+rowIndex+'" aria-label="Hapus DA">Hapus</button>')+
   '</div>';
  }
  return '<div class="v95-wa-da-row v95-wa-da-unresolved"><div class="v95-wa-da-hint">Kode/nama DA belum cocok dengan Master Sales aktif'+(row.raw?' ('+esc(row.raw)+')':'')+'. Pilih DA yang benar:</div><div class="v95-wa-da-edit"><input list="v95ProblemWhatsAppSalesList" data-wa-fix-input="'+index+'" data-wa-da-index="'+rowIndex+'" placeholder="Cari kode atau nama DA"><button type="button" class="tiny" data-wa-fix-da="'+index+'" data-wa-da-index="'+rowIndex+'">Cocokkan</button></div></div>';
 }).join('');
}
function pendingReferenceRetry(group){return !!(group&&group.categoryManuallySelected&&!group.referenceSaved&&!group.referenceMatched&&group.rawReasons.length===1&&group.daRows.some(row=>row.sale&&row.isDuplicate));}
function render(){
 const host=$('v95ProblemWhatsAppPreview');if(!host)return;
 const total=groups.length,good=groups.filter(group=>group.daRows.length&&group.daRows.every(row=>row.sale)&&!!group.category&&!group.categoryNeedsChoice).length;
 const duplicateTotal=groups.reduce((sum,group)=>sum+group.daRows.filter(row=>row.isDuplicate).length,0),newTotal=groups.reduce((sum,group)=>sum+group.daRows.filter(row=>row.sale&&!row.isDuplicate).length,0),referenceRetryTotal=groups.filter(pendingReferenceRetry).length;
 host.style.display='block';
 host.innerHTML='<div class="notice" style="margin-bottom:9px"><b>Hasil pembacaan:</b> '+total+' customer · '+good+' customer cocok dengan Master Customer dan Master Sales · '+duplicateTotal+' DA sudah pernah diusulkan · '+newTotal+' DA baru · '+parsedErrors.length+' pesan perlu diperiksa.</div>'+
  (parsedErrors.length?'<details class="v95-wa-errors" open><summary>'+parsedErrors.length+' pesan tidak terbaca</summary><ul>'+parsedErrors.map(e=>'<li>'+(e.line?'Baris '+e.line+': ':'')+esc(e.message)+'</li>').join('')+'</ul></details>':'')+
  salesDatalist()+
  groups.map((group,index)=>{
   const raw=group.rawReasons.join(' / '),unresolved=group.daRows.some(row=>!row.sale);
   const referenceHint=group.referenceSaved?'Referensi keterangan berhasil disimpan di TiDB dan dapat digunakan pada input berikutnya.':pendingReferenceRetry(group)?'Usulan DA sudah ada. Klik Simpan Referensi untuk menyimpan pilihan tanpa membuat usulan duplikat.':group.referenceMatched?'Keterangan dipilih otomatis dari referensi online.':'Bila memilih keterangan manual, pilihan akan disimpan sebagai referensi online setelah usulan berhasil disimpan.';
   const customerState=group.customer?'Master Customer cocok':'Tidak ada di cache lokal; akan diverifikasi ke riwayat cloud sebelum disimpan';
   return '<article class="v95-wa-customer-card" data-wa-group="'+index+'">'+
    '<div class="v95-wa-customer-head"><div><b>'+esc(group.code)+' — '+esc(group.label)+'</b><small>'+esc(customerState)+(group.depot?' · Depo '+esc(group.depot):'')+'</small></div><span class="v95-wa-count">'+group.daRows.filter(row=>row.sale).length+' DA</span></div>'+
    (raw?'<div class="v95-wa-source"><b>Teks keterangan WA:</b> '+esc(raw)+'</div>':'<div class="v95-wa-warning">Keterangan tidak terbaca. Isi kategori dan alasan secara manual.</div>')+
    (group.referenceMatched?'<div class="v95-wa-reference-match">Referensi online cocok — keterangan: <b>'+esc(group.incomingCategory)+'</b></div>':'')+
    (group.reasonConflict?'<div class="v95-wa-warning">Ada beberapa pesan dengan keterangan berbeda untuk customer ini. Periksa kategori dan alasan sebelum menyimpan.</div>':'')+
    (group.categoryConflict?'<div class="v95-wa-category-choice"><b>Keterangan sebelumnya: '+esc(group.categoryFirst)+'.</b><label>Pilih penyelarasan seluruh laporan<select data-wa-category-choice="'+index+'"><option value="">Pilih cara penyelarasan…</option><option value="first" '+(group.categoryChoice==='first'?'selected':'')+'>Gunakan keterangan pertama: '+esc(group.categoryFirst)+'</option><option value="new" '+(group.categoryChoice==='new'?'selected':'')+'>Gunakan keterangan usulan baru: '+esc(group.incomingCategory)+'</option></select></label><small>'+(group.categoryNeedsChoice?'Pilih salah satu sebelum menyimpan.':'Pilihan saat ini: '+esc(group.category)+'. Pilihan akan diterapkan ke semua baris DA customer ini, termasuk riwayat lama.')+'</small></div>':'')+
    '<div class="v95-wa-da-list">'+renderDaRows(group,index)+'</div>'+
    '<div class="v95-wa-da-add"><input list="v95ProblemWhatsAppSalesList" data-wa-add-input="'+index+'" placeholder="Tambah DA dari Master Sales"><button type="button" class="tiny" data-wa-add-da="'+index+'">+ Tambah DA</button></div>'+
    '<div class="v95-wa-fields"><label>Keterangan<select data-wa-reason="'+index+'">'+reasonOptions(group.incomingCategory||group.category)+'</select></label><label>Alasan lainnya (opsional)<textarea rows="2" maxlength="1000" data-wa-other="'+index+'" placeholder="Alasan tambahan">'+esc(group.otherReason)+'</textarea></label></div><small class="v95-wa-reference-hint">'+esc(referenceHint)+'</small>'+
    '<div class="v95-wa-photo"><label>Foto toko (opsional, satu foto untuk semua DA)<input type="file" accept="image/*" data-wa-photo="'+index+'"></label><small data-wa-photo-name="'+index+'">'+(group.fileName?'Foto: '+esc(group.fileName):'Tidak ada foto baru dipilih. Jika ada foto sebelumnya, foto terakhir akan digunakan.')+'</small></div>'+
    (unresolved?'<div class="v95-wa-warning">Masih ada DA yang belum cocok. Selesaikan pencocokan sebelum menyimpan.</div>':'')+
    '</article>';
  }).join('')+
  '<div class="v95-wa-savebar"><button type="button" id="v95ProblemWhatsAppSave" class="primary" '+(historyLoaded&&good===total&&total&&(newTotal||referenceRetryTotal)?'':'disabled')+'>Simpan Usulan Baru ('+newTotal+' DA)'+(referenceRetryTotal?' · Simpan Referensi ('+referenceRetryTotal+')':'')+'</button><small>DA yang sudah pernah diusulkan tidak disimpan ulang. Referensi keterangan yang gagal disimpan dapat dicoba ulang tanpa membuat usulan duplikat.</small></div>';
 $('v95ProblemWhatsAppSave')?.addEventListener('click',saveAll);
}
async function analyze(){
 if(typeof rows!=='function'||typeof db==='undefined'||!db){status('Database lokal CustomerStudio belum siap. Buka database dan coba lagi.',true);return;}
 historyLoaded=false;historyError='';historyMap=new Map();
 try{
  sales=activeSales();salesByCode=new Map(sales.map(row=>[String(row.da_code||'').trim().toUpperCase(),row]));
  const parsed=RULES.parse($('v95ProblemWhatsAppText').value);
  parsedErrors=parsed.errors||[];groups=mergeParsedItems(parsed.items||[]);
  if(groups.length)queryCustomerMaster();
  render();
  if(!groups.length){status('Belum ada usulan yang dapat dibaca.',true);return;}
  if(typeof v95Client==='undefined'||!v95Client||!v95Session||!v95CloudReady){
   historyError='Login dan koneksi TiDB melalui Cloudflare Worker diperlukan untuk memeriksa riwayat. Usulan belum dapat disimpan.';
   render();status(historyError,true);return;
  }
  status('Pembacaan selesai. Memeriksa riwayat customer dan kode DA di database cloud…');
  historyMap=await readHistories();
  reasonReferenceMap=new Map();reasonReferenceError='';
  try{
   if(!REASON_REFERENCE)throw new Error('Modul referensi online belum dimuat.');
   const referenceTexts=groups.filter(group=>!group.category&&!group.reasonConflict&&group.rawReasons.length===1).map(group=>group.rawReasons[0]);
   reasonReferenceMap=await REASON_REFERENCE.readForTexts(referenceTexts);
  }catch(error){reasonReferenceError=error.message||String(error);}
  applyReasonReferencesToGroups();
  applyHistoryToGroups();
  historyLoaded=true;
  render();
  const duplicates=groups.reduce((sum,group)=>sum+group.daRows.filter(row=>row.isDuplicate).length,0);
  const fresh=groups.reduce((sum,group)=>sum+group.daRows.filter(row=>row.sale&&!row.isDuplicate).length,0);
  status('Pemeriksaan riwayat selesai. '+duplicates+' DA sudah pernah diusulkan; '+fresh+' DA baru siap disimpan.'+(reasonReferenceError?' Referensi online belum dapat dimuat: '+reasonReferenceError:''));
 }catch(error){
  historyLoaded=false;historyError=error.message||String(error);
  render();status('Gagal memeriksa riwayat usulan: '+historyError+'. Penyimpanan diblokir agar tidak membuat duplikat.',true);
 }
}
function applyReasonReferencesToGroups(){
 groups.forEach(group=>{
  if(group.reasonConflict||group.category||group.incomingCategory||group.rawReasons.length!==1)return;
  const key=REASON_REFERENCE&&REASON_REFERENCE.normalizePattern(group.rawReasons[0]);
  const reference=key&&reasonReferenceMap.get(key);
  const category=String(reference&&reference.problem_reason||'').trim();
  if(!reference||!REASONS.includes(category))return;
  group.incomingCategory=category;
  if(reference.other_reason!=null)group.otherReason=String(reference.other_reason||'').trim();
  group.referenceMatched=true;
 });
}
function applyHistoryToGroups(){
 groups.forEach(group=>{
  const prior=historyMap.get(group.code)||[];
  group.daRows=RULES.annotateDaRows(group.daRows,prior);
  refreshNoPotentialCategory(group);
 });
}
function updateGroupFromControl(target){
 const index=Number(target.dataset.waReason!==undefined?target.dataset.waReason:(target.dataset.waOther!==undefined?target.dataset.waOther:target.dataset.waCategoryChoice));
 const group=groups[index];if(!group)return;
 if(target.dataset.waReason!==undefined){group.incomingCategory=target.value;group.categoryChoice='';group.categoryManuallySelected=!!target.value;group.referenceMatched=false;group.referenceSaved=false;refreshNoPotentialCategory(group);render();return;}
 if(target.dataset.waCategoryChoice!==undefined){group.categoryChoice=target.value;refreshNoPotentialCategory(group);render();return;}
 if(target.dataset.waOther!==undefined)group.otherReason=target.value;
}
function addSaleToGroup(index,input){
 const group=groups[index];if(!group)return false;
 const sale=saleByInput(input,group.depot);
 if(!sale){status('DA tidak ditemukan di Master Sales aktif. Pilih dari daftar yang muncul.',true);return false;}
 const code=String(sale.da_code).toUpperCase();
 if(group.daRows.some(row=>row.sale&&String(row.sale.da_code).toUpperCase()===code)){status('DA '+code+' sudah tercantum untuk customer '+group.code+'.',true);return false;}
 group.daRows=group.daRows.filter(row=>row.sale||row.raw);
 group.daRows.push({raw:code,sale});group.daRows=RULES.annotateDaRows(group.daRows,historyMap.get(group.code)||[]);refreshNoPotentialCategory(group);return true;
}
async function readHistories(){
 const codes=groups.map(group=>group.code),map=new Map(codes.map(code=>[code,[]]));
 for(let start=0;start<codes.length;start+=10){
  const batch=codes.slice(start,start+10);let offset=0;
  while(true){
   const response=await v95Client.from('customer_problem_proposals').select('id,customer_code,customer_label,proposed_da_code,proposed_da_name,problem_reason,other_reason,created_at,photo_drive_file_id,photo_file_name,drive_folder_id').in('customer_code',batch).order('created_at',{ascending:false}).range(offset,offset+499);
   if(response.error)throw new Error(response.error.message||'Gagal membaca riwayat usulan cloud.');
   const rowsFound=response.data||[];
   rowsFound.forEach(row=>{const key=String(row.customer_code||'');if(map.has(key))map.get(key).push(row);});
   offset+=rowsFound.length;if(rowsFound.length<500)break;
  }
 }
 return map;
}
function ownerId(){const value=typeof v95DataOwnerId==='function'?v95DataOwnerId():(v95Session&&v95Session.user?v95Session.user.id:'');return String(value||'').trim();}
async function ensureFolder(token){
 const saved=await v95GetSetting('drive_folder_problem_store');if(saved)return saved;
 const rootFolder=String(V95_CFG&&V95_CFG.DRIVE_ROOT_FOLDER_ID||'').trim();if(!rootFolder)throw new Error('Folder utama Google Drive belum disetel pada v95-config.js.');
 const folder=await v95DriveFindOrCreateFolder(token,rootFolder,'Toko Bermasalah');await v95SaveSetting('drive_folder_problem_store',folder);return folder;
}
async function deleteDriveFile(fileId,token){if(!fileId||!token)return;try{await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(fileId),{method:'DELETE',headers:{Authorization:'Bearer '+token}});}catch(_){}}
async function saveAll(){
 if(isBusy)return;
 if(!groups.length){status('Belum ada hasil pembacaan. Tempel pesan dan tekan Baca WhatsApp.',true);return;}
 if(!historyLoaded){status('Riwayat duplikasi belum berhasil diperiksa. Tekan Baca WhatsApp lagi sebelum menyimpan.',true);return;}
 if(!v95Client||!v95Session||!v95CloudReady){status('Login dan koneksi TiDB melalui Cloudflare Worker terlebih dahulu.',true);return;}
 const incomplete=groups.filter(group=>!group.daRows.length||group.daRows.some(row=>!row.sale)||!group.category||group.categoryNeedsChoice);
 if(incomplete.length){status('Masih ada customer yang belum cocok dengan Master Sales atau belum memiliki keterangan. Periksa kartu yang ditandai.',true);return;}
 isBusy=true;const saveButton=$('v95ProblemWhatsAppSave');if(saveButton)saveButton.disabled=true;
 const hasNewPhotos=groups.some(group=>group.file);
 let token='',folderId='',successCount=0,duplicateCount=0,errorCount=0,savedReferenceCount=0,referenceSaveError='';const uploadedUsed=new Set(),referenceDrafts=[],referenceOnlyGroups=new Set();uploadedFiles=[];
 const now=new Date().toISOString();
 let tokenPromise=null;
 try{
  status('Memeriksa ulang riwayat customer dan pasangan DA sebelum menyimpan…');historyMap=await readHistories();applyHistoryToGroups();render();const activeSaveButton=$('v95ProblemWhatsAppSave');if(activeSaveButton)activeSaveButton.disabled=true;
  const unresolvedChoice=groups.find(group=>RULES.prepareCustomerCategoryChoice(historyMap.get(group.code)||[],group.incomingCategory||group.category,group.daRows.map(row=>row.sale&&row.sale.da_code||row.raw),group.categoryChoice).requiresChoice);
  if(unresolvedChoice)throw new Error('Customer '+unresolvedChoice.code+' belum memilih apakah semua keterangan mengikuti keterangan pertama atau keterangan usulan baru.');
  const entries=[];
  for(let index=0;index<groups.length;index++){
   const group=groups[index],prior=historyMap.get(group.code)||[];
   if(!group.customer&&!prior.length){errorCount++;group.saveState='Customer tidak ditemukan di Master Customer maupun riwayat cloud.';continue;}
   const uniqueRows=[];for(const row of group.daRows){const code=String(row.sale.da_code||'').toUpperCase();if(!uniqueRows.some(x=>String(x.sale.da_code).toUpperCase()===code))uniqueRows.push(row);}
   const fresh=RULES.getNewDaRows(uniqueRows,prior);
   duplicateCount+=uniqueRows.length-fresh.length;
   const categoryDecision=RULES.prepareCustomerCategoryChoice(prior,group.incomingCategory||group.category,uniqueRows.map(row=>row.sale.da_code),group.categoryChoice);
   if(categoryDecision.requiresChoice)throw new Error('Customer '+group.code+' memiliki keterangan berbeda dari riwayat. Pilih penyelarasan dengan keterangan pertama atau keterangan baru sebelum menyimpan.');
   const category=categoryDecision.category||group.incomingCategory||group.category;
   let other=String(group.otherReason||'').trim();if(RULES.isNoPotentialCategory(category)&&!other)other='Tidak mampu minimal dropsize';
   const learnManualReference=group.categoryManuallySelected&&group.rawReasons.length===1&&String(group.rawReasons[0]||'').trim();
   if(learnManualReference)referenceDrafts.push({group:group,rawText:group.rawReasons[0],problemReason:category,otherReason:other,source:'whatsapp-paste'});
   if(!fresh.length){
    if(learnManualReference){
     referenceOnlyGroups.add(group);
     group.computedCategory=category;group.computedOtherReason=other;
     group.saveState='Semua pasangan customer–DA sudah ada. Keterangan dan referensi dapat disimpan ulang tanpa membuat duplikat.';
    }else group.saveState='Semua pasangan customer–DA sudah pernah diusulkan.';
    continue;
   }
   const oldPhoto=prior.find(row=>row.photo_drive_file_id)||null;
   let photoId=oldPhoto?oldPhoto.photo_drive_file_id:null,photoName=oldPhoto?oldPhoto.photo_file_name:null,rowFolder=oldPhoto?oldPhoto.drive_folder_id:null;
   if(group.file){
    if(!token){if(!tokenPromise)tokenPromise=v95GoogleTokenIsValid()?Promise.resolve(v95GoogleAccessToken):v95RequestGoogleTokenFromGesture();token=await tokenPromise;}
    if(!folderId)folderId=await ensureFolder(token);
    status('Mengompres dan mengunggah foto customer '+group.code+'…');
    const blob=await v95CompressImage(group.file);photoName=group.code+'.jpg';
    const uploaded=await v95DriveUpload(token,folderId,photoName,blob);
    photoId=uploaded.id;rowFolder=folderId;uploadedFiles.push({id:uploaded.id,token});
   }
   const customerLabel=String(group.customer&&group.customer.customer_label||prior[0]&&prior[0].customer_label||group.label||group.code).trim();
   for(const row of fresh){entries.push({group:group,daRow:row,payload:{owner_id:ownerId(),customer_code:group.code,customer_label:customerLabel,proposed_da_code:String(row.sale.da_code),proposed_da_name:String(row.sale.nama_da||''),problem_reason:category,other_reason:other||null,photo_drive_file_id:photoId||null,photo_file_name:photoName||null,drive_folder_id:rowFolder||null,created_at:now,updated_at:now},photoId:photoId||''});}
   group.computedCategory=category;group.computedOtherReason=other;group.categoryLocked=false;group.categoryNeedsChoice=false;group.sharedPhoto={photoId:photoId||'',photoName:photoName||'',folderId:rowFolder||''};
  }
  if(!entries.length&&!referenceOnlyGroups.size){status('Tidak ada usulan baru yang perlu disimpan. '+duplicateCount+' pasangan customer–DA sudah ada; tidak dibuat duplikat. Gagal/perlu pemeriksaan: '+errorCount+'.');render();}
  else{
   const insertedGroups=new Set();
   for(let start=0;start<entries.length;start+=60){
    const batch=entries.slice(start,start+60);status('Menyimpan '+Math.min(start+batch.length,entries.length)+' dari '+entries.length+' baris usulan…');
    const response=await v95Client.from('customer_problem_proposals').insert(batch.map(entry=>entry.payload));
    if(!response.error){successCount+=batch.length;batch.forEach(entry=>{insertedGroups.add(entry.group);entry.daRow.isDuplicate=true;entry.daRow.savedThisRun=true;entry.daRow.duplicateAt=now;entry.daRow.existingProposal={created_at:now,proposed_da_code:entry.payload.proposed_da_code};if(entry.photoId)uploadedUsed.add(entry.photoId);});continue;}
    for(const entry of batch){
     const one=await v95Client.from('customer_problem_proposals').insert(entry.payload);
     if(!one.error){successCount++;insertedGroups.add(entry.group);entry.daRow.isDuplicate=true;entry.daRow.savedThisRun=true;entry.daRow.duplicateAt=now;entry.daRow.existingProposal={created_at:now,proposed_da_code:entry.payload.proposed_da_code};if(entry.photoId)uploadedUsed.add(entry.photoId);}
     else{errorCount++;entry.group.saveState='Sebagian baris gagal: '+(one.error.message||'database menolak usulan');}
    }
   }
   const groupsToHarmonize=new Set([...insertedGroups,...referenceOnlyGroups]);
   const failedReferenceOnlyGroups=new Set();
   for(const group of groupsToHarmonize){
    const harmonize={problem_reason:group.computedCategory};
    if(group.computedOtherReason!==undefined)harmonize.other_reason=group.computedOtherReason||null;
    if(group.sharedPhoto&&group.sharedPhoto.photoId){
     harmonize.photo_drive_file_id=group.sharedPhoto.photoId;
     harmonize.photo_file_name=group.sharedPhoto.photoName||null;
     harmonize.drive_folder_id=group.sharedPhoto.folderId||null;
    }
    const update=await v95Client.from('customer_problem_proposals').update(harmonize).eq('customer_code',group.code);
    if(update.error){
     group.saveState='Usulan sudah ada, tetapi penyelarasan keterangan/foto gagal: '+update.error.message;
     if(referenceOnlyGroups.has(group))failedReferenceOnlyGroups.add(group);
    }else if(!group.saveState)group.saveState=insertedGroups.has(group)?'Berhasil disimpan.':'Keterangan lama diselaraskan tanpa membuat duplikat.';
   }
   for(const file of uploadedFiles){if(!uploadedUsed.has(file.id))await deleteDriveFile(file.id,file.token);}
   const confirmedGroups=new Set(insertedGroups);
   referenceOnlyGroups.forEach(group=>{if(!failedReferenceOnlyGroups.has(group))confirmedGroups.add(group);});
   const savedReferenceDrafts=referenceDrafts.filter(draft=>confirmedGroups.has(draft.group));
   if(savedReferenceDrafts.length){
    try{
     if(!REASON_REFERENCE)throw new Error('Modul referensi TiDB belum dimuat.');
     status('Menyimpan '+savedReferenceDrafts.length+' referensi keterangan ke TiDB melalui Cloudflare Worker…');
     const stored=await REASON_REFERENCE.saveMany(savedReferenceDrafts);
     savedReferenceCount=Number(stored&&stored.saved)||0;
     if(savedReferenceCount)savedReferenceDrafts.forEach(draft=>{draft.group.referenceSaved=true;draft.group.saveState=(draft.group.saveState||'Usulan sudah tersimpan.')+' Referensi keterangan berhasil disimpan di TiDB.';});
    }catch(referenceError){referenceSaveError=referenceError.message||String(referenceError);}
   }
   status('Selesai: '+successCount+' baris usulan baru tersimpan · '+duplicateCount+' pasangan sudah pernah diusulkan · '+errorCount+' gagal/perlu pemeriksaan.'+(savedReferenceCount?' · '+savedReferenceCount+' referensi keterangan tersimpan di TiDB':'')+(referenceSaveError?' · Referensi belum tersimpan: '+referenceSaveError:''));
   if(typeof toast==='function'&&successCount)toast(successCount+' baris Usulan Toko Bermasalah berhasil disimpan.');
   renderResultStates();
  }
 }catch(error){
  errorCount++;for(const file of uploadedFiles){if(!uploadedUsed.has(file.id))await deleteDriveFile(file.id,file.token);}
  status('Penyimpanan terhenti: '+(error.message||error)+'. Baris yang sudah tersimpan tidak dihapus; periksa rekap sebelum mencoba ulang.',true);
 }finally{isBusy=false;const currentSaveButton=$('v95ProblemWhatsAppSave');if(currentSaveButton){const ready=historyLoaded&&groups.length&&groups.every(group=>group.daRows.length&&group.daRows.every(row=>row.sale)&&!!group.category)&&(groups.some(group=>group.daRows.some(row=>row.sale&&!row.isDuplicate))||groups.some(pendingReferenceRetry));currentSaveButton.disabled=!ready;}}
}
function renderResultStates(){
 render();
 groups.forEach((group,index)=>{const card=document.querySelector('[data-wa-group="'+index+'"]');if(!card)return;let note=card.querySelector('.v95-wa-save-state');if(!note){note=document.createElement('div');note.className='v95-wa-save-state';card.appendChild(note);}note.textContent=group.saveState||'';});
}
function bind(){
 if($('v95ProblemWhatsAppTool'))return;
 const actions=document.querySelector('.v95-tool-launcher-actions');
 if(actions&&!$('v95ProblemWhatsAppLaunch')){
  const button=document.createElement('button');button.type='button';button.id='v95ProblemWhatsAppLaunch';button.className='v95-tool-launch-button';
  button.dataset.v95OpenTool=PANEL_ID;button.setAttribute('aria-controls',PANEL_ID);button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');
  button.innerHTML='<span aria-hidden="true">▤</span> Paste Usulan WhatsApp';
  button.addEventListener('click',()=>{if(typeof root.CDS_V95OpenInputSurveyTool==='function')root.CDS_V95OpenInputSurveyTool(PANEL_ID);else{const panel=$(PANEL_ID);if(panel){panel.classList.add('v95-tool-popup-open');panel.setAttribute('aria-hidden','false');}}});
  actions.insertBefore(button,actions.children[1]||null);
 }
 const style=document.createElement('style');style.id='v95ProblemWhatsAppInputStyle';
 style.textContent=[
  '#'+PANEL_ID+' .v95-wa-intro{font-size:12px;color:var(--muted);margin:8px 0 12px}',
  '#'+PANEL_ID+' .v95-wa-text{width:100%;min-height:150px;resize:vertical;padding:10px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--ink);font:12px/1.5 inherit}',
  '#'+PANEL_ID+' .v95-wa-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:9px 0}',
  '#'+PANEL_ID+' .v95-wa-preview{display:none;margin-top:14px}',
  '#'+PANEL_ID+' .v95-wa-customer-card{border:1px solid var(--line);border-radius:10px;padding:11px;margin:10px 0;background:var(--panel)}',
  '#'+PANEL_ID+' .v95-wa-customer-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}',
  '#'+PANEL_ID+' .v95-wa-customer-head small{display:block;color:var(--muted);margin-top:3px}',
  '#'+PANEL_ID+' .v95-wa-count,#'+PANEL_ID+' .v95-wa-chip{display:inline-block;padding:4px 7px;border-radius:999px;background:var(--soft);font-size:11px;font-weight:700}',
  '#'+PANEL_ID+' .v95-wa-da-list{display:grid;gap:6px;margin:10px 0}',
  '#'+PANEL_ID+' .v95-wa-da-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
  '#'+PANEL_ID+' .v95-wa-da-entry{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 8px;border-radius:8px;background:var(--soft,var(--panel))}',
  '#'+PANEL_ID+' .v95-wa-da-main{display:grid;gap:4px;min-width:0}',
  '#'+PANEL_ID+' .v95-wa-da-status{font-size:10px}',
  '#'+PANEL_ID+' .v95-wa-da-duplicate{color:var(--muted)}',
  '#'+PANEL_ID+' .v95-wa-da-new{color:var(--success,#15803d)}',
  '#'+PANEL_ID+' .v95-wa-duplicate-label{font-size:10px;font-weight:700;color:var(--muted);white-space:nowrap}',
  '#'+PANEL_ID+' .v95-wa-da-row button{margin-left:auto}',
  '#'+PANEL_ID+' .v95-wa-da-unresolved{display:block;padding:8px;background:#fff7ed;border-radius:8px}',
  '#'+PANEL_ID+' .v95-wa-da-hint,#'+PANEL_ID+' .v95-wa-warning{font-size:11px;color:#9a3412;margin:4px 0}',
  '#'+PANEL_ID+' .v95-wa-da-edit,#'+PANEL_ID+' .v95-wa-da-add{display:flex;gap:7px;align-items:center;margin-top:6px}',
  '#'+PANEL_ID+' .v95-wa-da-edit input,#'+PANEL_ID+' .v95-wa-da-add input{flex:1;min-width:120px}',
  '#'+PANEL_ID+' .v95-wa-source{font-size:11px;color:var(--muted);margin:8px 0}',
  '#'+PANEL_ID+' .v95-wa-category-choice{margin:9px 0;padding:10px;border:1px solid #f0c36d;border-radius:8px;background:#fffaf0;font-size:11px;color:#7c4a03;display:grid;gap:6px}',
  '#'+PANEL_ID+' .v95-wa-category-choice label{display:grid;gap:5px;font-weight:700}',
  '#'+PANEL_ID+' .v95-wa-category-choice select{width:100%}',
  '#'+PANEL_ID+' .v95-wa-category-choice small{color:#6b5a3c}',
  '#'+PANEL_ID+' .v95-wa-reference-hint{display:block;margin:4px 0 8px;color:var(--muted);font-size:10px;line-height:1.45}',
  '#'+PANEL_ID+' .v95-wa-reference-match{margin:6px 0;padding:7px 9px;border:1px solid #86c99d;border-radius:7px;background:#f0fdf4;color:#166534;font-size:11px}',
  '#'+PANEL_ID+' .v95-wa-fields{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:10px}',
  '#'+PANEL_ID+' .v95-wa-fields label{display:grid;gap:5px;font-size:11px;font-weight:700}',
  '#'+PANEL_ID+' .v95-wa-fields select,#'+PANEL_ID+' .v95-wa-fields textarea{width:100%;min-width:0}',
  '#'+PANEL_ID+' .v95-wa-photo{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px;font-size:11px}',
  '#'+PANEL_ID+' .v95-wa-photo label{display:grid;gap:5px;font-weight:700}',
  '#'+PANEL_ID+' .v95-wa-photo small{color:var(--muted)}',
  '#'+PANEL_ID+' .v95-wa-savebar{position:sticky;bottom:-12px;background:var(--panel);padding:12px 0 3px;border-top:1px solid var(--line);display:grid;gap:6px}',
  '#'+PANEL_ID+' .v95-wa-savebar small{font-size:10px;color:var(--muted)}',
  '#'+PANEL_ID+' .v95-wa-save-state{margin-top:8px;font-size:11px;color:var(--success,#15803d);font-weight:700}',
  '#'+PANEL_ID+' .v95-wa-errors{font-size:11px;color:var(--danger)}',
  '@media(max-width:620px){#'+PANEL_ID+' .v95-wa-fields{grid-template-columns:1fr}#'+PANEL_ID+' .v95-wa-da-add{align-items:stretch}#'+PANEL_ID+' .v95-wa-customer-head{align-items:flex-start}}'
 ].join('');
 document.head.appendChild(style);
 const panel=document.createElement('section');panel.className='panel v95-tool-popup';panel.id=PANEL_ID;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','v95ProblemWhatsAppTitle');panel.setAttribute('aria-hidden','true');
 panel.innerHTML='<div class="sectiontitle"><div><h3 id="v95ProblemWhatsAppTitle">Metode 2 — Paste Usulan WhatsApp</h3><p class="hint">Tempel teks pesan WhatsApp yang berisi usulan toko bermasalah. Tidak perlu impor arsip/media WhatsApp 8 GB.</p></div><button type="button" class="tiny" id="v95ProblemWhatsAppClose">Tutup ✕</button></div>'+
  '<p class="v95-wa-intro">Sistem membaca kode customer, nama toko, Depo, DA, dan keterangan. Kode DA wajib dicocokkan ke Master Sales aktif. Periksa hasil sebelum menyimpan.</p>'+
  '<label class="v95-field-label" for="v95ProblemWhatsAppText">Teks pesan WhatsApp</label><textarea id="v95ProblemWhatsAppText" class="v95-wa-text" placeholder="Tempel pesan WhatsApp di sini…"></textarea>'+
  '<div class="v95-wa-toolbar"><button type="button" class="primary" id="v95ProblemWhatsAppAnalyze">Baca WhatsApp</button><button type="button" id="v95ProblemWhatsAppClear">Bersihkan</button></div>'+
  '<div id="v95ProblemWhatsAppStatus" class="hint" aria-live="polite">Tempel pesan, lalu tekan Baca WhatsApp.</div><div id="v95ProblemWhatsAppPreview" class="v95-wa-preview"></div>';
 document.body.appendChild(panel);
 $('v95ProblemWhatsAppClose').addEventListener('click',()=>{panel.classList.remove('v95-tool-popup-open');panel.setAttribute('aria-hidden','true');const launcher=$('v95ProblemWhatsAppLaunch');if(launcher)launcher.setAttribute('aria-expanded','false');const backdrop=$('v95InputSurveyToolsBackdrop');if(backdrop)backdrop.hidden=true;document.body.classList.remove('v95-tools-modal-open');});
 $('v95ProblemWhatsAppAnalyze').addEventListener('click',analyze);
 $('v95ProblemWhatsAppClear').addEventListener('click',()=>{$('v95ProblemWhatsAppText').value='';groups=[];parsedErrors=[];historyMap=new Map();historyLoaded=false;historyError='';reasonReferenceMap=new Map();reasonReferenceError='';$('v95ProblemWhatsAppPreview').innerHTML='';$('v95ProblemWhatsAppPreview').style.display='none';status('Kolom pesan dan hasil pembacaan sudah dibersihkan.');});
 const host=$('v95ProblemWhatsAppPreview');
 host.addEventListener('click',event=>{
  const remove=event.target.closest('[data-wa-remove-da]');
  if(remove){const group=groups[Number(remove.dataset.waRemoveDa)];if(group){group.daRows.splice(Number(remove.dataset.waDaIndex),1);refreshNoPotentialCategory(group);render();}return;}
  const fix=event.target.closest('[data-wa-fix-da]');
  if(fix){const index=Number(fix.dataset.waFixDa),rowIndex=Number(fix.dataset.waDaIndex),group=groups[index],input=host.querySelector('[data-wa-fix-input="'+index+'"][data-wa-da-index="'+rowIndex+'"]'),sale=group&&saleByInput(input&&input.value,group.depot);if(!sale){status('Kode/nama belum cocok dengan satu DA aktif pada Master Sales.',true);return;}group.daRows[rowIndex]={raw:String(sale.da_code),sale};group.daRows=RULES.annotateDaRows(group.daRows,historyMap.get(group.code)||[]);refreshNoPotentialCategory(group);render();return;}
  const add=event.target.closest('[data-wa-add-da]');
  if(add){const index=Number(add.dataset.waAddDa),input=host.querySelector('[data-wa-add-input="'+index+'"]');if(addSaleToGroup(index,input&&input.value)){if(input)input.value='';render();}return;}
 });
 host.addEventListener('change',event=>{
  const photo=event.target.closest('[data-wa-photo]');
  if(photo){const group=groups[Number(photo.dataset.waPhoto)];if(!group)return;const file=photo.files&&photo.files[0];if(file&&(!String(file.type||'').startsWith('image/')||file.size>20*1024*1024)){group.file=null;group.fileName='';status('Foto harus berupa gambar maksimal 20 MB.',true);render();return;}group.file=file||null;group.fileName=file?file.name:'';const label=host.querySelector('[data-wa-photo-name="'+photo.dataset.waPhoto+'"]');if(label)label.textContent=file?'Foto terpilih: '+file.name:'Tidak ada foto baru dipilih.';}
  updateGroupFromControl(event.target);
 });
 host.addEventListener('input',event=>updateGroupFromControl(event.target));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})(typeof window!=='undefined'?window:globalThis);
