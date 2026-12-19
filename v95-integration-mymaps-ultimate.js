(function(){
'use strict';
const PAGE='auditLangganan';
const HTML_URL='./mymaps-ultimate.html?v=20261219-exact-html-v1';
const LEGACY_DB='MyMapsAuditLangganan_DB_v1';
const TARGET_DB='MyMapsPro100K_DB_v1';
let opened=false,opening=null;

function ensurePage(){
  let page=document.getElementById(PAGE);
  if(page)return page;
  const main=document.querySelector('main.main');
  if(!main)return null;
  page=document.createElement('section');
  page.id=PAGE;
  page.className='page';
  page.innerHTML=
    '<div style="width:calc(100% + 60px);margin:0 -30px -50px;height:calc(100vh - 118px);min-height:620px;overflow:hidden;background:#e5e7eb;">'+
      '<iframe id="v95MyMapsUltimateFrame" title="My Maps Ultimate" style="display:block;width:100%;height:100%;border:0;background:#e5e7eb" loading="lazy" referrerpolicy="same-origin" allow="fullscreen"></iframe>'+
    '</div>';
  main.appendChild(page);
  return page;
}

function openDb(name){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onupgradeneeded=event=>{
      const db=event.target.result;
      if(!db.objectStoreNames.contains('kv'))db.createObjectStore('kv',{keyPath:'key'});
      if(!db.objectStoreNames.contains('layers'))db.createObjectStore('layers',{keyPath:'id'});
      if(!db.objectStoreNames.contains('shapes'))db.createObjectStore('shapes',{keyPath:'id'});
      if(!db.objectStoreNames.contains('points')){
        const points=db.createObjectStore('points',{keyPath:'id',autoIncrement:true});
        points.createIndex('layerId','layerId',{unique:false});
      }
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error('Tidak dapat membuka IndexedDB.'));
  });
}
function readStore(db,name){
  return new Promise((resolve,reject)=>{
    const req=db.transaction(name,'readonly').objectStore(name).getAll();
    req.onsuccess=()=>resolve(req.result||[]);
    req.onerror=()=>reject(req.error);
  });
}
async function writeStore(db,name,rows){
  for(let offset=0;offset<rows.length;offset+=1000){
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(name,'readwrite'),store=tx.objectStore(name);
      for(const row of rows.slice(offset,offset+1000))store.put(row);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('Gagal menyalin data peta.'));
      tx.onabort=()=>reject(tx.error||new Error('Penyalinan data peta dibatalkan.'));
    });
    await new Promise(resolve=>setTimeout(resolve,0));
  }
}
async function migratePreviousMapData(){
  if(!indexedDB||typeof indexedDB.databases!=='function')return false;
  const databases=await indexedDB.databases();
  if(!databases.some(item=>item.name===LEGACY_DB))return false;
  const source=await openDb(LEGACY_DB);
  const legacy={};
  for(const name of ['kv','layers','shapes','points'])legacy[name]=await readStore(source,name);
  source.close();
  if(!legacy.points.length&&!legacy.layers.length&&!legacy.shapes.length)return false;

  const target=await openDb(TARGET_DB);
  try{
    const currentPoints=await readStore(target,'points');
    const currentLayers=await readStore(target,'layers');
    const currentShapes=await readStore(target,'shapes');
    if(currentPoints.length||currentLayers.length||currentShapes.length)return false;
    for(const name of ['kv','layers','shapes','points']){
      if(legacy[name].length)await writeStore(target,name,legacy[name]);
    }
    return true;
  }finally{target.close();}
}
function setFrameStatus(frame,message){
  const node=frame.parentElement;
  if(!node)return;
  node.setAttribute('aria-label',message);
}
function open(){
  const page=ensurePage();
  if(!page)return;
  const frame=page.querySelector('#v95MyMapsUltimateFrame');
  if(!frame||frame.dataset.loaded==='1'||opening)return;
  opening=(async()=>{
    try{
      const migrated=await migratePreviousMapData();
      frame.src=HTML_URL;
      frame.dataset.loaded='1';
      setFrameStatus(frame,migrated?'My Maps Ultimate siap; data peta sebelumnya dipertahankan.':'My Maps Ultimate siap.');
    }catch(error){
      console.error('My Maps Ultimate initialization:',error);
      frame.src=HTML_URL;
      frame.dataset.loaded='1';
    }
  })().finally(()=>{opening=null;});
}
window.v95MyMapsUltimateInstall=ensurePage;
window.v95MyMapsUltimateOpen=open;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ensurePage,{once:true});
else ensurePage();
})();