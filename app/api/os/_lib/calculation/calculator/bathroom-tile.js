import { BATHROOM_TILE_LIMIT, BATHROOM_TILE_PRODUCTS, EMPTY_BATHROOM_TILE_ROOM } from "../../../../../../public/os-app/src/bathroom-tile-inputs.js";
import { bathroomTileMaterialPolicy } from "../bathroom-tile-materials.js";
import { managedPrice, tileBoxPriceKey } from "../managed-trade-prices.js";
const BOX_AREA = 1440000;
const PYEONG_AREA = 3305785;
const supplyCount = (area, coverage) => Math.ceil(area * 1000 / (PYEONG_AREA * Math.round(coverage * 1000)));
const areaToMicros=area=>Math.round(area*1000)*1000;
const tileSurface=(area,product,policy)=>{
  const buy=Math.ceil(area*115/(BOX_AREA*100));
  const unitPrice=Object.hasOwn(BATHROOM_TILE_PRODUCTS,product)?managedPrice(policy,tileBoxPriceKey(product)):0;
  return {buy,lay:Math.ceil(area/BOX_AREA),cost:buy*unitPrice};
};
const tileLabor=(lay,policy,outside=false)=>lay>0
  ? Math.max(lay*managedPrice(policy,"TILE_INSTALL_BOX"),outside?0:managedPrice(policy,"TILE_BATH_MINIMUM")) : 0;

export function bathroomTileAmounts(room, laborEnabled, material = bathroomTileMaterialPolicy(), policy) {
  // Use integer millionths of a square metre so exact box boundaries do not round up twice.
  const wallArea = room.wallLengthMm * 2400;
  const floorArea = areaToMicros(room.floorArea);
  const wall=tileSurface(wallArea,room.wallTile,policy),floor=tileSurface(floorArea,room.floorTile,policy);
  const cerafix = supplyCount(wallArea, material.parameters.bathTileCerafixCoverage);
  const dryfix = supplyCount(floorArea, material.parameters.bathTileDryfixCoverage);
  const grout = 2;
  return {
    wallBuy:wall.buy, floorBuy:floor.buy, wallLay:wall.lay, floorLay:floor.lay, cerafix, dryfix, grout,
    tile: wall.cost + floor.cost,
    supplies: cerafix * material.prices.BATH_TILE_CERAFIX + dryfix * material.prices.BATH_TILE_DRYFIX + grout * material.prices.BATH_TILE_GROUT_MATERIAL,
    labor: laborEnabled && room.labor ? tileLabor(wall.lay+floor.lay,policy) : 0,
    jolly: room.jolly ? managedPrice(policy,"TILE_JOLLY_CUT") : 0,
  };
}

export function nonBathroomTileDetails(state, policy) {
  const {nonBathroomTileEnabled:enabled,nonBathroomTileArea:area,nonBathroomTileProduct:product,nonBathroomTileScope:scope}=state;
  if(!enabled||!(area>0)||!Object.hasOwn(BATHROOM_TILE_PRODUCTS,product))return [];
  const tile=tileSurface(areaToMicros(area),product,policy);
  const prefix=scope?`욕실 외 타일 (${scope})`:"욕실 외 타일";
  return [
    [`자재 (${BATHROOM_TILE_PRODUCTS[product]})`,tile.cost,`${area}㎡ · 구매 ${tile.buy}박스`],
    ["시공 인건비",tileLabor(tile.lay,policy,true),`${area}㎡ · 시공 ${tile.lay}박스`],
  ].map(([item,cost,input])=>({
    group:"tile",item:`${prefix} ${item}`,cost,input,quantity:"1식",unitPrice:cost,fixedMarkup:0.30,
  }));
}

export function bathroomTileDetails(state, policy) {
  if (!state.bathroomEnabled || state.bathroomTileRooms == null) return [];
  const material = bathroomTileMaterialPolicy(policy);
  return Array.from({ length: Math.min(state.bathroomUnits, BATHROOM_TILE_LIMIT) }, (_, i) => i).flatMap(i => {
    const room = state.bathroomTileRooms[i] || EMPTY_BATHROOM_TILE_ROOM;
    const a = bathroomTileAmounts(room, state.tileEnabled, material, policy);
    const prefix = `욕실 ${i + 1}`;
    const products = [
      a.wallBuy && room.wallTile && `벽체 ${BATHROOM_TILE_PRODUCTS[room.wallTile]}`,
      a.floorBuy && room.floorTile && `바닥 ${BATHROOM_TILE_PRODUCTS[room.floorTile]}`,
    ].filter(Boolean).join(" / ");
    return [
      [`타일 자재 (${products})`, a.tile, `벽체 ${a.wallBuy}박스 / 바닥 ${a.floorBuy}박스`],
      ["타일 부자재", a.supplies, `세라픽스 ${a.cerafix}개 / 드라이픽스 ${a.dryfix}포 / 줄눈재 ${a.grout}포`],
      ["타일 시공 인건비", a.labor, `벽체 ${a.wallLay}박스 / 바닥 ${a.floorLay}박스`],
      ["졸리컷", a.jolly, "1개소"],
    ].filter(([, cost]) => cost > 0).map(([item, cost, input]) => ({
      group: "tile", item: `${prefix} ${item}`, cost, input, quantity: "1식", unitPrice: cost, fixedMarkup: 0.30,
    }));
  });
}
