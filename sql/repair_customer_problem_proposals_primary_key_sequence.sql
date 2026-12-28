-- Repair the generated primary-key sequence for customer_problem_proposals.
-- Run this in the PostgreSQL/Supabase SQL Editor with an admin/owner role.
-- Safe-guarded: it does NOT delete or update proposal rows. It discovers the
-- actual single-column integer primary key and its attached serial/identity
-- sequence. If the table uses a UUID, composite key, or has no attached
-- sequence, it stops with an explanatory error and does not guess.

BEGIN;

-- Block concurrent writes while the sequence is synchronized with committed rows.
LOCK TABLE public.customer_problem_proposals IN SHARE ROW EXCLUSIVE MODE;

-- Diagnostic: show the primary-key column, type, default and attached sequence.
SELECT
  a.attname AS primary_key_column,
  format_type(a.atttypid, a.atttypmod) AS primary_key_type,
  pg_get_expr(d.adbin, d.adrelid) AS column_default,
  a.attidentity AS identity_kind,
  pg_get_serial_sequence('public.customer_problem_proposals', a.attname) AS attached_sequence
FROM pg_constraint c
JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality) ON true
JOIN pg_attribute a
  ON a.attrelid = c.conrelid
 AND a.attnum = k.attnum
LEFT JOIN pg_attrdef d
  ON d.adrelid = a.attrelid
 AND d.adnum = a.attnum
WHERE c.conrelid = 'public.customer_problem_proposals'::regclass
  AND c.contype = 'p'
ORDER BY k.ordinality;

DO $repair$
DECLARE
  v_table regclass := 'public.customer_problem_proposals'::regclass;
  v_pk_columns text[];
  v_pk_column text;
  v_pk_type text;
  v_sequence text;
  v_max_id bigint;
BEGIN
  SELECT array_agg(a.attname ORDER BY k.ordinality)
    INTO v_pk_columns
  FROM pg_constraint c
  JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality) ON true
  JOIN pg_attribute a
    ON a.attrelid = c.conrelid
   AND a.attnum = k.attnum
  WHERE c.conrelid = v_table
    AND c.contype = 'p';

  IF COALESCE(cardinality(v_pk_columns), 0) <> 1 THEN
    RAISE EXCEPTION
      'Repair dihentikan: primary key customer_problem_proposals bukan satu kolom. Tidak ada perubahan sequence.';
  END IF;

  v_pk_column := v_pk_columns[1];

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_pk_type
  FROM pg_attribute a
  WHERE a.attrelid = v_table
    AND a.attname = v_pk_column
    AND NOT a.attisdropped;

  IF v_pk_type NOT IN ('smallint', 'integer', 'bigint') THEN
    RAISE EXCEPTION
      'Repair dihentikan: primary key kolom % bertipe %, bukan integer. Tidak ada perubahan data.',
      v_pk_column, v_pk_type;
  END IF;

  v_sequence := pg_get_serial_sequence(v_table::text, v_pk_column);
  IF v_sequence IS NULL THEN
    RAISE EXCEPTION
      'Repair dihentikan: tidak ditemukan sequence serial/identity yang terhubung ke kolom primary key %. Periksa default kolom sebelum mengubah skema.',
      v_pk_column;
  END IF;

  EXECUTE format(
    'SELECT COALESCE(MAX(%I), 0)::bigint FROM %s',
    v_pk_column,
    v_table
  ) INTO v_max_id;

  -- If the table is empty, nextval must return 1. Otherwise, nextval returns MAX(pk)+1.
  PERFORM setval(
    v_sequence::regclass,
    GREATEST(v_max_id, 1),
    v_max_id > 0
  );

  RAISE NOTICE
    'Sequence % berhasil disinkronkan untuk kolom %. MAX(primary key)=%; next generated value=%.',
    v_sequence, v_pk_column, v_max_id, GREATEST(v_max_id, 1) + CASE WHEN v_max_id > 0 THEN 1 ELSE 0 END;
END
$repair$;

COMMIT;
