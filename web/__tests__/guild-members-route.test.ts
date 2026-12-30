import { SESSION_SECRET, callRoute, loggedInNow } from "./helpers/route-harness";
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert";
import { GET } from "../app/api/guilds/[guildId]/members/route";
import type { SessionData } from "../lib/session";
import {
  GUILD_ID,
  mockBackend,
  outsider,
  ownerMember,
  privilegedMember,
  selfMember,
  type BackendMock,
} from "./helpers/raid-edit-fixtures";

const PATH = `/api/guilds/${GUILD_ID}/members`;
const MEMBERS = {
  members: [{ userId: "900000000000000003", displayName: "メンバー", avatarUrl: "https://cdn.discordapp.com/a.png" }],
  truncated: false,
};

describe("GET /api/guilds/[guildId]/members", () => {
  let backend: BackendMock;
  let savedSecret: string | undefined;

  beforeEach(() => {
    savedSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = SESSION_SECRET;
    backend = mockBackend();
    backend.respond("GET", PATH, { body: MEMBERS });
  });

  afterEach(() => {
    backend.restore();
    if (savedSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = savedSecret;
  });

  const get = (session: SessionData | undefined, query = "", guildId = GUILD_ID) =>
    callRoute(GET, { session, params: { guildId }, path: `${PATH}${query}` });

  async function assertRejected(session: SessionData | undefined, expected: { status: number; error: string }, query = "", guildId = GUILD_ID) {
    const { status, body } = await get(session, query, guildId);
    assert.deepStrictEqual({ status, error: body.error }, expected);
    assert.deepStrictEqual(backend.fetchedUrls, []);
  }

  it("管理者・オーナーにはメンバー一覧を返す", async () => {
    for (const session of [privilegedMember, ownerMember]) {
      const { status, body } = await get(loggedInNow(session));
      assert.strictEqual(status, 200);
      assert.deepStrictEqual(body, MEMBERS);
    }
  });

  it("query をエンコードして転送し、それ以外のパラメーターは転送しない", async () => {
    await get(loggedInNow(privilegedMember), `?query=${encodeURIComponent("あ&limit=1")}&limit=5`);
    const url = new URL(backend.fetchedUrls[0]);
    assert.deepStrictEqual([...url.searchParams], [["query", "あ&limit=1"]]);
  });

  it("空白だけの query は付けない", async () => {
    await get(loggedInNow(privilegedMember), "?query=%20");
    assert.strictEqual(new URL(backend.fetchedUrls[0]).search, "");
  });

  it("未ログインなら 401", () => assertRejected(undefined, { status: 401, error: "UNAUTHORIZED" }));

  it("一般メンバーは 403", () => assertRejected(loggedInNow(selfMember), { status: 403, error: "FORBIDDEN" }));

  it("別ギルドのオーナーは 403", () => assertRejected(loggedInNow(outsider), { status: 403, error: "FORBIDDEN" }));

  it("権限情報が古い特権ユーザーは 403 で REAUTH_REQUIRED", () =>
    assertRejected({ ...loggedInNow(privilegedMember), loggedInAt: undefined }, { status: 403, error: "REAUTH_REQUIRED" }));

  it("query が 100 文字を超えたら 400", () =>
    assertRejected(loggedInNow(privilegedMember), { status: 400, error: "BAD_REQUEST" }, `?query=${"a".repeat(101)}`));

  it("guildId が数字でなければ 400", () =>
    assertRejected(loggedInNow(privilegedMember), { status: 400, error: "BAD_REQUEST" }, "", "abc"));

  it("bot がメンバーを読み込む時間（最大 10 秒）より長く待つ", async (t) => {
    const setTimeoutSpy = t.mock.method(global, "setTimeout");
    await get(loggedInNow(privilegedMember));
    const delays = setTimeoutSpy.mock.calls.map((call) => call.arguments[1] ?? 0);
    assert.ok(Math.max(...delays) > 10_000, `待ち時間: ${delays}`);
  });

  it("bot API の 503 をそのまま返す", async () => {
    backend.respond("GET", PATH, { status: 503, body: { error: "SERVICE_UNAVAILABLE", message: "x" } });
    assert.strictEqual((await get(loggedInNow(privilegedMember))).status, 503);
  });
});
