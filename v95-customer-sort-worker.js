/* CustomerStudio V95 — lightweight sort-key worker.
 * Receives only the fields used by the default customer ordering. It never
 * imports sql.js and never receives/exports the full SQLite database.
 */
'use strict';
const SEP='\u0001';
const padSigned=value=>{
 const n=Math.max(-2147483648,Math.min(2147483647,Math.trunc(Number(value)||0)));
 return String(n+2147483648).padStart(10,'0');
};
const padId=value=>String(Math.max(0,Math.trunc(Number(value)||0))).padStart(20,'0');
const text=value=>String(value??'').replaceAll(SEP,' ');
function makeKey(row){
 return [
  padSigned(row[1]),text(row[2]),
  padSigned(row[3]),text(row[4]),
  padSigned(row[5]),text(row[6]),
  padSigned(row[7]),text(row[8]),
  padSigned(row[9]),text(row[10]),
  padSigned(row[11]),text(row[12]),
  text(row[13]),text(row[14]),text(row[15]),
  text(row[16]),text(row[17]),text(row[18]),
  padId(row[0])
 ].join(SEP);
}
let expected=0,received=0,ids=[],keys=[];
function reset(){expected=0;received=0;ids=[];keys=[];}
function fail(message){self.postMessage({type:'error',message:String(message||'Pengurutan Worker gagal.')});}
self.onmessage=event=>{
 const message=event.data||{};
 try{
  if(message.type==='start'){
   reset();
   expected=Math.max(0,Math.trunc(Number(message.total)||0));
   if(!expected)throw new Error('Tidak ada Assignment untuk diurutkan.');
   ids=new Array(expected);
   keys=new Array(expected);
   self.postMessage({type:'ready',total:expected});
   return;
  }
  if(message.type==='rows'){
   if(!expected)throw new Error('Worker belum disiapkan.');
   const batch=Array.isArray(message.rows)?message.rows:[];
   if(received+batch.length>expected)throw new Error('Jumlah baris pengurutan melebihi jumlah Assignment lokal.');
   for(const row of batch){
    if(!Array.isArray(row)||row.length!==19)throw new Error('Format kunci pengurutan tidak lengkap.');
    const id=Number(row[0]);
    if(!Number.isSafeInteger(id)||id<=0)throw new Error('ID Assignment lokal tidak valid.');
    ids[received]=id;
    keys[received]=makeKey(row);
    received++;
   }
   self.postMessage({type:'rows_ack',received,total:expected});
   return;
  }
  if(message.type==='finish'){
   if(!expected||received!==expected)throw new Error('Jumlah Assignment tidak cocok: '+received+' dari '+expected+'.');
   self.postMessage({type:'progress',pct:57,message:'Mengurutkan '+expected.toLocaleString('id-ID')+' Assignment dengan kunci baku…'});
   const order=new Array(expected);
   for(let i=0;i<expected;i++)order[i]=i;
   order.sort((left,right)=>{
    const a=keys[left],b=keys[right];
    return a<b?-1:a>b?1:0;
   });
   const output=new Float64Array(expected);
   for(let i=0;i<expected;i++)output[i]=ids[order[i]];
   const buffer=output.buffer;
   const total=expected;
   reset();
   self.postMessage({type:'sorted',buffer,total},[buffer]);
   return;
  }
  if(message.type==='cancel'){
   reset();
   self.postMessage({type:'cancelled'});
  }
 }catch(error){fail(error?.message||error);}
};
