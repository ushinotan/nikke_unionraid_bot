import { NextResponse } from "next/server";
import type { ParticipantDto, ParticipationCancelResponse } from "@/lib/api-types";
import { fetchFromBackend, handleBackendError } from "@/lib/backend-client";
import { requireRaidEditPermission } from "@/lib/raid-authorization";
import { parseScore, readRaidWriteBody, rejectInvalidUserId } from "@/lib/raid-write";
import { getSession } from "@/lib/session";

// 参加者の行は (raidId, userId) で決まるため、パスの userId がそのまま書き込むレコードの持ち主になる
type Props = { params: Promise<{ raidId: string; userId: string }> };

/** スコア更新。ボディは { score } */
export async function PATCH(request: Request, props: Props) {
  const { raidId, userId } = await props.params;
  const session = await getSession();
  const { body } = await readRaidWriteBody(request, session);

  const auth = await requireRaidEditPermission(session, raidId, { kind: "participant", targetUserId: userId });
  if (!auth.ok) return auth.response;

  const invalidUserId = rejectInvalidUserId(userId);
  if (invalidUserId) return invalidUserId;
  const score = parseScore(body);
  if (!score.ok) return score.response;

  try {
    const participant = await fetchFromBackend<ParticipantDto>(
      `/api/raids/${auth.raid.id}/participants/${userId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score: score.value }),
      }
    );
    return NextResponse.json(participant);
  } catch (error) {
    return handleBackendError(error);
  }
}

/** 参加取り消し（3T 報告もすべて削除される） */
export async function DELETE(_request: Request, props: Props) {
  const { raidId, userId } = await props.params;
  const session = await getSession();

  const auth = await requireRaidEditPermission(session, raidId, { kind: "participant", targetUserId: userId });
  if (!auth.ok) return auth.response;

  const invalidUserId = rejectInvalidUserId(userId);
  if (invalidUserId) return invalidUserId;

  try {
    const result = await fetchFromBackend<ParticipationCancelResponse>(
      `/api/raids/${auth.raid.id}/participants/${userId}`,
      { method: "DELETE" }
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleBackendError(error);
  }
}
