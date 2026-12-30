'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require=createRequire(import.meta.url);
const rules=require('../v95-problem-proposal-whatsapp-rules.js');

test('depot prefixes normalize short DA codes like Move Route',()=>{
  assert.equal(rules.normalizeDaCode('312','PWK'),'221312');
  assert.equal(rules.normalizeDaCode('12','PWK'),'221312');
  assert.equal(rules.normalizeDaCode('12','CLC'),'221212');
  assert.equal(rules.normalizeDaCode('221313','PWK'),'221313');
  assert.equal(rules.normalizeDaCode('12',''),'');
});
test('one pasted WhatsApp block reads customer, multiple DA codes, and the Ket line',()=>{
  const parsed=rules.parse(['Pak Mohon persetujuan usulan hapus toko','Depo PWK','Da Yoga og/221312&221313','Maju mapan diarjo / 22434786','Ket. Kemampuan 50rb down','Terimakasih'].join('\n'));
  assert.equal(parsed.items.length,1);
  assert.equal(parsed.items[0].customerCode,'22434786');
  assert.equal(parsed.items[0].customerLabel,'Maju mapan diarjo');
  assert.equal(parsed.items[0].depot,'PWK');
  assert.deepEqual(parsed.items[0].daTokens,['221312','221313']);
  assert.equal(parsed.items[0].rawReason,'Kemampuan 50rb down');
});
test('caption messages preserve the parenthetical reason and capture customer code',()=>{
  const parsed=rules.parse(['Depo PWK','DA Yoga/221312','22469969 anak Lanang (hapus, toko kecewa tidak mau order lagi)','22469970 toko lain (hapus, toko tutup permanen sejak lama)'].join('\n'));
  assert.equal(parsed.items.length,2);
  assert.equal(parsed.items[0].customerCode,'22469969');
  assert.equal(parsed.items[0].rawReason,'hapus, toko kecewa tidak mau order lagi');
  assert.equal(parsed.items[1].customerCode,'22469970');
});
test('format from screenshot reads a standalone six-digit DA and a reason on a separate line',()=>{
  const parsed=rules.parse([
    '22181023 toko bintang',
    'Hapus toko (bangkrut)',
    '221263'
  ].join('\n'));
  assert.equal(parsed.items.length,1);
  assert.equal(parsed.items[0].customerCode,'22181023');
  assert.deepEqual(parsed.items[0].daTokens,['221263']);
  assert.equal(parsed.items[0].rawReason,'bangkrut');
  const classified=rules.classifyReason(parsed.items[0].rawReason,parsed.items[0].daTokens.length);
  assert.equal(classified.category,'Bangkrut');
});
test('reason written before the customer row is carried forward to that customer',()=>{
  const parsed=rules.parse([
    'Hapus toko (bangkrut)',
    '221263',
    '22181023 toko bintang'
  ].join('\n'));
  assert.equal(parsed.items.length,1);
  assert.deepEqual(parsed.items[0].daTokens,['221263']);
  assert.equal(parsed.items[0].rawReason,'bangkrut');
});
test('single-DA and multiple-DA no-potential categories depend on unique DA count',()=>{
  assert.equal(rules.classifyReason('Tidak Potensi',1).category,'Tidak Potensi Satu Divisi');
  assert.equal(rules.classifyReason('Tidak Potensi',2).category,'Tidak Potensi');
  assert.equal(rules.classifyReason('Kemampuan 50rb down',1).category,'Tidak Potensi Satu Divisi');
  assert.equal(rules.classifyReason('Kemampuan 50rb down',2).category,'Tidak Potensi');
});
test('no-potential reason details are retained or defaulted',()=>{
  assert.equal(rules.classifyReason('Tidak Potensi',1).otherReason,'Tidak mampu minimal dropsize');
  assert.equal(rules.classifyReason('Kemampuan 50rb down',1).otherReason,'Kemampuan 50rb down');
});
test('reason details retain their context after generalization',()=>{
  assert.equal(rules.classifyReason('Toko tutup permanen sejak lama',1).category,'Tutup Permanen');
  assert.equal(rules.classifyReason('Toko tutup permanen sejak lama',1).otherReason,'tutup sejak lama');
  assert.equal(rules.classifyReason('Toko kecewa tidak mau order lagi',1).category,'Toko Kecewa');
  assert.equal(rules.classifyReason('Toko kecewa tidak mau order lagi',1).otherReason,'tidak mau order lagi');
  assert.equal(rules.classifyReason('Toko tutup bangkrut',1).category,'Bangkrut');
  assert.equal(rules.classifyReason('Toko tutup bangkrut',1).otherReason,'');
});
test('DA sender name without explicit code remains available for Master Sales matching',()=>{
  const parsed=rules.parse(['DA Viska','22469969 toko contoh (toko bangkrut)'].join('\n'));
  assert.equal(parsed.items[0].daName,'Viska');
  assert.deepEqual(parsed.items[0].daTokens,[]);
});
test('duplicate entered timestamp is formatted in WIB',()=>{
  assert.equal(rules.formatWibDate('2026-12-30T14:30:00.000Z'),'30/12/2026 21:30');
});
test('already-proposed customer/DA pair is marked with the existing timestamp and skipped',()=>{
  const proposed=[
    {sale:{da_code:'221263',nama_da:'ISNA ARIS KAWATI'}},
    {sale:{da_code:'221211',nama_da:'ANTON SAPUTRO'}}
  ];
  const history=[
    {customer_code:'22181023',proposed_da_code:'221263',created_at:'2026-12-30T14:30:00.000Z'}
  ];
  const annotated=rules.annotateDaRows(proposed,history);
  assert.equal(annotated[0].isDuplicate,true);
  assert.equal(annotated[0].duplicateAt,'2026-12-30T14:30:00.000Z');
  assert.equal(annotated[1].isDuplicate,false);
  assert.deepEqual(rules.getNewDaRows(annotated,history).map(row=>row.sale.da_code),['221211']);
});
test('duplicate filtering also prevents duplicate DA rows within the same pasted text',()=>{
  const proposed=[
    {sale:{da_code:'221263'}},
    {sale:{da_code:'221263'}},
    {sale:{da_code:'221211'}}
  ];
  const fresh=rules.getNewDaRows(proposed,[]);
  assert.deepEqual(fresh.map(row=>row.sale.da_code),['221263','221211']);
});
test('WhatsApp paste input checks cloud history before save and shows the entered date for duplicates',()=>{
  const source=readFileSync(new URL('../v95-problem-proposal-whatsapp-input.js',import.meta.url),'utf8');
  assert.match(source,/async function analyze\(\)/);
  assert.match(source,/historyMap=await readHistories\(\)/);
  assert.match(source,/applyHistoryToGroups\(\)/);
  assert.match(source,/if\(!historyLoaded\)/);
  assert.match(source,/historyMap=await readHistories\(\);applyHistoryToGroups\(\);/);
  assert.match(source,/RULES\.getNewDaRows\(uniqueRows,prior\)/);
  assert.match(source,/Sudah diinput tanggal/);
  assert.equal(rules.formatWibDate('2026-12-30T14:30:00.000Z'),'30/12/2026 21:30');
  assert.match(source,/\.range\(offset,offset\+499\)/);
});
test('Paste WhatsApp requires a choice when the incoming category differs from prior customer category',()=>{
  const history=[{proposed_da_code:'221263',problem_reason:'Bangkrut',created_at:'2026-12-30T14:32:00.000Z'}];
  const pending=rules.prepareCustomerCategoryChoice(history,'Toko Kecewa',['221211']);
  assert.equal(pending.requiresChoice,true);
  assert.equal(rules.prepareCustomerCategoryChoice(history,'Toko Kecewa',['221211'],'first').category,'Bangkrut');
  assert.equal(rules.prepareCustomerCategoryChoice(history,'Toko Kecewa',['221211'],'new').category,'Toko Kecewa');
});
test('Paste WhatsApp keeps special multi-DA rule for Tidak Potensi',()=>{
  const history=[{proposed_da_code:'221211',problem_reason:'Tidak Potensi Satu Divisi',created_at:'2026-12-30T14:00:00.000Z'}];
  assert.equal(rules.prepareCustomerCategoryChoice(history,'Tidak Potensi Satu Divisi',['221219']).category,'Tidak Potensi');
  assert.equal(rules.prepareCustomerCategoryChoice(history,'Bangkrut',['221219'],'first').category,'Tidak Potensi');
  assert.equal(rules.prepareCustomerCategoryChoice(history,'Bangkrut',['221219'],'new').category,'Bangkrut');
});
test('Paste WhatsApp presents both category choices and requires a selection before saving',()=>{
  const source=readFileSync(new URL('../v95-problem-proposal-whatsapp-input.js',import.meta.url),'utf8');
  assert.match(source,/RULES\.prepareCustomerCategoryChoice\(historyMap\.get\(group\.code\)\|\|\[\],group\.incomingCategory\|\|group\.category,codes,group\.categoryChoice\)/);
  assert.match(source,/data-wa-category-choice/);
  assert.match(source,/Gunakan keterangan pertama/);
  assert.match(source,/Gunakan keterangan usulan baru/);
  assert.match(source,/unresolvedChoice=groups\.find/);
  assert.match(source,/categoryNeedsChoice/);
  assert.match(source,/update\(harmonize\)\.eq\('customer_code',group\.code\)/);
});
test('second method uses Master Sales and a single shared customer photo reference',()=>{
  const source=readFileSync(new URL('../v95-problem-proposal-whatsapp-input.js',import.meta.url),'utf8');
  assert.match(source,/Metode 2 — Paste Usulan WhatsApp/);
  assert.match(source,/SELECT da_code,nama_da,depo,area,team,divisi,urut,status_da FROM sales/);
  assert.match(source,/photo_drive_file_id:photoId/);
  assert.match(source,/satu foto untuk semua DA/);
  assert.match(source,/customer_problem_proposals/);
});
test('index and service worker load and precache second method after existing manual method',()=>{
  const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const sw=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
  const old=index.indexOf('v95-problem-proposal-tool-standalone-v4.js');
  const next=index.indexOf('v95-problem-proposal-whatsapp-rules.js');
  assert.ok(old>=0&&next>old);
  assert.match(sw,/customerstudio-v95-shell-v69/);
  assert.ok(sw.includes('v95-problem-proposal-whatsapp-rules.js'));
  assert.ok(sw.includes('v95-problem-proposal-reason-reference.js'));
  assert.ok(sw.includes('v95-problem-proposal-whatsapp-input.js'));
});
