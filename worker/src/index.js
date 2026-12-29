
const TABLES = {
  app_settings: ["setting_key", ["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","routePlannerPage","lpdPage","dwkPage","inputSurveyPage","surveyLangganan"]],
  area_cover: ["id", ["dashboard","cover","pecahWilayah","trafficPage","routePlannerPage"]],
  assignments: ["assignment_id", ["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","routePlannerPage","lpdPage","inputSurveyPage","surveyLangganan"]],
  customer_lb_entries: ["id", ["lpdPage","surveyLangganan"]],
  customer_photos: ["id", ["customers","inputSurveyPage","surveyLangganan"]],
  customer_problem_proposals: ["id", ["surveyLangganan"]],
  customer_survey_entries: ["id", ["inputSurveyPage","surveyLangganan"]],
  customer_survey_history: ["id", ["inputSurveyPage","surveyLangganan"]],
  customers: ["customer_code", ["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","routePlannerPage","lpdPage","inputSurveyPage","surveyLangganan"]],
  lpd_records: ["id", ["lpdPage"]],
  master_kecamatan: ["id", ["masterKecamatanPage","masterAspPage","cover","pecahWilayah","trafficPage","routePlannerPage"]],
  move_route_history: ["id", ["moveRoutePage"]],
  pw_area_adjustment_approval: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_area_history: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_area_map: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_exclusions: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_pw_review: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_range_settings: ["setting_key", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_records: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_runs: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  pw_uploads: ["id", ["pecahWilayah","trafficPage","routePlannerPage"]],
  sales: ["da_code", ["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","routePlannerPage","lpdPage","inputSurveyPage","surveyLangganan"]],
  sales_name_update_log: ["id", ["sales","importPage"]],
  traffic_asp: ["id", ["trafficPage","routePlannerPage"]],
  traffic_asp_area: ["id", ["trafficPage","routePlannerPage"]],
  traffic_asp_area_tobe: ["id", ["trafficPage","routePlannerPage","masterAspPage"]],
  traffic_asp_tobe: ["id", ["trafficPage","routePlannerPage","masterAspPage"]],
  traffic_da_cover: ["id", ["trafficPage","routePlannerPage"]],
  traffic_dbll_sample: ["id", ["trafficPage","routePlannerPage"]],
  traffic_plan_dbll_source: ["plan_id", ["trafficPage","routePlannerPage"]],
  traffic_plan_items: ["id", ["trafficPage","routePlannerPage"]],
  traffic_plans: ["id", ["trafficPage","routePlannerPage"]]
};

const PRIVATE_TABLES = new Set(["v95_user_access","v95_change_log","v95_sync_changes"]);
const VALID_MODULES = new Set(["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","masterAspPage","masterKecamatanPage","routePlannerPage","lpdPage","dwkPage","inputSurveyPage","surveyLangganan","about"]);
const MAX_LIMIT = 5000, MAX_ROWS = 100, MAX_KEYS = 500;

const quote = s => '"' + String(s).replaceAll('"','""') + '"';
export function nextCustomerPhotoId(maxId) {
  const value = String(maxId ?? "0");
  if (!/^\d+$/.test(value)) throw new Error("Nilai maksimum ID foto tidak valid.");
  return (BigInt(value) + 1n).toString();
}

export function isCustomerPhotoPrimaryKeyCollision(error) {
  const constraint = String(error?.constraint || "").toLowerCase();
  const message = String(error?.message || error || "").toLowerCase();
  return constraint === "customer_photos_pkey" || message.includes("customer_photos_pkey");
}

const CUSTOMER_SURVEY_ENTRY_ID_LOCK_KEY = 2026121901;

export function nextCustomerSurveyEntryId(maxId) {
  const value = String(maxId ?? "0");
  if (!/^\d+$/.test(value)) throw new Error("Nilai maksimum ID survey tidak valid.");
  return (BigInt(value) + 1n).toString();
}

export function isCustomerSurveyEntryPrimaryKeyCollision(error) {
  const constraint = String(error?.constraint || "").toLowerCase();
  const message = String(error?.message || error || "").toLowerCase();
  return constraint === "customer_survey_entries_pkey" || message.includes("customer_survey_entries_pkey");
}

export async function reserveNextCustomerSurveyEntryId(ctx) {
  const maxResult = await ctx.db.execute({
    sql:"SELECT COALESCE(MAX(id),0) AS max_id FROM customer_survey_entries",
    args:[]
  });
  const maxId = String(maxResult.rows?.[0]?.max_id ?? "0");
  nextCustomerSurveyEntryId(maxId);

  const sequenceResult = await ctx.db.execute({
    sql:"SELECT pg_get_serial_sequence('customer_survey_entries','id') AS sequence_name",
    args:[]
  });
  const sequenceName = String(sequenceResult.rows?.[0]?.sequence_name || "").trim();
  if (!sequenceName) return nextCustomerSurveyEntryId(maxId);

  const maxValue = BigInt(maxId);
  if (maxValue > 0n) {
    await ctx.db.execute({
      sql:"SELECT setval(?::regclass, ?::bigint, true) AS aligned",
      args:[sequenceName,maxValue.toString()]
    });
  } else {
    await ctx.db.execute({
      sql:"SELECT setval(?::regclass, 1, false) AS aligned",
      args:[sequenceName]
    });
  }
  const nextResult = await ctx.db.execute({
    sql:"SELECT nextval(?::regclass) AS next_id",
    args:[sequenceName]
  });
  const nextId = nextResult.rows?.[0]?.next_id;
  if (nextId === undefined || nextId === null) {
    throw new Error("Sequence ID customer_survey_entries tidak menghasilkan ID baru.");
  }
  return String(nextId);
}

const CUSTOMER_PROBLEM_PROPOSAL_ID_LOCK_KEY = 2026122801;

export function nextCustomerProblemProposalId(maxId) {
  const value = String(maxId ?? "0");
  if (!/^\\d+$/.test(value)) throw new Error("Nilai maksimum ID usulan toko bermasalah tidak valid.");
  return (BigInt(value) + 1n).toString();
}

export function isCustomerProblemProposalPrimaryKeyCollision(error) {
  const constraint = String(error?.constraint || "").toLowerCase();
  const message = String(error?.message || error || "").toLowerCase();
  return constraint === "customer_problem_proposals_pkey" || message.includes("customer_problem_proposals_pkey");
}

export async function reserveNextCustomerProblemProposalId(ctx) {
  const maxResult = await ctx.db.execute({
    sql:"SELECT COALESCE(MAX(id),0) AS max_id FROM customer_problem_proposals",
    args:[]
  });
  const maxId = String(maxResult.rows?.[0]?.max_id ?? "0");
  nextCustomerProblemProposalId(maxId);

  // A migrated table can have a serial/identity sequence that still points
  // below MAX(id). Align it while the caller holds the transaction lock.
  const sequenceResult = await ctx.db.execute({
    sql:"SELECT pg_get_serial_sequence('customer_problem_proposals','id') AS sequence_name",
    args:[]
  });
  const sequenceName = String(sequenceResult.rows?.[0]?.sequence_name || "").trim();
  if (!sequenceName) return nextCustomerProblemProposalId(maxId);

  const maxValue = BigInt(maxId);
  if (maxValue > 0n) {
    await ctx.db.execute({
      sql:"SELECT setval(?::regclass, ?::bigint, true) AS aligned",
      args:[sequenceName,maxValue.toString()]
    });
  } else {
    await ctx.db.execute({
      sql:"SELECT setval(?::regclass, 1, false) AS aligned",
      args:[sequenceName]
    });
  }
  const nextResult = await ctx.db.execute({
    sql:"SELECT nextval(?::regclass) AS next_id",
    args:[sequenceName]
  });
  const nextId = nextResult.rows?.[0]?.next_id;
  if (nextId === undefined || nextId === null) {
    throw new Error("Sequence ID customer_problem_proposals tidak menghasilkan ID baru.");
  }
  return String(nextId);
}

const CUSTOMER_PHOTO_ID_LOCK_KEY = 2026121601;

export async function reserveNextCustomerPhotoId(ctx) {
  const maxResult = await ctx.db.execute({
    sql:"SELECT COALESCE(MAX(id),0) AS max_id FROM customer_photos",
    args:[]
  });
  const maxId = String(maxResult.rows?.[0]?.max_id ?? "0");
  // Validate and retain decimal precision for BIGINT identifiers.
  nextCustomerPhotoId(maxId);

  // Tables imported from the previous database may have a sequence counter
  // below MAX(id). Align the attached PostgreSQL serial/identity sequence
  // before reserving a value. If there is no sequence, use MAX(id)+1.
  const sequenceResult = await ctx.db.execute({
    sql:"SELECT pg_get_serial_sequence('customer_photos','id') AS sequence_name",
    args:[]
  });
  const sequenceName = String(sequenceResult.rows?.[0]?.sequence_name || "").trim();
  if (!sequenceName) return nextCustomerPhotoId(maxId);

  const maxValue = BigInt(maxId);
  if (maxValue > 0n) {
    await ctx.db.execute({
      sql:"SELECT setval(?::regclass, ?::bigint, true) AS aligned",
      args:[sequenceName,maxValue.toString()]
    });
  } else {
    await ctx.db.execute({
      sql:"SELECT setval(?::regclass, 1, false) AS aligned",
      args:[sequenceName]
    });
  }
  const nextResult = await ctx.db.execute({
    sql:"SELECT nextval(?::regclass) AS next_id",
    args:[sequenceName]
  });
  const nextId = nextResult.rows?.[0]?.next_id;
  if (nextId === undefined || nextId === null) {
    throw new Error("Sequence ID customer_photos tidak menghasilkan ID baru.");
  }
  return String(nextId);
}


export function buildUpsertConflictClause(table, mutable) {
  if (!mutable.length) return " DO NOTHING";
  const updates = mutable.map(column => quote(column) + "=excluded." + quote(column)).join(",");
  const changed = mutable
    .map(column => quote(table) + "." + quote(column) + " IS DISTINCT FROM excluded." + quote(column))
    .join(" OR ");
  const identityGuard = table === "move_route_history"
    ? quote(table) + "." + quote("process_date") + "=excluded." + quote("process_date") +
      " AND " + quote(table) + "." + quote("customer_code") + "=excluded." + quote("customer_code") + " AND "
    : "";
  return " DO UPDATE SET " + updates +
    " WHERE " + quote(table) + "." + quote("owner_id") +
    "=excluded." + quote("owner_id") + " AND " + identityGuard + "(" + changed + ")";
};

export function buildBulkUpsertSql(table, keys, conflictCols, rowCount) {
  if (!TABLES[table] || !Array.isArray(keys) || !keys.length ||
      !Array.isArray(conflictCols) || !conflictCols.length ||
      !Number.isInteger(rowCount) || rowCount < 1 || rowCount > MAX_ROWS) {
    throw new Error("Parameter bulk upsert tidak valid.");
  }
  if (keys.some(column => typeof column !== "string" || !column) ||
      new Set(keys).size !== keys.length ||
      conflictCols.some(column => !keys.includes(column))) {
    throw new Error("Kolom bulk upsert tidak valid.");
  }
  const placeholders = "(" + keys.map(() => "?").join(",") + ")";
  const values = Array.from({length:rowCount},() => placeholders).join(",");
  const mutable = keys.filter(column => !conflictCols.includes(column) && column !== "owner_id");
  return "INSERT INTO " + quote(table) + " (" + keys.map(quote).join(",") + ") VALUES " + values +
    " ON CONFLICT(" + conflictCols.map(quote).join(",") + ")" +
    buildUpsertConflictClause(table,mutable) + " RETURNING *";
}

export function buildMoveRouteHistoryDatesQuery(ownerId) {
  const tenantId = String(ownerId || "");
  if (!tenantId) throw new Error("owner_id diperlukan untuk membaca daftar tanggal riwayat.");
  return {
    sql: "SELECT process_date, COUNT(*) AS total, MAX(created_at) AS last_run FROM move_route_history WHERE owner_id=? GROUP BY process_date ORDER BY process_date DESC LIMIT 1000",
    args: [tenantId]
  };
}

export function buildSurveyHistoryDatesQuery(ownerId) {
  const tenantId = String(ownerId || "");
  if (!tenantId) throw new Error("owner_id diperlukan untuk membaca tanggal survey.");
  return {
    // The selector covers both imported Survey Langganan dates and dates
    // present only in Input Survey. UNION counts a customer once per date.
    sql: "SELECT survey_date, COUNT(*) AS total FROM (SELECT customer_code,survey_date FROM customer_survey_history WHERE owner_id=? AND survey_date IS NOT NULL AND survey_date<>'' UNION SELECT customer_code,survey_date FROM customer_survey_entries WHERE owner_id=? AND survey_date IS NOT NULL AND survey_date<>'') AS survey_dates GROUP BY survey_date ORDER BY survey_date DESC LIMIT 1000",
    args: [tenantId,tenantId]
  };
}
const json = (value, status, headers) => new Response(JSON.stringify(value), {
  status: status || 200,
  headers: Object.assign({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}, headers || {})
});
function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.CORS_ORIGINS || "*").split(",").map(x => x.trim()).filter(Boolean);
  const headers = {
    "access-control-allow-methods":"GET,POST,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers":"authorization,content-type,apikey",
    "access-control-max-age":"86400",
    "vary":"Origin"
  };
  if (allowed.includes("*")) headers["access-control-allow-origin"] = "*";
  else if (allowed.includes(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}
async function database(env) {
  if (!env.HYPERDRIVE?.connectionString) {
    throw new Error("Binding HYPERDRIVE belum tersedia pada Worker.");
  }
  const { Client } = await import("pg");
  const client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
  try {
    await client.connect();
  } catch (error) {
    try { await client.end(); } catch (_) {}
    throw error;
  }
  let closed = false;
  return {
    async execute(input) {
      const sql = typeof input === "string" ? input : String(input?.sql || "");
      const args = typeof input === "string" ? [] : (Array.isArray(input?.args) ? input.args : []);
      const trimmed = sql.trim();
      if (trimmed.toUpperCase().startsWith("PRAGMA TABLE_INFO(")) {
        const table = trimmed.slice("PRAGMA table_info(".length).replace(/[()'"]/g, "");
        const result = await client.query(
          "SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position",
          [table]
        );
        return { rows: result.rows, rowsAffected: result.rowCount || 0 };
      }
      let index = 0;
      const pgSql = sql.replace(/\?/g, () => "$" + (++index));
      const result = await client.query(pgSql, args);
      return { rows: result.rows || [], rowsAffected: result.rowCount || 0 };
    },
    async close() {
      if (closed) return;
      closed = true;
      await client.end();
    }
  };
}
async function readBody(request, maxBytes) {
  const max = maxBytes || 1048576;
  if (Number(request.headers.get("content-length") || 0) > max) throw new Error("Ukuran request terlalu besar.");
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Body harus berupa object JSON.");
  return body;
}
async function verifyUser(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return {error:"Token login tidak ditemukan.",status:401};
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return {error:"Konfigurasi Supabase Auth Worker belum lengkap.",status:500};
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/,"") + "/auth/v1/user", {
    headers: {apikey:env.SUPABASE_PUBLISHABLE_KEY, authorization:"Bearer " + token}
  });
  if (!response.ok) return {error:"Sesi Supabase tidak valid atau sudah kedaluwarsa.",status:401};
  const user = await response.json();
  return user && user.id ? {user:user} : {error:"Identitas pengguna tidak valid.",status:401};
}
function parseModules(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch (_) {
    return value.replace(/^\{|\}$/g,"").split(",").map(x=>x.trim().replace(/^"|"$/g,"")).filter(Boolean);
  }
}
async function getContext(request, env) {
  const verified = await verifyUser(request, env);
  if (verified.error) return verified;
  const db = await database(env);
  let result;
  try {
    result = await db.execute({
      sql:"SELECT user_id,owner_id,email,display_name,role,allowed_modules,is_active FROM v95_user_access WHERE user_id=? LIMIT 1",
      args:[verified.user.id]
    });
  } catch (error) {
    await db.close();
    throw error;
  }
  const row = result.rows[0];
  if (!row || !(row.is_active === 1 || row.is_active === true)) { await db.close(); return {error:"Akun belum terdaftar atau sudah dinonaktifkan.",status:403}; }
  if (!row.owner_id) { await db.close(); return {error:"Profil akun tidak memiliki owner_id.",status:403}; }
  return {
    db:db,
    user:verified.user,
    profile:{
      user_id:String(row.user_id),
      owner_id:String(row.owner_id),
      email:row.email || verified.user.email || "",
      display_name:row.display_name || "",
      role:String(row.role || "USER").toUpperCase(),
      allowed_modules:parseModules(row.allowed_modules),
      is_active:true
    }
  };
}
function isManager(profile) { return profile.role === "OWNER" || profile.role === "ADMIN"; }
function canAccess(profile, table) {
  if (profile.role === "OWNER") return true;
  const item = TABLES[table];
  return !!item && item[1].some(module => profile.allowed_modules.includes(module));
}
async function getColumns(db, table) {
  const result = await db.execute("PRAGMA table_info(" + quote(table) + ")");
  return result.rows.map(row => String(row.name));
}
let customerSortSchemaPromise = null;
async function ensureCustomerSortSchema(db) {
  // TiDB needs a composite index for the tenant-scoped keyset read:
  // WHERE owner_id=? AND assignment_id>? ORDER BY assignment_id LIMIT ...
  // Without it, each page can trigger a large distributed sort and exceed
  // tidb_mem_quota_query. CREATE INDEX is idempotent and runs once per Worker
  // isolate; it does not rewrite or reorder customer data.
  if (!customerSortSchemaPromise) {
    customerSortSchemaPromise = (async () => {
      const columns = await getColumns(db, "assignments");
      if (!columns.includes("customer_sort_order")) {
        try {
          await db.execute("ALTER TABLE assignments ADD COLUMN customer_sort_order INTEGER NOT NULL DEFAULT 2147483647");
        } catch (alterError) {
          const refreshed = await getColumns(db, "assignments");
          if (!refreshed.includes("customer_sort_order")) throw alterError;
        }
      }
      await db.execute("CREATE INDEX IF NOT EXISTS idx_assign_owner_assignment ON assignments(owner_id, assignment_id)");
      await db.execute("CREATE INDEX IF NOT EXISTS idx_assign_owner_customer_sort ON assignments(owner_id, customer_sort_order, assignment_id)");
    })().catch(error => {
      customerSortSchemaPromise = null;
      throw error;
    });
  }
  await customerSortSchemaPromise;
}
function whereClause(filters, columns, ownerId) {
  if (filters !== undefined && !Array.isArray(filters)) throw new Error("filters harus berupa array.");
  const clauses = ["owner_id = ?"];
  const args = [ownerId];
  for (const filter of filters || []) {
    const column = String(filter.column || "");
    const op = String(filter.op || "eq").toLowerCase();
    if (!columns.includes(column)) throw new Error("Kolom filter tidak diizinkan: " + column);
    if (column === "owner_id") {
      if (op !== "eq") throw new Error("owner_id hanya boleh difilter dengan operator eq.");
      if (String(filter.value) !== String(ownerId)) clauses.push("1=0");
      continue; // owner_id is always scoped to the verified tenant above.
    }
    const q = quote(column);
    if (op === "in") {
      if (!Array.isArray(filter.value) || !filter.value.length || filter.value.length > MAX_KEYS) throw new Error("Filter IN harus berisi 1–500 nilai.");
      clauses.push(q + " IN (" + filter.value.map(() => "?").join(",") + ")");
      args.push(...filter.value.map(v => typeof v === "boolean" ? (v ? 1 : 0) : v));
    } else if (op === "is" && filter.value === null) {
      clauses.push(q + " IS NULL");
    } else if (op === "is" && typeof filter.value === "boolean") {
      clauses.push(q + " = ?");
      args.push(filter.value ? 1 : 0);
    } else if (["eq","neq","gt","gte","lt","lte","like","ilike"].includes(op)) {
      const sqlOp = {eq:"=",neq:"<>",gt:">",gte:">=",lt:"<",lte:"<=",like:"LIKE",ilike:"ILIKE"}[op];
      clauses.push(q + " " + sqlOp + " ?");
      args.push(typeof filter.value === "boolean" ? (filter.value ? 1 : 0) : filter.value);
    } else {
      throw new Error("Operator filter tidak didukung: " + op);
    }
  }
  return {where:clauses.join(" AND "), args:args};
}
async function readRows(ctx, table, body) {
  const isAccessTable = table === "v95_user_access";
  const isSyncTable = table === "v95_sync_changes";
  if ((!TABLES[table] && !isAccessTable && !isSyncTable) || table === "v95_change_log") {
    throw new Error("Tabel tidak tersedia melalui API umum.");
  }
  if (isAccessTable && !isManager(ctx.profile)) {
    throw Object.assign(new Error("Hanya Owner/Admin yang dapat membaca daftar pengguna."), {status:403});
  }
  if (!isAccessTable && !isSyncTable && !canAccess(ctx.profile, table)) {
    throw Object.assign(new Error("Tidak memiliki hak akses modul untuk tabel ini."), {status:403});
  }
  const columns = await getColumns(ctx.db, table);
  const selected = body.columns || columns;
  if (!Array.isArray(selected) || !selected.length || selected.some(c => !columns.includes(c))) {
    throw new Error("Daftar kolom tidak valid.");
  }
  const filter = whereClause(body.filters, columns, ctx.profile.owner_id);
  if (isSyncTable && ctx.profile.role !== "OWNER") {
    const visibleTables = Object.entries(TABLES)
      .filter(([, definition]) => definition[1].some(module => ctx.profile.allowed_modules.includes(module)))
      .map(([name]) => name);
    if (canAccess(ctx.profile,"assignments")) {
      visibleTables.push("customer_sort_order");
      // Full customer purge marker must reach every device authorized for customer data.
      // It is intentionally exposed without revealing unrelated module change rows.
      visibleTables.push("customer_data_purge");
    }
    if (visibleTables.length) {
      filter.where += " AND table_name IN (" + visibleTables.map(() => "?").join(",") + ")";
      filter.args.push(...visibleTables);
    } else {
      filter.where += " AND 1=0";
    }
  }
  // The initial Assignments snapshot must not trigger a distributed ORDER BY
  // sort in TiDB. It is paged by assignment_id using the primary-key index.
  // Other tables retain their requested ordering behavior.
  const pk = TABLES[table]?.[0] || (isAccessTable ? "created_at" : "id");
  const requestedOrder = Array.isArray(body.order) ? body.order : [];
  // Assignment snapshots use a keyset cursor on assignment_id. Honor only the
  // exact ascending primary-key order for this table; it is an index range scan,
  // not an arbitrary business-field sort. Keep no-sort behavior for other queries.
  let order = [];
  if (table === "assignments") {
    const isPrimaryKeyCursor = requestedOrder.length === 1 &&
      String(requestedOrder[0].column) === pk &&
      String(requestedOrder[0].direction).toLowerCase() !== "desc";
    if (isPrimaryKeyCursor) order = [quote(pk) + " ASC"];
  } else {
    order = requestedOrder.map(item => {
      if (!columns.includes(String(item.column))) throw new Error("Kolom pengurutan tidak valid.");
      return quote(item.column) + (String(item.direction).toLowerCase() === "desc" ? " DESC" : " ASC");
    });
  }
  const limit = Math.max(1, Math.min(MAX_LIMIT, Number(body.limit || 100)));
  const offset = Math.max(0, Math.min(1000000, Number(body.offset || 0)));
  let count = null;
  if (body.count === "exact" || body.head === true) {
    const countResult = await ctx.db.execute({
      sql: "SELECT COUNT(*) AS n FROM " + quote(table) + " WHERE " + filter.where,
      args: filter.args
    });
    count = Number(countResult.rows[0]?.n || 0);
  }
  if (body.head === true) return {data:[], count};
  // Only an assignments query that did not request the PK cursor order remains unordered.
  const assignmentSnapshot = table === "assignments" && order.length === 0;
  const effectiveOrder = order.length ? " ORDER BY " + order.join(",") :
    (assignmentSnapshot ? "" : " ORDER BY " + quote(pk));
  const sql = "SELECT " + selected.map(quote).join(",") + " FROM " + quote(table) +
    " WHERE " + filter.where + effectiveOrder + " LIMIT ? OFFSET ?";
  const result = await ctx.db.execute({sql:sql,args:[...filter.args,limit,offset]});
  const rows = result.rows;
  // PostgreSQL ARRAY values are stored as JSON text in Turso. Convert the
  // access-control array back to a JavaScript array for the V95 UI contract.
  if (isAccessTable) {
    for (const row of rows) {
      row.allowed_modules = parseModules(row.allowed_modules);
      row.is_active = row.is_active === 1 || row.is_active === true;
    }
  }
  return {data:rows, count};
}
async function recordChanges(ctx, table, changes) {
  if (!Array.isArray(changes) || !changes.length) return 0;
  const ownerId = ctx.profile.owner_id;
  // Keep only the final operation per key within this request.
  const unique = new Map();
  for (const item of changes) {
    if (!item || item.pkValue === undefined || item.pkValue === null) continue;
    unique.set(String(item.pkValue), String(item.operation || "U"));
  }
  const entries = [...unique.entries()];
  // One bounded transaction per 100 changed keys instead of one transaction
  // and three SQL statements for every row written by a bulk operation.
  for (let offset = 0; offset < entries.length; offset += 100) {
    const batch = entries.slice(offset, offset + 100);
    const stamp = new Date().toISOString();
    const keys = batch.map(([key]) => key);
    await ctx.db.execute("BEGIN");
    try {
      await ctx.db.execute({
        sql:"DELETE FROM v95_sync_changes WHERE owner_id=? AND table_name=? AND pk_value IN (" + keys.map(() => "?").join(",") + ")",
        args:[ownerId,table,...keys]
      });
      const valuesSql = batch.map(() => "(?,?,?,?,?)").join(",");
      const values = batch.flatMap(([key,operation]) => [ownerId,table,key,operation,stamp]);
      await ctx.db.execute({
        sql:"INSERT INTO v95_sync_changes(owner_id,table_name,pk_value,operation,changed_at) VALUES " + valuesSql,
        args:values
      });
      await ctx.db.execute({
        sql:"INSERT INTO v95_change_log(owner_id,table_name,pk_value,operation,changed_at) VALUES " + valuesSql,
        args:values
      });
      await ctx.db.execute("COMMIT");
    } catch (error) {
      try { await ctx.db.execute("ROLLBACK"); } catch (_) {}
      throw error;
    }
  }
  return entries.length;
}
async function recordChange(ctx, table, pkValue, operation) {
  return recordChanges(ctx, table, [{pkValue,operation}]);
}

async function reorderCustomerAssignments(ctx) {
  if (!canAccess(ctx.profile, "assignments")) {
    throw Object.assign(new Error("Tidak memiliki hak akses untuk mengurutkan Data Customer."), {status:403});
  }
  await ensureCustomerSortSchema(ctx.db, ctx.profile.owner_id);
  const owner = ctx.profile.owner_id;
  const depo = "upper(trim(COALESCE(NULLIF(trim(a.depo),''),NULLIF(trim(s.depo),''),'')))";
  const divisi = "upper(trim(COALESCE(NULLIF(trim(s.divisi),''),NULLIF(trim(a.divisi),''),'')))";
  const minggu = "lower(trim(COALESCE(a.minggu,'')))";
  const nukRaw = "replace(upper(trim(COALESCE(NULLIF(trim(a.nuk),''),NULLIF(trim(c.nuk),''),''))),' ','')";
  const nuk = "CASE " + nukRaw + " WHEN '1' THEN '1-1' WHEN '2' THEN '2-2' ELSE " + nukRaw + " END";
  const hp = "CASE WHEN trim(COALESCE(a.hp,'')) ~ '^[0-9]+$' THEN CAST(trim(a.hp) AS INTEGER) ELSE 999 END";
  const weekRank = "CASE WHEN " + minggu + " ~ '^p[0-9]+' THEN CAST(substr(" + minggu + ",2) AS INTEGER) WHEN " + minggu + " ~ '^[0-9]+' THEN CAST(" + minggu + " AS INTEGER) ELSE 999 END";
  const nukRank = "CASE " + nuk + " WHEN '1-1-1-1' THEN 1 WHEN '2-2-2-2' THEN 2 WHEN '1-1' THEN 3 WHEN '2-2' THEN 4 ELSE 9 END";
  const orderBy = [
    "CASE " + depo + " WHEN '2612-CLC' THEN 1 WHEN '2613-PWK' THEN 2 WHEN '2443-PWK' THEN 3 WHEN '2751-PWK' THEN 4 ELSE 5 END",
    depo,
    "CASE " + divisi + " WHEN 'AB2' THEN 1 WHEN 'AB3' THEN 2 WHEN 'AB23' THEN 3 WHEN 'AB4' THEN 4 WHEN 'SPC BB' THEN 5 WHEN 'HGT' THEN 6 ELSE 7 END",
    divisi,
    "COALESCE(s.display_order,2147483647)",
    "upper(trim(COALESCE(a.da_code,'')))",
    hp,
    "upper(trim(COALESCE(a.hp,'')))",
    weekRank,
    minggu,
    nukRank,
    nuk,
    "upper(trim(COALESCE(c.customer_code,'')))",
    "upper(trim(COALESCE(c.customer_label,'')))",
    "upper(trim(COALESCE(NULLIF(trim(c.kecamatan),''),NULLIF(trim(a.kecamatan),''),'')))",
    "upper(trim(COALESCE(c.kelurahan,a.kelurahan,'')))",
    "upper(trim(COALESCE(NULLIF(trim(a.nama_da),''),s.nama_da,'')))",
    "upper(trim(COALESCE(c.gps,a.gps,'')))",
    "a.assignment_id"
  ].join(", ");

  const countResult = await ctx.db.execute({
    sql:"SELECT COUNT(*) AS total FROM assignments WHERE owner_id=?",
    args:[owner]
  });
  const total = Number(countResult.rows?.[0]?.total || 0);
  await ctx.db.execute({
    sql:"WITH ranked AS (" +
      " SELECT a.assignment_id, ROW_NUMBER() OVER (ORDER BY " + orderBy + ") AS sort_rank" +
      " FROM assignments a" +
      " LEFT JOIN customers c ON c.owner_id=a.owner_id AND c.customer_code=a.customer_code" +
      " LEFT JOIN sales s ON s.owner_id=a.owner_id AND LOWER(s.da_code)=LOWER(a.da_code)" +
      " WHERE a.owner_id=?" +
      ") UPDATE assignments SET customer_sort_order=(" +
      " SELECT ranked.sort_rank FROM ranked WHERE ranked.assignment_id=assignments.assignment_id" +
      ") WHERE owner_id=?",
    args:[owner,owner]
  });

  // One marker represents the operation, rather than thousands of per-row HTTP writes.
  await recordChange(ctx,"customer_sort_order","default","U");
  const marker = await ctx.db.execute({
    sql:"SELECT id FROM v95_sync_changes WHERE owner_id=? AND table_name=? AND pk_value=? LIMIT 1",
    args:[owner,"customer_sort_order","default"]
  });
  return {count:total,sync_id:Number(marker.rows?.[0]?.id || 0),column:"customer_sort_order"};
}

async function upsertRows(ctx, table, rows, options = {}) {
  if (!TABLES[table] || PRIVATE_TABLES.has(table)) throw new Error("Tabel tidak tersedia untuk penulisan umum.");
  if (!canAccess(ctx.profile, table)) throw Object.assign(new Error("Tidak memiliki hak tulis untuk tabel ini."), {status:403});
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_ROWS) throw new Error("rows harus berisi 1–100 object.");
  const columns = await getColumns(ctx.db, table);
  const pk = TABLES[table][0];
  const mode = options.mode === "insert" ? "insert" : "upsert";
  const conflictCols = String(options.onConflict || pk).split(",").map(x => x.trim()).filter(Boolean);
  if (mode === "upsert") {
    const allowedComposite = (
      (table === "customer_survey_history" || table === "customer_survey_entries") &&
      conflictCols.join(",") === "owner_id,customer_code,survey_date"
    );
    if (conflictCols.length !== 1 || conflictCols[0] !== pk) {
      if (!allowedComposite || conflictCols.some(c => !columns.includes(c))) {
        throw new Error("Kunci konflik upsert tidak diizinkan untuk tabel " + table + ".");
      }
    }
  }
  const out = [];
  const changedKeys = [];
  // For multi-row upserts, prefetch existing tenant owners in one bounded query
  // per request. This preserves cross-tenant PK protection without issuing one
  // SELECT for every unchanged row after the no-op upsert guard below.
  const existingOwners = new Map();
  const existingMoveRouteIdentity = new Map();
  if (mode === "upsert" && conflictCols.length === 1 && rows.length > 1) {
    const conflictColumn = conflictCols[0];
    const candidates = [];
    const seenCandidates = new Set();
    for (const candidate of rows) {
      if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
      const value = candidate[conflictColumn];
      if (value === undefined || value === null) continue;
      const key = String(value);
      if (seenCandidates.has(key)) continue;
      seenCandidates.add(key);
      candidates.push(value);
    }
    for (let offset = 0; offset < candidates.length; offset += 100) {
      const batch = candidates.slice(offset, offset + 100);
      if (!batch.length) continue;
      const owners = await ctx.db.execute({
        sql:"SELECT " + quote(conflictColumn) + " AS conflict_key, owner_id" +
          (table === "move_route_history" ? ",process_date,customer_code" : "") +
          " FROM " + quote(table) + " WHERE " + quote(conflictColumn) +
          " IN (" + batch.map(() => "?").join(",") + ")",
        args:batch
      });
      for (const existing of owners.rows || []) {
        const key=String(existing.conflict_key);
        existingOwners.set(key, String(existing.owner_id));
        if(table === "move_route_history") {
          existingMoveRouteIdentity.set(key,{
            owner_id:String(existing.owner_id),
            process_date:String(existing.process_date||""),
            customer_code:String(existing.customer_code||"")
          });
        }
      }
    }
  }
  // Master Customer and Assignment changes dominate offline sync volume.
  // The previous loop issued one INSERT/UPDATE round trip per row. For a
  // homogeneous multi-row upsert, send one parameterized SQL statement instead.
  // Keep the legacy row-by-row path for partial/mixed-column payloads or duplicate
  // keys, where per-row semantics are required.
  if (mode === "upsert" && (table === "customers" || table === "assignments") &&
      conflictCols.length === 1 && rows.length > 1) {
    const normalizedRows = [];
    let sharedColumnSet = null;
    let canBulk = true;
    const seenPrimaryKeys = new Set();
    for (const input of rows) {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Setiap row harus berupa object.");
      }
      if (input.owner_id && String(input.owner_id) !== ctx.profile.owner_id) {
        throw Object.assign(new Error("owner_id tidak cocok dengan sesi login."), {status:403});
      }
      const row = Object.assign({},input,{owner_id:ctx.profile.owner_id});
      const keys = Object.keys(row);
      if (keys.some(column => !columns.includes(column))) {
        throw new Error("Row memiliki kolom yang tidak dikenal.");
      }
      if (conflictCols.some(column => row[column] === undefined || row[column] === null)) {
        throw new Error("Nilai kunci konflik upsert wajib disertakan.");
      }
      const columnSet = keys.slice().sort().join("|");
      if (sharedColumnSet === null) sharedColumnSet = columnSet;
      else if (sharedColumnSet !== columnSet) {canBulk=false;break;}
      const primaryKey = String(row[pk]);
      if (seenPrimaryKeys.has(primaryKey)) {canBulk=false;break;}
      seenPrimaryKeys.add(primaryKey);
      normalizedRows.push(row);
    }
    if (canBulk && normalizedRows.length === rows.length) {
      const keys = Object.keys(normalizedRows[0]);
      const sql = buildBulkUpsertSql(table,keys,conflictCols,normalizedRows.length);
      const args = normalizedRows.flatMap(row => keys.map(column => {
        const value = row[column];
        return typeof value === "boolean" ? (value ? 1 : 0) :
          (Array.isArray(value) || (value && typeof value === "object") ? JSON.stringify(value) : value);
      }));
      const result = await ctx.db.execute({sql,args});
      const returnedKeys = new Set((result.rows || []).map(row => String(row[pk])));
      out.push(...(result.rows || []));
      changedKeys.push(...(result.rows || []).map(row => ({pkValue:row[pk],operation:"U"})));

      // A row omitted by RETURNING is normally an unchanged same-tenant row
      // (the no-op WHERE guard prevented a needless write). Verify ownership
      // for every omitted key so a cross-tenant primary-key collision can
      // never be silently acknowledged.
      const omittedKeys = normalizedRows
        .map(row => row[pk])
        .filter(key => !returnedKeys.has(String(key)));
      for (let offset = 0; offset < omittedKeys.length; offset += 100) {
        const checkBatch = omittedKeys.slice(offset,offset+100);
        if (!checkBatch.length) continue;
        const unknownKeys = checkBatch.filter(key => !existingOwners.has(String(key)));
        if (unknownKeys.length) {
          const collisions = await ctx.db.execute({
            sql:"SELECT " + quote(pk) + " AS conflict_key, owner_id FROM " + quote(table) +
              " WHERE " + quote(pk) + " IN (" + unknownKeys.map(() => "?").join(",") + ")",
            args:unknownKeys
          });
          for (const row of collisions.rows || []) existingOwners.set(String(row.conflict_key),String(row.owner_id));
        }
        for (const key of checkBatch) {
          const existingOwner = existingOwners.get(String(key));
          if (existingOwner && existingOwner !== ctx.profile.owner_id) {
            throw Object.assign(new Error("Primary key sudah dipakai oleh tenant lain. Perubahan tidak diterapkan."),{status:409});
          }
          if (!existingOwner) {
            throw Object.assign(new Error("Hasil upsert " + table + " untuk primary key " + key + " tidak dapat dikonfirmasi. Perubahan tetap menunggu sinkronisasi."),{status:409});
          }
        }
      }
      await recordChanges(ctx,table,changedKeys);
      return out;
    }
  }

  for (const input of rows) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Setiap row harus berupa object.");
    if (table === "assignments" && mode === "insert" && input.customer_code && input.da_code) {
      const existing = await ctx.db.execute({
        sql:"SELECT assignment_id,hp,minggu FROM assignments WHERE owner_id=? AND customer_code=? AND da_code=? LIMIT 1",
        args:[ctx.profile.owner_id,String(input.customer_code),String(input.da_code)]
      });
      if (existing.rows.length) {
        throw Object.assign(new Error("Assignment untuk customer dan DA tersebut sudah ada. Muat ulang Data Customer agar tidak terjadi duplikasi."), {status:409});
      }
    }
    if (input.owner_id && String(input.owner_id) !== ctx.profile.owner_id) {
      throw Object.assign(new Error("owner_id tidak cocok dengan sesi login."), {status:403});
    }
    const row = Object.assign({},input,{owner_id:ctx.profile.owner_id});
    const allocateCustomerPhotoId = table === "customer_photos" && mode === "insert" && (row.id === undefined || row.id === null);
    const allocateCustomerSurveyEntryId = table === "customer_survey_entries" && mode === "upsert" &&
      conflictCols.join(",") === "owner_id,customer_code,survey_date" && (row.id === undefined || row.id === null);
    const allocateCustomerProblemProposalId = table === "customer_problem_proposals" && mode === "insert" &&
      (row.id === undefined || row.id === null);
    if (allocateCustomerPhotoId) {
      if (!columns.includes("id")) throw new Error("Kolom primary key customer_photos.id tidak ditemukan.");
      if (!String(row.drive_file_id || "").trim()) throw new Error("drive_file_id wajib disertakan untuk metadata foto.");
      row.id = null;
    }
    if (allocateCustomerSurveyEntryId) {
      if (!columns.includes("id")) throw new Error("Kolom primary key customer_survey_entries.id tidak ditemukan.");
      row.id = null;
    }
    if (allocateCustomerProblemProposalId) {
      if (!columns.includes("id")) throw new Error("Kolom primary key customer_problem_proposals.id tidak ditemukan.");
      row.id = null;
    }
    const keys = Object.keys(row);
    if (keys.some(k => !columns.includes(k))) throw new Error("Row memiliki kolom yang tidak dikenal.");
    if (mode === "upsert" && conflictCols.some(k => row[k] === undefined || row[k] === null)) {
      throw new Error("Nilai kunci konflik upsert wajib disertakan.");
    }
    if (mode === "insert" && keys.length === 1 && keys[0] === "owner_id") throw new Error("Data kosong tidak dapat disimpan.");
    if (table === "move_route_history" && mode === "upsert" && conflictCols.length === 1 && conflictCols[0] === "id") {
      const key=String(row.id);
      let identity=existingMoveRouteIdentity.get(key);
      if(!identity){
        const existing=await ctx.db.execute({
          sql:"SELECT owner_id,process_date,customer_code FROM move_route_history WHERE id=? LIMIT 1",
          args:[row.id]
        });
        if(existing.rows[0]){
          identity={
            owner_id:String(existing.rows[0].owner_id),
            process_date:String(existing.rows[0].process_date||""),
            customer_code:String(existing.rows[0].customer_code||"")
          };
        }
      }
      if(identity && identity.owner_id===ctx.profile.owner_id &&
          (identity.process_date!==String(row.process_date||"") ||
           identity.customer_code!==String(row.customer_code||""))){
        throw Object.assign(new Error("ID riwayat Pindah Rute sudah dipakai untuk tanggal/customer lain. ID lokal tidak akan menimpa riwayat tersebut; buat ID baru lalu sinkronkan ulang."),{status:409});
      }
    }
    let values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));
    let sql = "INSERT INTO " + quote(table) + " (" + keys.map(quote).join(",") + ") VALUES (" + keys.map(() => "?").join(",") + ")";
    if (mode === "upsert") {
      const mutable = keys.filter(k => !conflictCols.includes(k) && k !== "owner_id" && k !== pk);
      sql += " ON CONFLICT(" + conflictCols.map(quote).join(",") + ")" +
        buildUpsertConflictClause(table,mutable);
    }
    sql += " RETURNING *";
    let result;
    if (allocateCustomerPhotoId) {
      let attempt = 0;
      let photoTransactionOpen = false;
      try {
        await ctx.db.execute("BEGIN");
        photoTransactionOpen = true;
        // Transaction-scoped locking is safe with Hyperdrive transaction
        // pooling: lock, MAX/sequence repair, and INSERT stay on one backend.
        await ctx.db.execute({
          sql:"SELECT pg_advisory_xact_lock(?::bigint) AS locked",
          args:[CUSTOMER_PHOTO_ID_LOCK_KEY]
        });

        const driveFileId = String(row.drive_file_id || "").trim();
        const existingPhoto = await ctx.db.execute({
          sql:"SELECT * FROM customer_photos WHERE drive_file_id=? LIMIT 1",
          args:[driveFileId]
        });
        if (existingPhoto.rows?.[0]) {
          if (String(existingPhoto.rows[0].owner_id || "") !== ctx.profile.owner_id) {
            throw Object.assign(new Error("File foto tersebut sudah terdaftar pada akun lain."), {status:409});
          }
          await ctx.db.execute("COMMIT");
          photoTransactionOpen = false;
          out.push(existingPhoto.rows[0]);
          continue;
        }

        row.id = await reserveNextCustomerPhotoId(ctx);
        values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));

        for (;;) {
          await ctx.db.execute("SAVEPOINT customer_photo_insert_attempt");
          try {
            result = await ctx.db.execute({sql:sql,args:values});
            await ctx.db.execute("RELEASE SAVEPOINT customer_photo_insert_attempt");
            break;
          } catch (error) {
            // A PostgreSQL uniqueness error aborts the current savepoint, not
            // the outer transaction. Roll back to it before reserving again.
            await ctx.db.execute("ROLLBACK TO SAVEPOINT customer_photo_insert_attempt");
            await ctx.db.execute("RELEASE SAVEPOINT customer_photo_insert_attempt");
            if (!isCustomerPhotoPrimaryKeyCollision(error) || attempt >= 4) throw error;
            attempt++;
            row.id = await reserveNextCustomerPhotoId(ctx);
            values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));
          }
        }
        await ctx.db.execute("COMMIT");
        photoTransactionOpen = false;
      } catch (error) {
        if (photoTransactionOpen) {
          try { await ctx.db.execute("ROLLBACK"); } catch (rollbackError) {
            console.error("Gagal rollback transaksi foto:",rollbackError.message||rollbackError);
          }
          photoTransactionOpen = false;
        }
        throw error;
      }
    } else if (allocateCustomerSurveyEntryId) {
      let attempt = 0;
      let surveyTransactionOpen = false;
      try {
        await ctx.db.execute("BEGIN");
        surveyTransactionOpen = true;
        await ctx.db.execute({
          sql:"SELECT pg_advisory_xact_lock(?::bigint) AS locked",
          args:[CUSTOMER_SURVEY_ENTRY_ID_LOCK_KEY]
        });

        const existingSurvey = await ctx.db.execute({
          sql:"SELECT id FROM customer_survey_entries WHERE owner_id=? AND customer_code=? AND survey_date=? LIMIT 1",
          args:[ctx.profile.owner_id,row.customer_code,row.survey_date]
        });
        if (existingSurvey.rows?.[0]?.id !== undefined && existingSurvey.rows?.[0]?.id !== null) {
          row.id = existingSurvey.rows[0].id;
        } else {
          row.id = await reserveNextCustomerSurveyEntryId(ctx);
        }
        values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));

        for (;;) {
          await ctx.db.execute("SAVEPOINT customer_survey_insert_attempt");
          try {
            result = await ctx.db.execute({sql:sql,args:values});
            await ctx.db.execute("RELEASE SAVEPOINT customer_survey_insert_attempt");
            break;
          } catch (error) {
            await ctx.db.execute("ROLLBACK TO SAVEPOINT customer_survey_insert_attempt");
            await ctx.db.execute("RELEASE SAVEPOINT customer_survey_insert_attempt");
            if (!isCustomerSurveyEntryPrimaryKeyCollision(error) || attempt >= 4) throw error;
            attempt++;
            row.id = await reserveNextCustomerSurveyEntryId(ctx);
            values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));
          }
        }
        await ctx.db.execute("COMMIT");
        surveyTransactionOpen = false;
      } catch (error) {
        if (surveyTransactionOpen) {
          try { await ctx.db.execute("ROLLBACK"); } catch (rollbackError) {
            console.error("Gagal rollback transaksi survey:",rollbackError.message);
          }
          surveyTransactionOpen = false;
        }
        throw error;
      }
    } else if (allocateCustomerProblemProposalId) {
      let attempt = 0;
      let proposalTransactionOpen = false;
      try {
        await ctx.db.execute("BEGIN");
        proposalTransactionOpen = true;
        // Serialize proposal ID allocation so parallel inserts cannot choose
        // the same MAX(id)+1 while the sequence is being repaired.
        await ctx.db.execute({
          sql:"SELECT pg_advisory_xact_lock(?::bigint) AS locked",
          args:[CUSTOMER_PROBLEM_PROPOSAL_ID_LOCK_KEY]
        });
        row.id = await reserveNextCustomerProblemProposalId(ctx);
        values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));

        for (;;) {
          await ctx.db.execute("SAVEPOINT customer_problem_proposal_insert_attempt");
          try {
            result = await ctx.db.execute({sql:sql,args:values});
            await ctx.db.execute("RELEASE SAVEPOINT customer_problem_proposal_insert_attempt");
            break;
          } catch (error) {
            await ctx.db.execute("ROLLBACK TO SAVEPOINT customer_problem_proposal_insert_attempt");
            await ctx.db.execute("RELEASE SAVEPOINT customer_problem_proposal_insert_attempt");
            if (!isCustomerProblemProposalPrimaryKeyCollision(error) || attempt >= 4) throw error;
            attempt++;
            row.id = await reserveNextCustomerProblemProposalId(ctx);
            values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));
          }
        }
        await ctx.db.execute("COMMIT");
        proposalTransactionOpen = false;
      } catch (error) {
        if (proposalTransactionOpen) {
          try { await ctx.db.execute("ROLLBACK"); } catch (rollbackError) {
            console.error("Gagal rollback transaksi usulan toko bermasalah:",rollbackError.message||rollbackError);
          }
          proposalTransactionOpen = false;
        }
        throw error;
      }
    } else {
      result = await ctx.db.execute({sql:sql,args:values});
    }
    if (result.rows[0]) {
      out.push(result.rows[0]);
      changedKeys.push({pkValue:result.rows[0][pk],operation:"U"});
    } else if (mode === "upsert" && conflictCols.length === 1) {
      // If a globally unique primary key belongs to another tenant, do not
      // silently acknowledge and discard the local queue record.
      const conflictValue = String(row[conflictCols[0]]);
      let existingOwner = existingOwners.get(conflictValue);
      if (existingOwner === undefined) {
        // Single-row calls and concurrent insert races retain the original
        // ownership check. Multi-row unchanged rows are covered by prefetch.
        const collision = await ctx.db.execute({
          sql:"SELECT owner_id" + (table === "move_route_history" ? ",process_date,customer_code" : "") +
            " FROM " + quote(table) + " WHERE " + quote(conflictCols[0]) + "=? LIMIT 1",
          args:[row[conflictCols[0]]]
        });
        existingOwner = collision.rows[0] ? String(collision.rows[0].owner_id) : undefined;
        if(table === "move_route_history" && collision.rows[0] && existingOwner===ctx.profile.owner_id &&
            (String(collision.rows[0].process_date||"")!==String(row.process_date||"") ||
             String(collision.rows[0].customer_code||"")!==String(row.customer_code||""))){
          throw Object.assign(new Error("ID riwayat Pindah Rute sudah dipakai untuk tanggal/customer lain. Baris cloud tidak ditimpa."),{status:409});
        }
      }
      if (existingOwner && existingOwner !== ctx.profile.owner_id) {
        throw Object.assign(new Error("Primary key sudah dipakai oleh tenant lain. Perubahan tidak diterapkan."), {status:409});
      }
    }
  }
  await recordChanges(ctx, table, changedKeys);
  return out;
}
async function updateWhere(ctx, table, values, filters) {
  if (!TABLES[table] || PRIVATE_TABLES.has(table)) throw new Error("Tabel tidak tersedia untuk perubahan umum.");
  if (!canAccess(ctx.profile, table)) throw Object.assign(new Error("Tidak memiliki hak tulis modul."), {status:403});
  if (!Array.isArray(filters) || !filters.some(f => String(f?.column || "") !== "owner_id")) {
    throw new Error("Perubahan massal memerlukan filter data selain owner_id.");
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("values harus berupa object.");
  const columns = await getColumns(ctx.db, table);
  const keys = Object.keys(values);
  if (!keys.length || keys.some(k => !columns.includes(k) || k === "owner_id" || k === TABLES[table][0])) {
    throw new Error("Kolom perubahan tidak valid.");
  }
  const filter = whereClause(filters, columns, ctx.profile.owner_id);
  const valuesArgs = keys.map(k => typeof values[k] === "boolean" ? (values[k] ? 1 : 0) : (Array.isArray(values[k]) || (values[k] && typeof values[k] === "object") ? JSON.stringify(values[k]) : values[k]));
  const sql = "UPDATE " + quote(table) + " SET " + keys.map(k => quote(k) + "=?").join(",") +
    " WHERE " + filter.where + " RETURNING *";
  const result = await ctx.db.execute({sql:sql,args:[...valuesArgs,...filter.args]});
  await recordChanges(ctx, table, result.rows.map(row => ({pkValue:row[TABLES[table][0]],operation:"U"})));
  return result.rows;
}
async function updateOne(ctx, table, key, values) {
  const rows = await updateWhere(ctx, table, values, [{column:TABLES[table]?.[0],op:"eq",value:key}]);
  return rows[0] || null;
}
async function deleteWhere(ctx, table, filters) {
  if (!TABLES[table] || PRIVATE_TABLES.has(table)) throw new Error("Tabel tidak tersedia untuk penghapusan umum.");
  if (!canAccess(ctx.profile, table)) throw Object.assign(new Error("Tidak memiliki hak hapus modul."), {status:403});
  if (!Array.isArray(filters) || !filters.some(f => String(f?.column || "") !== "owner_id")) {
    throw new Error("Penghapusan massal memerlukan filter data selain owner_id.");
  }
  const columns = await getColumns(ctx.db, table);
  const filter = whereClause(filters, columns, ctx.profile.owner_id);
  const pk = TABLES[table][0];
  const result = await ctx.db.execute({
    sql:"DELETE FROM " + quote(table) + " WHERE " + filter.where + " RETURNING " + quote(pk),
    args:filter.args
  });
  await recordChanges(ctx, table, result.rows.map(row => ({pkValue:row[pk],operation:"D"})));
  return Number(result.rows.length || 0);
}
async function purgeCustomerData(ctx) {
  for (const table of ["assignments","customers"]) {
    if (!canAccess(ctx.profile,table)) {
      throw Object.assign(new Error("Tidak memiliki hak akses untuk menghapus data Customer."),{status:403});
    }
  }
  const owner=ctx.profile.owner_id;
  const stamp=new Date().toISOString();
  await ctx.db.execute("BEGIN");
  try {
    const assignmentCount=Number((await ctx.db.execute({
      sql:"SELECT COUNT(*) AS n FROM assignments WHERE owner_id=?",
      args:[owner]
    })).rows?.[0]?.n||0);
    const customerCount=Number((await ctx.db.execute({
      sql:"SELECT COUNT(*) AS n FROM customers WHERE owner_id=?",
      args:[owner]
    })).rows?.[0]?.n||0);

    // A single tenant-scoped purge marker tells every other device to clear
    // both local tables. This avoids generating/reading hundreds of thousands
    // of per-row tombstones during a full customer reset.
    await ctx.db.execute({
      sql:"DELETE FROM v95_sync_changes WHERE owner_id=? AND table_name='customer_data_purge' AND pk_value='all'",
      args:[owner]
    });
    await ctx.db.execute({
      sql:"INSERT INTO v95_sync_changes(owner_id,table_name,pk_value,operation,changed_at) VALUES(?,'customer_data_purge','all','D',?)",
      args:[owner,stamp]
    });
    await ctx.db.execute({
      sql:"INSERT INTO v95_change_log(owner_id,table_name,pk_value,operation,changed_at) VALUES(?,'customer_data_purge','all','D',?)",
      args:[owner,stamp]
    });
    await ctx.db.execute({sql:"DELETE FROM assignments WHERE owner_id=?",args:[owner]});
    await ctx.db.execute({sql:"DELETE FROM customers WHERE owner_id=?",args:[owner]});
    const remaining=Number((await ctx.db.execute({
      sql:"SELECT (SELECT COUNT(*) FROM assignments WHERE owner_id=?)+(SELECT COUNT(*) FROM customers WHERE owner_id=?) AS n",
      args:[owner,owner]
    })).rows?.[0]?.n||0);
    if(remaining!==0)throw new Error("Verifikasi cloud gagal: masih ada "+remaining+" baris Customer/Penugasan.");
    await ctx.db.execute("COMMIT");
    return {deleted_customers:customerCount,deleted_assignments:assignmentCount,remaining:0,verified:true};
  } catch(error) {
    try{await ctx.db.execute("ROLLBACK");}catch(_){}
    throw error;
  }
}

async function deleteMany(ctx, table, keys) {
  if (!Array.isArray(keys) || !keys.length || keys.length > MAX_KEYS) throw new Error("keys harus berisi 1–500 primary key.");
  return deleteWhere(ctx, table, [{column:TABLES[table]?.[0],op:"in",value:keys}]);
}
async function saveAdminUser(ctx, env, args) {
  if (!isManager(ctx.profile)) throw Object.assign(new Error("Hanya Owner/Admin yang dapat mengatur hak akses pengguna."), {status:403});
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw Object.assign(new Error("Secret SUPABASE_SERVICE_ROLE_KEY belum dipasang pada Worker. Fitur kelola akun belum aktif."), {status:503});
  const userId = String(args.p_user_id || "");
  const email = String(args.p_email || "").trim().toLowerCase();
  const displayName = String(args.p_display_name || "").trim();
  const role = String(args.p_role || "USER").toUpperCase();
  const modules = Array.isArray(args.p_allowed_modules) ? [...new Set(args.p_allowed_modules.map(String))] : [];
  const active = args.p_is_active === undefined ? true : !!args.p_is_active;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) throw new Error("User ID harus UUID Supabase Auth.");
  if (!email || !displayName) throw new Error("Email dan nama pengguna wajib diisi.");
  if (userId === ctx.profile.user_id || userId === ctx.profile.owner_id) throw Object.assign(new Error("Akun sendiri/Owner tidak dapat diubah."), {status:403});
  if (!["USER","ADMIN"].includes(role)) throw new Error("Role hanya boleh USER atau ADMIN.");
  if (role === "ADMIN" && ctx.profile.role !== "OWNER") throw Object.assign(new Error("Hanya Owner dapat memberikan role ADMIN."), {status:403});
  if (modules.some(m => !VALID_MODULES.has(m))) throw new Error("Kode modul tidak dikenal.");
  const existing = await ctx.db.execute({sql:"SELECT owner_id,role FROM v95_user_access WHERE user_id=? LIMIT 1",args:[userId]});
  const old = existing.rows[0];
  if (old && String(old.owner_id) !== ctx.profile.owner_id) throw Object.assign(new Error("Akun sudah terdaftar di tenant lain."), {status:409});
  if (ctx.profile.role === "ADMIN" && old && String(old.role).toUpperCase() !== "USER") throw Object.assign(new Error("Admin hanya dapat mengelola akun USER."), {status:403});
  const base = env.SUPABASE_URL.replace(/\/$/,"");
  const response = await fetch(base + "/auth/v1/admin/users/" + encodeURIComponent(userId), {
    headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:"Bearer " + env.SUPABASE_SERVICE_ROLE_KEY}
  });
  if (!response.ok) throw new Error("User ID tidak ditemukan di Supabase Authentication.");
  const payload = await response.json();
  const authUser = payload.user || payload;
  const actualEmail = String(authUser.email || "").trim().toLowerCase();
  if (!actualEmail || actualEmail !== email) throw new Error("Email tidak cocok dengan User ID Supabase Auth.");
  const result = await ctx.db.execute({
    sql:`INSERT INTO v95_user_access(user_id,owner_id,email,display_name,role,allowed_modules,is_active,updated_at)
         VALUES(?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
         ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,
           role=excluded.role,allowed_modules=excluded.allowed_modules,is_active=excluded.is_active,updated_at=CURRENT_TIMESTAMP
         WHERE v95_user_access.owner_id=excluded.owner_id
         RETURNING user_id,owner_id,email,display_name,role,allowed_modules,is_active`,
    args:[userId,ctx.profile.owner_id,actualEmail,displayName,role,JSON.stringify(modules),active?1:0]
  });
  if (!result.rows[0]) throw new Error("Hak akses tidak tersimpan. Periksa kepemilikan tenant.");
  return {...result.rows[0],allowed_modules:parseModules(result.rows[0].allowed_modules),is_active:!!result.rows[0].is_active};
}
async function listUsers(ctx) {
  if (!isManager(ctx.profile)) throw Object.assign(new Error("Hanya Owner/Admin yang dapat melihat daftar pengguna."), {status:403});
  const result = await ctx.db.execute({
    sql:"SELECT user_id,owner_id,email,display_name,role,allowed_modules,is_active,created_at,updated_at FROM v95_user_access WHERE owner_id=? ORDER BY created_at",
    args:[ctx.profile.owner_id]
  });
  return result.rows.map(row => ({
    ...row,
    allowed_modules:parseModules(row.allowed_modules),
    is_active:row.is_active === 1 || row.is_active === true
  }));
}
export function buildHyperdriveAnalyticsQuery(accountId, configId, start, end) {
  const account = String(accountId || "").trim();
  const config = String(configId || "").trim();
  const from = String(start || "").trim();
  const to = String(end || "").trim();
  if (!account || !config || !from || !to) throw new Error("Account ID, Hyperdrive Config ID, dan rentang waktu wajib diisi.");
  const gql = value => JSON.stringify(value);
  const filter = `configId: ${gql(config)}, datetime_geq: ${gql(from)}, datetime_leq: ${gql(to)}`;
  return `query CustomerStudioHyperdriveMetrics {
    viewer {
      accounts(filter: { accountTag: ${gql(account)} }) {
        queryEvents: hyperdriveQueriesAdaptiveGroups(limit: 10000, filter: { ${filter} }) {
          count
          dimensions { cacheStatus eventStatus }
        }
        queryLatencies: hyperdriveQueriesAdaptiveGroups(limit: 10000, filter: { ${filter}, eventStatus: "complete" }) {
          count
          avg { queryLatency connectionLatency }
        }
        poolMetrics: hyperdrivePoolSizesAdaptiveGroups(limit: 10000, filter: { ${filter} }) {
          avg { currentPoolSize availablePoolSlots waitingClients }
          max { maxPoolSize currentPoolSize waitingClients }
          dimensions { coloCode }
        }
      }
    }
  }`;
}

export function summarizeHyperdriveAnalytics(accountData) {
  const queryEvents = Array.isArray(accountData?.queryEvents) ? accountData.queryEvents : [];
  const latencyGroups = Array.isArray(accountData?.queryLatencies) ? accountData.queryLatencies : [];
  const poolGroups = Array.isArray(accountData?.poolMetrics) ? accountData.poolMetrics : [];
  const byCache = {};
  const byStatus = {};
  let totalQueries = 0;
  for (const group of queryEvents) {
    const count = Math.max(0,Number(group?.count || 0));
    totalQueries += count;
    const cache = String(group?.dimensions?.cacheStatus || "unknown").toLowerCase();
    const status = String(group?.dimensions?.eventStatus || "unknown").toLowerCase();
    byCache[cache] = (byCache[cache] || 0) + count;
    byStatus[status] = (byStatus[status] || 0) + count;
  }
  const weightedAverage = field => {
    let weight = 0, total = 0;
    for (const group of latencyGroups) {
      const value = Number(group?.avg?.[field]);
      const count = Math.max(0,Number(group?.count || 0));
      if (Number.isFinite(value) && count > 0) {total += value * count;weight += count;}
    }
    return weight ? total / weight : null;
  };
  const averagePool = field => {
    const values = poolGroups.map(group=>Number(group?.avg?.[field])).filter(Number.isFinite);
    return values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
  };
  const maximumPool = field => {
    const values = poolGroups.map(group=>Number(group?.max?.[field])).filter(Number.isFinite);
    return values.length ? Math.max(...values) : null;
  };
  return {
    daily_query_count:totalQueries,
    cache_hit:byCache.hit||0,
    cache_miss:byCache.miss||0,
    cache_by_status:byCache,
    events_by_status:byStatus,
    avg_query_latency_ms:weightedAverage("queryLatency"),
    avg_connection_latency_ms:weightedAverage("connectionLatency"),
    pool:{
      avg_current_connections:averagePool("currentPoolSize"),
      avg_available_slots:averagePool("availablePoolSlots"),
      avg_waiting_clients:averagePool("waitingClients"),
      max_pool_size:maximumPool("maxPoolSize"),
      peak_current_connections:maximumPool("currentPoolSize"),
      peak_waiting_clients:maximumPool("waitingClients"),
      locations:poolGroups.length
    }
  };
}

async function getHyperdriveAnalytics(env) {
  const token = String(env.CLOUDFLARE_ANALYTICS_API_TOKEN || "").trim();
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const configId = String(env.HYPERDRIVE_CONFIG_ID || "").trim();
  if (!token) return {available:false,reason:"Secret CLOUDFLARE_ANALYTICS_API_TOKEN belum dipasang pada Worker."};
  if (!accountId) return {available:false,reason:"Account ID belum dipasang. Simpan sebagai secret CLOUDFLARE_ACCOUNT_ID."};
  if (!configId) return {available:false,reason:"HYPERDRIVE_CONFIG_ID belum dikonfigurasi pada Worker."};
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())).toISOString();
  const end = now.toISOString();
  const query = buildHyperdriveAnalyticsQuery(accountId,configId,start,end);
  let response;
  try {
    response = await fetch("https://api.cloudflare.com/client/v4/graphql",{
      method:"POST",
      headers:{
        Authorization:"Bearer "+token,
        "Content-Type":"application/json"
      },
      body:JSON.stringify({query}),
      signal:AbortSignal.timeout(12000)
    });
  } catch(error) {
    return {available:false,reason:"Tidak dapat menghubungi Cloudflare Analytics API: "+String(error?.message||error).slice(0,180)};
  }
  let payload = {};
  try {payload = await response.json();} catch(_) {}
  if (!response.ok) {
    const message=payload?.errors?.[0]?.message||payload?.messages?.[0]?.message||("HTTP "+response.status);
    return {available:false,reason:"Cloudflare Analytics API menolak permintaan: "+String(message).slice(0,220),http_status:response.status};
  }
  if (Array.isArray(payload.errors) && payload.errors.length) {
    return {available:false,reason:"GraphQL Analytics: "+String(payload.errors[0]?.message||"Query tidak berhasil.").slice(0,220)};
  }
  const accounts=payload?.data?.viewer?.accounts;
  if (!Array.isArray(accounts) || !accounts.length) {
    return {available:false,reason:"Cloudflare tidak mengembalikan data untuk Account ID tersebut. Periksa Account ID dan permission Account Analytics:Read."};
  }
  const metrics=summarizeHyperdriveAnalytics(accounts[0]);
  return {
    available:true,
    source:"Cloudflare GraphQL Analytics API",
    sampled_at:now.toISOString(),
    window_start:start,
    window_end:end,
    timezone:"UTC",
    period:"today_utc",
    is_estimated:true,
    daily_reference_limit:100000,
    daily_reference_label:"Patokan Workers Free; bukan angka billing",
    ...metrics
  };
}

export default {
  async fetch(request, env) {
    const headers = cors(request,env);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/,"") || "/";
    const send = (data,status) => json(data,status,headers);
    if (request.method === "OPTIONS") {
      if (!headers["access-control-allow-origin"]) return send({error:"Origin tidak diizinkan."},403);
      return new Response(null,{status:204,headers:headers});
    }
    // TiDB/Hyperdrive health probe; authenticated data requests also use TiDB.
    if (path === "/health/tidb" && request.method === "GET") {
      if (!env.HYPERDRIVE?.connectionString) {
        return send({ok:false,database:"tidb",error:"Binding HYPERDRIVE belum tersedia pada Worker."},503);
      }
      let client;
      try {
        const { Client } = await import("pg");
        client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
        await client.connect();
        const result = await client.query("SELECT current_database() AS database, current_user AS username, version() AS server_version");
        await client.end();
        return send({ok:true,service:"customerstudio-v95-api",database:"tidb",connection:"hyperdrive",details:result.rows[0]});
      } catch (error) {
        try { await client?.end(); } catch (_) {}
        console.error("TiDB Hyperdrive probe:", error.message || error);
        return send({ok:false,database:"tidb",error:"Koneksi TiDB melalui Hyperdrive gagal.",detail:String(error.message || error).slice(0,300)},503);
      }
    }
    if (path === "/health/tidb/compat" && request.method === "GET") {
      let client;
      const checks = [];
      try {
        if (!env.HYPERDRIVE?.connectionString) throw new Error("Binding HYPERDRIVE belum tersedia.");
        const { Client } = await import("pg");
        client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
        await client.connect();
        await client.query("BEGIN");
        await client.query("CREATE TEMP TABLE v95_compat_probe (probe_key TEXT PRIMARY KEY, probe_value TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT FALSE, counter INTEGER NOT NULL DEFAULT 0) ON COMMIT DROP");
        checks.push("temporary_table");
        const inserted = await client.query(
          "INSERT INTO v95_compat_probe(probe_key,probe_value,enabled,counter) VALUES($1,$2,$3,$4) RETURNING probe_key,enabled,counter",
          ["probe","insert",true,1]
        );
        if (inserted.rowCount !== 1 || inserted.rows[0]?.enabled !== true) throw new Error("INSERT/RETURNING atau BOOLEAN tidak kompatibel.");
        checks.push("insert_returning_boolean");
        const upserted = await client.query(
          "INSERT INTO v95_compat_probe(probe_key,probe_value,enabled,counter) VALUES($1,$2,$3,$4) ON CONFLICT(probe_key) DO UPDATE SET probe_value=EXCLUDED.probe_value,counter=EXCLUDED.counter RETURNING probe_value,counter",
          ["probe","upsert",true,2]
        );
        if (upserted.rows[0]?.probe_value !== "upsert" || Number(upserted.rows[0]?.counter) !== 2) throw new Error("UPSERT/EXCLUDED tidak kompatibel.");
        checks.push("upsert_excluded_returning");
        const updated = await client.query("UPDATE v95_compat_probe SET counter=counter+1 WHERE probe_key=$1 RETURNING counter",["probe"]);
        if (Number(updated.rows[0]?.counter) !== 3) throw new Error("UPDATE/RETURNING tidak kompatibel.");
        checks.push("update_returning");
        const deleted = await client.query("DELETE FROM v95_compat_probe WHERE probe_key=$1 RETURNING probe_key",["probe"]);
        if (deleted.rowCount !== 1) throw new Error("DELETE/RETURNING tidak kompatibel.");
        checks.push("delete_returning");
        await client.query("ROLLBACK");
        return send({ok:true,database:"tidb",connection:"hyperdrive",checks,rolled_back:true});
      } catch (error) {
        try { await client?.query("ROLLBACK"); } catch (_) {}
        console.error("TiDB compatibility probe:", error.message || error);
        return send({ok:false,database:"tidb",error:"Uji kompatibilitas SQL TiDB gagal.",detail:String(error.message || error).slice(0,240),checks},503);
      } finally {
        try { await client?.end(); } catch (_) {}
      }
    }
    if (path === "/health" && request.method === "GET") {
      let db;
      try {
        db = await database(env);
        await db.execute("SELECT 1");
        return send({ok:true,service:"customerstudio-v95-api",database:"tidb",connection:"hyperdrive"});
      } catch (error) {
        return send({ok:false,error:"Database TiDB belum dapat dihubungi.",detail:String(error.message || error).slice(0,240)},503);
      } finally {
        try { await db?.close(); } catch (_) {}
      }
    }
    if (path === "/health/tidb/schema" && request.method === "GET") {
      let client;
      try {
        if (!env.HYPERDRIVE?.connectionString) throw new Error("Binding HYPERDRIVE belum tersedia.");
        const { Client } = await import("pg");
        client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
        await client.connect();
        const result = await client.query(
          "SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name"
        );
        const expected = ["app_settings","area_cover","assignments","customer_lb_entries","customer_photos","customer_problem_proposals","customer_survey_entries","customer_survey_history","customers","lpd_records","master_kecamatan","move_route_history","pw_area_adjustment_approval","pw_area_history","pw_area_map","pw_exclusions","pw_pw_review","pw_range_settings","pw_records","pw_runs","pw_uploads","sales","sales_name_update_log","traffic_asp","traffic_asp_area","traffic_asp_area_tobe","traffic_asp_tobe","traffic_da_cover","traffic_dbll_sample","traffic_plan_dbll_source","traffic_plan_items","traffic_plans","v95_change_log","v95_sync_changes","v95_user_access"];
        const found = result.rows.map(row => String(row.table_name));
        const missing = expected.filter(name => !found.includes(name));
        return send({ok:missing.length===0,database:"tidb",expected_tables:expected.length,found_tables:found.length,missing_tables:missing});
      } catch (error) {
        return send({ok:false,database:"tidb",error:"Pemeriksaan struktur TiDB gagal.",detail:String(error.message || error).slice(0,240)},503);
      } finally {
        try { await client?.end(); } catch (_) {}
      }
    }
    if (!path.startsWith("/v1/")) return send({error:"Endpoint tidak ditemukan."},404);
    let requestDb = null;
    try {
      const ctx = await getContext(request,env);
      requestDb = ctx.db || null;
      if (ctx.error) return send({error:ctx.error},ctx.status);
      if (path === "/v1/monitoring/summary" && request.method === "GET") {
        if (ctx.profile.role !== "OWNER") return send({error:"Monitoring ukuran database hanya tersedia untuk Owner."},403);
        let tables = [];
        let statisticsAvailable = true;
        try {
          const result = await ctx.db.execute({
            sql:"SELECT table_name, COALESCE(table_rows,0) AS estimated_rows, COALESCE(data_length,0) AS data_bytes, COALESCE(index_length,0) AS index_bytes FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name",
            args:[]
          });
          tables = (result.rows || []).map(row => ({
            name:String(row.table_name || ""),
            estimated_rows:Number(row.estimated_rows || 0),
            data_bytes:Number(row.data_bytes || 0),
            index_bytes:Number(row.index_bytes || 0)
          }));
        } catch (statisticsError) {
          statisticsAvailable = false;
          const result = await ctx.db.execute({
            sql:"SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name",
            args:[]
          });
          tables = (result.rows || []).map(row => ({name:String(row.table_name || ""),estimated_rows:0,data_bytes:0,index_bytes:0}));
        }
        const total = tables.reduce((sum,row)=>({
          estimated_rows:sum.estimated_rows+row.estimated_rows,
          data_bytes:sum.data_bytes+row.data_bytes,
          index_bytes:sum.index_bytes+row.index_bytes
        }),{estimated_rows:0,data_bytes:0,index_bytes:0});
        const hyperdriveUsage=await getHyperdriveAnalytics(env);
        return send({database:"TiDB",connection:"Hyperdrive",sampled_at:new Date().toISOString(),tables,...total,storage_available:statisticsAvailable,storage_estimate:"information_schema statistics; row counts and byte sizes are estimates and may lag TiDB statistics",hyperdrive_usage:hyperdriveUsage});
      }
      if (path === "/v1/data/customer-data/purge" && request.method === "POST") {
        const result=await purgeCustomerData(ctx);
        return send({data:result});
      }
      if (path === "/v1/me" && request.method === "GET") return send({user:ctx.profile});
      if (path === "/v1/admin/users" && request.method === "GET") return send({data:await listUsers(ctx)});
      if (path === "/v1/admin/users" && request.method === "POST") {
        const body = await readBody(request,64*1024);
        return send({data:await saveAdminUser(ctx,env,body)});
      }
      const parts = path.split("/").filter(Boolean);
      if (parts[1] !== "data" || !parts[2]) return send({error:"Endpoint tidak ditemukan."},404);
      const table = parts[2];
      // Assignment sort schema/index migration is intentionally skipped while ORDER BY is disabled.
      if (table === "assignments" && parts.length === 4 && parts[3] === "reorder-customer-list" && request.method === "POST") {
        return send({error:"Pengurutan Data Customer sementara dinonaktifkan untuk menjaga performa TiDB."},410);
      }
      const isReadOnlySystem = table === "v95_user_access" || table === "v95_sync_changes";
      const isMoveRouteDateSummary = table === "move_route_history" && parts.length === 4 && parts[3] === "dates" && request.method === "POST";
      const isSurveyDateSummary = table === "customer_survey_history" && parts.length === 4 && parts[3] === "dates" && request.method === "POST";
      if ((!TABLES[table] && !isReadOnlySystem && !isSurveyDateSummary) || table === "v95_change_log") return send({error:"Tabel tidak tersedia melalui API umum."},404);
      if (isSurveyDateSummary) {
        const modules = Array.isArray(ctx.profile.allowed_modules) ? ctx.profile.allowed_modules : [];
        const allowed = ctx.profile.role === "OWNER" || modules.includes("surveyLangganan") || modules.includes("inputSurveyPage");
        if (!allowed) return send({error:"Tidak memiliki hak akses modul Survey Langganan."},403);
        const result = await ctx.db.execute(buildSurveyHistoryDatesQuery(ctx.profile.owner_id));
        return send({data:result.rows || []});
      }
      // A narrow tenant-scoped aggregate avoids downloading every history row
      // just to populate the Move Route date selector.
      if (table === "move_route_history" && parts.length === 4 && parts[3] === "dates" && request.method === "POST") {
        if (!canAccess(ctx.profile,table)) return send({error:"Tidak memiliki hak akses modul untuk tabel ini."},403);
        const result = await ctx.db.execute(buildMoveRouteHistoryDatesQuery(ctx.profile.owner_id));
        return send({data:result.rows || []});
      }
      const isPrivateRead = request.method === "GET" || (request.method === "POST" && parts.length === 4 && parts[3] === "search");
      if (PRIVATE_TABLES.has(table) && !isPrivateRead) return send({error:"Tabel sistem hanya dapat dibaca melalui endpoint yang diizinkan."},403);
      if (parts.length === 3 && request.method === "GET") {
        const columns = await getColumns(ctx.db,table);
        const orderBy = url.searchParams.get("order_by") || TABLES[table][0];
        if (!columns.includes(orderBy)) return send({error:"order_by tidak valid."},400);
        const result = await readRows(ctx,table,{
          columns:columns, filters:[],
          order:[{column:orderBy,direction:url.searchParams.get("order_dir") || "asc"}],
          limit:url.searchParams.get("limit") || 100,
          offset:url.searchParams.get("offset") || 0
        });
        return send({data:result.data,count:result.count});
      }
      if (parts.length === 4 && parts[3] === "search" && request.method === "POST") {
        const result = await readRows(ctx,table,await readBody(request));
        return send({data:result.data,count:result.count});
      }
      if (parts.length === 4 && parts[3] === "bulk-upsert" && request.method === "POST") {
        const maxBytes = table === "traffic_plan_dbll_source" ? 10*1024*1024 : 2*1024*1024;
        const body = await readBody(request,maxBytes);
        return send({data:await upsertRows(ctx,table,body.rows,{mode:"upsert",onConflict:body.onConflict})});
      }
      if (parts.length === 4 && parts[3] === "insert" && request.method === "POST") {
        const body = await readBody(request,2*1024*1024);
        return send({data:await upsertRows(ctx,table,Array.isArray(body.rows)?body.rows:[body.row || body],{mode:"insert"})});
      }
      if (parts.length === 4 && parts[3] === "bulk-update" && request.method === "POST") {
        const body = await readBody(request,512*1024);
        return send({data:await updateWhere(ctx,table,body.values,body.filters || [])});
      }
      if (parts.length === 4 && parts[3] === "bulk-delete-filter" && request.method === "POST") {
        const body = await readBody(request,512*1024);
        return send({deleted:await deleteWhere(ctx,table,body.filters || [])});
      }
      if (parts.length === 4 && parts[3] === "bulk-delete" && request.method === "POST") {
        const body = await readBody(request,256*1024);
        return send({deleted:await deleteMany(ctx,table,body.keys)});
      }
      if (parts.length === 3 && request.method === "POST") {
        const body = await readBody(request,256*1024);
        return send({data:await upsertRows(ctx,table,Array.isArray(body.rows)?body.rows:[body.row || body],{mode:"insert"})});
      }
      if (parts.length === 4 && request.method === "PATCH") {
        const body = await readBody(request,256*1024);
        const row = await updateOne(ctx,table,decodeURIComponent(parts[3]),body.values);
        return row ? send({data:row}) : send({error:"Data tidak ditemukan pada tenant ini."},404);
      }
      if (parts.length === 4 && request.method === "DELETE") {
        const count = await deleteMany(ctx,table,[decodeURIComponent(parts[3])]);
        return count ? send({deleted:count}) : send({error:"Data tidak ditemukan pada tenant ini."},404);
      }
      return send({error:"Method atau endpoint tidak didukung."},405);
    } catch (error) {
      console.error("CustomerStudio Worker:",error.message || error);
      return send({error:error.message || "Permintaan gagal."},Number(error.status) || 400);
    } finally {
      try { await requestDb?.close(); } catch (closeError) {
        console.error("TiDB connection close:", closeError.message || closeError);
      }
    }
  }
};
