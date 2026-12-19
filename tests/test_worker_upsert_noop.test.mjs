import test from "node:test";
import assert from "node:assert/strict";
import { buildMoveRouteHistoryDatesQuery, buildSurveyHistoryDatesQuery, buildUpsertConflictClause, buildBulkUpsertSql, buildHyperdriveAnalyticsQuery, summarizeHyperdriveAnalytics, nextCustomerPhotoId, isCustomerPhotoPrimaryKeyCollision, nextCustomerSurveyEntryId, isCustomerSurveyEntryPrimaryKeyCollision, reserveNextCustomerSurveyEntryId } from "../worker/src/index.js";
import fs from "node:fs";

test("survey ID allocator advances beyond imported maximum IDs without numeric precision loss", () => {
  assert.equal(nextCustomerSurveyEntryId("0"), "1");
  assert.equal(nextCustomerSurveyEntryId("9007199254740993"), "9007199254740994");
  assert.throws(() => nextCustomerSurveyEntryId("not-a-number"), /ID survey tidak valid/);
});

test("survey primary-key collision detector only matches the survey table primary key", () => {
  assert.equal(isCustomerSurveyEntryPrimaryKeyCollision({ constraint: "customer_survey_entries_pkey" }), true);
  assert.equal(isCustomerSurveyEntryPrimaryKeyCollision(new Error('duplicate key violates "customer_survey_entries_pkey"')), true);
  assert.equal(isCustomerSurveyEntryPrimaryKeyCollision(new Error("other_unique_key")), false);
});

test("survey ID reservation uses MAX(id)+1 when the table has no attached serial sequence", async () => {
  const calls = [];
  const ctx = { db: { execute: async query => {
    calls.push(query);
    if (query.sql.includes("MAX(id)")) return { rows: [{ max_id: "170000" }] };
    if (query.sql.includes("pg_get_serial_sequence")) return { rows: [{ sequence_name: null }] };
    throw new Error("Unexpected SQL: " + query.sql);
  }}};
  assert.equal(await reserveNextCustomerSurveyEntryId(ctx), "170001");
  assert.equal(calls.length, 2);
});

test("survey ID reservation realigns a stale serial sequence before requesting nextval", async () => {
  const calls = [];
  const ctx = { db: { execute: async query => {
    calls.push(query);
    if (query.sql.includes("MAX(id)")) return { rows: [{ max_id: "170000" }] };
    if (query.sql.includes("pg_get_serial_sequence")) return { rows: [{ sequence_name: "public.customer_survey_entries_id_seq" }] };
    if (query.sql.includes("setval")) return { rows: [{ aligned: true }] };
    if (query.sql.includes("nextval")) return { rows: [{ next_id: "170001" }] };
    throw new Error("Unexpected SQL: " + query.sql);
  }}};
  assert.equal(await reserveNextCustomerSurveyEntryId(ctx), "170001");
  assert.ok(calls.some(query => query.sql.includes("setval")));
  assert.ok(calls.some(query => query.sql.includes("nextval")));
});

test("upsert with no mutable fields remains DO NOTHING", () => {
  assert.equal(buildUpsertConflictClause("assignments", []), " DO NOTHING");
});

test("upsert updates only when at least one mutable value differs", () => {
  const sql = buildUpsertConflictClause("assignments", ["customer_label", "hp"]);
  assert.equal(
    sql,
    ' DO UPDATE SET "customer_label"=excluded."customer_label","hp"=excluded."hp" WHERE "assignments"."owner_id"=excluded."owner_id" AND ("assignments"."customer_label" IS DISTINCT FROM excluded."customer_label" OR "assignments"."hp" IS DISTINCT FROM excluded."hp")'
  );
});

test("upsert change predicate keeps tenant guard and compares every mutable column", () => {
  const sql = buildUpsertConflictClause("customer_survey_entries", ["store_category", "updated_at"]);
  assert.match(sql, /"customer_survey_entries"\."owner_id"=excluded\."owner_id"/);
  assert.match(sql, /"store_category" IS DISTINCT FROM excluded\."store_category"/);
  assert.match(sql, /"updated_at" IS DISTINCT FROM excluded\."updated_at"/);
});

test("Move Route upsert cannot overwrite a different date or customer on an ID collision", () => {
  const sql = buildUpsertConflictClause("move_route_history", ["result_json", "created_at"]);
  assert.match(sql, /"move_route_history"\."owner_id"=excluded\."owner_id"/);
  assert.match(sql, /"move_route_history"\."process_date"=excluded\."process_date"/);
  assert.match(sql, /"move_route_history"\."customer_code"=excluded\."customer_code"/);
  assert.match(sql, /"result_json" IS DISTINCT FROM excluded\."result_json"/);
});

test("Move Route date summary is tenant-scoped and returns only grouped date metadata", async () => {
  const query = buildMoveRouteHistoryDatesQuery("owner-123");
  assert.equal(query.args.length, 1);
  assert.equal(query.args[0], "owner-123");
  assert.match(query.sql, /SELECT process_date, COUNT\(\*\) AS total, MAX\(created_at\) AS last_run/);
  assert.match(query.sql, /WHERE owner_id=\?/);
  assert.match(query.sql, /GROUP BY process_date ORDER BY process_date DESC LIMIT 1000/);
  assert.equal(/result_json|customer_code|target_da/.test(query.sql), false);
});

test("Move Route date summary rejects an empty tenant id", () => {
  assert.throws(() => buildMoveRouteHistoryDatesQuery(""), /owner_id diperlukan/);
});

test("Survey Langganan date summary unions imported history and Input Survey dates once per customer", () => {
  const query = buildSurveyHistoryDatesQuery("owner-survey-1");
  assert.deepEqual(query.args, ["owner-survey-1","owner-survey-1"]);
  assert.match(query.sql, /SELECT survey_date, COUNT\(\*\) AS total FROM \(/);
  assert.match(query.sql, /FROM customer_survey_history WHERE owner_id=\?/);
  assert.match(query.sql, /UNION SELECT customer_code,survey_date FROM customer_survey_entries WHERE owner_id=\?/);
  assert.match(query.sql, /GROUP BY survey_date ORDER BY survey_date DESC LIMIT 1000/);
  assert.equal(/file_name|drive_file_id|notes/.test(query.sql), false);
});

test("Survey Langganan date summary rejects an empty tenant id", () => {
  assert.throws(() => buildSurveyHistoryDatesQuery(""), /owner_id diperlukan/);
});


test("Customer photo IDs are allocated above the current table maximum, including large numeric IDs", () => {
  assert.equal(nextCustomerPhotoId(0), "1");
  assert.equal(nextCustomerPhotoId("1"), "2");
  assert.equal(nextCustomerPhotoId("2147483650"), "2147483651");
  assert.equal(nextCustomerPhotoId("9007199254740991"), "9007199254740992");
  assert.throws(() => nextCustomerPhotoId("not-an-id"), /maksimum ID foto tidak valid/);
});

test("Only the customer_photos primary-key collision is treated as an ID allocation retry", () => {
  assert.equal(isCustomerPhotoPrimaryKeyCollision({constraint:"customer_photos_pkey"}), true);
  assert.equal(isCustomerPhotoPrimaryKeyCollision({message:'duplicate key value violates unique constraint "customer_photos_pkey"'}), true);
  assert.equal(isCustomerPhotoPrimaryKeyCollision({constraint:"customer_photos_drive_file_id_key",message:"duplicate"}), false);
  assert.equal(isCustomerPhotoPrimaryKeyCollision(new Error("permission denied")), false);
});

test("Customer photo inserts are idempotent by Drive file ID and retry a concurrent primary-key collision", () => {
  const worker = fs.readFileSync("worker/src/index.js", "utf8");
  assert.match(worker, /SELECT \* FROM customer_photos WHERE drive_file_id=\? LIMIT 1/);
  assert.match(worker, /SELECT COALESCE\(MAX\(id\),0\) AS max_id FROM customer_photos/);
  assert.match(worker, /const allocateCustomerPhotoId = table === "customer_photos" && mode === "insert"/);
  assert.match(worker, /if \(!isCustomerPhotoPrimaryKeyCollision\(error\) \|\| attempt >= 4\) throw error/);
  assert.match(worker, /row\.id = await reserveNextCustomerPhotoId\(ctx\)/);
  assert.match(worker, /File foto tersebut sudah terdaftar pada akun lain/);
});

test("Customer photo ID reservation repairs stale serial/identity sequence and takes next sequence value", async () => {
  const { reserveNextCustomerPhotoId } = await import("../worker/src/index.js");
  const calls=[];
  const ctx={db:{execute:async input=>{
    calls.push(input);
    if(String(input.sql).includes("COALESCE(MAX(id)"))return {rows:[{max_id:"800"}]};
    if(String(input.sql).includes("pg_get_serial_sequence"))return {rows:[{sequence_name:"public.customer_photos_id_seq"}]};
    if(String(input.sql).includes("setval"))return {rows:[{aligned:800}]};
    if(String(input.sql).includes("nextval"))return {rows:[{next_id:"801"}]};
    throw new Error("Unexpected SQL: "+input.sql);
  }}};
  assert.equal(await reserveNextCustomerPhotoId(ctx),"801");
  assert.match(calls[1].sql,/pg_get_serial_sequence\('customer_photos','id'\)/);
  assert.match(calls[2].sql,/setval\(\?::regclass, \?::bigint, true\)/);
  assert.deepEqual(calls[2].args,["public.customer_photos_id_seq","800"]);
  assert.match(calls[3].sql,/nextval\(\?::regclass\)/);
});

test("Customer photo ID reservation falls back to MAX plus one when no serial sequence is attached", async () => {
  const { reserveNextCustomerPhotoId } = await import("../worker/src/index.js");
  let call=0;
  const ctx={db:{execute:async input=>{
    call++;
    if(String(input.sql).includes("COALESCE(MAX(id)"))return {rows:[{max_id:"2147483650"}]};
    if(String(input.sql).includes("pg_get_serial_sequence"))return {rows:[{sequence_name:null}]};
    throw new Error("Unexpected SQL: "+input.sql);
  }}};
  assert.equal(await reserveNextCustomerPhotoId(ctx),"2147483651");
  assert.equal(call,2);
});

test("Customer photo inserts use a transaction-scoped advisory lock and savepoint retries", () => {
  const worker=fs.readFileSync("worker/src/index.js","utf8");
  const start=worker.indexOf('if (allocateCustomerPhotoId) {',worker.indexOf('let result;'));
  const end=worker.indexOf('} else {\n      result = await ctx.db.execute({sql:sql,args:values});',start);
  const block=worker.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.match(block,/await ctx\.db\.execute\("BEGIN"\)/);
  assert.match(block,/pg_advisory_xact_lock\(\?::bigint\)/);
  assert.match(block,/await reserveNextCustomerPhotoId\(ctx\)/);
  assert.match(block,/SAVEPOINT customer_photo_insert_attempt/);
  assert.match(block,/ROLLBACK TO SAVEPOINT customer_photo_insert_attempt/);
  assert.match(block,/await ctx\.db\.execute\("COMMIT"\)/);
  assert.match(block,/await ctx\.db\.execute\("ROLLBACK"\)/);
  assert.doesNotMatch(block,/pg_advisory_lock\(/);
  assert.doesNotMatch(block,/pg_advisory_unlock\(/);
});

test("Customer photo transaction takes the Drive-file idempotency check under the same lock", () => {
  const worker=fs.readFileSync("worker/src/index.js","utf8");
  const start=worker.indexOf('if (allocateCustomerPhotoId) {',worker.indexOf('let result;'));
  const end=worker.indexOf('} else {\n      result = await ctx.db.execute({sql:sql,args:values});',start);
  const block=worker.slice(start,end);
  assert.ok(block.indexOf('pg_advisory_xact_lock') < block.indexOf('SELECT * FROM customer_photos WHERE drive_file_id=?'));
  assert.ok(block.indexOf('SELECT * FROM customer_photos WHERE drive_file_id=?') < block.indexOf('reserveNextCustomerPhotoId(ctx)'));
  assert.ok(block.indexOf('SAVEPOINT customer_photo_insert_attempt') < block.indexOf('ctx.db.execute({sql:sql,args:values})'));
});


test("bulk master upsert builds one parameterized multi-row SQL statement", () => {
  const sql = buildBulkUpsertSql(
    "assignments",
    ["assignment_id","customer_code","hp","owner_id"],
    ["assignment_id"],
    3
  );
  assert.match(sql,/INSERT INTO "assignments" \("assignment_id","customer_code","hp","owner_id"\) VALUES \(\?,\?,\?,\?\),\(\?,\?,\?,\?\),\(\?,\?,\?,\?\)/);
  assert.match(sql,/ON CONFLICT\("assignment_id"\) DO UPDATE SET/);
  assert.match(sql,/"assignments"\."owner_id"=excluded\."owner_id"/);
  assert.match(sql,/"hp" IS DISTINCT FROM excluded\."hp"/);
  assert.match(sql,/RETURNING \*$/);
  assert.equal((sql.match(/\?/g)||[]).length,12);
});

test("bulk master upsert preserves no-op behavior and rejects invalid batch shape", () => {
  const sql = buildBulkUpsertSql("customers",["customer_code","owner_id"],["customer_code"],2);
  assert.match(sql,/ON CONFLICT\("customer_code"\) DO NOTHING RETURNING \*$/);
  assert.throws(() => buildBulkUpsertSql("assignments",["assignment_id","owner_id"],["wrong_key"],2),/Kolom bulk upsert tidak valid/);
  assert.throws(() => buildBulkUpsertSql("assignments",["assignment_id","owner_id"],["assignment_id"],101),/Parameter bulk upsert tidak valid/);
});

test("Worker takes the bulk SQL path only for homogeneous multi-row master upserts", () => {
  const worker = fs.readFileSync("worker/src/index.js","utf8");
  assert.match(worker,/table === "customers" \|\| table === "assignments"/);
  assert.match(worker,/const sql = buildBulkUpsertSql\(table,keys,conflictCols,normalizedRows\.length\)/);
  assert.match(worker,/const returnedKeys = new Set\(\(result\.rows \|\| \[\]\)\.map\(row => String\(row\[pk\]\)\)\)/);
  assert.match(worker,/await recordChanges\(ctx,table,changedKeys\);\s+return out;/);
});


test("Hyperdrive analytics GraphQL query is scoped to account, config, and UTC window", () => {
  const query = buildHyperdriveAnalyticsQuery(
    "0123456789abcdef0123456789abcdef",
    "f23ed0a2245c4ca0bbd3b076b5c8d290",
    "2026-12-18T00:00:00.000Z",
    "2026-12-18T05:30:00.000Z"
  );
  assert.match(query,/accounts\(filter: \{ accountTag: "0123456789abcdef0123456789abcdef" \}\)/);
  assert.match(query,/configId: "f23ed0a2245c4ca0bbd3b076b5c8d290"/);
  assert.match(query,/datetime_geq: "2026-12-18T00:00:00\.000Z"/);
  assert.match(query,/hyperdriveQueriesAdaptiveGroups/);
  assert.match(query,/hyperdrivePoolSizesAdaptiveGroups/);
  assert.match(query,/avg \{ queryLatency connectionLatency \}/);
  assert.match(query,/avg \{ currentPoolSize availablePoolSlots waitingClients \}/);
  assert.match(query,/max \{ maxPoolSize currentPoolSize waitingClients \}/);
  assert.throws(() => buildHyperdriveAnalyticsQuery("", "config", "start", "end"),/wajib diisi/);
});

test("Hyperdrive analytics summary aggregates query counts, cache statuses, latencies, and pool stats", () => {
  const summary = summarizeHyperdriveAnalytics({
    queryEvents:[
      {count:40,dimensions:{cacheStatus:"hit",eventStatus:"complete"}},
      {count:50,dimensions:{cacheStatus:"miss",eventStatus:"complete"}},
      {count:5,dimensions:{cacheStatus:"disabled",eventStatus:"error"}}
    ],
    queryLatencies:[
      {count:40,avg:{queryLatency:10,connectionLatency:2}},
      {count:60,avg:{queryLatency:20,connectionLatency:4}}
    ],
    poolMetrics:[
      {avg:{currentPoolSize:5,availablePoolSlots:10,waitingClients:0},max:{maxPoolSize:20,currentPoolSize:8,waitingClients:1},dimensions:{coloCode:"CGK"}},
      {avg:{currentPoolSize:9,availablePoolSlots:4,waitingClients:2},max:{maxPoolSize:10,currentPoolSize:11,waitingClients:4},dimensions:{coloCode:"SIN"}}
    ]
  });
  assert.equal(summary.daily_query_count,95);
  assert.equal(summary.cache_hit,40);
  assert.equal(summary.cache_miss,50);
  assert.equal(summary.events_by_status.complete,90);
  assert.equal(summary.events_by_status.error,5);
  assert.equal(summary.avg_query_latency_ms,16);
  assert.equal(summary.avg_connection_latency_ms,3.2);
  assert.equal(summary.pool.avg_current_connections,7);
  assert.equal(summary.pool.avg_available_slots,7);
  assert.equal(summary.pool.avg_waiting_clients,1);
  assert.equal(summary.pool.max_pool_size,20);
  assert.equal(summary.pool.peak_current_connections,11);
  assert.equal(summary.pool.peak_waiting_clients,4);
  assert.equal(summary.pool.locations,2);
});

test("Monitoring endpoint calls Hyperdrive analytics and returns metrics without exposing API token", () => {
  const worker = fs.readFileSync("worker/src/index.js","utf8");
  assert.match(worker,/env\.CLOUDFLARE_ANALYTICS_API_TOKEN/);
  assert.match(worker,/env\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(worker,/env\.HYPERDRIVE_CONFIG_ID/);
  assert.match(worker,/Authorization:"Bearer "\+token/);
  assert.match(worker,/const hyperdriveUsage=await getHyperdriveAnalytics\(env\)/);
  assert.doesNotMatch(worker,/return send\(\{[^}]*CLOUDFLARE_ANALYTICS_API_TOKEN/);
});
