import { beforeEach, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createEstimateCalculation, ESTIMATE_INPUT_SCHEMA as serverSchema } from "../../../app/api/os/_lib/calculation/calculator/estimate-core.js";
import { PRELIMINARY_WORK_INPUT_SCHEMA, ESTIMATE_INPUT_SCHEMA } from "../../../public/os-app/src/estimate-inputs.js";
import { createEstimateRestore } from "../../../public/os-app/src/estimate-restore.js";
import { buildEstimateState } from "../../../public/os-app/src/estimate-state.js";
import { readEstimateForm } from "../../../public/os-app/src/estimate-form.js";
import { buildPreliminaryPlan } from "../../../public/os-app/src/detailed-preliminary.js";
import { workDefinitions, newWorkState } from "../../../public/os-app/src/detailed-work-review.js";
import {mountTradeRevisionInputs} from "../../../public/os-app/src/trade-revision-view.js";
import {mountBathroomTileInputs} from "../../../public/os-app/src/bathroom-tile-view.js";
import {createEstimatePrint} from "../../../public/os-app/src/estimate-print.js";
import {mountPreliminaryEstimateView} from "../../../public/os-app/src/preliminary-estimate-view.js";
import {mountSiteCostView} from "../../../public/os-app/src/site-cost-view.js";
import {mountEstimateItemBuilder} from "../../../public/os-app/src/estimate-item-builder.js";
import {bathroomTileAmounts} from "../../../app/api/os/_lib/calculation/calculator/bathroom-tile.js";

const mock = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../../../app/api/os/_lib/server", () => ({
  ApiError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
  supabaseFetch: (...args) => mock.fetch(...args), errorResponse: e => Response.json({ error: e.message }, { status: e.status || 500 }),
}));
import { calculateStaffEstimate, calculatePrivilegedEstimate, validateStaffBody, projectStaffEstimate, estimateRowPayload } from "../../../app/api/os/estimates/_lib/estimates.js";
const actor = role => ({ authUser: { id: "synthetic-only" }, profile: { role, email: "synthetic@example.invalid" } });
const calc = inputs => { const core = createEstimateCalculation(); return core.calculate(core.readState(inputs)); };
const demo = { sectionDemolitionEnabled: true, demolitionBasicEnabled: true, demolitionBasicArea: "10" };
const wood = { sectionCarpentryEnabled: true, carpentryMoldingEnabled: true, carpentryBaseboardEnabled: true };
const elec = { sectionElectricalEnabled: true, electricalOutletMoveEnabled: true, electricalOutletMoveUnits: "3", electricalSwitchMoveEnabled: true, electricalSwitchMoveUnits: "2" };
const row = (r, name) => r.details.find(d => d.item === name);
beforeEach(() => mock.fetch.mockResolvedValue([{ item_code: "DEMO_CABINET_PER_JA", cost_price: 25000, unit: "자", default_margin_rate: .3, is_active: true }]));

const contactInputs = {
  clientAddress: "Synthetic apartment 101",
  constructionManagerName: "Test lead",
  constructionManagerTitle: "Site lead",
  constructionManagerPhone: "010-0000-1234",
};

test.each(["admin", "manager", "staff"])("%s saves contract contacts without repricing an existing estimate", async role => {
  const save = async (inputs, existing = null) => role === "staff"
    ? calculateStaffEstimate(validateStaffBody({ inputs }), actor(role), existing)
    : (await calculatePrivilegedEstimate({ inputs, ...(existing ? { estimateId: existing.id } : {}) }, actor(role))).snapshot;
  const first = await save({ ...demo, ...contactInputs, projectName: "Synthetic" });
  expect(first).toMatchObject({ address: contactInputs.clientAddress, inputs: contactInputs });
  first.total = first.customerQuote.total = 4823000;
  const original = JSON.parse(JSON.stringify({ ...estimateRowPayload(first), id: "20000000-0000-4000-8000-000000000004" }));
  const expected = { ...contactInputs, clientAddress: "New apartment 102", constructionManagerName: "New lead" };
  if (role !== "staff") mock.fetch.mockResolvedValueOnce([original]);
  const saved = await save(expected, original);
  expect(saved.total).toBe(4823000);
  expect(saved.customerQuote.groups).toEqual(original.estimate_data.customerQuote.groups);
  expect(projectStaffEstimate(estimateRowPayload(saved))).toMatchObject({ address: expected.clientAddress, inputs: expected });
  expect(original.estimate_data.inputs).toMatchObject(contactInputs);
});

test("restores contact fields and clears them when an older estimate is opened", () => {
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const elements=Object.fromEntries([...document.querySelectorAll("[id]")].map(node=>[node.id,node]));
  const restore=createEstimateRestore({document,elements,excludedInputById:{}});
  const fields=Object.keys(contactInputs);
  for(const id of fields){
    expect(elements[id].closest(".project-info-grid")).not.toBeNull();
    expect(serverSchema[id]).toEqual(ESTIMATE_INPUT_SCHEMA[id]);
    expect(elements[id].maxLength).toBe(serverSchema[id].maxLength);
  }
  restore.restoreEstimateForm({inputs:contactInputs});
  expect(fields.map(id=>elements[id].value)).toEqual(Object.values(contactInputs));
  restore.restoreEstimateForm({address:"Legacy address",inputs:{}});
  expect(fields.map(id=>elements[id].value)).toEqual(["Legacy address","","",""]);
  expect(projectStaffEstimate({address:"Legacy address"}).inputs.clientAddress).toBe("Legacy address");
  expect(()=>validateStaffBody({inputs:{constructionManagerPhone:"invalid"}})).toThrow(/연락처/);
});

test("non-bathroom tile opens directly after the bathroom rows and keeps entered values while unchecked",()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  mountTradeRevisionInputs(document);
  const sync=mountBathroomTileInputs(document), get=id=>document.getElementById(id);
  const restore=createEstimateRestore({document,elements:Object.fromEntries([...document.querySelectorAll("[id]")].map(n=>[n.id,n])),excludedInputById:{}});
  const tile=get("nonBathroomTileEnabled"),area=get("nonBathroomTileArea"),fields=get("nonBathroomTileFields");
  get("bathroomUnits").value="2";
  get("sectionBathroomEnabled").checked=true;
  sync();restore.syncSectionLocks();restore.syncBlockLocks();
  expect(tile.closest("[data-non-bathroom-tile]").previousElementSibling.querySelectorAll("legend")).toHaveLength(2);
  expect(fields.hidden).toBe(true);
  expect(area.disabled).toBe(true);
  tile.checked=true;
  sync();restore.syncSectionLocks();restore.syncBlockLocks();
  expect(fields.hidden).toBe(false);
  expect(area.disabled).toBe(false);
  area.value="10";
  expect(get("nonBathroomTileProduct").options).toHaveLength(7);
  get("nonBathroomTileProduct").value="ara-600";
  tile.checked=false;
  sync();restore.syncSectionLocks();restore.syncBlockLocks();
  expect(fields.hidden).toBe(true);
  expect(area.value).toBe("10");
  expect(get("nonBathroomTileProduct").value).toBe("ara-600");
});

test("non-bathroom tile prices and saves independently without changing the bathroom count or prices",async()=>{
  const inputs={projectName:"Synthetic tile",sectionBathroomEnabled:true,bathroomUnits:"0",
    tileEnabled:false,nonBathroomTileEnabled:true,nonBathroomTileScope:"현관",nonBathroomTileArea:"10",nonBathroomTileProduct:"ara-600"};
  const original=await calculateStaffEstimate(validateStaffBody({inputs}),actor("staff"));
  expect(original.internalDetails).toMatchObject([
    {item:"욕실 외 타일 (현관) 자재 (실속형 600×600)",cost:146880,customerRevenue:190000},
    {item:"욕실 외 타일 (현관) 시공 인건비",cost:266000,customerRevenue:345000},
  ]);
  expect(bathroomTileAmounts({wallLengthMm:0,floorArea:10,floorTile:"ara-600",labor:true},true).labor).toBe(700000);
  const large=calc({...inputs,nonBathroomTileArea:"40"});
  const sameRule=bathroomTileAmounts({wallLengthMm:0,floorArea:40,floorTile:"ara-600",labor:true},true);
  expect(large.details.map(d=>d.cost)).toEqual([sameRule.tile,sameRule.labor]);
  const saved=estimateRowPayload(original), publicQuote=projectStaffEstimate(saved);
  expect(publicQuote).not.toHaveProperty("internalDetails");
  expect(publicQuote.inputs).toMatchObject({bathroomUnits:"0",nonBathroomTileEnabled:true,nonBathroomTileScope:"현관",nonBathroomTileArea:"10",nonBathroomTileProduct:"ara-600"});
  expect(publicQuote.customerQuote.groups).toEqual([expect.objectContaining({label:"욕실",total:535000})]);
  const reopened=await calculateStaffEstimate(validateStaffBody({inputs:publicQuote.inputs}),actor("staff"),saved);
  expect(reopened.total).toBe(original.total);
  const bath={...inputs,bathroomUnits:"1",tileEnabled:true,bathroomTileRooms:JSON.stringify([{wallLengthMm:8000,floorArea:4,wallTile:"ara-1200",floorTile:"ara-600",labor:true,jolly:false}])};
  const withTile=calc(bath),without=calc({...bath,nonBathroomTileEnabled:false});
  expect(withTile.details.filter(d=>!d.item.startsWith("욕실 외 타일"))).toEqual(without.details);
  expect(withTile.directCost-without.directCost).toBe(412880);
});

test.each(["legacy","v2"])("adds outside tile to an older %s quote without repricing its bathroom",async version=>{
  const rooms=version==="legacy"?"":JSON.stringify([{wallLengthMm:8000,floorArea:4,wallTile:"ara-1200",floorTile:"ara-600",labor:true,jolly:false}]);
  const inputs={projectName:"Existing synthetic tile quote",sectionBathroomEnabled:true,bathroomUnits:"1",tileEnabled:true,
    tradeFormulaVersion:version,bathroomTileRooms:rooms};
  const original=await calculateStaffEstimate(validateStaffBody({inputs}),actor("staff"));
  for(const key of Object.keys(original.inputs).filter(key=>key.startsWith("nonBathroomTile")))delete original.inputs[key];
  const existing=estimateRowPayload(original),before=structuredClone(existing);
  const untouched=await calculateStaffEstimate(validateStaffBody({inputs:{}}),actor("staff"),existing);
  expect(untouched.customerQuote.groups).toEqual(original.customerQuote.groups);
  expect(projectStaffEstimate(existing).inputs.nonBathroomTileEnabled).toBe(false);
  const updated=await calculateStaffEstimate(validateStaffBody({inputs:{nonBathroomTileEnabled:true,nonBathroomTileScope:"현관",
    nonBathroomTileArea:"10",nonBathroomTileProduct:"ara-600"}}),actor("staff"),existing);
  expect(updated.inputs.bathroomTileRooms).toBe(rooms);
  expect(updated.internalDetails.filter(d=>!d.item.startsWith("욕실 외 타일"))).toEqual(original.internalDetails);
  expect(updated.total-original.total).toBe(535000);
  expect(existing).toEqual(before);
});

test("missing outside tile area leaves the other estimate rows priced but blocks saving",async()=>{
  const inputs={...demo,projectName:"Synthetic tile missing area",sectionBathroomEnabled:true,
    bathroomUnits:"0",nonBathroomTileEnabled:true,nonBathroomTileArea:"0"};
  const request=validateStaffBody({inputs});
  const preview=await calculateStaffEstimate(request,actor("staff"),null,{preview:true});
  expect(preview.total).toBeGreaterThan(0);
  expect(preview.incompleteItems).toEqual([{trade:"Bathroom",message:"욕실 외 타일 시공면적을 입력해 주세요."}]);
  await expect(calculateStaffEstimate(request,actor("staff"))).rejects.toThrow(/욕실 외 타일 시공면적/);
  await expect(calculateStaffEstimate(validateStaffBody({inputs:{...inputs,nonBathroomTileArea:"10"}}),actor("staff"))).rejects.toThrow(/욕실 외 타일 제품/);
});

test("outside tile remains distinguishable in a detailed quote even when the old reference omits its input fields",()=>{
  const source={inputs:{sectionBathroomEnabled:true,nonBathroomTileEnabled:true,nonBathroomTileScope:"현관",nonBathroomTileArea:"10",nonBathroomTileProduct:"ara-600"}};
  expect(buildPreliminaryPlan(source,"test")).toMatchObject({rows:[],reviews:[{label:"욕실 외 타일",inputs:["nonBathroomTileScope","nonBathroomTileArea","nonBathroomTileProduct"],standardIds:["std-TILE_AREA"]}]});
  const legacyReference={inputs:{},customerQuote:{groups:[{label:"욕실",total:535000,items:[{name:"욕실 외 타일 (현관) 자재",amount:190000},{name:"욕실 외 타일 (현관) 시공 인건비",amount:345000}]}]}};
  expect(buildPreliminaryPlan(legacyReference,"test").reviews).toEqual([expect.objectContaining({label:"욕실 외 타일",standardIds:["std-TILE_AREA"]})]);
});

test("Khanstone products and thickness appear only for the matching active work",()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const sync=mountTradeRevisionInputs(document), get=id=>document.getElementById(id);
  const base=get("baseKhanstoneProduct"), side=get("islandSideKhanstoneProduct");
  for(const id of ["sectionFurnitureEnabled","baseEnabled","baseCountertopEnabled","islandEnabled"])get(id).checked=true;
  get("baseCountertop").value="ceramic";
  get("islandSideFinish").value="khanstone";
  get("islandSideFinishCount").value="0";
  sync();
  expect(base.disabled).toBe(true);
  expect(side.disabled).toBe(true);
  get("baseCountertop").value="khanstone";
  get("islandSideFinishCount").value="2";
  sync();
  expect(base.options).toHaveLength(13);
  expect(base.closest("label").hidden).toBe(false);
  expect(base.required).toBe(false);
  get("lowerCabinetM").value="1000";
  sync();
  expect(base.required).toBe(true);
  expect(side.disabled).toBe(false);
  expect(get("islandCounterThickness").disabled).toBe(false);
  get("khanstoneCatalogVersion").value="";
  sync();
  expect(base.required).toBe(false);
  expect(base.options[0].textContent).toBe("기존 단가");
});

test("Khanstone new quotes require an actual model and retain it on save and staff projection",async()=>{
  const inputs={projectName:"Synthetic Khanstone",sectionFurnitureEnabled:true,
    tradeFormulaVersion:"v2",countertopLayoutMode:"current",khanstoneCatalogVersion:"v1",
    baseEnabled:true,baseCountertopEnabled:true,baseCountertop:"khanstone",lowerCabinetM:"1000",
    baseCounterThickness:"20"};
  expect(()=>validateStaffBody({inputs:{...inputs,baseKhanstoneProduct:"unknown"}})).toThrow();
  await expect(calculateStaffEstimate(validateStaffBody({inputs}),actor("staff"))).rejects.toThrow(/제품을 선택/);
  await expect(calculateStaffEstimate(validateStaffBody({inputs:{...inputs,baseKhanstoneProduct:"denver",
    homebarEnabled:true,homebarM:"1400",homebarMidway:"khanstone",homebarMidwayKhanstoneProduct:"eden"}}),actor("staff"))).rejects.toThrow(/시공 높이/);
  const saved=await calculateStaffEstimate(validateStaffBody({inputs:{...inputs,baseKhanstoneProduct:"denver"}}),actor("staff"));
  expect(saved.internalDetails.find(d=>d.item.includes("칸스톤 덴버"))).toMatchObject({cost:350000,customerRevenue:455000});
  const reopened=projectStaffEstimate(estimateRowPayload(saved));
  expect(reopened.inputs).toMatchObject({baseKhanstoneProduct:"denver",baseCounterThickness:"20"});
  expect(reopened).not.toHaveProperty("internalDetails");
});

test("a missing homebar measurement leaves other work priced in preview only", async () => {
  const inputs = { ...demo, projectName: "Synthetic", tradeFormulaVersion: "v2", countertopLayoutMode: "current",
    khanstoneCatalogVersion: "v1", sectionFurnitureEnabled: true, homebarEnabled: true,
    homebarM: "1400", homebarMidway: "khanstone", homebarMidwayKhanstoneProduct: "eden", homebarMidwayHeightMm: "0" };
  const { snapshot } = await calculatePrivilegedEstimate({ inputs }, actor("admin"), { preview: true });
  const staff = await calculateStaffEstimate(validateStaffBody({ inputs }), actor("staff"), null, { preview: true });
  expect(staff.incompleteItems).toEqual(snapshot.incompleteItems);
  expect(snapshot.incompleteItems).toEqual([{ trade: "Furniture", message: "홈바장 미드웨이의 시공 높이를 입력해 주세요." }]);
  expect(snapshot.total).toBeGreaterThan(1040000);
  expect(snapshot.customerQuote.groups.find(group => group.label === "철거").total).toBe(1040000);
  expect(snapshot.internalDetails.some(item => item.item.includes("미드웨이"))).toBe(false);
  expect(snapshot.inputs.homebarMidway).toBe("khanstone");
  expect(projectStaffEstimate(estimateRowPayload(staff))).not.toHaveProperty("internalDetails");
  await expect(calculateStaffEstimate(validateStaffBody({ inputs }), actor("staff"))).rejects.toThrow(/시공 높이/);
  await expect(calculatePrivilegedEstimate({ inputs }, actor("admin"))).rejects.toThrow(/시공 높이/);
  const ready = (await calculatePrivilegedEstimate({ inputs: { ...inputs, homebarMidwayHeightMm: "600" } }, actor("admin"))).snapshot;
  expect(ready).not.toHaveProperty("incompleteItems");
  expect(ready.total).toBeGreaterThan(snapshot.total);
});

test("missing bathroom tile dimensions do not price that surface or incomplete labor", async () => {
  const inputs = { ...demo, projectName: "Synthetic", sectionBathroomEnabled: true, bathroomUnits: "1", tileEnabled: true,
    bathroomTileRooms: JSON.stringify([{ wallLengthMm: 0, wallTile: "ara-1200", floorArea: 4, floorTile: "ara-600", labor: true, jolly: false }]) };
  const { snapshot } = await calculatePrivilegedEstimate({ inputs }, actor("admin"), { preview: true });
  expect(snapshot.incompleteItems).toEqual([{ trade: "Bathroom", message: "욕실 1 벽체 총길이를 입력해 주세요." }]);
  expect(snapshot.internalDetails.some(item => item.item.includes("타일 자재") && item.item.includes("바닥 실속형"))).toBe(true);
  expect(snapshot.internalDetails.some(item => item.item.includes("타일 시공 인건비"))).toBe(false);
  expect(JSON.parse(snapshot.inputs.bathroomTileRooms)).toEqual(JSON.parse(inputs.bathroomTileRooms));
  await expect(calculatePrivilegedEstimate({ inputs }, actor("admin"))).rejects.toThrow(/총길이/);
});

test("a cost provider failure cannot be downgraded to an incomplete subtotal", async () => {
  mock.fetch.mockRejectedValueOnce(new Error("cost unavailable"));
  await expect(calculatePrivilegedEstimate({ inputs: { ...demo, sectionFlooringEnabled: true } }, actor("admin"), { preview: true }))
    .rejects.toThrow("cost unavailable");
});

test.each([["normal", 800000, 1040000], ["special", 1200000, 1560000]])("basic %s uses independent area and one markup", (type, cost, sale) => {
  const r = calc({ ...demo, areaPyeong: "45", demolitionBasicType: type });
  expect(r.directCost).toBe(cost); expect(r.customerRevenue).toBe(sale);
  expect(r.details).toHaveLength(1); expect(r.details[0].quantity).toBe("10평");
});
test("normal-special-normal switching and deselection do not erase retained inputs", () => {
  const core = createEstimateCalculation();
  for (const [type, cost] of [["normal", 800000], ["special", 1200000], ["normal", 800000]]) expect(core.calculate(core.readState({ ...demo, demolitionBasicType: type })).directCost).toBe(cost);
  expect(core.calculate(core.readState({ demolitionBasicEnabled: false })).directCost).toBe(0);
  expect(core.readState().demolitionBasicArea).toBe(10);
});
test.each([
  { demolitionFurnitureEnabled: true, demolitionFurnitureM: "3100" },
  { demolitionFloorEnabled: true, areaPyeong: "30" },
  { demolitionCeilingEnabled: true, areaPyeong: "30" },
  { demolitionFurnitureEnabled: true, demolitionFurnitureM: "3100", demolitionFloorEnabled: true, demolitionCeilingEnabled: true, areaPyeong: "30" },
])("existing demolition is additive, never replaced or deducted: %j", existing => {
  const before = calc({ sectionDemolitionEnabled: true, ...existing });
  const after = calc({ ...demo, ...existing });
  expect(after.directCost - before.directCost).toBe(800000);
  expect(after.details.filter(d => !d.item.startsWith("기본철거"))).toEqual(before.details);
});
test.each([[20, 0, 36000], [0, 30, 63000], [20, 30, 99000], [21.5, 31.2, 104220]])("materials %s/%s add once without changing labor", (m, b, extra) => {
  const before = calc(wood), after = calc({ ...wood, carpentryMoldingLengthM: String(m), carpentryBaseboardLengthM: String(b) });
  expect(after.directCost - before.directCost).toBe(extra);
  expect(after.details.filter(d => !/자재$/.test(d.item))).toEqual(before.details.filter(d => !/자재$/.test(d.item)));
  expect(after.details.filter(d => /^(천장몰딩|걸레받이) 자재$/.test(d.item)).reduce((n, d) => n + d.revenue, 0)).toBeCloseTo(extra * 1.3);
});
test("unchecked material inputs never add costs; no length is invented", () => {
  expect(calc({ sectionCarpentryEnabled: true, carpentryMoldingLengthM: "20", carpentryBaseboardLengthM: "30" }).directCost).toBe(0);
  expect(calc(wood).details.some(d => /^(천장몰딩|걸레받이) 자재$/.test(d.item))).toBe(false);
});
test.each([[true, false, 450000], [false, true, 300000], [true, true, 750000], [false, false, 0]])("independent outlet/switch %s/%s", (a, b, cost) => {
  const r = calc({ ...elec, electricalOutletMoveEnabled: a, electricalSwitchMoveEnabled: b });
  expect(r.directCost).toBe(cost); expect(r.customerRevenue).toBe(cost * 1.3);
});
test("moves coexist with standard installation without changing it", () => {
  const existing = { sectionElectricalEnabled: true, electricalEnabled: true, standardLightingEnabled: true, standardSwitchEnabled: true };
  const before = calc(existing), after = calc({ ...elec, ...existing });
  expect(after.directCost - before.directCost).toBe(750000);
  expect(after.details.filter(d => !d.item.endsWith("위치 이동"))).toEqual(before.details);
  expect(row(after, "콘센트 위치 이동").revenue).toBe(585000); expect(row(after, "스위치 위치 이동").revenue).toBe(390000);
});
test("section gates and invalid counts cannot generate unwanted work", () => {
  expect(calc({ ...demo, sectionDemolitionEnabled: false }).directCost).toBe(0);
  expect(calc({ ...elec, sectionElectricalEnabled: false }).directCost).toBe(0);
  expect(calc({ ...elec, electricalOutletMoveUnits: "-3", electricalSwitchMoveUnits: "2.9" }).directCost).toBe(300000);
  for (const value of ["-1", "Infinity", "not-a-number"]) expect(() => validateStaffBody({ inputs: { electricalOutletMoveUnits: value } })).toThrow();
});
test("new public fields match server schema and existing form event identity", () => {
  document.body.innerHTML = readFileSync("public/os-app/index.html", "utf8");
  const sync=mountTradeRevisionInputs(document);
  mountBathroomTileInputs(document);
  const flooringPlan=document.createElement("input");
  flooringPlan.type="hidden";flooringPlan.id="flooringPlan";
  document.getElementById("flooringProductControls").before(flooringPlan);
  sync();
  const el = Object.fromEntries(Object.keys(ESTIMATE_INPUT_SCHEMA).map(id => [id, document.getElementById(id)]));
  for (const [id, schema] of Object.entries(PRELIMINARY_WORK_INPUT_SCHEMA)) {
    expect(serverSchema[id]).toEqual(schema); expect(document.querySelectorAll(`[id="${id}"]`), id).toHaveLength(1);
  }
  el.sectionDemolitionEnabled.checked = true; el.demolitionBasicEnabled.checked = true; el.demolitionBasicArea.value = "10";
  expect(buildEstimateState(readEstimateForm(el), .3).demolitionBasicArea).toBe(10);
  const restore = createEstimateRestore({ document, elements: el, excludedInputById: {} });
  restore.restoreInputValues({ projectName: "OLD", sectionDemolitionEnabled: true });
  expect(el.demolitionBasicEnabled.checked).toBe(false); expect(el.demolitionBasicArea.value).toBe("0");
  restore.restoreInputValues({ ...demo, demolitionBasicType: "special", ...elec, ...wood, carpentryMoldingLengthM: "20" });
  expect(el.demolitionBasicType.value).toBe("special"); expect(el.carpentryMoldingLengthM.value).toBe("20000");
});

test("countertop fields sit under their own cabinet; the base only exposes material and Khanstone details", () => {
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const sync=mountTradeRevisionInputs(document), get=id=>document.getElementById(id);
  const hidden=id=>Boolean(get(id).closest("[hidden]"));
  for(const id of ["sectionFurnitureEnabled","baseEnabled","baseCountertopEnabled","homebarEnabled","sectionBathroomEnabled"])get(id).checked=true;
  get("lowerCabinetM").value="3200";
  sync();
  expect(document.body.textContent).not.toContain("상판 규격·운반");
  expect(hidden("countertopTransport")).toBe(true);
  expect(hidden("baseCounterWidthMm")).toBe(true);
  expect(get("homebarM").closest("label").textContent).toContain("상하부장 길이");
  expect(hidden("homebarTallLengthMm")).toBe(false);
  expect(hidden("dryVanityLengthMm")).toBe(false);
  expect(get("dryVanityLengthMm").disabled).toBe(true);
  get("baseCountertopEnabled").checked=false;
  get("baseCountertop").value="khanstone";
  get("dryVanityEnabled").checked=true;
  get("dryVanityLengthMm").value="900";
  get("dryVanityCountertop").value="ceramic";
  sync();
  expect(hidden("baseCounterWidthMm")).toBe(true);
  expect(hidden("baseCounterCustomSize")).toBe(true);
  expect(hidden("baseCountertopEnabled")).toBe(true);
  expect(document.body.textContent).not.toContain("상하부장 상판 적용");
  expect(hidden("baseKhanstoneProduct")).toBe(false);
  expect(hidden("baseCounterThickness")).toBe(false);
  expect(hidden("dryVanityLengthMm")).toBe(false);
  expect(hidden("dryVanityCounterThickness")).toBe(false);
  expect(get("dryVanityCounterThickness").disabled).toBe(true);
  get("dryVanityCountertop").value="khanstone";
  sync();
  expect(hidden("dryVanityCounterThickness")).toBe(false);
  expect(get("dryVanityCounterThickness").disabled).toBe(false);
});

test("the tall cabinet and rice cooker block follows the base block without requiring that selection",()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const sync=mountTradeRevisionInputs(document),get=id=>document.getElementById(id);
  const base=get("baseEnabled").closest(".furniture-block"),box=get("tallRiceCabinetToggle").closest(".furniture-block");
  expect(base.nextElementSibling).toBe(box);
  expect(box.contains(get("tallCabinetM"))).toBe(true);
  expect(box.contains(get("riceCabinetUnits"))).toBe(true);
  get("sectionFurnitureEnabled").checked=true;
  get("baseEnabled").checked=false;sync();
  expect(get("tallCabinetM").disabled).toBe(true);
  get("tallRiceCabinetToggle").click();sync();
  expect(get("tallRiceCabinetMode").value).toBe("on");
  expect(get("tallCabinetM").disabled).toBe(false);
});

test("cabinet checkboxes leave fields visible and preserve quantities when switched off",()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const sync=mountTradeRevisionInputs(document),get=id=>document.getElementById(id);
  for(const id of ["sectionFurnitureEnabled","sectionBathroomEnabled"])get(id).checked=true;
  const elements=Object.fromEntries(Object.keys(ESTIMATE_INPUT_SCHEMA).map(id=>[id,get(id)]));
  const restore=createEstimateRestore({document,elements,excludedInputById:{}});
  const change=()=>{restore.syncSectionLocks();restore.syncBlockLocks();sync();};
  change();
  for(const [toggleId,fieldId] of [["furnitureDoorsToggle","furnitureTallDoors"],["vanityToggle","vanityMm"],["dryVanityEnabled","dryVanityLengthMm"]]){
    const toggle=get(toggleId),field=get(fieldId);
    expect(field.closest("[hidden]")).toBeNull();
    expect(field.disabled).toBe(true);
    toggle.click();change();
    expect(field.disabled).toBe(false);
    field.value="2";
    toggle.click();change();
    expect(field.value).toBe("2");
    expect(field.disabled).toBe(true);
    expect(field.closest("[hidden]")).toBeNull();
    toggle.click();change();
    expect(field.value).toBe("2");
    expect(field.disabled).toBe(false);
  }
  expect(get("carpentryCostMode").type).toBe("hidden");
  expect(get("carpentryCostMode").value).toBe("assembly-v1");
  expect(document.body.textContent).not.toMatch(/목공 산정 기준|공사별 물량 산출/);
  const base=get("carpentryBaseboardLengthM").closest(".carpentry-trim-row");
  expect(base.contains(get("carpentryBaseboardEnabled"))).toBe(true);
  expect(base.previousElementSibling.contains(get("carpentryMoldingEnabled"))).toBe(true);
});

test("dry vanity uses the PS label and appears above manual work", async()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const syncTrade=mountTradeRevisionInputs(document),syncTile=mountBathroomTileInputs(document);
  document.getElementById("sectionBathroomEnabled").checked=true;
  document.getElementById("bathroomUnits").value="1";
  syncTrade();syncTile();
  const view=mountPreliminaryEstimateView({document,getContext:()=>({}),onPrint:()=>{}});
  document.getElementById("preliminary-sectionBathroomEnabled-button").click();
  const panel=document.getElementById("preliminary-sectionBathroomEnabled");
  const dry=document.getElementById("dryVanityEnabled").closest(".furniture-block");
  expect(dry.querySelector('#dryVanityCabinetType option[value="foam"]').textContent).toBe("PS 하부장");
  expect(panel.hidden).toBe(false);
  expect(panel.lastElementChild).toBe(dry);
  const siteCost=mountSiteCostView({document,canView:()=>true,canStandardEdit:()=>false});
  siteCost.render([]);
  const builder=mountEstimateItemBuilder({document,request:async action=>action==="state"?{mode:"ON"}:[],role:()=>"admin"});
  builder.reset();
  await builder.loadCatalog();
  for(const selector of [".bathroom-tile-rooms","[data-site-cost-trade]","[data-manual-works]"]){
    expect(panel.querySelector(selector)?.hidden,selector).toBe(false);
  }
  const manual=panel.querySelector("[data-manual-works]");
  const catalog=panel.querySelector("[data-item-quote]");
  expect(manual.querySelector("[data-manual-new]").textContent).toContain("직접 공사 추가");
  expect(catalog).toBeNull();
  expect(dry.nextElementSibling).toBe(manual);
  expect(manual.nextElementSibling).toBe(panel.querySelector("[data-site-cost-trade]"));
  const tileFields=[...panel.querySelectorAll(".bathroom-tile-grid [data-tile-field]")].map(field=>field.dataset.tileField);
  expect(tileFields.slice(0,4)).toEqual(["wallLengthMm","wallTile","floorArea","floorTile"]);
  view.destroy();
});

test("new input layout pairs film controls, keeps floor grades on switch and groups molding with doors",()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const sync=mountTradeRevisionInputs(document),get=id=>document.getElementById(id);
  const elements=Object.fromEntries(Object.keys(ESTIMATE_INPUT_SCHEMA).map(id=>[id,get(id)]));
  const restore=createEstimateRestore({document,elements,excludedInputById:{}});
  const change=()=>{restore.syncSectionLocks();restore.syncBlockLocks();sync();};
  const pair=get("filmOneSideMm").closest(".trade-field-pair");
  expect([...pair.querySelectorAll("input")].map(field=>field.id)).toEqual(["filmOneSideMm","filmBothSidesMm"]);
  expect(get("filmMaterialLengthM").closest("fieldset").querySelector("legend").textContent).toBe("필름 자재");
  get("sectionFlooringEnabled").checked=true;
  const material=get("flooringMaterialType"),sheet=get("flooringSheetGrade"),wood=get("flooringWoodGrade");
  sheet.value="t45";wood.value="standard";
  change();
  expect(sheet.closest("label").hidden).toBe(true);
  expect(wood.disabled).toBe(false);
  material.value="sheet";change();
  expect(sheet.disabled).toBe(false);
  expect(wood.closest("label").hidden).toBe(true);
  expect(sheet.value).toBe("t45");
  material.value="wood";change();
  expect(wood.value).toBe("standard");
  const doors=get("furnitureDoorsToggle").closest(".furniture-block");
  expect(doors.contains(get("furnitureMoldingMm"))).toBe(true);
  expect(doors.nextElementSibling.contains(get("sectionFinishEnabled"))).toBe(true);
  expect(get("dryVanityCountertop").value).toBe("epPanel");
  restore.restoreInputValues({sectionBathroomEnabled:true,dryVanityEnabled:true,dryVanityLengthMm:"900"});
  expect(get("dryVanityCountertop").value).toBe("none");
});

test("new dry vanity defaults to EP but an older snapshot without the material is not repriced",async()=>{
  const inputs={sectionBathroomEnabled:true,dryVanityEnabled:true,dryVanityLengthMm:"900"};
  const {snapshot}=await calculatePrivilegedEstimate({inputs},actor("admin"));
  expect(snapshot.inputs.dryVanityCountertop).toBe("epPanel");
  expect(snapshot.internalDetails.some(line=>line.item==="건식세면대 상판(EP판)")).toBe(true);
  const {snapshot:old}=await calculatePrivilegedEstimate({inputs:{...inputs,dryVanityCountertop:"none"}},actor("admin"));
  delete old.inputs.dryVanityCountertop;
  const row=JSON.parse(JSON.stringify({...estimateRowPayload(old),id:"20000000-0000-4000-8000-000000000004"}));
  expect(projectStaffEstimate(row).inputs.dryVanityCountertop).toBe("none");
  const edited=await calculateStaffEstimate(validateStaffBody({inputs:{projectName:"입력 검증"}}),actor("staff"),row);
  expect(edited.total).toBe(old.total);
});

test("the expansion partition field stays visible with either demolition scope and hydrates safe legacy values",()=>{
  document.body.innerHTML=readFileSync("public/os-app/index.html","utf8");
  const sync=mountTradeRevisionInputs(document),get=id=>document.getElementById(id);
  const elements=Object.fromEntries(Object.keys(ESTIMATE_INPUT_SCHEMA).map(id=>[id,get(id)]));
  const restore=createEstimateRestore({document,elements,excludedInputById:{}});
  const legacy={sectionDemolitionEnabled:true,tradeFormulaVersion:"v2",demoPartitionMm:"1700"};
  const field=get("expansionPartitionMm");
  expect(field.closest("fieldset").querySelector("legend").textContent).toBe("확장 공사");
  expect(get("demoPartitionMm").type).toBe("hidden");
  for(const [mode,length] of [["full","0"],["partial","1700"]]){
    restore.restoreInputValues({...legacy,demolitionMode:mode});sync();
    expect(field.value).toBe(length);
    expect(field.disabled).toBe(false);
    expect(field.closest("[hidden]")).toBeNull();
  }
  get("demolitionMode").value="full";sync();
  expect(field.value).toBe("1700");
});

test("partition removal is preserved after API save and re-read, including older partial snapshots",async()=>{
  const inputs={sectionDemolitionEnabled:true,demolitionMode:"full",expansionPartitionMm:"2500"};
  const {snapshot}=await calculatePrivilegedEstimate({inputs},actor("admin"));
  const asRow=snap=>JSON.parse(JSON.stringify({...estimateRowPayload(snap),id:"20000000-0000-4000-8000-000000000004"}));
  const reread=projectStaffEstimate(asRow(snapshot));
  expect(reread.inputs.expansionPartitionMm).toBe("2500");
  expect(reread.total).toBe(325000);
  expect(reread.customerQuote.groups.flatMap(group=>group.items).filter(item=>item.name==="가벽철거")).toHaveLength(1);
  const {snapshot:old}=await calculatePrivilegedEstimate({inputs:{sectionDemolitionEnabled:true,demolitionMode:"partial",demoPartitionMm:"1500"}},actor("admin"));
  delete old.inputs.expansionPartitionMm;
  expect(projectStaffEstimate(asRow(old)).inputs.expansionPartitionMm).toBe("1500");
  const moved=await calculateStaffEstimate(validateStaffBody({inputs:{demolitionMode:"full",expansionPartitionMm:"1500"}}),actor("staff"),asRow(old));
  expect(moved.total).toBe(old.total);
  const cleared=await calculateStaffEstimate(validateStaffBody({inputs:{expansionPartitionMm:""}}),actor("staff"),asRow(old));
  expect(cleared.total).toBe(0);
});

test("cabinet and dry vanity choices survive save projection and appear in both customer prints", async()=>{
  const inputs={sectionFurnitureEnabled:true,baseEnabled:true,baseCountertopEnabled:true,baseCountertop:"khanstone",
    lowerCabinetM:"2200",baseCounterThickness:"20",homebarEnabled:true,homebarM:"1400",homebarTallLengthMm:"900",
    sectionBathroomEnabled:true,dryVanityEnabled:true,dryVanityCabinetType:"foam",dryVanityLengthMm:"900",dryVanityCountertop:"himacs"};
  const {snapshot}=await calculatePrivilegedEstimate({inputs},actor("admin"));
  const row=JSON.parse(JSON.stringify({...estimateRowPayload(snapshot),id:"20000000-0000-4000-8000-000000000004"}));
  const restored=projectStaffEstimate(row);
  expect(restored.inputs).toMatchObject(inputs);
  expect(restored.total).toBe(snapshot.total);
  const liftingNotice="자재 크기에 따라 ev사용 불가 시 양중비 별도";
  expect(restored.customerQuote.groups.flatMap(g=>g.items).filter(i=>i.name===liftingNotice))
    .toEqual([{name:liftingNotice,amount:0,amountText:"현장별 별도"}]);
  const reread=await calculateStaffEstimate(validateStaffBody({inputs:{projectName:"입력 검증"}}),actor("staff"),row);
  expect(reread.total).toBe(snapshot.total);
  document.body.innerHTML='<div id="printQuoteSheet"></div>';
  const print=createEstimatePrint({document,customerWon:String,formatDateTime:String,printGroupLabels:{}});
  for(const action of [print.renderPrintQuote,print.renderCustomerSummaryPrint]){
    action(restored.customerQuote);
    expect(document.getElementById("printQuoteSheet").textContent).toContain(liftingNotice);
    if(action===print.renderPrintQuote)expect(document.getElementById("printQuoteSheet").textContent).toContain("건식세면대 PS 하부장");
  }
});

test("historical cabinet dimensions stay saved until a deliberate cabinet edit uses automatic top pricing",async()=>{
  const inputs={projectName:"Original kitchen",tradeFormulaVersion:"v2",countertopLayoutMode:"legacy",baseCounterCustomSize:true,
    sectionFurnitureEnabled:true,baseEnabled:true,baseCountertopEnabled:true,baseCountertop:"khanstone",
    lowerCabinetM:"2500",baseCounterWidthMm:"3000",baseCounterDepthMm:"700",countertopTransport:true,countertopLadder:true,
    tallCabinetM:"900",riceCabinetUnits:"1"};
  const core=createEstimateCalculation(), result=core.calculate(core.readState(inputs));
  const groups=core.groupedCustomerItems(result.details,result.quoteLines);
  const snapshot={projectName:inputs.projectName,inputs,internalDetails:result.details,
    total:groups.reduce((sum,group)=>sum+group.total,0),customerQuote:{groups}};
  const row=JSON.parse(JSON.stringify({...estimateRowPayload(snapshot),id:"20000000-0000-4000-8000-000000000005"}));
  delete row.estimate_data.inputs.countertopLayoutMode;
  delete row.estimate_data.inputs.baseCounterCustomSize;
  const reopened=projectStaffEstimate(row);
  expect(reopened.inputs).toMatchObject({countertopLayoutMode:"legacy",baseCounterCustomSize:true,baseCounterWidthMm:"3000"});
  const stable=await calculateStaffEstimate(validateStaffBody({inputs:{projectName:"Renamed kitchen"}}),actor("staff"),row);
  expect(stable.internalDetails).toEqual(snapshot.internalDetails);
  const next=await calculateStaffEstimate(validateStaffBody({inputs:{lowerCabinetM:"2700",baseKhanstoneProduct:"snowfield",
    baseCounterThickness:"20",baseCountertopEnabled:false}}),actor("staff"),row);
  const lines=next.internalDetails;
  expect(next.inputs).toMatchObject({baseCountertopEnabled:true,baseCountertopFollowsLower:true,baseCounterCustomSize:false});
  expect(lines.find(d=>d.item.startsWith("상하부장 상판"))).toMatchObject({input:"2,700mm × 700mm",cost:945000,unitPrice:350000});
  expect(lines.find(d=>d.item==="상판 운반비").cost).toBe(300000);
  expect(lines.find(d=>d.item==="상판 사다리차").cost).toBe(120000);
  const tallOnly=await calculateStaffEstimate(validateStaffBody({inputs:{baseEnabled:false}}),actor("staff"),row);
  expect(tallOnly.inputs.tallRiceCabinetMode).toBe("on");
  expect(tallOnly.internalDetails.map(d=>d.item)).toEqual(["키큰장","밥솥장"]);
});

test("new cabinet quotes include the default EP top even when older clients send the obsolete switch off",async()=>{
  const inputs={projectName:"New kitchen",sectionFurnitureEnabled:true,baseEnabled:true,lowerCabinetM:"1000",baseCountertopEnabled:false};
  for(const snapshot of [
    await calculateStaffEstimate(validateStaffBody({inputs}),actor("staff")),
    (await calculatePrivilegedEstimate({inputs},actor("admin"))).snapshot,
  ]){
    expect(snapshot.inputs).toMatchObject({baseCountertopEnabled:true,baseCountertopFollowsLower:true,baseCountertop:"epPanel"});
    expect(snapshot.internalDetails.filter(d=>d.item==="상하부장 상판(EP판)")).toHaveLength(1);
  }
});

test("enabling a legacy saved homebar with a zero hidden width can recalculate without rewriting the original",async()=>{
  const inputs={projectName:"Synthetic saved homebar",tradeFormulaVersion:"v2",countertopLayoutMode:"legacy",
    sectionFurnitureEnabled:true,homebarEnabled:false,homebarM:"1500",homebarCountertop:"himacs",
    homebarCounterWidthMm:"0",homebarCounterDepthMm:"700"};
  const {snapshot}=await calculatePrivilegedEstimate({inputs},actor("admin"));
  const stored=JSON.parse(JSON.stringify({...estimateRowPayload(snapshot),id:"20000000-0000-4000-8000-000000000006"}));
  const frozen=structuredClone(stored);
  const change=validateStaffBody({inputs:{homebarEnabled:true}});
  const after=await calculateStaffEstimate(change,actor("staff"),stored);
  expect(after.total).toBeGreaterThan(snapshot.total);
  expect(after.inputs).toMatchObject({countertopLayoutMode:"legacy",homebarEnabled:true,homebarCounterWidthMm:"0"});
  expect(after.internalDetails.find(d=>d.item.startsWith("홈바장 상판"))).toMatchObject({input:"600mm × 700mm",cost:120000});
  expect(stored).toStrictEqual(frozen);
});

test("revised saved inputs and discounts survive reload; legacy version cannot be changed",async()=>{
  const inputs={projectName:"Synthetic trade revision",tradeFormulaVersion:"v2",sectionWallpaperEnabled:true,areaPyeong:"34",wallpaperRoomPyeong:"15",sectionFinishEnabled:true,carrySelected:true,carryFloor:"2",carryNoElevator:true,managementCost:"100000",managementDiscount:"50000"};
  const {snapshot}=await calculatePrivilegedEstimate({inputs},actor("admin"));
  const raw=JSON.parse(JSON.stringify({...estimateRowPayload(snapshot),id:"20000000-0000-4000-8000-000000000001"}));
  const reopened=projectStaffEstimate(raw);
  expect(reopened.inputs).toMatchObject({tradeFormulaVersion:"v2",wallpaperRoomPyeong:"15",carrySelected:true});
  expect(reopened.total).toBe(snapshot.total);
  expect(reopened).not.toHaveProperty("internalDetails");
  const again=await calculateStaffEstimate(validateStaffBody({inputs:{projectName:inputs.projectName}}),actor("staff"),raw);
  expect(again.total).toBe(snapshot.total);
  expect(again.internalDetails).toEqual(snapshot.internalDetails);
  expect(Number(again.inputs.managementDiscount)).toBe(50000);
  expect(Number(again.inputs.managementCost)).toBe(100000);
  const legacy=structuredClone(raw);
  delete legacy.estimate_data.inputs.tradeFormulaVersion;
  expect(projectStaffEstimate(legacy).inputs.tradeFormulaVersion).toBe("legacy");
  await expect(calculateStaffEstimate(validateStaffBody({inputs:{tradeFormulaVersion:"v2"}}),actor("staff"),legacy)).rejects.toThrow(/산식 버전/);
  await expect(calculatePrivilegedEstimate({inputs:{...inputs,wallpaperRoomPyeong:"35"}},actor("admin"))).rejects.toThrow(/전체 분양평수/);
  expect(()=>validateStaffBody({inputs:{wallpaperRoomPyeong:"-1"}})).toThrow();
});
test("missing-master work remains explicit review evidence, no false standard or sale copy", () => {
  const reference = { inputs: { ...demo, ...wood, ...elec, carpentryMoldingLengthM: "20", carpentryBaseboardLengthM: "30", demolitionFurnitureEnabled: true, demolitionFurnitureM: "3100", demolitionFloorEnabled: true, demolitionFloorMaterial: "wood", demolitionCeilingEnabled: true, areaPyeong: "30" } };
  const frozen = JSON.stringify(reference), plan = buildPreliminaryPlan(reference, "source");
  for (const name of ["기본철거(일반)", "천장몰딩 자재", "걸레받이 자재", "콘센트 위치 이동", "스위치 위치 이동"]) {
    const review = plan.reviews.find(r => r.label === name); expect(review).toBeTruthy(); expect(review.standardIds).toBeUndefined();
  }
  expect(plan.rows.map(r => r.standardId)).toEqual(expect.arrayContaining(["std-DEMO_CABINET_PER_JA", "std-DEMO_FLOOR_WOOD", "std-DEMO_CEILING_PER_PYEONG"]));
  const editor = { items: [], spaces: [], workReview: undefined };
  const state = newWorkState(reference, "source", editor);
  expect(state.tasks.find(t => t.evidence.demolitionBasicArea).evidence.demolitionBasicArea).toBe("10");
  expect(state.tasks.find(t => t.evidence.carpentryMoldingLengthM).evidence.carpentryMoldingLengthM).toBe("20");
  expect(workDefinitions(reference, "source", editor).filter(t => t.label.endsWith("위치 이동"))).toHaveLength(2);
  expect(JSON.stringify(reference)).toBe(frozen); expect(JSON.stringify(plan)).not.toMatch(/80000|120000|150000|1040000|1\.3/);
});
test.each(["admin", "manager", "staff"])("%s save/reopen preserves new inputs and public output", async role => {
  const inputs = { ...demo, ...elec, ...wood, carpentryMoldingLengthM: "20", carpentryBaseboardLengthM: "30", projectName: "SYSTEM_WORK_ADDITIONS" };
  const saved = role === "staff" ? await calculateStaffEstimate(validateStaffBody({ inputs }), actor(role)) : (await calculatePrivilegedEstimate({ inputs }, actor(role))).snapshot;
  const before = JSON.stringify(saved), existing = { ...estimateRowPayload(saved), id: "20000000-0000-4000-8000-000000000001" };
  const again = await calculateStaffEstimate(validateStaffBody({ inputs: { projectName: inputs.projectName } }), actor("staff"), existing);
  expect(again.total).toBe(saved.total); expect(again.internalDetails).toEqual(saved.internalDetails); expect(again.inputs).toEqual(saved.inputs);
  expect(JSON.stringify(saved)).toBe(before);
  const publicRow = projectStaffEstimate(existing), json = JSON.stringify(publicRow);
  expect(json).not.toMatch(/cost|profit|margin|internal|unitPrice|defaultMargin/i);
  for (const name of ["기본철거", "콘센트 위치 이동", "스위치 위치 이동", "천장몰딩", "걸레받이"]) expect(json).toContain(name);
});
test("legacy saved amount and internal snapshot remain unchanged on reopen", async () => {
  const saved = await calculateStaffEstimate(validateStaffBody({ inputs: { projectName: "SYSTEM_OLD", ...wood } }), actor("staff"));
  for (const id of Object.keys(PRELIMINARY_WORK_INPUT_SCHEMA)) delete saved.inputs[id];
  const original = structuredClone(saved), row = { ...estimateRowPayload(saved), id: "20000000-0000-4000-8000-000000000001" };
  const next = await calculateStaffEstimate(validateStaffBody({ inputs: { projectName: "SYSTEM_OLD" } }), actor("staff"), row);
  expect(next.total).toBe(saved.total); expect(next.internalDetails).toEqual(saved.internalDetails); expect(saved).toEqual(original);
});
test("legacy reference RPC omissions are explicit unresolved work, not silently successful import", () => {
  const reference = { inputs: { sectionDemolitionEnabled: true, demolitionFurnitureEnabled: true, demolitionFurnitureM: "300" }, customerQuote: { groups: [{ label: "철거", total: 1040000, items: [{ name: "기본철거(특수)", amount: 1040000 }] }] } };
  const plan = buildPreliminaryPlan(reference, "source");
  expect(plan.reviews.find(r => r.label === "기본철거(특수)")).toMatchObject({ inputs: [], reason: expect.stringContaining("전달되지 않았습니다") });
  expect(plan.rows).toHaveLength(1); expect(plan.rows[0].standardId).toBe("std-DEMO_CABINET_PER_JA");
});
