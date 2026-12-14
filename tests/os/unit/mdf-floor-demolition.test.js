// @vitest-environment node
import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createEstimateCalculation, ESTIMATE_INPUT_SCHEMA } from "../../../app/api/os/_lib/calculation/calculator/estimate-core.js";
import { defaultPolicy, policyCatalog } from "../../../app/api/os/_lib/calculation/preliminary-policy.js";
import { ESTIMATE_INPUT_SCHEMA as UI_SCHEMA } from "../../../public/os-app/src/estimate-inputs.js";

const demolition = {sectionDemolitionEnabled:true,demolitionFloorEnabled:true,areaPyeong:"10"};
const floor = (core, material, inputs={}) => {
  const selection=material===undefined?{}:{demolitionFloorMaterial:material};
  const details=core.calculate(core.readState({...demolition,...selection,...inputs})).details;
  return details.filter(detail=>detail.group==="demolition");
};

test("MDF is a separate selectable floor demolition material with a private 60,000-won cost, marked up once",()=>{
  const core=createEstimateCalculation();
  expect(UI_SCHEMA.demolitionFloorMaterial.choices).toEqual(ESTIMATE_INPUT_SCHEMA.demolitionFloorMaterial.choices);
  const page=readFileSync(new URL("../../../public/os-app/index.html",import.meta.url),"utf8");
  expect(page).toContain('<option value="mdf">MDF마루 철거</option>');
  const rows=floor(core,"mdf");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({item:"MDF마루 철거",unitPrice:60000,cost:600000,customerRevenue:780000});
  expect(floor(core,"mdf",{demolitionFloorEnabled:false})).toEqual([]);
});

test("plywood retains its price and stored wood value, while the MDF cost is independently manageable",()=>{
  const core=createEstimateCalculation(), policy=defaultPolicy(core.policyDefaults());
  expect(policyCatalog().prices.find(row=>row.key==="DEMO_FLOOR_MDF")).toMatchObject({trade:"철거",unit:"평",basis:"cost"});
  expect(floor(core,"wood")).toEqual(floor(core,undefined));
  const original=floor(core,"wood")[0];
  expect(original.item).toBe("마루 철거 (합판마루 기준)");
  expect(original.cost).toBe(original.unitPrice*10);
  const prior=structuredClone(policy);
  delete prior.prices.DEMO_FLOOR_MDF;
  expect(floor(createEstimateCalculation({preliminaryPolicy:prior}),"mdf")[0].unitPrice).toBe(60000);
  policy.prices.DEMO_FLOOR_MDF=65000;
  const next=createEstimateCalculation({preliminaryPolicy:policy});
  expect(floor(next,"mdf")[0]).toMatchObject({unitPrice:65000,cost:650000,customerRevenue:845000});
  expect(floor(next,"wood")[0].cost).toBe(original.cost);
});
