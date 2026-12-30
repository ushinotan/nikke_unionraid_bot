import { NextResponse } from "next/server";
import { validateSnowflakeId } from "@/lib/backend-client";
import { reauthRequired } from "@/lib/raid-authorization";
import { isValidScore, MAX_SCORE } from "@/lib/score";
import type { SessionData } from "@/lib/session";

// 参加者・3T 報告の書き込みルートで使う、入力の読み取りと検証。バックエンドは呼ばない。

export type Difficulty = "normal" | "hard";

type Parsed<T> = { ok: true; value: T } | { ok: false; response: NextResponse };

function badRequest(message: string): { ok: false; response: NextResponse } {
  return {
    ok: false,
    response: NextResponse.json({ error: "BAD_REQUEST", message }, { status: 400 }),
  };
}

/**
 * 登録系（POST）のボディと、操作対象のユーザー ID を読む。
 * 権限チェックの前に呼ぶため、ここではエラーを返さない（未ログイン・権限なしの応答を優先する）。
 * - ボディが JSON オブジェクトでなければ body は null
 * - userId を省略すると本人が対象
 * - userId が文字列でなければ誰でもない扱い（空文字）にする。形式は権限チェックの後に parseRegistrant で検証する
 */
export async function readRaidWriteBody(
  request: Request,
  session: Pick<SessionData, "userId">
): Promise<{ body: Record<string, unknown> | null; targetUserId: string }> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    json = null;
  }
  const body =
    typeof json === "object" && json !== null && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : null;
  const requested = body?.userId === undefined ? session.userId : body.userId;
  return { body, targetUserId: typeof requested === "string" ? requested : "" };
}

/**
 * bot に送る userId と username を決める。
 * - 本人: ログイン時に Discord から取得した表示名を使う（ボディの username は無視する）
 * - 代理登録: ボディの username を使う（権限チェックで特権ユーザーだけがここに来る）
 */
export function parseRegistrant(
  body: Record<string, unknown> | null,
  session: Pick<SessionData, "userId" | "displayName">
): Parsed<{ userId: string; username: string }> {
  if (!body) return badRequest("Request body must be a JSON object");

  const userId = body.userId === undefined ? session.userId : body.userId;
  if (typeof userId !== "string") return badRequest("userId must be a string");
  const idError = validateSnowflakeId(userId, "userId");
  if (idError) return badRequest(idError);

  if (userId === session.userId) {
    if (!session.displayName) {
      return {
        ok: false,
        response: reauthRequired("Display name is missing in the session. Please log in again"),
      };
    }
    return { ok: true, value: { userId, username: session.displayName } };
  }

  const { username } = body;
  if (typeof username !== "string" || !username.trim()) {
    return badRequest("username is required");
  }
  return { ok: true, value: { userId, username } };
}

export function parseScore(body: Record<string, unknown> | null): Parsed<number> {
  const score = body?.score;
  return isValidScore(score)
    ? { ok: true, value: score }
    : badRequest(`score must be an integer between 0 and ${MAX_SCORE}`);
}

export function parseDifficulty(value: unknown): Parsed<Difficulty> {
  return value === "normal" || value === "hard"
    ? { ok: true, value }
    : badRequest("difficulty must be 'normal' or 'hard'");
}

/** パスの userId を検証する。不正ならそのまま返せる 400 を返す */
export function rejectInvalidUserId(userId: string): NextResponse | null {
  const error = validateSnowflakeId(userId, "userId");
  return error ? badRequest(error).response : null;
}
