// Home: the next live as one white hero card (or a gray empty
// surface), then the ideas section — heading + count + the round
// add button (DESIGN.md), tag filter chips, and the ideas in one
// white card, newest first. No FAB here (DESIGN.md).

import { useMemo, useState } from "react";
import { ChevronRight, Folder, Plus } from "lucide-react";
import type { Dataset, EventRow, IdeaRow } from "../lib/types";
import { dateParts, todayLocalStr } from "../lib/format";
import { ideaStatus, parseTags, sortIdeas, type IdeaStatus } from "../lib/ideas";
import { RoundIconButton } from "../ui/RoundIconButton";
import { FIXTURE_MODE } from "../fixture";

/** Small status mark at the right end of an idea row: a colored dot
 * plus the status label. 未着手 is quiet gray, 進行中 takes the
 * primary indigo, 完了 the green "done" ink. */
function IdeaStatusMark({ status }: { status: IdeaStatus }) {
  const cls =
    status === "進行中"
      ? "text-[var(--primary)]"
      : status === "完了"
        ? "text-[var(--done-ink)]"
        : "text-[var(--dim)]";
  const dot =
    status === "進行中"
      ? "bg-[var(--primary)]"
      : status === "完了"
        ? "bg-[var(--done-ink)]"
        : "bg-[var(--handle)]";
  return (
    <span
      className={`flex shrink-0 items-center gap-1 text-[11px] font-semibold ${cls}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}

export function HomeScreen({
  data,
  onOpenEvent,
  onAddEvent,
  onNewIdea,
  onEditIdea,
  initialTagFilter,
}: {
  data: Dataset;
  onOpenEvent: (ev: EventRow) => void;
  onAddEvent: () => void;
  onNewIdea: () => void;
  onEditIdea: (idea: IdeaRow) => void;
  initialTagFilter?: string | null;
}) {
  const todayStr = todayLocalStr();
  const nextEvent = useMemo(() => {
    // Only dated events can be the next live: a dateless event must
    // not win the slot just because "" sorts as "9999".
    const sorted = [...data.events]
      .filter((e) => e.date)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    return sorted.find((e) => e.date >= todayStr) ?? null;
  }, [data.events, todayStr]);

  const ideas = useMemo(() => sortIdeas(data.ideas ?? []), [data.ideas]);
  const allTags = useMemo(() => {
    const seen = new Set<string>();
    for (const idea of ideas) {
      for (const t of parseTags(idea.tags)) seen.add(t);
    }
    return [...seen];
  }, [ideas]);
  const [tagFilter, setTagFilter] = useState<string | null>(
    initialTagFilter ?? null,
  );
  const visibleIdeas = tagFilter
    ? ideas.filter((i) => parseTags(i.tags).includes(tagFilter))
    : ideas;

  const parts = nextEvent ? dateParts(nextEvent.date) : null;
  const meta = nextEvent
    ? [
        nextEvent.venue,
        nextEvent.openTime && `開場 ${nextEvent.openTime}`,
        nextEvent.startTime && `開演 ${nextEvent.startTime}`,
      ]
        .filter(Boolean)
        .join(" ・ ")
    : "";

  return (
    <div className="flex flex-col gap-5 pt-4">
      {nextEvent && parts ? (
        <section
          aria-label="次のライブ"
          className="rounded-[14px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]"
        >
          <div className="flex items-start gap-3">
            <span className="text-[40px] font-bold leading-none tabular-nums">
              {parts.day}
            </span>
            <span className="pt-1">
              <span className="block text-[13px] font-semibold">
                {parts.month}月 {parts.weekdayLong}
              </span>
              <span className="mt-0.5 block text-xs text-[var(--dim)]">
                次のライブ
              </span>
            </span>
          </div>
          <h2 className="mt-3 text-xl font-bold leading-snug">
            {nextEvent.title || "（無題）"}
          </h2>
          {meta && (
            <p className="mt-1 truncate text-[13px] tabular-nums text-[var(--dim)]">
              {meta}
            </p>
          )}
          <button
            type="button"
            onClick={() => onOpenEvent(nextEvent)}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-full bg-[var(--primary)] px-4 text-[15px] font-semibold text-white"
          >
            セットリストを見る
          </button>
        </section>
      ) : (
        <section
          aria-label="次のライブ"
          className="rounded-[14px] bg-[var(--gap)] p-4"
        >
          <p className="text-sm font-semibold">次のライブは未登録</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
            ライブを追加すると、ここに表示されます
          </p>
          <button
            type="button"
            disabled={FIXTURE_MODE}
            onClick={onAddEvent}
            className="mt-3 flex min-h-[44px] items-center gap-1 rounded-full bg-white px-4 text-sm font-semibold disabled:opacity-40"
          >
            <Plus size={16} aria-hidden />
            ライブを追加
          </button>
        </section>
      )}

      <a
        href="https://drive.google.com/drive/folders/1S_8gulJc6SsWGRDdKvNkpZW_WRK3lc0C"
        target="_blank"
        rel="noreferrer"
        aria-label="共有ドライブを開く"
        className="list-row flex min-h-[52px] items-center gap-3 rounded-[14px] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,.05)]"
      >
        <Folder size={20} aria-hidden className="shrink-0 text-[var(--dim)]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold leading-[22px]">
            共有ドライブ
          </span>
          <span className="block truncate text-xs text-[var(--dim)]">
            Google Drive
          </span>
        </span>
        <ChevronRight size={18} aria-hidden className="shrink-0 text-[var(--dim)]" />
      </a>

      <section aria-label="アイディア">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold">アイディア</h2>
          <span className="text-xs tabular-nums text-[var(--dim)]">
            {ideas.length}件
          </span>
          <span className="ml-auto">
            <RoundIconButton
              label="アイディアを追加"
              disabled={FIXTURE_MODE}
              onClick={onNewIdea}
            >
              <Plus size={18} aria-hidden />
            </RoundIconButton>
          </span>
        </div>
        {allTags.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="タグで絞り込み">
            {[
              { key: "all", label: "すべて", value: null as string | null },
              ...allTags.map((t) => ({
                key: `tag:${t}`,
                label: `#${t}`,
                value: t as string | null,
              })),
            ].map((chip) => {
              const active = tagFilter === chip.value;
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTagFilter(chip.value)}
                  className={
                    active
                      ? "flex min-h-[36px] items-center rounded-full bg-[var(--primary)] px-3 text-[13px] font-semibold text-white"
                      : "flex min-h-[36px] items-center rounded-full border border-[var(--border)] bg-white px-3 text-[13px]"
                  }
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-3 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          {visibleIdeas.length === 0 ? (
            <p className="py-4 text-sm text-[var(--dim)]">
              {ideas.length === 0
                ? "まだアイディアがありません"
                : "このタグのアイディアはありません"}
            </p>
          ) : (
            <ul>
              {visibleIdeas.map((idea) => {
                const tags = parseTags(idea.tags);
                const status = ideaStatus(idea);
                const done = status === "完了";
                const fade = done ? "opacity-60" : "";
                return (
                  <li
                    key={idea.id}
                    className="border-b border-[var(--border)] last:border-b-0"
                  >
                    <button
                      type="button"
                      aria-label={`${idea.title || "（無題）"}を編集`}
                      disabled={FIXTURE_MODE}
                      onClick={() => onEditIdea(idea)}
                      className="list-row -mx-4 block w-[calc(100%+2rem)] px-4 py-3 text-left disabled:opacity-100"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`min-w-0 flex-1 truncate text-[15px] font-semibold leading-[22px] ${fade}`}
                        >
                          {idea.title || "（無題）"}
                        </span>
                        <IdeaStatusMark status={status} />
                      </span>
                      {idea.detail && (
                        <span
                          className={`mt-0.5 line-clamp-2 block text-[13px] leading-relaxed text-[var(--dim)] ${fade}`}
                        >
                          {idea.detail}
                        </span>
                      )}
                      {tags.length > 0 && (
                        <span
                          className={`mt-1 block truncate text-xs font-semibold text-[var(--tag)] ${fade}`}
                        >
                          {tags.map((t) => `#${t}`).join(" ")}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
