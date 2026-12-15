import test from "node:test";
import assert from "node:assert/strict";
import { createLibsqlAdapter } from "../src/database-adapter-core.js";

test("libSQL adapter forwards execute and exposes its backend kind", async () => {
  const calls = [];
  const fake = {
    async execute(statement) {
      calls.push(statement);
      return { rows: [{ value: 1 }] };
    }
  };
  const db = createLibsqlAdapter(fake);
  assert.equal(db.kind, "libsql");
  assert.deepEqual(await db.execute("SELECT 1"), { rows: [{ value: 1 }] });
  assert.deepEqual(calls, ["SELECT 1"]);
});

test("getColumns reads PRAGMA metadata and returns column names", async () => {
  let called = "";
  const fake = {
    async execute(statement) {
      called = statement;
      return { rows: [{ name: "id" }, { name: "owner_id" }] };
    }
  };
  const db = createLibsqlAdapter(fake);
  assert.deepEqual(await db.getColumns("customers"), ["id", "owner_id"]);
  assert.equal(called, 'PRAGMA table_info("customers")');
});

test("getColumns rejects unsafe identifiers before issuing SQL", async () => {
  let calls = 0;
  const fake = { async execute() { calls++; return { rows: [] }; } };
  const db = createLibsqlAdapter(fake);
  await assert.rejects(() => db.getColumns('customers; DROP TABLE customers'));
  assert.equal(calls, 0);
});

test("batch forwards statements and mode", async () => {
  let args;
  const fake = {
    async execute() { return { rows: [] }; },
    async batch(...input) { args = input; return [{ rows: [] }]; }
  };
  const db = createLibsqlAdapter(fake);
  const statements = [{ sql: "SELECT 1", args: [] }];
  await db.batch(statements, "write");
  assert.deepEqual(args, [statements, "write"]);
});

test("libSQL adapter stores booleans as SQLite integer flags", () => {
  const db = createLibsqlAdapter({ async execute() { return { rows: [] }; } });
  assert.equal(db.boolean(true), 1);
  assert.equal(db.boolean(false), 0);
});
