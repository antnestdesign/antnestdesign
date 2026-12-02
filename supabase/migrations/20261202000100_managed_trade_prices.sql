BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';

ALTER FUNCTION public.and_os_preliminary_policy_valid(jsonb)
  RENAME TO and_os_preliminary_policy_valid_before_managed_prices;

-- Accept the current price fields without modifying old drafts or saved policies.
CREATE FUNCTION public.and_os_preliminary_policy_valid(p_config jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  price_keys constant text[] := ARRAY[
    'DEMO_EXPANSION_LIVING', 'DEMO_EXPANSION_LIVING_SALE', 'DEMO_EXPANSION_ROOM', 'DEMO_EXPANSION_ROOM_SALE', 'DEMO_V2_PARTITION',
    'DEMO_V2_KITCHEN', 'DEMO_V2_COUNTER', 'DEMO_V2_CABINET', 'DEMO_V2_ENTRY', 'DEMO_V2_DOOR',
    'DEMO_V2_DOOR_SET', 'DEMO_V2_LIGHTS_UP_TO40', 'DEMO_V2_LIGHTS_OVER40', 'DEMO_V2_BATH_FULL', 'DEMO_V2_BATH_FIXTURES',
    'DEMO_V2_BATH_TUB', 'DEMO_V2_BATH_OVERLAY', 'ELEC_V2_RECESSED', 'ELEC_V2_SWITCH', 'TILE_BOX_ARA_1200',
    'TILE_BOX_ARA_600', 'TILE_BOX_EKR_1200', 'TILE_BOX_EKR_600', 'TILE_BOX_LT_1200', 'TILE_BOX_LT_600',
    'TILE_INSTALL_BOX', 'TILE_BATH_MINIMUM', 'TILE_JOLLY_CUT', 'BATH_DRY_VANITY_PS', 'COUNTER_AREA_HIMACS',
    'COUNTER_AREA_CERAMIC', 'COUNTER_AREA_KHANSTONE_12', 'COUNTER_AREA_KHANSTONE_20', 'COUNTER_KS_SNOWFIELD_12', 'COUNTER_KS_SNOWFIELD_20',
    'COUNTER_KS_DENVER_12', 'COUNTER_KS_DENVER_20', 'COUNTER_KS_LUNA_WHITE_12', 'COUNTER_KS_LUNA_WHITE_20', 'COUNTER_KS_ASH_CONCRETE_12',
    'COUNTER_KS_ASH_CONCRETE_20', 'COUNTER_KS_LUNA_SHADOW_12', 'COUNTER_KS_LUNA_SHADOW_20', 'COUNTER_KS_EDEN_12', 'COUNTER_KS_EDEN_20',
    'COUNTER_KS_EDEN_GRAY_12', 'COUNTER_KS_EDEN_GRAY_20', 'COUNTER_KS_PATAGONIA_12', 'COUNTER_KS_PATAGONIA_20', 'COUNTER_KS_CREMOSA_12',
    'COUNTER_KS_CREMOSA_20', 'COUNTER_KS_CRISTALLO_12', 'COUNTER_KS_CRISTALLO_20', 'COUNTER_KS_MATTERHORN_12', 'COUNTER_KS_MATTERHORN_20',
    'COUNTER_KS_BOA_VISTA_12', 'COUNTER_KS_BOA_VISTA_20', 'FURN_DOOR_TALL', 'FURN_DOOR_SMALL', 'FURN_DOOR_MEDIUM',
    'FURN_DOOR_MOLDING', 'FINISH_V2_CARRY', 'WALL_COVER_01', 'WALL_COVER_02', 'WALL_COVER_03',
    'WALL_COVER_04', 'WALL_COVER_05', 'WALL_COVER_06', 'WALL_COVER_07', 'WALL_COVER_08',
    'WALL_COVER_09', 'WALL_COVER_10', 'WALL_COVER_11', 'WALL_COVER_12', 'WALL_COVER_13',
    'WALL_COVER_14', 'WALL_COVER_15', 'WALL_COVER_16', 'WALL_COVER_17'
  ];
  nullable_keys constant text[] := ARRAY['WALL_COVER_02', 'WALL_COVER_04', 'WALL_COVER_05'];
  price record;
  amount numeric;
BEGIN
  IF p_config IS NULL OR jsonb_typeof(p_config->'prices') IS DISTINCT FROM 'object'
     OR pg_column_size(p_config)>150000 THEN RETURN false; END IF;
  FOR price IN SELECT key, value FROM jsonb_each(p_config->'prices') WHERE key=ANY(price_keys) LOOP
    IF price.value = 'null'::jsonb AND price.key = ANY(nullable_keys) THEN CONTINUE; END IF;
    IF jsonb_typeof(price.value) <> 'number' THEN RETURN false; END IF;
    amount := (price.value::text)::numeric;
    IF amount NOT BETWEEN 0 AND 1000000000 THEN RETURN false; END IF;
    IF starts_with(price.key, 'WALL_COVER_') AND trunc(amount) <> amount THEN RETURN false; END IF;
  END LOOP;
  RETURN public.and_os_preliminary_policy_valid_before_managed_prices(
    jsonb_set(p_config, '{prices}', (p_config->'prices') - price_keys)
  );
END $$;

REVOKE ALL ON FUNCTION public.and_os_preliminary_policy_valid(jsonb),
  public.and_os_preliminary_policy_valid_before_managed_prices(jsonb) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
