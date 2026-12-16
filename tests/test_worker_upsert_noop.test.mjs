import test from "node:test";
import assert from "node:assert/strict";
import { buildMoveRouteHistoryDatesQuery, buildSurveyHistoryDatesQuery, buildUpsertConflictClause, nextCustomerPhotoId, isCustomerPhotoPrimaryKeyCollision } from "../worker/src/index.js";
import fs from "node:fs";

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
  assert.equal(nextCustomerPhotoId("10","integer",1800000000000,123), "11");
  assert.equal(nextCustomerPhotoId("10","bigint",1800000000000,123), "1800000000000000123");
  assert.equal(nextCustomerPhotoId("1800000000000000123","bigint",1800000000000,456), "1800000000000000124");
  assert.equal(nextCustomerPhotoId("1800000000000000200","bigint",1800000000000,456), "1800000000000000201");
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
  assert.match(worker, /row\.id = nextCustomerPhotoId\(latestMax\.rows\?\.\[0\]\?\.max_id\)/);
  assert.match(worker, /File foto tersebut sudah terdaftar pada akun lain/);
});
