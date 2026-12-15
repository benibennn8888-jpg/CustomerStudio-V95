# CustomerStudio V95 — TiDB Migration Readiness

Status: audit and preparation only. This document does not change production behavior.

## Guardrails
- Keep `main` as the V95 production baseline.
- Keep the current Turso/Worker deployment running until the replacement passes staging verification.
- Keep Supabase Auth for identity/session verification only in the target architecture.
- Keep Google Drive as the photo file store.
- Keep SQLite WASM/IndexedDB as a local cache/offline query engine; it is not the cloud source of truth.
- Do not reset IndexedDB, delete Turso data, or change production secrets during preparation.

## Current implementation observed on main
- `worker/src/index.js` imports `@libsql/client/web`, reads `TURSO_URL` / `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, and constructs the cloud database client directly.
- Worker SQL uses positional `?` parameters, libSQL result shapes, and SQLite-specific metadata/query behavior. `getColumns()` uses `PRAGMA table_info`.
- The customer reorder path uses SQLite `GLOB` expressions and `COLLATE NOCASE`; these require explicit PostgreSQL/TiDB equivalents.
- The Worker uses `RETURNING` and `ON CONFLICT`, which are broadly PostgreSQL-like, but must still be tested against TiDB's PostgreSQL-compatible preview implementation.
- `worker/package.json` currently depends on `@libsql/client`; no PostgreSQL driver or Hyperdrive binding is configured.
- `v95-integration.js` describes Turso as canonical cloud DB and SQLite WASM/IndexedDB as local cache/query engine. It embeds a SQLite schema for local cache initialization.
- `v95-config.js` exposes the Worker URL and Supabase public Auth configuration. No database secret is in the browser config.
- The Worker verifies Supabase access tokens through `/auth/v1/user`. This Auth verification should remain independent from the SQL database adapter.
- With `TURSO_WORKER_URL` configured, `v95Client` is a `v95CreateTursoSupabaseBridge` wrapper. Its `.from()` calls use the local `TursoQuery` builder and send `/v1/data/...` requests to the Worker; they are not direct Supabase PostgREST data calls. The underlying Supabase client is retained for `auth` methods. Therefore, do not mechanically rewrite the frontend `.from()` calls: first audit bridge method coverage and Worker endpoint behavior. Google Drive binary files remain in Drive.

## Migration blockers / compatibility work
1. **Started in this branch:** separate Worker HTTP/auth/authorization logic from the database driver through a small adapter contract (`execute`, `batch`, `getColumns`, `ping`, `close`). Turso remains the only enabled backend; an explicit guard prevents accidentally selecting an unfinished backend.
2. Complete the adapter boundary with a PostgreSQL/TiDB implementation and compatibility tests.
3. Define/verify a stable adapter contract for query execution, batch/transaction, affected rows, returning rows, and metadata inspection.
4. Replace SQLite-only SQL in cloud Worker paths:
   - `PRAGMA table_info` -> information_schema/catalog queries.
   - `GLOB` -> PostgreSQL-compatible predicates/regular expressions.
   - `COLLATE NOCASE` -> explicit normalized comparisons or compatible collation strategy.
   - positional `?` placeholders -> safe PostgreSQL `$1..$n` binding in the PostgreSQL adapter.
   - verify boolean, JSON/array, timestamp, integer/autoincrement/identity, and conflict semantics.
5. Audit every SQL statement and schema object, including partial/unique indexes, foreign keys, defaults, nullable fields, and IDs.
6. Audit bridge method coverage and all Worker endpoint authorization; keep Supabase for Auth/session verification and user identity.
7. Preserve local SQLite schema/cache behavior separately; do not mechanically convert local SQLite SQL to PostgreSQL.
8. Create a repeatable Turso export/import pipeline and data reconciliation report. The downloaded file supplied on 2026-12-15 failed SQLite integrity checking and had a file length inconsistent with its page count, so it is not approved as a migration source yet. Obtain a verified full export before data movement.
9. Test TiDB connectivity from Cloudflare Worker in an isolated staging environment. Hyperdrive + `pg` is a candidate, not yet proven for this exact TiDB endpoint/preview.
10. Verify all app modules and role scopes before any production cutover.

## Required verification before cutover
- Database integrity and per-table row counts before/after migration.
- Primary keys, unique constraints, indexes, foreign keys, and tenant `owner_id` scoping.
- Auth: Owner/Admin/User access, inactive accounts, module allowlists, and token expiry.
- CRUD, sync cursor/change log, bulk import/upsert/delete, and concurrent writes.
- Dashboard, Data Customer, filters/sort persistence, Input Survey, Survey Langganan, DWK, traffic, route planner, map, LPD, import/export, photo metadata and Google Drive upload/download.
- Mobile/Android startup performance and large customer/assignment datasets.
- Backup/restore and rollback to Turso.
- RU/latency/load measurements using representative data and real workflows.

## Immediate next work
- Complete SQL/API audit and inventory all direct Supabase database calls.
- Add adapter contract and automated compatibility tests without changing production routing.
- Only then implement PostgreSQL/TiDB adapter and staging migration.

## Explicitly out of scope for this preparation branch
- No production Worker deployment.
- No production database secret changes.
- No writes to or deletion of Turso data.
- No merge to `main` until staging and regression tests pass.
