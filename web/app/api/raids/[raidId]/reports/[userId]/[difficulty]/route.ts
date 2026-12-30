import { NextResponse } from "next/server";
import type { ThreeTurnCancelResponse } from "@/lib/api-types";
import { fetchFromBackend, handleBackendError } from "@/lib/backend-client";
import { requireRaidEditPermission } from "@/lib/raid-authorization";
import { parseDifficulty, rejectInvalidUserId } from "@/lib/raid-write";
import { getSession } from "@/lib/session";

/**
 * 3T 報告の取り消し（報告が 0 件になると参加者も削除される）。
 * 報告は (raidId, userId, difficulty) で決まるため、パスの userId がそのまま書き込むレコードの持ち主になる
 */
export async function DELETE(
  _request: Request,
  props: { params: Promise<{ raidId: string; userId: string; difficulty: string }> }
) {
  const { raidId, userId, difficulty: rawDifficulty } = await props.params;
  const session = await getSession();

  const auth = await requireRaidEditPermission(session, raidId, { kind: "participant", targetUserId: userId });
  if (!auth.ok) return auth.response;

  const invalidUserId = rejectInvalidUserId(userId);
  if (invalidUserId) return invalidUserId;
  const difficulty = parseDifficulty(rawDifficulty);
  if (!difficulty.ok) return difficulty.response;

  try {
    const result = await fetchFromBackend<ThreeTurnCancelResponse>(
      `/api/raids/${auth.raid.id}/reports/${userId}/${difficulty.value}`,
      { method: "DELETE" }
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleBackendError(error);
  }
}
