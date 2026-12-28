-- READ-ONLY DIAGNOSTICS for customer_problem_proposals primary-key conflicts.
-- Run in PostgreSQL/Supabase SQL Editor with a role allowed to inspect metadata.
-- This script performs SELECT statements only. It does not modify rows,
-- constraints, indexes, defaults, or sequences.

-- 1) Confirm that the table resolves in this database/schema.
SELECT
  current_database() AS database_name,
  current_user AS connected_role,
  to_regclass('public.customer_problem_proposals') AS resolved_table;

-- 2) Show every column, including generated/default settings.
SELECT
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default,
  is_identity,
  identity_generation
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'customer_problem_proposals'
ORDER BY ordinal_position;

-- 3) Show the exact primary-key and unique-constraint definitions.
-- This is the key result for determining whether the PK is id, customer_code,
-- owner_id, a composite key, or something else.
SELECT
  con.conname AS constraint_name,
  CASE con.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'c' THEN 'CHECK'
    ELSE con.contype::text
  END AS constraint_type,
  pg_get_constraintdef(con.oid, true) AS definition
FROM pg_constraint con
WHERE con.conrelid = to_regclass('public.customer_problem_proposals')
ORDER BY CASE con.contype WHEN 'p' THEN 0 WHEN 'u' THEN 1 ELSE 2 END, con.conname;

-- 4) Show indexes, including unique indexes that may not be represented by
-- a table constraint.
SELECT
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'customer_problem_proposals'
ORDER BY indexname;

-- 5) Show any sequence attached to a primary-key column and its current
-- metadata (if visible to this SQL role).
WITH pk_columns AS (
  SELECT
    a.attname AS column_name,
    format_type(a.atttypid, a.atttypmod) AS column_type,
    pg_get_serial_sequence('public.customer_problem_proposals', a.attname) AS attached_sequence
  FROM pg_constraint con
  JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ordinality) ON true
  JOIN pg_attribute a
    ON a.attrelid = con.conrelid
   AND a.attnum = k.attnum
  WHERE con.conrelid = to_regclass('public.customer_problem_proposals')
    AND con.contype = 'p'
)
SELECT
  pk.column_name,
  pk.column_type,
  pk.attached_sequence,
  seq.data_type AS sequence_type,
  seq.start_value,
  seq.min_value,
  seq.max_value,
  seq.increment_by,
  seq.last_value,
  seq.cache_size,
  seq.cycle
FROM pk_columns pk
LEFT JOIN pg_sequences seq
  ON to_regclass(format('%I.%I', seq.schemaname, seq.sequencename))
   = to_regclass(pk.attached_sequence)
ORDER BY pk.column_name;

-- 6) If the primary key is a single integer column, copy its name from query 3
-- and run this read-only MAX query by replacing <PK_COLUMN_NAME> with the
-- exact identifier (without angle brackets):
--
-- SELECT MAX("<PK_COLUMN_NAME>") AS max_primary_key_value
-- FROM public.customer_problem_proposals;
--
-- Send the result rows from queries 1–5 (and query 6 if applicable).
-- Do not run the sequence-repair script until the PK definition and sequence
-- metadata show that it is a generated integer key with an attached sequence.
