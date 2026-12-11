-- Conflict-safe, field-level offline synchronization for CustomerStudio V95.
-- Each device records the time of the actual local edit. The server merges
-- different fields independently and keeps a tombstone for deletes.

CREATE TABLE IF NOT EXISTS public.v95_sync_row_versions (
  owner_id uuid NOT NULL,
  table_name text NOT NULL,
  pk_value text NOT NULL,
  baseline_updated_at timestamptz NOT NULL DEFAULT '-infinity'::timestamptz,
  field_versions jsonb NOT NULL DEFAULT '{}'::jsonb,
  row_deleted_at timestamptz,
  deleted_by text,
  PRIMARY KEY (owner_id, table_name, pk_value)
);

REVOKE ALL ON public.v95_sync_row_versions FROM anon, authenticated;

-- Capture a baseline for existing rows. A local edit made after this
-- migration can then be compared against the baseline even when the row has
-- never had an updated_at column.
DO $$
DECLARE
  v_table text;
  v_pk text;
  v_has_owner boolean;
BEGIN
  FOR v_table, v_pk IN
    SELECT * FROM (VALUES
      ('area_cover','id'),
      ('assignments','assignment_id'),
      ('customers','customer_code'),
      ('lpd_records','id'),
      ('move_route_history','id'),
      ('pw_area_adjustment_approval','id'),
      ('pw_area_history','id'),
      ('pw_area_map','id'),
      ('pw_exclusions','id'),
      ('pw_pw_review','id'),
      ('pw_range_settings','setting_key'),
      ('pw_records','id'),
      ('pw_runs','id'),
      ('pw_uploads','id'),
      ('sales','da_code'),
      ('sales_name_update_log','id')
    ) AS x(table_name, pk_name)
  LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      CONTINUE;
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name=v_table AND column_name='owner_id'
    ) INTO v_has_owner;
    IF NOT v_has_owner THEN
      CONTINUE;
    END IF;
    EXECUTE format(
      'INSERT INTO public.v95_sync_row_versions(owner_id,table_name,pk_value,baseline_updated_at)
       SELECT t.owner_id,%L,t.%I::text,
         COALESCE(NULLIF(to_jsonb(t)->>''updated_at'','''')::timestamptz,
                  NULLIF(to_jsonb(t)->>''created_at'','''')::timestamptz,now())
       FROM public.%I t
       WHERE t.owner_id IS NOT NULL
       ON CONFLICT(owner_id,table_name,pk_value) DO NOTHING',
      v_table, v_pk, v_table
    );
  END LOOP;

  -- Survey tables use a stable composite key, not their generated row id.
  FOREACH v_table IN ARRAY ARRAY['customer_survey_entries','customer_survey_history']
  LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      CONTINUE;
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name=v_table AND column_name='owner_id'
    ) INTO v_has_owner;
    IF NOT v_has_owner THEN
      CONTINUE;
    END IF;
    EXECUTE format(
      'INSERT INTO public.v95_sync_row_versions(owner_id,table_name,pk_value,baseline_updated_at)
       SELECT t.owner_id,%L,t.customer_code::text || ''|'' || t.survey_date::text,
         COALESCE(NULLIF(to_jsonb(t)->>''updated_at'','''')::timestamptz,
                  NULLIF(to_jsonb(t)->>''created_at'','''')::timestamptz,now())
       FROM public.%I t
       WHERE t.owner_id IS NOT NULL
       ON CONFLICT(owner_id,table_name,pk_value) DO NOTHING',
      v_table, v_table
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.v95_sync_apply_change(p_change jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_table text := p_change->>'table_name';
  v_op text := upper(COALESCE(p_change->>'operation','U'));
  v_pk jsonb := p_change->'pk_value';
  v_pk_text text;
  v_pk_column text;
  v_where text;
  v_code text;
  v_date text;
  v_client text := COALESCE(NULLIF(p_change->>'client_id',''),'unknown-device');
  v_changed_at timestamptz := COALESCE(NULLIF(p_change->>'client_updated_at','')::timestamptz,now());
  v_revision bigint := COALESCE(NULLIF(p_change->>'revision','')::bigint,0);
  v_snapshot jsonb := COALESCE(p_change->'row_snapshot','{}'::jsonb);
  v_patch jsonb := COALESCE(p_change->'patch','{}'::jsonb);
  v_version public.v95_sync_row_versions%ROWTYPE;
  v_server_row jsonb;
  v_field text;
  v_value jsonb;
  v_field_version jsonb;
  v_field_time timestamptz;
  v_field_client text;
  v_field_revision bigint;
  v_set_sql text := '';
  v_accepted jsonb := '{}'::jsonb;
  v_rejected jsonb := '[]'::jsonb;
  v_field_versions jsonb;
  v_result_row jsonb;
  v_insert_snapshot jsonb;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF v_table NOT IN (
    'area_cover','assignments','customers','lpd_records','move_route_history',
    'pw_area_adjustment_approval','pw_area_history','pw_area_map','pw_exclusions',
    'pw_pw_review','pw_range_settings','pw_records','pw_runs','pw_uploads',
    'sales','sales_name_update_log','customer_survey_entries','customer_survey_history'
  ) THEN
    RAISE EXCEPTION 'Table not allowed: %',v_table;
  END IF;
  IF v_op NOT IN ('U','D') THEN
    RAISE EXCEPTION 'Operation not allowed: %',v_op;
  END IF;
  IF v_pk IS NULL THEN
    RAISE EXCEPTION 'Missing primary key';
  END IF;

  IF v_table IN ('customer_survey_entries','customer_survey_history') THEN
    v_code := v_pk->>'customer_code';
    v_date := v_pk->>'survey_date';
    IF COALESCE(v_code,'')='' OR COALESCE(v_date,'')='' THEN
      RAISE EXCEPTION 'Survey composite key must include customer_code and survey_date';
    END IF;
    v_pk_text := v_code || '|' || v_date;
    v_where := 'owner_id=$1 AND customer_code=$2 AND survey_date::text=$3';
  ELSE
    v_pk_column := CASE v_table
      WHEN 'area_cover' THEN 'id'
      WHEN 'assignments' THEN 'assignment_id'
      WHEN 'customers' THEN 'customer_code'
      WHEN 'lpd_records' THEN 'id'
      WHEN 'move_route_history' THEN 'id'
      WHEN 'pw_area_adjustment_approval' THEN 'id'
      WHEN 'pw_area_history' THEN 'id'
      WHEN 'pw_area_map' THEN 'id'
      WHEN 'pw_exclusions' THEN 'id'
      WHEN 'pw_pw_review' THEN 'id'
      WHEN 'pw_range_settings' THEN 'setting_key'
      WHEN 'pw_records' THEN 'id'
      WHEN 'pw_runs' THEN 'id'
      WHEN 'pw_uploads' THEN 'id'
      WHEN 'sales' THEN 'da_code'
      WHEN 'sales_name_update_log' THEN 'id'
      ELSE NULL
    END;
    v_pk_text := v_pk #>> '{}';
    v_where := format('owner_id=$1 AND %I::text=$2',v_pk_column);
  END IF;

  INSERT INTO public.v95_sync_row_versions(owner_id,table_name,pk_value)
  VALUES(v_owner,v_table,v_pk_text)
  ON CONFLICT(owner_id,table_name,pk_value) DO NOTHING;
  SELECT * INTO v_version
  FROM public.v95_sync_row_versions
  WHERE owner_id=v_owner AND table_name=v_table AND pk_value=v_pk_text
  FOR UPDATE;

  IF v_table IN ('customer_survey_entries','customer_survey_history') THEN
    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s',v_table,v_where)
      INTO v_server_row USING v_owner,v_code,v_date;
  ELSE
    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s',v_table,v_where)
      INTO v_server_row USING v_owner,v_pk_text;
  END IF;

  IF v_op='D' THEN
    IF v_changed_at <= GREATEST(v_version.baseline_updated_at,COALESCE(v_version.row_deleted_at,'-infinity'::timestamptz)) THEN
      RETURN jsonb_build_object('ok',true,'deleted',false,'row',v_server_row,'rejected_fields',jsonb_build_array('__delete__'));
    END IF;
    IF v_table IN ('customer_survey_entries','customer_survey_history') THEN
      EXECUTE format('DELETE FROM public.%I WHERE %s',v_table,v_where) USING v_owner,v_code,v_date;
    ELSE
      EXECUTE format('DELETE FROM public.%I WHERE %s',v_table,v_where) USING v_owner,v_pk_text;
    END IF;
    UPDATE public.v95_sync_row_versions
      SET row_deleted_at=v_changed_at,deleted_by=v_client
      WHERE owner_id=v_owner AND table_name=v_table AND pk_value=v_pk_text;
    RETURN jsonb_build_object('ok',true,'deleted',true,'row',NULL,'rejected_fields','[]'::jsonb);
  END IF;

  IF v_version.row_deleted_at IS NOT NULL AND
     (v_changed_at < v_version.row_deleted_at OR
       (v_changed_at=v_version.row_deleted_at AND v_client<=COALESCE(v_version.deleted_by,''))) THEN
    RETURN jsonb_build_object('ok',true,'deleted',true,'row',NULL,'rejected_fields',jsonb_build_array('*'));
  END IF;

  IF v_server_row IS NULL THEN
    IF v_snapshot='{}'::jsonb THEN
      RETURN jsonb_build_object('ok',true,'deleted',false,'row',NULL,'rejected_fields','[]'::jsonb);
    END IF;
    v_insert_snapshot := v_snapshot || jsonb_build_object('owner_id',v_owner);
    IF v_table IN ('customer_survey_entries','customer_survey_history') THEN
      EXECUTE format(
        'INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I,$1)
         ON CONFLICT(owner_id,customer_code,survey_date) DO NOTHING',
        v_table,v_table
      ) USING v_insert_snapshot;
      EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s',v_table,v_where)
        INTO v_server_row USING v_owner,v_code,v_date;
    ELSE
      EXECUTE format(
        'INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I,$1)
         ON CONFLICT (%I) DO NOTHING',
        v_table,v_table,v_pk_column
      ) USING v_insert_snapshot;
      EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s',v_table,v_where)
        INTO v_server_row USING v_owner,v_pk_text;
    END IF;
    IF v_server_row IS NOT NULL THEN
      FOR v_field IN SELECT jsonb_object_keys(v_insert_snapshot)
      LOOP
        IF v_field NOT IN ('owner_id') THEN
          v_field_versions := COALESCE(v_version.field_versions,'{}'::jsonb)
            || jsonb_build_object(v_field,jsonb_build_object('ts',v_changed_at,'client',v_client,'rev',v_revision));
        END IF;
      END LOOP;
      UPDATE public.v95_sync_row_versions
        SET field_versions=COALESCE(v_field_versions,'{}'::jsonb),
            row_deleted_at=NULL,deleted_by=NULL
        WHERE owner_id=v_owner AND table_name=v_table AND pk_value=v_pk_text;
      RETURN jsonb_build_object('ok',true,'deleted',false,'row',v_server_row,'rejected_fields','[]'::jsonb);
    END IF;
  END IF;

  v_field_versions := COALESCE(v_version.field_versions,'{}'::jsonb);
  FOR v_field,v_value IN SELECT key,value FROM jsonb_each(v_patch)
  LOOP
    IF v_field='owner_id' OR
       (v_table IN ('customer_survey_entries','customer_survey_history') AND v_field IN ('customer_code','survey_date')) OR
       (v_table NOT IN ('customer_survey_entries','customer_survey_history') AND v_field=v_pk_column) OR
       NOT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema='public' AND table_name=v_table AND column_name=v_field
       ) THEN
      v_rejected := v_rejected || jsonb_build_array(v_field);
      CONTINUE;
    END IF;

    v_field_version := v_field_versions->v_field;
    v_field_time := COALESCE(NULLIF(v_field_version->>'ts','')::timestamptz,v_version.baseline_updated_at);
    v_field_client := COALESCE(v_field_version->>'client','');
    v_field_revision := COALESCE(NULLIF(v_field_version->>'rev','')::bigint,0);

    IF v_changed_at > v_field_time OR
       (v_changed_at=v_field_time AND (v_client>v_field_client OR
         (v_client=v_field_client AND v_revision>v_field_revision))) THEN
      v_accepted := v_accepted || jsonb_build_object(v_field,v_value);
      v_field_versions := v_field_versions || jsonb_build_object(
        v_field,jsonb_build_object('ts',v_changed_at,'client',v_client,'rev',v_revision)
      );
    ELSE
      v_rejected := v_rejected || jsonb_build_array(v_field);
    END IF;
  END LOOP;

  IF v_accepted <> '{}'::jsonb THEN
    SELECT string_agg(format('%I=(jsonb_populate_record(NULL::public.%I,$1)).%I',key,v_table,key),',')
      INTO v_set_sql
    FROM jsonb_object_keys(v_accepted) AS key;
    IF v_table IN ('customer_survey_entries','customer_survey_history') THEN
      EXECUTE format('UPDATE public.%I SET %s WHERE %s',v_table,v_set_sql,v_where)
        USING v_accepted,v_owner,v_code,v_date;
      EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s',v_table,v_where)
        INTO v_result_row USING v_owner,v_code,v_date;
    ELSE
      EXECUTE format('UPDATE public.%I SET %s WHERE %s',v_table,v_set_sql,v_where)
        USING v_accepted,v_owner,v_pk_text;
      EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s',v_table,v_where)
        INTO v_result_row USING v_owner,v_pk_text;
    END IF;
    v_server_row := v_result_row;
  END IF;

  UPDATE public.v95_sync_row_versions
    SET field_versions=v_field_versions,
        row_deleted_at=NULL,deleted_by=NULL
    WHERE owner_id=v_owner AND table_name=v_table AND pk_value=v_pk_text;

  RETURN jsonb_build_object('ok',true,'deleted',false,'row',v_server_row,'rejected_fields',v_rejected);
END;
$$;

CREATE OR REPLACE FUNCTION public.v95_sync_apply_batch(p_changes jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_change jsonb;
  v_results jsonb := '[]'::jsonb;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF jsonb_typeof(p_changes) <> 'array' THEN RAISE EXCEPTION 'p_changes must be a JSON array'; END IF;
  FOR v_change IN SELECT value FROM jsonb_array_elements(p_changes)
  LOOP
    v_result := public.v95_sync_apply_change(v_change);
    v_results := v_results || jsonb_build_array(v_result);
  END LOOP;
  RETURN v_results;
END;
$$;

REVOKE ALL ON FUNCTION public.v95_sync_apply_change(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.v95_sync_apply_batch(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.v95_sync_apply_change(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.v95_sync_apply_batch(jsonb) TO authenticated;
