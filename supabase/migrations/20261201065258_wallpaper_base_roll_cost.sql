BEGIN;

-- Add a master cost without editing stored estimates or published policies.
SELECT set_config('request.and_os_cost_rpc', 'on', true);
INSERT INTO public.cost_items
  (category, subcategory, item_code, item_name, unit, cost_price, default_margin_rate,
   customer_name, order_name, is_material, include_in_order_sheet, sort_order)
SELECT '도배', '자재', 'WALLPAPER_ROLL_BASE', '도배지 베이스 1롤', '롤', 31000,
  COALESCE((SELECT default_margin_rate FROM public.cost_items WHERE item_code='WALLPAPER_ROLL_BESTI'), 0.30),
  '벽지(베이스)', '도배지 베이스',
  true, COALESCE((SELECT include_in_order_sheet FROM public.cost_items WHERE item_code='WALLPAPER_ROLL_BESTI'), false),
  COALESCE((SELECT max(sort_order) + 1 FROM public.cost_items), 1);
SELECT set_config('request.and_os_cost_rpc', 'off', true);

ALTER FUNCTION public.and_os_preliminary_policy_valid(jsonb)
  RENAME TO and_os_preliminary_policy_valid_before_wallpaper_base;

CREATE FUNCTION public.and_os_preliminary_policy_valid(p_config jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE price jsonb := p_config #> '{prices,WALLPAPER_ROLL_BASE}';
BEGIN
  IF price IS NOT NULL THEN
    IF jsonb_typeof(price) <> 'number' THEN RETURN false; END IF;
    IF (price::text)::numeric NOT BETWEEN 0 AND 1000000000 THEN RETURN false; END IF;
  END IF;
  RETURN public.and_os_preliminary_policy_valid_before_wallpaper_base(
    p_config #- '{prices,WALLPAPER_ROLL_BASE}'
  );
END $$;

REVOKE ALL ON FUNCTION public.and_os_preliminary_policy_valid(jsonb),
  public.and_os_preliminary_policy_valid_before_wallpaper_base(jsonb) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
