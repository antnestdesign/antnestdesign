import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { mountEstimateItemBuilder } from '../../../public/os-app/src/estimate-item-builder.js';
import { mountPreliminaryEstimateView } from '../../../public/os-app/src/preliminary-estimate-view.js';
import { evaluateItem, publicItemState } from '../../../app/api/os/estimate-items/_lib/model.js';
import { appendEstimateItems, baseEstimate } from '../../../app/api/os/estimate-items/_lib/preliminary';
import { publishedItems } from '../../../app/api/os/estimate-items/_lib/service';
import { referenceStandards } from '../../../app/api/os/estimate-items/_lib/detailed';
import { wallCoveringVersions } from '../../../app/api/os/estimate-items/_lib/wall-coverings';
import { calculatePrivilegedEstimate, calculateStaffEstimate, estimateRowPayload, validateStaffBody } from '../../../app/api/os/estimates/_lib/estimates';

const db=vi.hoisted(()=>({role:'staff',saved:null}));

vi.mock('../../../app/api/os/_lib/server', () => ({
  ApiError: class extends Error {
    constructor(status, message) { super(message); this.status = status; }
  },
  supabaseFetch: async path => {
    if(path.startsWith('/rest/v1/profiles?'))return [{role:db.role,is_active:true,must_change_password:false}];
    if(path.startsWith('/rest/v1/estimates?'))return db.saved?[db.saved]:[];
    if(path.startsWith('/rest/v1/cost_items?'))return [
      {item_code:'WOOD_LABOR_WORKER',cost_price:300000,is_active:true},
      {item_code:'WOOD_MACHINE_DAY',cost_price:150000,is_active:true},
    ];
    return [];
  },
}));

afterEach(() => {vi.unstubAllEnvs();db.role='staff';db.saved=null;});

test('registers the November prices without guessing missing prices or over-ordering on exact boundaries', () => {
  expect(wallCoveringVersions).toHaveLength(17);
  expect(new Set(wallCoveringVersions.map(row => row.id)).size).toBe(17);
  expect(wallCoveringVersions.filter(row => row.frozen.costUnit === null)).toHaveLength(3);
  const storywall = wallCoveringVersions[7].frozen;
  expect(evaluateItem(storywall, {quantity: 8.496})).toMatchObject({quantity:3,cost:212400});
  expect(evaluateItem(storywall, {quantity: 8.496001})).toMatchObject({quantity:4,cost:283200});
  expect(evaluateItem(wallCoveringVersions[10].frozen, {quantity: 2.88}).cost).toBe(95000);
});

test('calculates and freezes the carpentry item, preserving staff projection and detailed quote reference', async () => {
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','ON');
  const user = {authUser:{id:'42cd9c58-5929-4b54-9646-000000000000'},profile:{role:'staff'}};
  const base = {inputs:{targetMargin:'30'},total:0,costTotal:0,internalDetails:[],internalSummary:{},
    customerQuote:{total:0,groups:[]}};
  const ids = wallCoveringVersions.map(row => row.id);
  const selection = {id:'42cd9c58-5929-4b54-9646-000000000001',versionId:ids[7],inputs:{quantity:8.496,length:2000,height:2400}};
  const fresh = await appendEstimateItems(base,[selection],null,user);
  expect(fresh).toMatchObject({costTotal:212400,total:276000});
  expect(fresh.customerQuote.groups[0]).toMatchObject({label:'목공',total:276000,
    items:[{name:'한솔 스토리월 · 590×1200×9mm (자재)',amount:276000}]});
  const publicState = publicItemState(fresh.itemBuilder);
  expect(publicState.itemRows[0]).toMatchObject({catalogGroup:'wallCovering',unit:'박스',quantity:3,amount:276000});
  expect(publicState.itemSelections[0].inputs).toEqual(selection.inputs);
  const catalog = await publishedItems();
  expect(catalog).toHaveLength(17);
  expect(JSON.stringify({catalog,publicState})).not.toMatch(/costUnit|212400|70800|pricing/);
  expect((await referenceStandards([selection],false))[0]).toMatchObject({group:'벽장재',unit:'박스',linked:true});
  await expect(appendEstimateItems(base,[{...selection,versionId:ids[1]}],null,user)).rejects.toMatchObject({status:409});
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','READ_ONLY');
  const previous = {estimate_data:fresh};
  const reopened = await appendEstimateItems(baseEstimate(previous).estimate_data,undefined,previous,user);
  expect(reopened.total).toBe(fresh.total);
  expect(reopened.itemBuilder.privateRows[0].version.frozen).toEqual(fresh.itemBuilder.privateRows[0].version.frozen);
});

test('adds zone widths once to the artwall labor and machinery basis without deriving material area',async()=>{
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','ON');
  const user=role=>({authUser:{id:'42cd9c58-5929-4b54-9646-000000000000'},profile:{role,email:'synthetic@example.invalid'}});
  const versionId=wallCoveringVersions[7].id;
  const first={id:'42cd9c58-5929-4b54-9646-000000000001',versionId,inputs:{quantity:3,length:2000,height:2400}};
  const second={id:'42cd9c58-5929-4b54-9646-000000000002',versionId,inputs:{quantity:2,length:2000,height:1500}};
  const inputs={sectionCarpentryEnabled:true,projectName:'Synthetic wall areas'};
  const body={inputs,itemSelections:[first,second]};
  const calc=(changes={},preview=false)=>calculateStaffEstimate(validateStaffBody({...body,...changes}),user('staff'),null,{preview});
  const rows=snapshot=>snapshot.internalDetails.filter(row=>['목공 인건비','목공 기계품'].includes(row.item));
  const quote=await calc();
  expect(quote.itemBuilder.publicRows.map(row=>row.quantity)).toEqual([2,1]);
  expect(quote.internalDetails.filter(row=>row.group==='carpentry').map(row=>row.item)).not.toContain('MDF');
  expect(rows(quote).map(row=>[row.item,row.cost])).toEqual([['목공 인건비',600000],['목공 기계품',300000]]);
  const sameArtwall=await calc({inputs:{...inputs,carpentryArtwallM:'4000'},itemSelections:[]});
  expect(rows(quote)).toEqual(rows(sameArtwall));
  const altered=await calc({itemSelections:[first,{...second,inputs:{...second.inputs,height:2200,quantity:9}}]});
  expect(rows(altered)).toEqual(rows(quote));
  expect(altered.itemBuilder.publicRows.map(row=>row.quantity)).toEqual([2,4]);
  const incomplete=[first,{...second,inputs:{...second.inputs,length:0}}];
  const preview=await calc({itemSelections:incomplete},true);
  expect(preview.incompleteItems[0]).toMatchObject({trade:'Carpentry'});
  expect(preview.itemBuilder.publicRows).toHaveLength(1);
  await expect(calc({itemSelections:incomplete})).rejects.toMatchObject({status:400});

  const existing={...estimateRowPayload(quote),id:'42cd9c58-5929-4b54-9646-000000000099'};
  const reopened=await calculateStaffEstimate(validateStaffBody(body),user('staff'),existing);
  expect(reopened.total).toBe(quote.total);
  expect(rows(reopened)).toEqual(rows(quote));
  const removed=await calculateStaffEstimate(validateStaffBody({inputs,itemSelections:[]}),user('staff'),existing);
  expect(rows(removed)).toHaveLength(0);
  db.role='admin';db.saved=existing;
  const edited=(await calculatePrivilegedEstimate({estimateId:existing.id,inputs,itemSelections:[first]},user('admin'))).snapshot;
  expect(rows(edited).map(row=>row.cost)).toEqual([300000,150000]);
});

test('offers wall coverings immediately after wall and door carpentry, separately from custom work', async () => {
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','ON');
  document.body.innerHTML=readFileSync('public/os-app/index.html','utf8');
  const layout=mountPreliminaryEstimateView({document,getContext:()=>({}),onPrint:vi.fn()});
  try {
    const catalog=await publishedItems();
    const view=mountEstimateItemBuilder({document,request:async key=>key==='state'?{mode:'ON'}:catalog,role:()=>'staff',changed:vi.fn()});
    await view.loadCatalog();
    const wall=document.querySelector('[data-item-quote="wallCovering"]');
    const picker=wall.querySelector('select');
    expect(wall.previousElementSibling.querySelector('.check-title').textContent).toContain('벽체/도어 목공');
    expect(picker.options).toHaveLength(18);
    expect(picker.querySelectorAll('option:disabled')).toHaveLength(3);
    expect(document.querySelector('[data-item-quote="carpentry"] select').options).toHaveLength(1);
    picker.value=catalog[7].id;
    wall.querySelector('[data-item-add]').click();
    wall.querySelector('[data-item-add]').click();
    const selected=view.selections();
    expect(selected).toHaveLength(2);
    expect(selected[0]).toMatchObject({versionId:catalog[7].id,inputs:{length:0,height:0,quantity:0}});
    expect([...wall.querySelectorAll('.item-quote-row > strong')].map(row=>row.textContent.slice(0,5))).toEqual(['벽장재 1','벽장재 2']);
    expect([...wall.querySelectorAll('.item-quote-row:first-child input')].slice(0,3).map(input=>input.value)).toEqual(['','','']);
    view.restore({itemSelections:selected,itemRows:[{...catalog[7],id:selected[0].id,quantity:1,amount:92000}]});
    expect(wall.querySelector('output').textContent).toContain('92,000원');
  } finally {
    layout.destroy();
  }
});
