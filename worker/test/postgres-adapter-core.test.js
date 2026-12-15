import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresAdapter, toPostgresPlaceholders } from "../src/postgres-adapter-core.js";

test("placeholder conversion ignores quoted strings, identifiers and comments", () => {
  const sql = "SELECT ?, '?' AS literal, \"?\" AS ident -- ? ignored\nFROM t WHERE a=? /* ? ignored */";
  assert.equal(
    toPostgresPlaceholders(sql),
    "SELECT $1, '?' AS literal, \"?\" AS ident -- ? ignored\nFROM t WHERE a=$2 /* ? ignored */"
  );
});

test("PostgreSQL execute passes converted SQL and parameters", async () => {
  let captured;
  const pool = { async query(sql, args) { captured = { sql, args }; return { rows: [{ id: 7 }], rowCount: 1 }; } };
  const db = createPostgresAdapter(pool);
  const result = await db.execute({ sql: "SELECT * FROM customers WHERE id=?", args: [7] });
  assert.deepEqual(captured, { sql: "SELECT * FROM customers WHERE id=$1", args: [7] });
  assert.deepEqual(result.rows, [{ id: 7 }]);
  assert.equal(db.kind, "postgres");
});

test("PostgreSQL getColumns queries information_schema safely", async () => {
  let captured;
  const pool = { async query(sql, args) { captured = { sql, args }; return { rows: [{ name: "id" }, { name: "owner_id" }] }; } };
  const db = createPostgresAdapter(pool);
  assert.deepEqual(await db.getColumns("customers"), ["id", "owner_id"]);
  assert.deepEqual(captured.args, ["customers"]);
  await assert.rejects(() => db.getColumns("customers; DROP TABLE customers"));
});

test("PostgreSQL batch uses one transaction on the request-scoped client", async () => {
  const calls = [];
  const client = { async query(sql, args) { calls.push([sql, args]); return { rows: [] }; } };
  const db = createPostgresAdapter(client);
  await db.batch([{ sql: "DELETE FROM t WHERE id=?", args: [1] }, { sql: "INSERT INTO t(id) VALUES(?)", args: [1] }]);
  assert.equal(calls[0][0], "BEGIN");
  assert.equal(calls[1][0], "DELETE FROM t WHERE id=$1");
  assert.equal(calls[2][0], "INSERT INTO t(id) VALUES($1)");
  assert.equal(calls.at(-1)[0], "COMMIT");
});

test("PostgreSQL adapter preserves native boolean values and does not end Hyperdrive client", async () => {
  let ended = false;
  const client = {
    async query() { return { rows: [] }; },
    async end() { ended = true; }
  };
  const db = createPostgresAdapter(client);
  assert.equal(db.boolean(true), true);
  assert.equal(db.boolean(false), false);
  await db.close();
  assert.equal(ended, false);
});

test("PostgreSQL batch rolls back after a failed statement", async () => {
  const calls = [];
  let count = 0;
  const client = {
    async query(sql) {
      calls.push(sql);
      count++;
      if (count === 2) throw new Error("simulated write failure");
      return { rows: [] };
    }
  };
  const db = createPostgresAdapter(client);
  await assert.rejects(() => db.batch([{ sql: "UPDATE t SET x=?", args: [1] }]));
  assert.deepEqual(calls, ["BEGIN", "UPDATE t SET x=$1", "ROLLBACK"]);
});
