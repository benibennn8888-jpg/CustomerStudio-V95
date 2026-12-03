/* CustomerStudio V96.6 — cache-busted lightweight authentication bootstrap */
(function(){
'use strict';
const $=id=>document.getElementById(id);
let authClient=null, startPromise=null;
const LIBS={
  xlsx:{test:()=>!!window.XLSX,url:'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',fallback:'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'},
  exceljs:{test:()=>!!window.ExcelJS,url:'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',fallback:'https://unpkg.com/exceljs@4.4.0/dist/exceljs.min.js'},
  jszip:{test:()=>!!window.JSZip,url:'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',fallback:'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'},
  leaflet:{test:()=>!!window.L,url:'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',fallback:'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'}
};
function status(message,error=false){const el=$('v95AuthStatus');if(el){el.textContent=message;el.style.color=error?'#bd3347':'';}}
function progress(message,pct){const box=$('v95LoadProgress'),text=$('v95LoadText'),bar=$('v95LoadBar');if(box)box.style.display='block';if(text)text.textContent=message;if(bar)bar.style.width=(pct||0)+'%';}
function loadScript(url,timeout=30000){return new Promise((resolve,reject)=>{
  const existing=[...document.scripts].find(s=>s.src===url);
  if(existing&&existing.dataset.loaded==='1'){resolve();return;}
  const script=document.createElement('script');script.src=url;script.async=true;
  let done=false;const timer=setTimeout(()=>finish(new Error('Timeout memuat '+url)),timeout);
  function finish(err){if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve();}
  script.onload=()=>{script.dataset.loaded='1';finish();};script.onerror=()=>finish(new Error('Gagal memuat '+url));
  document.head.appendChild(script);
});}
async function loadWithFallback(primary,fallback){try{return await loadScript(primary);}catch(first){try{return await loadScript(fallback);}catch(second){throw new Error('CDN utama dan cadangan gagal. '+(second.message||first.message));}}}
window.v96EnsureLibrary=async function(name){
  const lib=LIBS[name];if(!lib)throw new Error('Library tidak dikenal: '+name);
  if(lib.test())return true;
  await loadWithFallback(lib.url,lib.fallback);
  if(!lib.test())throw new Error('Library '+name+' termuat tetapi objek global tidak tersedia.');
  return true;
};
function config(){
 const c=window.CDS_V95_CONFIG||window.CUSTOMERSTUDIO_CONFIG||window.V95_CONFIG||{};
 return {
  url:c.SUPABASE_URL||c.supabaseUrl||window.SUPABASE_URL||'',
  key:c.SUPABASE_PUBLISHABLE_KEY||c.SUPABASE_ANON_KEY||c.SUPABASE_KEY||c.ANON_KEY||c.supabaseAnonKey||window.SUPABASE_ANON_KEY||''
 };
}
async function ensureSupabase(){
 if(window.supabase?.createClient)return;
 status('Memuat koneksi Supabase…');
 await loadWithFallback('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2','https://unpkg.com/@supabase/supabase-js@2');
 if(!window.supabase?.createClient)throw new Error('Library Supabase tidak menyediakan createClient.');
}
async function appendApplicationScript(src,label){
 status('Memuat '+label+'…');
 await new Promise(r=>setTimeout(r,40));
 await loadScript(src,60000);
}
async function startApplication(){
 if(startPromise)return startPromise;
 startPromise=(async()=>{
  const form=$('v95LoginForm'),button=$('v95LoginButton');
  if(form){form.dataset.v95Bound='1';form.style.display='none';}
  if(button)button.disabled=true;
  progress('Menyiapkan antarmuka inti…',8);
  try{
   await appendApplicationScript('app-core-96.6.js','antarmuka inti');
   progress('Menyiapkan modul umum…',28);
   await appendApplicationScript('app-modules-96.6.js','modul umum');
   progress('Menghubungkan database dan sinkronisasi…',50);
   await appendApplicationScript('v95-integration-96.6.js','integrasi database');
   if(typeof window.v95StartApplication!=='function')throw new Error('Bootstrap integrasi database tidak ditemukan.');
   progress('Memulai database CustomerStudio…',68);
   await window.v95StartApplication();
  }catch(e){
   if(form)form.style.display='block';
   if(button)button.disabled=false;
   const p=$('v95LoadProgress');if(p)p.style.display='none';
   startPromise=null;
   status('Gagal menyiapkan aplikasi: '+(e.message||String(e)),true);
   console.error('V96.6 app startup:',e);
  }
 })();
 return startPromise;
}
async function init(){
 try{
  const cfg=config();
  const missing=[];
  if(!/^https:\/\//.test(String(cfg.url||'')))missing.push('SUPABASE_URL');
  if(!String(cfg.key||'').trim()||/^(ISI_|YOUR_|PASTE_)/i.test(String(cfg.key||'')))missing.push('SUPABASE_PUBLISHABLE_KEY / SUPABASE_ANON_KEY');
  if(missing.length){status('Konfigurasi belum lengkap: '+missing.join(', ')+'. Periksa v95-config.js.',true);return;}
  await ensureSupabase();
  authClient=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const form=$('v95LoginForm'),button=$('v95LoginButton');
  if(form&&!form.dataset.v96BootstrapBound){
   form.dataset.v96BootstrapBound='1';
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(button)button.disabled=true;
    try{
     status('Memverifikasi akun Supabase…');
     const {data,error}=await authClient.auth.signInWithPassword({email:$('v95LoginEmail').value.trim(),password:$('v95LoginPassword').value});
     if(error)throw error;
     if(!data?.session)throw new Error('Login berhasil tetapi sesi tidak ditemukan.');
     status('Login berhasil. Menyiapkan aplikasi…');
     await startApplication();
    }catch(err){if(button)button.disabled=false;status('Login gagal: '+(err.message||String(err)),true);console.error('V96.6 auth:',err);}
   });
  }
  status('Memeriksa sesi login Supabase…');
  const {data,error}=await authClient.auth.getSession();if(error)throw error;
  if(data.session){status('Sesi ditemukan. Membuka aplikasi…');await startApplication();}
  else status('Siap login. Masukkan email dan password akun pemilik Supabase.');
 }catch(e){status('Inisialisasi login gagal: '+(e.message||String(e)),true);console.error('V96.6 bootstrap:',e);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
