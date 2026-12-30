"use client";

import { useCallback, useState } from "react";
import type { RaidDetailView } from "@/lib/api-types";
import { describeEditError, sendRaidEdit, type RaidEditAction, type RaidEditError } from "./raid-edit";

export interface RaidEditor {
  busy: boolean;
  error: RaidEditError | null;
  /** 操作に連動して起きたことの案内（参加者も削除された、など） */
  notice: string | null;
  clearMessages: () => void;
  /** 操作を送り、一覧を再取得する。操作が成功したら true */
  run: (action: RaidEditAction) => Promise<boolean>;
  /**
   * 一覧を再取得し、操作の対象がまだあるか（exists）を確かめる。あれば true。
   * ページは自動更新されないため、画面の内容をもとに確認文を出す前に呼ぶ
   */
  checkLatest: (exists: (latest: RaidDetailView) => boolean) => Promise<boolean>;
}

/** 参加者・3T 報告の操作を 1 件ずつ実行し、終わったら refresh で画面を更新するフック */
export function useRaidEditor(
  raidId: number | null,
  refresh: () => Promise<RaidDetailView>
): RaidEditor {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RaidEditError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clearMessages = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  const run = useCallback(
    async (action: RaidEditAction) => {
      if (raidId === null) return false;
      setBusy(true);
      clearMessages();
      const result = await sendRaidEdit(raidId, action);
      const failure = result.ok ? null : result.error;
      setError(failure);
      if (action.type === "cancelReport" && result.ok && result.participantRemoved) {
        setNotice("3T 報告が 0 件になったため、参加者とスコアも削除されました。");
      }
      if (!failure || failure.isStale) {
        try {
          await refresh();
        } catch {
          // 操作が失敗していたら、その理由のほうを残す
          setError(
            failure ?? {
              message: "変更は保存されましたが、表示を更新できませんでした。ページを再読み込みしてください。",
              needsLogin: false,
              isStale: true,
            }
          );
        }
      }
      setBusy(false);
      return result.ok;
    },
    [raidId, refresh, clearMessages]
  );

  const checkLatest = useCallback(
    async (exists: (latest: RaidDetailView) => boolean) => {
      setBusy(true);
      clearMessages();
      let ok = false;
      try {
        ok = exists(await refresh());
        if (!ok) setError(describeEditError(404, null));
      } catch {
        setError({
          message: "最新の状態を確認できませんでした。ページを再読み込みしてください。",
          needsLogin: false,
          isStale: true,
        });
      }
      setBusy(false);
      return ok;
    },
    [refresh, clearMessages]
  );

  return { busy, error, notice, clearMessages, run, checkLatest };
}
