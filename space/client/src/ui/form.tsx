// Form primitives shared by every editor sheet. Input styling is the
// DESIGN.md form spec: 48px tall, 1px --input-border border, 8px
// radius, 16px text (16px also stops iOS Safari's focus zoom).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

export const inputCls =
  "h-12 w-full rounded-lg border border-[var(--input-border)] bg-white px-3 text-base text-[var(--text)] outline-none focus:border-[var(--primary)] disabled:opacity-50";

/** Focus rings: green for start, blue for open/door, red for end. */
export function timeColorCls(kind: "start" | "door" | "end"): string {
  const base = "h-12 w-full rounded-lg border bg-white px-3 text-base text-[var(--text)] outline-none disabled:opacity-50";
  if (kind === "start") return `${base} border-[#3f9d63]`;
  if (kind === "door") return `${base} border-[#3a6fd8]`;
  return `${base} border-[#d86a5a]`;
}

export const selectStyle: React.CSSProperties = {
  appearance: "none",
  WebkitAppearance: "none",
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2373737d' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 12px center",
  backgroundSize: "16px 16px",
  paddingRight: "40px",
};

/** Scroll a field that just gained focus into the middle of the
 * sheet's scroll area, after the on-screen keyboard has settled. */
export function scrollFieldIntoView(el: HTMLElement | null) {
  if (!el) return;
  window.setTimeout(() => {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 260);
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">{label}</span>
      {children}
    </label>
  );
}

/** Number input with a 分 suffix, right-aligned, for row durations.
 * Focusing selects the whole value so typing replaces it. */
export function MinutesInput({
  value,
  onChange,
  ariaLabel,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!focusedRef.current) setText(String(value));
  }, [value]);
  const commit = (t: string) => {
    const n = Number(t);
    onChange(Number.isFinite(n) && n >= 0 ? n : 0);
  };
  return (
    <div className="relative">
      <input
        type="number"
        inputMode="numeric"
        min={0}
        aria-label={ariaLabel}
        value={text}
        disabled={disabled}
        onFocus={(e) => {
          focusedRef.current = true;
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          commit(e.target.value);
        }}
        onBlur={() => {
          focusedRef.current = false;
          setText(String(value));
        }}
        className={`${inputCls} pr-7 text-right`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--dim)]"
      >
        分
      </span>
    </div>
  );
}

/** Number input with a ¥ suffix (mirrors the song minutes input). */
export function YenInput({
  value,
  onChange,
  ariaLabel,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value > 0 ? String(value) : "");
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!focusedRef.current) setText(value > 0 ? String(value) : "");
  }, [value]);
  const commit = (t: string) => {
    const n = Number(t);
    onChange(Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);
  };
  return (
    <div className="relative">
      <input
        type="number"
        inputMode="numeric"
        min={0}
        aria-label={ariaLabel}
        value={text}
        disabled={disabled}
        placeholder="0"
        onFocus={(e) => {
          focusedRef.current = true;
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          commit(e.target.value);
        }}
        onBlur={() => {
          focusedRef.current = false;
          setText(value > 0 ? String(value) : "");
        }}
        className={`${inputCls} pr-7 text-right`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--dim)]"
      >
        ¥
      </span>
    </div>
  );
}

/** Textarea that grows with its content: initial height follows the
 * mock's per-field heights, then it follows the input up to a cap. */
export function AutoTextarea({
  value,
  onChange,
  placeholder,
  ariaLabel,
  initialRows = 4,
  minHeightPx,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  initialRows?: number;
  minHeightPx?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const next = Math.min(el.scrollHeight, 360);
    el.style.height = `${Math.max(next, minHeightPx ?? 0)}px`;
  }, [value, minHeightPx]);
  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={initialRows}
      onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
      className="w-full resize-none overflow-hidden rounded-lg border border-[var(--input-border)] bg-white px-3 py-3 text-base leading-relaxed text-[var(--text)] outline-none focus:border-[var(--primary)]"
      style={minHeightPx ? { minHeight: minHeightPx } : undefined}
    />
  );
}

/** Thin strip under the header shown while a sheet has unsaved
 * changes: saving is one tap away on the same strip. */
export function DiscardStrip({
  saving,
  onSave,
  saveLabel,
}: {
  saving: boolean;
  onSave: () => void;
  saveLabel: string;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[#fff7e8] px-3 py-2">
      <span className="min-w-0 flex-1 text-xs text-[#8a6d1f]">
        未保存の変更があるよ（自動でシートに保存される）
      </span>
      <button
        type="button"
        disabled={saving}
        onClick={onSave}
        className="flex h-11 shrink-0 items-center rounded-full bg-[var(--primary)] px-4 text-sm font-bold text-white disabled:opacity-60"
      >
        {saving ? "保存中…" : saveLabel}
      </button>
    </div>
  );
}

/** Delete section (DESIGN.md): a hairline, a short note on the left,
 * and a danger-soft 「削除…」 pill on the right. Confirmation goes
 * through the centered ConfirmDialog. */
export function DeleteSection({
  note,
  confirmTitle,
  confirmBody,
  confirmLabel,
  onDelete,
  pending,
}: {
  note: string;
  confirmTitle: string;
  confirmBody?: string;
  confirmLabel: string;
  onDelete: () => void;
  pending: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="mt-6 flex items-center gap-3 border-t border-[var(--border)] px-4 pb-2 pt-4">
      <p className="flex-1 text-[13px] leading-relaxed text-[var(--dim)]">{note}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => setConfirming(true)}
        className="flex min-h-[40px] shrink-0 items-center rounded-full bg-[var(--danger-soft)] px-4 text-sm font-semibold text-[var(--danger)] disabled:opacity-50"
      >
        削除…
      </button>
      {confirming && (
        <ConfirmDialog
          title={confirmTitle}
          body={confirmBody}
          confirmLabel={confirmLabel}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            onDelete();
          }}
        />
      )}
    </div>
  );
}
