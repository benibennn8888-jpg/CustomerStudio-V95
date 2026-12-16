'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('v95-integration-history-recovery-20261216.js', 'utf8');

test('Survey recovery is owner-scoped to the retired Supabase source and uses safe composite upserts', () => {
  assert.match(source, /owner_id.*eq\./);
  assert.match(source, /customer_survey_history/);
  assert.match(source, /customer_survey_entries/);
  assert.match(source, /onConflict:\s*'owner_id,customer_code,survey_date'/);
  assert.match(source, /upsert\(batch/);
  assert.match(source, /v95SurveyRefreshDates\(true\)/);
});

test('Move Route recovery accepts only the known archive schema and validates dated rows', () => {
  assert.match(source, /customerstudio\.move_route_history\.archive\.v1/);
  assert.match(source, /function normalizeMoveArchiveRow/);
  assert.match(source, /validDate\(source\?\.process_date\)/);
  assert.match(source, /result_json/);
});

test('Move Route recovery creates fresh signed 32-bit ids and skips existing rows', () => {
  assert.match(source, /HISTORY_ID_MAX = 2147483647/);
  assert.match(source, /crypto\.getRandomValues/);
  assert.match(source, /historySignature/);
  assert.match(source, /known\.has\(signature\)/);
  assert.match(source, /mvSyncHistoryAcrossDevices\(\{ publishDate: date, skipAssignments: true \}\)/);
});

test('Recovery does not drop tables or issue bulk deletes and explicitly leaves assignments unchanged', () => {
  assert.doesNotMatch(source, /DROP\s+TABLE|TRUNCATE\s+TABLE/i);
  assert.doesNotMatch(source, /\.delete\(\)/);
  assert.match(source, /Data Customer \/ assignments tidak diubah/);
});
