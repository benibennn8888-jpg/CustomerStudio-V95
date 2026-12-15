import { createClient } from "@libsql/client/web";
import { createLibsqlAdapter } from "./database-adapter-core.js";

let cachedKey = "";
let cachedAdapter = null;

/**
 * Resolve the configured cloud database through the Worker adapter boundary.
 *
 * Production remains on libSQL/Turso by default. The explicit backend guard
 * prevents an accidental switch to an unfinished PostgreSQL/TiDB adapter.
 */
export function database(env) {
  const backend = String(env.CUSTOMERSTUDIO_DB_BACKEND || "libsql").trim().toLowerCase();
  if (backend !== "libsql") {
    throw new Error(
      "Backend database '" + backend + "' belum diaktifkan. Worker V95 masih memakai adapter libSQL."
    );
  }

  const url = env.TURSO_URL || env.TURSO_DATABASE_URL;
  const token = env.TURSO_AUTH_TOKEN;
  if (!url || ! token) {
    throw new Error("Secret Turso Worker belum lengkap.");
  }

  const key = url + "|" + token.slice(0, 12) + "|" + token.length;
  if (!cachedAdapter || key !== cachedKey) {
    const client = createClient({ url, authToken: token });
    cachedAdapter = createLibsqlAdapter(client);
    cachedKey = key;
  }

  return cachedAdapter;
}
