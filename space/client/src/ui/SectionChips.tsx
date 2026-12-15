// Section switching (N0-2): text tabs directly under the header,
// like the ノート app's tabs — plain text labels, no pill fills, so
// they don't read as the memo filter chips. Selected = primary
// (indigo) text + a primary underline; the rest are dim text. A
// hairline divider runs under the whole row and the selected tab's
// underline sits on top of it.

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
    <nav
      aria-label="セクション"
      className="flex border-b border-[var(--border)]"
    >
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
                ? "relative flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap px-2 text-[15px] font-semibold text-[var(--primary)]"
                : "relative flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap px-2 text-[15px] text-[var(--dim)]"
            }
          >
            {s.label}
            {active && (
              <span
                aria-hidden
                className="absolute inset-x-2 -bottom-px h-[3px] rounded-full bg-[var(--primary)]"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
