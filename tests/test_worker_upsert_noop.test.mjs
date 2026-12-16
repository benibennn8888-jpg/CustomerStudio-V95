import test from "node:test";
import assert from "node:assert/strict";
import { buildUpsertConflictClause } from "../worker/src/index.js";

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
