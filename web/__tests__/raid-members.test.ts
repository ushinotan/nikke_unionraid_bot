import { describe, it } from "node:test";
import assert from "node:assert";
import { mergeMembers } from "../app/_components/raid";
import type { ParticipantDto, RaidReportDto } from "../lib/api-types";

function participant(userId: string, overrides: Partial<ParticipantDto> = {}): ParticipantDto {
  return { id: Number(userId), userId, username: `user-${userId}`, score: 0, joinedAt: `2026-11-0${userId}T00:00:00Z`, ...overrides };
}

function report(id: number, userId: string, overrides: Partial<RaidReportDto> = {}): RaidReportDto {
  return {
    id,
    userId,
    username: `user-${userId}`,
    difficulty: "normal",
    threeT: 1,
    reportedAt: `2026-11-0${id}T00:00:00Z`,
    ...overrides,
  };
}

describe("mergeMembers", () => {
  it("報告の無い参加者もスコア付きで含める", () => {
    assert.deepStrictEqual(mergeMembers([participant("1", { score: 500 })], []), [
      { userId: "1", username: "user-1", score: 500, joinedAt: "2026-11-01T00:00:00Z", normal: null, hard: null },
    ]);
  });

  it("参加者と報告を同じ行にまとめる", () => {
    const normal = report(1, "1");
    const hard = report(2, "1", { difficulty: "hard" });
    const members = mergeMembers([participant("1", { score: 10 })], [normal, hard]);
    assert.strictEqual(members.length, 1);
    assert.deepStrictEqual([members[0].score, members[0].normal, members[0].hard], [10, normal, hard]);
  });

  it("参加者に居ない報告者（移行していない過去の報告）は、スコア null で含める", () => {
    const [member] = mergeMembers([], [report(1, "1")]);
    assert.deepStrictEqual([member.userId, member.score], ["1", null]);
  });

  it("HARD 到達者 → 報告が早い順 → 報告の無い参加者（参加が早い順）に並べる", () => {
    const members = mergeMembers(
      [participant("2"), participant("1"), participant("3"), participant("4"), participant("5")],
      [report(1, "3"), report(2, "4", { difficulty: "hard" }), report(3, "5")]
    );
    assert.deepStrictEqual(members.map((m) => m.userId), ["4", "3", "5", "1", "2"]);
  });

  it("同じ難易度の報告が複数あれば、最初の日時を使い、どれかが 3T なら達成とする", () => {
    const [member] = mergeMembers([], [report(1, "1", { threeT: 0 }), report(2, "1")]);
    assert.deepStrictEqual([member.normal?.id, member.normal?.threeT], [1, 1]);
  });
});
