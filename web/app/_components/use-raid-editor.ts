"use client";

import { useCallback, useState } from "react";
import { sendRaidEdit, type RaidEditAction, type RaidEditError } from "./raid-edit";

export interface RaidEditor {
  busy: boolean;
  error: RaidEditError | null;
  clearError: () => void;
  /** 操作を送り、一覧を再取得する。操作が成功したら true */
  run: (action: RaidEditAction) => Promise<boolean>;
}

/** 参加者・3T 報告の操作を 1 件ずつ実行し、終わったら refresh で画面を更新するフック */
export function useRaidEditor(raidId: number | null, refresh: () => Promise<void>): RaidEditor {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RaidEditError | null>(null);

  const run = useCallback(
    async (action: RaidEditAction) => {
      if (raidId === null) return false;
      setBusy(true);
      setError(null);
      const failure = await sendRaidEdit(raidId, action);
      setError(failure);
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
      return failure === null;
    },
    [raidId, refresh]
  );

  const clearError = useCallback(() => setError(null), []);
  return { busy, error, clearError, run };
}
