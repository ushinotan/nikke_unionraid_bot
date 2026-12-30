import type { ParticipantDto, RaidReportDto, RaidSummaryDto } from "@/lib/api-types";

export function isRaidActive(raid: RaidSummaryDto, now: Date): boolean {
  if (raid.finishedAt) {
    return false;
  }
  return now <= new Date(raid.endTime);
}

/** 報告日時のミリ秒。日時が無い・不正なレポートは末尾に回すため +Infinity */
export function reportTime(report: RaidReportDto | null): number {
  const t = report?.reportedAt ? new Date(report.reportedAt).getTime() : Number.NaN;
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/** 報告日時の昇順。同時刻（日時なし同士を含む）は id でタイブレークする */
export function compareReportsByTime(a: RaidReportDto, b: RaidReportDto): number {
  const ta = reportTime(a);
  const tb = reportTime(b);
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.id - b.id;
}

export interface RaidMember {
  userId: string;
  username: string;
  /** 参加者として登録されていなければ null（移行していない過去の報告だけがある人） */
  score: number | null;
  joinedAt: string | null;
  normal: RaidReportDto | null;
  hard: RaidReportDto | null;
}

/**
 * 参加者と 3T 報告を、ユーザーごとに 1 行へまとめる。
 * 自動参加の導入前の報告は参加者に移行していないため、報告だけがある人も含める。
 * 同じ難易度の報告が複数ある場合は、日時は最初の報告を採用し、3T はいずれかの報告で達成していれば達成とみなす。
 * 並びは HARD 到達者 → 報告が早い順 → 報告の無い参加者（参加が早い順）。
 */
export function mergeMembers(participants: ParticipantDto[], reports: RaidReportDto[]): RaidMember[] {
  const byUser = new Map<string, RaidMember>();
  for (const { userId, username, score, joinedAt } of participants) {
    byUser.set(userId, { userId, username, score, joinedAt, normal: null, hard: null });
  }
  for (const report of [...reports].sort(compareReportsByTime)) {
    const member = byUser.get(report.userId) ?? {
      userId: report.userId,
      username: report.username,
      score: null,
      joinedAt: null,
      normal: null,
      hard: null,
    };
    // 想定外の値は DifficultyBadge と同じく NORMAL として扱う
    const difficulty = report.difficulty === "hard" ? "hard" : "normal";
    const first = member[difficulty];
    if (!first) {
      member[difficulty] = report;
    } else if (report.threeT === 1 && first.threeT !== 1) {
      member[difficulty] = { ...first, threeT: 1 };
    }
    byUser.set(report.userId, member);
  }

  const joinedTime = (m: RaidMember) => {
    const t = m.joinedAt ? new Date(m.joinedAt).getTime() : Number.NaN;
    return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
  };
  return [...byUser.values()].sort((a, b) => {
    if (!!a.hard !== !!b.hard) return a.hard ? -1 : 1;
    const leadingA = a.hard ?? a.normal;
    const leadingB = b.hard ?? b.normal;
    if (leadingA && leadingB) return compareReportsByTime(leadingA, leadingB);
    if (leadingA || leadingB) return leadingA ? -1 : 1;
    return joinedTime(a) - joinedTime(b);
  });
}
