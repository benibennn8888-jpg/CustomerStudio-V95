import { createClient } from "@libsql/client/web";
import { createLibsqlAdapter } from "./database-adapter-core.js";
import { createPostgresAdapter } from "./postgres-adapter-core.js";

let cachedKey = "";
let cachedAdapter = null;

/**
 * Resolve the cloud database through a request-safe adapter boundary.
 * libSQL uses its HTTP client cache. PostgreSQL creates a fresh pg Client per
 * Worker invocation; Hyperdrive pools the origin connections.
 */
export async function database(env) {
  const backend = String(env.CUSTOMERSTUDIO_DB_BACKEND || "libsql").trim().toLowerCase();

  if (backend === "libsql") {
    const url = env.TURSO_URL || env.TURSO_DATABASE_URL;
    const token = env.TURSO_AUTH_TOKEN;
    if (!url || !token) throw new Error("Secret Turso Worker belum lengkap.");

    const key = url + "|" + token.slice(0, 12) + "|" + token.length;
    if (!cachedAdapter || key !== cachedKey) {
      const client = createClient({ url, authToken: token });
      cachedAdapter = createLibsqlAdapter(client);
      cachedKey = key;
    }
    return cachedAdapter;
  }

  if (backend === "postgres") {
    const connectionString = env.HYPERDRIVE?.connectionString;
    if (!connectionString) {
      throw new Error("Binding Hyperdrive belum dikonfigurasi untuk backend PostgreSQL.");
    }
    const pgModule = await import("pg");
    const Client = pgModule.Client || pgModule.default?.Client;
    if (typeof Client !== "function") throw new Error("Driver pg tidak menyediakan Client.");
    const client = new Client({ connectionString });
    try {
      await client.connect();
      return createPostgresAdapter(client);
    } catch (error) {
      // Request-scoped clients are garbage-collected with the failed invocation.
      // Hyperdrive manages the underlying origin connection pool.
      throw error;
    }
  }

  throw new Error(
    "Backend database '" + backend + "' tidak dikenal. Gunakan 'libsql' atau 'postgres'."
  );
}
