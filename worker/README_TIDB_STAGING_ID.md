# CustomerStudio V95 — TiDB staging (not production)

## Safety
- This configuration creates a separate Worker named `customerstudio-v95-api-tidb-staging`.
- Production `worker/wrangler.toml` explicitly pins `CUSTOMERSTUDIO_DB_BACKEND = "libsql"`.
- Do not deploy this staging Worker with the production frontend URL.
- Do not import customer data until a fresh Turso export passes SQLite integrity checks.
- Use a staging TiDB database with a separate test dataset first.

## Implemented preparation
- Worker database operations use a common adapter contract: `execute`, `batch`, `getColumns`, `ping`, and `boolean` value normalization. The PostgreSQL adapter's optional `close` is intentionally a no-op because Hyperdrive manages request cleanup.
- Default/production adapter remains libSQL.
- PostgreSQL adapter uses `pg` and a request-scoped client through the Hyperdrive binding.
- SQL placeholder conversion supports the current Worker positional `?` bindings and changes them to PostgreSQL `$1..`.
- Worker health response now includes `backend` (`libsql` or `postgres`).
- Cloud Worker SQL paths no longer use SQLite `PRAGMA`, `GLOB`, or `COLLATE NOCASE` directly; metadata inspection and case-insensitive comparisons use adapter/portable SQL.
- Cursor update writes use an atomic batch that deletes and reinserts the latest cursor row so its generated ID advances naturally.

## Before deploying staging
1. Create a PostgreSQL-compatible TiDB Cloud Starter staging instance.
2. Create a Cloudflare Hyperdrive configuration for that connection, and copy its ID into this file.
3. Set the staging Worker's secrets (never put them in this TOML):
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` only if testing account administration
4. Prepare the PostgreSQL/TiDB schema in staging. Do not use the corrupted/incomplete download `customerstudio-v95.db`.
5. Install and validate locally:
   ```bash
   cd worker
   npm install
   npm test
   npm run check
   ```
6. Deploy using this config only after the Hyperdrive binding ID and staging schema exist:
   ```bash
   npx wrangler deploy --config wrangler.tidb-staging.example.toml
   ```
7. Check `/health`: it must report `ok: true` and `backend: "postgres"`.
8. Test login, /v1/me, per-module reads/writes, change cursor, imports, and every application module against staging before any migration.

## Important TiDB checks
The adapter is prepared but a live TiDB connection has not yet been tested. PostgreSQL-compatible TiDB supports pgwire v3, `RETURNING`, and `INSERT ... ON CONFLICT`, but its PostgreSQL implementation is not identical. Validate every SQL statement, index, transaction, data type, and behavior against the actual Starter endpoint. In particular, keep the initial TiDB schema conservative: use primary keys for all updated tables, avoid unsupported PostgreSQL features, and test partial/unique indexes and transaction semantics.

## Official references
- Cloudflare Hyperdrive + node-postgres: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/
- Cloudflare Hyperdrive connection lifecycle: https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle/
- TiDB PostgreSQL compatibility: https://docs.pingcap.com/tidbcloud/postgresql-compatibility/
- TiDB PostgreSQL DML and RETURNING/ON CONFLICT: https://docs.pingcap.com/tidbcloud/pg-dml-queries/
