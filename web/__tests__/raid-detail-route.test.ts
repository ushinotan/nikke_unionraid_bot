import { SESSION_SECRET, callRoute, loggedInNow } from "./helpers/route-harness";
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert";
import { GET } from "../app/api/raids/[raidId]/route";
import type { SessionData } from "../lib/session";
import { SELF, mockBackend, outsider, privilegedMember, selfMember, type BackendMock } from "./helpers/raid-edit-fixtures";

describe("GET /api/raids/[raidId] の viewer", () => {
  let backend: BackendMock;
  let savedSecret: string | undefined;

  beforeEach(() => {
    savedSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = SESSION_SECRET;
    backend = mockBackend();
  });

  afterEach(() => {
    backend.restore();
    if (savedSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = savedSecret;
  });

  const get = (session: SessionData) => callRoute(GET, { session, params: { raidId: "1" } });

  it("一般メンバーなら userId と isPrivileged: false を返す", async () => {
    const { status, body } = await get(loggedInNow(selfMember));
    assert.strictEqual(status, 200);
    assert.deepStrictEqual(body.viewer, { userId: SELF, isPrivileged: false, isPermissionStale: false });
  });

  it("特権ユーザーなら isPrivileged: true を返す", async () => {
    const { body } = await get(loggedInNow(privilegedMember));
    assert.deepStrictEqual(body.viewer, { userId: SELF, isPrivileged: true, isPermissionStale: false });
  });

  it("権限情報が古ければ、特権ユーザーでも isPrivileged: false で isPermissionStale: true を返す", async () => {
    const { body } = await get({ ...loggedInNow(privilegedMember), loggedInAt: undefined });
    assert.deepStrictEqual(body.viewer, { userId: SELF, isPrivileged: false, isPermissionStale: true });
  });

  it("所属していないギルドのレイドなら 403 で viewer を返さない", async () => {
    const { status, body } = await get(loggedInNow(outsider));
    assert.strictEqual(status, 403);
    assert.strictEqual(body.viewer, undefined);
  });
});
