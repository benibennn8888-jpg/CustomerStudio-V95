-- Shared WhatsApp reason references for CustomerStudio V95.
-- TARGET: TiDB through Cloudflare Worker / Hyperdrive (NOT Supabase SQL Editor).
-- Run once on the CustomerStudio TiDB database.
--
-- References are isolated by owner_id (tenant). DA accounts under the same
-- owner share the phrase dictionary. The table is read directly from TiDB by
-- the Worker API and intentionally is not mirrored into browser SQLite/IDB.

CREATE TABLE IF NOT EXISTS customer_problem_reason_references (
  id VARCHAR(600) NOT NULL,
  owner_id VARCHAR(64) NOT NULL,
  normalized_pattern VARCHAR(512) NOT NULL,
  raw_pattern VARCHAR(1000) NOT NULL,
  problem_reason VARCHAR(64) NOT NULL,
  other_reason TEXT NULL,
  source VARCHAR(64) NOT NULL DEFAULT 'whatsapp-paste',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  updated_by VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customer_problem_reason_owner_pattern (owner_id, normalized_pattern),
  KEY idx_customer_problem_reason_owner_active (owner_id, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
