\set ON_ERROR_STOP on

-- Run only on a disposable empty PG17 database. The production policy routines
-- below are replayed against a minimal set of synthetic dependencies.
DO $$ BEGIN
  IF to_regclass('public.preliminary_policy_state') IS NOT NULL OR to_regclass('public.cost_items') IS NOT NULL THEN
    RAISE EXCEPTION 'Expected an empty disposable database';
  END IF;
END $$;

CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, is_active boolean, must_change_password boolean);
CREATE TABLE public.cost_items (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY, category text, subcategory text, item_code text UNIQUE,
  item_name text, unit text, cost_price numeric, default_margin_rate numeric, customer_name text, order_name text,
  is_material boolean, include_in_order_sheet boolean, sort_order integer, is_active boolean DEFAULT true,
  is_pending_new boolean DEFAULT false, draft_cost_price numeric, draft_margin_rate numeric, draft_is_active boolean
);
INSERT INTO auth.users VALUES ('20000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002');
INSERT INTO public.profiles VALUES
  ('20000000-0000-4000-8000-000000000001','admin',true,false),
  ('20000000-0000-4000-8000-000000000002','manager',true,false);
\ir ../../../supabase/migrations/20261105000000_preliminary_policy.sql
\ir ../../../supabase/migrations/20261126122300_bathroom_tile_v21_material_policy.sql
\ir ../../../supabase/migrations/20261201065258_wallpaper_base_roll_cost.sql

CREATE TEMP TABLE policy_fixture (legacy jsonb, current jsonb);
WITH manifest AS (SELECT public.and_os_preliminary_policy_manifest() AS m),
old AS (SELECT jsonb_build_object('schema',1,
  'prices',(SELECT jsonb_object_agg(k,1) FROM jsonb_array_elements_text(m->'prices') AS k)
    || '{"WALLPAPER_ROLL_BASE":31000}'::jsonb,
  'parameters',(SELECT jsonb_object_agg(k,1) FROM jsonb_array_elements_text(m->'parameters') AS k),
  'rules',(SELECT jsonb_object_agg(k,jsonb_build_object('value',1)) FROM jsonb_object_keys(m->'rules') AS k)) AS cfg FROM manifest)
INSERT INTO policy_fixture
SELECT cfg, jsonb_set(cfg,'{prices}',(cfg->'prices') ||
  '{"TILE_INSTALL_BOX":49000,"COUNTER_KS_SNOWFIELD_12":330000,"WALL_COVER_02":null,"WALL_COVER_08":85000}'::jsonb)
FROM old;
GRANT SELECT ON policy_fixture TO authenticated;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
SELECT public.save_preliminary_policy_draft(legacy,0,public.get_preliminary_policy_state()->>'master_hash') FROM policy_fixture;
SELECT public.publish_preliminary_policy(1,'Synthetic legacy policy');
RESET ROLE;

\ir ../../../supabase/migrations/20261202000100_managed_trade_prices.sql

DO $$
DECLARE cfg jsonb := (SELECT current FROM policy_fixture);
BEGIN
  IF NOT public.and_os_preliminary_policy_valid(cfg)
     OR NOT public.and_os_preliminary_policy_valid((SELECT legacy FROM policy_fixture))
     OR public.and_os_preliminary_policy_valid(jsonb_set(cfg,'{prices,TILE_INSTALL_BOX}','null'))
     OR public.and_os_preliminary_policy_valid(jsonb_set(cfg,'{prices,WALL_COVER_08}','100.5'))
     OR public.and_os_preliminary_policy_valid(jsonb_set(cfg,'{prices,WALL_COVER_08}','-1'))
     OR public.and_os_preliminary_policy_valid(jsonb_set(cfg,'{prices,UNREGISTERED_COST}','500'))
     OR has_function_privilege('authenticated','public.and_os_preliminary_policy_valid(jsonb)','EXECUTE')
     OR has_table_privilege('authenticated','public.preliminary_policy_versions','SELECT') THEN
    RAISE EXCEPTION 'Extended policy validator/permissions mismatch';
  END IF;
END $$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
DO $$
BEGIN
  PERFORM public.get_preliminary_policy_state();
  BEGIN
    PERFORM public.save_preliminary_policy_draft((SELECT current FROM policy_fixture),2,public.get_preliminary_policy_state()->>'master_hash');
    RAISE EXCEPTION 'Manager unexpectedly edited policy';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
SELECT public.save_preliminary_policy_draft(current,2,public.get_preliminary_policy_state()->>'master_hash') FROM policy_fixture;
SELECT public.publish_preliminary_policy(3,'Synthetic managed prices');
RESET ROLE;

DO $$
BEGIN
  IF (SELECT current_version FROM public.preliminary_policy_state) <> 2
     OR (SELECT config FROM public.preliminary_policy_versions WHERE version=1) IS DISTINCT FROM (SELECT legacy FROM policy_fixture)
     OR (SELECT config FROM public.preliminary_policy_versions WHERE version=2) IS DISTINCT FROM (SELECT current FROM policy_fixture) THEN
    RAISE EXCEPTION 'Published configuration or prior version changed unexpectedly';
  END IF;
END $$;
