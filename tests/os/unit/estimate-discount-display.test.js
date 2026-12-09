import { expect, test } from "vitest";
import { JSDOM } from "jsdom";
import { applyManagementFinancials } from "../../../app/api/os/estimates/_lib/management-financials.js";
import { customerQuoteProjection, separateQuoteDiscount } from "../../../public/os-app/src/customer-quote.js";
import { createEstimatePrint } from "../../../public/os-app/src/estimate-print.js";
import { createEstimateView } from "../../../public/os-app/src/estimate-view.js";

const won = value => `${value.toLocaleString("ko-KR")}원`;
const legacy = () => ({
  projectName:"합성 견적",total:20000,totalText:won(20000),
  groups:[{label:"기타",total:20000,totalText:won(20000),items:[
    {name:"준공 청소",amount:30000,amountText:won(30000)},
    {name:"할인금액",amount:-10000,amountText:won(-10000),managementDiscount:true},
  ]}],
});
const subtotals = quote => quote.groups.map(({label,total})=>[label,total]);

test("legacy staff quote separates its discount without changing the saved quote or total", () => {
  const quote=legacy(), before=structuredClone(quote);
  const separated=separateQuoteDiscount(customerQuoteProjection(quote));
  expect(subtotals(separated)).toEqual([["기타",30000],["할인금액",-10000]]);
  expect(separated.total).toBe(20000);
  expect(separateQuoteDiscount(separated)).toEqual(separated);
  expect(quote).toEqual(before);
});

test("saving a discount replaces its one stored line and removing it restores the work subtotal", () => {
  const snapshot={total:20000,costTotal:12000,customerQuote:legacy(),inputs:{managementCost:1000,managementDiscount:5000}};
  applyManagementFinancials(snapshot);
  applyManagementFinancials(snapshot);
  expect(subtotals(snapshot.customerQuote)).toEqual([["기타",30000],["할인금액",-5000]]);
  expect(snapshot).toMatchObject({total:25000,internalSummary:{profit:12000}});
  expect(snapshot.customerQuote.groups[1].items).toHaveLength(1);
  snapshot.inputs.managementDiscount=0;
  applyManagementFinancials(snapshot);
  expect(subtotals(snapshot.customerQuote)).toEqual([["기타",30000]]);
  expect(snapshot.total).toBe(30000);
});

test("the quote screen and both customer prints show one discount row", () => {
  const {document}=new JSDOM('<table><tbody id="quoteRows"></tbody></table><div id="quoteGroupTotals"></div><div id="printQuoteSheet"></div>').window;
  const deps={document,customerWon:won,formatDateTime:String,printGroupLabels:{}};
  const quote=legacy(), print=createEstimatePrint(deps);
  createEstimateView(deps).renderCustomerQuote({customerQuote:quote});
  expect(document.querySelector("#quoteRows .quote-group-row").textContent).toContain("30,000원");
  expect(document.querySelector("#quoteRows .quote-discount-row").textContent).toBe("할인금액-10,000원");
  for (const mode of ["detail","customer-summary"]) {
    print.renderPrintQuote(quote,{mode});
    const sheet=document.getElementById("printQuoteSheet");
    const discountRows=[...sheet.querySelectorAll("tbody tr")].filter(row=>row.textContent.includes("할인금액"));
    expect(discountRows).toHaveLength(1);
    expect(discountRows[0].textContent).toContain("-10,000원");
    expect(discountRows[0].textContent).not.toContain("할인금액공사");
    expect(sheet.querySelector("footer strong").textContent).toBe("20,000원");
  }
});
