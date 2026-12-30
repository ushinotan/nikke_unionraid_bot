import { SESSION_SECRET, callRoute, loggedInNow } from "./helpers/route-harness";
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert";
import { POST as registerParticipant } from "../app/api/raids/[raidId]/participants/route";
import {
  DELETE as cancelParticipation,
  PATCH as updateScore,
} from "../app/api/raids/[raidId]/participants/[userId]/route";
import { POST as reportThreeTurn } from "../app/api/raids/[raidId]/reports/route";
import { DELETE as cancelReport } from "../app/api/raids/[raidId]/reports/[userId]/[difficulty]/route";
import type { SessionData } from "../lib/session";
import {
  OTHER,
  SELF,
  mockBackend,
  otherMember,
  outsider,
  ownerMember,
  privilegedMember,
  raid,
  selfMember,
  type BackendMock,
} from "./helpers/raid-edit-fixtures";

const FINISHED = raid({ finishedAt: "2026-11-02T00:00:00Z" });

/** 5 本の書き込みルートを、同じ条件で呼べる形にそろえたもの。target が操作対象のユーザー */
const ROUTES = [
  {
    name: "POST participants",
    call: (session: SessionData | undefined, target: string) =>
      callRoute(registerParticipant, {
        session,
        method: "POST",
        params: { raidId: "1" },
        body: { userId: target, username: "代理の名前", score: 10 },
      }),
    write: () => ({ method: "POST", path: "/api/raids/1/participants" }),
  },
  {
    name: "PATCH participants/{userId}",
    call: (session: SessionData | undefined, target: string) =>
      callRoute(updateScore, {
        session,
        method: "PATCH",
        params: { raidId: "1", userId: target },
        body: { score: 10 },
      }),
    write: (target: string) => ({ method: "PATCH", path: `/api/raids/1/participants/${target}` }),
  },
  {
    name: "DELETE participants/{userId}",
    call: (session: SessionData | undefined, target: string) =>
      callRoute(cancelParticipation, { session, method: "DELETE", params: { raidId: "1", userId: target } }),
    write: (target: string) => ({ method: "DELETE", path: `/api/raids/1/participants/${target}` }),
  },
  {
    name: "POST reports",
    call: (session: SessionData | undefined, target: string) =>
      callRoute(reportThreeTurn, {
        session,
        method: "POST",
        params: { raidId: "1" },
        body: { userId: target, username: "代理の名前", difficulty: "hard" },
      }),
    write: () => ({ method: "POST", path: "/api/raids/1/reports" }),
  },
  {
    name: "DELETE reports/{userId}/{difficulty}",
    call: (session: SessionData | undefined, target: string) =>
      callRoute(cancelReport, {
        session,
        method: "DELETE",
        params: { raidId: "1", userId: target, difficulty: "normal" },
      }),
    write: (target: string) => ({ method: "DELETE", path: `/api/raids/1/reports/${target}/normal` }),
  },
];

describe("参加者・3T 報告の書き込みルート", () => {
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

  /** 転送された書き込みが 1 件だけであることを確かめ、送られたボディを返す */
  function onlyWrite(expected: { method: string; path: string }): unknown {
    assert.strictEqual(backend.writes.length, 1);
    const [write] = backend.writes;
    assert.strictEqual(write.method, expected.method);
    assert.strictEqual(new URL(write.url).pathname, expected.path);
    return write.body === null ? null : JSON.parse(write.body);
  }

  for (const route of ROUTES) {
    describe(route.name, () => {
      async function assertRejected(
        session: SessionData | undefined,
        target: string,
        expected: { status: number; error: string }
      ) {
        const { status, body } = await route.call(session, target);
        assert.deepStrictEqual({ status, error: body.error }, expected);
        assert.deepStrictEqual(backend.writes, []);
      }

      it("未ログインなら 401", () => assertRejected(undefined, SELF, { status: 401, error: "UNAUTHORIZED" }));

      it("本人なら転送する", async () => {
        const { status } = await route.call(loggedInNow(selfMember), SELF);
        assert.strictEqual(status < 300, true);
        onlyWrite(route.write(SELF));
      });

      it("一般メンバーが他人を操作すると 403", () =>
        assertRejected(loggedInNow(otherMember), SELF, { status: 403, error: "FORBIDDEN" }));

      it("一般メンバーは終了済みレイドの本人分も 403", async () => {
        backend.setRaid(FINISHED);
        await assertRejected(loggedInNow(selfMember), SELF, { status: 403, error: "FORBIDDEN" });
      });

      for (const [label, session] of [
        ["管理者", privilegedMember],
        ["オーナー", ownerMember],
      ] as const) {
        it(`${label}は終了済みレイドの他人も操作できる`, async () => {
          backend.setRaid(FINISHED);
          const { status } = await route.call(loggedInNow(session), OTHER);
          assert.strictEqual(status < 300, true);
          onlyWrite(route.write(OTHER));
        });
      }

      it("所属していないギルドのレイドは 403", () =>
        assertRejected(loggedInNow(outsider), SELF, { status: 403, error: "FORBIDDEN" }));

      it("権限情報が古い特権ユーザーが他人を操作すると 403 で REAUTH_REQUIRED", () =>
        assertRejected({ ...loggedInNow(privilegedMember), loggedInAt: undefined }, OTHER, {
          status: 403,
          error: "REAUTH_REQUIRED",
        }));

      it("userId が数字でなければ、特権ユーザーでも 400", () =>
        assertRejected(loggedInNow(privilegedMember), "../9", { status: 400, error: "BAD_REQUEST" }));

      it("レイドが存在しなければ 404", async () => {
        backend.setRaid(null);
        await assertRejected(loggedInNow(privilegedMember), SELF, { status: 404, error: "NOT_FOUND" });
      });

      it("bot API のエラーはそのまま返す", async () => {
        const write = route.write(SELF);
        backend.respond(write.method, write.path, { status: 409, body: { error: "CONFLICT", message: "dup" } });
        const { status, body } = await route.call(loggedInNow(selfMember), SELF);
        assert.deepStrictEqual({ status, error: body.error }, { status: 409, error: "CONFLICT" });
      });
    });
  }

  for (const [name, handler, path, input] of [
    ["参加登録", registerParticipant, "/api/raids/1/participants", { score: 5 }],
    ["3T 報告", reportThreeTurn, "/api/raids/1/reports", { difficulty: "normal" }],
  ] as const) {
    describe(`${name}の対象ユーザーと username`, () => {
      const post = (session: SessionData, body: unknown) =>
        callRoute(handler, { session, method: "POST", params: { raidId: "1" }, body });

      it("userId を省略すると本人として、セッションの表示名で登録する", async () => {
        await post(loggedInNow(selfMember), input);
        assert.deepStrictEqual(onlyWrite({ method: "POST", path }), {
          userId: SELF,
          username: "セッションの名前",
          ...input,
        });
      });

      it("本人が username を送っても無視する（特権ユーザーでも同じ）", async () => {
        await post(loggedInNow(privilegedMember), { userId: SELF, username: "なりすまし", ...input });
        assert.deepStrictEqual(onlyWrite({ method: "POST", path }), {
          userId: SELF,
          username: "セッションの名前",
          ...input,
        });
      });

      it("代理登録では受け取った userId と username を使う", async () => {
        await post(loggedInNow(privilegedMember), { userId: OTHER, username: "代理の名前", ...input });
        assert.deepStrictEqual(onlyWrite({ method: "POST", path }), {
          userId: OTHER,
          username: "代理の名前",
          ...input,
        });
      });

      it("自分の userId の先頭に 0 を付けて代理登録に見せかけると 400", async () => {
        const { status } = await post(loggedInNow(privilegedMember), { userId: `0${SELF}`, username: "別人の名前", ...input });
        assert.strictEqual(status, 400);
        assert.deepStrictEqual(backend.writes, []);
      });

      it("代理登録で username が無い・空なら 400", async () => {
        for (const username of [undefined, "", "  ", 1]) {
          const { status } = await post(loggedInNow(privilegedMember), { userId: OTHER, username, ...input });
          assert.strictEqual(status, 400);
        }
        assert.deepStrictEqual(backend.writes, []);
      });

      it("表示名の無い古いセッションの本人は 403 で REAUTH_REQUIRED", async () => {
        const { status, body } = await post({ ...loggedInNow(selfMember), displayName: undefined }, input);
        assert.deepStrictEqual({ status, error: body.error }, { status: 403, error: "REAUTH_REQUIRED" });
        assert.deepStrictEqual(backend.writes, []);
      });

      it("userId が文字列でなければ、一般メンバーは 403、特権ユーザーは 400", async () => {
        for (const userId of [[SELF], 1, null, { toString: 1 }]) {
          const member = await post(loggedInNow(selfMember), { userId, ...input });
          const privileged = await post(loggedInNow(privilegedMember), { userId, ...input });
          assert.deepStrictEqual([member.status, privileged.status], [403, 400], JSON.stringify(userId));
        }
        assert.deepStrictEqual(backend.writes, []);
      });

      it("ボディが壊れた JSON・オブジェクト以外なら 400", async () => {
        for (const rawBody of ["{", "null", "[]", '"x"', ""]) {
          const { status } = await callRoute(handler, {
            session: loggedInNow(selfMember),
            method: "POST",
            params: { raidId: "1" },
            rawBody,
          });
          assert.strictEqual(status, 400, rawBody);
        }
        assert.deepStrictEqual(backend.writes, []);
      });
    });
  }

  describe("入力値の検証", () => {
    const INVALID_SCORES = [undefined, null, -1, 1.5, "100", 2147483648];

    it("参加登録・スコア更新は、スコアが 0 以上の INTEGER の整数でなければ 400", async () => {
      for (const score of INVALID_SCORES) {
        const session = loggedInNow(selfMember);
        const post = await callRoute(registerParticipant, {
          session, method: "POST", params: { raidId: "1" }, body: { score },
        });
        const patch = await callRoute(updateScore, {
          session, method: "PATCH", params: { raidId: "1", userId: SELF }, body: { score },
        });
        assert.deepStrictEqual([post.status, patch.status], [400, 400], String(score));
      }
      assert.deepStrictEqual(backend.writes, []);
    });

    it("スコアは 0 と INTEGER の最大値を受け付ける", async () => {
      for (const score of [0, 2147483647]) {
        const { status } = await callRoute(updateScore, {
          session: loggedInNow(selfMember), method: "PATCH", params: { raidId: "1", userId: SELF }, body: { score },
        });
        assert.strictEqual(status, 200);
      }
      assert.deepStrictEqual(backend.writes.map((w) => JSON.parse(w.body!)), [{ score: 0 }, { score: 2147483647 }]);
    });

    it("difficulty が normal / hard 以外なら、報告も取り消しも 400", async () => {
      for (const difficulty of ["HARD", "easy", ""]) {
        const session = loggedInNow(selfMember);
        const post = await callRoute(reportThreeTurn, {
          session, method: "POST", params: { raidId: "1" }, body: { difficulty },
        });
        const del = await callRoute(cancelReport, {
          session, method: "DELETE", params: { raidId: "1", userId: SELF, difficulty },
        });
        assert.deepStrictEqual([post.status, del.status], [400, 400], difficulty);
      }
      assert.deepStrictEqual(backend.writes, []);
    });
  });
});
