/**
 * Small, explicit database adapter contract for the V95 Worker.
 *
 * The HTTP/auth layer depends only on this interface, not on libSQL-specific
 * client methods. A PostgreSQL/TiDB adapter can implement the same contract
 * later without changing route authorization or response payloads.
 */

function quoteIdentifier(identifier) {
  const value = String(identifier || "");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error("Nama tabel tidak valid untuk inspeksi skema.");
  }
  return '"' + value.replaceAll('"', '""') + '"';
}

export function createLibsqlAdapter(client) {
  if (!client || typeof client.execute !== "function") {
    throw new Error("Client database libSQL tidak valid.");
  }

  return Object.freeze({
    kind: "libsql",

    boolean(value) { return value ? 1 : 0; },

    execute(statement) {
      return client.execute(statement);
    },

    batch(statements, mode = "write") {
      if (typeof client.batch !== "function") {
        throw new Error("Driver database tidak mendukung batch.");
      }
      return client.batch(statements, mode);
    },

    async getColumns(table) {
      const result = await client.execute(
        "PRAGMA table_info(" + quoteIdentifier(table) + ")"
      );
      return (result.rows || []).map(row => String(row.name));
    },

    async ping() {
      await client.execute("SELECT 1");
      return true;
    },

    close() {
      if (typeof client.close === "function") return client.close();
    }
  });
}
