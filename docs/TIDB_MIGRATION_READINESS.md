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
1. **Implemented in this branch:** separate Worker HTTP/auth/authorization logic from the database driver through an adapter contract (`execute`, `batch`, `getColumns`, `ping`, `close`, `boolean`). Turso remains the explicitly configured production backend.
2. **Implemented for staging:** PostgreSQL adapter using `pg` with Hyperdrive binding and per-request client lifecycle; this has not yet been tested against a live TiDB instance.
3. **Implemented and unit-tested:** positional placeholder conversion (`?` to `$n`), native boolean mapping, metadata lookup via `information_schema`, batch transactions, rollback, and client cleanup.
4. Continue compatibility work and confirm affected-row/RETURNING behavior against live TiDB.
5. Replace SQLite-only SQL in cloud Worker paths:
   - `PRAGMA table_info` -> information_schema/catalog queries.
   - `GLOB` -> PostgreSQL-compatible predicates/regular expressions.
   - `COLLATE NOCASE` -> explicit normalized comparisons or compatible collation strategy.
   - positional `?` placeholders -> safe PostgreSQL `$1..$n` binding in the PostgreSQL adapter.
   - verify boolean, JSON/array, timestamp, integer/autoincrement/identity, and conflict semantics.
6. Audit every SQL statement and schema object, including partial/unique indexes, foreign keys, defaults, nullable fields, and IDs.
7. Audit bridge method coverage and all Worker endpoint authorization; keep Supabase for Auth/session verification and user identity.
8. Preserve local SQLite schema/cache behavior separately; do not mechanically convert local SQLite SQL to PostgreSQL.
9. Create a repeatable Turso export/import pipeline and data reconciliation report. The downloaded file supplied on 2026-12-15 failed SQLite integrity checking and had a file length inconsistent with its page count, so it is not approved as a migration source yet. Obtain a verified full export before data movement.
10. Test TiDB connectivity from Cloudflare Worker in an isolated staging environment. Hyperdrive + `pg` is prepared but not yet verified against this exact TiDB endpoint.
11. Verify all app modules and role scopes before any production cutover.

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
- Complete the Worker SQL/API audit and verify all bridge operations and endpoint authorization against a live staging database.
- Obtain the authoritative Turso schema and a complete, integrity-checked export.
- Generate and review TiDB DDL from that verified schema; do not infer the cloud schema from the local cache schema.
- Run end-to-end CRUD, sync, role-scope, and module tests against the staging TiDB endpoint.

## Explicitly out of scope for this preparation branch
- No production Worker deployment.
- No production database secret changes.
- No writes to or deletion of Turso data.
- No merge to `main` until staging and regression tests pass.


## Implementation progress in branch `feature/v95-tidb-readiness-20261215`
- Added `worker/src/database-adapter-core.js` for the current libSQL backend.
- Added `worker/src/postgres-adapter-core.js` and `worker/src/database.js` for opt-in PostgreSQL/Hyperdrive staging. Production config pins `CUSTOMERSTUDIO_DB_BACKEND = "libsql"`.
- Worker obtains backend connections through the adapter boundary. `/health` reports the active backend.
- PostgreSQL client is request-scoped; Cloudflare automatically cleans up the Worker-side client when the invocation ends, while Hyperdrive retains the pooled origin connection. The adapter deliberately does not call `client.end()`.
- Added adapter unit tests and expanded CI to install dependencies, run tests, and execute Wrangler dry-run bundling without deployment.
- Made Worker SQL paths more portable by removing the remaining `GLOB`, `COLLATE NOCASE`, and SQLite `IS ?` usage; boolean parameters are encoded by the active adapter.
- Changed sync cursor update to a batch transaction. Before production use, verify the actual `v95_sync_changes.id` identity/autoincrement definition and uniqueness constraints from a valid source schema.
- Added an isolated staging Wrangler example. The Hyperdrive ID is deliberately a placeholder and must be configured in Cloudflare before deployment.
- Added `migration/verify_turso_export.py`: it reads Turso `.db` + optional `.db-wal` in read-only mode, checks integrity and per-table counts, creates a consolidated `VACUUM INTO` copy, and verifies row-count equivalence.
- Added a Windows 11 runbook for `turso db export` and Hyperdrive setup. CI tests the export verifier with both a plain SQLite file and a database whose rows remain in a WAL companion.
- The previously uploaded `customerstudio-v95.db` failed SQLite integrity checking and is not an approved source for migration.

## Not yet completed
- No live TiDB connection or end-to-end database CRUD test has been run. TiDB PostgreSQL-compatible Starter is still public preview; its current free quota is subject to preview eligibility and may be restricted or suspended when exceeded.
- No production Worker or frontend deployment has been made.
- No TiDB DDL has been generated; the authoritative cloud schema is not yet verified. Do not infer it solely from the local SQLite cache schema.
- No data import or table-count reconciliation has been run.
