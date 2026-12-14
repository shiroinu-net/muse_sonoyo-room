// Song pickers ("曲を選ぶ"), ported from the previous UI onto the
// new sheet shell. Two variants with the same contract:
// - MasterSongsPicker: one row per song-master record (each version
//   is its own record). Used whenever the dataset has a master.
// - PastSongsPicker: legacy fallback for datasets without a master —
//   groups every event's 曲 rows by normalized title, with a ×N
//   version drill-in.
// Picking a row hands a *copy* to the add/edit form as a prefill; the
// "＋ 新しい曲" row opens the blank form. Nothing is saved here.

import { useMemo, useState } from "react";
import { Check, ChevronLeft, Plus } from "lucide-react";
import type { SetlistRow, SongRow } from "../lib/types";
import { fmtMD, fmtMinutes } from "../lib/format";
import {
  normalizeForSearch,
  normalizeTitleKey,
  sortSongs,
  type PastSongGroup,
  type PastSongVersion,
} from "../lib/songs";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import { inputCls } from "../ui/form";

const searchInputCls = `${inputCls} mx-4 mt-3 w-auto`;

function NewSongRow({ onNewSong }: { onNewSong: () => void }) {
  return (
    <div className="mt-2 border-y border-[var(--border)] bg-white">
      <button
        type="button"
        aria-label="新しい曲を追加"
        onClick={onNewSong}
        className="flex min-h-[52px] w-full items-center gap-1.5 px-4 py-2 text-left text-[15px] font-medium"
      >
        <Plus size={17} aria-hidden className="shrink-0" />
        新しい曲
      </button>
    </div>
  );
}

export function MasterSongsPicker({
  songs,
  currentKeys,
  onClose,
  onBack,
  onPick,
  onNewSong,
}: {
  songs: SongRow[];
  currentKeys: ReadonlySet<string>;
  onClose: () => void;
  onBack?: () => void;
  onPick: (song: SongRow) => void;
  onNewSong: () => void;
}) {
  const [query, setQuery] = useState("");
  const q = normalizeForSearch(query);
  const sorted = useMemo(() => sortSongs(songs), [songs]);
  const visible = q
    ? sorted.filter((s) => normalizeForSearch(s.title).includes(q))
    : sorted;

  return (
    <BottomSheet title="曲を選ぶ" onClose={onClose} onBack={onBack} zClass="z-[55]">
      <input
        aria-label="曲名で検索"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="曲名"
        className={searchInputCls}
      />
      <NewSongRow onNewSong={onNewSong} />
      <SheetBody>
        {visible.length === 0 ? (
          <p className="px-4 py-4 text-[15px] text-[var(--dim)]">なし</p>
        ) : (
          <ul className="mt-3 bg-white">
            {visible.map((s) => {
              const meta = [
                s.key && `Key: ${s.key}`,
                s.tempo && `♩= ${s.tempo}`,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li
                  key={s.id}
                  className="border-b border-[var(--border)] last:border-b-0"
                >
                  <button
                    type="button"
                    aria-label={s.version ? `${s.title}（${s.version}）` : s.title}
                    onClick={() => onPick(s)}
                    className="block min-h-[52px] w-full px-4 py-2.5 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
                        {s.title}
                        {s.version && (
                          <span className="ml-2 text-[13px] font-normal text-[var(--dim)]">
                            {s.version}
                          </span>
                        )}
                      </span>
                      {s.durationMin > 0 && (
                        <span className="shrink-0 text-[13px] tabular-nums text-[var(--dim)]">
                          {fmtMinutes(s.durationMin)}
                        </span>
                      )}
                      <span
                        aria-hidden
                        className="flex w-[15px] shrink-0 items-center justify-center"
                      >
                        {currentKeys.has(normalizeTitleKey(s.title)) && (
                          <Check size={15} className="text-[var(--dim)]" />
                        )}
                      </span>
                    </span>
                    {meta && (
                      <span className="mt-0.5 block truncate text-[13px] tabular-nums text-[var(--dim)]">
                        {meta}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetBody>
    </BottomSheet>
  );
}

export function PastSongsPicker({
  groups,
  currentKeys,
  startWithVersions = false,
  onClose,
  onBack,
  onPick,
  onNewSong,
}: {
  groups: PastSongGroup[];
  currentKeys: ReadonlySet<string>;
  startWithVersions?: boolean;
  onClose: () => void;
  onBack?: () => void;
  onPick: (row: SetlistRow) => void;
  onNewSong: () => void;
}) {
  const [query, setQuery] = useState("");
  const [drillKey, setDrillKey] = useState<string | null>(() =>
    startWithVersions
      ? (groups.find((g) => g.versions.length > 1)?.key ?? null)
      : null,
  );
  const drill = drillKey
    ? (groups.find((g) => g.key === drillKey) ?? null)
    : null;

  const q = normalizeForSearch(query);
  const visible = q
    ? groups.filter((g) => normalizeForSearch(g.title).includes(q))
    : groups;

  const metaLine = (v: PastSongVersion, withDate: boolean): string =>
    [
      v.row.key && `Key: ${v.row.key}`,
      v.row.tempo && `♩= ${v.row.tempo}`,
      withDate && fmtMD(v.eventDate),
    ]
      .filter(Boolean)
      .join(" · ");

  const rowButton = (
    v: PastSongVersion,
    opts: {
      title: string;
      badge?: string;
      checked?: boolean;
      meta: string;
      onClick: () => void;
    },
  ) => (
    <button
      type="button"
      aria-label={opts.title}
      onClick={opts.onClick}
      className="block min-h-[52px] w-full px-4 py-2.5 text-left"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
          {opts.title}
        </span>
        {opts.badge && (
          <span className="shrink-0 text-[13px] tabular-nums text-[var(--dim)]">
            {opts.badge}
          </span>
        )}
        {v.row.durationMin > 0 && (
          <span className="shrink-0 text-[13px] tabular-nums text-[var(--dim)]">
            {fmtMinutes(v.row.durationMin)}
          </span>
        )}
        {opts.checked !== undefined && (
          <span
            aria-hidden
            className="flex w-[15px] shrink-0 items-center justify-center"
          >
            {opts.checked && <Check size={15} className="text-[var(--dim)]" />}
          </span>
        )}
      </span>
      {opts.meta && (
        <span className="mt-0.5 block truncate text-[13px] tabular-nums text-[var(--dim)]">
          {opts.meta}
        </span>
      )}
    </button>
  );

  return (
    <BottomSheet
      title="曲を選ぶ"
      onClose={onClose}
      onBack={drill ? () => setDrillKey(null) : onBack}
      zClass="z-[55]"
    >
      {drill ? (
        <>
          <div className="mt-2 border-y border-[var(--border)] bg-white">
            <button
              type="button"
              aria-label="曲の一覧に戻る"
              onClick={() => setDrillKey(null)}
              className="flex min-h-[52px] w-full items-center gap-1 px-3 text-left text-[15px] font-medium"
            >
              <ChevronLeft size={18} aria-hidden className="shrink-0" />
              <span className="min-w-0 truncate">{drill.title}</span>
            </button>
          </div>
          <SheetBody>
            <ul className="mt-3 bg-white">
              {drill.versions.map((v) => (
                <li
                  key={v.row.id}
                  className="border-b border-[var(--border)] last:border-b-0"
                >
                  {rowButton(v, {
                    title: drill.title,
                    meta: [
                      fmtMD(v.eventDate),
                      v.row.key && `Key: ${v.row.key}`,
                      v.row.tempo && `♩= ${v.row.tempo}`,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    onClick: () => onPick(v.row),
                  })}
                </li>
              ))}
            </ul>
          </SheetBody>
        </>
      ) : (
        <>
          <input
            aria-label="曲名で検索"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="曲名"
            className={searchInputCls}
          />
          <NewSongRow onNewSong={onNewSong} />
          <SheetBody>
            {visible.length === 0 ? (
              <p className="px-4 py-4 text-[15px] text-[var(--dim)]">なし</p>
            ) : (
              <ul className="mt-3 bg-white">
                {visible.map((g) => (
                  <li
                    key={g.key}
                    className="border-b border-[var(--border)] last:border-b-0"
                  >
                    {rowButton(g.representative, {
                      title: g.title,
                      badge:
                        g.versions.length > 1
                          ? `×${g.versions.length}`
                          : undefined,
                      checked: currentKeys.has(g.key),
                      meta: metaLine(g.representative, true),
                      onClick: () =>
                        g.versions.length > 1
                          ? setDrillKey(g.key)
                          : onPick(g.representative.row),
                    })}
                  </li>
                ))}
              </ul>
            )}
          </SheetBody>
        </>
      )}
    </BottomSheet>
  );
}
