// Centered confirmation dialog (destructive actions: deletes,
// unlink). やめる is a quiet surface-warm pill; the confirm action is
// a filled danger pill. Esc / backdrop tap cancels.

import { useEffect } from "react";

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-5"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[440px] rounded-[14px] bg-white p-5 shadow-[0_4px_24px_rgba(0,0,0,.12)]"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-bold leading-snug">{title}</p>
        {body && (
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">{body}</p>
        )}
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-11 min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--surface-warm)] px-5 py-2.5 text-sm font-medium leading-[22px]"
          >
            <span className="block leading-[22px]">やめる</span>
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex h-11 min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--danger)] px-5 py-2.5 text-sm font-bold leading-[22px] text-white"
          >
            <span className="block leading-[22px]">{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
