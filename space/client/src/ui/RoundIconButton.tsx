// Round icon button per DESIGN.md: a 36px visible circle on a 44px
// tap target. `warm` (surface-warm) is the default face — header menu,
// sheet close, reorder; `white` is used on the sheet-hero
// band; `plain` drops the circle (rare). `large` grows the pair to a
// 40px circle on a 48px tap target for headers where only a few
// buttons sit side by side and mis-taps matter.

import type { ReactNode } from "react";

export function RoundIconButton({
  label,
  onClick,
  disabled,
  tone = "warm",
  large,
  active,
  pressed,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "warm" | "white" | "plain";
  large?: boolean;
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
      className={`flex shrink-0 items-center justify-center disabled:opacity-40 ${
        large ? "h-12 w-12" : "h-11 w-11"
      }`}
    >
      <span
        aria-hidden
        className={`flex items-center justify-center rounded-full ${color} ${face} ${
          large ? "h-10 w-10" : "h-9 w-9"
        }`}
      >
        {children}
      </span>
    </button>
  );
}
