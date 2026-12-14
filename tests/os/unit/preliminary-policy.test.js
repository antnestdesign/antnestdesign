import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createEstimateCalculation} from '../../../app/api/os/_lib/calculation/calculator/estimate-core.js';
import {defaultPolicy,validatePolicy,evaluateExpression,policyCatalog} from '../../../app/api/os/_lib/calculation/preliminary-policy.js';
import {PRELIMINARY_POLICY_EXAMPLES} from '../../../app/api/os/_lib/calculation/preliminary-policy-examples.js';
import {MANAGED_TRADE_PRICES} from '../../../app/api/os/_lib/calculation/managed-trade-prices.js';
const base=()=>defaultPolicy(createEstimateCalculation().policyDefaults());
const run=(inputs,policy)=>{const c=createEstimateCalculation({preliminaryPolicy:policy});const r=c.calculate(c.readState(inputs));return {r,groups:c.groupedCustomerItems(r.details,r.quoteLines)};};
test('all master bindings plus supplemental prices and rule entries have concrete baseline values',()=>{
 const p=base();expect(()=>validatePolicy(p)).not.toThrow();expect(Object.entries(p.prices).filter(([,v])=>!Number.isFinite(v)).map(([key])=>key)).toEqual(['WALL_COVER_02','WALL_COVER_04','WALL_COVER_05']);expect(policyCatalog().prices).toHaveLength(113+MANAGED_TRADE_PRICES.length);
});
test.each([
 {sectionDemolitionEnabled:true,demolitionBasicEnabled:true,demolitionBasicArea:'34',demolitionFloorEnabled:true,areaPyeong:'34'},
 {sectionWallpaperEnabled:true,wallpaperPreset:'p20',wallpaperBaseCoatEnabled:true,wallpaperPublicWallLengthM:'30000',wallpaperRoomWallLengthM:'20000',areaPyeong:'32'},
 {sectionFilmEnabled:true,filmPreset:'p30',filmMaterialLengthM:'30000'},
 {sectionBathroomEnabled:true,bathroomUnits:'2',tileEnabled:true,bathroomMasonryWallUnits:'1',bathroomFixtureGrade:'premium'},
 {sectionFurnitureEnabled:true,baseEnabled:true,lowerCabinetM:'4500',baseT3Units:'2',islandEnabled:true,islandM:'3100',islandDepthMm:'900'},
 {sectionCarpentryEnabled:true,carpentryCostMode:'assembly-v1',carpentryCofferType:'new',carpentryCofferUnits:'2',carpentryArtwallM:'3000',carpentryTvUnits:'1'},
 {sectionFinishEnabled:true,generalWasteEnabled:true,interiorProtectionEnabled:true,moveInCleaningEnabled:true,existingPipeCleaningEnabled:true},
])('baseline policy keeps the original money and customer output: %j',inputs=>{
 const a=run(inputs),b=run(inputs,base());expect(b.r.directCost).toBe(a.r.directCost);expect(b.r.customerRevenue).toBe(a.r.customerRevenue);expect(b.groups).toEqual(a.groups);
});
test('wallpaper labor, demolition and film material are actual engine settings',()=>{
 const p=base();p.rules['wallpaper.p20.basic']={value:8};p.prices.BASIC_DEMOLITION_NORMAL=90000;p.prices.FILM_WOOD=320000;
 expect(run({sectionWallpaperEnabled:true,wallpaperPreset:'p20'},p).r.details.find(d=>d.item==='도배 인건비').cost).toBe(8*p.prices.WALLPAPER_LABOR);
 expect(run({sectionDemolitionEnabled:true,demolitionBasicEnabled:true,demolitionBasicArea:'2'},p).r.directCost).toBe(180000);
 expect(run({sectionFilmEnabled:true,filmMaterialLengthM:'1000'},p).r.details.find(d=>d.item.startsWith('필름 자재')).unitPrice).toBe(320000);
});
test('the formula evaluator has no arbitrary code, unknown inputs or zero division',()=>{
 for(const node of[{operator:'eval',args:[]},{variable:'constructor'},{operator:'divide',args:[{value:1},{value:0}]}]){const p=base();p.rules['wallpaper.p20.basic']=node;expect(()=>validatePolicy(p)).toThrow();}
 expect(()=>evaluateExpression({operator:'divide',args:[{value:1},{value:0}]},{})).toThrow();
 const p=base();p.rules['bom.coffer.WOOD_LABOR_WORKER']={value:9};expect(()=>validatePolicy(p)).toThrow(/동일한 품수/);
});
test('zero price is an explicit value under the new policy, not a request for the old fallback',()=>{
 const p=base(),inputs={sectionWallpaperEnabled:true};const old=run(inputs,p);p.prices.WALLPAPER_LABOR=0;const next=run(inputs,p);expect(next.r.directCost).toBe(old.r.directCost-5*base().prices.WALLPAPER_LABOR);expect(next.r.details.some(d=>d.item==='도배 인건비')).toBe(false);
});
test.each(PRELIMINARY_POLICY_EXAMPLES)('standard comparison preserves original amounts: $label',sample=>{
 const old=run(sample.inputs),next=run(sample.inputs,base());expect(next.r.directCost).toBe(old.r.directCost);expect(next.groups).toEqual(old.groups);
});
test('an unregistered price cannot silently become zero or the old default',()=>{const p=base();p.prices.FILM_WOOD=null;expect(()=>validatePolicy(p)).toThrow(/미등록/);});
test('large but finite formula output cannot create an unsafe currency amount',()=>{const p=base();p.rules['wallpaper.p20.basic']={value:1000000000};expect(()=>run({sectionWallpaperEnabled:true},p)).toThrow(/허용 범위/);});
test('the database manifest and its price extensions match the server catalog exactly',()=>{
 const sql=readFileSync('supabase/migrations/20261105000000_preliminary_policy.sql','utf8');
 const manifest=JSON.parse(sql.match(/SELECT '([^']+)'::jsonb \$manifest\$/)[1]),catalog=policyCatalog();
 const extension=readFileSync('supabase/migrations/20261126122300_bathroom_tile_v21_material_policy.sql','utf8');
 const wallpaper=readFileSync('supabase/migrations/20261201065258_wallpaper_base_roll_cost.sql','utf8');
 const wallpaperKey=wallpaper.match(/p_config #- '\{prices,([^}]+)\}'/)[1];
 const managed=readFileSync('supabase/migrations/20261202000100_managed_trade_prices.sql','utf8');
 const mdf=readFileSync('supabase/migrations/20261214065716_mdf_demolition_cost_policy.sql','utf8');
 const mdfKey=mdf.match(/p_config #- '\{prices,([^}]+)\}'/)[1];
 const managedKeys=area=>Array.from(managed.match(new RegExp(`${area}_keys constant text\\[\\] := ARRAY\\[([^\\]]+)\\]`))[1].matchAll(/'([^']+)'/g),entry=>entry[1]);
 const keys=area=>Array.from(extension.match(new RegExp(`v_${area}_keys constant text\\[\\] := ARRAY\\[([^\\]]+)\\]`))[1].matchAll(/'([^']+)'/g),entry=>entry[1]);
 expect(managedKeys('nullable')).toEqual(MANAGED_TRADE_PRICES.filter(f=>f.nullable).map(f=>f.key));
 expect({prices:[...manifest.prices,...keys('price'),wallpaperKey,...managedKeys('price'),mdfKey].sort(),parameters:[...manifest.parameters,...keys('coverage')].sort(),rules:manifest.rules})
   .toEqual({prices:catalog.prices.map(f=>f.key).sort(),parameters:catalog.parameters.map(f=>f.key).sort(),rules:Object.fromEntries(catalog.rules.map(r=>[r.key,Object.keys(r.variables)]))});
});

test('newly managed costs retain the old defaults on older snapshots and follow published prices on fresh estimates',()=>{
 const saved=base(),updated=base();
 for(const field of MANAGED_TRADE_PRICES)delete saved.prices[field.key];
 Object.assign(updated.prices,{TILE_BOX_ARA_600:20000,TILE_INSTALL_BOX:50000,TILE_BATH_MINIMUM:800000,TILE_JOLLY_CUT:480000,
  BATH_DRY_VANITY_PS:323000,COUNTER_KS_SNOWFIELD_20:375000,COUNTER_AREA_HIMACS:222000,COUNTER_AREA_CERAMIC:550000,
  DEMO_EXPANSION_LIVING:4700000,DEMO_EXPANSION_LIVING_SALE:6100000,DEMO_V2_PARTITION:125000,
  ELEC_V2_RECESSED:30000,FURN_DOOR_TALL:81000,FINISH_V2_CARRY:1600000});
 const input={tradeFormulaVersion:'v2',sectionDemolitionEnabled:true,expansionLiving:true,expansionPartitionMm:'1000',sectionElectricalEnabled:true,electricalMode:'partial',electricRecessed:'1',
  sectionBathroomEnabled:true,bathroomUnits:'1',tileEnabled:true,bathroomTileRooms:JSON.stringify([{wallLengthMm:0,floorArea:4,wallTile:'',floorTile:'ara-600',labor:true,jolly:true}]),
  nonBathroomTileEnabled:true,nonBathroomTileArea:'10',nonBathroomTileProduct:'ara-600',
  dryVanityEnabled:true,dryVanityCabinetType:'foam',dryVanityLengthMm:'900',dryVanityCountertop:'himacs',
  sectionFurnitureEnabled:true,baseEnabled:true,baseCountertopEnabled:true,lowerCabinetM:'1000',baseCountertop:'khanstone',baseCounterThickness:'20',baseKhanstoneProduct:'snowfield',
  islandEnabled:true,islandM:'1000',islandDepthMm:'700',islandCountertop:'ceramic',furnitureTallDoors:'1',sectionFinishEnabled:true,carrySelected:true,carryFloor:'2',carryNoElevator:true};
 const baseline=run(input,base()),old=run(input,saved),next=run(input,updated);
 expect(old.r.details).toEqual(baseline.r.details);
 expect(Object.keys(saved.prices)).not.toContain('TILE_INSTALL_BOX');
 const row=pattern=>next.r.details.find(detail=>pattern.test(detail.item));
 expect(row(/^거실 확장$/)).toMatchObject({cost:4700000,customerRevenue:6100000});
 expect(row(/^가벽철거$/).cost).toBe(125000);
 expect(row(/^매입등 추가/).cost).toBe(30000);
 expect(row(/^욕실 1 타일 자재/).cost).toBe(80000);
 expect(row(/^욕실 1 타일 시공/).cost).toBe(800000);
 expect(row(/^욕실 1 졸리컷/).cost).toBe(480000);
 expect(row(/^욕실 외 타일 자재/).cost).toBe(160000);
 expect(row(/^욕실 외 타일 시공/).cost).toBe(350000);
 expect(row(/^건식세면대 PS/).cost).toBe(969000);
 expect(row(/^건식세면대 상판/).cost).toBe(199800);
 expect(row(/^상하부장 상판.*스노우필드/).cost).toBe(375000);
 expect(row(/^아일랜드 상판.*세라믹/).cost).toBe(550000);
 expect(row(/^키큰장 문짝 교체/).cost).toBe(81000);
 expect(row(/^소운반비$/).cost).toBe(1600000);
});

test('only explicitly unpriced products may remain unregistered, and wall box prices require whole won',()=>{
 const p=base();
 expect(validatePolicy(p).prices.WALL_COVER_02).toBeNull();
 p.prices.WALL_COVER_02=0;
 expect(validatePolicy(p).prices.WALL_COVER_02).toBe(0);
 p.prices.WALL_COVER_02=31000.5;
 expect(()=>validatePolicy(p)).toThrow(/원 단위/);
 p.prices.WALL_COVER_02=31000;p.prices.TILE_INSTALL_BOX=null;
 expect(()=>validatePolicy(p)).toThrow(/미등록/);
});
