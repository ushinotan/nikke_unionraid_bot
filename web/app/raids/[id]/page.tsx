"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { RaidDetailView, RaidReportDto } from "@/lib/api-types";
import {
  Card,
  DifficultyBadge,
  LogoutButton,
  SiteHeader,
  Spinner,
  StateScreen,
  StatusBadge,
  formatDateTime,
  primaryButtonClass,
  secondaryButtonClass,
} from "../../_components/ui";
import { AddMemberDialog } from "../../_components/add-member-dialog";
import { EditErrorMessage, LoginLink } from "../../_components/edit-form";
import { EditMemberDialog, JoinPanel } from "../../_components/participant-editor";
import { compareReportsByTime, isRaidActive, mergeMembers } from "../../_components/raid";
import { canEditMember } from "../../_components/raid-edit";
import { useNow } from "../../_components/use-now";
import { useRaidEditor } from "../../_components/use-raid-editor";

type Params = Promise<{ id: string }>;

type OpenDialog = { kind: "edit"; userId: string } | { kind: "add" };

async function fetchRaidDetail(raidId: string): Promise<RaidDetailView> {
  const response = await fetch(`/api/raids/${raidId}`);
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error("レイドが見つかりませんでした");
    } else if (response.status === 403) {
      throw new Error("このレイドにアクセスする権限がありません");
    } else if (response.status === 400) {
      throw new Error("無効なレイドIDです");
    }
    throw new Error("レイド詳細の取得に失敗しました");
  }
  return (await response.json()) as RaidDetailView;
}

export default function RaidDetailPage({ params }: { params: Params }) {
  const [raidId, setRaidId] = useState<string>("");
  const [data, setData] = useState<RaidDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const now = useNow();
  const refresh = useCallback(async () => {
    const latest = await fetchRaidDetail(raidId);
    setData(latest);
    return latest;
  }, [raidId]);
  const editor = useRaidEditor(data?.raid.id ?? null, refresh);

  useEffect(() => {
    params.then((p) => {
      setRaidId(p.id);
    });
  }, [params]);

  useEffect(() => {
    if (!raidId) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const json = await fetchRaidDetail(raidId);

        if (!cancelled) {
          setData(json);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "予期しないエラーが発生しました"
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [raidId]);

  const header = <SiteHeader right={<LogoutButton />} />;

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        {header}
        <Spinner />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col">
        {header}
        <StateScreen
          tone="error"
          title="エラー"
          action={
            <Link href="/raids" className={primaryButtonClass}>
              一覧に戻る
            </Link>
          }
        >
          {error || "レイドが見つかりませんでした"}
        </StateScreen>
      </div>
    );
  }

  const { raid, viewer } = data;
  const active = isRaidActive(raid, now);
  const reports = [...(data.reports ?? [])].sort(compareReportsByTime);
  const members = mergeMembers(data.participants, reports);
  const participantIds = new Set(data.participants.map((p) => p.userId));
  const canEdit = (userId: string) => canEditMember(viewer, raid, userId);
  const canEditAny = members.some((m) => canEdit(m.userId));
  const canJoin = canEdit(viewer.userId) && !participantIds.has(viewer.userId);
  // 再取得で居なくなった人・操作できなくなった人のダイアログは閉じる
  const editingMember =
    dialog?.kind === "edit"
      ? members.find((m) => m.userId === dialog.userId && canEdit(m.userId))
      : undefined;
  const isAdding = dialog?.kind === "add" && viewer.isPrivileged;
  // 選択も解除する（残すと、同じ人が一覧に戻ったときに勝手に開く）
  if (dialog && !editingMember && !isAdding) setDialog(null);
  const openDialog = (next: OpenDialog) => {
    editor.clearMessages();
    setDialog(next);
  };
  const closeDialog = () => {
    editor.clearMessages();
    setDialog(null);
  };
  const hardCount = reports.filter((r) => r.difficulty === "hard").length;
  const threeTCount = reports.filter((r) => r.threeT === 1).length;

  return (
    <div className="min-h-screen flex flex-col">
      {header}

      <div className="brand-hero border-b border-line">
        <div className="max-w-6xl mx-auto px-4 py-6">
          <Link
            href="/raids"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-sub hover:text-primary transition-colors mb-3"
          >
            ← レイド一覧
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-ink">{raid.raidName}</h1>
            <StatusBadge active={active} />
          </div>
          <p className="mt-1 text-sm text-ink-sub">
            {raid.guildName || raid.guildId}
            <span className="mx-2 text-ink-mute">|</span>
            <span className="tabular">
              {formatDateTime(raid.startTime)} 〜 {formatDateTime(raid.endTime)}
            </span>
          </p>

          <dl className="mt-5 grid grid-cols-3 gap-px bg-line rounded-md overflow-hidden border border-line">
            <Stat label="順位">
              {raid.ranking !== null ? (
                <span className={raid.ranking <= 3 ? "text-gold-ink" : "text-primary"}>
                  {raid.ranking}
                  <span className="text-sm ml-0.5">位</span>
                </span>
              ) : (
                <span className="text-ink-mute">-</span>
              )}
            </Stat>
            <Stat label="パーセンテージ">
              {raid.percentage !== null ? (
                <>
                  {raid.percentage.toFixed(2)}
                  <span className="text-sm ml-0.5">%</span>
                </>
              ) : (
                <span className="text-ink-mute">-</span>
              )}
            </Stat>
            <Stat label="参加者">
              {members.length}
              <span className="text-sm ml-0.5">人</span>
            </Stat>
          </dl>
        </div>
      </div>

      <main className="max-w-6xl w-full mx-auto px-4 py-6 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <div className="grid gap-4 min-w-0">
          {!editingMember && !isAdding ? <EditErrorMessage error={editor.error} /> : null}
          {!editingMember && !isAdding && editor.notice ? (
            <p role="status" className="px-3 py-2 rounded bg-success-soft text-success-ink text-sm">
              {editor.notice}
            </p>
          ) : null}
          {canJoin ? (
            <Card title="このレイドに参加">
              <JoinPanel
                userId={viewer.userId}
                member={members.find((m) => m.userId === viewer.userId) ?? null}
                editor={editor}
              />
            </Card>
          ) : null}
          <Card title="参加者" aside={`${members.length}人`}>
            {viewer.isPrivileged ? (
              <div className="flex justify-end px-4 py-2 border-b border-line-soft">
                <button type="button" className={secondaryButtonClass} onClick={() => openDialog({ kind: "add" })}>
                  メンバーを追加
                </button>
              </div>
            ) : viewer.isPermissionStale ? (
              <p className="px-4 py-2 border-b border-line-soft text-xs text-ink-sub">
                サーバー管理者の方は、ログインし直すと全員分を編集できます。 <LoginLink />
              </p>
            ) : null}
            {members.length === 0 ? (
              <p className="py-12 text-center text-sm text-ink-mute">参加者がいません</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-sub text-ink-mute">
                    <tr className="text-left text-xs">
                      <th className="hidden sm:table-cell pl-4 pr-2 py-2.5 font-medium w-10 text-center">#</th>
                      <th className="pl-4 pr-2 sm:px-3 py-2.5 font-medium">ユーザー</th>
                      <th className="hidden sm:table-cell px-3 py-2.5 font-medium text-right">スコア</th>
                      <th className="px-2 sm:px-3 py-2.5 font-medium text-center">NORMAL</th>
                      <th className="px-2 sm:px-3 py-2.5 font-medium text-center">HARD</th>
                      {canEditAny ? (
                        <th className="pl-2 pr-4 py-2.5 font-medium">
                          <span className="sr-only">操作</span>
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {members.map((member, index) => (
                      <tr key={member.userId} className="hover:bg-surface-sub transition-colors">
                        <td className="hidden sm:table-cell pl-4 pr-2 py-2.5 text-center text-xs font-bold text-ink-mute tabular">
                          {index + 1}
                        </td>
                        <td className="pl-4 pr-2 sm:px-3 py-2.5 font-medium text-ink wrap-anywhere">
                          {member.username}
                          {/* 狭い画面では列を減らし、スコアを名前の下に出す */}
                          <span className="block sm:hidden text-xs font-normal text-ink-mute tabular">
                            スコア {formatScore(member.score)}
                          </span>
                        </td>
                        <td className="hidden sm:table-cell px-3 py-2.5 text-right tabular">
                          {formatScore(member.score)}
                        </td>
                        <td className="px-2 sm:px-3 py-2.5 text-center">
                          <ProgressCell report={member.normal} difficulty="normal" />
                        </td>
                        <td className="px-2 sm:px-3 py-2.5 text-center">
                          <ProgressCell report={member.hard} difficulty="hard" />
                        </td>
                        {canEditAny ? (
                          <td className="pl-2 pr-4 py-2.5 text-right">
                            {canEdit(member.userId) ? (
                              <button
                                type="button"
                                className="h-8 px-3 rounded border border-line bg-surface text-ink-sub text-xs font-medium whitespace-nowrap hover:bg-surface-sub hover:text-ink transition-colors"
                                aria-label={`${member.username} を編集`}
                                onClick={() => openDialog({ kind: "edit", userId: member.userId })}
                              >
                                編集
                              </button>
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <Card
          title="難易度レポート"
          aside={
            reports.length > 0 ? (
              <span className="tabular">
                <span className="text-hard-ink font-bold">HARD {hardCount}</span>
                <span className="mx-1.5">/</span>
                <span className="text-normal-ink font-bold">NORMAL {reports.length - hardCount}</span>
                <span className="mx-1.5">/</span>
                <span className="text-success-ink font-bold">3T {threeTCount}</span>
              </span>
            ) : undefined
          }
        >
          {reports.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-mute">レポートがありません</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {reports.map((report) => (
                <li
                  key={report.id}
                  className={`relative flex items-center gap-3 pl-5 pr-4 py-2.5 ${
                    report.difficulty === "hard" ? "bg-hard-soft/60" : "bg-normal-soft/50"
                  }`}
                >
                  <span
                    className={`absolute left-0 top-0 bottom-0 w-1 ${
                      report.difficulty === "hard" ? "bg-hard" : "bg-normal"
                    }`}
                    aria-hidden
                  />
                  <DifficultyBadge difficulty={report.difficulty} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-ink truncate">{report.username}</div>
                    <div className="text-xs text-ink-mute tabular">
                      {report.reportedAt ? formatDateTime(report.reportedAt) : "-"}
                    </div>
                  </div>
                  {report.threeT === 1 ? (
                    <span className="inline-flex items-center px-2 h-6 rounded text-xs font-bold bg-success-soft text-success-ink">
                      3T
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </main>

      {editingMember ? (
        <EditMemberDialog key={editingMember.userId} member={editingMember} editor={editor} onClose={closeDialog} />
      ) : null}
      {isAdding ? (
        <AddMemberDialog
          guildId={raid.guildId}
          participantIds={participantIds}
          editor={editor}
          onClose={closeDialog}
        />
      ) : null}
    </div>
  );
}

function formatScore(score: number | null): string {
  return score === null ? "-" : score.toLocaleString("ja-JP");
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="text-xs text-ink-mute">{label}</dt>
      <dd className="mt-0.5 text-2xl font-bold text-ink tabular">{children}</dd>
    </div>
  );
}

function ProgressCell({
  report,
  difficulty,
}: {
  report: RaidReportDto | null;
  difficulty: "normal" | "hard";
}) {
  if (!report) {
    return <span className="text-ink-mute">-</span>;
  }
  const tone =
    difficulty === "hard" ? "bg-hard-soft text-hard-ink" : "bg-normal-soft text-normal-ink";
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 h-6 rounded text-xs font-bold ${tone}`}
      title={report.reportedAt ? formatDateTime(report.reportedAt) : undefined}
    >
      <span aria-hidden>✓</span>
      <span className="sr-only">報告済み、</span>
      {report.threeT === 1 ? <span>3T</span> : null}
    </span>
  );
}
