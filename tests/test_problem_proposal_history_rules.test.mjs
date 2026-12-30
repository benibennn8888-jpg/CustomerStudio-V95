'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require=createRequire(import.meta.url);
const rules=require('../v95-problem-proposal-history-rules.js');
const active=readFileSync(new URL('../v95-integration-mymaps-lazy-open-filters-fix-20261205.js',import.meta.url),'utf8');
const problemStart=active.indexOf('/* V95 Tool Usulan Toko Bermasalah');
const problemEnd=active.indexOf('/* V95: Rekap Usulan Toko Bermasalah',problemStart);
const problemTool=problemStart>=0&&problemEnd>problemStart?active.slice(problemStart,problemEnd):'';

test('same customer and same DA is a duplicate, case and whitespace insensitive',()=>{
  const history=[{customer_code:'22469950',proposed_da_code:'221230',problem_reason:'Tidak Potensi'}];
  assert.equal(rules.findDuplicate(history,' 221230 '),history[0]);
  assert.equal(rules.findDuplicate(history,'221230'),history[0]);
});

test('same customer proposed by a different DA is allowed',()=>{
  const history=[{customer_code:'22469950',proposed_da_code:'221230',problem_reason:'Tidak Potensi'}];
  assert.equal(rules.findDuplicate(history,'221218'),null);
});

test('previous proposals are displayed by unique DA code',()=>{
  const history=[{proposed_da_code:'221230'},{proposed_da_code:'221218'},{proposed_da_code:'221230'},{proposed_da_code:''}];
  assert.deepEqual(rules.previousDaCodes(history),['221230','221218']);
});

test('a category conflict requires an explicit choice between the first report and the new report',()=>{
  const history=[{proposed_da_code:'221263',problem_reason:'Bangkrut',created_at:'2026-12-30T14:32:00.000Z'}];
  const pending=rules.prepareCustomerCategoryChoice(history,'Toko Kecewa',['221211']);
  assert.equal(pending.conflict,true);
  assert.equal(pending.requiresChoice,true);
  assert.equal(pending.firstCategory,'Bangkrut');
  assert.equal(pending.category,'');
  const first=rules.prepareCustomerCategoryChoice(history,'Toko Kecewa',['221211'],'first');
  const newest=rules.prepareCustomerCategoryChoice(history,'Toko Kecewa',['221211'],'new');
  assert.equal(first.category,'Bangkrut');
  assert.equal(newest.category,'Toko Kecewa');
});
test('a new no-potential DA changes the shared category to Tidak Potensi without asking a false category conflict',()=>{
  const history=[{proposed_da_code:'221211',problem_reason:'Tidak Potensi Satu Divisi',created_at:'2026-12-30T14:00:00.000Z'}];
  const decision=rules.prepareCustomerCategoryChoice(history,'Tidak Potensi Satu Divisi',['221219']);
  assert.equal(decision.conflict,false);
  assert.equal(decision.requiresChoice,false);
  assert.equal(decision.category,'Tidak Potensi');
  assert.equal(decision.daCount,2);
});
test('a user can choose the first or new category when a no-potential history conflicts with another reason',()=>{
  const history=[{proposed_da_code:'221211',problem_reason:'Tidak Potensi Satu Divisi',created_at:'2026-12-30T14:00:00.000Z'}];
  const first=rules.prepareCustomerCategoryChoice(history,'Bangkrut',['221219'],'first');
  const newest=rules.prepareCustomerCategoryChoice(history,'Bangkrut',['221219'],'new');
  assert.equal(first.category,'Tidak Potensi');
  assert.equal(newest.category,'Bangkrut');
});
test('same DA does not increase the number of unique DA for no-potential classification',()=>{
  const history=[{proposed_da_code:'221211',problem_reason:'Tidak Potensi Satu Divisi',created_at:'2026-12-30T14:00:00.000Z'}];
  const decision=rules.prepareCustomerCategoryChoice(history,'Tidak Potensi',['221211']);
  assert.equal(decision.category,'Tidak Potensi Satu Divisi');
  assert.equal(decision.daCount,1);
});
test('a customer absent from local master can be represented from existing cloud proposal history',()=>{
  const row=rules.syntheticCustomer('22469950',[{
    customer_code:'22469950',customer_label:'22469950-TOKO CONTOH',proposed_da_code:'221230'
  }]);
  assert.equal(row.customer_code,'22469950');
  assert.equal(row.customer_label,'22469950-TOKO CONTOH');
  assert.equal(row.status_customer,'Pernah diusulkan');
});

test('active tool searches cloud proposal history when an exact 8-digit customer code is entered',()=>{
  assert.match(active,/async function searchCustomers\(query\)/);
  assert.match(active,/fetchProposalHistory\(q\)/);
  assert.match(active,/historyRules\.syntheticCustomer\(q,history\)/);
});

test('previous proposal history is rendered with DA and problem reason',()=>{
  assert.match(active,/Riwayat usulan customer/);
  assert.match(active,/record\.proposed_da_code/);
  assert.match(active,/record\.problem_reason/);
  assert.match(active,/Riwayat dan foto usulan yang tampil hanya untuk customer/);
});

test('duplicate check is performed before Drive upload and cloud insert',()=>{
  const submitStart=active.indexOf('async function submitProposal(){',active.indexOf('V95 Tool Usulan Toko Bermasalah'));
  const submitEnd=active.indexOf('function bind(){',submitStart);
  const submit=active.slice(submitStart,submitEnd);
  const guard=submit.indexOf('fetchProposalHistory(code)');
  const duplicate=submit.indexOf('historyRules.findDuplicate(latestHistory,proposedDaCode)');
  const upload=submit.indexOf('v95DriveUpload(');
  const insert=submit.indexOf(".from('customer_problem_proposals').insert(payload)");
  assert.ok(guard>=0&&duplicate>guard);
  assert.ok(upload>duplicate,'photo upload must happen after duplicate check');
  assert.ok(insert>upload,'proposal insert must happen after duplicate check and photo upload');
});

test('manual input asks the operator to choose the category for every DA row when the new category conflicts',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  for(const source of [active,standalone]){
    assert.match(source,/prepareProposalCategory\(proposalHistory,select\.value,daCode\?\[daCode\]:\[\],proposalCategoryChoice\)/);
    assert.match(source,/v95ProblemCategoryChoiceSelect/);
    assert.match(source,/categoryDecision\.requiresChoice/);
    assert.match(source,/update\(\{problem_reason:resolvedReason\}\)\.eq\('customer_code',code\)/);
    assert.doesNotMatch(source,/select\.disabled=!!decision\.locked/);
  }
});
test('manual proposal applies the selected old or new category to the existing customer rows only after insert',()=>{
  const start=active.indexOf('async function submitProposal()',active.indexOf('V95 Tool Usulan Toko Bermasalah'));
  const end=active.indexOf('function bind()',start);
  const submit=active.slice(start,end);
  const history=submit.indexOf('fetchProposalHistory(code)');
  const choice=submit.indexOf('prepareProposalCategory(latestHistory,reason,[proposedDaCode],proposalCategoryChoice)');
  const insert=submit.indexOf(".from('customer_problem_proposals').insert(payload)");
  const harmonize=submit.indexOf("update({problem_reason:resolvedReason})");
  assert.ok(history>=0&&choice>history&&insert>choice&&harmonize>insert);
});
test('Rekap displays the actual category stored on each proposal row and does not auto-harmonize',()=>{
  const rekap=readFileSync(new URL('../v95-integration-problem-proposal-rekap-20261228.js',import.meta.url),'utf8');
  assert.match(rekap,/function effectiveProblemReason\(record\)\{return String\(record&&record\.problem_reason/);
  assert.doesNotMatch(rekap,/_effective_problem_reason/);
  assert.doesNotMatch(rekap,/update\(\{problem_reason:normalizedReason\}\)\.eq\('customer_code',editing\.customer_code\)/);
  assert.match(rekap,/update\(update\)\.eq\('id',editing\.id\)/);
});
test('same DA shows Data sudah diinput while a different DA remains selectable',()=>{
  assert.match(active,/Data sudah diinput oleh DA/);
  assert.match(active,/Pengajuan oleh DA berbeda diperbolehkan/);
  assert.match(active,/v95ProblemDA'\)\?\.addEventListener\('change',updateProposalDuplicateNotice\)/);
});


test('versioned helper is loaded before the updated active Survey module and precached',()=>{
  const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const sw=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
  const helperTag='v95-problem-proposal-history-rules.js?v=20261230-customer-category-1';
  const activeTag='v95-integration-mymaps-lazy-open-filters-fix-20261205.js?v=20261230-customer-category-1';
  assert.ok(index.indexOf(helperTag)>=0&&index.indexOf(activeTag)>index.indexOf(helperTag));
  assert.match(sw,/customerstudio-v95-shell-v67/);
  assert.ok(sw.includes("'./"+helperTag+"'"));
  assert.ok(sw.includes("'./"+activeTag+"'"));
});


test('Problem Proposal module exposes search and selection APIs to the independent V3 bootstrap',()=>{
  assert.match(problemTool,/window\.CDS_V95ProblemProposalSearchV3=function\(query\)/);
  assert.match(problemTool,/window\.CDS_V95ProblemProposalSelectV3=function\(code\)/);
  assert.doesNotMatch(problemTool,/__v95ProblemSearchDelegatedV2/);
});

test('exact customer lookup can use cloud proposal history without a local SQLite cache',()=>{
  assert.match(problemTool,/const canSearchLocal=typeof db!=='undefined'&&!!db/);
  assert.match(problemTool,/const canSearchCloud=!!\(v95Client&&v95Session\)/);
  assert.match(problemTool,/if\(!v95Client\|\|!v95Session\)throw new Error/);
  assert.doesNotMatch(problemTool,/if\(!db\|\|!v95CloudReady\)\{host\.innerHTML='';info\.textContent='Database belum siap/);
});


test('V3 bootstrap always replaces stale handlers and listens for input, keyup and change',()=>{
  const bootstrap=readFileSync(new URL('../v95-problem-proposal-search-listener-v3.js',import.meta.url),'utf8');
  assert.match(bootstrap,/const previous=root\[REGISTRY_KEY\]/);
  assert.match(bootstrap,/document\.removeEventListener\('input',previous\.input,true\)/);
  assert.match(bootstrap,/document\.addEventListener\('input',onInput,true\)/);
  assert.match(bootstrap,/document\.addEventListener\('keyup',onKeyup,true\)/);
  assert.match(bootstrap,/document\.addEventListener\('change',onChange,true\)/);
  assert.match(bootstrap,/CDS_V95ProblemProposalSearchV3/);
  assert.match(bootstrap,/CDS_V95ProblemProposalSelectV3/);
});

test('updated V3 script loads after the active Problem Proposal module and is precached',()=>{
  const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const sw=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
  const active='v95-integration-mymaps-lazy-open-filters-fix-20261205.js?v=20261230-customer-category-1';
  const bootstrap='v95-problem-proposal-search-listener-v3.js?v=20261228-v3-listener-1';
  assert.ok(index.indexOf(active)>=0);
  assert.ok(index.indexOf(bootstrap)>index.indexOf(active));
  assert.match(sw,/customerstudio-v95-shell-v67/);
  assert.ok(sw.includes("'./"+active+"'"));
  assert.ok(sw.includes("'./"+bootstrap+"'"));
});


test('V3 Tool installer does not early-return merely because the legacy V2 flag exists',()=>{
  const guard=problemTool.slice(0,problemTool.indexOf('let selected='));
  assert.match(guard,/__v95ProblemProposalToolInstalledV3/);
  assert.match(guard,/typeof window\.CDS_V95ProblemProposalSearchV3==='function'/);
  assert.match(guard,/typeof window\.CDS_V95ProblemProposalSelectV3==='function'/);
  assert.doesNotMatch(guard,/if\(window\.__v95ProblemProposalToolInstalledV2\)return/);
  assert.doesNotMatch(guard,/window\.__v95ProblemProposalToolInstalledV2=true/);
});


test('legacy V2 install flag cannot prevent V3 search/select API installation',()=>{
  const guard=problemTool.slice(0,problemTool.indexOf('let selected='));
  assert.match(guard,/__v95ProblemProposalToolInstalledV3/);
  assert.match(guard,/typeof window\.CDS_V95ProblemProposalSearchV3==='function'/);
  assert.match(guard,/typeof window\.CDS_V95ProblemProposalSelectV3==='function'/);
  assert.doesNotMatch(guard,/if\(window\.__v95ProblemProposalToolInstalledV2\)return/);
  assert.doesNotMatch(guard,/window\.__v95ProblemProposalToolInstalledV2=true/);
});


test('standalone Problem Proposal installer loads after the large integration bundle and before V3 listener',()=>{
  const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const sw=readFileSync(new URL('../v95-offline-sw.js',import.meta.url),'utf8');
  const active=index.indexOf('v95-integration-mymaps-lazy-open-filters-fix-20261205.js');
  const standalone=index.indexOf('v95-problem-proposal-tool-standalone-v4.js?v=20261230-customer-category-1');
  const listener=index.indexOf('v95-problem-proposal-search-listener-v3.js');
  assert.ok(active>=0&&standalone>active&&listener>standalone);
  assert.match(sw,/customerstudio-v95-shell-v67/);
  assert.ok(sw.includes("'./v95-problem-proposal-tool-standalone-v4.js?v=20261230-customer-category-1'"));
});

test('standalone search installer reads the live CustomerStudio customers table, with cloud history as a supplement',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  assert.match(standalone,/FROM customers WHERE upper\(customer_code\)/);
  assert.match(standalone,/fetchProposalHistory\(q\)/);
  assert.match(standalone,/window\.CDS_V95ProblemProposalSearchV3=function\(query\)/);
  assert.match(standalone,/Database customer aktif CustomerStudio belum siap/);
});


test('Problem Proposal reason choices are initialized independently and used by validation',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const active=readFileSync(new URL('../v95-integration-mymaps-lazy-open-filters-fix-20261205.js',import.meta.url),'utf8');
  const options=['Tutup Permanen','Bangkrut','Alih Usaha','Toko Kecewa','Tidak Mau Update KTP','Tidak Potensi','Tidak Potensi Satu Divisi','Toko Kasus','Fiktif','Blacklist','LTT'];
  for(const value of options)assert.ok(standalone.includes(value),`missing choice: ${value}`);
  assert.match(standalone,/CDS_V95EnsureProblemReasonOptions/);
  assert.match(active,/problemReasonOptions\.includes\(reason\)/);
  assert.match(active,/CDS_V95EnsureProblemReasonOptions/);
  assert.doesNotMatch(standalone,/V95_FIELD_SURVEY_PROBLEM_OPTIONS/);
});

test('Problem Proposal recap exposes a button that closes recap then opens the existing proposal tool',()=>{
  const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const rekap=readFileSync(new URL('../v95-integration-problem-proposal-rekap-20261228.js',import.meta.url),'utf8');
  assert.match(index,/id="v95ProblemRekapNewProposal">＋ Buat Usulan Baru/);
  const clickStart=rekap.indexOf("$('v95ProblemRekapNewProposal')?.addEventListener('click'");
  assert.ok(clickStart>=0);
  const clickHandler=rekap.slice(clickStart,clickStart+900);
  assert.match(clickHandler,/data-v95-survey-utility-close/);
  assert.match(clickHandler,/data-v95-open-tool="v95ProblemProposalTool"/);
  assert.match(clickHandler,/launcher\.click\(\)/);
});


test('recap New Proposal button uses the direct tool opener after synchronously closing the recap',()=>{
  const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const active=readFileSync(new URL('../v95-integration-mymaps-lazy-open-filters-fix-20261205.js',import.meta.url),'utf8');
  const rekap=readFileSync(new URL('../v95-integration-problem-proposal-rekap-20261228.js',import.meta.url),'utf8');
  assert.match(active,/window\.CDS_V95OpenInputSurveyTool=function\(id\)/);
  const handlerStart=rekap.indexOf("$('v95ProblemRekapNewProposal')?.addEventListener('click'");
  assert.ok(handlerStart>=0);
  const handler=rekap.slice(handlerStart,handlerStart+1100);
  const closeIndex=handler.indexOf('close.click()');
  const openIndex=handler.indexOf("open('v95ProblemProposalTool')");
  assert.ok(closeIndex>=0&&openIndex>closeIndex,'recap must close before the proposal tool opens');
  assert.doesNotMatch(handler,/setTimeout\(/);
  assert.match(index,/v95-integration-mymaps-lazy-open-filters-fix-20261205\.js\?v=20261230-customer-category-1/);
});

test('direct proposal tool opener targets the existing modal and updates launcher state',()=>{
  const active=readFileSync(new URL('../v95-integration-mymaps-lazy-open-filters-fix-20261205.js',import.meta.url),'utf8');
  const start=active.indexOf('window.CDS_V95OpenInputSurveyTool=function(id)');
  const end=active.indexOf('function bind(){',start);
  const api=active.slice(start,end);
  assert.match(api,/if\(!\$\(id\)\)return false/);
  assert.match(api,/openTool\(id,null\)/);
  assert.match(api,/return true/);
});


test('switching selected customer clears the prior proposal draft and its photo preview',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const start=standalone.indexOf('function resetProposalDraft(){');
  const end=standalone.indexOf('async function loadProposalHistoryPhoto',start);
  const reset=standalone.slice(start,end);
  assert.match(reset,/v95ProblemReason/);
  assert.match(reset,/v95ProblemOtherReason/);
  assert.match(reset,/v95ProblemPhotoCamera/);
  assert.match(reset,/v95ProblemPhotoGallery/);
  assert.match(reset,/setPhoto\(null\)/);
  assert.match(standalone,/const request=\+\+selectionSequence/);
  assert.match(standalone,/resetProposalDraft\(\);/);
});

test('historical proposal photos are rendered only inside the selected customer history',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  assert.match(standalone,/record\.photo_drive_file_id/);
  assert.match(standalone,/data-customer-code=/);
  assert.match(standalone,/data-file-id=/);
  assert.match(standalone,/Foto milik customer/);
  assert.match(standalone,/v95DriveDownload\(fileId\)/);
  assert.match(standalone,/selected\.customer_code/);
});

test('Ganti Customer clears unsent photo and invalidates pending history responses',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  assert.match(standalone,/selectionSequence\+\+;selected=null;proposalHistory=\[\]/);
  assert.match(standalone,/clearHistoryPhotoPreviews\(\);resetProposalDraft\(\)/);
  assert.match(standalone,/request!==selectionSequence/);
});


test('active integration and standalone fallback both clear customer-specific proposal drafts',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const active=readFileSync(new URL('../v95-integration-mymaps-lazy-open-filters-fix-20261205.js',import.meta.url),'utf8');
  for(const source of [standalone,active]){
    assert.match(source,/function resetProposalDraft\(\)/);
    assert.match(source,/clearHistoryPhotoPreviews\(\);resetProposalDraft\(\)/);
    assert.match(source,/request!==selectionSequence/);
  }
});


test('proposal history lookup follows the customer+DA duplicate scope instead of hiding rows by owner_id',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const start=standalone.indexOf('async function fetchProposalHistory(code)');
  const end=standalone.indexOf('function ensureProposalHistoryPanel()',start);
  const fetchHistory=standalone.slice(start,end);
  assert.match(fetchHistory,/from\('customer_problem_proposals'\)/);
  assert.match(fetchHistory,/\.eq\('customer_code',customerCode\)/);
  assert.doesNotMatch(fetchHistory,/\.eq\('owner_id'/);
  assert.match(fetchHistory,/Row-level security still applies/);
});

test('unique insert conflict refreshes customer history and reports the actual conflicting DA when visible',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const start=standalone.indexOf('async function submitProposal()');
  const end=standalone.indexOf('function bind()',start);
  const submit=standalone.slice(start,end);
  const conflict=submit.indexOf('let conflictHistory=[]');
  assert.ok(conflict>=0);
  const block=submit.slice(conflict,conflict+2200);
  assert.match(block,/fetchProposalHistory\(code\)/);
  assert.match(block,/historyRules\.findDuplicate\(conflictHistory,proposedDaCode\)/);
  assert.match(block,/Riwayat sudah diperbarui; pilih DA berbeda/);
  assert.match(block,/result\.error\.constraint/);
});


test('primary-key conflicts are not misreported as customer+DA duplicates',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  const start=standalone.indexOf('async function submitProposal()');
  const end=standalone.indexOf('function bind()',start);
  const submit=standalone.slice(start,end);
  assert.match(submit,/customer_problem_proposals_pkey/);
  assert.match(submit,/Benturan PRIMARY KEY/);
  assert.match(submit,/bukan bukti bahwa customer/);
  assert.match(submit,/diagnose_customer_problem_proposals_primary_key\.sql/);
  assert.match(submit,/result\.error\.details/);
});

test('primary-key repair SQL locks the table and only resets an attached integer PK sequence',()=>{
  const sql=readFileSync(new URL('../sql/repair_customer_problem_proposals_primary_key_sequence.sql',import.meta.url),'utf8');
  assert.match(sql,/LOCK TABLE public\.customer_problem_proposals IN SHARE ROW EXCLUSIVE MODE/);
  assert.ok(sql.includes("c.contype = 'p'"));
  assert.ok(sql.includes('cardinality(v_pk_columns), 0) <> 1'));
  assert.match(sql,/pg_get_serial_sequence/);
  assert.ok(sql.includes("IF v_pk_type NOT IN ('smallint', 'integer', 'bigint')"));
  assert.match(sql,/setval\(/);
  assert.match(sql,/RAISE EXCEPTION/);
});



test('primary-key conflict is described separately from customer+DA duplication',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  assert.match(standalone,/customer_problem_proposals_pkey/);
  assert.match(standalone,/Benturan PRIMARY KEY/);
  assert.match(standalone,/bukan bukti bahwa customer/);
});


test('primary-key error directs the operator to read-only schema diagnostics before any sequence repair',()=>{
  const standalone=readFileSync(new URL('../v95-problem-proposal-tool-standalone-v4.js',import.meta.url),'utf8');
  assert.match(standalone,/diagnose_customer_problem_proposals_primary_key\.sql/);
  assert.match(standalone,/read-only/);
  assert.doesNotMatch(standalone,/Jalankan skrip sql\/repair_customer_problem_proposals_primary_key_sequence\.sql/);
});

test('primary-key diagnostic SQL only inspects schema, indexes and sequence metadata',()=>{
  const sql=readFileSync(new URL('../sql/diagnose_customer_problem_proposals_primary_key.sql',import.meta.url),'utf8');
  assert.match(sql,/information_schema\.columns/);
  assert.match(sql,/pg_constraint/);
  assert.match(sql,/pg_get_constraintdef/);
  assert.match(sql,/pg_get_serial_sequence/);
  assert.match(sql,/pg_sequences/);
  assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|setval)\b/i);
});
