import { ApiError, errorResponse, supabaseFetch } from "../../_lib/server";
import { resolveFlooring, publicFlooringSummary } from "../../_lib/flooring-store.js";
import { FlooringInputError, parseFlooringPlan } from "../../../../../public/os-app/src/flooring-inputs.js";
import { customerQuoteProjection } from "../../../../../public/os-app/src/customer-quote.js";
import { CONTRACT_PHONE_PATTERN, ESTIMATE_CONTACT_INPUT_SCHEMA } from "../../../../../public/os-app/src/estimate-contract-contacts.js";
import { BATHROOM_TILE_LIMIT, parseBathroomTileRooms } from "../../../../../public/os-app/src/bathroom-tile-inputs.js";
import { KHANSTONE_SELECTION_FIELDS } from "../../../../../public/os-app/src/khanstone-products.js";
import { cabinetCountertopDimensions, dryVanityCountertopDimensions, expansionPartitionInput, selectedKhanstoneWorks, tallRiceCabinetSelected } from "../../../../../public/os-app/src/trade-revision-inputs.js";
import { parseSiteCostConfig, describeSiteRows, SiteCostValidationError } from "../../_lib/calculation/site-costs.js";
import { publishedPreliminaryPolicy } from '../../_lib/calculation/preliminary-policy-store.js';
import { withBathroomTileMaterialPolicy } from '../../_lib/calculation/bathroom-tile-materials.js';
import { PreliminaryPolicyError,policyRateValues } from '../../_lib/calculation/preliminary-policy.js';
import { WALLPAPER_BASE_COST_CODE } from '../../_lib/calculation/rates/finish.js';
import { baseEstimate, appendEstimateItems } from '../../estimate-items/_lib/preliminary';
import { ItemDefinitionError, publicItemState } from '../../estimate-items/_lib/model.js';
import { wallCoveringMeasurementsMissing, wallCoveringProductMissing, wallCoveringWork } from '../../estimate-items/_lib/wall-coverings';
import {applyManagementFinancials} from './management-financials';
import {
  COST_ITEM_DEFINITIONS, ESTIMATE_INPUT_SCHEMA, PRIVATE_ESTIMATE_INPUTS,
  createEstimateCalculation,
} from "../../_lib/calculation/calculator/estimate-core.js";

const privateInputs = new Set(PRIVATE_ESTIMATE_INPUTS);
export const staffInputIds = Object.keys(ESTIMATE_INPUT_SCHEMA).filter((id) => !privateInputs.has(id));
const allowedInputs = new Set(staffInputIds);
const metadataInputs = new Set(["managementCost","managementDiscount","projectName", "clientName", "clientPhone", "estimateStatus", "projectSearch", "projectSearchResults", "preliminaryPolicySelection", ...Object.keys(ESTIMATE_CONTACT_INPUT_SCHEMA)]);
const money = (value) => `${(Math.floor(value / 1000) * 1000).toLocaleString("ko-KR")}원`;
const clone = (value) => JSON.parse(JSON.stringify(value));
const text = (value) => typeof value === "string" ? value : "";
const amount = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

export function estimateErrorResponse(error) {
  if (error instanceof FlooringInputError) return errorResponse(new ApiError(400, error.message));
  if (error instanceof ItemDefinitionError) return errorResponse(new ApiError(400,error.message));
  if (error instanceof SiteCostValidationError) return errorResponse(new ApiError(400,error.message));
  if (error instanceof PreliminaryPolicyError) return errorResponse(new ApiError(400,'회사 산정 기준을 확인할 수 없습니다. 관리자에게 문의해 주세요.'));
  // PostgREST constraint errors can contain the rejected full internal row.
  if (error instanceof ApiError && (error.message.trim().startsWith("{") || error.message.length > 500)) {
    return errorResponse(new ApiError(error.status, "견적 요청을 처리하지 못했습니다."));
  }
  return errorResponse(error);
}

export function assertEstimateId(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new ApiError(400, "견적 ID가 올바르지 않습니다.");
  }
  return id;
}

function inputValue(id, value, strict = false) {
  const schema = ESTIMATE_INPUT_SCHEMA[id];
  if (schema.type === "checkbox") {
    if (strict && typeof value !== "boolean") throw new ApiError(400, "선택값은 true/false여야 합니다.");
    return value === true;
  }
  if (typeof value !== "string" && typeof value !== "number") {
    if (strict) throw new ApiError(400, "견적 입력값이 올바르지 않습니다.");
    return schema.value;
  }
  const result = String(value);
  if (strict && result.length > (schema.maxLength ?? 500)) throw new ApiError(400, "견적 입력값이 너무 깁니다.");
  if (Object.hasOwn(ESTIMATE_CONTACT_INPUT_SCHEMA,id)) {
    if (strict && id === "constructionManagerPhone" && !CONTRACT_PHONE_PATTERN.test(result.trim())) {
      throw new ApiError(400, "공사담당자 연락처 형식이 올바르지 않습니다.");
    }
    return result.trim();
  }
  if (id === "flooringPlan") {
    try {
      const plan = parseFlooringPlan(result);
      return plan ? JSON.stringify(plan) : "";
    } catch (error) {
      if (strict) throw new ApiError(400, error.message);
      return "";
    }
  }
  if (id === "bathroomTileRooms") {
    try {
      const rooms = parseBathroomTileRooms(result, { preserveStoredUnits: true });
      return rooms === null ? "" : JSON.stringify(rooms);
    } catch {
      if (strict) throw new ApiError(400, "욕실별 타일 제품, 치수 또는 시공 선택을 확인해 주세요.");
      return "";
    }
  }
  if (id === "siteCostConfig") { try { parseSiteCostConfig(result); } catch (error) { throw new ApiError(400, error.message); } }
  if (schema.choices && !schema.choices.includes(result)) {
    if (strict) throw new ApiError(400, "견적 선택값이 올바르지 않습니다.");
    return schema.value;
  }
  if (schema.type === "number" && result !== "") {
    const numeric = Number(result);
    if (!Number.isFinite(numeric) || numeric < (schema.min ?? 0) || numeric > (schema.max ?? 10000000)) {
      if (strict) throw new ApiError(400, "견적 수치가 허용 범위를 벗어났습니다.");
      return schema.value;
    }
    if (id === "nonBathroomTileArea" && Number(numeric.toFixed(3)) !== numeric) {
      if (strict) throw new ApiError(400, "욕실 외 타일 시공면적은 소수 셋째 자리까지 입력해 주세요.");
      return schema.value;
    }
  }
  return result;
}

function legacyInputs(raw = {}) {
  const inputs = { ...raw };
  inputs.expansionPartitionMm = expansionPartitionInput(inputs);
  if (inputs.wallpaperPublicMaterialGrade == null && inputs.wallpaperMaterialGrade != null) inputs.wallpaperPublicMaterialGrade = inputs.wallpaperMaterialGrade;
  if (inputs.wallpaperPublicWallLengthM == null && inputs.wallpaperWallLengthM != null) inputs.wallpaperPublicWallLengthM = inputs.wallpaperWallLengthM;
  if (inputs.wallpaperRoomMaterialGrade == null) inputs.wallpaperRoomMaterialGrade = "besti";
  if (inputs.existingPipeCleaningEnabled == null) inputs.existingPipeCleaningEnabled = false;
  if (inputs.bathroomPlumbingRelocationEnabled == null) {
    inputs.bathroomPlumbingRelocationEnabled = inputs.bathroomEnabled === true && inputs.sectionBathroomEnabled !== false && amount(inputs.bathroomUnits) > 0;
  }
  if (inputs.targetMargin != null && amount(inputs.targetMargin) > 0 && amount(inputs.targetMargin) <= 1) inputs.targetMargin = String(amount(inputs.targetMargin) * 100);
  return inputs;
}

export function safeInputs(raw = {}) {
  const inputs = legacyInputs(raw);
  if (!inputs.homebarCountertop) inputs.homebarCountertop = "himacs";
  if (!Object.hasOwn(inputs, "bathroomTileRooms")) inputs.bathroomTileRooms = "";
  if(!Object.hasOwn(inputs,"tradeFormulaVersion"))inputs.tradeFormulaVersion="legacy";
  if(!Object.hasOwn(inputs,"countertopLayoutMode"))inputs.countertopLayoutMode="legacy";
  if(!Object.hasOwn(inputs,"baseCounterCustomSize"))inputs.baseCounterCustomSize=inputs.countertopLayoutMode==="legacy";
  if(inputs.dryVanityCountertop==null)inputs.dryVanityCountertop="none";
  return Object.fromEntries(staffInputIds.map((id) => [id,
    inputValue(id, Object.hasOwn(inputs, id) ? inputs[id] : ESTIMATE_INPUT_SCHEMA[id].value)]));
}

export function validateStaffBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some((key) => !["inputs", "address", "itemSelections", "manualWorks"].includes(key))
    || !body.inputs || typeof body.inputs !== "object" || Array.isArray(body.inputs)) {
    throw new ApiError(400, "견적 입력값만 전송해 주세요.");
  }
  if (JSON.stringify(body).length > 64000) throw new ApiError(413, "견적 요청이 너무 큽니다.");
  const inputs = {};
  for (const [id, value] of Object.entries(body.inputs)) {
    if (!allowedInputs.has(id)) throw new ApiError(400, "허용되지 않은 견적 필드입니다.");
    inputs[id] = inputValue(id, value, true);
  }
  if (body.address !== undefined && (typeof body.address !== "string" || body.address.length > 500)) throw new ApiError(400, "현장 주소가 올바르지 않습니다.");
  return { inputs, ...(body.address !== undefined ? { address: body.address } : {}), ...(body.itemSelections!==undefined?{itemSelections:body.itemSelections}:{}), ...(body.manualWorks!==undefined?{manualWorks:body.manualWorks}:{}) };
}

export function projectStaffEstimate(row) {
  const data = row.estimate_data || {};
  const quote = customerQuoteProjection(data.customerQuote || {});
  const total = amount(row.total_price ?? data.total ?? quote.total);
  const projectName = text(row.project_name || data.projectName);
  const clientName = text(row.client_name || data.clientName);
  const phone = text(row.phone || data.phone);
  const savedAt = text(row.created_at || data.savedAt);
  const inputs = safeInputs({ clientAddress: row.address ?? data.address ?? "", ...(data.inputs || {}), projectName, clientName, clientPhone: phone,
    areaPyeong: String(row.area_pyeong ?? data.areaPyeong ?? 0), estimateStatus: row.status || data.status || "견적" });
  inputs.estimateStatus=text(row.status||data.status)||'견적';
  return {
    id: text(row.id), projectName, clientName, phone, clientPhone: phone,
    address: text(row.address || data.address), areaPyeong: amount(row.area_pyeong ?? data.areaPyeong),
    total, totalText: money(total), status: text(row.status || data.status), savedAt,
    updatedAt: text(row.updated_at), inputs,
    ...(data.itemBuilder?publicItemState(data.itemBuilder):{}),
    ...(data.flooringSummary ? { flooringSummary: publicFlooringSummary(data.flooringSummary) } : {}),
    ...(data.reviewNotice ? { reviewNotice: "시공 구성·수량·적용 기준을 담당자와 확인해 주세요." } : {}),
    customerQuote: {
      projectName, clientName, phone, areaPyeong: amount(row.area_pyeong ?? data.areaPyeong),
      savedAt, total, totalText: money(total), status: text(row.status || data.status),
      groups: quote.groups,
    },
  };
}

export async function readEstimate(id) {
  const rows = await supabaseFetch(`/rest/v1/estimates?id=eq.${assertEstimateId(id)}&select=*&limit=1`);
  if (!rows[0]) throw new ApiError(404, "견적을 찾을 수 없습니다.");
  return rows[0];
}

function normalizedInputs(raw, existing = false) {
  const values = legacyInputs(raw);
  if (existing && !values.homebarCountertop) values.homebarCountertop = "himacs";
  if (existing && !Object.hasOwn(values, "bathroomTileRooms")) values.bathroomTileRooms = "";
  if(existing&&!Object.hasOwn(values,"tradeFormulaVersion"))values.tradeFormulaVersion="legacy";
  if(existing&&!Object.hasOwn(values,"countertopLayoutMode"))values.countertopLayoutMode="legacy";
  if(existing&&!Object.hasOwn(values,"baseCounterCustomSize"))values.baseCounterCustomSize=values.countertopLayoutMode==="legacy";
  if(existing&&values.dryVanityCountertop==null)values.dryVanityCountertop="none";
  if (existing && !Object.hasOwn(values, "carpentryCostMode")) values.carpentryCostMode = "legacy";
  return Object.fromEntries(Object.entries(ESTIMATE_INPUT_SCHEMA).map(([id, schema]) => [id,
    Object.hasOwn(values, id) ? inputValue(id, values[id]) : schema.value]));
}

const baseCabinetFields = ["sectionFurnitureEnabled", "baseEnabled", "lowerCabinetM", "upperCabinetM",
  "baseCountertop", "baseCounterThickness", "baseKhanstoneProduct"];
const baseCountertopPolicyValues = inputs => ({
  baseCountertopFollowsLower: inputs.baseCountertopFollowsLower,
  baseCountertopEnabled: inputs.baseCountertopEnabled,
  baseCounterCustomSize: inputs.baseCounterCustomSize,
  tallRiceCabinetMode: inputs.tallRiceCabinetMode,
});

function mergeEstimateInputs(baseline, incoming, stored) {
  const inputs = { ...baseline, ...incoming };
  if (!stored && !Object.hasOwn(incoming, "baseCountertop")) inputs.baseCountertop = "epPanel";
  if (Object.hasOwn(incoming, "demoPartitionMm") && !Object.hasOwn(incoming, "expansionPartitionMm")
      && !Object.hasOwn(stored || {}, "expansionPartitionMm")) {
    inputs.expansionPartitionMm = expansionPartitionInput({ ...inputs, expansionPartitionMm: undefined });
  }
  // Leave historical cabinet prices in place until that work is explicitly edited.
  const cabinetEdited = inputs.sectionFurnitureEnabled && inputs.baseEnabled
    && baseCabinetFields.some(id => inputs[id] !== baseline[id]);
  inputs.baseCountertopFollowsLower = !stored || baseline.baseCountertopFollowsLower || cabinetEdited;
  inputs.baseCountertopEnabled = inputs.baseCountertopFollowsLower || baseline.baseCountertopEnabled;
  if (inputs.baseCountertopFollowsLower) inputs.baseCounterCustomSize = false;
  if (inputs.tallRiceCabinetMode === "auto" && !inputs.baseEnabled && tallRiceCabinetSelected(baseline)) {
    inputs.tallRiceCabinetMode = "on";
  }
  return inputs;
}

function estimateCalculationInputs(inputs, previous, { preview, preserveSnapshot }) {
  const calculationInputs = { ...inputs };
  const issues = [];
  const omit = (trade, message, overrides) => {
    if (preserveSnapshot) return;
    if (!preview) throw new ApiError(400, message);
    issues.push({ trade, message });
    Object.assign(calculationInputs, overrides);
  };
  if (previous && Boolean(inputs.flooringPlan) !== Boolean(previous.inputs?.flooringPlan))
    throw new ApiError(409, "저장 견적의 마루 산식은 변경할 수 없습니다.");
  const rooms = parseBathroomTileRooms(inputs.bathroomTileRooms);
  if (inputs.sectionBathroomEnabled && inputs.nonBathroomTileEnabled) {
    if(!(Number(inputs.nonBathroomTileArea)>0))omit("Bathroom", "욕실 외 타일 시공면적을 입력해 주세요.", { nonBathroomTileEnabled: false });
    else if(!inputs.nonBathroomTileProduct)omit("Bathroom", "욕실 외 타일 제품을 선택해 주세요.", { nonBathroomTileEnabled: false });
  }
  const hasPreviousTileRooms = inputValue("bathroomTileRooms", previous?.inputs?.bathroomTileRooms ?? "") !== "";
  if (previous && (rooms !== null) !== hasPreviousTileRooms)
    throw new ApiError(409, "저장 견적의 욕실 타일 산식은 변경할 수 없습니다.");
  if (rooms !== null && inputs.sectionBathroomEnabled) {
    if (Number(inputs.bathroomUnits) > BATHROOM_TILE_LIMIT) throw new ApiError(400, "욕실은 최대 80칸까지 입력할 수 있습니다.");
    for (const [i, room] of rooms.slice(0, Number(inputs.bathroomUnits)).entries()) {
      for (const [dimension, tile, label, missing] of [["wallLengthMm", "wallTile", "벽체", "총길이를"], ["floorArea", "floorTile", "바닥", "면적을"]]) {
        const hasDimension = room[dimension] > 0;
        if (hasDimension === Boolean(room[tile])) continue;
        const action = hasDimension ? "타일을 선택" : `${missing} 입력`;
        omit("Bathroom", `욕실 ${i + 1} ${label} ${action}해 주세요.`);
        if (!preserveSnapshot) {
          room[dimension] = 0;
          // Combined installation labor cannot be priced from just one of the intended surfaces.
          room.labor = false;
          calculationInputs.bathroomTileRooms = JSON.stringify(rooms);
        }
      }
    }
  }
  if(previous&&inputs.tradeFormulaVersion!==(previous.inputs?.tradeFormulaVersion||"legacy"))
    throw new ApiError(409,"저장 견적의 산식 버전은 변경할 수 없습니다.");
  if(previous&&inputs.countertopLayoutMode!==(previous.inputs?.countertopLayoutMode??"legacy"))
    throw new ApiError(409,"저장 견적의 상판 산정 기준은 변경할 수 없습니다.");
  if(previous&&inputs.khanstoneCatalogVersion!==(previous.inputs?.khanstoneCatalogVersion??""))
    throw new ApiError(409,"저장 견적의 칸스톤 제품 적용 기준은 변경할 수 없습니다.");
  if(inputs.tradeFormulaVersion!=="v2"&&!inputs.baseCountertopFollowsLower)return { calculationInputs, issues };
  const khanstone=selectedKhanstoneWorks(inputs);
  for(const {field,label} of khanstone){
    const material = Object.keys(KHANSTONE_SELECTION_FIELDS).find(key => KHANSTONE_SELECTION_FIELDS[key] === field);
    const trade = material === "dryVanityCountertop" ? "Bathroom" : "Furniture";
    if(inputs.khanstoneCatalogVersion==="v1"&&!inputs[field])
      omit(trade, `${label}의 칸스톤 제품을 선택해 주세요.`, { [material]: "none" });
    if(field==="homebarMidwayKhanstoneProduct"&&inputs[field]&&!(Number(inputs.homebarMidwayHeightMm)>0))
      omit(trade, "홈바장 미드웨이의 시공 높이를 입력해 주세요.", { homebarMidway: "none" });
  }
  if(inputs.tradeFormulaVersion!=="v2")return { calculationInputs, issues };
  if(inputs.sectionWallpaperEnabled&&Number(inputs.wallpaperRoomPyeong)>Number(inputs.areaPyeong))
    throw new ApiError(400,"별도 벽지 시공 방 면적은 전체 분양평수 이하여야 합니다.");
  if(inputs.sectionDemolitionEnabled&&["demoBathTub","demoBathOverlay"].some(id=>Number(inputs[id])>Number(inputs.demoBathFull)))
    throw new ApiError(400,"욕조·덧방 철거 개소는 화장실 전체철거 개소 이하여야 합니다.");
  const areaTop=material=>["himacs","khanstone","ceramic"].includes(material);
  const dimensions=cabinetCountertopDimensions(inputs,inputs.lowerCabinetM,inputs.homebarM);
  if(inputs.sectionFurnitureEnabled){
    if(inputs.baseEnabled&&inputs.baseCountertopFollowsLower&&!(Number(inputs.lowerCabinetM)>0||Number(inputs.upperCabinetM)>0))
      omit("Furniture", "상하부장 길이를 입력해 주세요.");
    if(inputs.baseEnabled&&!inputs.baseCountertopFollowsLower&&inputs.baseCountertopEnabled&&areaTop(inputs.baseCountertop)&&!dimensions.base.every(n=>n>0))
      omit("Furniture", "상하부장 상판의 가로·세로 규격을 입력해 주세요.", { baseCountertop: "none" });
    if(inputs.islandEnabled&&!(Number(inputs.islandM)>0))
      omit("Furniture", "아일랜드 길이를 입력해 주세요.", { islandEnabled: false });
    else if(inputs.islandEnabled&&!(Number(inputs.islandDepthMm)>0)
      &&(areaTop(inputs.islandCountertop)||(inputs.islandSideFinish!=="none"&&Number(inputs.islandSideFinishCount)>0)))
      omit("Furniture", "아일랜드 세로 규격을 입력해 주세요.", { islandCountertop: areaTop(inputs.islandCountertop) ? "none" : calculationInputs.islandCountertop, islandSideFinish: "none" });
    if(inputs.countertopLayoutMode!=="legacy"&&inputs.homebarEnabled&&!(Number(inputs.homebarM)>0||Number(inputs.homebarTallLengthMm)>0))
      omit("Furniture", "홈바장 길이를 입력해 주세요.", { homebarEnabled: false });
    if(inputs.vanityEnabled==="on"&&!(Number(inputs.vanityMm)>0))
      omit("Furniture", "화장대 길이를 입력해 주세요.");
    if(inputs.vanityEnabled!=="off"&&Number(inputs.vanityMm)>0&&areaTop(inputs.vanityTop)&&!(Number(inputs.vanityDepthMm)>0))
      omit("Furniture", "화장대 상판의 세로 규격을 입력해 주세요.", { vanityTop: "none" });
  }
  if(inputs.sectionBathroomEnabled&&inputs.countertopLayoutMode!=="legacy"&&inputs.dryVanityEnabled){
    if(!(Number(inputs.dryVanityLengthMm)>0))
      omit("Bathroom", "건식세면대 하부장 길이를 입력해 주세요.", { dryVanityEnabled: false });
    else if(areaTop(inputs.dryVanityCountertop)&&!dryVanityCountertopDimensions(inputs).every(n=>n>0))
      omit("Bathroom", "건식세면대 상판 길이와 깊이를 입력해 주세요.", { dryVanityCountertop: "none" });
  }
  return { calculationInputs, issues };
}

function wallCoveringCarpentry(original, requestedSelections) {
  const savedSelections = original?.estimate_data?.itemBuilder?.selections;
  const work = wallCoveringWork(requestedSelections === undefined ? savedSelections : requestedSelections);
  return {
    length: work.length,
    changed: work.length !== wallCoveringWork(savedSelections).length,
    issues: [work.missingProduct&&wallCoveringProductMissing,work.incomplete&&wallCoveringMeasurementsMissing]
      .filter(Boolean).map(message=>({trade:"Carpentry",message})),
  };
}

function finishEstimateCalculation(snapshot, issues) {
  if (!issues.length) return applyManagementFinancials(snapshot);
  // Show only calculated work; the final discount may exceed this temporary subtotal.
  return { ...snapshot, incompleteItems: issues };
}

const usesWallpaperBase=inputs=>inputs.sectionWallpaperEnabled&&
  [inputs.wallpaperPublicMaterialGrade,inputs.wallpaperRoomMaterialGrade].includes('base');

async function trustedCostContext(existing,applyCurrent=false,includeWallpaperBase=false) {
  const rows = await supabaseFetch("/rest/v1/cost_items?select=item_code,category,item_name,unit,cost_price,default_margin_rate,is_active,updated_at&order=sort_order.asc");
  if (!rows.length) throw new ApiError(409, "운영 원가를 불러올 수 없어 견적을 계산하지 않았습니다.");
  const published = new Map(rows.map((row) => [row.item_code, row]));
  const oldSnapshot = applyCurrent?null:existing?.estimate_data?.costSnapshot;
  let preliminaryPolicy=oldSnapshot?.preliminaryPolicy || (!existing||applyCurrent?await publishedPreliminaryPolicy(createEstimateCalculation().policyDefaults(),rows):null);
  if(applyCurrent&&preliminaryPolicy&&existing?.estimate_data?.inputs?.bathroomTileRooms){
    preliminaryPolicy={...preliminaryPolicy,config:withBathroomTileMaterialPolicy(preliminaryPolicy.config,existing.estimate_data.costSnapshot?.preliminaryPolicy?.config??null)};
  }
  const saved = new Map((oldSnapshot?.items || []).map((item) => [item.itemCode, item]));
  const newWallpaperBase=includeWallpaperBase&&!saved.has(WALLPAPER_BASE_COST_CODE)?published.get(WALLPAPER_BASE_COST_CODE):null;
  if(newWallpaperBase&&preliminaryPolicy&&!Object.hasOwn(preliminaryPolicy.config.prices,WALLPAPER_BASE_COST_CODE)){
    const {config}=preliminaryPolicy;
    preliminaryPolicy={...preliminaryPolicy,config:{...config,prices:{
      ...config.prices,[WALLPAPER_BASE_COST_CODE]:amount(newWallpaperBase.cost_price),
    }}};
  }
  const rateValues = {};
  for (const definition of COST_ITEM_DEFINITIONS) {
    const old = saved.get(definition.itemCode);
    const current = published.get(definition.itemCode);
    if (old || current) rateValues[definition.inputId] = amount(old ? old.costPrice : current.cost_price);
  }
  if(preliminaryPolicy)Object.assign(rateValues,policyRateValues(preliminaryPolicy.config));
  const items = COST_ITEM_DEFINITIONS.filter((definition) => published.has(definition.itemCode)).map((definition) => {
    const row = published.get(definition.itemCode);
    return { itemCode: definition.itemCode, category: row.category, itemName: row.item_name, unit: row.unit,
      costPrice: amount(row.cost_price), defaultMarginRate: amount(row.default_margin_rate), isActive:row.is_active!==false, updatedAt: row.updated_at };
  });
  const carpentryPrices = {};
  for (const definition of COST_ITEM_DEFINITIONS.filter(d => d.category === "목공")) {
    const old = saved.get(definition.itemCode), current = published.get(definition.itemCode);
    const selected = old?.isActive===false?null:old || (current?.is_active === false ? null : current);
    if (selected && Number.isFinite(Number(old ? old.costPrice : selected.cost_price)) && (old ? old.costPrice : selected.cost_price) != null) carpentryPrices[definition.itemCode] = { price: preliminaryPolicy?.config.prices[definition.itemCode]??Number(old ? old.costPrice : selected.cost_price), source: old ? "저장 당시 원가" : "표준 원가 DB", standardPrice: current?.cost_price ?? null };
  }
  const snapshot=oldSnapshot?.items?.length?clone(oldSnapshot):{
    capturedAt: new Date().toISOString(), source: "supabase_cost_items", items,...(preliminaryPolicy?{preliminaryPolicy}:{}),
    costDbUpdatedAt: items.map((item) => item.updatedAt).filter(Boolean).sort().at(-1) || null,
  };
  if(oldSnapshot?.items?.length&&newWallpaperBase){
    snapshot.items.push(items.find(item=>item.itemCode===WALLPAPER_BASE_COST_CODE));
    if(preliminaryPolicy)snapshot.preliminaryPolicy=preliminaryPolicy;
  }
  return {rateValues,carpentryPrices,preliminaryPolicy,snapshot};
}

export function privateEstimateDefaults() {
  return Object.fromEntries(PRIVATE_ESTIMATE_INPUTS.map(id=>[id,ESTIMATE_INPUT_SCHEMA[id].value]));
}

// Same engine and rounding as the former browser runtime; only its execution location changes.
export async function calculatePrivilegedEstimate(body, context, { preview = false } = {}) {
  if(!['admin','manager'].includes(context.profile.role))throw new ApiError(403,'내부 견적 계산 권한이 없습니다.');
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['inputs','estimateId','rateValues','address','itemSelections','manualWorks'].includes(k))||!body.inputs||typeof body.inputs!=='object'||Array.isArray(body.inputs))throw new ApiError(400,'견적 입력값을 확인해 주세요.');
  if(JSON.stringify(body).length>100000)throw new ApiError(413,'견적 입력값이 너무 큽니다.');
  const incoming={};
  for(const [id,value] of Object.entries(body.inputs)){
    if(['projectSearch','projectSearchResults'].includes(id)){if(typeof value!=='string'||value.length>500)throw new ApiError(400,'견적 입력값을 확인해 주세요.');incoming[id]=value;continue;}
    if(!ESTIMATE_INPUT_SCHEMA[id])throw new ApiError(400,'허용되지 않은 견적 필드입니다.');
    incoming[id]=inputValue(id,value,true);
  }
  const original=body.estimateId?await readEstimate(body.estimateId):null,existing=baseEstimate(original);
  const old=existing?.estimate_data,baseline=normalizedInputs(old?.inputs||{},Boolean(existing));
  const inputs=mergeEstimateInputs(baseline,incoming,existing ? old?.inputs || {} : null);
  const address=incoming.clientAddress??body.address??existing?.address??old?.address??'';
  const compare=createEstimateCalculation(),effective=compare.effectiveEstimateInputOverrides(compare.readState(baseline));
  delete effective.existingPipeCleaningEnabled;Object.assign(baseline,effective);
  const changed=Object.keys(ESTIMATE_INPUT_SCHEMA).filter(id=>!metadataInputs.has(id)&&inputValue(id,inputs[id])!==inputValue(id,baseline[id]));
  const applyCurrent=inputs.preliminaryPolicySelection==='current';
  const wallCarpentry=wallCoveringCarpentry(original,body.itemSelections);
  const useStoredQuote=!applyCurrent&&!wallCarpentry.changed&&Array.isArray(old?.customerQuote?.groups)&&(!changed.length||changed.length===1&&changed[0]==='existingPipeCleaningEnabled');
  const { calculationInputs, issues } = estimateCalculationInputs(inputs,existing?(old||{}):null,{preview,preserveSnapshot:useStoredQuote});
  issues.push(...wallCarpentry.issues);
  const costs=await trustedCostContext(existing,applyCurrent,usesWallpaperBase(inputs));
  const rateValues={...costs.rateValues};
  if(body.rateValues!==undefined){
    if(!body.rateValues||typeof body.rateValues!=='object'||Array.isArray(body.rateValues))throw new ApiError(400,'적용 원가를 확인해 주세요.');
    for(const [id,value] of Object.entries(body.rateValues)){
      if(!COST_ITEM_DEFINITIONS.some(d=>d.inputId===id)||typeof value!=='number'||!Number.isFinite(value)||value<0||value>1e9)throw new ApiError(400,'적용 원가를 확인해 주세요.');
      if(!applyCurrent&&(!old?.costSnapshot?.items?.length||!changed.length))rateValues[id]=value;
    }
  }
  const preliminaryPolicy=costs.preliminaryPolicy?clone(costs.preliminaryPolicy):null;
  if(preliminaryPolicy)for(const definition of COST_ITEM_DEFINITIONS)if(Number.isFinite(rateValues[definition.inputId]))preliminaryPolicy.config.prices[definition.itemCode]=rateValues[definition.inputId];
  const carpentryPrices=clone(costs.carpentryPrices);
  if(preliminaryPolicy)for(const code of Object.keys(carpentryPrices))carpentryPrices[code].price=preliminaryPolicy.config.prices[code];
  const flooring = await resolveFlooring(inputs, old?.flooringCostSnapshot, {preview:preview&&!useStoredQuote});
  issues.push(...(flooring.issues||[]).map(message=>({trade:"Flooring",message})));
  const core=createEstimateCalculation({rateValues,carpentryPrices,preliminaryPolicy:preliminaryPolicy?.config,flooringRows:flooring.rows,wallCoveringLengthMm:wallCarpentry.length}),state=core.readState(calculationInputs),result=core.calculate(state);
  const costRows=describeSiteRows(result.details);
  if(!applyCurrent&&old?.costSnapshot?.items?.length&&!old.costSnapshot.preliminaryPolicy&&changed.length&&state.wallpaperMaterialEnabled&&!old.costSnapshot.items.some(i=>i.itemCode==='WALLPAPER_MATERIAL_PER_PYEONG'))throw new ApiError(409,'저장 당시 원가 스냅샷에 도배 자재비가 없어 현재 원가와 섞어 계산하지 않았습니다.');
  const groups=core.groupedCustomerItems(result.details,result.quoteLines),total=groups.reduce((n,g)=>n+amount(g.total),0),savedAt=new Date().toISOString();
  let snapshot=core.applyExistingPipeCleaningAdjustment({
    ...(old||{}),
    projectName:state.projectName,clientName:state.clientName,phone:state.clientPhone,areaPyeong:state.areaPyeong,status:state.status,
    address,savedAt,total,totalText:money(total),costTotal:result.directCost,
    marginRate:Number((result.actualMargin*100).toFixed(2)),costSnapshot:preliminaryPolicy?{...costs.snapshot,preliminaryPolicy}:costs.snapshot,
    inputs:{...(old?.inputs||{}),...inputs,...core.effectiveEstimateInputOverrides(state)},
    author:old?.author||{user_id:context.authUser.id,user_email:context.profile.email,role:context.profile.role},
    ...(inputs.flooringPlan ? { flooringCostSnapshot: flooring.snapshot, flooringSummary: flooring.summary } : {}),
    internalDetails:result.details,internalSummary:{directCost:result.directCost,customerRevenue:result.customerRevenue,profit:result.profit,marginRate:Number((result.actualMargin*100).toFixed(2)),discountRoom:result.discountRoom},
    costBreakdown:costRows, reviewNotice:costRows.some(r=>r.missing||r.stale)||state.carpentryCostMode==='assembly-v1'&&state.carpentryCeilingFanUnits>0,
    customerQuote:{projectName:state.projectName,clientName:state.clientName,phone:state.clientPhone,areaPyeong:state.areaPyeong,status:state.status,savedAt,total,totalText:money(total),groups},
  },state.existingPipeCleaningEnabled);
  if(useStoredQuote&&changed.length===0)snapshot=clone(old);
  else if(useStoredQuote)snapshot=core.applyExistingPipeCleaningAdjustment(old,inputs.existingPipeCleaningEnabled === true);
  Object.assign(snapshot,{projectName:state.projectName,clientName:state.clientName,phone:state.clientPhone,areaPyeong:state.areaPyeong,status:state.status,address,savedAt,
    inputs:{...snapshot.inputs,...incoming,...baseCountertopPolicyValues(inputs),clientAddress:address}});
  snapshot.inputs.preliminaryPolicySelection='saved';
  Object.assign(snapshot.customerQuote,{projectName:snapshot.projectName,clientName:snapshot.clientName,phone:snapshot.phone,areaPyeong:snapshot.areaPyeong,status:snapshot.status,savedAt});
  snapshot=await appendEstimateItems(snapshot,body.itemSelections,original,context,body.manualWorks,{preview});
  snapshot=finishEstimateCalculation(snapshot,issues);
  if(snapshot.itemBuilder||Number(snapshot.inputs.managementCost)||Number(snapshot.inputs.managementDiscount)){result.directCost=snapshot.costTotal;result.customerRevenue=snapshot.total;result.profit=snapshot.internalSummary.profit;result.details=snapshot.internalDetails;result.actualMargin=snapshot.marginRate===null?null:snapshot.marginRate/100;}
  return {snapshot,result,costRows:snapshot.costBreakdown||costRows};
}

export async function calculateStaffEstimate(validated, context, existing = null, { preview = false } = {}) {
  const original=existing;existing=baseEstimate(existing);
  const oldData = existing?.estimate_data;
  const baseline = normalizedInputs({ ...(oldData?.inputs || {}), ...(existing ? {
    projectName: existing.project_name, clientName: existing.client_name || "", clientPhone: existing.phone || "",
    areaPyeong: String(existing.area_pyeong ?? 0), estimateStatus: existing.status || "견적",
  } : {}) },Boolean(existing));
  // Match the existing UI's section gating without repricing a loaded snapshot.
  const comparisonCore = createEstimateCalculation();
  const effectiveBaseline = comparisonCore.effectiveEstimateInputOverrides(comparisonCore.readState(baseline));
  delete effectiveBaseline.existingPipeCleaningEnabled;
  Object.assign(baseline, effectiveBaseline);
  const inputs = mergeEstimateInputs(baseline, validated.inputs, existing ? oldData?.inputs || {} : null);
  const changed = staffInputIds.filter((id) => inputValue(id, inputs[id]) !== inputValue(id, baseline[id]));
  const calculating = changed.filter((id) => !metadataInputs.has(id));
  const hasStoredQuote = Array.isArray(oldData?.customerQuote?.groups);
  const wallCarpentry=wallCoveringCarpentry(original,validated.itemSelections);
  const useStoredQuote = hasStoredQuote && !wallCarpentry.changed && (!calculating.length || calculating.length===1&&calculating[0]==="existingPipeCleaningEnabled");
  const { calculationInputs, issues } = estimateCalculationInputs(inputs,existing?(oldData||{}):null,{preview,preserveSnapshot:useStoredQuote});
  issues.push(...wallCarpentry.issues);
  let snapshot;
  let recalculated = false;
  if (useStoredQuote && calculating.length === 0) snapshot = clone(oldData);
  else if (useStoredQuote) {
    snapshot = createEstimateCalculation().applyExistingPipeCleaningAdjustment(oldData, inputs.existingPipeCleaningEnabled);
  } else {
    recalculated = true;
    const costs = await trustedCostContext(existing,false,usesWallpaperBase(inputs));
    const flooring = await resolveFlooring(inputs, oldData?.flooringCostSnapshot, {preview});
    issues.push(...(flooring.issues||[]).map(message=>({trade:"Flooring",message})));
    const core = createEstimateCalculation({ rateValues: costs.rateValues, carpentryPrices: costs.carpentryPrices,
      preliminaryPolicy:costs.preliminaryPolicy?.config, flooringRows: flooring.rows, wallCoveringLengthMm:wallCarpentry.length });
    const state = core.readState(calculationInputs);
    if (oldData?.costSnapshot?.items?.length && !oldData.costSnapshot.preliminaryPolicy && state.wallpaperMaterialEnabled
      && !oldData.costSnapshot.items.some((item) => item.itemCode === "WALLPAPER_MATERIAL_PER_PYEONG")) {
      throw new ApiError(409, "저장 당시 원가 스냅샷에 도배 자재비가 없어 현재 원가와 섞어 저장하지 않았습니다.");
    }
    const result = core.calculate(state);
    const groups = core.groupedCustomerItems(result.details, result.quoteLines);
    const total = groups.reduce((sum, group) => sum + amount(group.total), 0);
    snapshot = core.applyExistingPipeCleaningAdjustment({
      ...(oldData || {}), inputs: { ...(oldData?.inputs || {}), ...inputs, ...core.effectiveEstimateInputOverrides(state) },
      projectName: state.projectName, clientName: state.clientName, phone: state.clientPhone,
      areaPyeong: state.areaPyeong, status: state.status, total, totalText: money(total),
      costTotal: result.directCost, marginRate: Number((result.actualMargin * 100).toFixed(2)),
      costSnapshot: costs.snapshot, internalDetails: result.details, costBreakdown: describeSiteRows(result.details),
      ...(inputs.flooringPlan ? { flooringCostSnapshot: flooring.snapshot, flooringSummary: flooring.summary } : {}),
      reviewNotice: describeSiteRows(result.details).some(r=>r.missing||r.stale)||state.carpentryCostMode==='assembly-v1'&&state.carpentryCeilingFanUnits>0,
      internalSummary: { directCost: result.directCost, customerRevenue: result.customerRevenue,
        profit: result.profit, marginRate: Number((result.actualMargin * 100).toFixed(2)), discountRoom: result.discountRoom },
      customerQuote: { projectName: state.projectName, clientName: state.clientName, phone: state.clientPhone,
        areaPyeong: state.areaPyeong, status: state.status, total, totalText: money(total), groups },
    }, state.existingPipeCleaningEnabled);
  }
  const projectName = text(inputs.projectName).trim();
  if (!projectName && !preview) throw new ApiError(400, "프로젝트명을 입력해 주세요.");
  const address = validated.inputs.clientAddress ?? validated.address ?? existing?.address ?? oldData?.address ?? "";
  Object.assign(snapshot, { projectName, clientName: text(inputs.clientName), phone: text(inputs.clientPhone),
    areaPyeong: amount(inputs.areaPyeong), status: text(inputs.estimateStatus) || "견적",
    address,
    inputs: { ...(recalculated ? snapshot.inputs : { ...(snapshot.inputs || {}), ...validated.inputs, ...baseCountertopPolicyValues(inputs) }), clientAddress: address }, savedAt: new Date().toISOString(),
  });
  if (!existing) snapshot.author = { user_id: context.authUser.id, user_email: context.profile.email, role: context.profile.role };
  Object.assign(snapshot.customerQuote, { projectName: snapshot.projectName, clientName: snapshot.clientName,
    phone: snapshot.phone, areaPyeong: snapshot.areaPyeong, status: snapshot.status, savedAt: snapshot.savedAt });
  return finishEstimateCalculation(await appendEstimateItems(snapshot,validated.itemSelections,original,context,validated.manualWorks,{preview}),issues);
}

export function estimateRowPayload(snapshot) {
  return { project_name: snapshot.projectName, client_name: snapshot.clientName, phone: snapshot.phone,
    address: snapshot.address, area_pyeong: snapshot.areaPyeong, status: snapshot.status,
    total_price: snapshot.total, cost_total: snapshot.costTotal, margin_rate: snapshot.marginRate,
    estimate_data: snapshot };
}
