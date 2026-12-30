import { NextResponse } from "next/server";
import type { ParticipantDto } from "@/lib/api-types";
import { fetchFromBackend, handleBackendError } from "@/lib/backend-client";
import { requireRaidEditPermission } from "@/lib/raid-authorization";
import { parseRegistrant, parseScore, readRaidWriteBody } from "@/lib/raid-write";
import { getSession } from "@/lib/session";

/** 参加登録。ボディは { score, userId?, username? }（userId を省略すると本人） */
export async function POST(
  request: Request,
  props: { params: Promise<{ raidId: string }> }
) {
  const { raidId } = await props.params;
  const session = await getSession();
  const { body, targetUserId } = await readRaidWriteBody(request, session);

  const auth = await requireRaidEditPermission(session, raidId, { kind: "participant", targetUserId });
  if (!auth.ok) return auth.response;

  const registrant = parseRegistrant(body, session);
  if (!registrant.ok) return registrant.response;
  const score = parseScore(body);
  if (!score.ok) return score.response;

  try {
    const participant = await fetchFromBackend<ParticipantDto>(
      `/api/raids/${auth.raid.id}/participants`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...registrant.value, score: score.value }),
      }
    );
    return NextResponse.json(participant, { status: 201 });
  } catch (error) {
    return handleBackendError(error);
  }
}
