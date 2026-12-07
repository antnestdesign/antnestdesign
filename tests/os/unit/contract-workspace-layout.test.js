import { expect, test, vi } from "vitest";
import { createContractView } from "../../../public/os-app/src/contract-view.js";
import { createContractViewModel } from "../../../public/os-app/src/contract-view-model.js";
import { mountConfirmedContracts } from "../../../public/os-app/src/confirmed-contract-view.js";
import { contractInclusionOptions, estimateContractInclusions } from "../../../public/os-app/src/contract-estimate-inclusions.js";

test("legacy contract drafts inherit estimate contacts without changing saved contracts", () => {
  const estimate={address:"Legacy estimate address",inputs:{clientAddress:"Estimate address",constructionManagerName:"Estimate lead",constructionManagerTitle:"Lead",constructionManagerPhone:"010-0000-0001"}};
  const values=(saved={},issued=false)=>Object.fromEntries(createContractViewModel({
    contractOptionsState:saved,contractPreviewState:issued?{snapshot:{id:"existing",contract_info:{site_address:"Saved site"}}}:null,
  }).optionFields(estimate).map(field=>[field.id,field.value]));
  expect(values()).toMatchObject({customerAddress:"Estimate address",contractSiteAddress:"Estimate address",siteManagerName:"Estimate lead",siteManagerTitle:"Lead",siteManagerPhone:"010-0000-0001"});
  expect(values({customer_info:{customer_address:"Saved address"},site_manager:{name:"Saved lead"}},true)).toMatchObject({customerAddress:"Saved address",contractSiteAddress:"Saved site",siteManagerName:"Saved lead",siteManagerTitle:"",siteManagerPhone:""});
});

test("contract list and estimate lead; output, specs and archive follow the preview", () => {
  document.body.innerHTML='<section id="admin"><section class="contract-project-list"></section><section class="internal-card" id="estimate"><div id="adminStandardSelectedItems"></div></section><section class="internal-card" id="orders"><table><tbody id="purchaseOrderRows"></tbody></table></section></section>';
  const estimate={id:"e1",projectName:"Synthetic"};
  const model=createContractViewModel({contractOptionsState:{},contractPackagesState:[],allContractPackagesState:[],contractPreviewState:null});
  createContractView({document,model,permissions:{view:true,edit:true,create:true},selectedEstimate:estimate,formatDateTime:String}).renderContractPackagePanel();
  const admin=document.querySelector("#admin");
  const before=(a,b)=>Boolean(admin.querySelector(a).compareDocumentPosition(admin.querySelector(b))&Node.DOCUMENT_POSITION_FOLLOWING);
  expect(admin.firstElementChild.classList.contains("contract-project-list")).toBe(true);
  expect(before("#estimate","#contractDocumentPreview")).toBe(true);
  expect(before("#contractDocumentPreview","#createContractPackageButton")).toBe(true);
  expect(before("#createContractPackageButton","#orders")).toBe(true);
  expect(before("#orders","#contractSpecSnapshot")).toBe(true);
  expect(admin.lastElementChild.matches("details.contract-package-archive")).toBe(true);
  expect(admin.querySelector("#previewContractPackageButton,#saveContractOptionsButton")).toBeNull();
  expect(admin.querySelector("#contractOptionsForm input[type=checkbox]")).toBeNull();
  expect(admin.querySelector("#createContractPackageButton").disabled).toBe(true);
  expect(admin.querySelector("#contractDocumentPreview").textContent).toContain("계약 기준 견적을 바꿔도 문서는 자동 발행되지 않습니다.");
  expect(admin.querySelector("#contractDocumentPreview").textContent).toContain("기존 발행본은 계약 문서 목록에서 PDF를 열고");
  expect(admin.querySelector("#contractDocumentPreview").textContent).toContain("‘계약서 작성’에서 확정·발행");
  expect(admin.querySelector("#contractSpecSnapshot").textContent).toBe("계약 문서를 열면 품목별 공사사양이 표시됩니다.");
});

test("saved contract selection is a read and prefers the linked version", async () => {
  document.body.innerHTML='<section id="projectWorkflowPanel"></section>';
  const request=vi.fn(async()=>({version:{id:"quote-2",no:2,supply:100,vat:10},canManage:true,packages:[
    {id:"latest",quoteVersionId:"quote-2",at:"2026-11-12"},{id:"linked",quoteVersionId:"quote-1",at:"2026-11-11"},
  ]}));
  const loadSaved=vi.fn();
  const view=mountConfirmedContracts({document,request,role:()=>"admin",onBusy:vi.fn()});
  await view.open("project",{linkedId:"linked",loadSaved});
  expect(loadSaved).toHaveBeenCalledExactlyOnceWith("linked");
  expect(request.mock.calls).toEqual([["/projects/project/contracts"]]);
  expect(document.querySelector("[data-confirmed-form]")).toBeNull();
});

test("typing never requests a preview or locks inputs; direct issue saves the final input once",async()=>{
  document.body.innerHTML='<section id="projectWorkflowPanel"></section>';
  const defaults={customerName:"Customer",customerPhone:"000",customerAddress:"Address",contractDate:"2026-11-12",startDate:"2026-11-13",completionDate:"2026-11-14",constructionType:"Interior",companyName:"Company",businessNo:"000",representative:"Rep",companyAddress:"Office",companyPhone:"000",amount:110,amountBasis:"vat_included",consentIncluded:true};
  const request=vi.fn(async(_path,options)=>options?{type:"CONTRACT",html:"<p>Draft</p>",fingerprint:"draft-hash"}:{version:{id:"v1",no:1,supply:100,vat:10,total:110},revision:"1",defaults,canManage:true,packages:[]});
  const onBusy=vi.fn(),onIssued=vi.fn();
  vi.spyOn(window,'confirm').mockReturnValue(true);
  const view=mountConfirmedContracts({document,request,role:()=>"admin",onBusy,onIssued});
  await view.open("project",{loadSaved:vi.fn()});
  expect(document.querySelector("[data-confirmed-preview]").hidden).toBe(true);
  expect(document.querySelector("[data-confirmed-issue]").disabled).toBe(false);
  expect(document.querySelector("[name=consentIncluded]").disabled).toBe(true);
  const address=document.querySelector("[name=customerAddress]");
  address.value="Final address";
  address.dispatchEvent(new Event("input",{bubbles:true}));
  await new Promise(r=>setTimeout(r,550));
  expect(address.disabled).toBe(false);
  expect(onBusy).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(1);
  document.querySelector('[data-confirmed-issue]').click();
  document.querySelector('[data-confirmed-issue]').click();
  await vi.waitFor(()=>expect(onIssued).toHaveBeenCalledExactlyOnceWith('project'));
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({action:'issue',form:{customerAddress:'Final address'},versionId:'v1'});
  expect(JSON.parse(request.mock.calls[1][1].body)).not.toHaveProperty('previewHash');
  view.clear();
});

test('a delayed optional preview never locks input or replaces newer form data',async()=>{
  document.body.innerHTML='<section id="projectWorkflowPanel"></section>';
  const defaults={customerName:'Customer',customerPhone:'000',customerAddress:'Address',contractDate:'2026-11-12',startDate:'2026-11-13',completionDate:'2026-11-14',constructionType:'Interior',companyName:'Company',businessNo:'000',representative:'Rep',companyAddress:'Office',companyPhone:'000',amount:110,amountBasis:'vat_included'};
  let resolvePreview;
  const request=vi.fn((_path,options)=>options?new Promise(resolve=>{resolvePreview=resolve;}):Promise.resolve({version:{id:'v1',no:1,supply:100,vat:10,total:110},revision:'1',defaults,canManage:true,packages:[]}));
  const onBusy=vi.fn();
  const view=mountConfirmedContracts({document,request,role:()=>"admin",onBusy});
  await view.open('project',{loadSaved:vi.fn()});
  document.querySelector('[data-confirmed-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  expect(request).toHaveBeenCalledTimes(2);
  const address=document.querySelector('[name=customerAddress]');
  expect(address.disabled).toBe(false);
  address.value='New value';address.dispatchEvent(new Event('input',{bubbles:true}));
  resolvePreview({type:'CONTRACT',html:'<p>Stale</p>',fingerprint:'stale'});
  await Promise.resolve();
  expect(document.querySelector("[data-confirmed-preview]").hidden).toBe(true);
  expect(address.value).toBe('New value');
  expect(onBusy).not.toHaveBeenCalled();
  view.clear();
});

test("stored quote switches take precedence over stale contract options",()=>{
  expect(estimateContractInclusions({demolitionConsentEnabled:true,sectionDemolitionEnabled:false,demolitionPermitEnabled:true,interiorProtectionEnabled:false},{consentIncluded:true,protectionIncluded:true}))
    .toEqual({adminOfficeIncluded:false,consentIncluded:false,permitIncluded:false,protectionIncluded:false});
  expect(estimateContractInclusions({}, {permitIncluded:true}).permitIncluded).toBe(true);
});

test("contract request inclusions come from the selected quote and preserve fallback on historical input",()=>{
  const saved = {
    admin_tasks: {admin_office_filing_included:true,resident_consent_included:false,permit_filing_included:true},
    protection_options: {existing_finish_protection_included:false},
  };
  expect(contractInclusionOptions({},saved)).toEqual(saved);
  const quote = {sectionDemolitionEnabled:true,demolitionConsentEnabled:true,demolitionPermitEnabled:false,
    sectionFinishEnabled:true,interiorProtectionEnabled:true};
  expect(contractInclusionOptions(quote,saved)).toEqual({
    admin_tasks: {admin_office_filing_included:true,resident_consent_included:true,permit_filing_included:false},
    protection_options: {existing_finish_protection_included:true},
  });
  expect(contractInclusionOptions({...quote,sectionDemolitionEnabled:false,sectionFinishEnabled:false},saved)).toEqual({
    admin_tasks: {admin_office_filing_included:false,resident_consent_included:false,permit_filing_included:false},
    protection_options: {existing_finish_protection_included:false},
  });
});
