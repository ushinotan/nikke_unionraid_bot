import { NextResponse } from "next/server";
import type { ThreeTurnReportResponse } from "@/lib/api-types";
import { fetchFromBackend, handleBackendError } from "@/lib/backend-client";
import { requireRaidEditPermission } from "@/lib/raid-authorization";
import { parseDifficulty, parseRegistrant, readRaidWriteBody } from "@/lib/raid-write";
import { getSession } from "@/lib/session";

/** 3T 報告（未参加なら自動で参加登録される）。ボディは { difficulty, userId?, username? }（userId を省略すると本人） */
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
  const difficulty = parseDifficulty(body?.difficulty);
  if (!difficulty.ok) return difficulty.response;

  try {
    const result = await fetchFromBackend<ThreeTurnReportResponse>(
      `/api/raids/${auth.raid.id}/reports`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...registrant.value, difficulty: difficulty.value }),
      }
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleBackendError(error);
  }
}
