"use client";

import { useState } from "react";
import { ConfirmDialog, Dialog } from "./dialog";
import { EditErrorMessage, ScoreForm } from "./edit-form";
import type { RaidMember } from "./raid";
import { cancelReportWarning, isThreeTurnReported, type Difficulty } from "./raid-edit";
import { DifficultyBadge, dangerButtonClass, secondaryButtonClass } from "./ui";
import type { RaidEditor } from "./use-raid-editor";

const DIFFICULTIES: Difficulty[] = ["normal", "hard"];

/** まだ参加していない本人用の、参加登録と 3T 報告 */
export function JoinPanel({
  userId,
  member,
  editor,
}: {
  userId: string;
  /** 参加者ではないが過去の報告がある場合の行 */
  member: RaidMember | null;
  editor: RaidEditor;
}) {
  return (
    <div className="p-4 grid gap-4 sm:grid-cols-2">
      <ScoreForm
        initialScore={0}
        submitLabel="参加する"
        disabled={editor.busy}
        onSubmit={(score) => editor.run({ type: "register", userId, score })}
      />
      <div className="grid gap-2 content-start">
        <p className="text-xs font-medium text-ink-sub">3T 報告（自動で参加登録されます）</p>
        <div className="flex flex-wrap gap-2">
          {DIFFICULTIES.filter((d) => !isThreeTurnReported(member, d)).map((difficulty) => (
            <button
              key={difficulty}
              type="button"
              className={secondaryButtonClass}
              disabled={editor.busy}
              onClick={() => void editor.run({ type: "report", userId, difficulty })}
            >
              {difficulty.toUpperCase()} を 3T 報告
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

type Confirmation = { kind: "participation" } | { kind: "report"; difficulty: Difficulty };

/** 1 人分のスコア編集・3T 報告・参加取り消し */
export function EditMemberDialog({
  member,
  editor,
  onClose,
}: {
  member: RaidMember;
  editor: RaidEditor;
  onClose: () => void;
}) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [saved, setSaved] = useState(false);
  const { userId, username } = member;

  const run: RaidEditor["run"] = async (action) => {
    setSaved(false);
    return editor.run(action);
  };

  // 確認文は残りの報告で変わるため、Discord などでの変更を取り込んでから出す
  const startCancelReport = async (difficulty: Difficulty) => {
    setSaved(false);
    const reported = await editor.checkLatest((latest) =>
      latest.reports.some((r) => r.userId === userId && r.difficulty === difficulty && r.threeT === 1)
    );
    if (reported) setConfirmation({ kind: "report", difficulty });
  };

  const confirm = async () => {
    if (!confirmation) return;
    await run(
      confirmation.kind === "participation"
        ? { type: "cancelParticipation", userId }
        : { type: "cancelReport", userId, difficulty: confirmation.difficulty }
    );
    setConfirmation(null);
  };

  return (
    <Dialog title={username} busy={editor.busy} onClose={onClose}>
      <ScoreForm
        initialScore={member.score ?? 0}
        submitLabel={member.score === null ? "参加登録" : "保存"}
        disabled={editor.busy}
        onSubmit={async (score) => {
          const ok = await run(
            member.score === null
              ? { type: "register", userId, username, score }
              : { type: "updateScore", userId, score }
          );
          setSaved(ok);
          return ok;
        }}
      />
      <p role="status" className="text-sm text-success-ink empty:hidden">
        {saved ? "保存しました" : null}
      </p>
      <EditErrorMessage error={editor.error} />

      <ul className="grid gap-2 border-t border-line-soft pt-4">
        {DIFFICULTIES.map((difficulty) => {
          const label = difficulty.toUpperCase();
          const reported = isThreeTurnReported(member, difficulty);
          return (
            <li key={difficulty} className="flex items-center justify-between gap-3">
              <DifficultyBadge difficulty={difficulty} />
              <button
                type="button"
                className={reported ? dangerButtonClass : secondaryButtonClass}
                disabled={editor.busy}
                onClick={() =>
                  reported
                    ? void startCancelReport(difficulty)
                    : void run({ type: "report", userId, username, difficulty })
                }
              >
                {reported ? `${label} の報告を取り消す` : `${label} を 3T 報告`}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap justify-between gap-2 border-t border-line-soft pt-4">
        <button
          type="button"
          className={dangerButtonClass}
          disabled={editor.busy}
          onClick={() => setConfirmation({ kind: "participation" })}
        >
          参加を取り消す
        </button>
        <button type="button" className={secondaryButtonClass} disabled={editor.busy} onClick={onClose}>
          閉じる
        </button>
      </div>

      {confirmation ? (
        <ConfirmDialog
          title={
            confirmation.kind === "participation"
              ? "参加を取り消しますか？"
              : `${confirmation.difficulty.toUpperCase()} の 3T 報告を取り消しますか？`
          }
          confirmLabel="取り消す"
          busy={editor.busy}
          onConfirm={() => void confirm()}
          onCancel={() => setConfirmation(null)}
        >
          <p className="font-bold text-ink break-words">{username}</p>
          <p className="mt-1">
            {confirmation.kind === "participation"
              ? "スコアと 3T 報告（NORMAL / HARD）もすべて削除されます。"
              : cancelReportWarning(member, confirmation.difficulty)}
          </p>
        </ConfirmDialog>
      ) : null}
    </Dialog>
  );
}
