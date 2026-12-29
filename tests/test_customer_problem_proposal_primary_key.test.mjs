'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  nextCustomerProblemProposalId,
  isCustomerProblemProposalPrimaryKeyCollision,
  reserveNextCustomerProblemProposalId
} from '../worker/src/index.js';

test('next proposal ID uses exact integer arithmetic beyond JavaScript safe integer range',()=>{
  assert.equal(nextCustomerProblemProposalId('9007199254740993'),'9007199254740994');
  assert.equal(nextCustomerProblemProposalId(null),'1');
  assert.throws(()=>nextCustomerProblemProposalId('not-an-id'),/maksimum ID usulan/);
});

test('only customer_problem_proposals primary-key violations trigger proposal ID retry',()=>{
  assert.equal(isCustomerProblemProposalPrimaryKeyCollision({constraint:'customer_problem_proposals_pkey'}),true);
  assert.equal(isCustomerProblemProposalPrimaryKeyCollision({message:'duplicate key value violates unique constraint "customer_problem_proposals_pkey"'}),true);
  assert.equal(isCustomerProblemProposalPrimaryKeyCollision({constraint:'customer_problem_proposals_customer_da_key'}),false);
});

test('proposal ID allocator falls back to MAX(id)+1 when the column has no serial sequence',async()=>{
  const calls=[];
  const ctx={db:{execute:async input=>{
    const sql=typeof input==='string'?input:input.sql;
    calls.push(sql);
    if(sql.includes('COALESCE(MAX(id),0)'))return {rows:[{max_id:'41'}]};
    if(sql.includes('pg_get_serial_sequence'))return {rows:[{sequence_name:null}]};
    throw new Error('Unexpected SQL: '+sql);
  }}};
  assert.equal(await reserveNextCustomerProblemProposalId(ctx),'42');
  assert.equal(calls.length,2);
});

test('proposal ID allocator aligns a lagging PostgreSQL sequence before reserving next ID',async()=>{
  const calls=[];
  const ctx={db:{execute:async input=>{
    const sql=typeof input==='string'?input:input.sql;
    const args=typeof input==='string'?[]:input.args||[];
    calls.push({sql,args});
    if(sql.includes('COALESCE(MAX(id),0)'))return {rows:[{max_id:'9223372036854775000'}]};
    if(sql.includes('pg_get_serial_sequence'))return {rows:[{sequence_name:'public.customer_problem_proposals_id_seq'}]};
    if(sql.includes('setval('))return {rows:[{aligned:'9223372036854775000'}]};
    if(sql.includes('nextval('))return {rows:[{next_id:'9223372036854775001'}]};
    throw new Error('Unexpected SQL: '+sql);
  }}};
  assert.equal(await reserveNextCustomerProblemProposalId(ctx),'9223372036854775001');
  assert.ok(calls.some(x=>x.sql.includes('setval(')&&x.args[1]==='9223372036854775000'));
  assert.ok(calls.some(x=>x.sql.includes('nextval(')));
});

test('problem proposal insert path allocates IDs under a transaction lock and retries only primary-key collisions',()=>{
  const source=readFileSync(new URL('../worker/src/index.js',import.meta.url),'utf8');
  assert.match(source,/const allocateCustomerProblemProposalId = table === "customer_problem_proposals" && mode === "insert"/);
  assert.match(source,/if \(allocateCustomerProblemProposalId\) \{/);
  assert.match(source,/pg_advisory_xact_lock\(\?::bigint\)[\s\S]{0,100}CUSTOMER_PROBLEM_PROPOSAL_ID_LOCK_KEY/);
  assert.match(source,/row\.id = await reserveNextCustomerProblemProposalId\(ctx\)/);
  assert.match(source,/SAVEPOINT customer_problem_proposal_insert_attempt/);
  assert.match(source,/isCustomerProblemProposalPrimaryKeyCollision\(error\)/);
  assert.match(source,/pg_get_serial_sequence\\('customer_problem_proposals','id'\\)/);
});
