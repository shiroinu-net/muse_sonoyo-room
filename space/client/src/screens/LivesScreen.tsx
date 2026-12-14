// Lives list: events grouped under month headings, newest month
// first, one white card per month. A row carries the date block,
// title + venue, and the right meta (setlist items / fee). The FAB
// adds a live.

import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import type { Dataset, EventRow } from "../lib/types";
import { dateParts, fmtMonthHeading, fmtYen, todayLocalStr } from "../lib/format";
import { Fab } from "../ui/Fab";

export function LivesScreen({
  data,
  onOpenEvent,
  onAddEvent,
}: {
  data: Dataset;
  onOpenEvent: (ev: EventRow) => void;
  onAddEvent: () => void;
}) {
  const groups = useMemo(() => {
    const sorted = [...data.events].sort((a, b) =>
      (a.date || "9999") < (b.date || "9999") ? 1 : -1,
    );
    const out: Array<{ heading: string; events: EventRow[] }> = [];
    for (const ev of sorted) {
      const heading = fmtMonthHeading(ev.date);
      const last = out[out.length - 1];
      if (last && last.heading === heading) last.events.push(ev);
      else out.push({ heading, events: [ev] });
    }
    return out;
  }, [data.events]);

  // The mock's list opens with a gray "次のライブは未登録" notice
  // whenever nothing dated lies ahead (all-past list included).
  const hasUpcoming = useMemo(() => {
    const today = todayLocalStr();
    return data.events.some((e) => e.date && e.date >= today);
  }, [data.events]);

  const setlistCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of data.setlist) {
      map.set(r.eventId, (map.get(r.eventId) ?? 0) + 1);
    }
    return map;
  }, [data.setlist]);

  return (
    <div className="pt-4">
      {groups.length > 0 && !hasUpcoming && (
        <div className="mb-5 rounded-[14px] bg-[var(--gap)] p-4">
          <p className="text-sm font-semibold">次のライブは未登録</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
            右下の＋から追加できるよ
          </p>
        </div>
      )}
      {groups.length === 0 ? (
        <div className="rounded-[14px] bg-[var(--gap)] p-4">
          <p className="text-sm font-semibold">まだライブがありません</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
            右下の＋から追加できます
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.heading} aria-label={g.heading} className="mb-5">
            <div className="flex items-baseline gap-2">
              <h2 className="text-[13px] font-semibold text-[var(--ink-2)]">
                {g.heading}
              </h2>
              <span className="text-xs tabular-nums text-[var(--dim)]">
                {g.events.length}本
              </span>
            </div>
            <div className="mt-2 rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
              <ul>
                {g.events.map((ev) => {
                  const parts = dateParts(ev.date);
                  const count = setlistCount.get(ev.id) ?? 0;
                  return (
                    <li
                      key={ev.id}
                      className="border-b border-[var(--border)] last:border-b-0"
                    >
                      <button
                        type="button"
                        aria-label={`${ev.title || "（無題）"}を開く`}
                        onClick={() => onOpenEvent(ev)}
                        className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left"
                      >
                        <span className="w-8 shrink-0 text-center">
                          <span className="block text-xl font-bold leading-tight tabular-nums">
                            {parts ? parts.day : "—"}
                          </span>
                          <span className="block text-[11px] leading-tight text-[var(--dim)]">
                            {parts ? parts.weekday : ""}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold">
                            {ev.title || "（無題）"}
                          </span>
                          {ev.venue && (
                            <span className="mt-0.5 block truncate text-xs text-[var(--dim)]">
                              {ev.venue}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-right text-xs tabular-nums leading-relaxed text-[var(--dim)]">
                          {count > 0 && <span className="block">{count}項目</span>}
                          {ev.feeRecorded && ev.feeAmount > 0 && (
                            <span className="block">{fmtYen(ev.feeAmount)}</span>
                          )}
                        </span>
                        <ChevronRight
                          size={16}
                          aria-hidden
                          className="shrink-0 text-[var(--dim)]"
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ))
      )}
      <Fab label="ライブを追加" onClick={onAddEvent} />
    </div>
  );
}
