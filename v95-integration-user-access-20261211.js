/* CustomerStudio V95 — per-user module access UI.
   Authentication remains Supabase Auth. This file never stores passwords or service-role keys.
*/
'use strict';
(function(){
  const MODULES = [
    ['dashboard','Dashboard'],
    ['customers','Data Customer'],
    ['importPage','Import Data'],
    ['sales','Master Sales'],
    ['routeRecap','Rekap Rute DA'],
    ['cover','Area Cover'],
    ['mapPage','Peta Persebaran'],
    ['myMapsPage','My Maps Generator'],
    ['moveRoutePage','Pindah Rute & Cross Divisi'],
    ['pecahWilayah','Pecah Wilayah'],
    ['trafficPage','Trafik Kiriman'],
    ['masterAspPage','Master ASP'],
    ['masterKecamatanPage','Master Kecamatan'],
    ['routePlannerPage','Route Planner ASP'],
    ['lpdPage','LPD'],
    ['dwkPage','Laporan DWK'],
    ['inputSurveyPage','Input Survey'],
    ['surveyLangganan','Survey Langganan'],
    ['auditLangganan','My Maps Ultimate'],
    ['about','Status & Bantuan']
  ];
  const MODULE_MAP = new Map(MODULES);
  const MODULE_ORDER = MODULES.map(x=>x[0]);
  const $ = id => document.getElementById(id);
  let activeProfile = null;
  let lastUsers = [];
  let busy = false;
  let refreshTimer = null;
  let validationRunning = false;

  function html(value){
    return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function ctx(){return window.v95GetAccessContext?.()||{};}
  function roleOf(p){return String(p?.role||'USER').toUpperCase();}
  function isManager(p){return !window.CDS_V95_OFFLINE_MODE&&['OWNER','ADMIN'].includes(roleOf(p));}
  function canOpen(p,page){
    if(page==='noAccessPage')return true;
    if(page==='userAccessPage')return isManager(p);
    if(roleOf(p)==='OWNER')return MODULE_MAP.has(page);
    return Array.isArray(p?.allowed_modules)&&p.allowed_modules.includes(page);
  }
  function allowedPages(p){return MODULE_ORDER.filter(id=>canOpen(p,id));}
  function toast(message){
    if(typeof window.toast==='function')window.toast(message);
    else if($('v95AccessStatus'))$('v95AccessStatus').textContent=message;
  }
  function setStatus(message,isError=false){
    const el=$('v95AccessStatus');
    if(!el)return;
    el.className='notice'+(isError?' error':'');
    el.textContent=message;
  }
  function signature(p){
    const mods=Array.isArray(p?.allowed_modules)?p.allowed_modules.map(String).sort():[];
    return JSON.stringify({owner_id:String(p?.owner_id||''),role:roleOf(p),modules:mods});
  }
  function renderModuleChecks(selected=[]){
    const host=$('v95AccessModuleGrid');
    if(!host)return;
    const selectedSet=new Set((selected||[]).map(String));
    host.innerHTML=MODULES.map(([id,label])=>`<label class="v95-access-module"><input type="checkbox" data-v95-access-module="${id}" ${selectedSet.has(id)?'checked':''}><span>${html(label)}</span></label>`).join('');
  }
  function readSelectedModules(){
    return [...document.querySelectorAll('[data-v95-access-module]:checked')].map(x=>x.getAttribute('data-v95-access-module')).filter(Boolean);
  }
  function updateRoleControls(){
    const role=$('v95AccessRole');
    if(!role)return;
    const me=activeProfile||ctx().access;
    const isOwner=roleOf(me)==='OWNER';
    const adminOption=[...role.options].find(x=>x.value==='ADMIN');
    if(adminOption)adminOption.disabled=!isOwner;
    if(!isOwner&&role.value==='ADMIN')role.value='USER';
  }
  function applyIdentity(p){
    const el=$('v95UserIdentity');
    if(!el)return;
    const name=p?.display_name||p?.email||'Pengguna';
    const role=roleOf(p);
    el.textContent=`${name} · ${role}`;
    el.style.display='inline-flex';
  }
  function chooseLanding(p){
    const pages=allowedPages(p);
    if(pages.length)return pages[0];
    if(isManager(p))return 'userAccessPage';
    return 'noAccessPage';
  }

  // Applied by the cloud bridge immediately after profile lookup and when the DB is ready.
  window.v95ApplyUserAccessUi=function(profile){
    if(!profile){
      activeProfile=null;
      const identity=$('v95UserIdentity');if(identity)identity.style.display='none';
      document.querySelectorAll('.nav button[data-page]').forEach(btn=>{btn.style.display='none';btn.setAttribute('aria-hidden','true');});
      return;
    }
    activeProfile=profile;
    const owner=roleOf(profile)==='OWNER';
    const manager=isManager(profile);
    document.querySelectorAll('.nav button[data-page]').forEach(btn=>{
      const page=btn.dataset.page;
      const visible=page==='userAccessPage'?manager:canOpen(profile,page);
      btn.style.display=visible?'':'none';
      btn.setAttribute('aria-hidden',visible?'false':'true');
    });
    applyIdentity(profile);
    updateRoleControls();
    const active=document.querySelector('.page.active')?.id||'dashboard';
    if(!canOpen(profile,active) || (active==='noAccessPage' && allowedPages(profile).length>0)){
      const target=chooseLanding(profile);
      window.setPage?.(target);
    }else if(active==='userAccessPage'&&manager){
      loadUsers().catch(e=>setStatus('Gagal memuat daftar pengguna: '+(e.message||e),true));
    }
    if($('v95AccessMyRole'))$('v95AccessMyRole').textContent=roleOf(profile);
    if($('v95AccessMyModules'))$('v95AccessMyModules').textContent=owner?'Semua':String((profile.allowed_modules||[]).length);
  };

  // Guard page navigation even when an old/hidden menu button is triggered manually.
  const baseSetPage=window.setPage;
  if(typeof baseSetPage==='function'&&!window.__v95AccessSetPageWrapped){
    window.__v95AccessSetPageWrapped=true;
    window.setPage=function(page){
      const p=activeProfile||ctx().access;
      if(p&&!canOpen(p,page)){
        toast('Akun ini belum diberi hak akses untuk modul '+(MODULE_MAP.get(page)||page)+'.');
        return false;
      }
      const result=baseSetPage.apply(this,arguments);
      if(page==='userAccessPage'&&isManager(p))loadUsers().catch(e=>setStatus('Gagal memuat daftar pengguna: '+(e.message||e),true));
      return result;
    };
  }

  function clearForm(){
    const form=$('v95AccessForm');
    if(form)form.reset();
    if($('v95AccessUserId'))$('v95AccessUserId').readOnly=false;
    if($('v95AccessRole'))$('v95AccessRole').value='USER';
    if($('v95AccessActive'))$('v95AccessActive').checked=true;
    if($('v95AccessFormTitle'))$('v95AccessFormTitle').textContent='Tambah / Atur Pengguna';
    renderModuleChecks([]);
    updateRoleControls();
    setStatus('Buat akun di Supabase Authentication terlebih dahulu, lalu masukkan User ID dan emailnya di sini.');
  }
  function fillForm(user){
    $('v95AccessUserId').value=user.user_id||'';
    $('v95AccessUserId').readOnly=true;
    $('v95AccessEmail').value=user.email||'';
    $('v95AccessName').value=user.display_name||'';
    $('v95AccessRole').value=user.role==='ADMIN'?'ADMIN':'USER';
    $('v95AccessActive').checked=user.is_active===true;
    $('v95AccessFormTitle').textContent='Edit Hak Akses Pengguna';
    renderModuleChecks(user.allowed_modules||[]);
    updateRoleControls();
    setStatus(`Mengedit ${user.display_name||user.email||user.user_id}. Perubahan disimpan setelah menekan Simpan Hak Akses.`);
    $('v95AccessForm')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function renderUsers(){
    const host=$('v95AccessUsersTable');
    if(!host)return;
    const query=String($('v95AccessSearch')?.value||'').trim().toLowerCase();
    const me=activeProfile||ctx().access;
    const myRole=roleOf(me);
    const rows=lastUsers.filter(u=>[u.display_name,u.email,u.role,u.user_id].some(v=>String(v||'').toLowerCase().includes(query)));
    $('v95AccessCount').textContent=String(lastUsers.length);
    $('v95AccessActiveCount').textContent=String(lastUsers.filter(u=>u.is_active).length);
    if(!rows.length){host.innerHTML='<div class="muted" style="padding:12px">Tidak ada pengguna yang sesuai.</div>';return;}
    const body=rows.map(u=>{
      const isSelf=String(u.user_id)===String(me?.user_id);
      const isOwner=String(u.role).toUpperCase()==='OWNER';
      const lockedForAdmin=myRole==='ADMIN'&&String(u.role).toUpperCase()==='ADMIN';
      const editable=!isSelf&&!isOwner&&!lockedForAdmin;
      const modules=(u.role==='OWNER'?['Semua modul']:(u.allowed_modules||[]).map(m=>MODULE_MAP.get(m)||m));
      const chips=modules.length?modules.map(m=>`<span class="v95-access-chip">${html(m)}</span>`).join(''):'<span class="muted">Tidak ada modul</span>';
      return `<tr><td><b>${html(u.display_name||'—')}</b><div class="hint">${html(u.email||'')}</div><div class="hint" style="font-size:10px">${html(u.user_id||'')}</div></td><td>${html(u.role||'USER')}</td><td>${chips}</td><td><span class="${u.is_active?'v95-access-status-active':'v95-access-status-off'}">${u.is_active?'Aktif':'Nonaktif'}</span></td><td><div class="v95-access-actions"><button type="button" class="secondary" data-v95-access-edit="${html(u.user_id)}" ${editable?'':'disabled'}>Edit</button><button type="button" class="${u.is_active?'danger':'secondary'}" data-v95-access-toggle="${html(u.user_id)}" ${editable?'':'disabled'}>${u.is_active?'Nonaktifkan':'Aktifkan'}</button></div></td></tr>`;
    }).join('');
    host.innerHTML=`<table><thead><tr><th>Pengguna</th><th>Role</th><th>Modul Diizinkan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${body}</tbody></table>`;
    host.querySelectorAll('[data-v95-access-edit]').forEach(btn=>btn.addEventListener('click',()=>{
      const u=lastUsers.find(x=>String(x.user_id)===btn.dataset.v95AccessEdit);if(u)fillForm(u);
    }));
    host.querySelectorAll('[data-v95-access-toggle]').forEach(btn=>btn.addEventListener('click',()=>{
      const u=lastUsers.find(x=>String(x.user_id)===btn.dataset.v95AccessToggle);if(u)toggleUser(u);
    }));
  }
  async function loadUsers(){
    const access=activeProfile||ctx().access;
    if(!isManager(access))throw new Error('Hanya Owner/Admin dapat membuka Manajemen User.');
    const client=ctx().client||window.v95GetSupabaseClient?.();
    if(!client)throw new Error('Koneksi Supabase belum siap.');
    $('v95AccessUsersTable').innerHTML='<div class="muted" style="padding:12px">Memuat daftar pengguna…</div>';
    const {data,error}=await client.from('v95_user_access')
      .select('user_id,owner_id,email,display_name,role,allowed_modules,is_active,created_at,updated_at')
      .eq('owner_id',access.owner_id).order('created_at',{ascending:true});
    if(error)throw new Error(error.message);
    lastUsers=data||[];
    renderUsers();
    if($('v95AccessMyRole'))$('v95AccessMyRole').textContent=roleOf(access);
    if($('v95AccessMyModules'))$('v95AccessMyModules').textContent=roleOf(access)==='OWNER'?'Semua':String((access.allowed_modules||[]).length);
    return lastUsers;
  }
  async function saveUser(e){
    e.preventDefault();
    if(busy)return;
    const access=activeProfile||ctx().access;
    if(!isManager(access))return setStatus('Akun ini tidak memiliki hak mengelola pengguna.',true);
    const client=ctx().client||window.v95GetSupabaseClient?.();
    if(!client)return setStatus('Koneksi Supabase belum siap.',true);
    const userId=$('v95AccessUserId').value.trim();
    const email=$('v95AccessEmail').value.trim();
    const displayName=$('v95AccessName').value.trim();
    const role=$('v95AccessRole').value;
    const active=$('v95AccessActive').checked;
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if(!uuid.test(userId))return setStatus('User ID harus berupa UUID yang valid dari Supabase Authentication.',true);
    if(!email||!displayName)return setStatus('Email dan nama pengguna wajib diisi.',true);
    if(role==='ADMIN'&&roleOf(access)!=='OWNER')return setStatus('Hanya Owner yang dapat menetapkan role Admin.',true);
    const selected=readSelectedModules();
    busy=true;$('v95AccessSave').disabled=true;$('v95AccessSave').textContent='Menyimpan…';
    try{
      const {data,error}=await client.rpc('v95_admin_set_user_access',{
        p_user_id:userId,p_email:email,p_display_name:displayName,p_role:role,
        p_allowed_modules:selected,p_is_active:active
      });
      if(error)throw new Error(error.message);
      setStatus(`Hak akses ${displayName} berhasil disimpan. Perubahan akan berlaku saat akun diperbarui / memuat ulang sesi.`);
      clearForm();
      await loadUsers();
    }catch(err){setStatus('Gagal menyimpan hak akses: '+(err.message||err),true);}
    finally{busy=false;$('v95AccessSave').disabled=false;$('v95AccessSave').textContent='Simpan Hak Akses';}
  }
  async function toggleUser(user){
    if(!user||!confirm(`${user.is_active?'Nonaktifkan':'Aktifkan'} akun ${user.display_name||user.email}?`))return;
    const access=activeProfile||ctx().access;
    const client=ctx().client||window.v95GetSupabaseClient?.();
    try{
      const {error}=await client.rpc('v95_admin_set_user_access',{
        p_user_id:user.user_id,p_email:user.email,p_display_name:user.display_name||'',
        p_role:user.role==='ADMIN'?'ADMIN':'USER',p_allowed_modules:user.allowed_modules||[],p_is_active:!user.is_active
      });
      if(error)throw new Error(error.message);
      setStatus(`Akun ${user.email} sekarang ${user.is_active?'nonaktif':'aktif'}.`);
      await loadUsers();
    }catch(err){setStatus('Gagal mengubah status akun: '+(err.message||err),true);}
  }

  async function validateCurrentAccess(){
    if(validationRunning||document.visibilityState==='hidden')return;
    const current=ctx();
    if(!current.access||!current.client||!current.session)return;
    validationRunning=true;
    try{
      const {data,error}=await current.client.rpc('v95_get_my_access');
      if(error)return; // temporary network/API failures must not log out a valid session
      const profile=Array.isArray(data)?data[0]:data;
      if(!profile||profile.is_active!==true){
        await current.client.auth.signOut();
        window.location.reload();
        return;
      }
      const latest={owner_id:String(profile.owner_id||''),role:String(profile.role||'USER').toUpperCase(),allowed_modules:Array.isArray(profile.allowed_modules)?profile.allowed_modules.map(String):[]};
      if(signature(latest)!==signature(current.access))window.location.reload();
    }catch(e){console.warn('Pemeriksaan hak akses:',e.message||e);}
    finally{validationRunning=false;}
  }

  function bindUi(){
    renderModuleChecks([]);
    $('v95AccessForm')?.addEventListener('submit',saveUser);
    $('v95AccessClear')?.addEventListener('click',clearForm);
    $('v95AccessCancel')?.addEventListener('click',clearForm);
    $('v95AccessReload')?.addEventListener('click',()=>loadUsers().then(()=>setStatus('Daftar pengguna diperbarui.')).catch(e=>setStatus(e.message||e,true)));
    $('v95AccessSearch')?.addEventListener('input',renderUsers);
    $('v95NoAccessReload')?.addEventListener('click',validateCurrentAccess);
    $('v95AccessRole')?.addEventListener('change',updateRoleControls);
    clearForm();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindUi,{once:true});else bindUi();
  // The cloud bridge starts asynchronously as soon as its script loads. If a
  // saved session finishes before this final integration script is evaluated,
  // apply the already-resolved profile now so navigation still fails closed.
  const bootProfile=ctx().access;
  if(bootProfile)window.v95ApplyUserAccessUi(bootProfile);

  // Role and module changes are revalidated on focus and periodically. A changed grant forces a fresh cache snapshot.
  window.addEventListener('focus',validateCurrentAccess);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)validateCurrentAccess();});
  refreshTimer=setInterval(validateCurrentAccess,60000);
})();
