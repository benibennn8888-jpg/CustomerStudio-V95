import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html=fs.readFileSync("index.html","utf8");
const integration=fs.readFileSync("v95-integration.js","utf8");

test("Pulihkan backup is visible and enabled after local database initialization",()=>{
  assert.match(html,/<button id="restoreBtn" type="button" disabled>Pulihkan backup<\\/button>/);
  assert.match(html,/<input id="restoreFile" type="file" accept="\\.sqlite,\\.db,\\.sqlite3" hidden>/);
  const ready=integration.slice(integration.indexOf("function v95SetOnlineReady"),integration.indexOf("function v95EnsureQueryIndexes"));
  assert.match(ready,/const restore=document\.getElementById\('restoreBtn'\);if\(restore\)restore\.disabled=!db;/);
  assert.doesNotMatch(html,/id="restoreBtn"[^>]*(display:\\s*none|aria-hidden="true")/);
});

test("Restore flow validates SQLite format and required CustomerStudio tables before replacing active DB",()=>{
  const start=html.indexOf("async function restoreDatabaseBackup(file)");
  const end=html.indexOf("\\nfunction rrFillFilters()",start);
  const restore=html.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.match(restore,/SQLite format 3\\\\u0000/);
  assert.match(restore,/const required=\['customers','assignments','sales','area_cover'\]/);
  assert.match(restore,/v95ValidateCachedDatabase\(nextDb\)/);
  assert.ok(restore.indexOf("v95ValidateCachedDatabase(nextDb)")<restore.indexOf("db=nextDb;switched=true"));
});

test("Restore merges queued edits from the active browser and backup, preferring active revisions",()=>{
  assert.match(integration,/window\.v95MergePendingChangesIntoDatabase=function\(targetDb,sourceDb\)/);
  assert.match(integration,/for\(const item of backupPending\)addQueueItem\(item,'backup'\)/);
  assert.match(integration,/for\(const item of currentPending\)addQueueItem\(item,'current'\)/);
  assert.match(integration,/source==='current'/);
  assert.match(integration,/INSERT INTO _v95_change_queue\(table_name,pk_json,op,revision\)/);
  assert.match(html,/v95MergePendingChangesIntoDatabase\(nextDb,previousDb\)/);
});

test("Restoring a local SQLite backup cannot automatically upload it to TiDB",()=>{
  assert.match(integration,/window\.v95BeginDatabaseRestore=function\(\)/);
  assert.match(integration,/window\.v95EndDatabaseRestore=function\(\)/);
  assert.match(integration,/if\(window\.__v95RestoringBackup\)throw new Error\('Sinkronisasi dijeda sementara selama pemulihan backup\.'/);
  assert.match(integration,/if\(v95CloudReady&&!v95Hydrating&&!window\.__v95RestoringBackup\)/);
  assert.match(html,/await persist\(\)/);
  assert.match(html,/TiDB tidak ditimpa/);
});

test("Restore input invokes the guarded restore flow instead of replacing the DB directly",()=>{
  assert.match(html,/restoreFile'\)\.onchange=async e=>\{let file=e\.target\.files\?\.\[0\];if\(!file\)return;try\{await restoreDatabaseBackup\(file\)/);
  assert.doesNotMatch(html,/restoreFile'\)\.onchange=async e=>\{let f=e\.target\.files\[0\];if\(!f\)return;try\{await openFile\(f\)/);
});
