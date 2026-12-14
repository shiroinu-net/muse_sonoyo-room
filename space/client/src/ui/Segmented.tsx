// Segmented control (セットリスト/進行表, 物販/ギャラ): a surface-warm
// pill track with a white selected segment. Used inside pages and
// sheets only — section switching belongs to SectionChips. Follows
// the tab pattern for keyboards: only the selected tab is in the
// tab order, and ←/→ move the selection (and focus) between tabs.

import { useRef } from "react";

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  options: Array<{ key: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIdx = options.findIndex((o) => o.key === value);

  const onKeyDown = (e: React.KeyboardEvent) => {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (activeIdx + 1) % options.length;
    else if (e.key === "ArrowLeft")
      next = (activeIdx - 1 + options.length) % options.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    if (next === null) return;
    e.preventDefault();
    const opt = options[next];
    if (!opt) return;
    onChange(opt.key);
    btnRefs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`flex rounded-full bg-[var(--surface-warm)] p-[3px] ${className}`}
    >
      {options.map((o, i) => {
        const active = value === o.key;
        return (
          <button
            key={o.key}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.key)}
            className={
              active
                ? "flex min-h-[38px] flex-1 items-center justify-center rounded-full bg-white text-sm font-semibold text-[var(--text)] shadow-[0_1px_1px_rgba(0,0,0,.04)]"
                : "flex min-h-[38px] flex-1 items-center justify-center rounded-full text-sm text-[var(--ink-2)]"
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
