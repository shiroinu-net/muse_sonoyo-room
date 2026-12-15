// Form primitives shared by every editor sheet. Behavior is ported
// from the previous UI (discard strip, auto-growing textarea, string
// minutes input); styling follows the DESIGN.md form spec: 48px
// inputs, 1px --input-border border, 8px radius, 16px text (16px also
// stops iOS Safari's focus zoom).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

export const inputCls =
  "h-12 w-full appearance-none rounded-lg border border-[var(--input-border)] bg-white px-3 text-left text-base text-[var(--text)] outline-none focus:border-[var(--primary)] disabled:opacity-50 [&::-webkit-date-and-time-value]:text-left";

/** Time/date inputs read dim while empty, body color once set. */
export function timeColorCls(value: string): string {
  return value ? "text-[var(--text)]" : "text-[var(--dim)]";
}

export const selectStyle: React.CSSProperties = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8' fill='none'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%2371717a' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 12px center",
  paddingRight: "40px",
};

/** Scroll a just-focused field to the middle of its scroll area. */
export function scrollFieldIntoView(e: React.FocusEvent<HTMLElement>) {
  e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" });
}

export function Field({
  label,
  optional,
  children,
}: {
  label: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">
        {label}
        {optional && (
          <span className="ml-1 font-normal text-[var(--dim)]">任意</span>
        )}
      </span>
      {children}
    </label>
  );
}

/** Numeric input with the native spinner removed; the unit sits
 * inside the field's right edge. Value is a string (forms keep the
 * raw text and parse on save), as in the previous UI. */
export function MinutesInput({
  value,
  onChange,
  ariaLabel,
  fieldProps,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  fieldProps?: React.InputHTMLAttributes<HTMLInputElement>;
  disabled?: boolean;
}) {
  return (
    <span className="relative block">
      <input
        aria-label={ariaLabel}
        {...fieldProps}
        step={0.5}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onFocus={scrollFieldIntoView}
        inputMode="numeric"
        placeholder="例：5"
        className={`${inputCls} no-spinner pr-9`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--dim)]"
      >
        分
      </span>
    </span>
  );
}

/** Yen amount input (fee / price forms): empty string while unset;
 * the 円 unit sits inside the field's right edge, mirroring
 * MinutesInput. */
export function YenInput({
  value,
  onChange,
  ariaLabel,
  fieldProps,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  fieldProps?: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  return (
    <span className="relative block">
      <input
        aria-label={ariaLabel}
        {...fieldProps}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={scrollFieldIntoView}
        inputMode="numeric"
        placeholder="例：30000"
        className={`${inputCls} no-spinner pr-9`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--dim)]"
      >
        円
      </span>
    </span>
  );
}

/** Textarea that grows with its content (field-sizing where
 * supported, scrollHeight fallback elsewhere), no resize handle. */
export function AutoTextarea({
  value,
  onChange,
  minHeight = 68,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  minHeight?: number;
} & Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("field-sizing", "content")
    ) {
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };
  useEffect(() => {
    resize();
    // Run once on open only; later resizes happen in onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        resize();
      }}
      onFocus={scrollFieldIntoView}
      style={{ minHeight, maxHeight: 200 }}
      className="w-full resize-none overflow-y-auto rounded-lg border border-[var(--input-border)] bg-white px-3 pb-3 pt-2.5 text-base leading-relaxed text-[var(--text)] outline-none focus:border-[var(--primary)] [field-sizing:content]"
      {...rest}
    />
  );
}

/** Shown under the header when the user tries to leave a form with
 * unsaved changes; leaving only proceeds after an explicit discard. */
export function DiscardStrip({
  onDiscard,
  onResume,
}: {
  onDiscard: () => void;
  onResume: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 bg-[var(--surface-warm)] px-4 py-1">
      <span className="min-w-0 flex-1 text-sm">未保存の変更があります</span>
      <button
        type="button"
        onClick={onDiscard}
        className="flex h-11 shrink-0 items-center px-2 text-sm font-bold text-[var(--danger)]"
      >
        破棄する
      </button>
      <button
        type="button"
        onClick={onResume}
        className="flex h-11 shrink-0 items-center px-2 text-sm font-medium"
      >
        編集に戻る
      </button>
    </div>
  );
}

/** Delete section (DESIGN.md): a hairline and a danger-soft 「削除」
 * pill on the right — no label text beside it. Confirmation goes
 * through the centered ConfirmDialog. */
export function DeleteSection({
  confirmTitle,
  confirmBody,
  confirmLabel,
  onDelete,
  pending,
}: {
  confirmTitle: string;
  confirmBody?: string;
  confirmLabel: string;
  onDelete: () => void;
  pending: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="mt-6 flex items-center justify-end border-t border-[var(--border)] pt-4">
      <button
        type="button"
        disabled={pending}
        onClick={() => setConfirming(true)}
        className="inline-flex h-11 min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[var(--danger-soft)] px-5 py-2.5 text-sm font-semibold leading-[22px] text-[var(--danger)] disabled:opacity-50"
      >
        <span className="block leading-[22px]">削除</span>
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
