import { afterEach, beforeEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({ rpc: vi.fn(), role: "admin" }));
vi.mock("../../../app/api/os/_lib/server", () => ({
  ApiError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
  getUserContext: async () => ({}),
  json: (body, options) => Response.json(body, options),
  errorResponse: error => Response.json({ error: error.message }, { status: error.status || 500 }),
  supabaseFetch: (...args) => fixture.rpc(...args),
}));
vi.mock("../../../app/api/os/estimates/_lib/ownership", () => ({
  estimateActor: async () => ({ id: "10000000-0000-4000-8000-000000000001", role: fixture.role }),
}));
import { GET, POST } from "../../../app/api/os/projects/[id]/estimate-revisions/route.ts";

const project = "10000000-0000-4000-8000-000000000005";
const input = {
  sourceId:"10000000-0000-4000-8000-000000000002", sourceRevision:"1", estimateRevision:"2",
  basisVersionId:"10000000-0000-4000-8000-000000000003", requestId:"10000000-0000-4000-8000-000000000004",
};
const params = { params:Promise.resolve({id:project}) };
const run = (body=input) => POST(new Request("http://localhost",{method:"POST",body:JSON.stringify(body)}),params);
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("AND_OS_PROJECT_FOUNDATION_MODE","ON");
  fixture.role="admin";
  fixture.rpc.mockReset().mockResolvedValue({ versionNo:2 });
});
afterEach(() => vi.unstubAllEnvs());

test("only reviewed ids and revisions reach the atomic RPC", async () => {
  expect((await run()).status).toBe(201);
  const [path, options] = fixture.rpc.mock.calls[0];
  expect(path).toBe("/rest/v1/rpc/and_os_import_estimate_revision");
  expect(JSON.parse(options.body)).toEqual({p_actor:"10000000-0000-4000-8000-000000000001",p_project:project,
    p_source:input.sourceId,p_source_revision:1,p_estimate_revision:2,p_basis:input.basisVersionId,p_request:input.requestId,
    p_site_confirmed:false});
});

test("site review uses the dedicated candidate RPC and accepts only a boolean acknowledgement", async () => {
  expect((await GET(new Request("http://localhost"),params)).status).toBe(200);
  expect(fixture.rpc.mock.calls[0][0]).toBe("/rest/v1/rpc/and_os_estimate_revision_review_sources");
  expect((await run({...input,siteConfirmed:"true"})).status).toBe(400);
  expect((await run({...input,siteConfirmed:true})).status).toBe(201);
  expect(JSON.parse(fixture.rpc.mock.calls[1][1].body).p_site_confirmed).toBe(true);
});

test("blocks staff, read-only mode and arbitrary price overrides before write", async () => {
  expect((await run({...input,total:1})).status).toBe(400);
  fixture.role="staff";
  expect((await run()).status).toBe(403);
  expect((await GET(new Request("http://localhost"),params)).status).toBe(403);
  fixture.role="admin";
  vi.stubEnv("AND_OS_PROJECT_FOUNDATION_MODE","READ_ONLY");
  expect((await run()).status).toBe(423);
  expect(fixture.rpc).not.toHaveBeenCalled();
});

test("stale database state asks for another review rather than retrying the write", async () => {
  fixture.rpc.mockRejectedValue(new Error('{"message":"revision_import_stale"}'));
  const response=await run();
  expect(response.status).toBe(409);
  expect((await response.json()).error).toContain("다시 불러와");
  expect(fixture.rpc).toHaveBeenCalledTimes(1);
});
