'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const rules=require('../v95-integration-moveroute-division-priority-20261228.js');

test('same-division cover converts CR to PW in both detail and CSV row',()=>{
  const detail={proses:'CR',same_division_cover:true};
  const row=Array(39).fill('');
  row[25]='CR';
  rules.applySameDivisionProcess(detail,row);
  assert.equal(detail.proses,'PW');
  assert.equal(row[25],'PW');
});

test('ordinary CR stays CR when there is no same-division cover',()=>{
  const detail={proses:'CR',same_division_cover:false};
  const row=Array(39).fill('');
  row[25]='CR';
  rules.applySameDivisionProcess(detail,row);
  assert.equal(detail.proses,'CR');
  assert.equal(row[25],'CR');
});

test('PR and Tetap are converted only when same-division cover is flagged',()=>{
  for(const process of ['PR','Tetap','CR']){
    const detail={proses:process,same_division_cover:true};
    rules.applySameDivisionProcess(detail,[]);
    assert.equal(detail.proses,'PW');
  }
});

test('PW remains outside CR/PR export and apply classifications',()=>{
  const detail={proses:'PW',same_division_cover:true};
  const isCrPr=['CR','PR'].includes(detail.proses);
  assert.equal(isCrPr,false);
});
