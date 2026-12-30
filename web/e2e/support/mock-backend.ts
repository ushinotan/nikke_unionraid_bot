// bot (Kotlin) API のモックサーバー。
// 参加者・3T 報告の書き込みだけをメモリに保持する（起動し直すと消える）。それ以外の応答はパスだけで決まる。
// 実行: node --import tsx e2e/support/mock-backend.ts
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import {
  E2E_BACKEND_PORT,
  E2E_INTERNAL_API_TOKEN,
  GUILD_ERROR,
} from "./constants";
import { guildMembers, guildsResponse, raidDetails, raidsByGuild } from "./mock-data";
import { handleRaidWrite } from "./mock-raid-writes";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://mock");
  const path = url.pathname;

  if (path === "/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }

  if (path.startsWith("/api/")) {
    if (req.headers["x-internal-api-token"] !== E2E_INTERNAL_API_TOKEN) {
      sendJson(res, 401, { error: "UNAUTHORIZED", message: "invalid internal token" });
      return;
    }

    if (req.method !== "GET") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const { status, body } = handleRaidWrite(req.method ?? "", path, raw ? JSON.parse(raw) : {});
      sendJson(res, status, body);
      return;
    }

    if (path === "/api/guilds") {
      sendJson(res, 200, guildsResponse);
      return;
    }

    const guildRaids = path.match(/^\/api\/guilds\/(\d+)\/raids$/);
    if (guildRaids) {
      const guildId = guildRaids[1];
      if (guildId === GUILD_ERROR.id) {
        sendJson(res, 500, { error: "INTERNAL_ERROR", message: "mock failure" });
        return;
      }
      const raids = raidsByGuild[guildId];
      if (raids) {
        sendJson(res, 200, raids);
        return;
      }
    }

    const members = path.match(/^\/api\/guilds\/(\d+)\/members$/);
    if (members && guildMembers[members[1]]) {
      const page = guildMembers[members[1]];
      const query = url.searchParams.get("query") ?? "";
      sendJson(res, 200, { ...page, members: page.members.filter((m) => m.displayName.includes(query)) });
      return;
    }

    const raidDetail = path.match(/^\/api\/raids\/(\d+)$/);
    if (raidDetail && raidDetails[raidDetail[1]]) {
      sendJson(res, 200, raidDetails[raidDetail[1]]);
      return;
    }
  }

  sendJson(res, 404, { error: "NOT_FOUND", message: "not found" });
});

server.on("error", (error) => {
  console.error(
    `モックサーバーを ${E2E_BACKEND_PORT} 番ポートで起動できません（使用中なら E2E_BACKEND_PORT を変えてください）: ${error.message}`
  );
  process.exit(1);
});

server.listen(E2E_BACKEND_PORT, "127.0.0.1");

function shutdown(): void {
  server.close(() => process.exit(0));
  server.closeAllConnections();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
