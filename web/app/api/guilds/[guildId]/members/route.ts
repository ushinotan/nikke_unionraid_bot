import { NextResponse } from "next/server";
import type { GuildMembersResponse } from "@/lib/api-types";
import { fetchFromBackend, handleBackendError, validateSnowflakeId } from "@/lib/backend-client";
import { authorizeGuildPrivilege } from "@/lib/raid-authorization";
import { getSession } from "@/lib/session";

/** bot API の query の上限と同じ */
const MAX_QUERY_LENGTH = 100;

/** bot は未ロードのギルドのメンバーを最大 10 秒待って読み込む（JdaGuildMemberSource）ため、それより長く待つ */
const MEMBERS_TIMEOUT_MS = 12_000;

/** 代理登録で選ぶためのメンバー一覧（特権ユーザーのみ）。?query= で名前の部分一致検索 */
export async function GET(
  request: Request,
  props: { params: Promise<{ guildId: string }> }
) {
  const { guildId } = await props.params;
  const query = new URL(request.url).searchParams.get("query")?.trim() ?? "";

  const validationError =
    validateSnowflakeId(guildId, "guildId") ??
    (query.length > MAX_QUERY_LENGTH ? "query is too long" : null);
  if (validationError) {
    return NextResponse.json({ error: "BAD_REQUEST", message: validationError }, { status: 400 });
  }

  try {
    // bot 側は呼び出し元の権限を確かめないため、必ずここで確かめる
    const denied = authorizeGuildPrivilege(await getSession(), guildId);
    if (denied) return denied;

    const search = query ? `?${new URLSearchParams({ query })}` : "";
    const data = await fetchFromBackend<GuildMembersResponse>(
      `/api/guilds/${guildId}/members${search}`,
      {},
      { timeoutMs: MEMBERS_TIMEOUT_MS }
    );
    return NextResponse.json(data);
  } catch (error) {
    return handleBackendError(error);
  }
}
