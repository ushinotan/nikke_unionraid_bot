"use client";

import { useEffect, useId, useState } from "react";
import type { GuildMemberDto, GuildMembersResponse } from "@/lib/api-types";
import { Dialog } from "./dialog";
import { EditErrorMessage, ScoreForm, inputClass } from "./edit-form";
import { describeEditError, readErrorCode, type RaidEditError } from "./raid-edit";
import { Spinner, secondaryButtonClass } from "./ui";
import type { RaidEditor } from "./use-raid-editor";

const SEARCH_DELAY_MS = 300;

type SearchState =
  | { status: "loading" }
  | { status: "error"; error: RaidEditError }
  | { status: "done"; page: GuildMembersResponse };

const LOAD_ERROR: RaidEditError = {
  message: "メンバー一覧を取得できませんでした。時間をおいてもう一度お試しください。",
  needsLogin: false,
  isStale: false,
};

async function searchMembers(guildId: string, query: string, signal: AbortSignal): Promise<SearchState> {
  const search = query.trim() ? `?${new URLSearchParams({ query: query.trim() })}` : "";
  try {
    const response = await fetch(`/api/guilds/${guildId}/members${search}`, { signal });
    if (response.ok) return { status: "done", page: (await response.json()) as GuildMembersResponse };
    const isAuthError = response.status === 401 || response.status === 403;
    return {
      status: "error",
      error: isAuthError ? describeEditError(response.status, await readErrorCode(response)) : LOAD_ERROR,
    };
  } catch {
    return { status: "error", error: LOAD_ERROR };
  }
}

/** サーバーのメンバー一覧から選んで代理で参加登録する（特権ユーザー用） */
export function AddMemberDialog({
  guildId,
  participantIds,
  editor,
  onClose,
}: {
  guildId: string;
  participantIds: ReadonlySet<string>;
  editor: RaidEditor;
  onClose: () => void;
}) {
  const id = useId();
  const [search, setSearch] = useState({ query: "", attempt: 0 });
  const [state, setState] = useState<SearchState>({ status: "loading" });
  const [selected, setSelected] = useState<GuildMemberDto | null>(null);
  const [added, setAdded] = useState<GuildMemberDto | null>(null);
  const [addedCount, setAddedCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const next = await searchMembers(guildId, search.query, controller.signal);
      if (!controller.signal.aborted) setState(next);
    }, search.query ? SEARCH_DELAY_MS : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [guildId, search]);

  const startSearch = (query: string) => {
    setState({ status: "loading" });
    setSearch((prev) => ({ query, attempt: prev.attempt + 1 }));
  };

  const register = async (score: number) => {
    if (!selected) return;
    setAdded(null);
    const { userId, displayName } = selected;
    if (await editor.run({ type: "register", userId, username: displayName, score })) {
      setAdded(selected);
      setAddedCount((count) => count + 1);
      setSelected(null);
    }
  };

  return (
    <Dialog title="メンバーを追加" busy={editor.busy} onClose={onClose}>
      <div className="grid gap-2">
        <label htmlFor={`${id}-query`} className="text-xs font-medium text-ink-sub">
          名前で検索
        </label>
        <input
          id={`${id}-query`}
          type="search"
          autoComplete="off"
          maxLength={100}
          className={inputClass}
          value={search.query}
          onChange={(event) => startSearch(event.target.value)}
        />
      </div>

      <div className="h-56 overflow-y-auto rounded border border-line">
        {state.status === "loading" ? (
          <Spinner />
        ) : state.status === "error" ? (
          <div className="p-3 grid gap-3 justify-items-start">
            <EditErrorMessage error={state.error} />
            <button type="button" className={secondaryButtonClass} onClick={() => startSearch(search.query)}>
              再読み込み
            </button>
          </div>
        ) : state.page.members.length === 0 ? (
          <p className="py-12 text-center text-sm text-ink-mute">該当するメンバーがいません</p>
        ) : (
          <fieldset disabled={editor.busy}>
            <legend className="sr-only">登録するメンバー</legend>
            {state.page.members.map((member) => {
              const joined = participantIds.has(member.userId);
              return (
                <label
                  key={member.userId}
                  className={`flex items-center gap-3 px-3 py-2 text-sm border-b border-line-soft ${
                    joined ? "text-ink-mute" : "cursor-pointer hover:bg-surface-sub has-checked:bg-primary-soft"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-member`}
                    className="accent-primary shrink-0"
                    disabled={joined}
                    checked={selected?.userId === member.userId}
                    onChange={() => setSelected(member)}
                  />
                  {/* next/image は使わない方針（next.config.ts） */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={member.avatarUrl}
                    alt=""
                    width={24}
                    height={24}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full bg-surface-sub shrink-0"
                  />
                  <span className="min-w-0 flex-1 truncate">{member.displayName}</span>
                  {joined ? <span className="text-xs shrink-0">参加済み</span> : null}
                </label>
              );
            })}
          </fieldset>
        )}
      </div>
      {state.status === "done" && state.page.truncated ? (
        <p className="text-xs text-ink-mute">一部のメンバーだけを表示しています。名前で検索して絞り込んでください。</p>
      ) : null}

      <p className="text-sm text-ink-sub break-words">選択中: {selected?.displayName ?? "なし"}</p>
      <ScoreForm
        // 登録が成功したときだけ入力欄を初期値へ戻す（失敗したら入力を残す）
        key={addedCount}
        initialScore={0}
        submitLabel="登録する"
        disabled={editor.busy || !selected}
        onSubmit={(score) => void register(score)}
      />
      <p role="status" className="text-sm text-success-ink break-words empty:hidden">
        {added ? `${added.displayName} を登録しました` : null}
      </p>
      <EditErrorMessage error={editor.error} />

      <div className="flex justify-end">
        <button type="button" className={secondaryButtonClass} disabled={editor.busy} onClick={onClose}>
          閉じる
        </button>
      </div>
    </Dialog>
  );
}
