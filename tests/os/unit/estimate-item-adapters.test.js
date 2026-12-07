import {afterEach,expect,it,vi} from 'vitest';
vi.mock('../../../app/api/os/estimate-items/_lib/service',async importOriginal=>({...await importOriginal(),assertBuilderActor:vi.fn(async()=>{})}));
import {appendEstimateItems as append,baseEstimate} from '../../../app/api/os/estimate-items/_lib/preliminary';
import {freezeDefinition} from '../../../app/api/os/estimate-items/_lib/model.js';
import {projectStaffEstimate,validateStaffBody} from '../../../app/api/os/estimates/_lib/estimates.js';
const user={authUser:{id:'33333333-3333-4333-8333-333333333333'},profile:{role:'staff'}};
const appendEstimateItems=(snapshot,selections,original)=>append(snapshot,selections,original,user);
const snapshot=()=>({inputs:{targetMargin:'30'},total:0,totalText:'0원',costTotal:0,marginRate:0,savedAt:'2026-11-06',internalDetails:[],internalSummary:{},costBreakdown:[],reviewNotice:false,customerQuote:{total:0,totalText:'0원',groups:[]}});
const selections=[{id:'11111111-1111-4111-8111-111111111111',versionId:'22222222-2222-4222-8222-222222222222',inputs:{quantity:2}}];
const setup=trade=>{const d={schema:1,name:'합성 공사',trade,spec:'',unit:'개',recipe:{kind:'quantity',step:1,waste:0},components:[{code:'TEST_MATERIAL',quantity:1}]},frozen=freezeDefinition(d,[{item_code:'TEST_MATERIAL',item_name:'합성 자재',unit:'개',cost_price:30000,is_active:true,updated_at:'2026-11-06'}]);return {estimate_data:{itemBuilder:{selections,privateRows:[{...selections[0],version:{id:selections[0].versionId,template_id:'t',version:1,frozen}}]}}};};
const manual={id:selections[0].id,trade:'finish',name:'실리콘 보수',amount:120900,note:'창가'};
afterEach(()=>vi.unstubAllEnvs());

it('round-trips staff manual work and retains the saved cost of edited rows',async()=>{
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','ON');
  const original={estimate_data:await append(snapshot(),[],null,{...user,profile:{role:'admin'}},[{...manual,costAmount:91234}])};
  const edited={...manual,amount:132999},added={...manual,id:selections[0].versionId,name:'문틀 보수',amount:45000};
  const body=validateStaffBody({inputs:{},manualWorks:[edited,added]});
  const result=await append(snapshot(),[],original,user,body.manualWorks);
  const saved={estimate_data:result};
  const projected=projectStaffEstimate(saved);
  expect(result.total).toBe(177000);
  expect(result.itemBuilder.manualWorks).toEqual([{...edited,costAmount:91234},added]);
  expect(original.estimate_data.itemBuilder.manualWorks).toEqual([{...manual,costAmount:91234}]);
  expect(projected.manualWorks).toEqual([edited,added]);
  expect(JSON.stringify(projected)).not.toMatch(/costAmount|91234/);
  const reopened=await append(baseEstimate(saved).estimate_data,undefined,saved,user);
  expect(reopened.total).toBe(result.total);
  expect(reopened.itemBuilder.manualWorks).toEqual(result.itemBuilder.manualWorks);
  const removed=await append(baseEstimate(saved).estimate_data,[],saved,user,[added]);
  expect(removed.total).toBe(45000);
  expect(removed.itemBuilder.manualWorks).toEqual([added]);
});

it('rejects internal cost changes from staff and still enforces the read-only gate',async()=>{
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','ON');
  const original={estimate_data:await append(snapshot(),[],null,{...user,profile:{role:'admin'}},[{...manual,costAmount:91234}])};
  for(const costAmount of [90000,null]){
    await expect(append(snapshot(),[],original,user,[{...manual,costAmount}])).rejects.toMatchObject({status:403});
  }
  vi.stubEnv('AND_OS_ESTIMATE_ITEM_BUILDER_MODE','READ_ONLY');
  await expect(append(snapshot(),[],original,user,[{...manual,amount:130000}])).rejects.toMatchObject({status:423});
  expect((await append(snapshot(),[],original,user,[manual])).itemBuilder.manualWorks).toEqual([{...manual,costAmount:91234}]);
});
it('never touches the registry or legacy snapshot when no extension is selected',async()=>{const s=snapshot();expect(await appendEstimateItems(s,undefined,null)).toBe(s);});
it.each([['demolition','철거','demolition'],['electrical','전기/조명','electrical'],['bathroom','욕실','bathroom'],['wallpaper','도배','wallpaper'],['film','필름','film'],['flooring','바닥','flooring'],['carpentry','목공','carpentry'],['furniture','가구','base'],['finish','기타','misc']])('maps %s into existing customer/internal groups',async(trade,label,group)=>{const result=await appendEstimateItems(snapshot(),selections,setup(trade));expect(result.total).toBe(78000);expect(result.costTotal).toBe(60000);expect(result.customerQuote.groups[0].label).toBe(label);expect(result.internalDetails[0].group).toBe(group);});
it('strips its previous contribution before recalculation, with no double addition',async()=>{const first=await appendEstimateItems(snapshot(),selections,setup('finish')),raw={estimate_data:first},base=baseEstimate(raw);const second=await appendEstimateItems(base.estimate_data,selections,raw);expect(second.total).toBe(first.total);expect(second.costTotal).toBe(first.costTotal);expect(second.customerQuote.groups[0].items).toHaveLength(1);});
it('compares unchanged inputs semantically, not by JSON key ordering',async()=>{const old=setup('finish');old.estimate_data.itemBuilder.selections=[{inputs:{quantity:2},versionId:selections[0].versionId,id:selections[0].id}];expect((await appendEstimateItems(snapshot(),selections,old)).total).toBe(78000);});
it('rejects excessive aggregate totals without mutating the original snapshot',async()=>{const s=snapshot();s.total=1e12;await expect(appendEstimateItems(s,selections,setup('finish'))).rejects.toMatchObject({status:400});expect(s.total).toBe(1e12);expect(s.customerQuote.groups).toEqual([]);});
it('preserves explicit sales and unknown cost throughout preliminary save state',async()=>{const old=setup('bathroom');old.estimate_data.itemBuilder.privateRows[0].version.frozen=freezeDefinition({schema:1,name:'판매단가 타일',trade:'bathroom',spec:'',unit:'㎡',recipe:{kind:'quantity',step:1,waste:0},components:[],pricing:{kind:'direct',costUnit:null,preliminarySaleUnit:27500,detailedSaleUnit:30000}},[]);const result=await appendEstimateItems(snapshot(),selections,old);expect(result.total).toBe(55000);expect(result.costTotal).toBeNull();expect(result.marginRate).toBeNull();expect(result.internalSummary.profit).toBeNull();expect(result.internalDetails[0].cost).toBeNull();expect(result.itemBuilder.publicRows[0].saleUnitPrice).toBe(27500);const base=baseEstimate({estimate_data:result});expect(base.estimate_data.costIncomplete).toBeUndefined();expect(base.estimate_data.costTotal).toBe(0);});
it('keeps an explicit below-cost sale rather than silently applying markup',async()=>{const old=setup('finish');old.estimate_data.itemBuilder.privateRows[0].version.frozen=freezeDefinition({schema:1,name:'직접 판매',trade:'finish',spec:'',unit:'개',recipe:{kind:'quantity',step:1,waste:0},components:[],pricing:{kind:'direct',costUnit:30000,preliminarySaleUnit:20000,detailedSaleUnit:25000}},[]);const result=await appendEstimateItems(snapshot(),selections,old);expect(result.total).toBe(40000);expect(result.costTotal).toBe(60000);expect(result.internalSummary.profit).toBe(-20000);});
