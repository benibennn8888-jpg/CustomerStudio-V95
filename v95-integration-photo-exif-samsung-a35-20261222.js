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
 const be16=n=>[(n>>>8)&255,n&255];

 function makeExifSegment(date){
  const d=date instanceof Date&&!Number.isNaN(date.getTime())?date:new Date();
  const p=n=>String(n).padStart(2,'0');
  const stamp=d.getFullYear()+':'+p(d.getMonth()+1)+':'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());
  const make=ascii('SAMSUNG'),model=ascii('SM-A356E'),software=ascii('CustomerStudio');
  const dt=ascii(stamp),original=ascii(stamp),sub=ascii('CustomerStudio');
  const count=5,ifd0Start=8,ifd0Size=2+count*12+4;
  const exifIfdOff=ifd0Start+ifd0Size,exifCount=2,exifSize=2+exifCount*12+4;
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
  // JPEG APP1 length is big-endian; TIFF entries remain little-endian.
  return [0xFF,0xE1,...be16(payload.length+2),...payload];
 }

 function isJpegBytes(bytes){
  return bytes instanceof Uint8Array && bytes.length>=4 &&
   bytes[0]===0xFF && bytes[1]===0xD8;
 }

 function readTiffU16(bytes,offset){
  return bytes[offset] | (bytes[offset+1] << 8);
 }
 function readTiffU32(bytes,offset){
  return (bytes[offset] | (bytes[offset+1] << 8) |
   (bytes[offset+2] << 16) | (bytes[offset+3] << 24)) >>> 0;
 }

 // Recover the exact APP1 length from the TIFF offsets written by CustomerStudio.
 // The previous writer stored the JPEG length field little-endian. For large
 // photos, the byte-swapped value can still fit inside the file, so a simple
 // bounds check may skip into compressed image data.
 function customerStudioExifExpectedLength(bytes,lengthOffset){
  if(lengthOffset+14>bytes.length||
   bytes[lengthOffset+2]!==0x45||bytes[lengthOffset+3]!==0x78||
   bytes[lengthOffset+4]!==0x69||bytes[lengthOffset+5]!==0x66||
   bytes[lengthOffset+6]!==0||bytes[lengthOffset+7]!==0)return 0;
  const tiffStart=lengthOffset+8;
  if(bytes[tiffStart]!==0x49||bytes[tiffStart+1]!==0x49||
   readTiffU16(bytes,tiffStart+2)!==42)return 0;
  const rootOffset=readTiffU32(bytes,tiffStart+4);
  const parseIfd=relativeOffset=>{
   const absolute=tiffStart+relativeOffset;
   if(relativeOffset<8||absolute+2>bytes.length)return null;
   const count=readTiffU16(bytes,absolute);
   const tableEnd=relativeOffset+2+count*12+4;
   if(absolute+2+count*12+4>bytes.length)return null;
   let end=tableEnd,exifOffset=0;
   const fields=new Map();
   for(let i=0;i<count;i++){
    const entry=absolute+2+i*12;
    const tag=readTiffU16(bytes,entry),type=readTiffU16(bytes,entry+2);
    const valueCount=readTiffU32(bytes,entry+4),value=readTiffU32(bytes,entry+8);
    if(tag===0x8769&&type===4&&valueCount===1)exifOffset=value;
    if(type===2&&valueCount>4){
     const fieldEnd=value+valueCount;
     if(value<8||tiffStart+fieldEnd>bytes.length)return null;
     end=Math.max(end,fieldEnd);
     fields.set(tag,String.fromCharCode(...bytes.slice(tiffStart+value,tiffStart+fieldEnd-1)));
    }else if(type===2&&valueCount<=4){
     fields.set(tag,String.fromCharCode(...bytes.slice(entry+8,entry+8+valueCount-1)));
    }
   }
   return {end,exifOffset,fields,tags:new Set(Array.from({length:count},(_,i)=>readTiffU16(bytes,absolute+2+i*12)))};
  };
  const root=parseIfd(rootOffset);
  if(!root)return 0;
  const requiredRoot=[0x010F,0x0110,0x0131,0x0132,0x8769];
  if(!requiredRoot.every(tag=>root.tags.has(tag)))return 0;
  let tiffEnd=root.end;
  if(root.exifOffset){
   const exif=parseIfd(root.exifOffset);
   if(!exif||!exif.tags.has(0x9003)||!exif.tags.has(0xA430))return 0;
   tiffEnd=Math.max(tiffEnd,exif.end);
  }else return 0;
  const expected=8+tiffEnd; // JPEG length bytes + Exif signature + TIFF payload
  return Number.isSafeInteger(expected)&&expected>=16&&
   lengthOffset+expected<=bytes.length?expected:0;
 }

 // Validate a complete JPEG marker chain from a candidate boundary to SOS.
 // This is used only to recover malformed legacy APP1 lengths; never scan image
 // entropy data because recovery is performed before the first SOS marker.
 function jpegHeaderChainReachesScan(bytes,start){
  let p=start,steps=0;
  while(p<bytes.length&&steps++<96){
   if(bytes[p]!==0xFF)return false;
   while(p<bytes.length&&bytes[p]===0xFF)p++;
   if(p>=bytes.length)return false;
   const marker=bytes[p++];
   if(marker===0xDA){
    if(p+2>bytes.length)return false;
    const n=(bytes[p]<<8)|bytes[p+1];
    return n>=2&&p+n<=bytes.length;
   }
   if(marker===0xD9)return false;
   if(marker===0x01||(marker>=0xD0&&marker<=0xD7))continue;
   if(marker<0xC0||(marker>0xFE)||marker===0xD8)return false;
   if(p+2>bytes.length)return false;
   const n=(bytes[p]<<8)|bytes[p+1];
   if(n<2||p+n>bytes.length)return false;
   p+=n;
  }
  return false;
 }
 function findLegacyExifBoundary(bytes,from){
  for(let i=Math.max(2,from);i+4<bytes.length;i++){
   if(bytes[i]!==0xFF)continue;
   let markerPos=i+1;
   while(markerPos<bytes.length&&bytes[markerPos]===0xFF)markerPos++;
   if(markerPos>=bytes.length)break;
   const marker=bytes[markerPos];
   if(marker===0xDA||marker===0xD9||marker===0x01||(marker>=0xD0&&marker<=0xD7)||
      (marker>=0xC0&&marker<=0xFE&&marker!==0xD8)){
    if(jpegHeaderChainReachesScan(bytes,i))return i;
   }
  }
  return -1;
 }

 async function stampExif(blob,date){
  if(!(blob instanceof Blob))throw new Error('Data foto bukan Blob.');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(!isJpegBytes(bytes))throw new Error('Sumber foto bukan JPEG. Konversi ke JPG diperlukan sebelum menanam EXIF.');
  const out=[0xFF,0xD8];let pos=2,inserted=false;
  while(pos<bytes.length){
   if(bytes[pos]!==0xFF)throw new Error('Struktur header JPEG tidak valid sebelum data gambar.');
   const markerStart=pos;
   while(pos<bytes.length&&bytes[pos]===0xFF)pos++;
   if(pos>=bytes.length)throw new Error('Header JPEG terpotong.');
   const marker=bytes[pos++];
   if(marker===0xDA){
    if(!inserted){out.push(...makeExifSegment(date));inserted=true;}
    for(let i=markerStart;i<bytes.length;i++)out.push(bytes[i]);
    pos=bytes.length;break;
   }
   if(marker===0xD9||marker===0x01||(marker>=0xD0&&marker<=0xD7)){
    for(let i=markerStart;i<pos;i++)out.push(bytes[i]);
    continue;
   }
   if(pos+2>bytes.length)throw new Error('Segmen header JPEG tidak lengkap.');
   const exifSignature=marker===0xE1 && pos+8<=bytes.length &&
    bytes[pos+2]===0x45&&bytes[pos+3]===0x78&&bytes[pos+4]===0x69&&
    bytes[pos+5]===0x66&&bytes[pos+6]===0&&bytes[pos+7]===0;
   let segmentLength=(bytes[pos]<<8)|bytes[pos+1];
   if(exifSignature){
    // Prefer the exact TIFF-derived size. Some historical CustomerStudio EXIF
    // layouts are not understood by that parser, so also verify that the
    // declared boundary begins a complete marker chain through JPEG SOS.
    const recovered=customerStudioExifExpectedLength(bytes,pos);
    if(recovered)segmentLength=recovered;
    const boundary=pos+segmentLength;
    if(boundary>=bytes.length||!jpegHeaderChainReachesScan(bytes,boundary)){
     const nextMarker=findLegacyExifBoundary(bytes,pos+8);
     if(nextMarker>pos+2)segmentLength=nextMarker-pos;
    }
   }
   if(segmentLength<2||pos+segmentLength>bytes.length){
    throw new Error('Panjang segmen JPEG tidak valid.');
   }
   const segmentEnd=pos+segmentLength;
   if(!inserted&&marker!==0xE0){out.push(...makeExifSegment(date));inserted=true;}
   if(!exifSignature)for(let i=markerStart;i<segmentEnd;i++)out.push(bytes[i]);
   pos=segmentEnd;
   if(!inserted&&marker===0xE0){out.push(...makeExifSegment(date));inserted=true;}
  }
  if(!inserted)out.push(...makeExifSegment(date));
  return new Blob([new Uint8Array(out)],{type:'image/jpeg'});
 }

 async function normalizePhotoToJpeg(blob){
  if(!(blob instanceof Blob))throw new Error('File foto tidak valid.');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(isJpegBytes(bytes))return new Blob([blob],{type:'image/jpeg'});
  if(typeof createImageBitmap!=='function')throw new Error('Foto bukan JPEG dan browser ini tidak mendukung konversi gambar ke JPG.');
  let bitmap;
  try{bitmap=await createImageBitmap(blob);}catch(error){throw new Error('Format foto sumber tidak dapat dikonversi ke JPG: '+(error.message||error));}
  try{
   const width=bitmap.width,height=bitmap.height;
   if(!width||!height)throw new Error('Dimensi foto tidak valid.');
   const canvas=typeof OffscreenCanvas!=='undefined'
    ?new OffscreenCanvas(width,height)
    :Object.assign(document.createElement('canvas'),{width,height});
   const ctx=canvas.getContext('2d');
   if(!ctx)throw new Error('Canvas gambar tidak tersedia.');
   ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,width,height);ctx.drawImage(bitmap,0,0,width,height);
   let jpeg;
   if(typeof canvas.convertToBlob==='function')jpeg=await canvas.convertToBlob({type:'image/jpeg',quality:0.92});
   else jpeg=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Konversi foto ke JPG gagal.')),'image/jpeg',0.92));
   const out=new Uint8Array(await jpeg.arrayBuffer());
   if(!isJpegBytes(out))throw new Error('Hasil konversi tidak menghasilkan JPEG yang valid.');
   return jpeg;
  }finally{try{bitmap.close?.()}catch(_){}}
 }

 async function preparePhotoForJpgExport(blob,date=new Date()){
  const jpeg=await normalizePhotoToJpeg(blob);
  const stamped=await stampExif(jpeg,date);
  const bytes=new Uint8Array(await stamped.slice(0,4).arrayBuffer());
  if(bytes[0]!==0xFF||bytes[1]!==0xD8)throw new Error('Hasil foto tidak valid sebagai JPG.');
  return stamped;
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
 window.v95PreparePhotoForJpgExport=preparePhotoForJpgExport;
 window.v95PreparePhotoPreviewBlob=preparePhotoPreviewBlob;
 window.v95PreparePhotoPreviewDataUrl=preparePhotoPreviewDataUrl;
 window.v95NormalizePhotoJpgName=jpgName;

 // Upload pipeline: all STORE / VISIT / IDENTITY uploads use this compressor.
 if(typeof window.v95CompressImage==='function'&&!window.v95CompressImage.__a35Exif){
  const original=window.v95CompressImage;
  const wrapped=async function(file,...args){
   const compressed=await original.call(this,file,...args);
   const jpeg=await normalizePhotoToJpeg(compressed);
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