import test from "node:test";
import assert from "node:assert/strict";
import { buildMoveRouteHistoryDatesQuery, buildUpsertConflictClause } from "../worker/src/index.js";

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
