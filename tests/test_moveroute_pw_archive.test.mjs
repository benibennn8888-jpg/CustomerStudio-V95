'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const pw=require('../v95-integration-moveroute-pw-archive-20261228.js');

test('same-division cover is treated as PW even when the saved row was previously CR',()=>{
  const record={detail:{proses:'CR',same_division_cover:true},row:Array(39).fill('')};
  assert.equal(pw.isPWRecord(record),true);
  pw.ensurePWProcess(record);
  assert.equal(record.detail.proses,'PW');
  assert.equal(record.row[25],'PW');
});

test('ordinary CR and PR records are not treated as PW archive entries',()=>{
  assert.equal(pw.isPWRecord({detail:{proses:'CR',same_division_cover:false}}),false);
  assert.equal(pw.isPWRecord({detail:{proses:'PR',same_division_cover:false}}),false);
  assert.equal(pw.isPWRecord({detail:{proses:'PW'}}),true);
});

test('PW archive snapshot stores requested area and ASIS/TOBE fields while keeping reason blank',()=>{
  const record={row:Array(39).fill(''),detail:{
    code:'22003522',name:'MBOK CUMLI',proses:'CR',same_division_cover:true,
    asis_da:'221218',asis_route:'1',asis_week:'1-3',
    target_da:'221211',target_route:'3',target_week:'2-4'
  }};
  const archive=pw.createPWArchiveSnapshot(record,{
    customer_label:'22003522-MBOK CUMLI',kecamatan:'BANYUMAS',kelurahan:'KARANGSARI'
  },'2026-12-28','2026-12-28T03:00:00.000Z');
  assert.equal(record.detail.proses,'PW');
  assert.equal(archive.archived,true);
  assert.equal(archive.process_date,'2026-12-28');
  assert.equal(archive.customer_code,'22003522');
  assert.equal(archive.customer_name,'MBOK CUMLI');
  assert.equal(archive.kecamatan,'BANYUMAS');
  assert.equal(archive.kelurahan,'KARANGSARI');
  assert.equal(archive.da_asis,'221218');
  assert.equal(archive.rute_asis,'1');
  assert.equal(archive.pekan_asis,'1-3');
  assert.equal(archive.da_tobe,'221211');
  assert.equal(archive.rute_tobe,'3');
  assert.equal(archive.pekan_tobe,'2-4');
  assert.equal(archive.reason,'');
});

test('archive Excel rows contain date, customer, region, both assignments, and manual PW reason',()=>{
  const rows=pw.buildPWArchiveExcelRows([{
    process_date:'2026-12-28',
    archive:{
      process_date:'2026-12-28',customer_code:'22003522',customer_name:'MBOK CUMLI',
      kecamatan:'BANYUMAS',kelurahan:'KARANGSARI',da_asis:'221218',rute_asis:'1',
      pekan_asis:'1-3',da_tobe:'221211',rute_tobe:'3',pekan_tobe:'2-4',
      reason:'Sudah digarap DA satu divisi'
    }
  }]);
  assert.deepEqual(rows[0],[
    'Tanggal Proses','Kode Customer','Nama Customer','Kecamatan','Kelurahan',
    'DA Asis','Rute Asis','Pekan Asis','DA Tobe','Rute Tobe','Pekan Tobe','Alasan PW'
  ]);
  assert.deepEqual(rows[1],[
    '2026-12-28','22003522','MBOK CUMLI','BANYUMAS','KARANGSARI',
    '221218','1','1-3','221211','3','2-4','Sudah digarap DA satu divisi'
  ]);
});
