import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { mountEstimateItemBuilder } from '../../../public/os-app/src/estimate-item-builder.js';
import { mountPreliminaryEstimateView } from '../../../public/os-app/src/preliminary-estimate-view.js';
import { WALL_COVERING_UNSELECTED } from '../../../public/os-app/src/wall-covering-inputs.js';
import { evaluateItem, publicItemState } from '../../../app/api/os/estimate-items/_lib/model.js';
import { appendEstimateItems, baseEstimate } from '../../../app/api/os/estimate-items/_lib/preliminary';
import { publishedItems } from '../../../app/api/os/estimate-items/_lib/service';
import { referenceStandards } from '../../../app/api/os/estimate-items/_lib/detailed';
import { wallCoveringVersions } from '../../../app/api/os/estimate-items/_lib/wall-coverings';
import { calculatePrivilegedEstimate, calculateStaffEstimate, estimateRowPayload, validateStaffBody } from '../../../app/api/os/estimates/_lib/estimates';

const db=vi.hoisted(()=>({role:'staff',saved:null,policies:[]}));

vi.mock('../../../app/api/os/_lib/server', () => ({
  ApiError: class extends Error {
    constructor(status, message) { super(message); this.status = status; }
  },
  supabaseFetch: async path => {
    if(path.startsWith('/rest/v1/profiles?'))return [{role:db.role,is_active:true,must_change_password:false}];
    if(path.startsWith('/rest/v1/estimates?'))return db.saved?[db.saved]:[];
    if(path.includes('select=policy:preliminary_policy_versions'))return [{policy:db.policies.at(-1)||null}];
    if(path.startsWith('/rest/v1/preliminary_policy_versions?version=in.'))return db.policies.filter(p=>path.split('version=in.(')[1].split(')')[0].split(',').includes(String(p.version)));
    if(path.startsWith('/rest/v1/cost_items?'))return [
      {item_code:'WOOD_LABOR_WORKER',cost_price:300000,is_active:true},
      {item_code:'WOOD_MACHINE_DAY',cost_price:150000,is_active:true},
    ];
    return [];
  },
}));

afterEach(() => {vi.unstubAllEnvs();db.role='staff';db.saved=null;db.policies=[];});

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

test('new wall cover prices are available for new selections while prior prices and references stay frozen', async () => {
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','ON');
  const user={authUser:{id:'42cd9c58-5929-4b54-9646-000000000000'},profile:{role:'staff'}};
  const base={inputs:{targetMargin:'30'},total:0,costTotal:0,internalDetails:[],internalSummary:{},customerQuote:{total:0,groups:[]}};
  const selection={id:'42cd9c58-5929-4b54-9646-000000000001',versionId:wallCoveringVersions[7].id,inputs:{length:2000,height:2400}};
  const original=await appendEstimateItems(base,[selection],null,user);
  expect(original).toMatchObject({costTotal:141600,total:184000});
  db.policies.push({version:7,config:{prices:{WALL_COVER_08:81000,WALL_COVER_02:60000}}});
  const catalog=await publishedItems();
  expect(catalog).toHaveLength(17);
  expect(catalog[7].id).not.toBe(selection.versionId);
  expect(catalog[1].saleUnitPrice).toBe(80000);
  expect(catalog[7]).not.toHaveProperty('costUnit');
  await expect(appendEstimateItems(base,[selection],null,user)).rejects.toMatchObject({status:409});
  const newSelection={...selection,versionId:catalog[7].id};
  const updated=await appendEstimateItems(base,[newSelection],null,user);
  expect(updated).toMatchObject({costTotal:162000,total:210000});
  const before={estimate_data:original};
  expect((await appendEstimateItems(baseEstimate(before).estimate_data,[selection],before,user)).total).toBe(original.total);

  db.policies.push({version:8,config:{prices:{WALL_COVER_08:90000}}});
  const refs=await referenceStandards([selection,newSelection],true);
  expect(refs.map(row=>row.costUnit)).toEqual([70800,81000]);
  expect((await publishedItems(true))[7].costUnit).toBe(90000);
  const repriced={estimate_data:updated};
  expect((await appendEstimateItems(baseEstimate(repriced).estimate_data,[newSelection],repriced,user)).total).toBe(updated.total);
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
  const auto=[{...first,inputs:{length:2000,height:2400}},
    {...second,versionId:wallCoveringVersions[0].id,inputs:{length:2000,height:1500}}];
  const automatic=await calc({itemSelections:auto});
  expect(rows(automatic)).toEqual(rows(quote));
  expect(automatic.itemBuilder.publicRows.map(row=>[row.versionId,row.quantity,row.amount])).toEqual([
    [auto[0].versionId,2,184000],
    [auto[1].versionId,1,189000],
  ]);
  const draft=[auto[0],{...auto[1],versionId:WALL_COVERING_UNSELECTED}];
  expect((await calc({itemSelections:draft},true)).incompleteItems[0].message).toMatch(/자재를 선택/);
  await expect(calc({itemSelections:draft})).rejects.toMatchObject({status:400});
  await expect(calc({itemSelections:[{...auto[0],inputs:{length:2000,height:0}}]})).rejects.toMatchObject({status:400});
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
    let catalog=await publishedItems();
    const view=mountEstimateItemBuilder({document,request:async key=>key==='state'?{mode:'ON'}:catalog,role:()=>'staff',changed:vi.fn()});
    await view.loadCatalog();
    const wall=document.querySelector('[data-item-quote="wallCovering"]');
    expect(wall.previousElementSibling.querySelector('.check-title').textContent).toContain('벽체/도어 목공');
    expect(document.querySelector('[data-item-quote="carpentry"] select').options).toHaveLength(1);
    wall.querySelector('[data-item-add]').click();
    wall.querySelector('[data-item-add]').click();
    let selected=view.selections();
    expect(selected).toHaveLength(2);
    expect(selected[0]).toMatchObject({versionId:WALL_COVERING_UNSELECTED,inputs:{length:0,height:0}});
    expect([...wall.querySelectorAll('.item-quote-row > strong')].map(row=>row.textContent.slice(0,5))).toEqual(['벽장재 1','벽장재 2']);
    const [first,second]=wall.querySelectorAll('.item-quote-row');
    const set=(node,value,type='change')=>{node.value=value;node.dispatchEvent(new Event(type,{bubbles:true}));};
    expect(first.querySelector('select').options).toHaveLength(18);
    expect(first.querySelectorAll('option:disabled')).toHaveLength(4);
    expect([...first.querySelectorAll('input')].map(input=>input.value)).toEqual(['','']);
    set(first.querySelector('select'),catalog[7].id);
    set(second.querySelector('select'),catalog[0].id);
    set(first.querySelector('[data-item-key="length"]'),2000);
    set(first.querySelector('[data-item-key="height"]'),2400,'input');
    expect(first.querySelector('[data-wall-covering-area]').textContent).toBe('4.8㎡');
    set(first.querySelector('[data-item-key="height"]'),2400);
    set(second.querySelector('[data-item-key="length"]'),2000);
    set(second.querySelector('[data-item-key="height"]'),1500);
    expect(second.querySelector('[data-wall-covering-area]').textContent).toBe('3㎡');
    selected=view.selections();
    expect(selected.map(s=>[s.versionId,s.inputs])).toEqual([
      [catalog[7].id,{length:2000,height:2400}],
      [catalog[0].id,{length:2000,height:1500}],
    ]);
    set(first.querySelector('select'),catalog[8].id);
    expect(view.selections()[0]).toMatchObject({versionId:catalog[8].id,inputs:{length:2000,height:2400}});
    expect(view.selections()[1]).toEqual(selected[1]);
    const final=view.selections();
    view.result({itemRows:[{...catalog[7],versionId:catalog[7].id,id:selected[0].id,quantity:1,amount:92000}]});
    expect(first.querySelector('[data-item-output]').textContent).toBe('계산 대기');
    view.restore({itemSelections:[final[0],{...final[1],inputs:{...final[1].inputs,quantity:2}}],itemRows:[
      {...catalog[8],versionId:catalog[8].id,id:final[0].id,quantity:2,amount:281000},
    ]});
    const restored=[...wall.querySelectorAll('.item-quote-row')];
    expect(restored.map(row=>row.querySelector('select').value)).toEqual([catalog[8].id,catalog[0].id]);
    expect(restored.map(row=>row.querySelector('[data-wall-covering-area]').textContent)).toEqual(['4.8㎡','2㎡']);
    expect(restored[0].querySelector('[data-item-output]').textContent).toContain('281,000원');
    set(restored[1].querySelector('[data-item-key="height"]'),1600);
    expect(restored[1].querySelector('[data-wall-covering-area]').textContent).toBe('3.2㎡');
    expect(view.selections()[1].inputs).toEqual({length:2000,height:1600});
    const savedIds=view.selections().map(s=>s.versionId);
    db.policies.push({version:1,config:{prices:{WALL_COVER_01:155000,WALL_COVER_09:125000}}});
    catalog=await publishedItems();
    await view.refreshCatalog();
    const refreshed=[...wall.querySelectorAll('.item-quote-row select')];
    expect(refreshed.map(select=>select.value)).toEqual(savedIds);
    expect(refreshed.every(select=>select.selectedOptions[0].textContent.includes('이전 단가'))).toBe(true);
    expect(view.selections()[1].inputs).toEqual({length:2000,height:1600});
    expect(Array.from(refreshed[0].options).some(option=>option.value===catalog[8].id)).toBe(true);
  } finally {
    layout.destroy();
  }
});
