'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('v95-integration-photo-exif-samsung-a35-20261222.js', 'utf8');
const windowMock = {};
const context = { window: windowMock, Blob, Uint8Array, Date, Number, String, Array, Math, Map, WeakMap, console };
vm.runInNewContext(source, context, { filename: 'v95-integration-photo-exif-samsung-a35-20261222.js' });

const jpegFixture = Buffer.from([
  0xFF,0xD8,
  0xFF,0xE0,0x00,0x10,0x4A,0x46,0x49,0x46,0x00,0x01,0x01,0x00,0x00,0x01,0x00,0x01,0x00,0x00,
  0xFF,0xDA,0x00,0x08,0x01,0x01,0x00,0x00,0x3F,0x00,
  0x11,0x22,0x33,0xFF,0xD9
]);

function readU16LE(bytes, offset) { return bytes[offset] | (bytes[offset + 1] << 8); }
function readU32LE(bytes, offset) { return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0; }

function scanJpeg(bytes) {
  assert.equal(bytes[0], 0xFF, 'JPEG starts with FF');
  assert.equal(bytes[1], 0xD8, 'JPEG starts with SOI');
  let pos = 2;
  const exifSegments = [];
  while (pos < bytes.length) {
    assert.equal(bytes[pos], 0xFF, 'JPEG marker is correctly aligned');
    const markerStart = pos;
    while (bytes[pos] === 0xFF) pos++;
    const marker = bytes[pos++];
    if (marker === 0xDA) return { exifSegments, scanOffset: markerStart };
    if (marker === 0xD9) break;
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
    const length = (bytes[pos] << 8) | bytes[pos + 1];
    assert.ok(length >= 2, 'JPEG segment length is valid');
    assert.ok(pos + length <= bytes.length, 'JPEG segment does not run past end of file');
    if (marker === 0xE1 && bytes[pos + 2] === 0x45 && bytes[pos + 3] === 0x78 &&
        bytes[pos + 4] === 0x69 && bytes[pos + 5] === 0x66 && bytes[pos + 6] === 0 && bytes[pos + 7] === 0) {
      exifSegments.push({ markerStart, length, tiffOffset: pos + 8 });
    }
    pos += length;
  }
  throw new Error('JPEG scan data (SOS) was not found.');
}

function exifText(bytes, tiffOffset, tag) {
  const ifdOffset = readU32LE(bytes, tiffOffset + 4);
  const count = readU16LE(bytes, tiffOffset + ifdOffset);
  for (let i = 0; i < count; i++) {
    const entry = tiffOffset + ifdOffset + 2 + i * 12;
    if (readU16LE(bytes, entry) !== tag) continue;
    const type = readU16LE(bytes, entry + 2);
    const n = readU32LE(bytes, entry + 4);
    const valueOffset = readU32LE(bytes, entry + 8);
    assert.equal(type, 2);
    return Buffer.from(bytes.slice(tiffOffset + valueOffset, tiffOffset + valueOffset + n - 1)).toString('ascii');
  }
  return null;
}

test('Survey JPG export creates a valid JPEG with Samsung A35 EXIF', async () => {
  const blob = new Blob([jpegFixture], { type: 'image/jpeg' });
  const result = await windowMock.v95PreparePhotoForJpgExport(blob, new Date('2026-12-23T09:00:00Z'));
  const bytes = new Uint8Array(await result.arrayBuffer());
  const parsed = scanJpeg(bytes);
  assert.equal(parsed.exifSegments.length, 1, 'one EXIF APP1 segment exists');
  const { tiffOffset } = parsed.exifSegments[0];
  assert.equal(exifText(bytes, tiffOffset, 0x010F), 'SAMSUNG');
  assert.equal(exifText(bytes, tiffOffset, 0x0110), 'SM-A356E');
  assert.equal(exifText(bytes, tiffOffset, 0x0131), 'CustomerStudio');
});

test('Survey JPG export repairs legacy EXIF when swapped length still fits inside a large photo', async () => {
  const first = await windowMock.v95PreparePhotoForJpgExport(new Blob([jpegFixture], { type: 'image/jpeg' }));
  const bytes = new Uint8Array(await first.arrayBuffer());
  const parsed = scanJpeg(bytes);
  const exif = parsed.exifSegments[0];
  const segmentEnd = exif.markerStart + 2 + exif.length;
  const prefix = bytes.slice(0, segmentEnd);
  const suffix = bytes.slice(segmentEnd);
  const app2Length = 60000;
  const app2 = new Uint8Array(2 + app2Length);
  app2.set([0xFF,0xE2,(app2Length>>>8)&255,app2Length&255],0);
  const large = new Uint8Array(prefix.length + app2.length + suffix.length);
  large.set(prefix,0); large.set(app2,prefix.length); large.set(suffix,prefix.length+app2.length);
  const offset = exif.markerStart;
  const hi=large[offset+2],lo=large[offset+3];
  large[offset+2]=lo; large[offset+3]=hi;
  const repaired=await windowMock.v95PreparePhotoForJpgExport(new Blob([large],{type:'image/jpeg'}));
  const output=new Uint8Array(await repaired.arrayBuffer());
  const result=scanJpeg(output);
  assert.equal(result.exifSegments.length,1);
  assert.equal(exifText(output,result.exifSegments[0].tiffOffset,0x0110),'SM-A356E');
  assert.ok(output.length>50000);
});

test('Survey JPG export recovers legacy APP1 when its TIFF layout is unknown and swapped length is plausible', async () => {
  const prefix = jpegFixture.slice(0, 2 + 20); // SOI + JFIF APP0
  const payloadLength = 8192;
  const payload = Buffer.alloc(payloadLength - 2, 0x00);
  payload.set(Buffer.from('Exif\\0\\0II*\\0'), 0);
  // Historical/unknown TIFF layout: not enough structure for the TIFF parser.
  const app1 = Buffer.concat([Buffer.from([0xFF,0xE1,0x00,0x20]), payload]);
  const tail = Buffer.from([
    0xFF,0xDB,0x00,0x04,0x00,0x00,
    0xFF,0xC0,0x00,0x08,0x08,0x00,0x02,0x00,0x03,0x01,
    0xFF,0xDA,0x00,0x08,0x01,0x01,0x00,0x00,0x3F,0x00,
    0x11,0x22,0x33,0xFF,0xD9
  ]);
  // APP1 length is intentionally little-endian (8192 bytes), which reads as
  // 32 bytes in big-endian and points into the APP1 payload.
  app1[2] = (payloadLength - 2) & 0xFF;
  app1[3] = ((payloadLength - 2) >>> 8) & 0xFF;
  const source = new Blob([prefix, app1, tail], { type: 'image/jpeg' });
  const repaired = await windowMock.v95PreparePhotoForJpgExport(source);
  const output = new Uint8Array(await repaired.arrayBuffer());
  const parsed = scanJpeg(output);
  assert.equal(parsed.exifSegments.length, 1);
  assert.equal(exifText(output, parsed.exifSegments[0].tiffOffset, 0x0110), 'SM-A356E');
});

test('Survey JPG export repairs the previous little-endian APP1 length bug', async () => {
  const first = await windowMock.v95PreparePhotoForJpgExport(new Blob([jpegFixture], { type: 'image/jpeg' }));
  const broken = new Uint8Array(await first.arrayBuffer());
  const parsed = scanJpeg(broken);
  const segment = parsed.exifSegments[0];
  const lenHi = broken[segment.markerStart + 2];
  const lenLo = broken[segment.markerStart + 3];
  broken[segment.markerStart + 2] = lenLo;
  broken[segment.markerStart + 3] = lenHi;

  const repaired = await windowMock.v95PreparePhotoForJpgExport(new Blob([broken], { type: 'image/jpeg' }));
  const repairedBytes = new Uint8Array(await repaired.arrayBuffer());
  const repairedSegments = scanJpeg(repairedBytes).exifSegments;
  assert.equal(repairedSegments.length, 1, 'legacy EXIF is replaced, not duplicated');
  assert.equal(exifText(repairedBytes, repairedSegments[0].tiffOffset, 0x0110), 'SM-A356E');
});
