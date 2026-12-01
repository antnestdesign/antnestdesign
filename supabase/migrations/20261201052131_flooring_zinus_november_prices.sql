BEGIN;

ALTER TABLE public.os_flooring_products ALTER COLUMN loss_percent SET DEFAULT 0;

CREATE TEMP TABLE november_flooring_changes (
  sku text PRIMARY KEY,
  billing_unit text NOT NULL,
  supplier_pyeong_m2 numeric,
  pack_m2 numeric,
  supply_cost integer NOT NULL,
  source_notes text NOT NULL,
  width_mm numeric,
  length_mm numeric
) ON COMMIT DROP;

INSERT INTO november_flooring_changes VALUES
  ('kg-grand165', 'BOX', NULL, 3.17, 118000, '', NULL, NULL),
  ('kg-nouveau215', 'BOX', NULL, 3.12, 150000, '운임 100,000원 별도', NULL, NULL),
  ('kg-piante-del-arbo', 'PYEONG', 3.24, NULL, 1150000, '단판 4mm / 운임·양중 별도 / 박스 면적 미기재', NULL, NULL),
  ('nass-sgw318b', 'PYEONG', 3.24, 2.166, 310000, '프리미엄오크 / 단판 2mm / 운임·양중 별도', NULL, NULL),
  ('eg-green230', 'PYEONG', 3.24, 2.79, 165000, '운임·양중 별도', NULL, NULL),
  ('nass-orvo', 'BOX', NULL, 3.168, 180000, '운임·양중 별도', NULL, NULL),
  ('dh-jin-square', 'BOX', NULL, 3.19, 135000, '그란데스퀘어 8종 정각', NULL, NULL),
  ('dh-jin-square-rect', 'BOX', NULL, 3.26, 135000, '그란데스퀘어 8종 직각', NULL, NULL),
  ('dh-jin-square805', 'BOX', NULL, 3.24, 150000, '', NULL, NULL),
  ('olg-loca', 'BOX', NULL, 3.18, 120000, '', 398, 800),
  ('olg-loca-square', 'BOX', NULL, 3.24, 135000, '', NULL, NULL),
  ('olg-loca-premium', 'PYEONG', 3.24, 2.89, 135000, '', NULL, 1205),
  ('kg-blond-order', 'PYEONG', 3.24, 2.78, 163000, '운임·양중 별도', NULL, NULL),
  ('kg-marvel-muse', 'PYEONG', 3.24, 2.83, 140000, '공급사 로스 15~20% 전후', NULL, NULL),
  ('kg-marvel-deuce-brick', 'PYEONG', 3.24, 2.89, 168000, '공급사 로스 15~20% 전후', NULL, NULL),
  ('kg-marvel-deuce-straight', 'PYEONG', 3.24, 2.89, 173000, '공급사 로스 15~20% 전후', NULL, NULL),
  ('kg-nobless-light240', 'PYEONG', 3.24, 2.112, 420000, '단판 4mm / 운임·양중 별도', NULL, NULL),
  ('kg-nobless-white240', 'PYEONG', 3.24, 2.112, 420000, '단판 4mm / 운임·양중 별도', NULL, NULL),
  ('kg-nobless-antique-uv240', 'PYEONG', 3.24, 2.112, 420000, '단판 4mm / 운임·양중 별도', NULL, NULL),
  ('kg-nobless-herringbone-oak', 'PYEONG', 3.24, 1.08, 260000, '단판 3mm / 운임·양중 별도', NULL, NULL),
  ('parts-panorama240', 'PYEONG', 3.24, 2.112, 250000, '단판 1.2mm / 운임·양중 별도', NULL, NULL),
  ('dh-baum190', 'PYEONG', 3.24, 2.88, 300000, '단판 2mm / 운임·양중 별도', NULL, NULL),
  ('nova-acro-k', 'PYEONG', 3.24, 2.166, 350000, '단판 3mm / 운임·양중 별도', NULL, NULL),
  ('lx-editone600-square', 'PYEONG', 3.24, 1.44, 150000, '운임·매쉬 및 지정 부자재 별도', NULL, NULL),
  ('dh-origin', 'BOX', NULL, 3.192, 110000, '', 95, NULL),
  ('dm-wood14-abc240-premium', 'PYEONG', 3.24, 2.112, 280000, '단판 1.2mm / 운임·양중 별도', NULL, NULL);

DO $verify$
BEGIN
  IF EXISTS (
    SELECT FROM november_flooring_changes AS changes
    LEFT JOIN public.os_flooring_products AS product USING (sku)
    WHERE product.sku IS NULL
  ) THEN
    RAISE EXCEPTION 'Missing a prerequisite flooring SKU for the November schedule';
  END IF;
END $verify$;

UPDATE public.os_flooring_products AS product
SET billing_unit = changes.billing_unit,
    supplier_pyeong_m2 = changes.supplier_pyeong_m2,
    pack_m2 = changes.pack_m2,
    supply_cost = changes.supply_cost,
    width_mm = COALESCE(changes.width_mm, product.width_mm),
    length_mm = COALESCE(changes.length_mm, product.length_mm),
    source_version = 'zinus-2026-11-20',
    source_notes = changes.source_notes,
    -- The 15-20% note spans these three rows in both schedules.
    loss_percent = CASE WHEN product.sku IN
      ('kg-marvel-muse', 'kg-marvel-deuce-brick', 'kg-marvel-deuce-straight') THEN 15 ELSE 0 END,
    revision = product.revision + 1
FROM november_flooring_changes AS changes
WHERE product.sku = changes.sku;

-- The latest source names the species individually. Retain the old key for history.
UPDATE public.os_flooring_products
SET active = false, loss_percent = 0, revision = revision + 1
WHERE sku = 'kg-prestige-other-species' AND (active OR loss_percent <> 0);

UPDATE public.os_flooring_products AS product
SET loss_percent = 0, revision = product.revision + 1
WHERE product.loss_percent <> 0
  AND NOT EXISTS (SELECT FROM november_flooring_changes AS changes WHERE changes.sku = product.sku);

INSERT INTO public.os_flooring_products
  (sku, brand, product_group, official_name, short_name, width_mm, length_mm, thickness_mm,
   pack_m2, billing_unit, supplier_pyeong_m2, supply_cost, source_version, source_notes)
VALUES
  ('kg-arc-order', '구정마루', '초광폭 강마루', '아크 주문 곧은결·무늬결 A·B 혼합', '아크 주문', 290, 2420, 8.7, 2.807, 'PYEONG', 3.24, 175000, 'zinus-2026-11-20', '운임·양중 별도'),
  ('kg-prestige-ash', '구정마루', '천연마루', '프레스티지 애쉬', '프레스티지 애쉬', 142, 1200, 8.7, 3.07, 'BOX', NULL, 150000, 'zinus-2026-11-20', '단판 0.6mm'),
  ('hs-skin165', '한솔마루', '촉감마루', '스킨플로어 165', '스킨플로어 165', 165, 1205, 7.2, 3.18, 'BOX', NULL, 125000, 'zinus-2026-11-20', '아토피협회 인증'),
  ('nass-sgw318', '성원 NASS', '원목마루', '14T SGW14-318 프리미엄오크', '14T SGW14-318 프리미엄오크', 190, 1900, 14, 2.166, 'PYEONG', 3.24, 360000, 'zinus-2026-11-20', '단판 3mm / 운임·양중 별도'),
  ('dm-wood12-teak', '디앤메종', '12T 원목마루', '12T 티크브러쉬', '12T 티크브러쉬', 190, 1900, 12, 2.527, 'PYEONG', 3.24, 400000, 'zinus-2026-11-20', '단판 2mm / 운임·양중 별도'),
  ('eg-callistone600', '이건마루', '타일형 강마루', '칼리스톤 600', '칼리스톤 600', 597, 597, 8.5, 3.20, 'BOX', NULL, 145000, 'zinus-2026-11-20', '구형 그린597과 두께 구분'),
  ('eg-callistone800', '이건마루', '타일형 강마루', '칼리스톤 800', '칼리스톤 800', 395, 800, 8.5, 3.16, 'BOX', NULL, 130000, 'zinus-2026-11-20', ''),
  ('eg-callistone1200', '이건마루', '타일형 강마루', '칼리스톤 1200', '칼리스톤 1200', 597, 1205, 8.5, 2.88, 'PYEONG', 3.24, 165000, 'zinus-2026-11-20', '개정표에 시공 방식 및 로스 미기재'),
  ('nova-flo190', '노바마루', '우드형 강마루', '플로 (FLO) 190', '플로 190', 190, 1600, 7.5, 3.04, 'BOX', NULL, 140000, 'zinus-2026-11-20', '운임 100,000원 별도');

COMMIT;
