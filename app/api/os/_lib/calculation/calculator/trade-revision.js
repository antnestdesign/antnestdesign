import { wallpaperGradeOption } from "./finish.js";
import { cabinetCountertopDimensions, DRY_VANITY_CABINET_LABELS, dryVanityCountertopDimensions, furnitureDoorsSelected } from "../../../../../../public/os-app/src/trade-revision-inputs.js";
import { countertopProductLabel, khanstonePrice } from "./khanstone-rates.js";
import { managedPrice } from "../managed-trade-prices.js";

const counterPriceKeys={ceramic:"COUNTER_AREA_CERAMIC",khanstone:"COUNTER_AREA_KHANSTONE_12",himacs:"COUNTER_AREA_HIMACS"};
export const counterRates=Object.fromEntries(Object.entries(counterPriceKeys).map(([material,code])=>[material,managedPrice(null,code)]));
const previousCounterRates={ceramic:400000,khanstone:320000,himacs:200000};
const slabThickness=(material,thickness,legacy)=>!legacy&&material==="khanstone"&&thickness==="20"?"20":"12";
const countertopReferenceAreaMm2 = 700000;
function countertopRate(material,thickness,legacy,product,policy) {
  if (legacy) return previousCounterRates[material] || 0;
  const t = slabThickness(material,thickness,legacy);
  if (material === "khanstone") return khanstonePrice(product,t,policy) ?? managedPrice(policy,`COUNTER_AREA_KHANSTONE_${t}`);
  return Object.hasOwn(counterPriceKeys,material)?managedPrice(policy,counterPriceKeys[material]):0;
}
export const countertopAreaCost=(width,depth,material,thickness,legacy=false,product,policy)=>
  Math.floor(width*depth*countertopRate(material,thickness,legacy,product,policy)/countertopReferenceAreaMm2);
export const wallpaperRolls=area=>Math.ceil(area*2.5/5);
export const filmLabor=v=>Math.ceil(((v.filmWindow?({20:4,30:6,40:8,50:10}[v.filmWindowArea]||0):0)*4000
  +v.filmDoorCount*2000+v.filmOneSideMm*2+v.filmBothSidesMm*4+v.filmWallMm)/4000);

export function expansionDetails(v,mmText,policy){
  if(!v?.demolition)return [];
  const price=key=>managedPrice(policy,key);
  const rows=[
    ["거실 확장",v.expansionLiving?1:0,"DEMO_EXPANSION_LIVING"],
    ["각방 확장",Math.trunc(v.expansionRooms||0),"DEMO_EXPANSION_ROOM"],
    ["주방 확장",Math.trunc(v.expansionKitchen||0),"DEMO_EXPANSION_ROOM"],
  ].filter(([,count])=>count>0).map(([item,count,key])=>({
    group:"demolition",item,input:`${count}개소`,quantity:`${count}개소`,
    unitPrice:price(key),cost:count*price(key),customerRevenue:count*price(`${key}_SALE`),
  }));
  if(v.expansionPartitionMm>0){
    const meters=v.expansionPartitionMm/1000,unitPrice=price("DEMO_V2_PARTITION");
    rows.push({group:"demolition",item:"가벽철거",input:mmText(v.expansionPartitionMm),
      quantity:`${meters}m`,unitPrice,cost:v.expansionPartitionMm*unitPrice/1000,fixedMarkup:0.30});
  }
  return rows;
}

export const usesPricedKhanstoneMidway = state =>
  state.tradeRevision?.tradeFormulaVersion === "v2" && state.tradeRevision.countertopLayoutMode !== "legacy"
  && state.homebarMidway === "khanstone" && Boolean(state.tradeRevision.homebarMidwayKhanstoneProduct);

export function revisedCountertops(state, legacyHomebarCounterLength) {
  const v = state.tradeRevision;
  if (!v) return [];
  const { base, homebar } = cabinetCountertopDimensions(v, state.lowerCabinetM, state.homebarM, legacyHomebarCounterLength);
  const dry = dryVanityCountertopDimensions(v);
  const vanity = v.vanityEnabled !== "off" && v.vanityMm > 0;
  const dryVanity = v.countertopLayoutMode !== "legacy" && state.bathroomEnabled && v.dryVanityEnabled && v.dryVanityLengthMm>0;
  return [
    ["base","상하부장 상판",v.furniture&&state.baseEnabled&&state.baseCountertopEnabled,base[0],state.baseCountertop,base[1],v.baseCounterThickness,v.baseKhanstoneProduct],
    ["island","아일랜드 상판",v.furniture&&state.islandEnabled,state.islandM,state.islandCountertop,state.islandDepthMm,v.islandCounterThickness,v.islandKhanstoneProduct],
    ["homebar","홈바장 상판",v.furniture&&state.homebarEnabled,homebar[0],state.homebarCountertop,homebar[1],v.homebarCounterThickness,v.homebarKhanstoneProduct],
    ["homebar","홈바장 미드웨이",v.furniture&&state.homebarEnabled&&usesPricedKhanstoneMidway(state),
      state.homebarM,state.homebarMidway,v.homebarMidwayHeightMm,v.homebarMidwayCounterThickness,v.homebarMidwayKhanstoneProduct],
    ["base","화장대 상판",v.furniture&&vanity,v.vanityMm,v.vanityTop,v.vanityDepthMm,v.vanityCounterThickness,v.vanityKhanstoneProduct],
    ["bathroom","건식세면대 상판",dryVanity,dry[0],v.dryVanityCountertop,dry[1],v.dryVanityCounterThickness,v.dryVanityKhanstoneProduct],
  ].filter(([, ,enabled,width,material,depth])=>enabled&&width>0&&depth>0&&Object.hasOwn(counterRates,material));
}

export function revisedTradeDetails(state,rates,{jaRounded,mmText,counterMinimumM,homebarCounterActualMm,policy}){
  const v=state.tradeRevision;
  if(!v||(v.tradeFormulaVersion!=="v2"&&!v.baseCountertopFollowsLower))return [];
  const rows=[];
  const price=key=>managedPrice(policy,key);
  const add=(group,item,count,unit,unitPrice,cost=count*unitPrice,input=`${count}${unit}`)=>{
    if(cost>0)rows.push({group,item,input,quantity:`${count}${unit}`,unitPrice,cost});
  };
  const revised=v.tradeFormulaVersion==="v2",legacy=v.countertopLayoutMode==="legacy";
  const tops=revisedCountertops(state,homebarCounterActualMm);
  const addTop=([group,label,,width,material,depth,thickness,product])=>{
    const legacyPrice=legacy&&!(label==="상하부장 상판"&&v.baseCountertopFollowsLower);
    const t=slabThickness(material,thickness,legacyPrice);
    const name=countertopProductLabel(material,rates.countertop[material].label,legacyPrice?"":product);
    add(group,`${label}(${name}, ${t}T)`,width*depth/countertopReferenceAreaMm2,"장 환산",
      countertopRate(material,t,legacyPrice,product,policy),countertopAreaCost(width,depth,material,t,legacyPrice,product,policy),`${mmText(width)} × ${mmText(depth)}`);
  };
  if(!revised){
    if(v.baseCountertopFollowsLower)tops.filter(([,label])=>label==="상하부장 상판").forEach(addTop);
    return rows;
  }
  const meters=(group,item,mm,price)=>add(group,item,mm/1000,"m",price,mm*price/1000,mmText(mm));
  if(v.demolition){
    if(v.demolitionMode==="partial"){
      for(const [item,key,code] of [["주방 가구철거","demoKitchenMm","DEMO_V2_KITCHEN"],["싱크대 상판 철거","demoCounterMm","DEMO_V2_COUNTER"]])meters("demolition",item,v[key],price(code));
      for(const [item,key,unit,code] of [["일반 가구장 철거","demoCabinetJa","자","DEMO_V2_CABINET"],["중문 및 중문틀 철거","demoEntryUnits","개소","DEMO_V2_ENTRY"],["방문만 철거","demoDoorUnits","개","DEMO_V2_DOOR"],["방문 및 문틀 철거","demoDoorSetUnits","조","DEMO_V2_DOOR_SET"]])add("demolition",item,v[key],unit,price(code));
      if(v.demoLights)add("demolition","조명철거",1,"식",price(state.areaPyeong<=40?"DEMO_V2_LIGHTS_UP_TO40":"DEMO_V2_LIGHTS_OVER40"));
    }
    for(const [item,count,code] of [["화장실 전체철거 (경비 포함)",v.demoBathFull,"DEMO_V2_BATH_FULL"],["화장실 집기만 철거",v.demoBathFixtures,"DEMO_V2_BATH_FIXTURES"],["욕조 철거 추가",v.demoBathFull?Math.min(v.demoBathFull,v.demoBathTub):0,"DEMO_V2_BATH_TUB"],["타일 덧방 철거 추가",v.demoBathFull?Math.min(v.demoBathFull,v.demoBathOverlay):0,"DEMO_V2_BATH_OVERLAY"]])add("demolition",item,count,"개소",price(code));
  }
  if(v.electrical&&v.electricalMode==="partial"){
    if(v.electricBasic)add("electrical","기본형 전기공사 (조명기구 별도)",{20:1,30:1.5,40:2,50:3}[v.electricArea]||0,"품",rates.electrical.workerDay);
    add("electrical","매입등 추가 (등기구 별도)",v.electricRecessed,"개소",price("ELEC_V2_RECESSED"));
    add("electrical","스위치 추가 (이설 제외)",v.electricSwitch,"개소",price("ELEC_V2_SWITCH"));
    if(v.electricFixtureEnabled)for(const [label,amount] of [["조명기구",v.electricLightCost],["스위치 기구",v.electricSwitchCost],["콘센트 기구",v.electricOutletCost]])add("electrical",label,1,"식",amount);
  }
  if(v.wallpaper&&state.wallpaperMaterialEnabled){
    const room=Math.min(state.areaPyeong,v.wallpaperRoomPyeong);
    for(const [label,area,grade] of [["공용부",state.areaPyeong-room,state.wallpaperPublicMaterialGrade],["별도 벽지 방",room,state.wallpaperRoomMaterialGrade]]){
      const material=wallpaperGradeOption(grade,rates.finishMaterial,`${label} `);
      add("wallpaper",material.item,wallpaperRolls(area),"롤",material.unitPrice,undefined,`${area}평`);
    }
  }
  if(v.film&&state.filmEnabled)add("film","필름 인건비",filmLabor(v),"품",rates.finish.filmWorkerDay);
  if(!legacy&&state.bathroomEnabled&&v.dryVanityEnabled&&v.dryVanityLengthMm>0){
    const psCabinet=v.dryVanityCabinetType==="foam";
    add("bathroom",`건식세면대 ${DRY_VANITY_CABINET_LABELS[psCabinet?"foam":"standard"]}`,jaRounded(v.dryVanityLengthMm),"자",psCabinet?price("BATH_DRY_VANITY_PS"):rates.lowerPerJa,
      undefined,mmText(v.dryVanityLengthMm));
    if(v.dryVanityCountertop==="epPanel"){
      add("bathroom","건식세면대 상판(EP판)",Math.max(counterMinimumM,v.dryVanityLengthMm/1000),"m",
        rates.countertop.epPanel.costPerM,undefined,mmText(v.dryVanityLengthMm));
    }
    tops.filter(([group])=>group==="bathroom").forEach(addTop);
  }
  if(v.furniture){
    if(furnitureDoorsSelected(v)){
      for(const [item,key,code] of [["키큰장 문짝 교체","furnitureTallDoors","FURN_DOOR_TALL"],["싱크대 문짝 교체 (400mm 이하)","furnitureSinkSmallDoors","FURN_DOOR_SMALL"],["싱크대 문짝 교체 (400mm 초과~600mm 이하)","furnitureSinkMediumDoors","FURN_DOOR_MEDIUM"]])add("base",item,v[key],"개",price(code));
      meters("base","가구 몰딩",v.furnitureMoldingMm,price("FURN_DOOR_MOLDING"));
    }
    const vanity=v.vanityEnabled!=="off"&&v.vanityMm>0;
    if(vanity){
      add("base","화장대 하부장",jaRounded(v.vanityMm),"자",rates.lowerPerJa,undefined,mmText(v.vanityMm));
      add("base","화장대 서랍",v.vanityDrawers,"개",rates.drawer);
    }
    tops.filter(([group])=>group!=="bathroom").forEach(addTop);
    const side=state.islandSideFinish, count=state.islandSideFinishCount, depth=state.islandDepthMm, height=900;
    if(state.islandEnabled&&state.islandM>0&&depth>0&&count>0&&Object.hasOwn(counterRates,side)){
      const t=slabThickness(side,v.islandCounterThickness,legacy);
      const product=v.islandSideKhanstoneProduct;
      const material=countertopProductLabel(side,rates.countertop[side].label,legacy?"":product);
      const name=legacy?`아일랜드 좌우마감재(${material})`:`아일랜드 좌우마감재(${material}, ${t}T)`;
      add("island",name,
        depth*height*count/countertopReferenceAreaMm2,"장 환산",countertopRate(side,t,legacy,product,policy),countertopAreaCost(depth*count,height,side,t,legacy,product,policy),
        `${mmText(depth)} × ${mmText(height)} × ${count}개`);
    }
    if(legacy){
      if(v.countertopTransport&&tops.some(([, , ,width])=>width>2000))add("base","상판 운반비",1,"회",300000);
      if(v.countertopLadder&&tops.length)add("base","상판 사다리차",1,"회",120000);
    }
  }
  if(v.finish&&v.carrySelected&&v.carryNoElevator&&v.carryFloor>=2)add("misc","소운반비",1,"식",price("FINISH_V2_CARRY"));
  return rows;
}
