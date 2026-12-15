/**
 * PostgreSQL adapter implementing the same Worker database contract as libSQL.
 * The adapter is deliberately opt-in; TiDB compatibility must be verified in
 * a dedicated staging environment before this backend is enabled in production.
 */

function quoteIdentifier(identifier) {
  const value = String(identifier || "");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error("Nama tabel tidak valid untuk inspeksi skema.");
  }
  return '"' + value.replaceAll('"', '""') + '"';
}

/**
 * Convert libSQL-style positional question marks to PostgreSQL $n parameters.
 * Markers inside SQL string literals, quoted identifiers, and comments remain
 * untouched. The Worker SQL contract does not use PostgreSQL JSON '?' operators.
 */
export function toPostgresPlaceholders(input) {
  const sql = String(input || "");
  let out = "";
  let index = 0;
  let state = "normal";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (state === "single") {
      out += ch;
      if (ch === "'" && next === "'") { out += next; i++; }
      else if (ch === "'") state = "normal";
      continue;
    }
    if (state === "double") {
      out += ch;
      if (ch === '"' && next === '"') { out += next; i++; }
      else if (ch === '"') state = "normal";
      continue;
    }
    if (state === "line-comment") {
      out += ch;
      if (ch === "\n") state = "normal";
      continue;
    }
    if (state === "block-comment") {
      out += ch;
      if (ch === "*" && next === "/") { out += next; i++; state = "normal"; }
      continue;
    }

    if (ch === "'") { state = "single"; out += ch; continue; }
    if (ch === '"') { state = "double"; out += ch; continue; }
    if (ch === "-" && next === "-") { state = "line-comment"; out += ch + next; i++; continue; }
    if (ch === "/" && next === "*") { state = "block-comment"; out += ch + next; i++; continue; }
    if (ch === "?") { index++; out += "$" + index; continue; }
    out += ch;
  }
  return out;
}

function normalizeStatement(statement) {
  if (typeof statement === "string") return { sql: statement, args: [] };
  if (!statement || typeof statement.sql !== "string") {
    throw new Error("Format query database tidak valid.");
  }
  return { sql: statement.sql, args: Array.isArray(statement.args) ? statement.args : [] };
}

export function createPostgresAdapter(pool) {
  if (!pool || typeof pool.query !== "function") {
    throw new Error("Pool PostgreSQL tidak valid.");
  }

  async function executeWith(client, statement) {
    const normalized = normalizeStatement(statement);
    return client.query(toPostgresPlaceholders(normalized.sql), normalized.args);
  }

  return Object.freeze({
    kind: "postgres",

    execute(statement) {
      return executeWith(pool, statement);
    },

    async batch(statements, mode = "write") {
      if (!Array.isArray(statements) || !statements.length) return [];
      if (typeof pool.connect !== "function") {
        throw new Error("Pool PostgreSQL tidak mendukung transaksi batch.");
      }
      const client = await pool.connect();
      try {
        await client.query(mode === "read" ? "BEGIN READ ONLY" : "BEGIN");
        const results = [];
        for (const statement of statements) results.push(await executeWith(client, statement));
        await client.query("COMMIT");
        return results;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch (_) {}
        throw error;
      } finally {
        client.release();
      }
    },

    async getColumns(table) {
      const name = String(table || "");
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        throw new Error("Nama tabel tidak valid untuk inspeksi skema.");
      }
      const result = await pool.query(
        "SELECT column_name AS name FROM information_schema.columns " +
        "WHERE table_schema = current_schema() AND table_name = $1 " +
        "ORDER BY ordinal_position",
        [name]
      );
      return (result.rows || []).map(row => String(row.name));
    },

    async ping() {
      await pool.query("SELECT 1");
      return true;
    },

    close() {
      if (typeof pool.end === "function") return pool.end();
    }
  });
}
