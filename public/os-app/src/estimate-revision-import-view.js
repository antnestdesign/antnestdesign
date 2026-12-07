import { escapeHtml as esc } from "./utils.js";

const money = value => `${Number(value).toLocaleString("ko-KR")}원`;

export function mountEstimateRevisionImport({ host, projectId, request, canSubmit, onBusy, onImported }) {
  const path = `/projects/${projectId}/estimate-revisions`;
  const form = host.querySelector("form");
  const status = host.querySelector("[role=status]");
  const picker = form.elements.sourceId;
  const siteConfirmed = form.elements.siteConfirmed;
  const siteReview = form.querySelector("[data-estimate-site-review]");
  const comparison = form.querySelector("output");
  let loaded, busy = false, pending;
  function update() {
    const source = loaded?.candidates.find(option => option.id === picker.value);
    const diff = source ? Number(source.supply) - Number(loaded.basisSupply) : 0;
    comparison.textContent = source ? `기준 V${loaded.basisNo} ${money(loaded.basisSupply)} · 가져올 견적 ${money(source.supply)} · 차이 ${diff > 0 ? "+" : ""}${money(diff)} (공급가액)` : "";
    const needsSiteReview = source?.siteReviewRequired === true;
    siteReview.hidden = !needsSiteReview;
    siteReview.querySelector("[data-estimate-site-comparison]").textContent = needsSiteReview
      ? `주소로 자동 확인할 수 없습니다. 계약: ${loaded.targetProjectName} / 가져올 견적: ${source.projectName}` : "";
    siteConfirmed.disabled = !needsSiteReview || busy;
    siteConfirmed.required = needsSiteReview;
    form.querySelector("button").disabled = !source || busy || (needsSiteReview && !siteConfirmed.checked);
    picker.disabled = busy;
  }
  async function load() {
    if (busy) return;
    busy = true;
    form.hidden = true;
    status.textContent = "같은 고객·현장의 저장 견적을 불러오는 중입니다.";
    try {
      loaded = await request(path);
      if (!host.isConnected) return;
      siteConfirmed.checked = false;
      picker.innerHTML = '<option value="">견적을 선택해 주세요</option>' + loaded.candidates.map(source => {
        const date = source.updatedAt ? new Date(source.updatedAt).toLocaleDateString("ko-KR",{timeZone:"Asia/Seoul"}) : "";
        return `<option value="${esc(source.id)}">${esc(source.projectName)} · ${money(source.supply)}${date ? ` · ${esc(date)}` : ""}${source.siteReviewRequired ? " · 현장 확인 필요" : ""}</option>`;
      }).join("");
      form.hidden = !loaded.candidates.length;
      status.textContent = loaded.candidates.length ? "" : "같은 고객·현장으로 확인되는 다른 저장 견적이 없습니다.";
    } catch (error) { loaded = null; status.textContent = error.message; }
    finally { busy = false; update(); }
  }
  host.addEventListener("toggle", () => { if (host.open && !loaded) void load(); });
  picker.addEventListener("change", () => { siteConfirmed.checked = false; update(); });
  siteConfirmed.addEventListener("change", update);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    event.stopPropagation();
    const source = loaded?.candidates.find(option => option.id === picker.value);
    const manualSite = source?.siteReviewRequired === true;
    if (busy || !source || (manualSite && !siteConfirmed.checked) || !canSubmit()) return;
    if (!host.ownerDocument.defaultView.confirm(`선택한 견적을 V${loaded.nextVersion} 수정본으로 가져올까요? 기존 확정 견적과 발행 계약은 변경되지 않습니다.`)) return;
    const body = { sourceId: source.id, sourceRevision: source.revision, estimateRevision: loaded.revision, basisVersionId: loaded.basisVersionId,
      ...(manualSite ? { siteConfirmed: true } : {}) };
    const key = JSON.stringify(body);
    if (pending?.key !== key) pending = { key, id: crypto.randomUUID() };
    busy = true;
    onBusy(true);
    update();
    status.textContent = "수정본을 만드는 중입니다.";
    let result;
    try {
      result = await request(path, { method: "POST", body: JSON.stringify({ ...body, requestId: pending.id }) });
      status.textContent = `V${result.versionNo} 수정본을 저장했습니다.`;
      form.hidden = true;
    } catch (error) {
      status.textContent = error.message;
      if (error.status === 409) { loaded = null; form.hidden = true; status.textContent += " 선택란을 닫았다 열어 다시 확인해 주세요."; }
    } finally { busy = false; onBusy(false); update(); }
    if (result && host.isConnected) await onImported(result.estimateId);
  });
}
