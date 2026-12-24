/* CustomerStudio V95 add-on: lightweight photo editor + processed-aware move-route export.
   No new Turso tables or SQL columns are required. Photo edit is applied before
   existing upload listeners receive the File. Move-route flags live in result_json. */
(function () {
  'use strict';

  // The active V95 integration exposes the authenticated owner through
  // v95GetAccessContext(); this add-on must not use a removed legacy global.
  function mvGetAccessOwnerId() {
    try {
      const context = typeof window.v95GetAccessContext === 'function' ? (window.v95GetAccessContext() || {}) : {};
      const offlineProfile = window.CDS_V95_OFFLINE_PROFILE || {};
      const profile = context.access || context.profile || offlineProfile;
      const sessionUserId = typeof v95Session !== 'undefined' ? v95Session?.user?.id : '';
      return String(context.owner_id || profile?.owner_id || offlineProfile.owner_id || sessionUserId || '');
    } catch (_) {
      const sessionUserId = typeof v95Session !== 'undefined' ? v95Session?.user?.id : '';
      return String(window.CDS_V95_OFFLINE_PROFILE?.owner_id || sessionUserId || '');
    }
  }

  // ---------------------------------------------------------------------------
  // 1) Shared lightweight photo editor for every image file input in the app.
  // ---------------------------------------------------------------------------
  const EDITOR_ID = 'v95PhotoEditModal';
  const bypassInputs = new WeakSet();
  let editor = null;

  const style = document.createElement('style');
  style.id = 'v95-photo-edit-style';
  style.textContent = `
    #${EDITOR_ID}{position:fixed;inset:0;z-index:12050;display:none;align-items:center;justify-content:center;padding:10px;background:rgba(7,12,22,.78);overscroll-behavior:contain}
    #${EDITOR_ID}.show{display:flex}
    #${EDITOR_ID} .v95-pe-card{display:flex;flex-direction:column;width:min(1120px,99vw);height:min(96dvh,980px);max-height:98dvh;overflow:auto;background:var(--panel,#fff);color:var(--ink,#172033);border:1px solid var(--line,#ddd);border-radius:16px;box-shadow:0 24px 70px rgba(0,0,0,.32);padding:14px}
    #${EDITOR_ID} .v95-pe-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    #${EDITOR_ID} .v95-pe-head h3{margin:0;font-size:17px}
    #${EDITOR_ID} .v95-pe-muted{font-size:12px;color:var(--muted,#667085);line-height:1.5}
    #${EDITOR_ID} .v95-pe-stage{display:flex;align-items:center;justify-content:center;width:100%;flex:1 1 auto;min-height:0;background:#15191f;border-radius:12px;overflow:hidden;touch-action:none;line-height:0;position:relative}
    #${EDITOR_ID} canvas{display:block;width:100%;height:auto;max-height:68dvh;object-fit:contain;touch-action:none;cursor:crosshair;margin:auto}
    #${EDITOR_ID} .v95-pe-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
    #${EDITOR_ID} .v95-pe-tools button,#${EDITOR_ID} .v95-pe-aspect-tools button,#${EDITOR_ID} .v95-pe-footer button{border:1px solid var(--line,#ddd);border-radius:9px;padding:9px 12px;background:var(--panel,#fff);color:var(--ink,#172033);font:inherit;font-size:12px;cursor:pointer}
    #${EDITOR_ID} .v95-pe-tools button:hover,#${EDITOR_ID} .v95-pe-aspect-tools button:hover,#${EDITOR_ID} .v95-pe-footer button:hover{filter:brightness(.97)}
    #${EDITOR_ID} .v95-pe-aspect-tools{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:9px}
    #${EDITOR_ID} .v95-pe-aspect-tools span{font-size:12px;font-weight:750;color:var(--muted,#667085);margin-right:3px}
    #${EDITOR_ID} .v95-pe-aspect-tools button[aria-pressed=true]{background:var(--accent,#3154df);border-color:var(--accent,#3154df);color:#fff}
    #${EDITOR_ID} .v95-pe-tools label{display:flex;align-items:center;gap:9px;min-width:220px;flex:1;font-size:12px;color:var(--muted,#667085)}
    #${EDITOR_ID} .v95-pe-tools input[type=range]{width:100%;min-width:100px;accent-color:var(--accent,#3154df)}
    #${EDITOR_ID} .v95-pe-footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px}
    #${EDITOR_ID} .v95-pe-footer .primary{background:var(--accent,#3154df);color:white;border-color:var(--accent,#3154df)}
    #${EDITOR_ID} .v95-pe-footer .danger{color:#b42318}
    #${EDITOR_ID} .v95-pe-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:8px}
    #${EDITOR_ID} .v95-pe-meta strong{color:var(--ink,#172033)}
    #${EDITOR_ID} .v95-pe-loading{padding:30px;text-align:center;font-size:13px;color:var(--muted,#667085)}
    @media(max-width:700px){
      #${EDITOR_ID}{padding:2px;align-items:stretch;justify-content:center}
      #${EDITOR_ID} .v95-pe-card{width:100%;height:99dvh;max-height:99dvh;min-height:0;border-radius:10px;padding:9px;gap:2px}
      #${EDITOR_ID} .v95-pe-head{margin-bottom:6px}
      #${EDITOR_ID} .v95-pe-head h3{font-size:16px}
      #${EDITOR_ID} .v95-pe-stage{min-height:0;flex:1 1 auto;border-radius:9px}
      #${EDITOR_ID} canvas{width:100%;max-height:68dvh}
      #${EDITOR_ID} .v95-pe-meta{margin-top:5px}
      #${EDITOR_ID} .v95-pe-tools{gap:6px;margin-top:7px}
      #${EDITOR_ID} .v95-pe-tools button,#${EDITOR_ID} .v95-pe-aspect-tools button{min-height:38px;padding:7px 9px;font-size:11px}
      #${EDITOR_ID} .v95-pe-tools label{min-width:100%;order:5}
      #${EDITOR_ID} .v95-pe-footer{margin-top:8px;position:sticky;bottom:0;padding-top:6px;background:var(--panel,#fff)}
      #${EDITOR_ID} .v95-pe-footer button{min-height:42px;flex:1}
    }
    @media(min-width:701px){#${EDITOR_ID} .v95-pe-stage{min-height:320px}}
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
      <div class="v95-pe-aspect-tools" role="group" aria-label="Rasio crop">
        <span>Rasio crop:</span>
        <button type="button" data-v95-pe-aspect="0" aria-pressed="true">Bebas</button>
        <button type="button" data-v95-pe-aspect="0.75" aria-pressed="false">Portrait 3:4</button>
        <button type="button" data-v95-pe-aspect="1.3333333333" aria-pressed="false">Landscape 4:3</button>
      </div>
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
  function normalizeAspectRect(r, bounds, ratio) {
    const maxW=Math.min(bounds.w,bounds.h*ratio);
    const minW=Math.min(80,maxW);
    r.w=clamp(r.w,minW,maxW);r.h=r.w/ratio;
    r.x=clamp(r.x,bounds.x,bounds.x+bounds.w-r.w);
    r.y=clamp(r.y,bounds.y,bounds.y+bounds.h-r.h);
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

  function makeDefaultCrop(bounds, ratio) {
    const maxW=bounds.w*.96,maxH=bounds.h*.96;
    let w=maxW,h=maxH;
    if(ratio>0){if(w/h>ratio)w=h*ratio;else h=w/ratio;}
    return {x:bounds.x+(bounds.w-w)/2,y:bounds.y+(bounds.h-h)/2,w,h};
  }
  function cropFromAspectDrag(start, point, bounds, ratio) {
    const sx=point.x>=start.x?1:-1,sy=point.y>=start.y?1:-1;
    const maxW=sx>0?bounds.x+bounds.w-start.x:start.x-bounds.x;
    const maxH=sy>0?bounds.y+bounds.h-start.y:start.y-bounds.y;
    let w=Math.max(1,Math.abs(point.x-start.x)),h=Math.max(1,Math.abs(point.y-start.y));
    if(w/h>ratio)h=w/ratio;else w=h*ratio;
    const scale=Math.max(0,Math.min(1,maxW/Math.max(1,w),maxH/Math.max(1,h)));w*=scale;h*=scale;
    return normalizeAspectRect({x:sx>0?start.x:start.x-w,y:sy>0?start.y:start.y-h,w:Math.max(1,w),h:Math.max(1,h)},bounds,ratio);
  }
  function resizeAspectCrop(point, drag, bounds, ratio) {
    const west=drag.corner.includes('w'),north=drag.corner.includes('n'),old=drag.original;
    const anchorX=west?old.x+old.w:old.x,anchorY=north?old.y+old.h:old.y;
    const maxW=west?anchorX-bounds.x:bounds.x+bounds.w-anchorX;
    const maxH=north?anchorY-bounds.y:bounds.y+bounds.h-anchorY;
    let w=Math.max(1,Math.abs(point.x-anchorX)),h=Math.max(1,Math.abs(point.y-anchorY));
    if(w/h>ratio)h=w/ratio;else w=h*ratio;
    const scale=Math.max(0,Math.min(1,maxW/Math.max(1,w),maxH/Math.max(1,h)));w*=scale;h*=scale;
    return normalizeAspectRect({x:west?anchorX-w:anchorX,y:north?anchorY-h:anchorY,w:Math.max(1,w),h:Math.max(1,h)},bounds,ratio);
  }
  function syncAspectButtons(){
    modal.querySelectorAll('[data-v95-pe-aspect]').forEach(button=>{
      const chosen=Number(button.dataset.v95PeAspect||0);
      button.setAttribute('aria-pressed',String(Math.abs(chosen-(editor?.aspectRatio||0))<0.0001));
    });
  }
  function setCropAspect(ratio){
    if(!editor)return;
    editor.aspectRatio=Number(ratio)||0;
    editor.crop=makeDefaultCrop(editor.drawRect,editor.aspectRatio);
    syncAspectButtons();renderEditorAfterPointer();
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
      editor.crop = makeDefaultCrop(editor.drawRect, editor.aspectRatio);
      editor.resetCrop = false;
    }
    editor.crop = editor.aspectRatio>0 ? normalizeAspectRect(editor.crop,editor.drawRect,editor.aspectRatio) : normalizeRect(editor.crop,editor.drawRect);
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
    if (editor.drag.mode === 'new') editor.crop = editor.aspectRatio>0 ? cropFromAspectDrag(p,p,editor.drawRect,editor.aspectRatio) : { x:p.x, y:p.y, w:1, h:1 };
    peCanvas.setPointerCapture?.(e.pointerId); renderEditorAfterPointer();
  }
  function renderEditorAfterPointer() {
    const item = editor.items[editor.index];
    peCtx.fillStyle='#15191f';peCtx.fillRect(0,0,peCanvas.width,peCanvas.height);
    peCtx.drawImage(item.transformed,editor.drawRect.x,editor.drawRect.y,editor.drawRect.w,editor.drawRect.h);
    editor.crop=editor.aspectRatio>0?normalizeAspectRect(editor.crop,editor.drawRect,editor.aspectRatio):normalizeRect(editor.crop,editor.drawRect);drawCropOverlay();
  }
  function onPointerMove(e) {
    if (!editor?.drag) return;
    e.preventDefault(); const p=pointerPoint(e), d=editor.drag, b=editor.drawRect, o=d.original;
    if(d.mode==='move'){
      editor.crop={...o,x:o.x+p.x-d.start.x,y:o.y+p.y-d.start.y};
      editor.crop.x=clamp(editor.crop.x,b.x,b.x+b.w-o.w);editor.crop.y=clamp(editor.crop.y,b.y,b.y+b.h-o.h);
    }else if(d.mode==='new'){
      const x1=clamp(d.start.x,b.x,b.x+b.w),y1=clamp(d.start.y,b.y,b.y+b.h),x2=clamp(p.x,b.x,b.x+b.w),y2=clamp(p.y,b.y,b.y+b.h);
      editor.crop=editor.aspectRatio>0
        ? cropFromAspectDrag({x:x1,y:y1},{x:x2,y:y2},b,editor.aspectRatio)
        : {x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.max(1,Math.abs(x2-x1)),h:Math.max(1,Math.abs(y2-y1))};
    }else if(editor.aspectRatio>0){
      editor.crop=resizeAspectCrop(p,d,b,editor.aspectRatio);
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
    try {
      item.bitmap=await fileToImage(item.file); item.rotate=0; item.straighten=0;
      const portrait=item.bitmap.height>item.bitmap.width*1.05;
      peCanvas.width=portrait?1000:1200;peCanvas.height=portrait?1320:900;
      editor.crop=null;editor.resetCrop=true;renderEditor();syncAspectButtons();el('v95PeApply').disabled=false;
    }
    catch(e){ alert(`Foto tidak dapat dibuka untuk diedit: ${item.file.name}\n${e.message||e}`); cancelEditor(); }
  }
  async function openEditor(input, files) {
    const imageFiles=files.filter(isImageFile);
    if(!imageFiles.length)return;
    editor={input,files,items:imageFiles.map(file=>({file,bitmap:null,rotate:0,straighten:0,transformed:null})),index:0,results:new Map(),crop:null,drawRect:null,drag:null,aspectRatio:0};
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
  modal.querySelectorAll('[data-v95-pe-aspect]').forEach(button=>button.addEventListener('click',()=>setCropAspect(button.dataset.v95PeAspect)));
  el('v95PeRotateLeft').addEventListener('click',()=>{if(!editor)return;const x=editor.items[editor.index];x.rotate-=90;editor.resetCrop=true;renderEditor();syncAspectButtons();});
  el('v95PeRotateRight').addEventListener('click',()=>{if(!editor)return;const x=editor.items[editor.index];x.rotate+=90;editor.resetCrop=true;renderEditor();syncAspectButtons();});
  el('v95PeResetCrop').addEventListener('click',()=>{if(editor){editor.resetCrop=true;renderEditor();syncAspectButtons();}});
  el('v95PeStraighten').addEventListener('input',e=>{if(!editor)return;editor.items[editor.index].straighten=Number(e.target.value)||0;editor.resetCrop=true;renderEditor();syncAspectButtons();});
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
      const date=document.getElementById('mvHistoryDate')?.value;
      if(!date||!db)return [];
      const prefixes=[];
      if(document.getElementById('mvHistorySiteCLC')?.checked)prefixes.push('2212');
      if(document.getElementById('mvHistorySitePWK')?.checked)prefixes.push('2213');
      const source=rows('SELECT id,created_at,target_da,result_json FROM move_route_history WHERE process_date=? ORDER BY id',[date]);
      let recs=source.map(rec=>{
        let item={};try{item=JSON.parse(rec.result_json||'{}')}catch(_){}
        item.detail=item.detail||{};
        item._historyId=Number(rec.id);item._historyCreatedAt=rec.created_at;
        item._historyTargetDA=String(rec.target_da??'').trim();
        if(item._historyTargetDA)item.detail.target_da=item._historyTargetDA;
        item._dbCheck=mvCheckCurrentDatabase(item.detail);
        item._manualProcessed=!!item.detail.manual_processed;
        item._dataApplied=!!item.detail.data_applied;
        item._done=!!item._dbCheck.match||item._manualProcessed||item._dataApplied;
        return item;
      });
      if(prefixes.length){
        recs=recs.filter(item=>{
          const da=String(item._historyTargetDA||item.detail?.target_da||item.row?.[16]||'');
          const prefix=da.replace(/[^0-9]/g,'').slice(0,4);
          return prefixes.includes(prefix);
        });
      }
      return recs;
    };
  }

  window.mvToggleProcessed=async function(id,checked){
    try{
      const rec=rows('SELECT result_json FROM move_route_history WHERE id=?',[id])[0];if(!rec)throw new Error('Riwayat tidak ditemukan.');
      const obj=JSON.parse(rec.result_json||'{}');obj.detail=obj.detail||{};
      const now=new Date().toISOString();
      obj.detail.manual_processed=!!checked;
      // Timestamp both check AND uncheck so devices can resolve stale copies.
      obj.detail.manual_processed_at=now;
      obj.detail.manual_processed_updated_at=now;
      db.run('UPDATE move_route_history SET result_json=? WHERE id=?',[JSON.stringify(obj),id]);
      await persist();
      let cloudOk=false;
      if (window.CDS_V95_OFFLINE_MODE) {
        cloudOk=false;
      } else if(typeof window.mvSyncHistoryAcrossDevices==='function'){
        await window.mvSyncHistoryAcrossDevices({publishDate:document.getElementById('mvHistoryDate')?.value||'',skipAssignments:true});
        cloudOk=true;
      }else if(typeof v95SyncChanges==='function'){
        await v95SyncChanges();cloudOk=true;
      }
      if(typeof mvShowHistory==='function')mvShowHistory();
      if(typeof toast==='function')toast(cloudOk
        ?(checked?'Tanda proses tersimpan dan tersinkron ke semua perangkat.':'Tanda proses dibatalkan dan tersinkron ke semua perangkat.')
        :(window.CDS_V95_OFFLINE_MODE?'Tanda proses disimpan di SQLite lokal. Tekan Sinkronkan saat ingin mengirim perubahan.':'Tanda proses tersimpan lokal; sinkronisasi cloud belum tersedia.'));
    }catch(e){
      if(typeof mvShowHistory==='function')mvShowHistory();
      alert('Tanda proses tersimpan di perangkat ini, tetapi belum terkonfirmasi di Turso: '+(e.message||e)+'. Coba Muat ulang riwayat saat koneksi tersedia.');
    }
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
    const body=document.getElementById('mvHistoryBody');
    const tr=body?.closest('table')?.querySelector('thead tr');
    if(!body||!tr)return;
    // Normalize the base HTML header; do not append duplicate columns.
    const expected=['No','Kode Customer','Nama Customer','DA Asis','Rute Asis','Pekan Asis','DA Tobe','Rute Tobe','Pekan Tobe','Proses','Cek Area Sales','Status Data Customer','Sudah Proses','Aksi'];
    const current=[...tr.children].map(cell=>String(cell.textContent||'').trim());
    if(current.join('|')!==expected.join('|')){
      tr.innerHTML=expected.map(label=>'<th>'+label+'</th>').join('');
    }
    if(body.dataset.v95ProcessedChangeBound!=='1'){
      body.addEventListener('change',e=>{
        const input=e.target.closest('input[data-mv-processed-id]');
        if(input)window.mvToggleProcessed(Number(input.dataset.mvProcessedId),input.checked);
      });
      body.dataset.v95ProcessedChangeBound='1';
    }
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
      // Export readiness follows the manual same-day checkbox and exact-route skips.
      const pendingExport=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&!x._done).length;
      // Apply readiness MUST follow the live Data Customer status only.
      // A manual checkbox is for CSV batching and must never suppress CR/PR apply.
      const pendingApply=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&!x._dbCheck?.match).length;
      const selectedSites=[];
      if(document.getElementById('mvHistorySiteCLC')?.checked)selectedSites.push('CLC');
      if(document.getElementById('mvHistorySitePWK')?.checked)selectedSites.push('PWK');
      const siteLabel=selectedSites.length?('Filter '+selectedSites.join(' + ')+' · '):'Semua Depo · ';
      const summary=document.getElementById('mvHistorySummary');
      if(summary)summary.innerHTML=`<b>${esc(date)}</b> · ${siteLabel}${recs.length.toLocaleString('id-ID')} customer · <span class="mv-pill mv-CR">CR ${counts.CR||0}</span> <span class="mv-pill mv-PR">PR ${counts.PR||0}</span> <span class="mv-pill mv-Tetap">Tetap ${counts.Tetap||0}</span><br><b>Validasi Data Customer:</b> ${autoDone} sudah ada pada rute · <b>Ditandai sudah proses:</b> ${manualDone} · <b>Siap ekspor:</b> ${pendingExport} · <b>Siap diterapkan:</b> ${pendingApply}`;
      if(body)body.innerHTML=recs.map((x,i)=>{
        const d=x.detail||{},dbCheck=x._dbCheck||{match:false,status:'Belum diperiksa'},checked=x._done?'checked':'',disabled=(x._dbCheck?.match||x._dataApplied)?'disabled':'';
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

  // Remember the last CR/PR export directory using a File System Access handle
  // stored in IndexedDB. The selected path never leaves this browser profile.
  const MV_EXPORT_PREF_DB='CustomerStudioExportPreferences';
  const MV_EXPORT_PREF_STORE='settings';
  const MV_EXPORT_PREF_KEY='move-route-crpr-directory';
  let mvExportDirectoryHandle=null;
  let mvExportDirectoryGeneration=0;

  function mvOpenExportPreferences(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(MV_EXPORT_PREF_DB,1);
      request.onupgradeneeded=()=>{
        const database=request.result;
        if(!database.objectStoreNames.contains(MV_EXPORT_PREF_STORE))database.createObjectStore(MV_EXPORT_PREF_STORE);
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error('Tidak dapat membuka penyimpanan preferensi folder ekspor.'));
    });
  }
  async function mvReadSavedExportDirectory(){
    const database=await mvOpenExportPreferences();
    try{
      return await new Promise((resolve,reject)=>{
        const request=database.transaction(MV_EXPORT_PREF_STORE,'readonly').objectStore(MV_EXPORT_PREF_STORE).get(MV_EXPORT_PREF_KEY);
        request.onsuccess=()=>resolve(request.result||null);
        request.onerror=()=>reject(request.error||new Error('Tidak dapat membaca folder ekspor terakhir.'));
      });
    }finally{database.close();}
  }
  async function mvStoreExportDirectory(handle){
    const database=await mvOpenExportPreferences();
    try{
      await new Promise((resolve,reject)=>{
        const transaction=database.transaction(MV_EXPORT_PREF_STORE,'readwrite');
        transaction.objectStore(MV_EXPORT_PREF_STORE).put(handle,MV_EXPORT_PREF_KEY);
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error||new Error('Tidak dapat menyimpan folder ekspor.'));
        transaction.onabort=()=>reject(transaction.error||new Error('Penyimpanan folder ekspor dibatalkan.'));
      });
    }finally{database.close();}
  }
  const mvExportDirectoryLoad=mvReadSavedExportDirectory().then(handle=>{
    if(mvExportDirectoryGeneration===0&&handle)mvExportDirectoryHandle=handle;
    mvUpdateExportFolderStatus();
    return mvExportDirectoryHandle;
  }).catch(error=>{
    console.warn('Memuat folder ekspor terakhir:',error.message||error);
    return null;
  });

  function mvUpdateExportFolderStatus(message){
    const label=document.getElementById('mvExportFolderStatus');
    const button=document.getElementById('mvChooseExportFolder');
    if(button)button.textContent=mvExportDirectoryHandle?'Ganti Folder Export':'Pilih Folder Export';
    if(!label)return;
    if(message){label.textContent=message;return;}
    label.textContent=mvExportDirectoryHandle
      ?('Folder ekspor terakhir: '+mvExportDirectoryHandle.name)
      :'Folder ekspor belum dipilih · pilih saat ekspor pertama';
    label.title=mvExportDirectoryHandle
      ?'File CR/PR berikutnya akan disimpan ke folder ini. Klik Ganti Folder Export untuk mengubahnya.'
      :'Folder akan diminta saat ekspor pertama. Pemilihan disimpan pada browser ini.';
  }

  async function mvChooseExportDirectory(){
    if(typeof window.showDirectoryPicker!=='function'){
      alert('Pemilihan folder langsung tidak didukung browser ini. Gunakan Chrome atau Edge terbaru pada Windows.');
      return;
    }
    try{
      // showDirectoryPicker must be invoked directly from this button click.
      const pickerPromise=window.showDirectoryPicker({id:'customerstudio-crpr-export',mode:'readwrite'});
      const handle=await pickerPromise;
      mvExportDirectoryGeneration++;
      mvExportDirectoryHandle=handle;
      try{
        await mvStoreExportDirectory(handle);
        mvUpdateExportFolderStatus('Folder ekspor tersimpan: '+handle.name);
      }catch(storageError){
        console.warn('Folder ekspor dipilih tetapi belum dapat disimpan permanen:',storageError);
        mvUpdateExportFolderStatus('Folder dipilih untuk sesi ini: '+handle.name+' · penyimpanan permanen tidak tersedia');
      }
      const status=document.getElementById('mvStatus');
      if(status)status.textContent='Folder ekspor CR/PR terakhir disimpan: '+handle.name+'. Ekspor berikutnya akan menggunakan folder ini.';
    }catch(error){
      if(error?.name==='AbortError')return;
      console.error('Memilih folder ekspor:',error);
      alert('Folder ekspor tidak dapat disimpan: '+(error.message||error));
    }
  }

  async function mvGetExportDirectoryFromClick(){
    if(typeof window.showDirectoryPicker!=='function')return null;
    let handle=mvExportDirectoryHandle;
    if(!handle){
      // If a folder has never been chosen, open the picker as part of the Export click.
      const pickerPromise=window.showDirectoryPicker({id:'customerstudio-crpr-export',mode:'readwrite'});
      handle=await pickerPromise;
      mvExportDirectoryGeneration++;
      mvExportDirectoryHandle=handle;
      try{
        await mvStoreExportDirectory(handle);
        mvUpdateExportFolderStatus();
      }catch(storageError){
        console.warn('Folder ekspor dipilih tetapi belum dapat disimpan permanen:',storageError);
        mvUpdateExportFolderStatus('Folder dipilih untuk sesi ini: '+handle.name+' · penyimpanan permanen tidak tersedia');
      }
      return handle;
    }
    // requestPermission is called immediately from the user's Export click so the
    // browser can renew a permission that was withheld between sessions.
    const permissionPromise=typeof handle.requestPermission==='function'
      ?handle.requestPermission({mode:'readwrite'})
      :Promise.resolve('granted');
    const permission=await permissionPromise;
    if(permission!=='granted'){
      throw new Error('Izin folder ekspor belum diberikan. Klik Ganti Folder, lalu pilih kembali folder tujuan.');
    }
    return handle;
  }

  async function mvWriteCsvToExportDirectory(directory,filename,rowsData){
    const fileHandle=await directory.getFileHandle(filename,{create:true});
    const writable=await fileHandle.createWritable();
    try{
      await writable.write(new Blob([mvCsv(rowsData)],{type:'text/csv;charset=utf-8;'}));
      await writable.close();
    }catch(error){
      try{await writable.abort();}catch(_){}
      throw error;
    }
  }

  if(typeof mvExportSelected==='function'){
    mvExportSelected=async function(){
      const date=document.getElementById('mvHistoryDate')?.value;if(!date)return;
      const recs=mvGetFilteredHistory();
      const ready=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&!x._done);
      const skipped=recs.filter(x=>['CR','PR'].includes(x.detail?.proses)&&x._done).length;
      const exportable=['CR','PR'].filter(kind=>ready.some(x=>x.detail?.proses===kind));
      if(!exportable.length){alert(`Tidak ada data CR/PR yang perlu diekspor. ${skipped} baris sudah diproses atau sudah sesuai Data Customer.`);return;}
      const sites=[...new Set(ready.filter(x=>exportable.includes(x.detail?.proses)).map(x=>{
        const da=String(x._historyTargetDA||x.detail?.target_da||'').replace(/[^0-9]/g,'');
        const prefix=da.slice(0,4);
        return prefix==='2212'?'222612':prefix==='2213'?'222613':'';
      }).filter(Boolean))];
      const selectedPrefixes=[];
      if(document.getElementById('mvHistorySiteCLC')?.checked)selectedPrefixes.push('2212');
      if(document.getElementById('mvHistorySitePWK')?.checked)selectedPrefixes.push('2213');
      const siteCode=sites.length===1?(sites[0]==='222613'?'PWK':'CLC'):(selectedPrefixes.length===1?(selectedPrefixes[0]==='2213'?'PWK':'CLC'):'ALL');
      const dateLabel=date.slice(8,10)+date.slice(5,7)+date.slice(2,4);
      const files=[];
      for(const kind of exportable){
        const kindRows=ready.filter(x=>x.detail?.proses===kind);
        if(kind==='PR'&&window.CDS_V95_MOVE_ROUTE_EXPORT_RULES?.splitPahPRRows){
          // PR rows whose ASIS route + week equal the selected export date's
          // operating route/week are exported separately with the PAH suffix.
          const split=window.CDS_V95_MOVE_ROUTE_EXPORT_RULES.splitPahPRRows(kindRows,date);
          if(split.regular.length)files.push({
            kind,filename:`${kind}_${siteCode}_${dateLabel}_1.csv`,
            rows:split.regular.map(mvPrepareCsvRow)
          });
          if(split.pah.length)files.push({
            kind,filename:`${kind}_${siteCode}_${dateLabel}_1_PAH.csv`,
            rows:split.pah.map(mvPrepareCsvRow)
          });
        }else{
          files.push({
            kind,filename:`${kind}_${siteCode}_${dateLabel}_1.csv`,
            rows:kindRows.map(mvPrepareCsvRow)
          });
        }
      }
      const status=document.getElementById('mvStatus');

      // Older browsers keep their normal Downloads behavior. Supported browsers
      // save straight into the remembered folder and replace same-name files.
      if(typeof window.showDirectoryPicker!=='function'){
        files.forEach((file,i)=>setTimeout(()=>mvDownloadCsv(file.rows,file.filename),i*500));
        if(status)status.textContent=`Ekspor ${files.length} file CR/PR ke folder unduhan browser. Browser ini belum mendukung folder ekspor tersimpan.`;
        return;
      }
      try{
        const directory=await mvGetExportDirectoryFromClick();
        if(!directory)return;
        for(const file of files)await mvWriteCsvToExportDirectory(directory,file.filename,file.rows);
        mvUpdateExportFolderStatus('Tersimpan di folder: '+directory.name);
        if(status)status.textContent=`Ekspor selesai: ${files.map(file=>file.filename).join(', ')} · lokasi: ${directory.name} · ${skipped} baris dilewati karena sudah diproses/sudah sesuai Data Customer.`;
        if(typeof toast==='function')toast(`${files.length} file CR/PR disimpan ke folder ${directory.name}.`);
      }catch(error){
        if(error?.name==='AbortError')return;
        console.error('Ekspor CR/PR ke folder tersimpan:',error);
        alert('Ekspor CR/PR gagal disimpan ke folder tujuan: '+(error.message||error)+'. File tidak dialihkan diam-diam ke folder lain.');
        if(status)status.textContent='Ekspor gagal: '+(error.message||error);
      }
    };
  }

  // The base index.html assigns mvExportHistory.onclick before this add-on loads.
  // Replacing the global mvExportSelected function does not replace that already-
  // captured callback, so explicitly rebind the button to the processed-aware exporter.
  const mvExportHistoryButton = document.getElementById('mvExportHistory');
  if (mvExportHistoryButton) {
    mvExportHistoryButton.onclick = mvExportSelected;
    window.mvExportSelected = mvExportSelected;
    if(!document.getElementById('mvChooseExportFolder')){
      const folderButton=document.createElement('button');
      folderButton.type='button';
      folderButton.id='mvChooseExportFolder';
      folderButton.textContent='Ganti Folder Export';
      folderButton.title='Pilih folder tujuan CR/PR dan simpan sebagai lokasi ekspor terakhir';
      folderButton.addEventListener('click',mvChooseExportDirectory);
      mvExportHistoryButton.insertAdjacentElement('afterend',folderButton);
    }
    if(!document.getElementById('mvExportFolderStatus')){
      const folderStatus=document.createElement('span');
      folderStatus.id='mvExportFolderStatus';
      folderStatus.className='hint';
      folderStatus.style.display='block';
      folderStatus.style.flexBasis='100%';
      folderStatus.style.marginTop='4px';
      mvExportHistoryButton.parentElement.appendChild(folderStatus);
    }
    mvUpdateExportFolderStatus();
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


  if (typeof mvOpenHistoryEdit === 'function') {
    const previousOpenHistoryEdit = mvOpenHistoryEdit;
    mvOpenHistoryEdit = function(id) {
      try {
        const rec = rows('SELECT result_json FROM move_route_history WHERE id=?', [id])[0];
        const detail = JSON.parse(rec?.result_json || '{}').detail || {};
        if (detail.data_applied) {
          alert('Usulan ini sudah diterapkan ke Data Customer. Jangan ubah riwayatnya agar catatan proses tetap sesuai dengan assignment yang tersimpan. Bila perlu perubahan baru, buat usulan baru.');
          return;
        }
      } catch (_) {}
      return previousOpenHistoryEdit(id);
    };
    window.mvOpenHistoryEdit = mvOpenHistoryEdit;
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

  // ---------------------------------------------------------------------------
  // 3) Apply CR / PR history rows into the canonical Customer Data assignments.
  //    CR inserts a NEW assignment row for the same customer code (customers is
  //    a unique master table and must not be duplicated). PR updates the exact
  //    existing assignment on the target DA. The Turso server supplies the
  //    assignment_id for CR so two devices cannot invent colliding IDs.
  // ---------------------------------------------------------------------------
  function mvApplyNormalizeWeek(value) {
    const s = String(value ?? '').trim().replace(/\s+/g, '').replace(/[–—]/g, '-');
    if (['1-3', '1,3', '1/3'].includes(s)) return '1-3';
    if (['2-4', '2,4', '2/4'].includes(s)) return '2-4';
    if (['1-2-3-4', '1,2,3,4', '1234', '1-4', 'ALL'].includes(s.toUpperCase())) return 'ALL';
    return s;
  }
  function mvApplyWeekStored(value) {
    return mvApplyNormalizeWeek(value) === 'ALL' ? '1-2-3-4' : mvApplyNormalizeWeek(value);
  }
  function mvApplyTableColumns(table) {
    return rows(`PRAGMA table_info("${table}")`).map(x => x.name);
  }
  function mvApplyCustomer(code) {
    return rows('SELECT * FROM customers WHERE trim(customer_code)=trim(?) LIMIT 1', [code])[0] || null;
  }
  function mvApplySales(da) {
    return rows('SELECT * FROM sales WHERE upper(trim(da_code))=upper(trim(?)) ORDER BY rowid LIMIT 1', [da])[0] || null;
  }
  function mvApplySourceAssignment(detail) {
    const code = String(detail?.code || '').trim();
    const id = Number(detail?.asis_assignment_id || 0);
    if (id) {
      const byId = rows('SELECT * FROM assignments WHERE assignment_id=? AND trim(customer_code)=trim(?) LIMIT 1', [id, code])[0];
      if (byId) return byId;
    }
    const candidates = rows('SELECT * FROM assignments WHERE trim(customer_code)=trim(?) ORDER BY CASE WHEN CAST(COALESCE(NULLIF(trim(hp),\'\'),\'0\') AS INTEGER) BETWEEN 1 AND 6 THEN 0 ELSE 1 END, assignment_id DESC', [code]);
    if (detail?.asis_da) {
      const same = candidates.find(x => String(x.da_code || '').trim().toUpperCase() === String(detail.asis_da).trim().toUpperCase()
        && String(x.hp ?? '').trim() === String(detail.asis_route ?? '').trim()
        && mvApplyNormalizeWeek(x.minggu) === mvApplyNormalizeWeek(detail.asis_week));
      if (same) return same;
    }
    return candidates[0] || null;
  }
  function mvApplyPayloadForCR(detail, customer, source, sales) {
    const cols = mvApplyTableColumns('assignments');
    const payload = {};
    // Start with the current customer assignment, then fill customer master data.
    for (const col of cols) {
      if (col === 'assignment_id') continue;
      let value = source?.[col];
      if ((value === undefined || value === null || value === '') && customer && customer[col] !== undefined) value = customer[col];
      payload[col] = value === undefined ? null : value;
    }
    const week = mvApplyNormalizeWeek(detail.target_week);
    const values = {
      customer_code: String(detail.code),
      customer_label: customer?.customer_label || source?.customer_label || detail.name || String(detail.code),
      da_code: String(detail.target_da),
      hp: String(detail.target_route),
      minggu: mvApplyWeekStored(detail.target_week),
      depo: sales.depo || source?.depo || '',
      area: sales.area || source?.area || '',
      team: sales.team || source?.team || '',
      divisi: sales.divisi || source?.divisi || '',
      nama_da: sales.nama_da || source?.nama_da || '',
      urut: sales.urut ?? source?.urut ?? '',
      status_customer: customer?.status_customer || source?.status_customer || '',
      alamat: customer?.alamat || source?.alamat || '',
      kecamatan: customer?.kecamatan || source?.kecamatan || '',
      kelurahan: customer?.kelurahan || source?.kelurahan || '',
      lk: customer?.lk || source?.lk || '',
      tipe_rute: customer?.tipe_rute || source?.tipe_rute || '',
      gps: customer?.gps || source?.gps || '',
      gps_lat: customer?.gps_lat ?? source?.gps_lat ?? null,
      gps_lon: customer?.gps_lon ?? source?.gps_lon ?? null,
      nuk: week === 'ALL' ? '0-0-0-0' : '0-0'
    };
    for (const [key, value] of Object.entries(values)) if (cols.includes(key)) payload[key] = value;
    return payload;
  }
  function mvApplyPayloadForPR(detail, current, customer, sales) {
    const cols = mvApplyTableColumns('assignments');
    const values = {
      hp: String(detail.target_route),
      minggu: mvApplyWeekStored(detail.target_week),
      depo: sales.depo || current.depo || '',
      area: sales.area || current.area || '',
      team: sales.team || current.team || '',
      divisi: sales.divisi || current.divisi || '',
      nama_da: sales.nama_da || current.nama_da || '',
      urut: sales.urut ?? current.urut ?? '',
      customer_label: customer?.customer_label || current.customer_label || detail.name || String(detail.code),
      status_customer: customer?.status_customer || current.status_customer || '',
      alamat: customer?.alamat || current.alamat || '',
      kecamatan: customer?.kecamatan || current.kecamatan || '',
      kelurahan: customer?.kelurahan || current.kelurahan || '',
      lk: customer?.lk || current.lk || '',
      tipe_rute: customer?.tipe_rute || current.tipe_rute || '',
      gps: customer?.gps || current.gps || '',
      gps_lat: customer?.gps_lat ?? current.gps_lat ?? null,
      gps_lon: customer?.gps_lon ?? current.gps_lon ?? null
    };
    return Object.fromEntries(Object.entries(values).filter(([key]) => cols.includes(key)));
  }
  function mvApplyLocalUpsertAssignment(remoteRow) {
    const cols = mvApplyTableColumns('assignments');
    if (!remoteRow || remoteRow.assignment_id === undefined || remoteRow.assignment_id === null) throw new Error('Turso tidak mengembalikan assignment_id.');
    const values = cols.map(col => remoteRow[col] === undefined ? null : remoteRow[col]);
    db.run(`INSERT OR REPLACE INTO assignments (${cols.map(c => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, values);
  }
  function mvApplyLocalUpdateAssignment(assignmentId, patch) {
    const cols = mvApplyTableColumns('assignments');
    const keys = Object.keys(patch).filter(key => cols.includes(key));
    if (!keys.length) throw new Error('Tidak ada kolom assignment yang dapat diperbarui.');
    db.run(`UPDATE assignments SET ${keys.map(key => `"${key}"=?`).join(',')} WHERE assignment_id=?`, [...keys.map(key => patch[key]), assignmentId]);
    const changed = rows('SELECT changes() AS n')[0]?.n || 0;
    if (!Number(changed)) throw new Error(`Assignment ${assignmentId} tidak ditemukan lagi pada cache lokal.`);
  }
  function mvApplyFindExact(assignments, detail) {
    const route = String(detail.target_route ?? '').trim();
    const week = mvApplyNormalizeWeek(detail.target_week);
    return (assignments || []).find(a => String(a.hp ?? '').trim() === route
      && (mvApplyNormalizeWeek(a.minggu) === week || mvApplyNormalizeWeek(a.minggu) === 'ALL')) || null;
  }
  async function mvApplyRemoteTargetRows(code, da) {
    const { data, error } = await v95Client.from('assignments').select('*')
      .eq('customer_code', String(code)).eq('da_code', String(da));
    if (error) throw new Error('Gagal memeriksa penugasan Turso: ' + error.message);
    return data || [];
  }
  async function mvApplyOneHistoryRecord(record) {
    const detail = record.detail || {};
    const code = String(detail.code || '').trim();
    const da = String(detail.target_da || '').trim();
    if (!code || !da) throw new Error('Kode customer atau DA Tobe kosong.');
    if (!['CR', 'PR'].includes(String(detail.proses || '').toUpperCase())) throw new Error('Hanya jenis CR dan PR yang dapat diterapkan.');

    const customer = mvApplyCustomer(code);
    const sales = mvApplySales(da);
    if (!sales) throw new Error(`DA ${da} tidak ditemukan pada Master Sales.`);
    if (!customer && !mvApplySourceAssignment(detail)) throw new Error(`Customer ${code} tidak ditemukan pada Data Customer dan tidak memiliki assignment sumber.`);

    const remoteRows = await mvApplyRemoteTargetRows(code, da);
    const remoteExact = mvApplyFindExact(remoteRows, detail);
    if (remoteExact) {
      // Cloud already has the exact target route/week; repair local cache and
      // mark the proposal complete without creating a duplicate assignment.
      mvApplyLocalUpsertAssignment(remoteExact);
      return { kind: 'already', assignmentId: Number(remoteExact.assignment_id), message: 'Penugasan target sudah ada di Turso; cache lokal diselaraskan.' };
    }

    if (String(detail.proses).toUpperCase() === 'CR') {
      if (remoteRows.length) throw new Error('Turso sudah memiliki penugasan pada DA Tobe, tetapi Rute/Pekan berbeda. Muat ulang riwayat agar klasifikasi CR/PR diperbarui; baris tidak ditambahkan untuk mencegah duplikasi.');
      const source = mvApplySourceAssignment(detail);
      const payload = mvApplyPayloadForCR(detail, customer, source, sales);
      // Never trust the local SQLite primary key. Strip it explicitly even
      // though mvApplyPayloadForCR already excludes it. The RPC builds the
      // INSERT column list server-side and omits assignment_id completely,
      // forcing PostgreSQL's identity generator to allocate a fresh ID.
      delete payload.assignment_id;
      payload.owner_id = mvGetAccessOwnerId();
      const { data, error } = await v95Client
        .rpc('v95_insert_assignment_cr', { p_payload: payload })
        .single();
      if (error) throw new Error('Gagal menambahkan assignment CR ke Turso melalui RPC aman: ' + error.message);
      if (!data?.assignment_id) throw new Error('Assignment CR berhasil dikirim tetapi ID baru tidak diterima. Periksa Data Customer sebelum mengulangi.');
      mvApplyLocalUpsertAssignment(data);
      return { kind: 'created', assignmentId: Number(data.assignment_id), message: 'Assignment CR baru ditambahkan dari customer sumber dan Master Sales.' };
    }

    // PR updates the existing assignment row for this customer + target DA.
    const preferredId = Number(detail.asis_assignment_id || 0);
    let current = preferredId ? remoteRows.find(x => Number(x.assignment_id) === preferredId) : null;
    if (!current) {
      const candidates = remoteRows.filter(x => String(x.hp ?? '').trim() === String(detail.asis_route ?? '').trim()
        && mvApplyNormalizeWeek(x.minggu) === mvApplyNormalizeWeek(detail.asis_week));
      if (candidates.length > 1) throw new Error(`Ada ${candidates.length} assignment DA ${da} dengan Rute/Pekan asal yang sama. Tidak diubah otomatis agar penugasan lain tidak tertimpa.`);
      current = candidates[0] || null;
    }
    if (!current) throw new Error('Assignment asal untuk PR tidak ditemukan di Turso. Muat ulang data dan proses ulang usulan ini.');
    if (String(current.hp ?? '').trim() !== String(detail.asis_route ?? '').trim()
        || mvApplyNormalizeWeek(current.minggu) !== mvApplyNormalizeWeek(detail.asis_week)) {
      throw new Error(`Assignment ${current.assignment_id} sudah berubah di Turso sejak usulan dibuat (sekarang Rute ${current.hp || '-'} · Pekan ${current.minggu || '-'}). Tidak ditimpa otomatis.`);
    }
    const patch = mvApplyPayloadForPR(detail, current, customer, sales);
    const { data, error } = await v95Client.from('assignments').update(patch)
      .eq('assignment_id', current.assignment_id)
      .eq('customer_code', code)
      .eq('da_code', da)
      .select('*').maybeSingle();
    if (error) throw new Error('Gagal memperbarui assignment PR di Turso: ' + error.message);
    if (!data) throw new Error('Assignment PR tidak berubah karena baris sudah diubah/dihapus oleh proses lain. Muat ulang riwayat.');
    mvApplyLocalUpsertAssignment(data);
    return { kind: 'updated', assignmentId: Number(data.assignment_id), message: 'Assignment pada DA Tobe diperbarui ke Rute/Pekan usulan.' };
  }

  function mvApplyMarkHistory(record, result) {
    const old = rows('SELECT result_json FROM move_route_history WHERE id=?', [record._historyId])[0];
    if (!old) throw new Error('Baris riwayat tidak ditemukan saat menyimpan status.');
    const obj = JSON.parse(old.result_json || '{}');
    obj.detail = obj.detail || {};
    const now = new Date().toISOString();
    obj.detail.data_applied = true;
    obj.detail.data_applied_at = now;
    obj.detail.data_applied_assignment_id = result.assignmentId || null;
    obj.detail.data_applied_result = result.kind;
    obj.detail.data_applied_message = result.message || '';
    obj.detail.manual_processed = true;
    obj.detail.manual_processed_at = now;
    obj.detail.manual_processed_updated_at = now;
    db.run('UPDATE move_route_history SET result_json=? WHERE id=?', [JSON.stringify(obj), record._historyId]);
  }

  async function mvApplySelectedHistoryToCustomer() {
    const date = document.getElementById('mvHistoryDate')?.value || '';
    if (!date || !db) return alert('Pilih tanggal riwayat terlebih dahulu.');
    if (typeof v95Client === 'undefined' || !v95Client || !v95CloudReady || !v95Session?.user?.id) {
      return alert('Turso belum tersambung. Login/refresh sesi dan pastikan status aplikasi Online sebelum menerapkan CR/PR.');
    }
    const records = mvGetFilteredHistory();
    // Apply CR/PR based exclusively on Data Customer route validation.
    // Checkbox / _done is only an export batching marker and is deliberately ignored here.
    const pending = records.filter(x => ['CR', 'PR'].includes(String(x.detail?.proses || '').toUpperCase()) && !x._dbCheck?.match);
    if (!pending.length) return alert('Tidak ada CR/PR yang perlu diterapkan. Semua usulan CR/PR sudah berstatus “Sudah ada pada rute” di Data Customer.');
    const crCount = pending.filter(x => x.detail.proses === 'CR').length;
    const prCount = pending.filter(x => x.detail.proses === 'PR').length;
    const selectedSites=[];
    if(document.getElementById('mvHistorySiteCLC')?.checked)selectedSites.push('CLC');
    if(document.getElementById('mvHistorySitePWK')?.checked)selectedSites.push('PWK');
    const site=selectedSites.length?selectedSites.join(' + '):'Semua Depo';
    const ok = confirm(
      `Terapkan ${pending.length} usulan ke Data Customer?\n\n` +
      `CR: ${crCount} assignment baru (customer master tetap satu; yang ditambah adalah penugasan).\n` +
      `PR: ${prCount} assignment lama diperbarui pada DA Tobe.\n` +
      `Filter: ${site}\n\n` +
      `CR mengisi NUK 0-0, atau 0-0-0-0 untuk Pekan 1-2-3-4.\n` +
      `Perubahan dikirim ke Turso dan disimpan pada riwayat. Lanjutkan?`
    );
    if (!ok) return;

    const applyButton = document.getElementById('mvApplyToCustomer');
    if (applyButton) { applyButton.disabled = true; applyButton.textContent = 'Menerapkan…'; }
    let created = 0, updated = 0, already = 0;
    const failures = [];
    try {
      // Flush older edits first. This prevents applying on top of stale pending
      // local assignments from the same browser.
      if (typeof v95SyncChanges === 'function') await v95SyncChanges();
      for (const record of pending) {
        try {
          const result = await mvApplyOneHistoryRecord(record);
          // Assignment mutation and history completion are committed together
          // in the local cache. Cloud writes above are idempotent on retry.
          db.run('BEGIN');
          try {
            mvApplyMarkHistory(record, result);
            db.run('COMMIT');
          } catch (e) { try { db.run('ROLLBACK'); } catch (_) {} throw e; }
          if (result.kind === 'created') created++;
          else if (result.kind === 'updated') updated++;
          else already++;
        } catch (e) {
          failures.push(`${record.detail?.code || '?'} / ${record.detail?.proses || '?'}: ${e.message || e}`);
        }
      }
      // Persist local assignments and history flags. The normal V95 change
      // queue upserts the same server-generated assignment IDs idempotently.
      await persist();
      let cloudMessage = 'Perubahan lokal tersimpan.';
      if (typeof v95SyncChanges === 'function') {
        try { await v95SyncChanges(); cloudMessage = 'Sinkronisasi Turso berhasil.'; }
        catch (e) { cloudMessage = 'Perubahan tersimpan di cache dan menunggu sinkronisasi: ' + (e.message || e); }
      }
      if (typeof mvShowHistory === 'function') mvShowHistory();
      if (typeof toast === 'function') toast(`CR baru ${created} · PR diperbarui ${updated} · sudah ada ${already} · gagal ${failures.length}.`);
      const status = document.getElementById('mvStatus');
      if (status) status.textContent = `Penerapan selesai · CR baru ${created} · PR diperbarui ${updated} · sudah ada ${already} · gagal ${failures.length}. ${cloudMessage}`;
      if (failures.length) alert(`Sebagian usulan belum diterapkan (${failures.length}):\n\n${failures.slice(0, 15).join('\n')}${failures.length > 15 ? '\n…' : ''}`);
    } finally {
      if (applyButton) { applyButton.disabled = false; updateApplyButtonState(); }
    }
  }
  window.mvApplyHistoryToCustomer = mvApplySelectedHistoryToCustomer;

  function ensureApplyButton() {
    const exportButton = document.getElementById('mvExportHistory');
    if (!exportButton || document.getElementById('mvApplyToCustomer')) return;
    const holder = exportButton.parentElement;
    const button = document.createElement('button');
    button.type = 'button'; button.id = 'mvApplyToCustomer'; button.className = 'primary';
    button.textContent = 'Terapkan CR/PR ke Data Customer';
    button.addEventListener('click', mvApplySelectedHistoryToCustomer);
    holder.insertBefore(button, exportButton);
  }
  function updateApplyButtonState() {
    ensureApplyButton();
    const button = document.getElementById('mvApplyToCustomer');
    if (!button) return;
    const date = document.getElementById('mvHistoryDate')?.value || '';
    const recs = date && db && typeof mvGetFilteredHistory === 'function' ? mvGetFilteredHistory() : [];
    // The apply button counts only rows whose current Data Customer status is NOT exact.
    // Manual processed checkbox does not affect this count.
    const pending = recs.filter(x => ['CR', 'PR'].includes(String(x.detail?.proses || '').toUpperCase()) && !x._dbCheck?.match).length;
    button.disabled = !pending;
    button.textContent = pending ? `Terapkan ${pending} CR/PR ke Data Customer` : 'Semua CR/PR sudah ada pada rute';
    button.title = pending ? 'Hanya status Data Customer yang menentukan penerapan. Ceklis Sudah Proses hanya untuk ekspor CSV.' : 'Semua CR/PR sudah berstatus Sudah ada pada rute di Data Customer.';
  }

  // Show a distinct badge when the row was applied through this button.
  const originalMvShowHistoryForApply = mvShowHistory;
  if (typeof originalMvShowHistoryForApply === 'function') {
    mvShowHistory = function () {
      originalMvShowHistoryForApply();
      const body = document.getElementById('mvHistoryBody');
      if (body) {
        const recs = typeof mvGetFilteredHistory === 'function' ? mvGetFilteredHistory() : [];
        recs.forEach((x, i) => {
          if (!x.detail?.data_applied) return;
          const tr = body.children[i];
          const statusCell = tr?.children?.[11];
          if (statusCell) statusCell.innerHTML = `<span class="mv-db-ok" title="${esc(x.detail.data_applied_message || 'Assignment tersimpan di Data Customer.')}">✓ Sudah diterapkan ke Data Customer</span>`;
        });
      }
      updateApplyButtonState();
    };
    window.mvShowHistory = mvShowHistory;
  }
  ensureApplyButton();
  updateApplyButtonState();

  // ---------------------------------------------------------------------------
  // 4) Date-scoped Move Route synchronization via the shared Turso change log.
  //    Do not fetch the whole history table or drain the global changelog when
  //    the user opens this page. Each write is pushed by persist() and the
  //    shared V95 changelog notifies other devices about that exact key.
  // ---------------------------------------------------------------------------
  let mvCloudHistorySyncPromise = null;
  let mvRealtimeApplyQueue = Promise.resolve();
  const mvHistoryColumns = ['id','process_date','created_at','customer_code','target_da','target_route','target_week','result_json'];

  const MV_HISTORY_DB_INT_MAX = 2147483647;
  function mvGenerateSharedHistoryId() {
    // TiDB's existing move_route_history.id is INTEGER (signed 32-bit).
    // Generate a globally-checkable value inside that range; IDs are checked
    // against the cloud across ALL dates before a local row is published.
    let candidate = 0;
    try {
      const bytes = new Uint32Array(1);
      crypto.getRandomValues(bytes);
      candidate = (Number(bytes[0]) % MV_HISTORY_DB_INT_MAX) + 1;
    } catch (_) {
      candidate = Math.floor(Math.random() * MV_HISTORY_DB_INT_MAX) + 1;
    }
    let attempts = 0;
    while (rows('SELECT 1 AS yes FROM move_route_history WHERE id=? LIMIT 1',[candidate]).length) {
      candidate = candidate >= MV_HISTORY_DB_INT_MAX ? 1 : candidate + 1;
      if (++attempts > 10000) throw new Error('Tidak berhasil mendapatkan ID riwayat lokal yang unik dalam batas INTEGER TiDB.');
    }
    return candidate;
  }

  // New rows receive a cross-device unique bigint ID. Older SQLite AUTOINCREMENT
  // IDs can collide when PC and Android create records concurrently from the same
  // cached sequence; randomized 16-digit IDs eliminate that collision class.
  if (typeof mvSaveResults === 'function' && !window.__mvSharedHistoryIdsInstalled) {
    window.__mvSharedHistoryIdsInstalled = true;
    mvSaveResults = function (results) {
      mvEnsureStore();
      const date = mvToday(), baseMs = Date.now();
      const stmt = db.prepare('INSERT INTO move_route_history(id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json) VALUES(?,?,?,?,?,?,?,?)');
      try {
        for (let i = 0; i < (results || []).length; i++) {
          const item = results[i];
          const id = mvGenerateSharedHistoryId();
          const createdAt = new Date(baseMs + i).toISOString();
          stmt.run([id,date,createdAt,item.detail.code,item.detail.target_da,item.detail.target_route,item.detail.target_week,JSON.stringify(item)]);
        }
      } finally { stmt.free(); }
    };
    window.mvSaveResults = mvSaveResults;
  }

  async function mvFetchCloudHistoryRows(date) {
    const targetDate = String(date || '').trim();
    const ownerId = String(mvGetAccessOwnerId()||'');
    if (!v95Client || !ownerId) throw new Error('Sesi Turso belum tersedia.');
    if (!targetDate) return [];
    const all = [];
    let offset = 0;
    const pageSize = 200;
    for (;;) {
      const { data, error } = await v95Client.from('move_route_history')
        .select(mvHistoryColumns.join(','))
        .eq('owner_id', ownerId)
        .eq('process_date', targetDate)
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error('Membaca riwayat tanggal ' + targetDate + ': ' + error.message);
      const batch = data || [];
      all.push(...batch);
      if (batch.length < pageSize) break;
      offset += batch.length;
      if (offset >= 5000) throw new Error('Riwayat tanggal ini melebihi 5.000 baris. Sinkronisasi dihentikan agar perangkat tidak freeze.');
    }
    return all;
  }

  async function mvFetchCloudHistoryIdentities(ids) {
    const ownerId = String(mvGetAccessOwnerId()||'');
    if (!v95Client || !ownerId) throw new Error('Sesi Turso belum tersedia untuk memeriksa ID riwayat.');
    const safeIds = [...new Set((ids||[]).map(Number).filter(id =>
      Number.isSafeInteger(id) && id > 0 && id <= MV_HISTORY_DB_INT_MAX
    ))];
    const found = [];
    for (let i=0;i<safeIds.length;i+=100) {
      const batch=safeIds.slice(i,i+100);
      if(!batch.length)continue;
      const {data,error}=await v95Client.from('move_route_history')
        .select('id,process_date,customer_code')
        .eq('owner_id',ownerId)
        .in('id',batch);
      if(error)throw new Error('Memeriksa benturan ID riwayat cloud: '+error.message);
      found.push(...(data||[]));
    }
    return found;
  }

  async function mvFetchLatestCloudHistoryDate() {
    const ownerId = String(mvGetAccessOwnerId()||'');
    const { data, error } = await v95Client.from('move_route_history')
      .select('process_date').eq('owner_id', ownerId)
      .order('process_date', { ascending: false }).limit(1);
    if (error) throw new Error('Membaca tanggal riwayat terbaru: ' + error.message);
    return String(data?.[0]?.process_date || '');
  }

  let mvCloudHistoryDateRows = [];
  let mvHistoryDateFetchedAt = 0;
  let mvHistoryDateFetchPromise = null;

  function mvApplyHistoryDateOptions(paint=true) {
    const el = document.getElementById('mvHistoryDate');
    if (!el || !db) return;
    const merged = new Map();
    const localDates = rows('SELECT process_date,COUNT(*) AS total,MAX(created_at) AS last_run FROM move_route_history GROUP BY process_date');
    for (const item of localDates) {
      const date = String(item.process_date || '').trim();
      if (!date) continue;
      merged.set(date,{date,total:Number(item.total||0),lastRun:String(item.last_run||'')});
    }
    for (const item of mvCloudHistoryDateRows) {
      const date = String(item.process_date || '').trim();
      if (!date) continue;
      const previous = merged.get(date);
      merged.set(date,{
        date,
        total:Math.max(Number(previous?.total||0),Number(item.total||0)),
        lastRun:[String(previous?.lastRun||''),String(item.last_run||'')].sort().at(-1)||''
      });
    }
    const dates = [...merged.values()].sort((a,b)=>b.date.localeCompare(a.date));
    const previous = String(el.value || mvSelectedHistory || '');
    el.innerHTML = '<option value="">Pilih tanggal proses</option>' + dates.map(item =>
      '<option value="'+esc(item.date)+'">'+esc(item.date)+' · '+item.total.toLocaleString('id-ID')+' data</option>'
    ).join('');
    el.value = dates.some(item=>item.date===previous) ? previous : (dates[0]?.date||'');
    mvSelectedHistory = el.value;
    if (paint && typeof mvShowHistory === 'function') mvShowHistory();
  }

  async function mvRefreshHistoryDateOptions(force=false) {
    if (!db) return [];
    if (typeof window.v95FetchMoveRouteHistoryDates !== 'function') {
      mvApplyHistoryDateOptions();
      return mvCloudHistoryDateRows;
    }
    const now = Date.now();
    if (!force && mvHistoryDateFetchedAt && now-mvHistoryDateFetchedAt<60000) {
      mvApplyHistoryDateOptions();
      return mvCloudHistoryDateRows;
    }
    if (mvHistoryDateFetchPromise) return mvHistoryDateFetchPromise;
    mvHistoryDateFetchPromise = (async()=>{
      const data = await window.v95FetchMoveRouteHistoryDates();
      mvCloudHistoryDateRows = Array.isArray(data) ? data : [];
      mvHistoryDateFetchedAt = Date.now();
      mvApplyHistoryDateOptions();
      return mvCloudHistoryDateRows;
    })();
    try { return await mvHistoryDateFetchPromise; }
    finally { mvHistoryDateFetchPromise = null; }
  }
  window.mvRefreshHistoryDateOptions = mvRefreshHistoryDateOptions;

  // The base renderer rebuilds the date selector from SQLite; merge the
  // already-fetched compact cloud date list back without another network read.
  if (typeof mvLoadHistory === 'function' && !window.__mvCloudDatesLoadWrapped) {
    window.__mvCloudDatesLoadWrapped = true;
    const previousMvLoadHistory = mvLoadHistory;
    mvLoadHistory = function(...args) {
      const result = previousMvLoadHistory.apply(this,args);
      if (mvCloudHistoryDateRows.length) mvApplyHistoryDateOptions(false);
      return result;
    };
    window.mvLoadHistory = mvLoadHistory;
  }

  function mvHistoryVersionMs(row) {
    const times = [Date.parse(String(row?.created_at || '')) || 0];
    try {
      const obj = typeof row?.result_json === 'string' ? JSON.parse(row.result_json || '{}') : (row?.result_json || {});
      const d = obj?.detail || {};
      for (const key of ['manual_processed_updated_at','manual_processed_at','data_applied_at','edited_at','updated_at']) {
        const n = Date.parse(String(d[key] || ''));
        if (Number.isFinite(n)) times.push(n);
      }
    } catch (_) {}
    return Math.max(0, ...times);
  }

  function mvHistoryRowsEqual(local, remote) {
    if (!local || !remote) return false;
    return mvHistoryColumns.every(k => String(local[k] ?? '') === String(remote[k] ?? ''));
  }

  function mvHistoryQueueSnapshot() {
    try { return rows("SELECT id,pk_json,op,COALESCE(revision,1) AS revision FROM _v95_change_queue WHERE table_name='move_route_history'"); }
    catch (_) { return []; }
  }
  function mvHistoryQueueKey(value) { try { return String(JSON.parse(value)); } catch (_) { return String(value ?? ''); } }
  function mvClearHistoryQueueForId(id) {
    db.run("DELETE FROM _v95_change_queue WHERE table_name='move_route_history' AND pk_json IN (?,?)", [JSON.stringify(Number(id)),JSON.stringify(String(id))]);
  }

  async function mvReconcileCloudHistoryRows(cloudRows) {
    const queueById = new Map(mvHistoryQueueSnapshot().map(q => [mvHistoryQueueKey(q.pk_json), q]));
    const insertSql = `INSERT OR REPLACE INTO move_route_history (${mvHistoryColumns.map(c => '"' + c + '"').join(',')}) VALUES (${mvHistoryColumns.map(() => '?').join(',')})`;
    let changed = 0, clearedStaleQueue = 0, keptNewerLocal = 0, skippedLocalDelete = 0, idCollisions = 0;
    const priorApplying = v95ApplyingCloud; v95ApplyingCloud = true;
    try {
      db.run('BEGIN');
      try {
        for (const remote of (cloudRows || [])) {
          const id = String(remote.id);
          const local = rows('SELECT id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json FROM move_route_history WHERE id=?',[Number(remote.id)])[0];
          const queued = queueById.get(id);
          if (queued?.op === 'D') { skippedLocalDelete++; continue; }
          // A same numeric ID with a different customer is a legacy cross-device
          // AUTOINCREMENT collision. Move the local-only record to a fresh ID.
          if (local && String(local.customer_code) !== String(remote.customer_code)) {
            const newId = mvGenerateSharedHistoryId();
            db.run('UPDATE move_route_history SET id=? WHERE id=?',[newId,Number(local.id)]);
            mvClearHistoryQueueForId(local.id);
            idCollisions++;
            continue;
          }
          const same = mvHistoryRowsEqual(local, remote);
          if (queued && queued.op !== 'D' && local && !same && mvHistoryVersionMs(local) > mvHistoryVersionMs(remote)) {
            keptNewerLocal++;
            continue;
          }
          if (!same) {
            db.run(insertSql, mvHistoryColumns.map(c => remote[c] === undefined ? null : remote[c]));
            changed++;
          }
          if (queued || !same) {
            mvClearHistoryQueueForId(remote.id);
            if (queued) clearedStaleQueue++;
          }
        }
        db.run('COMMIT');
      } catch (e) { try { db.run('ROLLBACK'); } catch (_) {} throw e; }
    } finally { v95ApplyingCloud = priorApplying; }
    if (changed || idCollisions) v95ScheduleCloudMirrorPersist(1600);
    return { changed, clearedStaleQueue, keptNewerLocal, skippedLocalDelete, idCollisions };
  }

  async function mvResolveCloudTombstones(date, cloudRows, localRows) {
    const cloudIds = new Set((cloudRows || []).map(x => String(x.id)));
    const missing = (localRows || []).filter(x => !cloudIds.has(String(x.id)));
    if (!missing.length) return { deleted: 0, pendingDeletes: 0 };
    const ownerId = String(mvGetAccessOwnerId()||'');
    const ids = missing.map(x => String(x.id));
    const tombstones = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await v95Client.from('v95_sync_changes')
        .select('pk_value,operation,changed_at').eq('owner_id', ownerId)
        .eq('table_name', 'move_route_history').in('pk_value', ids.slice(i, i + 100));
      if (error) throw new Error('Memeriksa penghapusan riwayat: ' + error.message);
      for (const t of (data || [])) tombstones.set(String(t.pk_value), { operation:String(t.operation), changedAt:String(t.changed_at||'') });
    }
    let deleted = 0, pendingDeletes = 0;
    const priorApplying = v95ApplyingCloud; v95ApplyingCloud = true;
    try {
      db.run('BEGIN');
      try {
        for (const local of missing) {
          const q = mvHistoryQueueSnapshot().find(x => mvHistoryQueueKey(x.pk_json) === String(local.id));
          if (q?.op === 'D') { pendingDeletes++; continue; }
          const tombstone = tombstones.get(String(local.id));
          if (tombstone?.operation === 'D') {
            if (q && q.op !== 'D' && mvHistoryVersionMs(local) > (Date.parse(tombstone.changedAt)||0)) { pendingDeletes++; continue; }
            db.run('DELETE FROM move_route_history WHERE id=?',[Number(local.id)]);
            mvClearHistoryQueueForId(local.id);
            deleted++;
          }
        }
        db.run('COMMIT');
      } catch (e) { try { db.run('ROLLBACK'); } catch (_) {} throw e; }
    } finally { v95ApplyingCloud = priorApplying; }
    if (deleted) v95ScheduleCloudMirrorPersist(1600);
    return { deleted, pendingDeletes };
  }

  async function mvRefreshAssignmentsForHistoryRows(cloudRows, date) {
    const targetDate = String(date || '').trim();
    if (!targetDate) return { refreshed: 0, deleted: 0, skippedPending: 0 };
    const customerCodes = [...new Set((cloudRows || [])
      .filter(r => String(r.process_date || '') === targetDate)
      .map(r => String(r.customer_code || '').trim()).filter(Boolean))];
    if (!customerCodes.length) return { refreshed: 0, deleted: 0, skippedPending: 0 };

    const ownerId = String(mvGetAccessOwnerId()||'');
    const remoteRows = [];
    for (let i = 0; i < customerCodes.length; i += 60) {
      const { data, error } = await v95Client.from('assignments').select('*')
        .eq('owner_id', ownerId).in('customer_code', customerCodes.slice(i, i + 60));
      if (error) throw new Error('Memperbarui assignment untuk validasi tanggal ' + targetDate + ': ' + error.message);
      remoteRows.push(...(data || []));
    }
    const placeholders = customerCodes.map(() => '?').join(',');
    const localRows = rows(`SELECT assignment_id,customer_code FROM assignments WHERE customer_code IN (${placeholders})`,customerCodes);
    const pending = new Map();
    try { for (const q of rows("SELECT pk_json,op FROM _v95_change_queue WHERE table_name='assignments'")) pending.set(mvHistoryQueueKey(q.pk_json),q.op); } catch (_) {}
    const remoteById = new Map(remoteRows.map(r => [String(r.assignment_id),r]));
    const cols = rows('PRAGMA table_info("assignments")').map(x => x.name);
    const sql = `INSERT OR REPLACE INTO assignments (${cols.map(c => '"'+c+'"').join(',')}) VALUES (${cols.map(() => '?').join(',')})`;
    let refreshed = 0, deleted = 0, skippedPending = 0;
    const priorApplying = v95ApplyingCloud; v95ApplyingCloud = true;
    try {
      db.run('BEGIN');
      try {
        for (const local of localRows) {
          const id = String(local.assignment_id);
          if (pending.has(id)) { skippedPending++; continue; }
          if (!remoteById.has(id)) {
            db.run('DELETE FROM assignments WHERE assignment_id=?',[Number(local.assignment_id)]);
            db.run("DELETE FROM _v95_change_queue WHERE table_name='assignments' AND pk_json=?",[JSON.stringify(Number(local.assignment_id))]);
            deleted++;
          }
        }
        for (const remote of remoteRows) {
          const id = String(remote.assignment_id);
          const local = rows('SELECT * FROM assignments WHERE assignment_id=?',[Number(remote.assignment_id)])[0];
          const same = local && cols.every(c => String(local[c] ?? '') === String(remote[c] ?? ''));
          if (pending.has(id) && !same) { skippedPending++; continue; }
          if (!same) { db.run(sql,cols.map(c => remote[c] === undefined ? null : remote[c])); refreshed++; }
          db.run("DELETE FROM _v95_change_queue WHERE table_name='assignments' AND pk_json=?",[JSON.stringify(Number(remote.assignment_id))]);
        }
        db.run('COMMIT');
      } catch (e) { try { db.run('ROLLBACK'); } catch (_) {} throw e; }
    } finally { v95ApplyingCloud = priorApplying; }
    if (refreshed || deleted) v95ScheduleCloudMirrorPersist(1600);
    return { refreshed, deleted, skippedPending };
  }

  async function mvSyncHistoryAcrossDevices(options = {}) {
    if (mvCloudHistorySyncPromise) return mvCloudHistorySyncPromise;
    if (!db) throw new Error('Database lokal belum siap.');

    // Offline Mode only imports the one selected date into SQLite. It never
    // publishes, deletes cloud rows, or refreshes assignment data automatically.
    if (window.CDS_V95_OFFLINE_MODE) {
      if (typeof window.v95WithManualOfflineRead !== 'function') {
        throw new Error('Layanan baca manual Mode Offline belum siap. Muat ulang aplikasi.');
      }
      mvCloudHistorySyncPromise = (async()=>{
        try {
          return await window.v95WithManualOfflineRead(async()=>{
            const ownerId = mvGetAccessOwnerId();
            if (!v95Client || !ownerId || !v95Session?.user?.id) throw new Error('Sesi akun lokal belum siap untuk membaca riwayat Turso.');
            try { await mvRefreshHistoryDateOptions(false); }
            catch (dateError) { console.warn('Daftar tanggal cloud belum dapat diperbarui:',dateError.message||dateError); }
            const selectedBefore = document.getElementById('mvHistoryDate')?.value || '';
            let targetDate = String(options.publishDate || selectedBefore || '').trim();
            if (options.preferLatest || !targetDate) {
              const remoteLatest = await mvFetchLatestCloudHistoryDate();
              const localLatest = String(rows('SELECT MAX(process_date) AS d FROM move_route_history')[0]?.d || '');
              targetDate = [remoteLatest,localLatest].filter(Boolean).sort().at(-1) || '';
            }
            if (!targetDate) {
              const status = document.getElementById('mvStatus');
              if (status) status.textContent = 'Mode Offline · belum ada riwayat pada cloud maupun database lokal.';
              return {date:'',cloudRows:0,changed:0,published:0,assignments:0,offline:true};
            }
            const cloudRows = await mvFetchCloudHistoryRows(targetDate);
            const localBefore = rows('SELECT id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json FROM move_route_history WHERE process_date=? ORDER BY id',[targetDate]);
            const tombstones = await mvResolveCloudTombstones(targetDate,cloudRows,localBefore);
            const reconcile = await mvReconcileCloudHistoryRows(cloudRows);
            const cacheChanged = !!(reconcile.changed || reconcile.clearedStaleQueue || reconcile.idCollisions || tombstones.deleted);
            if (cacheChanged) {
              if (typeof window.v95FlushCloudMirrorPersist === 'function') await window.v95FlushCloudMirrorPersist(true);
              else if (typeof persist === 'function') await persist();
            }
            const dateEl = document.getElementById('mvHistoryDate');
            if (dateEl) { mvSelectedHistory = targetDate; dateEl.value = targetDate; }
            mvApplyHistoryDateOptions(false);
            if (typeof mvLoadHistory === 'function') mvLoadHistory();
            if (typeof mvShowHistory === 'function') mvShowHistory();
            const status = document.getElementById('mvStatus');
            if (status) status.textContent = 'Mode Offline · riwayat '+targetDate+' dimuat dari Turso ke SQLite lokal · '+cloudRows.length+' baris. Perubahan lokal tidak dikirim.';
            return {
              date:targetDate,cloudRows:cloudRows.length,changed:reconcile.changed,
              published:0,assignments:0,offline:true,tombstones:tombstones.deleted||0,
              keptNewerLocal:reconcile.keptNewerLocal||0
            };
          });
        } finally { mvCloudHistorySyncPromise = null; }
      })();
      return mvCloudHistorySyncPromise;
    }

    if (!v95Client || !v95CloudReady || !v95Session?.user?.id) throw new Error('Turso belum tersambung. Login kembali dan pastikan status Online.');

    mvCloudHistorySyncPromise = (async () => {
      const ownerId = String(mvGetAccessOwnerId());
      const selectedBefore = document.getElementById('mvHistoryDate')?.value || '';
      let targetDate = String(options.publishDate || selectedBefore || '').trim();
      if (options.preferLatest || !targetDate) {
        const cloudLatest = await mvFetchLatestCloudHistoryDate();
        const localLatest = String(rows('SELECT MAX(process_date) AS d FROM move_route_history')[0]?.d || '');
        const latest = [cloudLatest,localLatest].filter(Boolean).sort().at(-1) || '';
        if (latest && (!targetDate || options.preferLatest)) targetDate = latest;
      }
      if (!targetDate) {
        const status = document.getElementById('mvStatus');
        if (status) status.textContent = 'Belum ada riwayat proses di Turso maupun cache lokal.';
        return { date:'', cloudRows:0, changed:0, published:0, assignments:0 };
      }

      // Only fetch this one date, never every history row from every date.
      let cloudRows = await mvFetchCloudHistoryRows(targetDate);
      // Honor pending local deletes for this day before merging cloud rows, so a
      // refresh cannot resurrect an item the user already deleted on this device.
      const cloudIdSetBeforeDelete = new Set(cloudRows.map(x => String(x.id)));
      const pendingDateDeletes = mvHistoryQueueSnapshot()
        .filter(q => q.op === 'D')
        .map(q => mvHistoryQueueKey(q.pk_json))
        .filter(id => cloudIdSetBeforeDelete.has(String(id)));
      for (let i = 0; i < pendingDateDeletes.length; i += 100) {
        const ids = pendingDateDeletes.slice(i, i + 100).map(Number);
        const { error } = await v95Client.from('move_route_history').delete()
          .eq('owner_id', ownerId).in('id', ids);
        if (error) throw new Error('Mengirim penghapusan riwayat tanggal ' + targetDate + ': ' + error.message);
        for (const id of ids) mvClearHistoryQueueForId(id);
      }
      if (pendingDateDeletes.length) cloudRows = await mvFetchCloudHistoryRows(targetDate);
      let reconcile = await mvReconcileCloudHistoryRows(cloudRows);
      let localRows = rows('SELECT id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json FROM move_route_history WHERE process_date=? ORDER BY id',[targetDate]);
      const tombstones = await mvResolveCloudTombstones(targetDate,cloudRows,localRows);
      localRows = rows('SELECT id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json FROM move_route_history WHERE process_date=? ORDER BY id',[targetDate]);
      const safeLocalIds = localRows.map(row=>Number(row.id)).filter(id =>
        Number.isSafeInteger(id) && id > 0 && id <= MV_HISTORY_DB_INT_MAX
      );
      const cloudIdentityRows = await mvFetchCloudHistoryIdentities(safeLocalIds);
      const cloudIdentityById = new Map(cloudIdentityRows.map(row=>[String(row.id),row]));
      const cloudById = new Map(cloudRows.map(x => [String(x.id),x]));
      const queueById = new Map(mvHistoryQueueSnapshot().map(q => [mvHistoryQueueKey(q.pk_json),q]));
      const push = [];
      for (const local of localRows) {
        const id = String(local.id), idNumber=Number(local.id);
        const remote = cloudById.get(id), remoteIdentity=cloudIdentityById.get(id), queued = queueById.get(id);
        const invalidDbId=!Number.isSafeInteger(idNumber)||idNumber<1||idNumber>MV_HISTORY_DB_INT_MAX;
        const reusedForAnotherRow=!!remoteIdentity&&(
          String(remoteIdentity.process_date)!==String(local.process_date)
          ||String(remoteIdentity.customer_code)!==String(local.customer_code)
        );
        if (invalidDbId || reusedForAnotherRow) {
          // Re-key legacy 16-digit local IDs and any cross-date/customer collision
          // before INSERT. The current TiDB INTEGER PK cannot store the old IDs.
          let newId=mvGenerateSharedHistoryId(),free=false;
          for(let attempt=0;attempt<8;attempt++){
            const occupied=await mvFetchCloudHistoryIdentities([newId]);
            if(!occupied.length){free=true;break;}
            newId=mvGenerateSharedHistoryId();
          }
          if(!free)throw new Error('Tidak menemukan ID riwayat cloud yang belum dipakai. Baris lokal tetap aman dan belum dikirim.');
          db.run('UPDATE move_route_history SET id=? WHERE id=?',[newId,idNumber]);
          mvClearHistoryQueueForId(local.id);
          const moved = rows('SELECT id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json FROM move_route_history WHERE id=?',[newId])[0];
          if (moved) push.push(moved);
          continue;
        }
        if (!remote) {
          if (queued?.op === 'D') continue;
          push.push(local);
        } else if (!mvHistoryRowsEqual(local,remote) && queued && queued.op !== 'D' && mvHistoryVersionMs(local) > mvHistoryVersionMs(remote)) {
          push.push(local);
        } else if (mvHistoryRowsEqual(local,remote) && queued) {
          mvClearHistoryQueueForId(local.id);
        }
      }

      // Push only this date's new/changed rows in small batches. The normal
      // change queue remains the fallback for edits made while offline.
      let published = 0;
      for (let i = 0; i < push.length; i += 50) {
        const payload = push.slice(i,i+50).map(r => ({...r,owner_id:ownerId}));
        const { error } = await v95Client.from('move_route_history').upsert(payload,{onConflict:'id'});
        if (error) throw new Error('Mengirim riwayat tanggal '+targetDate+': '+error.message);
        for (const row of payload) mvClearHistoryQueueForId(row.id);
        published += payload.length;
      }
      if (push.length) v95CloudMirrorPersistRequested = true;

      cloudRows = await mvFetchCloudHistoryRows(targetDate);
      reconcile = await mvReconcileCloudHistoryRows(cloudRows);
      const assignmentRefresh = options.skipAssignments
        ? {refreshed:0,deleted:0,skippedPending:0}
        : await mvRefreshAssignmentsForHistoryRows(cloudRows,targetDate);
      const historyCacheChanged = !!(published || pendingDateDeletes.length || reconcile.changed || reconcile.clearedStaleQueue || reconcile.idCollisions || tombstones.deleted || assignmentRefresh.refreshed || assignmentRefresh.deleted);
      if (historyCacheChanged && typeof window.v95FlushCloudMirrorPersist === 'function') await window.v95FlushCloudMirrorPersist(true);

      const dateEl = document.getElementById('mvHistoryDate');
      if (dateEl && targetDate) { mvSelectedHistory = targetDate; dateEl.value = targetDate; }
      if (typeof mvLoadHistory === 'function') mvLoadHistory();
      if (typeof mvShowHistory === 'function') mvShowHistory();

      const status = document.getElementById('mvStatus');
      const storageStatus = document.getElementById('mvHistoryCloudStatus');
      if (storageStatus) storageStatus.textContent = 'Polling Turso · SQLite lokal sebagai cache · UI #146';
      if (status) status.textContent = `Sinkron tanggal ${targetDate} · ${cloudRows.length} riwayat cloud · diperbarui ${reconcile.changed} · dikirim ${published} · assignment diperbarui ${assignmentRefresh.refreshed} · tombstone diterapkan ${tombstones.deleted}.`;
      return {date:targetDate,cloudRows:cloudRows.length,changed:reconcile.changed,published,clearedStaleQueue:reconcile.clearedStaleQueue,keptNewerLocal:reconcile.keptNewerLocal,assignments:assignmentRefresh.refreshed};
    })();
    try { return await mvCloudHistorySyncPromise; }
    finally { mvCloudHistorySyncPromise = null; }
  }

  window.mvSyncHistoryAcrossDevices = mvSyncHistoryAcrossDevices;

  let mvRealtimeUiRefreshTimer = null;
  let mvRealtimeUiRefreshPending = false;
  function mvScheduleRealtimeUiRefresh() {
    mvRealtimeUiRefreshPending = true;
    if (mvRealtimeUiRefreshTimer) clearTimeout(mvRealtimeUiRefreshTimer);
    mvRealtimeUiRefreshTimer = setTimeout(() => {
      mvRealtimeUiRefreshTimer = null;
      if (!mvRealtimeUiRefreshPending) return;
      mvRealtimeUiRefreshPending = false;
      if (!document.getElementById('moveRoutePage')?.classList.contains('active')) return;
      if (typeof mvLoadHistory === 'function') mvLoadHistory();
      else if (typeof mvShowHistory === 'function') mvShowHistory();
    }, 650);
  }

  async function mvHandleRealtimeLogChange(log) {
    if (!log || !db || !v95Client || !v95Session) return;
    mvRealtimeApplyQueue = mvRealtimeApplyQueue.then(async () => {
      const table = String(log.table_name || ''), pk = String(log.pk_value || ''), op = String(log.operation || 'U');
      if (!pk || !['move_route_history','assignments'].includes(table)) return;
      if (table === 'move_route_history') {
        const id = Number(pk);
        const selectedDateBefore = document.getElementById('mvHistoryDate')?.value || '';
        const latestLocalDateBefore = String(rows('SELECT MAX(process_date) AS d FROM move_route_history')[0]?.d || '');
        const local = rows('SELECT id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json FROM move_route_history WHERE id=?',[id])[0];
        const q = mvHistoryQueueSnapshot().find(x => mvHistoryQueueKey(x.pk_json) === String(id));
        if (op === 'D') {
          if (q && q.op !== 'D' && local) return; // preserve a newer local edit
          const priorApplying = v95ApplyingCloud; v95ApplyingCloud = true;
          try { db.run('DELETE FROM move_route_history WHERE id=?',[id]); mvClearHistoryQueueForId(id); }
          finally { v95ApplyingCloud = priorApplying; }
          v95ScheduleCloudMirrorPersist(1200);
        } else {
          const { data, error } = await v95Client.from('move_route_history')
            .select(mvHistoryColumns.join(',')).eq('owner_id',(mvGetAccessOwnerId())).eq('id',id).maybeSingle();
          if (error) throw new Error('Sinkronisasi riwayat '+id+': '+error.message);
          if (data) {
            await mvReconcileCloudHistoryRows([data]);
            const dateEl = document.getElementById('mvHistoryDate');
            // When the user was viewing the latest local date, follow a newly
            // arriving newer date automatically. Do not interrupt an older date
            // the user deliberately selected for review.
            if (dateEl && data.process_date && (!selectedDateBefore || selectedDateBefore === latestLocalDateBefore)
                && String(data.process_date) > selectedDateBefore) {
              mvSelectedHistory = String(data.process_date);
              dateEl.value = String(data.process_date);
            }
          }
        }
        mvScheduleRealtimeUiRefresh();
        return;
      }

      const id = Number(pk);
      const local = rows('SELECT * FROM assignments WHERE assignment_id=?',[id])[0];
      const pending = rows("SELECT op FROM _v95_change_queue WHERE table_name='assignments' AND pk_json=? LIMIT 1",[JSON.stringify(id)])[0];
      const { data, error } = await v95Client.from('assignments').select('*')
        .eq('owner_id',(mvGetAccessOwnerId())).eq('assignment_id',id).maybeSingle();
      if (error) throw new Error('Sinkronisasi assignment '+id+': '+error.message);
      const cols = rows('PRAGMA table_info("assignments")').map(x=>x.name);
      const same = local && data && cols.every(c => String(local[c] ?? '') === String(data[c] ?? ''));
      if (pending && pending.op !== 'D' && local && data && !same) return;
      const priorApplying = v95ApplyingCloud; v95ApplyingCloud = true;
      try {
        if (op === 'D' || !data) db.run('DELETE FROM assignments WHERE assignment_id=?',[id]);
        else if (!same) db.run(`INSERT OR REPLACE INTO assignments (${cols.map(c=>'"'+c+'"').join(',')}) VALUES (${cols.map(()=>'?').join(',')})`,cols.map(c=>data[c]===undefined?null:data[c]));
        db.run("DELETE FROM _v95_change_queue WHERE table_name='assignments' AND pk_json=?",[JSON.stringify(id)]);
      } finally { v95ApplyingCloud = priorApplying; }
      if (!same || op === 'D') v95ScheduleCloudMirrorPersist(1200);
      if (!same || op === 'D') mvScheduleRealtimeUiRefresh();
    }).catch(e => { console.warn('V95 targeted realtime sync:',e.message||e); });
    return mvRealtimeApplyQueue;
  }
  window.mvHandleRealtimeLogChange = mvHandleRealtimeLogChange;

  // PC: persist() sends each local row to Turso; this date-scoped check
  // confirms only today's batch instead of downloading all history/deltas.
  if (typeof mvProcess === 'function') {
    const mvProcessBeforeCloudHistory = mvProcess;
    mvProcess = async function (...args) {
      await mvProcessBeforeCloudHistory.apply(this,args);
      if (window.CDS_V95_OFFLINE_MODE) {
        if (typeof toast === 'function') toast('Riwayat disimpan di SQLite lokal. Tekan Sinkronkan saat koneksi tersedia untuk mengirim perubahan.');
        const status = document.getElementById('mvStatus');
        if (status) status.textContent = 'Mode Offline · riwayat tersimpan lokal. Belum dikirim ke Turso.';
        return;
      }
      try {
        await mvSyncHistoryAcrossDevices({publishDate:typeof mvToday==='function'?mvToday():'',preferLatest:true});
        if (typeof toast === 'function') toast('Riwayat tanggal ini tersinkron ke Turso. Perangkat lain menerima perubahan melalui polling saat aplikasi aktif.');
      } catch (e) {
        const status = document.getElementById('mvStatus');
        if (status) status.textContent = 'Riwayat tersimpan di SQLite lokal, tetapi belum terkonfirmasi di Turso: ' + (e.message || e);
        console.error('Move-route history cloud publish failed:',e);
      }
    };
    window.mvProcess = mvProcess;
    const runButton = document.getElementById('mvRun');
    if (runButton) runButton.onclick = mvProcess;
  }

  const reloadHistoryButton = document.getElementById('mvRefreshHistory');
  if (reloadHistoryButton) {
    reloadHistoryButton.onclick = async () => {
      reloadHistoryButton.disabled = true;
      const oldText = reloadHistoryButton.textContent;
      reloadHistoryButton.textContent = 'Memuat tanggal ini…';
      try {
        const date = document.getElementById('mvHistoryDate')?.value || '';
        const result = await mvSyncHistoryAcrossDevices({publishDate:date,preferLatest:!date,skipAssignments:!!window.CDS_V95_OFFLINE_MODE});
        if (typeof toast === 'function') toast(result.offline
          ? `Riwayat tanggal ${result.date} dimuat ke SQLite lokal · ${result.cloudRows} baris. Tidak ada data yang dikirim.`
          : `Sinkron tanggal ${result.date} selesai · ${result.cloudRows} riwayat · ${result.changed} diperbarui.`);
      } catch (e) {
        const status = document.getElementById('mvStatus');
        if (status) status.textContent = 'Sinkronisasi gagal: ' + (e.message || e);
        alert('Gagal menyinkronkan riwayat tanggal ini: ' + (e.message || e));
      } finally {
        reloadHistoryButton.disabled = false;
        reloadHistoryButton.textContent = oldText || 'Muat ulang riwayat';
      }
    };
  }

  const mvDateSelect=document.getElementById('mvHistoryDate');
  if(mvDateSelect&&!mvDateSelect.dataset.v95CloudHistoryDateBound){
    mvDateSelect.dataset.v95CloudHistoryDateBound='1';
    mvDateSelect.addEventListener('change',()=>{
      const date=String(mvDateSelect.value||'').trim();
      if(!date)return;
      mvSyncHistoryAcrossDevices({publishDate:date,preferLatest:false,skipAssignments:!!window.CDS_V95_OFFLINE_MODE})
        .catch(error=>{
          const status=document.getElementById('mvStatus');
          if(status)status.textContent='Memuat riwayat tanggal '+date+' tertunda: '+(error.message||error);
        });
    });
  }

  // Opening the module fetches only a grouped date summary and the latest selected day online.
  let mvLastPageCloudRefreshAt = 0;
  const setPageBeforeMoveRouteCloud = window.setPage;
  if (typeof setPageBeforeMoveRouteCloud === 'function' && !window.__mvRouteCloudSetPageWrapped) {
    window.__mvRouteCloudSetPageWrapped = true;
    window.setPage = function(page,...args) {
      const result = setPageBeforeMoveRouteCloud.apply(this,[page,...args]);
      if (page === 'moveRoutePage' && !window.CDS_V95_OFFLINE_MODE && Date.now()-mvLastPageCloudRefreshAt > 30000) {
        mvLastPageCloudRefreshAt = Date.now();
        setTimeout(async()=>{
          try {
            await mvRefreshHistoryDateOptions(true);
            await mvSyncHistoryAcrossDevices({publishDate:document.getElementById('mvHistoryDate')?.value||'',preferLatest:true,skipAssignments:false});
          } catch(e) {
            const status=document.getElementById('mvStatus');
            if(status)status.textContent='Sinkronisasi riwayat tanggal terbaru tertunda: '+(e.message||e);
          }
        },150);
      }
      return result;
    };
  }

})();

