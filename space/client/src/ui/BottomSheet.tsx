// Bottom sheet, two faces from the mocks:
// - hero (forms: song edit, idea edit, …): a sheet-hero band with the
//   drag handle, a white round × (or a ‹ 戻る text button inside a
//   flow), the centered 16px title, and a primary 保存 pill. The
//   sheet starts 16px (song) or 48px (idea) below the top.
// - plain (event detail, pickers, menus): the page background with a
//   gray handle; the caller renders its own header inside.
// Content scrolls under the fixed header; the bottom padding keeps
// the last field / save column clear of Muse's bottom bar
// (82px + safe-area, N0-3). A sheet that carries its own FAB needs
// the taller clearance (168px + safe-area, N0-4) so the FAB cannot
// cover the last row — pass `fab` to SheetBody there.

import { useEffect, type ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";
import { RoundIconButton } from "./RoundIconButton";

export function BottomSheet({
  title,
  onClose,
  onSave,
  saveLabel = "保存",
  onBack,
  hero = true,
  top = 16,
  zClass = "z-50",
  children,
}: {
  title: string;
  onClose: () => void;
  /** Renders the primary save pill in the hero header. */
  onSave?: () => void;
  saveLabel?: string;
  /** In-flow back: replaces the × with a ‹ 戻る text button. */
  onBack?: () => void;
  hero?: boolean;
  /** Distance from the viewport top to the sheet's top edge (px). */
  top?: number;
  zClass?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 ${zClass} bg-black/30`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[720px] flex-col overflow-hidden rounded-t-[20px] bg-[var(--bg)] shadow-[0_-4px_24px_rgba(0,0,0,.12)]"
        style={{ top }}
        onClick={(e) => e.stopPropagation()}
      >
        {hero ? (
          <div className="shrink-0 bg-[var(--sheet-hero)] px-3 pb-2.5 pt-2">
            <div
              aria-hidden
              className="mx-auto h-[5px] w-9 rounded-full bg-[var(--handle-hero)]"
            />
            <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center">
              <div className="flex items-center justify-start">
                {onBack ? (
                  <button
                    type="button"
                    aria-label="戻る"
                    onClick={onBack}
                    className="flex h-11 shrink-0 items-center gap-0.5 py-2 pl-1 pr-2 text-[15px] font-medium text-[var(--text)]"
                  >
                    <ChevronLeft size={20} aria-hidden className="shrink-0" />
                    戻る
                  </button>
                ) : (
                  <RoundIconButton label="閉じる" onClick={onClose} tone="white">
                    <X size={18} aria-hidden />
                  </RoundIconButton>
                )}
              </div>
              <h2 className="min-w-0 truncate text-center text-base font-bold">
                {title}
              </h2>
              <div className="flex items-center justify-end">
                {onSave ? (
                  <button
                    type="button"
                    onClick={onSave}
                    className="flex min-h-[40px] items-center rounded-full bg-[var(--primary)] px-[18px] text-sm font-semibold text-white"
                  >
                    {saveLabel}
                  </button>
                ) : (
                  <span aria-hidden className="w-11" />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="shrink-0 px-4 pt-2">
            <div
              aria-hidden
              className="mx-auto h-[5px] w-9 rounded-full bg-[var(--handle)]"
            />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Scrollable sheet body with the Muse-bar clearance baked in.
 * `fab` raises the clearance to the N0-4 amount for sheets whose own
 * FAB floats over the body's bottom-right corner. */
export function SheetBody({
  children,
  className = "",
  fab = false,
}: {
  children: ReactNode;
  className?: string;
  fab?: boolean;
}) {
  return (
    <div
      className={`min-h-0 flex-1 overflow-y-auto ${className}`}
      style={{
        paddingBottom: fab
          ? "calc(168px + env(safe-area-inset-bottom, 0px))"
          : "calc(82px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      {children}
    </div>
  );
}
