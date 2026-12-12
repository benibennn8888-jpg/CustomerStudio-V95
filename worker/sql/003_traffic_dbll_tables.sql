-- CustomerStudio V95: persistent DB LL source and sample tables.
-- Safe to execute more than once. This migration adds new tables only.
CREATE TABLE IF NOT EXISTS traffic_dbll_sample (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  depo TEXT,
  customer_code TEXT,
  customer_label TEXT,
  district_label TEXT,
  divisi TEXT,
  team TEXT,
  da_asis TEXT,
  da_tobe TEXT,
  route_asis TEXT,
  route_tobe TEXT,
  week_asis TEXT,
  week_tobe TEXT
);

CREATE TABLE IF NOT EXISTS traffic_plan_dbll_source (
  plan_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  source_file TEXT,
  rows_json TEXT NOT NULL,
  row_count INTEGER DEFAULT 0,
  imported_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_traffic_dbll_sample_lookup
  ON traffic_dbll_sample(owner_id, depo, route_asis, week_asis, customer_code);

CREATE INDEX IF NOT EXISTS idx_traffic_dbll_source_owner
  ON traffic_plan_dbll_source(owner_id, plan_id);
