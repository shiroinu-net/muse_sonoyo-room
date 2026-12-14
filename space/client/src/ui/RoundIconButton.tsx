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
  active,
  pressed,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "warm" | "white" | "plain";
  /** Toggle-on face (reorder mode): primary fill, white icon. */
  active?: boolean;
  pressed?: boolean;
  children: ReactNode;
}) {
  const face = active
    ? "bg-[var(--primary)] text-white"
    : tone === "plain"
      ? ""
      : tone === "white"
        ? "bg-white"
        : "bg-[var(--surface-warm)]";
  const color = active ? "" : "text-[var(--text)]";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className="flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-40"
    >
      <span
        aria-hidden
        className={`flex h-9 w-9 items-center justify-center rounded-full ${color} ${face}`}
      >
        {children}
      </span>
    </button>
  );
}
