"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { dangerButtonClass, secondaryButtonClass } from "./ui";

/** 表示している間だけマウントして使うモーダル。busy の間は Esc で閉じない */
export function Dialog({
  title,
  busy = false,
  onClose,
  children,
}: {
  title: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] rounded-md border border-line bg-surface text-ink backdrop:bg-ink/50"
      onCancel={(event) => {
        // React の onCancel は、ネイティブの cancel と違い、中に重ねた確認ダイアログの分も届く
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClose={() => {
        // Esc の連打など、ブラウザーが直接閉じたときに state をそろえる。
        // Strict Mode の再マウントでは、close イベントが届く時点で開き直しているので何もしない
        if (!ref.current?.open) onClose();
      }}
    >
      <div className="brand-stripe h-1" />
      <div className="p-4 grid gap-4">
        <h2 id={titleId} className="text-base font-bold break-words">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  title,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog title={title} busy={busy} onClose={onCancel}>
      <div className="text-sm text-ink-sub">{children}</div>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} disabled={busy} onClick={onCancel}>
          やめる
        </button>
        <button type="button" className={dangerButtonClass} disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
