import { raidDetails } from "./mock-data";

// 参加者・3T 報告の書き込み API のモック。自動参加・自動削除など、画面に影響する連動だけを本物に合わせる。

type WriteBody = { userId?: string; username?: string; score?: number; difficulty?: "normal" | "hard" };
type MockResult = { status: number; body: unknown };

let nextId = 100_000;
const notFound: MockResult = { status: 404, body: { error: "NOT_FOUND", message: "not found" } };

export function handleRaidWrite(method: string, path: string, body: WriteBody): MockResult {
  const match = path.match(/^\/api\/raids\/(\d+)\/(participants|reports)(?:\/(\d+))?(?:\/(normal|hard))?$/);
  const detail = match && raidDetails[match[1]];
  if (!match || !detail) return notFound;
  const [, , resource, userId, difficulty] = match;
  const now = new Date().toISOString();
  const findParticipant = (id: string) => detail.participants.find((p) => p.userId === id);
  const join = (id: string, username: string, score: number) => {
    const participant = { id: nextId++, userId: id, username, score, joinedAt: now };
    detail.participants.push(participant);
    return participant;
  };

  switch (`${method} ${resource}`) {
    case "POST participants":
      if (findParticipant(body.userId!)) return { status: 409, body: { error: "CONFLICT", message: "exists" } };
      return { status: 201, body: join(body.userId!, body.username!, body.score!) };
    case "PATCH participants": {
      const participant = findParticipant(userId);
      if (!participant) return notFound;
      participant.score = body.score!;
      return { status: 200, body: participant };
    }
    case "DELETE participants": {
      const before = detail.reports.length;
      const participantRemoved = !!findParticipant(userId);
      detail.participants = detail.participants.filter((p) => p.userId !== userId);
      detail.reports = detail.reports.filter((r) => r.userId !== userId);
      return { status: 200, body: { participantRemoved, removedReportCount: before - detail.reports.length } };
    }
    case "POST reports": {
      const participantRegistered = !findParticipant(body.userId!);
      if (participantRegistered) join(body.userId!, body.username!, 0);
      detail.reports.push({
        id: nextId++,
        userId: body.userId!,
        username: body.username!,
        difficulty: body.difficulty!,
        threeT: 1,
        reportedAt: now,
      });
      return { status: 200, body: { alreadyReported: false, participantRegistered } };
    }
    case "DELETE reports": {
      detail.reports = detail.reports.filter((r) => r.userId !== userId || r.difficulty !== difficulty);
      const participantRemoved = !detail.reports.some((r) => r.userId === userId);
      if (participantRemoved) detail.participants = detail.participants.filter((p) => p.userId !== userId);
      return { status: 200, body: { cancelledDifficulties: [difficulty], participantRemoved } };
    }
    default:
      return { status: 405, body: { error: "METHOD_NOT_ALLOWED", message: "unsupported" } };
  }
}
