// Section switching (N0-2): four chips directly under the header,
// always one row, never horizontally scrolling. Selected = primary
// fill + white text; the rest are white with a 1px border.

import type { Page } from "../lib/types";

const SECTIONS: Array<{ key: Page; label: string }> = [
  { key: "home", label: "ホーム" },
  { key: "lives", label: "ライブ" },
  { key: "songs", label: "曲" },
  { key: "money", label: "物販・ギャラ" },
];

export function SectionChips({
  current,
  onSelect,
}: {
  current: Page;
  onSelect: (p: Page) => void;
}) {
  return (
    <nav aria-label="セクション" className="flex gap-1.5">
      {SECTIONS.map((s) => {
        const active = current === s.key;
        return (
          <button
            key={s.key}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onSelect(s.key)}
            className={
              active
                ? "flex min-h-[40px] flex-1 items-center justify-center whitespace-nowrap rounded-full bg-[var(--primary)] px-2.5 text-sm font-semibold text-white"
                : "flex min-h-[40px] flex-1 items-center justify-center whitespace-nowrap rounded-full border border-[var(--border)] bg-white px-2.5 text-sm text-[var(--text)]"
            }
          >
            {s.label}
          </button>
        );
      })}
    </nav>
  );
}
