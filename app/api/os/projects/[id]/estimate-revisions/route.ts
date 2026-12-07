import { NextRequest } from "next/server";
import { ApiError, errorResponse, getUserContext, json, supabaseFetch } from "../../../_lib/server";
import { assertEstimateId } from "../../../estimates/_lib/estimates";
import { estimateActor } from "../../../estimates/_lib/ownership";
import { requireFoundationAction } from "../../_lib/feature-state";

type Route = { params: Promise<{ id: string }> };

async function actorFor(request: NextRequest, route: Route, action: string) {
  const actor = await estimateActor(await getUserContext(request));
  if (!["admin", "manager"].includes(actor.role)) throw new ApiError(403, "견적 수정본을 가져올 권한이 없습니다.");
  requireFoundationAction(action);
  return { p_actor: actor.id, p_project: assertEstimateId((await route.params).id) };
}

function failure(error: unknown) {
  const message = String((error as Error)?.message ?? "");
  if (/revision_import_stale|estimate_revision_conflict|preliminary_request_conflict/.test(message)) {
    return errorResponse(new ApiError(409, "견적 또는 계약 기준이 변경됐습니다. 다시 불러와 확인해 주세요."));
  }
  if (/revision_import_unavailable|preliminary_revision_exists/.test(message)) {
    return errorResponse(new ApiError(409, "이미 작성 중인 수정본이 있거나 이 계약은 가져올 수 있는 상태가 아닙니다."));
  }
  if (message.includes("revision_import_site_confirmation_required")) {
    return errorResponse(new ApiError(409, "관리자가 같은 현장임을 확인한 뒤 가져와 주세요."));
  }
  if (/revision_import_source_mismatch|revision_import_invalid_source/.test(message)) {
    return errorResponse(new ApiError(409, "같은 고객·현장의 저장 견적과 금액을 확인해 주세요."));
  }
  if (message.includes("estimate_access_denied")) return errorResponse(new ApiError(403, "이 견적을 가져올 권한이 없습니다."));
  if (error instanceof ApiError && !message.startsWith("{")) return errorResponse(error);
  return errorResponse(new ApiError(500, "견적 수정본을 가져오지 못했습니다. 원본 견적과 계약은 변경되지 않았습니다."));
}

export async function GET(request: NextRequest, route: Route) {
  try {
    const actor = await actorFor(request, route, "project");
    const data = await supabaseFetch("/rest/v1/rpc/and_os_estimate_revision_review_sources", { method: "POST", body: JSON.stringify(actor) });
    return json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest, route: Route) {
  try {
    const actor = await actorFor(request, route, "project-workflow");
    const body = await request.json();
    const fields = ["sourceId", "sourceRevision", "estimateRevision", "basisVersionId", "requestId"];
    if (!body || typeof body !== "object" || Array.isArray(body)
      || Object.keys(body).some(field => field !== "siteConfirmed" && !fields.includes(field))
      || !fields.every(field => Object.hasOwn(body, field))
      || (Object.hasOwn(body, "siteConfirmed") && typeof body.siteConfirmed !== "boolean")) {
      throw new ApiError(400, "가져올 견적과 계약 기준을 확인해 주세요.");
    }
    const revision = (value: unknown) => {
      if (typeof value !== "string" || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
        throw new ApiError(400, "저장 버전을 다시 확인해 주세요.");
      }
      return Number(value);
    };
    return json(await supabaseFetch("/rest/v1/rpc/and_os_import_estimate_revision", { method: "POST", body: JSON.stringify({
      ...actor, p_source: assertEstimateId(body.sourceId), p_source_revision: revision(body.sourceRevision),
      p_estimate_revision: revision(body.estimateRevision), p_basis: assertEstimateId(body.basisVersionId), p_request: assertEstimateId(body.requestId),
      p_site_confirmed: body.siteConfirmed === true,
    }) }), { status: 201 });
  } catch (error) { return failure(error); }
}
