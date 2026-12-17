/* CustomerStudio V95 — fetch compact Move Route history dates from the cloud Worker.
   Uses the tenant-scoped aggregate endpoint; never downloads history detail rows. */
(function installMoveRouteCloudDateFetcher(){
 'use strict';
 if(window.__v95MoveRouteCloudDateFetcherInstalled)return;
 window.__v95MoveRouteCloudDateFetcherInstalled=true;
 window.v95FetchMoveRouteHistoryDates=async function(){
  const config=window.CDS_V95_CONFIG||{};
  const base=String(config.TURSO_WORKER_URL||'').replace(/\\/+$/,'');
  if(!base)throw new Error('URL Worker database belum dikonfigurasi.');
  const client=typeof window.v95GetSupabaseClient==='function'?window.v95GetSupabaseClient():null;
  if(!client?.auth?.getSession)throw new Error('Layanan sesi login belum siap.');
  const {data,error}=await client.auth.getSession();
  if(error)throw new Error('Sesi login tidak dapat diperiksa: '+error.message);
  const token=data?.session?.access_token||'';
  if(!token)throw new Error('Token login tidak tersedia. Login ulang untuk memuat rekap cloud.');
  const response=await fetch(base+'/v1/data/move_route_history/dates',{
   method:'POST',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:'{}',
   cache:'no-store'
  });
  let payload={};
  try{payload=await response.json()}catch(_){}
  if(!response.ok)throw new Error(payload.error||('Worker HTTP '+response.status));
  if(!Array.isArray(payload.data))throw new Error('Format rekap tanggal riwayat dari cloud tidak valid.');
  return payload.data.map(row=>({
   process_date:String(row.process_date||'').slice(0,10),
   total:Number(row.total)||0,
   last_run:String(row.last_run||'')
  })).filter(row=>/^\\d{4}-\\d{2}-\\d{2}$/.test(row.process_date));
 };
})();