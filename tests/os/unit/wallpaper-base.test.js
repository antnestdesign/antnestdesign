import {readFileSync} from 'node:fs';
import {beforeEach,expect,test,vi} from 'vitest';
import {createEstimateCalculation} from '../../../app/api/os/_lib/calculation/calculator/estimate-core.js';
import {defaultPolicy,validatePolicy} from '../../../app/api/os/_lib/calculation/preliminary-policy.js';
import {calculatePrivilegedEstimate,calculateStaffEstimate,estimateRowPayload,projectStaffEstimate,validateStaffBody} from '../../../app/api/os/estimates/_lib/estimates.js';
import {recommendedStandardIds} from '../../../public/os-app/src/detailed-standard-items.js';

const db=vi.hoisted(()=>({rows:[],estimate:null,policy:null,version:0}));
vi.mock('../../../app/api/os/_lib/server',()=>({
  ApiError:class extends Error{constructor(status,message){super(message);this.status=status;}},
  supabaseFetch:async path=>{
    if(path.startsWith('/rest/v1/cost_items?'))return db.rows;
    if(path.startsWith('/rest/v1/preliminary_policy_state'))return [{current_version:db.version}];
    if(path.startsWith('/rest/v1/preliminary_policy_versions'))return [{config:db.policy}];
    if(path.startsWith('/rest/v1/estimates?'))return [db.estimate];
    return [];
  },
}));
const code='WALLPAPER_ROLL_BASE';
const quoteInput={projectName:'Wall quote (test)',sectionWallpaperEnabled:true,tradeFormulaVersion:'v2',areaPyeong:'34',
  wallpaperPreset:'p30',wallpaperRoomPyeong:'15',wallpaperPublicMaterialGrade:'diamant',wallpaperRoomMaterialGrade:'besti'};
const context=role=>({authUser:{id:'synthetic'},profile:{role,email:'synthetic@example.invalid'}});
const rollCosts=price=>[
  {item_code:code,cost_price:price,category:'도배',unit:'롤',is_active:true},
  {item_code:'WALLPAPER_ROLL_BESTI',cost_price:45000,category:'도배',unit:'롤',is_active:true},
  {item_code:'WALLPAPER_ROLL_DIAMANT',cost_price:60000,category:'도배',unit:'롤',is_active:true},
  {item_code:'WALLPAPER_MATERIAL_PER_PYEONG',cost_price:10000,category:'도배',unit:'평',is_active:true},
];
const prices=snapshot=>snapshot.internalDetails.filter(row=>row.item.includes('도배지')).map(({item,unitPrice,quantity,cost,customerRevenue})=>({item,unitPrice,quantity,cost,customerRevenue}));
const staff=(inputs,existing=null)=>calculateStaffEstimate(validateStaffBody({inputs}),context('staff'),existing);
beforeEach(()=>{db.rows=rollCosts(31000);db.estimate=null;db.version=0;db.policy=null;});

test('makes Base selectable for both areas without replacing the original defaults',()=>{
  document.body.innerHTML=readFileSync('public/os-app/index.html','utf8');
  for(const [id,value] of [['wallpaperPublicMaterialGrade','diamant'],['wallpaperRoomMaterialGrade','besti']]){
    const select=document.getElementById(id);
    expect(select.value).toBe(value);
    expect([...select.options].map(option=>option.value)).toEqual(['base','besti','diamant','fortis']);
  }
  expect(recommendedStandardIds({inputs:{...quoteInput,wallpaperRoomMaterialGrade:'base'}})).toContain('std-WALLPAPER_ROLL_BASE');
});

test('uses the existing roll formulas for both revised and legacy wallpaper estimates',async()=>{
  const revised=await staff({...quoteInput,wallpaperPublicMaterialGrade:'base',wallpaperRoomMaterialGrade:'base'});
  expect(prices(revised)).toMatchObject([
    {unitPrice:31000,quantity:'10롤',cost:310000,customerRevenue:403000},
    {unitPrice:31000,quantity:'8롤',cost:248000,customerRevenue:322000},
  ]);
  const core=createEstimateCalculation();
  const legacy=core.calculate(core.readState({...quoteInput,tradeFormulaVersion:'legacy',wallpaperRoomMaterialGrade:'base',
    wallpaperPublicWallLengthM:'30000',wallpaperRoomWallLengthM:'15000'}));
  expect(legacy.details.find(row=>row.item==='각방 도배지(베이스)')).toMatchObject({unitPrice:31000});
});

test.each(['staff','admin'])('allows %s to edit an older saved grade and freezes only the newly used master cost',async role=>{
  const initial=await staff(quoteInput);
  initial.costSnapshot.items=initial.costSnapshot.items.filter(row=>row.itemCode!==code);
  delete initial.costSnapshot.preliminaryPolicy.config.prices[code];
  const existing={...estimateRowPayload(initial),id:'00000000-0000-4000-8000-000000000111'};
  db.estimate=existing;
  const savedBefore=structuredClone(existing);
  const calculate=inputs=>role==='staff'?staff(inputs,db.estimate):
    calculatePrivilegedEstimate({estimateId:db.estimate.id,inputs},context(role)).then(result=>result.snapshot);
  const untouched=await calculate({});
  expect(untouched.total).toBe(initial.total);
  expect(untouched.costSnapshot).toEqual(initial.costSnapshot);
  const edited=await calculate({wallpaperPublicMaterialGrade:'base'});
  expect(prices(edited)[0]).toMatchObject({unitPrice:31000,quantity:'10롤',cost:310000});
  expect(prices(edited)[1]).toEqual(prices(initial)[1]);
  expect(edited.costSnapshot.items.find(row=>row.itemCode===code)).toMatchObject({costPrice:31000});
  expect(projectStaffEstimate(estimateRowPayload(edited)).inputs.wallpaperPublicMaterialGrade).toBe('base');
  expect(existing).toEqual(savedBefore);
  db.estimate={...estimateRowPayload(edited),id:existing.id};
  db.rows=rollCosts(39000);
  const repriced=await calculate({areaPyeong:'36'});
  expect(prices(repriced)[0].unitPrice).toBe(31000);
});

test('legacy published policies accept the additional grade and new quotes read its managed price',async()=>{
  const old=defaultPolicy(createEstimateCalculation().policyDefaults());
  delete old.prices[code];
  expect(validatePolicy(old).prices[code]).toBe(31000);
  expect(old.prices[code]).toBeUndefined();
  db.policy=old;db.version=1;db.rows=rollCosts(33000);
  const snapshot=await staff({...quoteInput,wallpaperRoomMaterialGrade:'base'});
  expect(prices(snapshot)[1].unitPrice).toBe(33000);
});
