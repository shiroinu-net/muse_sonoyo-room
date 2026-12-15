// Menu sheet (header round button → シート連携）: everything about the
// linked spreadsheet lives here — open it, re-pull, re-send a pending
// push, unlink. Opened from the header's round menu button on every
// section. The sync status line sits at the top of the sheet.

import { Download, ExternalLink, Send, Unlink } from "lucide-react";
import type { State } from "../lib/types";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import { FIXTURE_MODE } from "../fixture";

export function SyncStatus({ state }: { state: State | undefined }) {
  if (!state) return <span className="text-xs text-[var(--dim)]">…</span>;
  if (!state.linked) return <span className="text-xs text-[var(--dim)]">未連携</span>;
  const s = state.syncStatus;
  const label =
    s === "error"
      ? "同期エラー"
      : s === "idle"
        ? "同期済み"
        : s === "pulling"
          ? "読み込み中…"
          : s === "pushing"
            ? "保存中…"
            : "作成中…";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full bg-[var(--sync-ok)] ${
          s === "idle" || s === "error" ? "" : "animate-pulse"
        }`}
      />
      <span className={s === "error" ? "text-[var(--danger)]" : "text-[var(--dim)]"}>
        {label}
      </span>
    </span>
  );
}

export function MenuSheet({
  state,
  busy,
  pullPending,
  onClose,
  onPull,
  onPushRetry,
  onUnlink,
}: {
  state: State | undefined;
  busy: boolean;
  pullPending: boolean;
  onClose: () => void;
  onPull: () => void;
  onPushRetry: () => void;
  onUnlink: () => void;
}) {
  const rowCls =
    "list-row -mx-4 flex min-h-[52px] w-[calc(100%+2rem)] items-center gap-3 px-4 py-2 text-left text-[15px] disabled:opacity-40";
  const iconCls = "shrink-0 text-[var(--dim)]";
  return (
    <BottomSheet title="メニュー" hero={false} top={120} onClose={onClose}>
      <SheetBody>
        <div className="px-4 pt-3">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-semibold">
              {state?.sheetTitle || "スプレッドシート"}
            </p>
            <SyncStatus state={state} />
          </div>
          <ul className="mt-2">
            {state?.spreadsheetUrl && (
              <li className="border-b border-[var(--border)] last:border-b-0">
                <a
                  href={state.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={rowCls}
                >
                  <ExternalLink size={20} aria-hidden className={iconCls} />
                  シートを開く
                </a>
              </li>
            )}
            <li className="border-b border-[var(--border)] last:border-b-0">
              <button
                type="button"
                disabled={busy || pullPending || FIXTURE_MODE}
                onClick={onPull}
                className={rowCls}
              >
                <Download size={20} aria-hidden className={iconCls} />
                シートから読み込む
              </button>
            </li>
            {state?.pushPending && state.syncStatus !== "pushing" && (
              <li className="border-b border-[var(--border)] last:border-b-0">
                <button type="button" onClick={onPushRetry} className={rowCls}>
                  <Send size={20} aria-hidden className={iconCls} />
                  再送信
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                disabled={FIXTURE_MODE}
                onClick={onUnlink}
                className={`${rowCls} text-[var(--danger)]`}
              >
                <Unlink size={20} aria-hidden className="shrink-0" />
                シート連携を解除する
              </button>
            </li>
          </ul>
        </div>
      </SheetBody>
    </BottomSheet>
  );
}
