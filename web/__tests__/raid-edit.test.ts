import { describe, it } from "node:test";
import assert from "node:assert";
import {
  canEditMember,
  cancelReportWarning,
  describeEditError,
  isThreeTurnReported,
  parseScoreInput,
} from "../app/_components/raid-edit";
import type { RaidMember } from "../app/_components/raid";
import type { RaidReportDto, RaidViewer } from "../lib/api-types";
import { OTHER, SELF, raid } from "./helpers/raid-edit-fixtures";

const viewer = (isPrivileged: boolean): RaidViewer => ({ userId: SELF, isPrivileged, isPermissionStale: false });
const finished = raid({ finishedAt: "2026-11-02T00:00:00Z" });

const report = (difficulty: "normal" | "hard", threeT = 1): RaidReportDto => ({
  id: 1, userId: SELF, username: "self", difficulty, threeT, reportedAt: null,
});
const member = (normal: RaidReportDto | null, hard: RaidReportDto | null): RaidMember => ({
  userId: SELF, username: "self", score: 0, joinedAt: null, normal, hard,
});

describe("canEditMember", () => {
  it("一般メンバーは進行中レイドの本人だけ操作できる", () => {
    assert.strictEqual(canEditMember(viewer(false), raid(), SELF), true);
    assert.strictEqual(canEditMember(viewer(false), raid(), OTHER), false);
    assert.strictEqual(canEditMember(viewer(false), finished, SELF), false);
  });

  it("特権ユーザーは終了済みレイドの他人も操作できる", () => {
    assert.strictEqual(canEditMember(viewer(true), finished, OTHER), true);
  });
});

describe("parseScoreInput", () => {
  it("0 以上の整数を数値にする（全角数字・桁区切り・前後の空白も受け付ける）", () => {
    for (const [input, expected] of [["0", 0], ["2147483647", 2147483647], [" 1,234 ", 1234], ["１２３", 123]] as const) {
      assert.strictEqual(parseScoreInput(input), expected, input);
    }
  });

  it("空・負の数・小数・上限超え・数字以外は null", () => {
    for (const input of ["", "  ", "-1", "1.5", "2147483648", "1e3", "abc"]) {
      assert.strictEqual(parseScoreInput(input), null, input);
    }
  });
});

describe("isThreeTurnReported", () => {
  it("3T 達成の報告があるときだけ true", () => {
    assert.strictEqual(isThreeTurnReported(member(report("normal"), null), "normal"), true);
    assert.strictEqual(isThreeTurnReported(member(report("normal", 0), null), "normal"), false);
    assert.strictEqual(isThreeTurnReported(member(report("normal"), null), "hard"), false);
  });
});

describe("cancelReportWarning", () => {
  it("最後の 3T 報告なら、参加者とスコアも消えることを伝える", () => {
    const text = cancelReportWarning(member(report("normal"), null), "normal");
    assert.match(text, /0 件になる/);
    assert.match(text, /スコア/);
  });

  it("3T でない報告は残り件数に数えない", () => {
    assert.match(cancelReportWarning(member(report("normal"), report("hard", 0)), "normal"), /0 件になる/);
  });

  it("もう片方の 3T 報告が残るなら、参加者は残ることを伝える", () => {
    const text = cancelReportWarning(member(report("normal"), report("hard")), "normal");
    assert.match(text, /HARD の報告が残る/);
  });
});

describe("describeEditError", () => {
  it("401 と 403 REAUTH_REQUIRED は再ログインを案内する", () => {
    assert.strictEqual(describeEditError(401, "Unauthorized").needsLogin, true);
    assert.strictEqual(describeEditError(403, "REAUTH_REQUIRED").needsLogin, true);
  });

  it("403 FORBIDDEN は権限が無いことを伝え、再ログインは案内しない", () => {
    const error = describeEditError(403, "FORBIDDEN");
    assert.strictEqual(error.needsLogin, false);
    assert.match(error.message, /権限/);
  });

  it("400 / 404 / 409 / その他でメッセージを分ける", () => {
    const messages = [400, 404, 409, 503].map((status) => describeEditError(status, null).message);
    assert.strictEqual(new Set(messages).size, 4);
  });
});
