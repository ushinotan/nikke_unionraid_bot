import type { RaidSummaryDto, RaidViewer } from "@/lib/api-types";
import { isValidScore } from "@/lib/score";
import type { RaidMember } from "./raid";

export type Difficulty = "normal" | "hard";

/** 参加者・3T 報告への操作。username は代理で操作するときだけ使われる（本人の名前はサーバー側で決まる） */
export type RaidEditAction =
  | { type: "register"; userId: string; username?: string; score: number }
  | { type: "updateScore"; userId: string; score: number }
  | { type: "cancelParticipation"; userId: string }
  | { type: "report"; userId: string; username?: string; difficulty: Difficulty }
  | { type: "cancelReport"; userId: string; difficulty: Difficulty };

export interface RaidEditError {
  message: string;
  /** 再ログインで解決する可能性がある */
  needsLogin: boolean;
  /** 画面の内容が古い可能性があり、再取得したほうがよい */
  isStale: boolean;
}

/** 操作 UI を出すかどうか。表示の出し分けだけに使い、権限の防御は API Route が行う */
export function canEditMember(
  viewer: RaidViewer,
  raid: Pick<RaidSummaryDto, "finishedAt">,
  userId: string
): boolean {
  return viewer.isPrivileged || (viewer.userId === userId && raid.finishedAt === null);
}

/** スコアの入力欄の文字列を数値にする。0 以上の整数（上限以内）でなければ null */
export function parseScoreInput(input: string): number | null {
  const text = input.normalize("NFKC").replace(/,/g, "").trim();
  if (!/^\d+$/.test(text)) return null;
  const score = Number(text);
  return isValidScore(score) ? score : null;
}

export function isThreeTurnReported(member: RaidMember | null, difficulty: Difficulty): boolean {
  return member?.[difficulty]?.threeT === 1;
}

/** 3T 報告を取り消す前の確認文。0 件になると bot が参加者も削除するため、それを伝える */
export function cancelReportWarning(member: RaidMember, difficulty: Difficulty): string {
  const other = difficulty === "hard" ? "normal" : "hard";
  return isThreeTurnReported(member, other)
    ? `${other.toUpperCase()} の報告が残るため、参加者には残ります。`
    : "3T 報告が 0 件になるため、参加者からも削除され、入力済みのスコアも消えます。";
}

export function describeEditError(status: number, code: string | null): RaidEditError {
  const error = (message: string, flags: Partial<RaidEditError> = {}): RaidEditError => ({
    message,
    needsLogin: false,
    isStale: false,
    ...flags,
  });
  if (status === 401) {
    return error("ログインの有効期限が切れました。もう一度ログインしてください。", { needsLogin: true });
  }
  if (status === 403 && code === "REAUTH_REQUIRED") {
    return error("ログイン情報が古くなっています。もう一度ログインしてからお試しください。", { needsLogin: true });
  }
  switch (status) {
    case 400:
      return error("入力内容が正しくありません。");
    case 403:
      return error("この操作を行う権限がありません。", { isStale: true });
    case 404:
      return error("対象が見つかりませんでした。すでに取り消されている可能性があります。", { isStale: true });
    case 409:
      return error("すでに参加登録されています。", { isStale: true });
    default:
      return error("操作に失敗しました。時間をおいてもう一度お試しください。");
  }
}

function toRequest(raidId: number, action: RaidEditAction): { method: string; path: string; body?: object } {
  const base = `/api/raids/${raidId}`;
  switch (action.type) {
    case "register": {
      const { userId, username, score } = action;
      return { method: "POST", path: `${base}/participants`, body: { userId, username, score } };
    }
    case "updateScore":
      return { method: "PATCH", path: `${base}/participants/${action.userId}`, body: { score: action.score } };
    case "cancelParticipation":
      return { method: "DELETE", path: `${base}/participants/${action.userId}` };
    case "report": {
      const { userId, username, difficulty } = action;
      return { method: "POST", path: `${base}/reports`, body: { userId, username, difficulty } };
    }
    case "cancelReport":
      return { method: "DELETE", path: `${base}/reports/${action.userId}/${action.difficulty}` };
  }
}

/** エラーレスポンスの error コード。JSON でなければ null */
export async function readErrorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

export type RaidEditResult =
  | { ok: true; /** 取り消しに連動して参加者も削除された */ participantRemoved: boolean }
  | { ok: false; error: RaidEditError };

/** 操作を API Route に送る。失敗なら画面に出すエラーを返す（例外は投げない） */
export async function sendRaidEdit(raidId: number, action: RaidEditAction): Promise<RaidEditResult> {
  const { method, path, body } = toRequest(raidId, action);
  try {
    const response = await fetch(path, {
      method,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      return { ok: false, error: describeEditError(response.status, await readErrorCode(response)) };
    }
    const result = (await response.json()) as { participantRemoved?: unknown };
    return { ok: true, participantRemoved: result.participantRemoved === true };
  } catch {
    return { ok: false, error: describeEditError(0, null) };
  }
}
