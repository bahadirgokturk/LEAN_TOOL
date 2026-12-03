import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "./route";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), getUserById: vi.fn(), updateUserById: vi.fn(), maybeSingle: vi.fn(), order: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getUser: mocks.getUser },
  from: () => ({ select: () => ({ order: mocks.order, eq: () => ({ maybeSingle: mocks.maybeSingle }) }), update: mocks.update }),
}) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { admin: { getUserById: mocks.getUserById, updateUserById: mocks.updateUserById } } }) }));
const userId = "f3daa223-6dd7-49d7-9514-0edfcf006490";
const request = (body: unknown, origin = "https://example.com") => new Request("https://example.com/api/access-admin", {
  method: "PATCH", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-server-key");
  mocks.getUser.mockResolvedValue({ data: { user: { id: "admin", app_metadata: { roles: ["lean_tool_access_admin"] } } } });
  mocks.getUserById.mockResolvedValue({ data: { user: { app_metadata: { roles: ["another_role"], provider: "email" } } } });
  mocks.updateUserById.mockResolvedValue({ error: null });
  mocks.maybeSingle.mockResolvedValue({ data: { approved: true }, error: null });
  mocks.order.mockResolvedValue({ data: [{ user_id: userId, approved: true }], error: null });
});
describe("access admin Gemba role management", () => {
  it("adds only Gemba and preserves unrelated metadata", async () => {
    expect((await PATCH(request({ userId, gembaAdmin: true }))).status).toBe(200);
    expect(mocks.updateUserById).toHaveBeenCalledWith(userId, { app_metadata: { roles: ["another_role", "gemba_admin"], provider: "email" } });
  });
  it("removes both legacy and array Gemba roles, preserving other roles", async () => {
    mocks.getUserById.mockResolvedValue({ data: { user: { app_metadata: { role: "gemba_admin", roles: ["gemba_admin", "another_role"] } } } });
    expect((await PATCH(request({ userId, gembaAdmin: false }))).status).toBe(200);
    expect(mocks.updateUserById).toHaveBeenCalledWith(userId, { app_metadata: { role: null, roles: ["another_role"] } });
  });
  it.each([null, { app_metadata: { roles: ["gemba_admin"] } }, { user_metadata: { roles: ["lean_tool_access_admin"] } }])("rejects unauthorized actors", async (user) => {
    mocks.getUser.mockResolvedValue({ data: { user } });
    expect((await PATCH(request({ userId, gembaAdmin: true }))).status).toBe(user ? 403 : 401);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests", async () => {
    expect((await PATCH(request({ userId, gembaAdmin: true }, "https://evil.example"))).status).toBe(403);
  });
  it("requires approval before granting", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { approved: false } });
    expect((await PATCH(request({ userId, gembaAdmin: true }))).status).toBe(409);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });
  it("rejects arbitrary role fields", async () => {
    expect((await PATCH(request({ userId, gembaAdmin: true, roles: ["superadmin"] }))).status).toBe(400);
  });
  it("lists only the Gemba boolean, not private metadata", async () => {
    expect(await (await GET()).json()).toEqual([{ user_id: userId, approved: true, gembaAdmin: false }]);
  });
  it("keeps approvals available when role configuration is missing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await (await GET()).json()).toEqual([{ user_id: userId, approved: true, gembaAdmin: null }]);
    expect((await PATCH(request({ userId, gembaAdmin: true }))).status).toBe(503);
  });
});
