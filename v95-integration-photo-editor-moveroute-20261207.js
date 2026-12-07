/* CustomerStudio V95 add-on: lightweight photo editor + processed-aware move-route export.
   No new Supabase tables or SQL columns are required. Photo edit is applied before
   existing upload listeners receive the File. Move-route flags live in result_json. */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1) Shared lightweight photo editor for every image file input in the app.
  // ---------------------------------------------------------------------------
  const EDITOR_ID = 'v95PhotoEditModal';
  const bypassInputs = new WeakSet();
  let editor = null;

  const style = document.createElement('style');
  style.id = 'v95-photo-edit-style';
  style.textContent = `
    #${EDITOR_ID}{position:fixed;inset:0;z-index:12050;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(7,12,22,.72)}
    #${EDITOR_ID}.show{display:flex}
    #${EDITOR_ID} .v95-pe-card{width:min(900px,98vw);max-height:94dvh;overflow:auto;background:var(--panel,#fff);color:var(--ink,#172033);border:1px solid var(--line,#ddd);border-radius:16px;box-shadow:0 24px 70px rgba(0,0,0,.32);padding:16px}
    #${EDITOR_ID} .v95-pe-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    #${EDITOR_ID} .v95-pe-head h3{margin:0;font-size:17px}
    #${EDITOR_ID} .v95-pe-muted{font-size:12px;color:var(--muted,#667085);line-height:1.5}
    #${EDITOR_ID} .v95-pe-stage{width:100%;background:#15191f;border-radius:12px;overflow:hidden;touch-action:none;line-height:0;position:relative}
    #${EDITOR_ID} canvas{display:block;width:100%;height:auto;max-height:58dvh;object-fit:contain;touch-action:none;cursor:crosshair}
    #${EDITOR_ID} .v95-pe-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
    #${EDITOR_ID} .v95-pe-tools button,#${EDITOR_ID} .v95-pe-footer button{border:1px solid var(--line,#ddd);border-radius:9px;padding:9px 12px;background:var(--panel,#fff);color:var(--ink,#172033);font:inherit;font-size:12px;cursor:pointer}
    #${EDITOR_ID} .v95-pe-tools button:hover,#${EDITOR_ID} .v95-pe-footer button:hover{filter:brightness(.97)}
    #${EDITOR_ID} .v95-pe-tools label{display:flex;align-items:center;gap:9px;min-width:220px;flex:1;font-size:12px;color:var(--muted,#667085)}
    #${EDITOR_ID} .v95-pe-tools input[type=range]{width:100%;min-width:100px;accent-color:var(--accent,#3154df)}
    #${EDITOR_ID} .v95-pe-footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px}
    #${EDITOR_ID} .v95-pe-footer .primary{background:var(--accent,#3154df);color:white;border-color:var(--accent,#3154df)}
    #${EDITOR_ID} .v95-pe-footer .danger{color:#b42318}
    #${EDITOR_ID} .v95-pe-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:8px}
    #${EDITOR_ID} .v95-pe-meta strong{color:var(--ink,#172033)}
    #${EDITOR_ID} .v95-pe-loading{padding:30px;text-align:center;font-size:13px;color:var(--muted,#667085)}
    @media(max-width:600px){#${EDITOR_ID}{padding:6px;align-items:flex-end}#${EDITOR_ID} .v95-pe-card{width:100%;max-height:96dvh;border-radius:16px 16px 8px 8px;padding:12px}#${EDITOR_ID} canvas{max-height:48dvh}#${EDITOR_ID} .v95-pe-tools label{min-width:100%;order:5}}
    #moveRoutePage .mv-db-ok{display:inline-block;border-radius:999px;padding:4px 8px;background:#dcfce7;color:#166534;font-size:10px;font-weight:800;white-space:normal}
    #moveRoutePage .mv-db-warn{display:inline-block;border-radius:999px;padding:4px 8px;background:#fef3c7;color:#92400e;font-size:10px;font-weight:800;white-space:normal}
    #moveRoutePage .mv-db-miss{display:inline-block;border-radius:999px;padding:4px 8px;background:#fee2e2;color:#991b1b;font-size:10px;font-weight:800;white-space:normal}
    #moveRoutePage .mv-processed-check{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;white-space:nowrap}
    #moveRoutePage .mv-processed-check input{width:17px;height:17px;accent-color:#16834b}
    #moveRoutePage .mv-export-note{margin-top:8px;font-size:11px;color:var(--muted)}
  `;
  document.head.appendChild(style);

  const modal = document.createElement('div');
  modal.id = EDITOR_ID;
  modal.innerHTML = `
    <div class="v95-pe-card" role="dialog" aria-modal="true" aria-labelledby="v95PeTitle">
      <div class="v95-pe-head"><div><h3 id="v95PeTitle">Edit foto sebelum upload</h3><div class="v95-pe-muted" id="v95PeFileLabel">Crop · Putar · Luruskan</div></div><button type="button" id="v95PeClose" aria-label="Tutup">✕</button></div>
      <div class="v95-pe-stage"><canvas id="v95PeCanvas" width="1200" height="800"></canvas></div>
      <div class="v95-pe-meta"><span class="v95-pe-muted" id="v95PeInstruction">Geser area crop untuk memindahkan. Tarik sudut untuk mengubah ukuran.</span><span class="v95-pe-muted" id="v95PeCounter"></span></div>
      <div class="v95-pe-tools">
        <button type="button" id="v95PeRotateLeft">↶ Putar -90°</button>
        <button type="button" id="v95PeRotateRight">↷ Putar +90°</button>
        <button type="button" id="v95PeResetCrop">Reset crop</button>
        <label>Luruskan <input id="v95PeStraighten" type="range" min="-12" max="12" step="0.5" value="0"><strong id="v95PeStraightenValue">0°</strong></label>
      </div>
      <div class="v95-pe-footer"><button type="button" class="danger" id="v95PeCancel">Batal upload</button><button type="button" class="primary" id="v95PeApply">Terapkan & lanjut</button></div>
    </div>`;
  document.body.appendChild(modal);

  const peCanvas = modal.querySelector('#v95PeCanvas');
  const peCtx = peCanvas.getContext('2d', { alpha: false });
  const el = id => modal.querySelector('#' + id);

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function isImageFile(file) { if (!file) return false; const type=String(file.type||'').toLowerCase(); const name=String(file.name||''); return type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|tiff?)$/i.test(name); }
  function normalizeRect(r, bounds) {
    const minW = Math.min(80, bounds.w), minH = Math.min(80, bounds.h);
    r.w = clamp(r.w, minW, bounds.w); r.h = clamp(r.h, minH, bounds.h);
    r.x = clamp(r.x, bounds.x, bounds.x + bounds.w - r.w);
    r.y = clamp(r.y, bounds.y, bounds.y + bounds.h - r.h);
    return r;
  }
  async function fileToImage(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file); } catch (_) {}
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.decoding = 'async'; img.src = url;
      if (img.decode) await img.decode();
      else await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });
      return { image: img, width: img.naturalWidth, height: img.naturalHeight, close() { URL.revokeObjectURL(url); } };
    } catch (e) { URL.revokeObjectURL(url); throw e; }
  }
  function sourceOf(item) { return item.bitmap.image || item.bitmap; }

  function makeTransformed(item) {
    const src = sourceOf(item);
    const capScale = Math.min(1, 8000 / Math.max(item.bitmap.width, item.bitmap.height));
    const w = Math.max(1, Math.round(item.bitmap.width * capScale));
    const h = Math.max(1, Math.round(item.bitmap.height * capScale));
    const angle = (item.rotate + item.straighten) * Math.PI / 180;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const outW = Math.max(1, Math.ceil(w * c + h * s));
    const outH = Math.max(1, Math.ceil(w * s + h * c));
    const canvas = document.createElement('canvas'); canvas.width = outW; canvas.height = outH;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, outW, outH);
    ctx.translate(outW / 2, outH / 2); ctx.rotate(angle); ctx.drawImage(src, -w / 2, -h / 2, w, h);
    return canvas;
  }

  function fitRect(image, canvas) {
    const scale = Math.min((canvas.width - 36) / image.width, (canvas.height - 36) / image.height);
    const w = image.width * scale, h = image.height * scale;
    return { x: (canvas.width - w) / 2, y: (canvas.height - h) / 2, w, h, scale };
  }

  function drawCropOverlay() {
    const r = editor.crop, b = editor.drawRect;
    peCtx.save();
    peCtx.fillStyle = 'rgba(0,0,0,.58)';
    peCtx.fillRect(b.x, b.y, b.w, Math.max(0, r.y - b.y));
    peCtx.fillRect(b.x, r.y + r.h, b.w, Math.max(0, b.y + b.h - (r.y + r.h)));
    peCtx.fillRect(b.x, r.y, Math.max(0, r.x - b.x), r.h);
    peCtx.fillRect(r.x + r.w, r.y, Math.max(0, b.x + b.w - (r.x + r.w)), r.h);
    peCtx.strokeStyle = '#fff'; peCtx.lineWidth = 3; peCtx.setLineDash([]); peCtx.strokeRect(r.x, r.y, r.w, r.h);
    peCtx.strokeStyle = 'rgba(255,255,255,.52)'; peCtx.lineWidth = 1;
    peCtx.beginPath(); peCtx.moveTo(r.x + r.w / 3, r.y); peCtx.lineTo(r.x + r.w / 3, r.y + r.h); peCtx.moveTo(r.x + 2 * r.w / 3, r.y); peCtx.lineTo(r.x + 2 * r.w / 3, r.y + r.h); peCtx.moveTo(r.x, r.y + r.h / 3); peCtx.lineTo(r.x + r.w, r.y + r.h / 3); peCtx.moveTo(r.x, r.y + 2 * r.h / 3); peCtx.lineTo(r.x + r.w, r.y + 2 * r.h / 3); peCtx.stroke();
    peCtx.fillStyle = '#fff';
    [[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h]].forEach(([x,y])=>{peCtx.beginPath();peCtx.arc(x,y,8,0,Math.PI*2);peCtx.fill();peCtx.strokeStyle='#1d4ed8';peCtx.lineWidth=2;peCtx.stroke();});
    peCtx.restore();
  }

  function renderEditor() {
    if (!editor) return;
    const item = editor.items[editor.index];
    item.transformed = makeTransformed(item);
    peCtx.fillStyle = '#15191f'; peCtx.fillRect(0, 0, peCanvas.width, peCanvas.height);
    editor.drawRect = fitRect(item.transformed, peCanvas);
    peCtx.drawImage(item.transformed, editor.drawRect.x, editor.drawRect.y, editor.drawRect.w, editor.drawRect.h);
    if (!editor.crop || editor.resetCrop) {
      const b = editor.drawRect;
      editor.crop = { x: b.x + b.w * .02, y: b.y + b.h * .02, w: b.w * .96, h: b.h * .96 };
      editor.resetCrop = false;
    }
    editor.crop = normalizeRect(editor.crop, editor.drawRect);
    drawCropOverlay();
    el('v95PeFileLabel').textContent = `${item.file.name} · ${Math.round(item.bitmap.width)} × ${Math.round(item.bitmap.height)}`;
    el('v95PeCounter').textContent = `${editor.index + 1} / ${editor.items.length}`;
    el('v95PeStraighten').value = String(item.straighten);
    el('v95PeStraightenValue').textContent = `${item.straighten.toFixed(1)}°`;
  }

  function pointerPoint(event) {
    const r = peCanvas.getBoundingClientRect();
    return { x: (event.clientX - r.left) * peCanvas.width / r.width, y: (event.clientY - r.top) * peCanvas.height / r.height };
  }
  function nearCorner(p, r) {
    const corners = [{k:'nw',x:r.x,y:r.y},{k:'ne',x:r.x+r.w,y:r.y},{k:'sw',x:r.x,y:r.y+r.h},{k:'se',x:r.x+r.w,y:r.y+r.h}];
    return corners.find(c => Math.hypot(p.x-c.x,p.y-c.y) < 28)?.k || '';
  }
  function onPointerDown(e) {
    if (!editor) return;
    e.preventDefault(); const p = pointerPoint(e), r = editor.crop;
    const corner = nearCorner(p, r);
    const inside = p.x >= r.x && p.x <= r.x+r.w && p.y >= r.y && p.y <= r.y+r.h;
    editor.drag = { mode: corner ? 'resize' : inside ? 'move' : 'new', corner, start:p, original:{...r} };
    if (editor.drag.mode === 'new') editor.crop = { x:p.x, y:p.y, w:1, h:1 };
    peCanvas.setPointerCapture?.(e.pointerId); renderEditorAfterPointer();
  }
  function renderEditorAfterPointer() {
    const item = editor.items[editor.index];
    peCtx.fillStyle='#15191f';peCtx.fillRect(0,0,peCanvas.width,peCanvas.height);
    peCtx.drawImage(item.transformed,editor.drawRect.x,editor.drawRect.y,editor.drawRect.w,editor.drawRect.h);
    editor.crop=normalizeRect(editor.crop,editor.drawRect);drawCropOverlay();
  }
  function onPointerMove(e) {
    if (!editor?.drag) return;
    e.preventDefault(); const p=pointerPoint(e), d=editor.drag, b=editor.drawRect, o=d.original;
    if(d.mode==='move'){
      editor.crop={...o,x:o.x+p.x-d.start.x,y:o.y+p.y-d.start.y};
      editor.crop.x=clamp(editor.crop.x,b.x,b.x+b.w-o.w);editor.crop.y=clamp(editor.crop.y,b.y,b.y+b.h-o.h);
    }else if(d.mode==='new'){
      const x1=clamp(d.start.x,b.x,b.x+b.w),y1=clamp(d.start.y,b.y,b.y+b.h),x2=clamp(p.x,b.x,b.x+b.w),y2=clamp(p.y,b.y,b.y+b.h);
      editor.crop={x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.max(1,Math.abs(x2-x1)),h:Math.max(1,Math.abs(y2-y1))};
    }else{
      let x=o.x,y=o.y,w=o.w,h=o.h;
      if(d.corner.includes('w')){x=clamp(p.x,b.x,o.x+o.w-80);w=o.x+o.w-x;}
      if(d.corner.includes('e')){w=clamp(p.x-o.x,80,b.x+b.w-o.x);}
      if(d.corner.includes('n')){y=clamp(p.y,b.y,o.y+o.h-80);h=o.y+o.h-y;}
      if(d.corner.includes('s')){h=clamp(p.y-o.y,80,b.y+b.h-o.y);}
      editor.crop={x,y,w,h};
    }
    renderEditorAfterPointer();
  }
  function onPointerUp() { if (editor) editor.drag=null; }
  peCanvas.addEventListener('pointerdown',onPointerDown);
  peCanvas.addEventListener('pointermove',onPointerMove);
  peCanvas.addEventListener('pointerup',onPointerUp);
  peCanvas.addEventListener('pointercancel',onPointerUp);

  function cleanupEditor() {
    if (!editor) return;
    editor.items.forEach(x => { try { x.bitmap.close?.(); } catch (_) {} try { if(x.bitmap.image?.src) URL.revokeObjectURL(x.bitmap.image.src); } catch (_) {} });
    editor = null; modal.classList.remove('show');
  }
  async function openCurrentEditorItem() {
    const item=editor.items[editor.index];
    el('v95PeApply').disabled=true;
    el('v95PeFileLabel').textContent='Membuka foto…';
    try { item.bitmap=await fileToImage(item.file); item.rotate=0; item.straighten=0; editor.crop=null; editor.resetCrop=true; renderEditor(); el('v95PeApply').disabled=false; }
    catch(e){ alert(`Foto tidak dapat dibuka untuk diedit: ${item.file.name}\n${e.message||e}`); cancelEditor(); }
  }
  async function openEditor(input, files) {
    const imageFiles=files.filter(isImageFile);
    if(!imageFiles.length)return;
    editor={input,files,items:imageFiles.map(file=>({file,bitmap:null,rotate:0,straighten:0,transformed:null})),index:0,results:new Map(),crop:null,drawRect:null,drag:null};
    modal.classList.add('show');
    await openCurrentEditorItem();
  }
  function cancelEditor() {
    const input=editor?.input;
    cleanupEditor();
    if(input)input.value='';
  }
  function outputEditedFile() {
    const item=editor.items[editor.index], b=editor.drawRect, r=editor.crop, t=item.transformed;
    const sx=clamp((r.x-b.x)/b.w*t.width,0,t.width),sy=clamp((r.y-b.y)/b.h*t.height,0,t.height);
    const sw=clamp(r.w/b.w*t.width,1,t.width-sx),sh=clamp(r.h/b.h*t.height,1,t.height-sy);
    const out=document.createElement('canvas');out.width=Math.max(1,Math.round(sw));out.height=Math.max(1,Math.round(sh));
    const ctx=out.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);ctx.drawImage(t,sx,sy,sw,sh,0,0,out.width,out.height);
    return new Promise((resolve,reject)=>out.toBlob(blob=>{
      if(!blob)return reject(new Error('Gagal membuat hasil edit foto.'));
      const newName=item.file.name.replace(/\.[^.]+$/,'')+'.jpg';
      resolve(new File([blob],newName,{type:'image/jpeg',lastModified:Date.now()}));
    },'image/jpeg',.92));
  }
  async function applyEditor() {
    if(!editor)return;
    const apply=el('v95PeApply');apply.disabled=true;apply.textContent='Memproses…';
    try{
      const item=editor.items[editor.index];
      editor.results.set(item.file,await outputEditedFile());
      if(editor.index+1<editor.items.length){editor.index++;editor.crop=null;editor.resetCrop=true;apply.textContent='Terapkan & lanjut';await openCurrentEditorItem();return;}
      const dt=new DataTransfer();
      editor.files.forEach(file=>dt.items.add(editor.results.get(file)||file));
      const input=editor.input;input.files=dt.files;
      bypassInputs.add(input);cleanupEditor();
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }catch(e){alert('Gagal menerapkan edit foto: '+(e.message||e));apply.disabled=false;apply.textContent='Terapkan & lanjut';}
  }
  el('v95PeRotateLeft').addEventListener('click',()=>{if(!editor)return;const x=editor.items[editor.index];x.rotate-=90;editor.resetCrop=true;renderEditor();});
  el('v95PeRotateRight').addEventListener('click',()=>{if(!editor)return;const x=editor.items[editor.index];x.rotate+=90;editor.resetCrop=true;renderEditor();});
  el('v95PeResetCrop').addEventListener('click',()=>{if(editor){editor.resetCrop=true;renderEditor();}});
  el('v95PeStraighten').addEventListener('input',e=>{if(!editor)return;editor.items[editor.index].straighten=Number(e.target.value)||0;editor.resetCrop=true;renderEditor();});
  el('v95PeApply').addEventListener('click',applyEditor);
  el('v95PeCancel').addEventListener('click',cancelEditor);
  el('v95PeClose').addEventListener('click',cancelEditor);
  modal.addEventListener('click',e=>{if(e.target===modal)cancelEditor();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editor)cancelEditor();});

  document.addEventListener('change',function(e){
    const input=e.target;
    if(!(input instanceof HTMLInputElement)||input.type!=='file')return;
    if(bypassInputs.has(input)){bypassInputs.delete(input);return;}
    const files=Array.from(input.files||[]);
    if(!files.some(isImageFile))return;
    // Intercept in capture phase so every existing module upload handler receives
    // only the edited File after the user presses Apply.
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
    openEditor(input,files);
  },true);

  // ---------------------------------------------------------------------------
  // 2) Move Route: live database status + same-day processed checkbox.
  // ---------------------------------------------------------------------------
  function mvNormalizeWeekSafe(v){
    const z=String(v??'').trim().replace(/\s+/g,'').replace(/[–—]/g,'-');
    if(['1-3','1,3','1/3'].includes(z))return '1-3';
    if(['2-4','2,4','2/4'].includes(z))return '2-4';
    if(['1-2-3-4','1,2,3,4','1234','1-4','ALL'].includes(z.toUpperCase()))return 'ALL';
    return z;
  }
  function mvCheckCurrentDatabase(detail){
    const code=String(detail?.code||'').trim(),da=String(detail?.target_da||'').trim(),route=String(detail?.target_route||'').trim(),week=mvNormalizeWeekSafe(detail?.target_week);
    if(!code||!da||!route||!week||typeof rows!=='function'||!db)return {match:false,status:'Database belum diperiksa'};
    let assignments=[];
    try{assignments=rows(`SELECT da_code,hp,minggu FROM assignments WHERE trim(customer_code)=trim(?) AND upper(trim(da_code))=upper(trim(?))`,[code,da]);}
    catch(e){return {match:false,status:'Gagal memeriksa database'};}
    const exact=assignments.find(a=>String(a.hp??'').trim()===route&&(mvNormalizeWeekSafe(a.minggu)===week||mvNormalizeWeekSafe(a.minggu)==='ALL'));
    if(exact)return {match:true,status:'Sudah ada pada rute',detail:'DA Tobe, Rute, dan Pekan sudah sesuai Data Customer'};
    const sameRoute=assignments.find(a=>String(a.hp??'').trim()===route);
    if(sameRoute)return {match:false,status:'Rute ada · pekan berbeda',detail:`Data Customer memakai Pekan ${sameRoute.minggu||'kosong'}`};
    if(assignments.length)return {match:false,status:'DA ada · rute/pekan berbeda',detail:'DA tujuan sudah ada, tetapi Rute atau Pekan belum sesuai'};
    return {match:false,status:'Belum ada pada rute',detail:'Belum ditemukan pasangan DA Tobe, Rute, dan Pekan pada Data Customer'};
  }
  function mvGetProcessedHistoryRecord(id){
    const rec=rows('SELECT id,process_date,customer_code,target_da,target_route,target_week,created_at,result_json FROM move_route_history WHERE id=?',[id])[0];
    if(!rec)return null;
    let obj={};try{obj=JSON.parse(rec.result_json||'{}')}catch(_){}
    obj.detail=obj.detail||{};
    obj._historyId=Number(rec.id);obj._historyCreatedAt=rec.created_at;
    obj._dbCheck=mvCheckCurrentDatabase(obj.detail);
    obj._manualProcessed=!!obj.detail.manual_processed;
    obj._done=obj._dbCheck.match||obj._manualProcessed;
    return obj;
  }

  // Show the live Data Customer match already in the input queue, before Run.
  window.mvGetRouteDbStatus = mvCheckCurrentDatabase;
  function ensureMoveQueueHeader(){
    const body=document.getElementById('mvQueueBody');const tr=body?.closest('table')?.querySelector('thead tr');
    if(!tr||tr.dataset.v95StatusCol==='1')return;
    const th=document.createElement('th');th.textContent='Status Data Customer';
    const last=tr.lastElementChild;if(last)tr.insertBefore(th,last);else tr.appendChild(th);
    tr.dataset.v95StatusCol='1';
  }
  if(typeof mvRenderQueue==='function'){
    mvRenderQueue=function(){
      ensureMoveQueueHeader();
      const count=document.getElementById('mvQueueCount'),body=document.getElementById('mvQueueBody');
      if(count)count.textContent=mvQueue.length.toLocaleString('id-ID')+' customer';
      if(body)body.innerHTML=mvQueue.length?mvQueue.map((x,i)=>{
        const dbCheck=mvCheckCurrentDatabase({code:x.code,target_da:x.da,target_route:x.route,target_week:x.week});
        const badge=dbCheck.match?`<span class="mv-db-ok" title="${esc(dbCheck.detail)}">✓ Sudah ada pada rute</span>`:
          dbCheck.status.includes('berbeda')?`<span class="mv-db-warn" title="${esc(dbCheck.detail)}">! ${esc(dbCheck.status)}</span>`:
          `<span class="mv-db-miss" title="${esc(dbCheck.detail)}">○ Belum ada pada rute</span>`;
        return `<tr><td>${i+1}</td><td>${esc(x.code)}</td><td>${esc(x.da)}</td><td>${esc(x.route)}</td><td>${esc(x.week)}</td><td>${badge}</td><td><button type="button" class="mv-action" onclick="mvEdit(${i})">Edit</button> <button type="button" class="mv-action" onclick="mvRemove(${i})">Hapus</button></td></tr>`;
      }).join(''):'<tr><td colspan="7" class="muted">Belum ada data.</td></tr>';
    };
  }

  if(typeof mvGetFilteredHistory==='function'){
    mvGetFilteredHistory=function(){
      const date=document.getElementById('mvHistoryDate')?.value,site=document.getElementById('mvHistorySite')?.value||'';
      if(!date||!db)return [];
      let recs=rows('SELECT id,created_at,result_json FROM move_route_history WHERE process_date=? ORDER BY id',[date]).map(rec=>{
        let item={};try{item=JSON.parse(rec.result_json||'{}')}catch(_){}
        item.detail=item.detail||{};item._historyId=Number(rec.id);item._historyCreatedAt=rec.created_at;
        item._dbCheck=mvCheckCurrentDatabase(item.detail);item._manualProcessed=!!item.detail.manual_processed;
        item._done=item._dbCheck.match||item._manualProcessed;
        return item;
      });
      if(site)recs=recs.filter(x=>String(x.row?.[15]||x.detail?.target_site||'')===site);
      return recs;
    };
  }

  window.mvToggleProcessed=async function(id,checked){
    try{
      const rec=rows('SELECT result_json FROM move_route_history WHERE id=?',[id])[0];if(!rec)throw new Error('Riwayat tidak ditemukan.');
      const obj=JSON.parse(rec.result_json||'{}');obj.detail=obj.detail||{};
      obj.detail.manual_processed=!!checked;
      obj.detail.manual_processed_at=checked?new Date().toISOString():'';
      db.run('UPDATE move_route_history SET result_json=? WHERE id=?',[JSON.stringify(obj),id]);
      await persist();
      if(typeof mvShowHistory==='function')mvShowHistory();
      if(typeof toast==='function')toast(checked?'Ditandai sudah diproses. Baris ini tidak akan ikut ekspor CSV berikutnya.':'Tanda proses dibatalkan. Baris dapat ikut ekspor jika belum sesuai database.');
    }catch(e){alert('Gagal menyimpan tanda proses: '+(e.message||e));}
  };

  // Protect same-day input queue from adding the exact same proposal twice.
  if(typeof mvAddRow==='function'){
    const originalMvAddRow=mvAddRow;
    mvAddRow=function(code,da,route,week){
      const c=String(code??'').trim().replace(/\.0$/,''),d=String(da??'').trim(),r=String(route??'').trim(),w=mvNormalizeWeekSafe(week);
      if(db&&c&&d&&r&&w){
        const old=rows('SELECT id,result_json FROM move_route_history WHERE process_date=? AND customer_code=? AND upper(target_da)=upper(?) AND target_route=?',[mvToday(),c,d,r]).find(x=>{
          try{return mvNormalizeWeekSafe(JSON.parse(x.result_json||'{}').detail?.target_week)===w;}catch(_){return false;}
        });
        if(old)throw new Error(`Usulan ${c}/${d}/${r}/${w} sudah tercatat pada riwayat hari ini. Periksa status database atau edit riwayat lama agar tidak terduplikasi.`);
      }
      return originalMvAddRow(code,da,route,week);
    };
  }

  function ensureMoveRouteHeader(){
    const body=document.getElementById('mvHistoryBody');const tr=body?.closest('table')?.querySelector('thead tr');if(!tr||tr.dataset.v95StatusCols==='1')return;
    const th=document.createElement('th');th.textContent='Status Data Customer';
    const th2=document.createElement('th');th2.textContent='Sudah Proses';
    const last=tr.lastElementChild;if(last){tr.insertBefore(th,last);tr.insertBefore(th2,last);}else{tr.append(th,th2);}
    tr.dataset.v95StatusCols='1';
    body.addEventListener('change',e=>{const input=e.target.closest('input[data-mv-processed-id]');if(input)window.mvToggleProcessed(Number(input.dataset.mvProcessedId),input.checked);});
  }

  if(typeof mvShowHistory==='function'){
    mvShowHistory=function(){
      ensureMoveRouteHeader();
      const date=document.getElementById('mvHistoryDate')?.value,body=document.getElementById('mvHistoryBody');
      if(!db||!date){
        const summary=document.getElementById('mvHistorySummary');if(summary)summary.textContent='Belum ada riwayat proses.';
        if(body)body.innerHTML='<tr><td colspan="14" class="muted">Pilih tanggal untuk melihat detail.</td></tr>';
        const exp=document.getElementById('mvExportHistory'),del=document.getElementById('mvDeleteHistory');if(exp)exp.disabled=true;if(del)del.disabled=true;return;
      }
      const recs=mvGetFilteredHistory();
      const counts=recs.reduce((a,x)=>(a[x.detail?.proses]=(a[x.detail?.proses]||0)+1,a),{});
      const autoDone=recs.filter(x=>x._dbCheck?.match).length,manualDone=recs.filter(x=>x._manualProcessed&&!x._dbCheck?.match).length;
      const pending=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&!x._done).length;
      const site=document.getElementById('mvHistorySite')?.value||'';
      const summary=document.getElementById('mvHistorySummary');
      if(summary)summary.innerHTML=`<b>${esc(date)}</b> · ${site?('Site Tobe '+esc(site)+' · '):''}${recs.length.toLocaleString('id-ID')} customer · <span class="mv-pill mv-CR">CR ${counts.CR||0}</span> <span class="mv-pill mv-PR">PR ${counts.PR||0}</span> <span class="mv-pill mv-Tetap">Tetap ${counts.Tetap||0}</span><br><b>Validasi Data Customer:</b> ${autoDone} sudah ada pada rute · <b>Ditandai sudah proses:</b> ${manualDone} · <b>Siap ekspor:</b> ${pending}`;
      if(body)body.innerHTML=recs.map((x,i)=>{
        const d=x.detail||{},dbCheck=x._dbCheck||{match:false,status:'Belum diperiksa'},checked=x._done?'checked':'',disabled=x._dbCheck?.match?'disabled':'';
        const dbBadge=dbCheck.match?`<span class="mv-db-ok" title="${esc(dbCheck.detail)}">✓ ${esc(dbCheck.status)}</span>`:
          dbCheck.status.includes('berbeda')?`<span class="mv-db-warn" title="${esc(dbCheck.detail)}">! ${esc(dbCheck.status)}</span>`:
          `<span class="mv-db-miss" title="${esc(dbCheck.detail)}">○ ${esc(dbCheck.status)}</span>`;
        const processControl=`<label class="mv-processed-check"><input type="checkbox" data-mv-processed-id="${x._historyId}" ${checked} ${disabled}> Sudah proses</label>`;
        return `<tr><td>${i+1}</td><td>${esc(d.code)}</td><td>${esc(d.name)}</td><td>${esc(d.asis_da)}</td><td>${esc(d.asis_route)}</td><td>${esc(d.asis_week)}</td><td>${esc(d.target_da)}</td><td>${esc(d.target_route)}</td><td>${esc(d.target_week)}</td><td><b class="mv-${esc(d.proses)}">${esc(d.proses)}</b></td><td>${esc(d.area_check)}</td><td>${dbBadge}</td><td>${processControl}</td><td><button type="button" class="mv-action" onclick="mvOpenHistoryEdit(${x._historyId})">Edit</button> <button type="button" class="mv-action" onclick="mvDeleteHistoryRow(${x._historyId})">Hapus</button></td></tr>`;
      }).join('')||'<tr><td colspan="14">Tidak ada data untuk filter ini.</td></tr>';
      const exp=document.getElementById('mvExportHistory'),del=document.getElementById('mvDeleteHistory');
      if(exp)exp.disabled=!recs.some(x=>['CR','PR'].includes(x.detail?.proses)&&!x._done);
      if(del)del.disabled=!recs.length;
    };
  }

  if(typeof mvExportSelected==='function'){
    mvExportSelected=function(){
      const date=document.getElementById('mvHistoryDate')?.value;if(!date)return;
      const recs=mvGetFilteredHistory();
      const ready=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&!x._done);
      const skipped=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&x._done).length;
      const exportable=['CR','PR'].filter(kind=>ready.some(x=>x.detail?.proses===kind));
      if(!exportable.length){alert(`Tidak ada data CR/PR yang perlu diekspor. ${skipped} baris sudah diproses atau sudah sesuai Data Customer.`);return;}
      const sites=[...new Set(ready.filter(x=>exportable.includes(x.detail?.proses)).map(x=>String(x.row?.[15]||x.detail?.target_site||'')).filter(Boolean))];
      const selectedSite=document.getElementById('mvHistorySite')?.value||'';
      const siteCode=selectedSite==='222613'?'PWK':selectedSite==='222612'?'CLP':(sites.length===1?(sites[0]==='222613'?'PWK':sites[0]==='222612'?'CLP':sites[0]):'ALL');
      const dateLabel=date.slice(8,10)+date.slice(5,7)+date.slice(2,4);
      exportable.forEach((kind,i)=>{
        const subset=ready.filter(x=>x.detail?.proses===kind);
        const filename=`${kind}_${siteCode}_${dateLabel}_1.csv`;
        setTimeout(()=>mvDownloadCsv(subset.map(mvPrepareCsvRow),filename),i*500);
      });
      const status=document.getElementById('mvStatus');if(status)status.textContent=`Ekspor ${exportable.length} file: ${exportable.map(k=>k+'_'+siteCode).join(', ')} · ${dateLabel}. ${skipped} baris lama dilewati karena sudah diproses/sudah cocok pada Data Customer.`;
    };
  }

  // Existing history edits should retain the manual processed flag.
  if(typeof mvSaveHistoryEdit==='function'){
    const originalSaveEdit=mvSaveHistoryEdit;
    mvSaveHistoryEdit=async function(){
      const id=mvEditingHistoryId;
      let wasProcessed=false;
      try{const old=rows('SELECT result_json FROM move_route_history WHERE id=?',[id])[0];wasProcessed=!!JSON.parse(old?.result_json||'{}').detail?.manual_processed;}catch(_){}
      await originalSaveEdit();
      if(id&&wasProcessed){
        try{const fresh=rows('SELECT result_json FROM move_route_history WHERE id=?',[id])[0];if(fresh){const obj=JSON.parse(fresh.result_json||'{}');obj.detail=obj.detail||{};obj.detail.manual_processed=true;obj.detail.manual_processed_at=obj.detail.manual_processed_at||new Date().toISOString();db.run('UPDATE move_route_history SET result_json=? WHERE id=?',[JSON.stringify(obj),id]);await persist();mvLoadHistory();}}catch(e){console.warn('Menjaga tanda proses setelah edit riwayat:',e.message||e);}
      }
    };
  }

  // Inform users that the afternoon export contains only unchecked/unmatched rows.
  const historySummary=document.getElementById('mvHistorySummary');
  if(historySummary&&!historySummary.dataset.v95ProcessedHint){
    const hint=document.createElement('div');hint.className='mv-export-note';hint.textContent='Baris dengan status “Sudah ada pada rute” otomatis dilewati saat ekspor. Centang “Sudah proses” pada hasil batch pagi agar tidak ikut CSV usulan tambahan sore hari.';
    historySummary.insertAdjacentElement('afterend',hint);historySummary.dataset.v95ProcessedHint='1';
  }

  // Ensure the added columns are present whenever the route page is shown.
  ensureMoveRouteHeader();
  if(typeof mvShowHistory==='function'&&document.getElementById('mvHistoryDate')?.value){try{mvShowHistory();}catch(e){console.warn('Move-route status refresh:',e.message||e);}}
})();
