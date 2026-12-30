/* CustomerStudio V95 — shared online references learned from manual WhatsApp categories. */
(function(root,factory){
 const api=factory();
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.CDS_V95_PROBLEM_REASON_REFERENCE=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const TABLE='customer_problem_reason_references';
 const BATCH_SIZE=80;
 function normalizePattern(value){
  return String(value??'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\\s+/g,' ').trim();
 }
 function requireCloud(){
  const root=typeof window!=='undefined'?window:globalThis;
  if(!root.v95Client||!root.v95Session||!root.v95CloudReady){
   throw new Error('Login dan koneksi Supabase Cloud diperlukan untuk membaca atau menyimpan referensi keterangan.');
  }
  return {client:root.v95Client,userId:String(root.v95Session?.user?.id||'').trim()};
 }
 function tableError(error,operation){
  const detail=String(error&&error.message||error||'Kesalahan database');
  if(/42P01|PGRST205|does not exist|could not find the table/i.test(detail)){
   return new Error('Tabel referensi online belum tersedia. Jalankan sql/create_customer_problem_reason_references.sql sekali di Supabase SQL Editor. Detail: '+detail);
  }
  return new Error('Gagal '+operation+' referensi keterangan online: '+detail);
 }
 async function readForTexts(texts){
  const keys=Array.from(new Set((Array.isArray(texts)?texts:[texts]).map(normalizePattern).filter(key=>key.length>=3)));
  const result=new Map();
  if(!keys.length)return result;
  const {client}=requireCloud();
  for(let start=0;start<keys.length;start+=BATCH_SIZE){
   const batch=keys.slice(start,start+BATCH_SIZE);
   const response=await client.from(TABLE)
    .select('normalized_pattern,raw_pattern,problem_reason,other_reason,updated_at')
    .in('normalized_pattern',batch)
    .eq('is_active',true);
   if(response.error)throw tableError(response.error,'membaca');
   (response.data||[]).forEach(row=>{
    const key=String(row.normalized_pattern||'');
    if(key&&row.problem_reason)result.set(key,row);
   });
  }
  return result;
 }
 async function saveMany(entries){
  const candidates=new Map();
  (Array.isArray(entries)?entries:[]).forEach(entry=>{
   const rawText=String(entry&&entry.rawText||'').trim();
   const normalized=normalizePattern(rawText);
   const problemReason=String(entry&&entry.problemReason||'').trim();
   if(!normalized||!problemReason)return;
   const candidate={
    normalized_pattern:normalized,
    raw_pattern:rawText,
    problem_reason:problemReason,
    other_reason:String(entry&&entry.otherReason||'').trim()||null,
    source:String(entry&&entry.source||'whatsapp-paste').trim()||'whatsapp-paste',
    is_active:true
   };
   const existing=candidates.get(normalized);
   if(existing&&existing.problem_reason!==candidate.problem_reason){
    throw new Error('Teks WhatsApp yang sama dipilih dengan dua keterangan berbeda. Samakan pilihan terlebih dahulu agar referensi online tidak ambigu: "'+rawText+'".');
   }
   candidates.set(normalized,candidate);
  });
  if(!candidates.size)return {saved:0,rows:[]};
  const {client,userId}=requireCloud();
  const now=new Date().toISOString();
  const payload=Array.from(candidates.values()).map(row=>Object.assign({},row,{
   updated_by:userId||null,
   updated_at:now
  }));
  const response=await client.from(TABLE).upsert(payload,{onConflict:'normalized_pattern'})
   .select('normalized_pattern,raw_pattern,problem_reason,other_reason,updated_at');
  if(response.error)throw tableError(response.error,'menyimpan');
  return {saved:payload.length,rows:response.data||[]};
 }
 return Object.freeze({TABLE,normalizePattern,readForTexts,saveMany});
});
