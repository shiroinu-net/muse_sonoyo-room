// Song list: the repertoire master, in stored (manual) order.
// "Session(river)" records are filtered out of the list entirely
// (lib/songs.visibleSongs) — they stay in the sheet, untouched.
// Editing or deleting here never touches events' setlists. When the
// master is empty, the only action offered is the manual, idempotent
// import from the setlists (recovery for a songs tab that was
// created but never seeded).

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react";
import type { SetlistRow, SongRow } from "../lib/types";
import { buildSongSeed, visibleSongs } from "../lib/songs";
import { Fab } from "../ui/Fab";
import { RoundIconButton } from "../ui/RoundIconButton";
import { FIXTURE_MODE } from "../fixture";

function move(rows: SongRow[], idx: number, dir: -1 | 1): SongRow[] {
  const j = idx + dir;
  if (j < 0 || j >= rows.length) return rows;
  const next = [...rows];
  const a = next[idx];
  const b = next[j];
  if (a === undefined || b === undefined) return rows;
  next[idx] = b;
  next[j] = a;
  return next;
}

export function songMeta(s: SongRow): string {
  // fig's ruling (Issue #4): the version, when present, leads the
  // sub-line — 「3分版 ・ 3分 ・ Em ・ ♩=100」. Empty version shows
  // nothing.
  return [
    s.version,
    s.durationMin > 0 && `${s.durationMin}分`,
    s.key,
    s.tempo && `♩=${s.tempo.replace(/^♩=?\s*/, "")}`,
  ]
    .filter(Boolean)
    .join(" ・ ");
}

export function SongsScreen({
  songs,
  setlist,
  onNew,
  onEdit,
  onImport,
  onReorder,
  initialReorder = false,
}: {
  songs: SongRow[] | undefined;
  setlist: SetlistRow[];
  onNew: () => void;
  onEdit: (song: SongRow) => void;
  onImport: () => void;
  onReorder: (rows: SongRow[]) => void;
  initialReorder?: boolean;
}) {
  const [reorder, setReorder] = useState(initialReorder);
  const all = songs ?? [];
  // Stored order (position), Session(river) removed for display. The
  // reorder saves operate on the visible list and are merged back
  // into the full master by the caller.
  const visible = useMemo(
    () => visibleSongs([...all].sort((a, b) => a.position - b.position)),
    [all],
  );
  const importable = useMemo(
    () => buildSongSeed(setlist, all).length > all.length,
    [setlist, all],
  );
  // Emptiness is judged on what can be shown: a master holding only
  // "Session(river)" displays zero songs and needs the empty state.
  const isEmpty = visible.length === 0;

  return (
    <div className="pt-4">
      <div className="flex items-center">
        <p className="flex-1 text-[13px] tabular-nums text-[var(--dim)]">
          {visible.length}曲
        </p>
        {!isEmpty && (
          <RoundIconButton
            label="並べ替え"
            pressed={reorder}
            active={reorder}
            onClick={() => setReorder((v) => !v)}
          >
            <ArrowUpDown size={18} aria-hidden />
          </RoundIconButton>
        )}
      </div>

      {isEmpty ? (
        <div className="mt-3 rounded-[14px] bg-[var(--gap)] p-4">
          <p className="text-sm font-semibold">まだ曲がありません</p>
          {importable ? (
            <button
              type="button"
              disabled={FIXTURE_MODE}
              onClick={onImport}
              className="mt-3 flex min-h-[44px] items-center rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              セットリストから取り込む
            </button>
          ) : (
            <p className="mt-1 text-xs text-[var(--dim)]">
              右下の＋から追加できます
            </p>
          )}
        </div>
      ) : (
        <div className="mt-2 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          <ul>
            {visible.map((s, idx) => {
              const meta = songMeta(s);
              return (
                <li
                  key={s.id}
                  className="border-b border-[var(--border)] last:border-b-0"
                >
                  <div className="list-row -mx-4 flex min-h-[56px] items-center gap-1 px-4 py-1.5">
                    <button
                      type="button"
                      aria-label={`${s.title}を編集`}
                      disabled={FIXTURE_MODE || reorder}
                      onClick={() => onEdit(s)}
                      className="min-w-0 flex-1 py-1 text-left disabled:opacity-100"
                    >
                      <span className="block truncate text-[15px] font-semibold">
                        {s.title || "（無題）"}
                      </span>
                      {meta && (
                        <span className="mt-0.5 block truncate text-xs tabular-nums text-[var(--dim)]">
                          {meta}
                        </span>
                      )}
                    </button>
                    {reorder ? (
                      <span className="flex shrink-0 items-center">
                        <button
                          type="button"
                          aria-label={`${s.title}を上へ`}
                          disabled={idx === 0 || FIXTURE_MODE}
                          onClick={() => onReorder(move(visible, idx, -1))}
                          className="flex h-11 w-11 items-center justify-center disabled:opacity-25"
                        >
                          <ArrowUp size={16} aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label={`${s.title}を下へ`}
                          disabled={idx === visible.length - 1 || FIXTURE_MODE}
                          onClick={() => onReorder(move(visible, idx, 1))}
                          className="flex h-11 w-11 items-center justify-center disabled:opacity-25"
                        >
                          <ArrowDown size={16} aria-hidden />
                        </button>
                      </span>
                    ) : (
                      <ChevronRight
                        size={16}
                        aria-hidden
                        className="shrink-0 text-[var(--dim)]"
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Fab label="曲を追加" onClick={onNew} />
    </div>
  );
}
