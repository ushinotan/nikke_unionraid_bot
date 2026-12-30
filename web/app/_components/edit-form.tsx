"use client";

import { useId, useState, type ReactNode } from "react";
import { MAX_SCORE } from "@/lib/score";
import { parseScoreInput, type RaidEditError } from "./raid-edit";
import { primaryButtonClass } from "./ui";

export const inputClass =
  "h-9 w-full min-w-0 px-3 rounded border border-line bg-surface text-ink text-base disabled:opacity-50";

export function LoginLink() {
  // ログインは外部（Discord）へリダイレクトするため、Link ではなく通常の遷移にする
  return (
    <a href="/api/auth/discord" className="font-bold underline">
      ログインし直す
    </a>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="px-3 py-2 rounded bg-hard-soft text-hard-ink text-sm">
      {children}
    </p>
  );
}

export function EditErrorMessage({ error }: { error: RaidEditError | null }) {
  if (!error) return null;
  return (
    <ErrorMessage>
      {error.message}
      {error.needsLogin ? (
        <>
          {" "}
          <LoginLink />
        </>
      ) : null}
    </ErrorMessage>
  );
}

/**
 * スコアの入力欄と送信ボタン。入力が正しいときだけ onSubmit を呼ぶ。
 * 未編集の間は initialScore の変化に合わせ、編集中の値は送信が成功する（onSubmit が true を返す）まで残す。
 */
export function ScoreForm({
  initialScore,
  submitLabel,
  disabled,
  onSubmit,
}: {
  initialScore: number;
  submitLabel: string;
  disabled: boolean;
  onSubmit: (score: number) => Promise<boolean>;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(initialScore);
  const [invalid, setInvalid] = useState(false);

  return (
    <form
      className="grid gap-2 content-start"
      onSubmit={async (event) => {
        event.preventDefault();
        const score = parseScoreInput(text);
        setInvalid(score === null);
        if (score !== null && (await onSubmit(score))) setDraft(null);
      }}
    >
      <label htmlFor={id} className="text-xs font-medium text-ink-sub">
        スコア
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          className={`${inputClass} tabular`}
          value={text}
          aria-invalid={invalid}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className={`${primaryButtonClass} shrink-0`} disabled={disabled}>
          {submitLabel}
        </button>
      </div>
      {invalid ? (
        <ErrorMessage>スコアは 0 以上の整数（{MAX_SCORE.toLocaleString("ja-JP")} まで）で入力してください。</ErrorMessage>
      ) : null}
    </form>
  );
}
