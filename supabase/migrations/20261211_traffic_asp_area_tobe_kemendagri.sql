-- CustomerStudio V95
-- Adds the Master Kecamatan identity to the Area ASP TOBE cloud table.
-- Run once in Supabase SQL Editor, then PostgREST refreshes its schema cache.

ALTER TABLE IF EXISTS public.traffic_asp_area_tobe
  ADD COLUMN IF NOT EXISTS kemendagri text;

NOTIFY pgrst, 'reload schema';
