-- CustomerStudio V95: lower Turso Free Rows Read.
-- Safe/idempotent: creates only indexes; does not modify or delete business rows.
-- Run once against the SAME Turso database configured in Cloudflare Worker.
--
-- Why: the Worker scopes all table reads by owner_id. Composite indexes let
-- keyset-paged reads seek directly to the next page instead of repeatedly
-- scanning and sorting the tenant's full table.

CREATE INDEX IF NOT EXISTS idx_v95_qread_app_settings_owner_pk ON app_settings(owner_id, setting_key);
CREATE INDEX IF NOT EXISTS idx_v95_qread_area_cover_owner_pk ON area_cover(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_assignments_owner_pk ON assignments(owner_id, assignment_id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_lb_entries_owner_pk ON customer_lb_entries(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_photos_owner_pk ON customer_photos(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_problem_proposals_owner_pk ON customer_problem_proposals(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_survey_entries_owner_pk ON customer_survey_entries(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_survey_history_owner_pk ON customer_survey_history(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customers_owner_pk ON customers(owner_id, customer_code);
CREATE INDEX IF NOT EXISTS idx_v95_qread_lpd_records_owner_pk ON lpd_records(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_master_kecamatan_owner_pk ON master_kecamatan(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_move_route_history_owner_pk ON move_route_history(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_area_adjustment_approval_owner_pk ON pw_area_adjustment_approval(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_area_history_owner_pk ON pw_area_history(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_area_map_owner_pk ON pw_area_map(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_exclusions_owner_pk ON pw_exclusions(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_pw_review_owner_pk ON pw_pw_review(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_range_settings_owner_pk ON pw_range_settings(owner_id, setting_key);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_records_owner_pk ON pw_records(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_runs_owner_pk ON pw_runs(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_pw_uploads_owner_pk ON pw_uploads(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_sales_owner_pk ON sales(owner_id, da_code);
CREATE INDEX IF NOT EXISTS idx_v95_qread_sales_name_update_log_owner_pk ON sales_name_update_log(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_asp_owner_pk ON traffic_asp(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_asp_area_owner_pk ON traffic_asp_area(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_asp_area_tobe_owner_pk ON traffic_asp_area_tobe(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_asp_tobe_owner_pk ON traffic_asp_tobe(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_da_cover_owner_pk ON traffic_da_cover(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_dbll_sample_owner_pk ON traffic_dbll_sample(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_plan_dbll_source_owner_pk ON traffic_plan_dbll_source(owner_id, plan_id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_plan_items_owner_pk ON traffic_plan_items(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_traffic_plans_owner_pk ON traffic_plans(owner_id, id);

-- Dashboard enrichment and targeted survey/photo lookups.
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_photos_owner_quality
  ON customer_photos(owner_id, photo_type, is_latest, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_survey_history_owner_date
  ON customer_survey_history(owner_id, survey_date, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_survey_entries_owner_customer_date
  ON customer_survey_entries(owner_id, customer_code, survey_date);
CREATE INDEX IF NOT EXISTS idx_v95_qread_customer_lb_owner_customer
  ON customer_lb_entries(owner_id, customer_code);

-- Reorder/duplicate-check lookups and change-feed polling.
CREATE INDEX IF NOT EXISTS idx_v95_qread_assignments_owner_customer_da
  ON assignments(owner_id, customer_code, da_code);
CREATE INDEX IF NOT EXISTS idx_v95_qread_assignments_owner_sort
  ON assignments(owner_id, customer_sort_order, assignment_id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_sync_changes_owner_id
  ON v95_sync_changes(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_v95_qread_user_access_user_id
  ON v95_user_access(user_id);

-- Optional diagnostics: expected plans should mention idx_v95_qread_* indexes.
EXPLAIN QUERY PLAN
SELECT assignment_id FROM assignments
WHERE owner_id=(SELECT owner_id FROM v95_user_access LIMIT 1)
ORDER BY assignment_id LIMIT 1000;

EXPLAIN QUERY PLAN
SELECT id FROM v95_sync_changes
WHERE owner_id=(SELECT owner_id FROM v95_user_access LIMIT 1) AND id>0
ORDER BY id LIMIT 1000;
