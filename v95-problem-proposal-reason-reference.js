/* CustomerStudio V95 — shared WhatsApp reason references stored in TiDB via Cloudflare Worker. */
(function(root,factory){
 const api=factory();
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.CDS_V95_PROBLEM_REASON_REFERENCE=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const TABLE='customer_problem_reason_references_v2';
 const BATCH_SIZE=80;
 const MAX_ROWS=80;
 const MAX_PATTERN_LENGTH=512;
 function normalizePattern(value){
  return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
 }
 function cloudContext(){
  const root=typeof window!=='undefined'?window:globalThis;
  const context=typeof root.v95GetAccessContext==='function'?root.v95GetAccessContext():null;
  const ownerId=String(context&&context.owner_id||'').trim();
  if(!context||!context.client||!context.session||!context.session.user||!context.session.user.id||!ownerId){
   throw new Error('Login CustomerStudio belum siap. Referensi keterangan disimpan ke TiDB melalui Cloudflare Worker setelah sesi dan hak akses aktif.');
  }
  if(String(root.CDS_V95_TURSO_STATUS||'')!=='online'){
   throw new Error('Koneksi TiDB melalui Cloudflare Worker belum online. Periksa status database sebelum membaca atau menyimpan referensi.');
  }
  return {client:context.client,ownerId,userId:String(context.session.user.id)};
 }
 function workerError(error,operation){
  const detail=String(error&&error.message||error||'Kesalahan API');
  if(/404|tabel tidak tersedia|not found|does not exist|daftar kolom tidak valid|struktur tabel referensi belum lengkap/i.test(detail)){
   return new Error('Tabel customer_problem_reason_references_v2 belum tersedia atau belum lengkap di TiDB. Worker akan membuat tabel versi baru secara otomatis saat endpoint referensi dipanggil. Detail: '+detail);
  }
  return new Error('Gagal '+operation+' referensi keterangan di TiDB: '+detail);
 }
 async function readForTexts(texts){
  const keys=Array.from(new Set((Array.isArray(texts)?texts:[texts]).map(normalizePattern).filter(key=>key.length>=3&&key.length<=MAX_PATTERN_LENGTH)));
  const result=new Map();
  if(!keys.length)return result;
  const {client}=cloudContext();
  for(let start=0;start<keys.length;start+=BATCH_SIZE){
   const batch=keys.slice(start,start+BATCH_SIZE);
   const response=await client.from(TABLE)
    .select('normalized_pattern,raw_pattern,problem_reason,other_reason,updated_at')
    .in('normalized_pattern',batch)
    .eq('is_active',true)
    .limit(BATCH_SIZE);
   if(response.error)throw workerError(response.error,'membaca');
   (response.data||[]).forEach(row=>{
    const key=String(row.normalized_pattern||'');
    if(key&&row.problem_reason)result.set(key,row);
   });
  }
  return result;
 }
 async function saveMany(entries){
  const {client,ownerId,userId}=cloudContext();
  const candidates=new Map();
  (Array.isArray(entries)?entries:[]).forEach(entry=>{
   const rawText=String(entry&&entry.rawText||'').trim();
   const normalized=normalizePattern(rawText);
   const problemReason=String(entry&&entry.problemReason||'').trim();
   if(!normalized||!problemReason)return;
   if(normalized.length>MAX_PATTERN_LENGTH)throw new Error('Keterangan WhatsApp terlalu panjang untuk dijadikan referensi online (maksimal 512 karakter setelah normalisasi).');
   const candidate={
    id:ownerId+':'+normalized,
    owner_id:ownerId,
    normalized_pattern:normalized,
    raw_pattern:rawText.slice(0,1000),
    problem_reason:problemReason,
    other_reason:String(entry&&entry.otherReason||'').trim().slice(0,1000)||null,
    source:String(entry&&entry.source||'whatsapp-paste').trim().slice(0,64)||'whatsapp-paste',
    is_active:true,
    updated_by:userId,
    updated_at:new Date().toISOString()
   };
   const existing=candidates.get(normalized);
   if(existing&&existing.problem_reason!==candidate.problem_reason){
    throw new Error('Teks WhatsApp yang sama dipilih dengan dua keterangan berbeda. Samakan pilihan terlebih dahulu agar referensi online tidak ambigu: "'+rawText+'".');
   }
   candidates.set(normalized,candidate);
  });
  if(!candidates.size)return {saved:0};
  const payload=Array.from(candidates.values());
  for(let start=0;start<payload.length;start+=MAX_ROWS){
   const batch=payload.slice(start,start+MAX_ROWS);
   const response=await client.from(TABLE).upsert(batch,{onConflict:'id'})
    .select('normalized_pattern,raw_pattern,problem_reason,other_reason,updated_at');
   if(response.error)throw workerError(response.error,'menyimpan');
  }
  return {saved:payload.length};
 }
 return Object.freeze({TABLE,normalizePattern,readForTexts,saveMany});
});
