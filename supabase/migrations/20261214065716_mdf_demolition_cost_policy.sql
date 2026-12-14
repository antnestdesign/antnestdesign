BEGIN;
SET LOCAL lock_timeout = '2s';

ALTER FUNCTION public.and_os_preliminary_policy_valid(jsonb)
  RENAME TO and_os_preliminary_policy_valid_before_mdf_cost;

CREATE FUNCTION public.and_os_preliminary_policy_valid(p_config jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  mdf jsonb := p_config #> '{prices,DEMO_FLOOR_MDF}';
BEGIN
  IF mdf IS NULL THEN
    RETURN public.and_os_preliminary_policy_valid_before_mdf_cost(p_config);
  END IF;
  IF pg_column_size(p_config) > 150000 OR jsonb_typeof(mdf) <> 'number' THEN
    RETURN false;
  END IF;
  IF (mdf::text)::numeric NOT BETWEEN 0 AND 1000000000 THEN
    RETURN false;
  END IF;
  RETURN public.and_os_preliminary_policy_valid_before_mdf_cost(p_config #- '{prices,DEMO_FLOOR_MDF}');
END $$;

REVOKE ALL ON FUNCTION public.and_os_preliminary_policy_valid(jsonb),
  public.and_os_preliminary_policy_valid_before_mdf_cost(jsonb) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
