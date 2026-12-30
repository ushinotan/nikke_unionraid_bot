// Next.js の内部ストレージは、読み込み時に globalThis.AsyncLocalStorage が無いと使えない。
// route を import する前に用意する必要があるため、テストではこのファイルを最初に import すること
import "next/dist/server/node-environment-baseline";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { RequestCookies } from "next/dist/server/web/spec-extension/cookies";
import { sealData } from "iron-session";
import type { SessionData } from "../../lib/session";

export const SESSION_SECRET = "complex_password_at_least_32_characters_long";
const COOKIE_NAME = "nikke_raid_session";
const BASE = "http://localhost:3000";

type RouteHandler<P> = (request: Request, props: { params: Promise<P> }) => Promise<Response>;

type RouteCall<P> = {
  /** 暗号化した Cookie にして渡すセッション。省略すると未ログイン */
  session?: SessionData;
  params: P;
  method?: string;
  path?: string;
  /** JSON にして送るボディ */
  body?: unknown;
  /** そのまま送るボディ（壊れた JSON の確認用） */
  rawBody?: string;
};

/**
 * route handler を、本物のセッション Cookie が付いたリクエストとして呼ぶ。
 * cookies() はリクエストスコープの外では例外になるため、Next.js の内部ストレージで最小限のスコープを作る。
 * 呼び出し側で process.env.SESSION_SECRET に SESSION_SECRET を入れておくこと。
 */
export async function callRoute<P>(
  handler: RouteHandler<P>,
  { session, params, method = "GET", path = "/", body, rawBody }: RouteCall<P>
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = new Headers();
  if (session) {
    headers.set("cookie", `${COOKIE_NAME}=${await sealData(session, { password: SESSION_SECRET })}`);
  }
  const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
  if (payload !== undefined) headers.set("content-type", "application/json");
  const request = new Request(new URL(path, BASE), { method, headers, body: payload });

  const cookies = new RequestCookies(headers);
  const workStore = { route: path } as never;
  const unitStore = { type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never;
  const response = await workAsyncStorage.run(workStore, () =>
    workUnitAsyncStorage.run(unitStore, () => handler(request, { params: Promise.resolve(params) }))
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** ペルソナの loggedInAt は固定時刻なので、実際の時計で動く route handler に渡すときは現在時刻にする */
export function loggedInNow(session: SessionData, displayName: string | undefined = "セッションの名前"): SessionData {
  return { ...session, displayName, loggedInAt: Date.now() };
}
