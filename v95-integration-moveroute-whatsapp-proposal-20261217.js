/* CustomerStudio V95 — WhatsApp sales proposal parser for Move Route.
 * Parses one or many customer proposals and requires preview/confirmation
 * before adding valid rows to the existing move-route queue.
 */
(()=>{
 'use strict';
 if(window.__mvWhatsAppProposalInstalled)return;
 window.__mvWhatsAppProposalInstalled=true;
 const $=id=>document.getElementById(id);
 const normalizeDA=value=>{
  let v=String(value||'').trim().replace(/\.0$/,'');
  const digits=v.match(/\d{3,6}/);
  if(!digits)return '';
  v=digits[0];
  return v.length===3?'221'+v:v.length===6?v:'';
 };
 const normalizeWeek=value=>{
  const v=String(value||'').toLowerCase().replace(/pekan|minggu|week|p/g,'').trim();
  if(/^(1|1\s*[-–]\s*3|1\s*[,\/]\s*3)$/.test(v))return '1-3';
  if(/^(2|2\s*[-–]\s*4|2\s*[,\/]\s*4)$/.test(v))return '2-4';
  if(/^(1\s*[-–]\s*2\s*[-–]\s*3\s*[-–]\s*4|1\s*[,\/]\s*2\s*[,\/]\s*3\s*[,\/]\s*4)$/.test(v))return '1-2-3-4';
  return '';
 };
 const findRoute=line=>{
  let m=line.match(/\b(?:rute|route|rt|r)\s*[:=#.-]?\s*([1-7])\b/i);
  if(!m)m=line.match(/\b([1-7])\s*(?:rute|route)\b/i);
  return m?m[1]:'';
 };
 const findWeek=line=>{
  let m=line.match(/\b(?:pekan|minggu|week|pk|p)\s*[:=#.-]?\s*(1\s*[-–\/]\s*3|2\s*[-–\/]\s*4|1\s*[-–\/]\s*2\s*[-–\/]\s*3\s*[-–\/]\s*4|[12])\b/i);
  if(m)return normalizeWeek(m[1]);
  m=line.match(/\b(1\s*[-–\/]\s*3|2\s*[-–\/]\s*4|1\s*[-–\/]\s*2\s*[-–\/]\s*3\s*[-–\/]\s*4)\b/);
  return m?normalizeWeek(m[1]):'';
 };
 const findDA=line=>{
  let m=line.match(/\b(?:da\s*(?:tobe|tujuan|baru)?|tobe|sales)\s*[:=#-]?\s*(?:[A-Za-z .]+\/\s*)?(\d{3}|\d{6})\b/i);
  if(!m)m=line.match(/\b(?:da|tobe)\s*[:=#-]?\s*(\d{3}|\d{6})\b/i);
  if(!m){
   const slash=line.split('/').map(x=>x.trim());
   if(slash.length>=4){const candidate=slash.find(x=>/^\d{3}$|^\d{6}$/.test(x));if(candidate)return normalizeDA(candidate);}
  }
  return m?normalizeDA(m[1]):'';
 };
 const parse=text=>{
  const lines=String(text||'').replace(/\r/g,'').split('\n');
  let ctx={da:'',route:'',week:''},items=[],errors=[],sawCode=false;
  lines.forEach((raw,index)=>{
   const line=raw.trim();if(!line)return;
   let da=findDA(line),route=findRoute(line),week=findWeek(line);
   const slashParts=line.split('/').map(x=>x.trim());
   if(slashParts.length>=4&&/\b\d{8}\b/.test(line)){
    if(!da)da=normalizeDA(slashParts[1]);
    if(!route&&/^[1-7]$/.test(slashParts[2]))route=slashParts[2];
    if(!week)week=normalizeWeek(slashParts[3]);
   }
   if(da)ctx.da=da;if(route)ctx.route=route;if(week)ctx.week=week;
   const codes=[...line.matchAll(/(?<!\d)(\d{8})(?!\d)/g)].map(m=>m[1]);
   if(!codes.length)return;
   sawCode=true;
   codes.forEach(code=>{
    const item={code,da:da||ctx.da,route:route||ctx.route,week:week||ctx.week,line:index+1};
    if(!item.da||!item.route||!item.week){
     const missing=[!item.da?'DA Tobe':null,!item.route?'Rute':null,!item.week?'Pekan':null].filter(Boolean);
     errors.push({line:index+1,code,message:'Belum ditemukan '+missing.join(', ')+' untuk customer ini.'});
    }else items.push(item);
   });
  });
  if(!sawCode)errors.push({line:0,code:'',message:'Tidak menemukan kode customer 8 digit.'});
  const unique=[],seen=new Set();
  for(const item of items){const key=[item.code,item.da,item.route,item.week].join('|');if(seen.has(key)){errors.push({line:item.line,code:item.code,message:'Usulan duplikat pada pesan.'});continue;}seen.add(key);unique.push(item);}
  return {items:unique,errors};
 };
 let parsed=null;
 const render=()=>{
  const el=$('mvProposalPreview');if(!el||!parsed)return;
  const good=parsed.items.length,bad=parsed.errors.length;
  el.style.display='block';
  el.innerHTML=`<div class="notice" style="margin-bottom:8px"><b>Hasil pembacaan:</b> ${good} usulan terbaca · ${bad} baris perlu diperiksa. Hanya usulan valid yang dapat dimasukkan.</div>
   ${good?`<div class="tablewrap" style="max-height:340px;overflow:auto"><table><thead><tr><th>Baris</th><th>Kode Customer</th><th>DA Tobe</th><th>Rute</th><th>Pekan</th></tr></thead><tbody>${parsed.items.map(x=>`<tr><td>${x.line}</td><td>${x.code}</td><td>${x.da}</td><td>${x.route}</td><td>${x.week}</td></tr>`).join('')}</tbody></table></div>`:''}
   ${bad?`<details style="margin-top:8px"><summary>${bad} baris tidak terbaca</summary><ul>${parsed.errors.map(x=>`<li>${x.line?'Baris '+x.line+': ':''}${x.code?x.code+' — ':''}${x.message}</li>`).join('')}</ul></details>`:''}
   <div class="actions" style="margin-top:10px"><button type="button" id="mvProposalAddValid" class="primary" ${good?'':'disabled'}>Tambahkan ${good} usulan valid ke antrean</button></div>`;
  $('mvProposalAddValid').onclick=()=>{
   let added=0,skipped=[];
   for(const x of parsed.items){try{mvAddRow(x.code,x.da,x.route,x.week);added++;}catch(e){skipped.push(x.code+': '+e.message);}}
   $('mvStatus').textContent='Paste Usulan: '+added+' data ditambahkan ke antrean.'+(skipped.length?' Tidak dimasukkan: '+skipped.slice(0,8).join(' | '):'');
   if(typeof toast==='function')toast(added+' usulan ditambahkan ke antrean.');
   if(added){$('mvProposalText').value='';parsed=null;$('mvProposalPreview').style.display='none';}
  };
 };
 $('mvModeProposal').onclick=()=>{
  $('mvManualBox').style.display='none';$('mvPasteBox').style.display='none';$('mvProposalBox').style.display='block';
  $('mvModeManual').classList.remove('primary');$('mvModePaste').classList.remove('primary');$('mvModeProposal').classList.add('primary');
  if(typeof mvMode!=='undefined')mvMode='proposal';
 };
 $('mvModeManual').addEventListener('click',()=>{$('mvProposalBox').style.display='none';$('mvModeProposal').classList.remove('primary');});
 $('mvModePaste').addEventListener('click',()=>{$('mvProposalBox').style.display='none';$('mvModeProposal').classList.remove('primary');});
 $('mvParseProposal').onclick=()=>{parsed=parse($('mvProposalText').value);render();$('mvStatus').textContent='Paste Usulan selesai dibaca: '+parsed.items.length+' valid, '+parsed.errors.length+' perlu diperiksa.';};
 $('mvProposalClear').onclick=()=>{$('mvProposalText').value='';$('mvProposalPreview').style.display='none';parsed=null;};
})();
