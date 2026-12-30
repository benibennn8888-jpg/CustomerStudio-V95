-- CustomerStudio V95 — shared WhatsApp reason references (TiDB).
-- The Worker also creates this table automatically on first API use.
-- Run this migration manually only if you prefer explicit schema deployment.
-- References are tenant-scoped: all DA accounts under one owner share the same
-- learned phrase dictionary. This table is NOT copied to browser SQLite/IDB.

CREATE TABLE IF NOT EXISTS customer_problem_reason_references_v2 (
  id VARCHAR(600) NOT NULL,
  owner_id VARCHAR(64) NOT NULL,
  normalized_pattern VARCHAR(512) NOT NULL,
  raw_pattern VARCHAR(1000) NOT NULL,
  problem_reason VARCHAR(64) NOT NULL,
  other_reason TEXT NULL,
  source VARCHAR(64) NOT NULL DEFAULT 'whatsapp-paste',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE (owner_id, normalized_pattern)
);
