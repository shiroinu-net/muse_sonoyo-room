// Round icon button per DESIGN.md: a 36px visible circle on a 44px
// tap target. `warm` (surface-warm) is the default face — header menu,
// sheet close, prev/next, reorder; `white` is used on the sheet-hero
// band; `plain` drops the circle (rare).

import type { ReactNode } from "react";

export function RoundIconButton({
  label,
  onClick,
  disabled,
  tone = "warm",
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "warm" | "white" | "plain";
  children: ReactNode;
}) {
  const face =
    tone === "plain"
      ? ""
      : tone === "white"
        ? "bg-white"
        : "bg-[var(--surface-warm)]";
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-40"
    >
      <span
        aria-hidden
        className={`flex h-9 w-9 items-center justify-center rounded-full text-[var(--text)] ${face}`}
      >
        {children}
      </span>
    </button>
  );
}
