// E2E の設定・モック・スペックで共有する定数。ここ以外で二重に定義しない。
// 秘密値はすべてテスト専用のダミー。

function readPort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) {
    return fallback;
  }
  const port = Number(raw);
  if (raw.trim() === "" || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} は 1〜65535 の整数で指定してください: "${raw}"`);
  }
  return port;
}

export const E2E_PORT = readPort("E2E_PORT", 3100);
export const E2E_BACKEND_PORT = readPort("E2E_BACKEND_PORT", 18080);

export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_BACKEND_URL = `http://127.0.0.1:${E2E_BACKEND_PORT}`;

export const E2E_SESSION_SECRET = "e2e-session-secret-0123456789abcdef0123";
export const E2E_INTERNAL_API_TOKEN = "e2e-internal-token";
export const E2E_DISCORD_CLIENT_ID = "e2e-dummy-client-id";
export const E2E_DISCORD_CLIENT_SECRET = "e2e-dummy-client-secret";
export const E2E_DISCORD_REDIRECT_URI = `${E2E_BASE_URL}/api/auth/discord/callback`;
export const SESSION_COOKIE_NAME = "nikke_raid_session";

export const GUILD_A = { id: "900000000000000001", name: "E2E ギルド A" };
export const GUILD_B = { id: "900000000000000002", name: "E2E ギルド B" };
export const GUILD_ERROR = { id: "900000000000000003", name: "E2E ギルド エラー" };

export const RAID_A1 = { id: 101, name: "E2E レイド Alpha-1" };
export const RAID_A2 = { id: 102, name: "E2E レイド Alpha-2" };
export const RAID_B1 = { id: 201, name: "E2E レイド Beta-1" };

/**
 * 編集のテスト用レイド（すべてギルド A）。モックは書き込みをレイドごとに保持し、テストは並列に走るため、
 * 書き込むテストは 1 つにつき 1 レイドを専有する（使い回さない）。
 */
export const EDIT_RAIDS = {
  self: { id: 301, name: "E2E 編集 本人", finished: false },
  selfReport: { id: 302, name: "E2E 編集 本人の報告", finished: false },
  privileged: { id: 303, name: "E2E 編集 特権", finished: true },
  addMember: { id: 304, name: "E2E 編集 代理登録", finished: true },
  addMemberRetry: { id: 308, name: "E2E 編集 代理登録の再試行", finished: false },
  mobile: { id: 305, name: "E2E 編集 スマホ", finished: false },
  confirmEsc: { id: 310, name: "E2E 編集 確認の Esc", finished: false },
  rejoin: { id: 311, name: "E2E 編集 再参加", finished: false },
  staleReport: { id: 312, name: "E2E 編集 古い報告", finished: false },
  staleCancelled: { id: 313, name: "E2E 編集 取り消し済みの報告", finished: false },
  staleScore: { id: 314, name: "E2E 編集 古いスコア", finished: false },
  /** 読み取りだけ */
  readOnly: { id: 306, name: "E2E 編集 閲覧", finished: false },
  /** 読み取りだけ（終了済み） */
  finished: { id: 307, name: "E2E 編集 終了済み", finished: true },
} as const;

export const USER_ID = "900000000000000100";
/** セッションの表示名（本人が登録するときに BFF が使う） */
export const USER_NAME = "E2E 本人";

/** 編集のテスト用レイドに最初から参加しているメンバー（NORMAL を 3T 報告済み） */
export const JOINED_MEMBER = { id: "900000000000000101", name: "E2E 参加済みメンバー" };
/** 参加していないメンバー */
export const NEW_MEMBER = { id: "900000000000000102", name: "E2E 未参加メンバー" };
