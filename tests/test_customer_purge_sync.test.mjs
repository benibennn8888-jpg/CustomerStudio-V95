import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("customer purge endpoint is owner-scoped, transactional, and verifies cloud deletion", () => {
  const worker=fs.readFileSync("worker/src/index.js","utf8");
  const start=worker.indexOf("async function purgeCustomerData(ctx)");
  const end=worker.indexOf("async function deleteMany(ctx, table, keys)",start);
  assert.ok(start>=0&&end>start,"purge endpoint implementation exists");
  const fn=worker.slice(start,end);
  assert.match(fn,/canAccess\(ctx\.profile,table\)/);
  assert.match(fn,/WHERE owner_id=\?/);
  assert.match(fn,/INSERT INTO v95_sync_changes/);
  assert.match(fn,/customer_data_purge/);
  assert.match(fn,/INSERT INTO v95_change_log/);
  assert.match(fn,/DELETE FROM assignments WHERE owner_id=\?/);
  assert.match(fn,/DELETE FROM customers WHERE owner_id=\?/);
  assert.match(fn,/if\(remaining!==0\)throw new Error/);
  assert.match(fn,/await ctx\.db\.execute\("COMMIT"\)/);
  assert.match(worker,/path === "\/v1\/data\/customer-data\/purge"/);
});

test("one purge marker clears remote device caches without per-row tombstone fanout", () => {
  const bridge=fs.readFileSync("v95-integration.js","utf8");
  const start=bridge.indexOf("async function v95PullCloudChanges(afterId=null)");
  const end=bridge.indexOf("const V95_MODULE_BACKFILL_TABLES",start);
  assert.ok(start>=0&&end>start,"delta sync function exists");
  const fn=bridge.slice(start,end);
  assert.match(fn,/table==='customer_data_purge'/);
  assert.match(fn,/db\.run\('DELETE FROM assignments'\)/);
  assert.match(fn,/db\.run\('DELETE FROM customers'\)/);
  assert.match(fn,/DELETE FROM _v95_change_queue WHERE table_name IN/);
  assert.match(fn,/event\.id<customerDataPurgeSyncId/);
});

test("UI refuses local-only deletion and can purge cloud even when local cache is empty", () => {
  const html=fs.readFileSync("index.html","utf8");
  const refresh=html.slice(html.indexOf("function customerClearRefresh()"),html.indexOf("async function customerClearSelectedDepots()"));
  const action=html.slice(html.indexOf("async function customerClearAll()"),html.indexOf("function customerClearBind()"));
  assert.match(refresh,/allBtn\.disabled=cloudState!=='online'/);
  assert.match(action,/window\.v95PurgeCustomerDataCloud\(\)/);
  assert.match(action,/if\(window\.CDS_V95_TURSO_STATUS!=='online'\)/);
  assert.doesNotMatch(action,/if\(!c&&!a\)/);
  assert.ok(action.indexOf("v95PurgeCustomerDataCloud()")<action.indexOf("db.run('DELETE FROM assignments')"));
});
