
const TABLES = {
  app_settings: ["setting_key", ["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","routePlannerPage","lpdPage","inputSurveyPage","surveyLangganan"]],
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
const VALID_MODULES = new Set(["dashboard","customers","importPage","sales","routeRecap","cover","mapPage","myMapsPage","moveRoutePage","pecahWilayah","trafficPage","masterAspPage","masterKecamatanPage","routePlannerPage","lpdPage","inputSurveyPage","surveyLangganan","about"]);
const MAX_LIMIT = 1000, MAX_ROWS = 100, MAX_KEYS = 500;

const quote = s => '"' + String(s).replaceAll('"','""') + '"';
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
  await client.connect();
  let closed = false;
  return {
    async execute(input) {
      const sql = typeof input === "string" ? input : String(input?.sql || "");
      const args = typeof input === "string" ? [] : (Array.isArray(input?.args) ? input.args : []);
      const pragma = sql.match(/^\\s*PRAGMA\\s+table_info\\s*\\(\\s*["']?([a-zA-Z0-9_]+)["']?\\s*\\)\\s*;?\\s*$/i);
      if (pragma) {
        const result = await client.query(
          "SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position",
          [pragma[1]]
        );
        return { rows: result.rows, rowsAffected: result.rowCount || 0 };
      }
      let index = 0;
      const pgSql = sql.replace(/\\?/g, () => "$" + (++index));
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
  const result = await db.execute({
    sql:"SELECT user_id,owner_id,email,display_name,role,allowed_modules,is_active FROM v95_user_access WHERE user_id=? LIMIT 1",
    args:[verified.user.id]
  });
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
  // This helper is called from the assignments read path. Keep it metadata-only:
  // never build a large index or rewrite the tenant's full assignments table
  // while the app is loading its initial snapshot.
  if (!customerSortSchemaPromise) {
    customerSortSchemaPromise = (async () => {
      const columns = await getColumns(db, "assignments");
      if (columns.includes("customer_sort_order")) return;
      try {
        // SQLite/Turso ADD COLUMN with a constant DEFAULT is metadata-only.
        // Unsorted legacy rows retain the default sentinel and are displayed
        // in stable assignment_id order until the user explicitly reorders.
        await db.execute("ALTER TABLE assignments ADD COLUMN customer_sort_order INTEGER NOT NULL DEFAULT 2147483647");
      } catch (alterError) {
        // A concurrent Worker instance may have completed the same migration.
        const refreshed = await getColumns(db, "assignments");
        if (!refreshed.includes("customer_sort_order")) throw alterError;
      }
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
    if (canAccess(ctx.profile,"assignments")) visibleTables.push("customer_sort_order");
    if (visibleTables.length) {
      filter.where += " AND table_name IN (" + visibleTables.map(() => "?").join(",") + ")";
      filter.args.push(...visibleTables);
    } else {
      filter.where += " AND 1=0";
    }
  }
  const order = (Array.isArray(body.order) ? body.order : []).map(item => {
    if (!columns.includes(String(item.column))) throw new Error("Kolom pengurutan tidak valid.");
    return quote(item.column) + (String(item.direction).toLowerCase() === "desc" ? " DESC" : " ASC");
  });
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
  const pk = TABLES[table]?.[0] || (isAccessTable ? "created_at" : "id");
  const sql = "SELECT " + selected.map(quote).join(",") + " FROM " + quote(table) +
    " WHERE " + filter.where + (order.length ? " ORDER BY " + order.join(",") : " ORDER BY " + quote(pk)) +
    " LIMIT ? OFFSET ?";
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
async function recordChange(ctx, table, pkValue, operation) {
  const stamp = new Date().toISOString();
  const ownerId = ctx.profile.owner_id;
  const key = String(pkValue);
  // New rows use SQLite's INTEGER PRIMARY KEY allocation. On a repeated change
  // to the same row, move its cursor ID forward while retaining one row per key.
  await ctx.db.execute({
    sql: `INSERT INTO v95_sync_changes(owner_id,table_name,pk_value,operation,changed_at)
          VALUES(?,?,?,?,?)
          ON CONFLICT(owner_id,table_name,pk_value) DO UPDATE SET
            id=(SELECT COALESCE(MAX(id),0)+1 FROM v95_sync_changes),
            operation=excluded.operation, changed_at=excluded.changed_at`,
    args: [ownerId,table,key,operation,stamp]
  });
  await ctx.db.execute({
    sql: "INSERT INTO v95_change_log(owner_id,table_name,pk_value,operation,changed_at) VALUES(?,?,?,?,?)",
    args: [ownerId,table,key,operation,stamp]
  });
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
  const hp = "CASE WHEN trim(COALESCE(a.hp,'')) ~ '^[0-9]+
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
    const keys = Object.keys(row);
    if (keys.some(k => !columns.includes(k))) throw new Error("Row memiliki kolom yang tidak dikenal.");
    if (mode === "upsert" && conflictCols.some(k => row[k] === undefined || row[k] === null)) {
      throw new Error("Nilai kunci konflik upsert wajib disertakan.");
    }
    if (mode === "insert" && keys.length === 1 && keys[0] === "owner_id") throw new Error("Data kosong tidak dapat disimpan.");
    const values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));
    let sql = "INSERT INTO " + quote(table) + " (" + keys.map(quote).join(",") + ") VALUES (" + keys.map(() => "?").join(",") + ")";
    if (mode === "upsert") {
      const mutable = keys.filter(k => !conflictCols.includes(k) && k !== "owner_id");
      const conflict = mutable.length
        ? " DO UPDATE SET " + mutable.map(k => quote(k) + "=excluded." + quote(k)).join(",") +
          " WHERE " + quote(table) + ".owner_id=excluded.owner_id"
        : " DO NOTHING";
      sql += " ON CONFLICT(" + conflictCols.map(quote).join(",") + ")" + conflict;
    }
    sql += " RETURNING *";
    const result = await ctx.db.execute({sql:sql,args:values});
    if (result.rows[0]) {
      out.push(result.rows[0]);
      await recordChange(ctx, table, result.rows[0][pk], "U");
    } else if (mode === "upsert" && conflictCols.length === 1) {
      // If a globally unique primary key belongs to another tenant, do not
      // silently acknowledge and discard the local queue record.
      const collision = await ctx.db.execute({
        sql:"SELECT owner_id FROM " + quote(table) + " WHERE " + quote(conflictCols[0]) + "=? LIMIT 1",
        args:[row[conflictCols[0]]]
      });
      if (collision.rows[0] && String(collision.rows[0].owner_id) !== ctx.profile.owner_id) {
        throw Object.assign(new Error("Primary key sudah dipakai oleh tenant lain. Perubahan tidak diterapkan."), {status:409});
      }
    }
  }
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
  for (const row of result.rows) await recordChange(ctx, table, row[TABLES[table][0]], "U");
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
  for (const row of result.rows) await recordChange(ctx, table, row[pk], "D");
  return Number(result.rows.length || 0);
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
    // TiDB/Hyperdrive connectivity probe. This endpoint is intentionally
    // separate from the active Turso data path until schema + CRUD parity pass.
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
      if (path === "/v1/me" && request.method === "GET") return send({user:ctx.profile});
      if (path === "/v1/admin/users" && request.method === "GET") return send({data:await listUsers(ctx)});
      if (path === "/v1/admin/users" && request.method === "POST") {
        const body = await readBody(request,64*1024);
        return send({data:await saveAdminUser(ctx,env,body)});
      }
      const parts = path.split("/").filter(Boolean);
      if (parts[1] !== "data" || !parts[2]) return send({error:"Endpoint tidak ditemukan."},404);
      const table = parts[2];
      if (table === "assignments" && canAccess(ctx.profile,"assignments")) await ensureCustomerSortSchema(ctx.db, ctx.profile.owner_id);
      if (table === "assignments" && parts.length === 4 && parts[3] === "reorder-customer-list" && request.method === "POST") {
        const body = await readBody(request,8*1024);
        if (body.algorithm !== "customer-order-v1") return send({error:"Versi aturan urutan Data Customer tidak dikenal."},400);
        return send(await reorderCustomerAssignments(ctx));
      }
      const isReadOnlySystem = table === "v95_user_access" || table === "v95_sync_changes";
      if ((!TABLES[table] && !isReadOnlySystem) || table === "v95_change_log") return send({error:"Tabel tidak tersedia melalui API umum."},404);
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
 THEN CAST(trim(a.hp) AS INTEGER) ELSE 999 END";
  const weekRank = "CASE WHEN " + minggu + " GLOB 'p[0-9]*' THEN CAST(substr(" + minggu + ",2) AS INTEGER) WHEN " + minggu + " GLOB '[0-9]*' THEN CAST(" + minggu + " AS INTEGER) ELSE 999 END";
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
      " LEFT JOIN sales s ON s.owner_id=a.owner_id AND s.da_code=a.da_code COLLATE NOCASE" +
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
    const keys = Object.keys(row);
    if (keys.some(k => !columns.includes(k))) throw new Error("Row memiliki kolom yang tidak dikenal.");
    if (mode === "upsert" && conflictCols.some(k => row[k] === undefined || row[k] === null)) {
      throw new Error("Nilai kunci konflik upsert wajib disertakan.");
    }
    if (mode === "insert" && keys.length === 1 && keys[0] === "owner_id") throw new Error("Data kosong tidak dapat disimpan.");
    const values = keys.map(k => typeof row[k] === "boolean" ? (row[k] ? 1 : 0) : (Array.isArray(row[k]) || (row[k] && typeof row[k] === "object") ? JSON.stringify(row[k]) : row[k]));
    let sql = "INSERT INTO " + quote(table) + " (" + keys.map(quote).join(",") + ") VALUES (" + keys.map(() => "?").join(",") + ")";
    if (mode === "upsert") {
      const mutable = keys.filter(k => !conflictCols.includes(k) && k !== "owner_id");
      const conflict = mutable.length
        ? " DO UPDATE SET " + mutable.map(k => quote(k) + "=excluded." + quote(k)).join(",") +
          " WHERE " + quote(table) + ".owner_id=excluded.owner_id"
        : " DO NOTHING";
      sql += " ON CONFLICT(" + conflictCols.map(quote).join(",") + ")" + conflict;
    }
    sql += " RETURNING *";
    const result = await ctx.db.execute({sql:sql,args:values});
    if (result.rows[0]) {
      out.push(result.rows[0]);
      await recordChange(ctx, table, result.rows[0][pk], "U");
    } else if (mode === "upsert" && conflictCols.length === 1) {
      // If a globally unique primary key belongs to another tenant, do not
      // silently acknowledge and discard the local queue record.
      const collision = await ctx.db.execute({
        sql:"SELECT owner_id FROM " + quote(table) + " WHERE " + quote(conflictCols[0]) + "=? LIMIT 1",
        args:[row[conflictCols[0]]]
      });
      if (collision.rows[0] && String(collision.rows[0].owner_id) !== ctx.profile.owner_id) {
        throw Object.assign(new Error("Primary key sudah dipakai oleh tenant lain. Perubahan tidak diterapkan."), {status:409});
      }
    }
  }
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
  for (const row of result.rows) await recordChange(ctx, table, row[TABLES[table][0]], "U");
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
  for (const row of result.rows) await recordChange(ctx, table, row[pk], "D");
  return Number(result.rows.length || 0);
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
    // TiDB/Hyperdrive connectivity probe. This endpoint is intentionally
    // separate from the active Turso data path until schema + CRUD parity pass.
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
    if (path === "/health" && request.method === "GET") {
      try {
        await database(env).execute("SELECT 1");
        return send({ok:true,service:"customerstudio-v95-api",database:"connected"});
      } catch (_) {
        return send({ok:false,error:"Database belum dapat dihubungi."},503);
      }
    }
    if (!path.startsWith("/v1/")) return send({error:"Endpoint tidak ditemukan."},404);
    try {
      const ctx = await getContext(request,env);
      if (ctx.error) return send({error:ctx.error},ctx.status);
      if (path === "/v1/me" && request.method === "GET") return send({user:ctx.profile});
      if (path === "/v1/admin/users" && request.method === "GET") return send({data:await listUsers(ctx)});
      if (path === "/v1/admin/users" && request.method === "POST") {
        const body = await readBody(request,64*1024);
        return send({data:await saveAdminUser(ctx,env,body)});
      }
      const parts = path.split("/").filter(Boolean);
      if (parts[1] !== "data" || !parts[2]) return send({error:"Endpoint tidak ditemukan."},404);
      const table = parts[2];
      if (table === "assignments" && canAccess(ctx.profile,"assignments")) await ensureCustomerSortSchema(ctx.db, ctx.profile.owner_id);
      if (table === "assignments" && parts.length === 4 && parts[3] === "reorder-customer-list" && request.method === "POST") {
        const body = await readBody(request,8*1024);
        if (body.algorithm !== "customer-order-v1") return send({error:"Versi aturan urutan Data Customer tidak dikenal."},400);
        return send(await reorderCustomerAssignments(ctx));
      }
      const isReadOnlySystem = table === "v95_user_access" || table === "v95_sync_changes";
      if ((!TABLES[table] && !isReadOnlySystem) || table === "v95_change_log") return send({error:"Tabel tidak tersedia melalui API umum."},404);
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
    }
  }
};
