// Segmented control (セットリスト/進行表, 物販/ギャラ): a surface-warm
// pill track with a white selected segment. Used inside pages and
// sheets only — section switching belongs to SectionChips.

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
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`flex rounded-full bg-[var(--surface-warm)] p-[3px] ${className}`}
    >
      {options.map((o) => {
        const active = value === o.key;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={active}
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
