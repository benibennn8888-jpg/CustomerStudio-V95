/* CustomerStudio V95 — EXIF Samsung A35 + JPG normalization.
 * All photo uploads pass through v95CompressImage; the returned JPEG receives
 * EXIF Make/Model/Software/DateTimeOriginal before upload. Downloads are
 * normalized again so exported ZIP photos also carry EXIF.
 * The metadata is a declared profile, not proof of the physical capture device.
 */
(function installV95SamsungA35Exif(){
 'use strict';
 if(window.__v95SamsungA35ExifV1)return;
 window.__v95SamsungA35ExifV1=true;

 const ascii=s=>Array.from(String(s)+'\0',c=>c.charCodeAt(0)&255);
 const u16=n=>[n&255,(n>>>8)&255];
 const u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];

 function makeExifSegment(date){
  const d=date instanceof Date&&!Number.isNaN(date.getTime())?date:new Date();
  const p=n=>String(n).padStart(2,'0');
  const stamp=d.getFullYear()+':'+p(d.getMonth()+1)+':'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());
  const make=ascii('SAMSUNG'),model=ascii('SM-A356E'),software=ascii('CustomerStudio');
  const dt=ascii(stamp),original=ascii(stamp),sub=ascii('CustomerStudio');
  const count=5,ifd0Start=8,ifd0Size=2+count*12+4;
  const exifIfdOff=ifd0Start+ifd0Size,exifCount=2,exifSize=2+exifCount*12+4;
  // All offsets are relative to the TIFF header. Store the value data only
  // after both IFD structures so none of the offsets point into IFD entries.
  const dataStart=exifIfdOff+exifSize;
  const makeOff=dataStart,modelOff=makeOff+make.length,softwareOff=modelOff+model.length,dtOff=softwareOff+software.length;
  const originalOff=dtOff+dt.length,subOff=originalOff+original.length;
  const entry=(tag,type,n,value)=>[...u16(tag),...u16(type),...u32(n),...u32(value)];
  const ifd0=[
   entry(0x010F,2,make.length,makeOff),
   entry(0x0110,2,model.length,modelOff),
   entry(0x0131,2,software.length,softwareOff),
   entry(0x0132,2,dt.length,dtOff),
   entry(0x8769,4,1,exifIfdOff)
  ];
  const exif=[
   entry(0x9003,2,original.length,originalOff),
   entry(0xA430,2,sub.length,subOff)
  ];
  const tiff=[0x49,0x49,0x2A,0,...u32(ifd0Start),...u16(count),...ifd0.flat(),...u32(0),
   ...u16(exifCount),...exif.flat(),...u32(0),...make,...model,...software,...dt,...original,...sub];
  const payload=[0x45,0x78,0x69,0x66,0,0,...tiff];
  return [0xFF,0xE1,...u16(payload.length+2),...payload];
 }

 async function stampExif(blob,date){
  if(!(blob instanceof Blob))return blob;
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(bytes.length<4||bytes[0]!==0xFF||bytes[1]!==0xD8)return blob;
  const out=[0xFF,0xD8];let pos=2,inserted=false;
  while(pos+4<=bytes.length&&bytes[pos]===0xFF){
   const marker=bytes[pos+1];
   if(marker===0xDA||marker===0xD9)break;
   const len=(bytes[pos+2]<<8)|bytes[pos+3];
   if(len<2||pos+2+len>bytes.length)break;
   const isExif=marker===0xE1&&len>=8&&bytes[pos+4]===0x45&&bytes[pos+5]===0x78&&bytes[pos+6]===0x69&&bytes[pos+7]===0x66&&bytes[pos+8]===0&&bytes[pos+9]===0;
   // JFIF APP0 stays immediately after SOI. Place EXIF after APP0 for
   // compatibility with strict JPEG decoders, including Android WebView.
   if(!inserted&&marker!==0xE0){out.push(...makeExifSegment(date));inserted=true;}
   if(!isExif)for(let i=pos;i<pos+2+len;i++)out.push(bytes[i]);
   pos+=2+len;
   if(!inserted&&marker===0xE0){out.push(...makeExifSegment(date));inserted=true;}
  }
  if(!inserted)out.push(...makeExifSegment(date));
  for(let i=pos;i<bytes.length;i++)out.push(bytes[i]);
  return new Blob([new Uint8Array(out)],{type:'image/jpeg'});
 }
 function jpgName(name){
  const base=String(name||'foto').replace(/\.(?:jpeg|jpg|png|webp|heic|heif)$/i,'');
  return base+'.jpg';
 }
 const rawPreviewBlobs=new WeakMap();
 async function preparePhotoPreviewBlob(blob){
  if(!(blob instanceof Blob))return blob;
  const raw=rawPreviewBlobs.get(blob);
  if(raw instanceof Blob&&raw.size)return raw;
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(bytes.length<4||bytes[0]!==0xFF||bytes[1]!==0xD8)return blob;
  // Remove JPEG APPn and COM metadata segments from the preview copy only.
  // Keep the compressed image stream, quantization and Huffman tables intact.
  const parts=[blob.slice(0,2)];let pos=2,changed=false;
  while(pos<bytes.length){
   if(bytes[pos]!==0xFF){let next=pos+1;while(next<bytes.length&&bytes[next]!==0xFF)next++;parts.push(blob.slice(pos,next));pos=next;continue;}
   const markerStart=pos;
   while(pos<bytes.length&&bytes[pos]===0xFF)pos++;
   if(pos>=bytes.length)break;
   const marker=bytes[pos++];
   if(marker===0xDA){parts.push(blob.slice(markerStart));pos=bytes.length;break;}
   if(marker===0xD9||marker===0x01||(marker>=0xD0&&marker<=0xD7)){parts.push(blob.slice(markerStart,pos));continue;}
   if(pos+2>bytes.length)throw new Error('Struktur JPEG tidak lengkap.');
   const len=(bytes[pos]<<8)|bytes[pos+1];
   if(len<2||pos+len>bytes.length)throw new Error('Segmen JPEG tidak valid.');
   const end=pos+len;
   if((marker>=0xE0&&marker<=0xEF)||marker===0xFE)changed=true;
   else parts.push(blob.slice(markerStart,end));
   pos=end;
  }
  if(!changed)return blob;
  return new Blob(parts,{type:'image/jpeg'});
 }
 async function preparePhotoPreviewDataUrl(blob){
  const clean=await preparePhotoPreviewBlob(blob);
  return await new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(String(reader.result||''));
   reader.onerror=()=>reject(reader.error||new Error('Gagal membaca file foto untuk pratinjau.'));
   reader.readAsDataURL(clean);
  });
 }
 window.v95AddSamsungA35Exif=stampExif;
 window.v95PreparePhotoPreviewBlob=preparePhotoPreviewBlob;
 window.v95PreparePhotoPreviewDataUrl=preparePhotoPreviewDataUrl;
 window.v95NormalizePhotoJpgName=jpgName;

 // Upload pipeline: all STORE / VISIT / IDENTITY uploads use this compressor.
 if(typeof window.v95CompressImage==='function'&&!window.v95CompressImage.__a35Exif){
  const original=window.v95CompressImage;
  const wrapped=async function(file,...args){
   const jpeg=await original.call(this,file,...args);
   const stamped=await stampExif(jpeg,new Date());
   if(stamped instanceof Blob&&jpeg instanceof Blob)rawPreviewBlobs.set(stamped,jpeg);
   return stamped;
  };
  wrapped.__a35Exif=true;
  window.v95CompressImage=wrapped;
 }

 // Do not rewrite v95DriveDownload globally: it is also used by in-app
 // thumbnail/preview rendering. Re-encoding metadata on every read can make
 // WebView image decoding fail. Existing uploads already carry EXIF; legacy
 // files are stamped only at the export call site.

})();