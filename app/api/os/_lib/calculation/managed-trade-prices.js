import { BATHROOM_TILE_PRODUCTS } from "../../../../../public/os-app/src/bathroom-tile-inputs.js";
import { KHANSTONE_PRODUCTS } from "../../../../../public/os-app/src/khanstone-products.js";

const tileRetail = { "ara-1200":36000, "ara-600":21600, "ekr-1200":50400, "ekr-600":36000, "lt-1200":89280, "lt-600":72000 };
const khanstoneTiers = [
  [["snowfield","denver","luna-white","ash-concrete","luna-shadow"],320000,350000],
  [["eden","eden-gray","patagonia","cremosa"],400000,450000],
  [["cristallo","matterhorn","boa-vista"],450000,500000],
];
export const tileBoxPriceKey = product => `TILE_BOX_${product.toUpperCase().replaceAll("-","_")}`;
export const khanstonePriceKey = (product, thickness) => `COUNTER_KS_${product.toUpperCase().replaceAll("-","_")}_${thickness}`;
export const wallCoveringPriceKey = product => `WALL_COVER_${String(product).padStart(2,"0")}`;

// Zinus 2026-11-20, page 5: use the printed box prices, not derived prices.
export const WALL_COVERING_PRODUCTS = [
  [1,"구정 오브월","1194×2440×9",5.83,145750],
  [2,"구정 오브월","590×2440×9",2.88,null],
  [3,"구정 빅슬랩","1212×2440×8",2.96,171680],
  [4,"구정 리모델링월","900×2400×9.5",2.16,null],
  [5,"구정 리모델링월","900×2700×9.5",2.43,null],
  [6,"한솔 커버베이직","1200×2400×6",2.88,69120],
  [7,"한솔 스토리월","390×790×9",1.54,30800],
  [8,"한솔 스토리월","590×1200×9",2.832,70800],
  [9,"한솔 스토리월","800×2420×9",3.872,108400],
  [10,"한솔 콜렉트월 WHOLE 일반","1200×2400×8",2.88,86400],
  [11,"한솔 콜렉트월 WHOLE 블랙","1200×2400×8",2.88,95000],
  [12,"한솔 콜렉트월 HALF 일반","590×2400×8",2.83,99000],
  [13,"한솔 콜렉트월 HALF 블랙","590×2400×8",2.83,107540],
  [14,"한솔 콜렉트월 HALF 로이실버","590×2400×8",2.83,127350],
  [15,"동화 디자인월","325×790×9",1.54,30800],
  [16,"동화 디자인월","590×1200×9",2.83,70750],
  [17,"동화 시그니월","1010×2460×9",4.97,149100],
];

export const MANAGED_TRADE_PRICES = [
  ["DEMO_FLOOR_MDF","철거","MDF마루 철거","평",60000],
  ["DEMO_EXPANSION_LIVING","철거","거실 확장","개소",4600000],
  ["DEMO_EXPANSION_LIVING_SALE","철거","거실 확장 고객가","개소",6000000,"sale"],
  ["DEMO_EXPANSION_ROOM","철거","방·주방 확장","개소",3000000],
  ["DEMO_EXPANSION_ROOM_SALE","철거","방·주방 확장 고객가","개소",4000000,"sale"],
  ["DEMO_V2_PARTITION","철거","가벽철거","m",100000],
  ["DEMO_V2_KITCHEN","철거","주방 가구철거","m",10000],
  ["DEMO_V2_COUNTER","철거","싱크대 상판 철거","m",10000],
  ["DEMO_V2_CABINET","철거","일반 가구장 철거","자",10000],
  ["DEMO_V2_ENTRY","철거","중문 및 중문틀 철거","개소",100000],
  ["DEMO_V2_DOOR","철거","방문만 철거","개",10000],
  ["DEMO_V2_DOOR_SET","철거","방문 및 문틀 철거","조",30000],
  ["DEMO_V2_LIGHTS_UP_TO40","철거","조명철거 (40평 이하)","식",50000],
  ["DEMO_V2_LIGHTS_OVER40","철거","조명철거 (40평 초과)","식",100000],
  ["DEMO_V2_BATH_FULL","철거","화장실 전체철거 (경비 포함)","개소",650000],
  ["DEMO_V2_BATH_FIXTURES","철거","화장실 집기만 철거","개소",150000],
  ["DEMO_V2_BATH_TUB","철거","욕조 철거 추가","개소",200000],
  ["DEMO_V2_BATH_OVERLAY","철거","타일 덧방 철거 추가","개소",100000],
  ["ELEC_V2_RECESSED","전기·조명","부분공사 매입등 추가 (등기구 별도)","개소",28000],
  ["ELEC_V2_SWITCH","전기·조명","부분공사 스위치 추가 (이설 제외)","개소",50000],
  ...Object.entries(tileRetail).map(([product, retail])=>[tileBoxPriceKey(product),"욕실·타일",`타일 ${BATHROOM_TILE_PRODUCTS[product]} · 매입 원가`,"박스",retail*85/100]),
  ["TILE_INSTALL_BOX","욕실·타일","타일 시공 인건비 (욕실·욕실 외 공통)","박스",38000],
  ["TILE_BATH_MINIMUM","욕실·타일","욕실 개소별 최소 타일 시공비 (욕실 외 제외)","개소",700000],
  ["TILE_JOLLY_CUT","욕실·타일","졸리컷","개소",400000],
  ["BATH_DRY_VANITY_PS","욕실·타일","건식세면대 PS 하부장","자",310000],
  ["COUNTER_AREA_HIMACS","가구","하이막스 상판 (1,000 × 700mm)","기준 면적",210000],
  ["COUNTER_AREA_CERAMIC","가구","세라믹 12T 상판 (1,000 × 700mm)","기준 면적",500000],
  ["COUNTER_AREA_KHANSTONE_12","가구","칸스톤 12T 상판 · 제품 미지정 (1,000 × 700mm)","기준 면적",400000],
  ["COUNTER_AREA_KHANSTONE_20","가구","칸스톤 20T 상판 · 제품 미지정 (1,000 × 700mm)","기준 면적",450000],
  ...khanstoneTiers.flatMap(([products,p12,p20])=>products.flatMap(product=>[["12",p12],["20",p20]].map(([t,price])=>
    [khanstonePriceKey(product,t),"가구",`칸스톤 ${KHANSTONE_PRODUCTS[product]} ${t}T (1,000 × 700mm)`,"기준 면적",price]))),
  ["FURN_DOOR_TALL","가구","키큰장 문짝 교체","개",70000],
  ["FURN_DOOR_SMALL","가구","싱크대 문짝 교체 (400mm 이하)","개",35000],
  ["FURN_DOOR_MEDIUM","가구","싱크대 문짝 교체 (400mm 초과~600mm 이하)","개",45000],
  ["FURN_DOOR_MOLDING","가구","가구 몰딩","m",20000],
  ["FINISH_V2_CARRY","마감·기타","E/V 없는 2층 이상 소운반비","식",1800000],
  ...WALL_COVERING_PRODUCTS.map(([product,name,size,,cost])=>[wallCoveringPriceKey(product),"목공",`벽장재 · ${name} ${size}mm`,"박스",cost]),
].map(([key,trade,label,unit,value,basis])=>({key,trade,label,unit,value,path:"",nullable:value===null,basis:basis||"cost",integer:key.startsWith("WALL_COVER_")}));

const defaults = new Map(MANAGED_TRADE_PRICES.map(({key,value})=>[key,value]));
export const managedPrice = (policy, key) => Object.hasOwn(policy?.prices || {},key) ? policy.prices[key] : defaults.get(key);

export function withManagedTradePrices(config) {
  return {...config,prices:{...Object.fromEntries(defaults),...config.prices}};
}
