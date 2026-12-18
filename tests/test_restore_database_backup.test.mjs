import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html=fs.readFileSync("index.html","utf8");
const integration=fs.readFileSync("v95-integration.js","utf8");

test("Pulihkan backup is visible and enabled after local database initialization",()=>{
  assert.ok(html.includes('<button id="restoreBtn" type="button" disabled>Pulihkan backup</button>'));
  assert.ok(html.includes('<input id="restoreFile" type="file" accept=".sqlite,.db,.sqlite3" hidden>'));
  const ready=integration.slice(integration.indexOf("function v95SetOnlineReady"),integration.indexOf("function v95EnsureQueryIndexes"));
  assert.ok(ready.includes("const restore=document.getElementById('restoreBtn');if(restore)restore.disabled=!db;"));
  assert.equal(/id="restoreBtn"[^>]*display:\s*none/.test(html),false);
});

test("Restore flow validates SQLite format and required CustomerStudio tables before replacing active DB",()=>{
  const start=html.indexOf("async function restoreDatabaseBackup(file)");
  const end=html.indexOf("\nfunction rrFillFilters()",start);
  const restore=html.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.ok(restore.includes("const signature="));
  assert.ok(restore.includes("SQLite format 3"));
  assert.ok(restore.includes("if(header!==signature)"));
  assert.ok(restore.includes("const required=['customers','assignments','sales','area_cover']"));
  assert.ok(restore.includes("v95ValidateCachedDatabase(nextDb)"));
  assert.ok(restore.indexOf("v95ValidateCachedDatabase(nextDb)")<restore.indexOf("db=nextDb;switched=true"));
});

test("Restore merges queued edits from the active browser and backup, preferring active revisions",()=>{
  assert.ok(integration.includes("window.v95MergePendingChangesIntoDatabase=function(targetDb,sourceDb)"));
  assert.ok(integration.includes("for(const item of backupPending)addQueueItem(item,'backup')"));
  assert.ok(integration.includes("for(const item of currentPending)addQueueItem(item,'current')"));
  assert.ok(integration.includes("source==='current'"));
  assert.ok(integration.includes("INSERT INTO _v95_change_queue(table_name,pk_json,op,revision)"));
  assert.ok(html.includes("v95MergePendingChangesIntoDatabase(nextDb,previousDb)"));
});

test("Restoring a local SQLite backup cannot automatically upload it to TiDB",()=>{
  assert.ok(integration.includes("window.v95BeginDatabaseRestore=function()"));
  assert.ok(integration.includes("window.v95EndDatabaseRestore=function()"));
  assert.ok(integration.includes("if(window.__v95RestoringBackup)throw new Error('Sinkronisasi dijeda sementara selama pemulihan backup.')"));
  assert.ok(integration.includes("if(v95CloudReady&&!v95Hydrating&&!window.__v95RestoringBackup)"));
  assert.ok(html.includes("await persist()"));
  assert.ok(html.includes("TiDB tidak ditimpa"));
});

test("Restore input invokes guarded restore flow instead of replacing the DB directly",()=>{
  assert.ok(html.includes("await restoreDatabaseBackup(file)"));
  assert.equal(html.includes("try{await openFile(f);alert('Database berhasil dipulihkan.')"),false);
});
