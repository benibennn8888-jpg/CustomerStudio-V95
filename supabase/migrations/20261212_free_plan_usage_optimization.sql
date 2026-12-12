-- CustomerStudio V95: reduce Supabase database storage without deleting business data.
--
-- Evidence used (Supabase pg_stat_database.stats_reset = 2026-11-19):
--   The indexes below had idx_scan = 0 in the supplied pg_stat_user_indexes report.
--   They are route/geo helper indexes for local SQLite analytics or the abandoned
--   V96 branch; V95 performs these analytical reads against its local SQLite cache.
--   The commonly used assignments primary-key, owner-sort and customer indexes
--   are deliberately retained.
--
-- This migration only removes unused PostgreSQL index structures. It does NOT
-- delete or rewrite assignments, customers, survey records, sync changes, or
-- any other business rows. SQLite indexes in the V95 browser cache are untouched.

DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT s.indexrelid, s.indexrelname, s.idx_scan
    FROM pg_stat_user_indexes s
    WHERE s.schemaname = 'public'
      AND s.relname = 'assignments'
      AND s.indexrelname = ANY (ARRAY[
        'idx_assignments_pw_route_summary',
        'idx_assignments_pw_scope',
        'idx_assign_da',
        'idx_v96_assignments_geo_filter',
        'idx_v96_assignments_da_filter'
      ])
      AND s.idx_scan = 0
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %s', item.indexrelid::regclass);
    RAISE NOTICE 'Dropped unused PostgreSQL index: %', item.indexrelname;
  END LOOP;
END
$$;

ANALYZE public.assignments;
