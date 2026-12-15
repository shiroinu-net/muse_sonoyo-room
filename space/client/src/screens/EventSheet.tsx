// Event detail as a full-height sheet: header (date block, close /
// share / edit round buttons), the info card parsed from the event's
// fields + structured memo lines, then the setlist / schedule tabs.
// Setlist rows show accumulated start times from 開演； the schedule
// is a timeline whose SONOYO rows are the 出番. The stage view and
// the add menu are overlays owned by this sheet / the App shell.

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  MapPin,
  Pencil,
  Play,
  Share2,
  X,
} from "lucide-react";
import type { EventRow, ScheduleRow, SetlistRow } from "../lib/types";
import {
  addMinutesToTime,
  dateParts,
  firstLine,
  fmtElapsed,
  fmtMinutes,
  setlistMainText,
} from "../lib/format";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import { RoundIconButton } from "../ui/RoundIconButton";
import { ShareImageSheet } from "../sheets/ShareImageSheet";
import { Segmented } from "../ui/Segmented";
import { Fab } from "../ui/Fab";
import { FIXTURE_MODE, FIXTURE_VIEW } from "../fixture";

function move<T>(rows: T[], idx: number, dir: -1 | 1): T[] {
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

/** Structured lines inside the event memo become info-card rows:
 * 「出演：…」 is the performers line under the title, 「住所：…」 the
 * address row, price-looking lines the 料金 row; the rest is メモ. */
export function parseEventNotes(notes: string): {
  performers: string;
  address: string;
  price: string;
  memo: string;
} {
  let performers = "";
  let address = "";
  let price = "";
  const memoLines: string[] = [];
  for (const raw of notes.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("出演：") || line.startsWith("出演:")) {
      performers = line.slice(3).trim();
    } else if (line.startsWith("住所：") || line.startsWith("住所:")) {
      address = line.slice(3).trim();
    } else if (/¥|円|Charge|チャージ|前売|当日|料金/.test(line)) {
      price = price ? `${price} ${line}` : line;
    } else {
      memoLines.push(line);
    }
  }
  return { performers, address, price, memo: memoLines.join("\n") };
}

function kindStyle(kind: string): { dot: string; ink: string } {
  if (kind === "インプロ")
    return { dot: "var(--kind-impro-dot)", ink: "var(--kind-impro-ink)" };
  if (kind === "MC")
    return { dot: "var(--kind-mc-dot)", ink: "var(--kind-mc-ink)" };
  return { dot: "#c7c7cc", ink: "var(--dim)" };
}

export function EventSheet({
  event,
  setlistRows,
  scheduleRows,
  initialTab,
  onClose,
  onEditEvent,
  onEditSetlistRow,
  onOpenAddMenu,
  onEditScheduleRow,
  onAddSchedule,
  onSaveSetlist,
  onSaveSchedule,
}: {
  event: EventRow;
  setlistRows: SetlistRow[];
  scheduleRows: ScheduleRow[];
  initialTab: "setlist" | "schedule";
  onClose: () => void;
  onEditEvent: () => void;
  onEditSetlistRow: (row: SetlistRow) => void;
  onOpenAddMenu: () => void;
  onEditScheduleRow: (row: ScheduleRow) => void;
  onAddSchedule: () => void;
  onSaveSetlist: (rows: SetlistRow[]) => void;
  onSaveSchedule: (rows: ScheduleRow[]) => void;
}) {
  const [tab, setTab] = useState<"setlist" | "schedule">(initialTab);
  const [reorderSetlist, setReorderSetlist] = useState(false);
  const [reorderSchedule, setReorderSchedule] = useState(false);
  const [stageMode, setStageMode] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    setReorderSetlist(false);
    setReorderSchedule(false);
    setStageMode(false);
    setStageIndex(0);
    setShareOpen(false);
  }, [event.id]);

  // Fixture verification only: `&screen=share` opens the share-image
  // preview on load so a capture can see the generated image.
  useEffect(() => {
    if (FIXTURE_MODE && FIXTURE_VIEW.screen === "share") setShareOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parts = dateParts(event.date);
  const notes = useMemo(() => parseEventNotes(event.notes), [event.notes]);

  const totalMin = setlistRows.reduce((s, r) => s + (r.durationMin || 0), 0);
  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of setlistRows) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
    return counts;
  }, [setlistRows]);
  const countsLine = [
    `曲${kindCounts.get("曲") ?? 0}`,
    (kindCounts.get("インプロ") ?? 0) > 0 && `インプロ${kindCounts.get("インプロ")}`,
    (kindCounts.get("MC") ?? 0) > 0 && `MC${kindCounts.get("MC")}`,
  ]
    .filter(Boolean)
    .join("・");
  // Mock summary: 「曲4・インプロ3・MC1 ・ 16:00〜16:42」 — the start
  // is 開演 and the end is 開演 + the setlist's total minutes.
  const setlistEnd =
    event.startTime && setlistRows.length > 0
      ? addMinutesToTime(event.startTime, totalMin)
      : null;
  const summaryLine = setlistEnd
    ? `${countsLine} ・ ${event.startTime}〜${setlistEnd}`
    : countsLine;

  // Setlist start times: accumulated from 開演.
  const setlistStarts = useMemo(() => {
    let cursor: string | null = event.startTime || null;
    return setlistRows.map((row) => {
      const start = cursor;
      if (cursor) cursor = addMinutesToTime(cursor, row.durationMin || 0);
      return start;
    });
  }, [setlistRows, event.startTime]);

  // Row numbers: MC rows get no number and don't consume one —
  // the count advances only over the other rows.
  const setlistNumbers = useMemo(() => {
    let n = 0;
    return setlistRows.map((row) => (row.kind === "MC" ? null : ++n));
  }, [setlistRows]);

  // Schedule display starts (pinned time wins, else accumulated).
  const scheduleDisplay = useMemo(() => {
    let cursor: string | null = null;
    return scheduleRows.map((row) => {
      let start: string | null = null;
      if (row.time) {
        start = row.time;
        cursor = row.time;
      } else if (cursor) {
        start = cursor;
      }
      if (start) cursor = addMinutesToTime(start, row.durationMin || 0);
      return { row, start };
    });
  }, [scheduleRows]);
  const scheduleSummary = useMemo(() => {
    const first = scheduleDisplay[0];
    const last = scheduleDisplay[scheduleDisplay.length - 1];
    if (!first?.start || !last?.start) return "";
    const end = addMinutesToTime(last.start, last.row.durationMin || 0);
    if (!end) return "";
    return `${first.start} ${first.row.label} 〜 ${end}頃 終演`;
  }, [scheduleDisplay]);

  const stageRow =
    setlistRows[Math.min(stageIndex, Math.max(0, setlistRows.length - 1))];
  const stageNextRow =
    stageIndex + 1 < setlistRows.length ? setlistRows[stageIndex + 1] : undefined;
  const stageElapsed = setlistRows
    .slice(0, stageIndex)
    .reduce((s, r) => s + (r.durationMin || 0), 0);

  const mapQuery = encodeURIComponent(
    [event.venue, notes.address].filter(Boolean).join(" "),
  );

  const reorderBtns = (
    rows: unknown[],
    idx: number,
    label: string,
    onMove: (dir: -1 | 1) => void,
  ) => (
    <span className="flex shrink-0 items-center">
      <button
        type="button"
        aria-label={`${label}を上へ`}
        disabled={idx === 0 || FIXTURE_MODE}
        onClick={() => onMove(-1)}
        className="flex h-11 w-11 items-center justify-center disabled:opacity-25"
      >
        <ArrowUp size={16} aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`${label}を下へ`}
        disabled={idx === rows.length - 1 || FIXTURE_MODE}
        onClick={() => onMove(1)}
        className="flex h-11 w-11 items-center justify-center disabled:opacity-25"
      >
        <ArrowDown size={16} aria-hidden />
      </button>
    </span>
  );

  return (
    <>
      <BottomSheet title={event.title || "ライブ"} hero={false} top={16} onClose={onClose}>
        {/* This sheet carries a FAB (add item / add schedule row), so
            the body needs the taller N0-4 bottom clearance. */}
        <SheetBody fab>
          <div className="px-4 pt-2">
            {/* Header: close / share / edit only, on wide 48px tap
                targets with generous gaps so they are hard to
                mis-tap on a phone. */}
            <div className="flex items-center gap-2">
              <RoundIconButton label="閉じる" large onClick={onClose}>
                <X size={20} aria-hidden />
              </RoundIconButton>
              <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-1">
                <span className="text-[34px] font-bold leading-none tabular-nums">
                  {parts ? parts.day : "—"}
                </span>
                <span>
                  <span className="block text-[13px] font-semibold">
                    {parts ? `${parts.month}月 ${parts.weekdayLong}` : event.date}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--dim)]">
                    {event.kind || "ライブ"}
                  </span>
                </span>
              </div>
              <RoundIconButton
                label="画像で共有"
                large
                onClick={() => setShareOpen(true)}
              >
                <Share2 size={20} aria-hidden />
              </RoundIconButton>
              <RoundIconButton
                label="イベントを編集"
                large
                disabled={FIXTURE_MODE}
                onClick={onEditEvent}
              >
                <Pencil size={20} aria-hidden />
              </RoundIconButton>
            </div>

            {/* Info card */}
            <section
              aria-label="イベント情報"
              className="mt-3 rounded-[14px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]"
            >
              <h2 className="text-xl font-bold leading-snug">
                {event.title || "（無題）"}
              </h2>
              {notes.performers && (
                <p className="mt-1 text-[13px] text-[var(--dim)]">
                  {notes.performers}
                </p>
              )}
              <dl className="mt-3">
                {(event.openTime || event.startTime) && (
                  <div className="flex py-1">
                    <dt className="w-11 shrink-0 text-[13px] leading-5 text-[var(--dim)]">時間</dt>
                    <dd className="flex-1 text-[13px] leading-5 tabular-nums">
                      {[
                        event.openTime && `開場 ${event.openTime}`,
                        event.startTime && `開演 ${event.startTime}`,
                      ]
                        .filter(Boolean)
                        .join(" ・ ")}
                    </dd>
                  </div>
                )}
                {notes.price && (
                  <div className="flex py-1">
                    <dt className="w-11 shrink-0 text-[13px] leading-5 text-[var(--dim)]">料金</dt>
                    <dd className="min-w-0 flex-1 text-[13px] leading-5">{notes.price}</dd>
                  </div>
                )}
                {(event.venue || notes.address) && (
                  <div className="flex py-1">
                    <dt className="w-11 shrink-0 text-[13px] leading-5 text-[var(--dim)]">会場</dt>
                    <dd className="min-w-0 flex-1 text-[13px] leading-5">
                      {event.venue && <span className="block">{event.venue}</span>}
                      {notes.address && (
                        <span className="block text-[var(--dim)]">{notes.address}</span>
                      )}
                    </dd>
                  </div>
                )}
                {notes.memo && (
                  <div className="flex py-1">
                    <dt className="w-11 shrink-0 text-[13px] leading-5 text-[var(--dim)]">メモ</dt>
                    <dd className="min-w-0 flex-1 whitespace-pre-line text-[13px] leading-5">
                      {notes.memo}
                    </dd>
                  </div>
                )}
              </dl>
              {(event.venue || notes.address) && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Googleマップで会場を開く"
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--surface-warm)] text-sm font-semibold"
                >
                  <MapPin size={16} aria-hidden />
                  地図で開く
                </a>
              )}
            </section>

            {/* Tabs */}
            {tab === "setlist" ? (
              <div className="mt-4 flex items-center gap-2">
                <Segmented
                  label="表示切替"
                  className="min-w-[200px] flex-1"
                  options={[
                    { key: "setlist", label: "セットリスト" },
                    { key: "schedule", label: "進行表" },
                  ]}
                  value={tab}
                  onChange={(v) => setTab(v)}
                />
                <RoundIconButton
                  label="ステージ表示"
                  disabled={setlistRows.length === 0}
                  onClick={() => {
                    setStageIndex(0);
                    setStageMode(true);
                  }}
                >
                  <Play size={18} aria-hidden />
                </RoundIconButton>
                <RoundIconButton
                  label="並べ替え"
                  pressed={reorderSetlist}
                  active={reorderSetlist}
                  onClick={() => setReorderSetlist((v) => !v)}
                >
                  <ArrowUpDown size={18} aria-hidden />
                </RoundIconButton>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2">
                <Segmented
                  label="表示切替"
                  className="flex-1"
                  options={[
                    { key: "setlist", label: "セットリスト" },
                    { key: "schedule", label: "進行表" },
                  ]}
                  value={tab}
                  onChange={(v) => setTab(v)}
                />
                <RoundIconButton
                  label="並べ替え"
                  pressed={reorderSchedule}
                  active={reorderSchedule}
                  onClick={() => setReorderSchedule((v) => !v)}
                >
                  <ArrowUpDown size={18} aria-hidden />
                </RoundIconButton>
              </div>
            )}

            {tab === "setlist" ? (
              <section aria-label="セットリスト" className="mt-3">
                <p className="flex items-baseline gap-1.5">
                  <span className="text-[34px] font-bold leading-none tabular-nums">
                    {totalMin}
                  </span>
                  <span className="text-sm font-semibold">分</span>
                </p>
                <p className="mt-1.5 text-xs tabular-nums text-[var(--dim)]">
                  {summaryLine}
                </p>
                {setlistRows.length === 0 ? (
                  <div className="mt-3 rounded-[14px] bg-[var(--gap)] p-4">
                    <p className="text-sm font-semibold">まだ曲がありません</p>
                    <p className="mt-1 text-xs text-[var(--dim)]">
                      右下の＋から追加できます
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
                    <ol>
                      {setlistRows.map((row, idx) => {
                        const isSong = row.kind === "曲";
                        const ks = kindStyle(row.kind);
                        const memo = firstLine(row.notes);
                        const displayTitle = isSong
                          ? row.title || "（無題）"
                          : row.title || row.kind;
                        return (
                          <li
                            key={row.id}
                            className="border-b border-[var(--border)] last:border-b-0"
                          >
                            <div className="list-row -mx-4 grid min-h-[56px] grid-cols-[24px_40px_1fr_auto] items-center gap-2 px-4 py-1.5">
                              {setlistNumbers[idx] != null ? (
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-warm)] text-xs font-semibold tabular-nums text-[var(--ink-2)]">
                                  {setlistNumbers[idx]}
                                </span>
                              ) : (
                                <span aria-hidden className="h-6 w-6" />
                              )}
                              <span className="text-xs tabular-nums text-[var(--dim)]">
                                {setlistStarts[idx] ?? ""}
                              </span>
                              <button
                                type="button"
                                aria-label={`${row.title || row.kind}を編集`}
                                disabled={FIXTURE_MODE || reorderSetlist}
                                onClick={() => onEditSetlistRow(row)}
                                className="min-w-0 py-1 text-left disabled:opacity-100"
                              >
                                <span
                                  className="block truncate text-[15px]"
                                  style={{
                                    fontWeight: isSong ? 600 : 500,
                                    // Mock rule: the title itself carries
                                    // the kind ink only when the title IS
                                    // the kind name; a titled impro / MC
                                    // keeps the default ink and shows the
                                    // ■ kind line underneath instead.
                                    color: !isSong && displayTitle === row.kind ? ks.ink : undefined,
                                  }}
                                >
                                  {displayTitle}
                                </span>
                                {isSong ? (
                                  (row.key || row.tempo) && (
                                    <span className="mt-0.5 block truncate text-[11px] tabular-nums text-[var(--dim)]">
                                      {[row.key, row.tempo && `♩=${row.tempo.replace(/^♩=?\s*/, "")}`]
                                        .filter(Boolean)
                                        .join(" ・ ")}
                                    </span>
                                  )
                                ) : displayTitle !== row.kind ? (
                                  <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold" style={{ color: ks.ink }}>
                                    <span
                                      aria-hidden
                                      className="h-[7px] w-[7px] shrink-0 rounded-[2px]"
                                      style={{ background: ks.dot }}
                                    />
                                    {row.kind}
                                    {memo && (
                                      <span className="truncate font-normal text-[var(--dim)]">
                                        ・ {memo}
                                      </span>
                                    )}
                                  </span>
                                ) : memo ? (
                                  <span className="mt-0.5 block truncate text-[11px] text-[var(--dim)]">
                                    {memo}
                                  </span>
                                ) : null}
                              </button>
                              {reorderSetlist
                                ? reorderBtns(setlistRows, idx, row.title || row.kind, (dir) =>
                                    onSaveSetlist(move(setlistRows, idx, dir)),
                                  )
                                : row.durationMin > 0 && (
                                    <span className="w-9 text-right text-[13px] tabular-nums">
                                      {row.durationMin}分
                                    </span>
                                  )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </section>
            ) : (
              <section aria-label="進行表" className="mt-3">
                {scheduleSummary && (
                  <p className="text-xs tabular-nums text-[var(--dim)]">
                    {scheduleSummary}
                  </p>
                )}
                {scheduleRows.length === 0 ? (
                  <div className="mt-3 rounded-[14px] bg-[var(--gap)] p-4">
                    <p className="text-sm font-semibold">まだ進行がありません</p>
                    <p className="mt-1 text-xs text-[var(--dim)]">
                      右下の＋から追加できます
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 overflow-hidden rounded-[14px] bg-white px-4 py-2 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
                    <ol>
                      {scheduleDisplay.map(({ row, start }, idx) => {
                        const isOurs = row.label.includes("SONOYO");
                        const first = idx === 0;
                        const last = idx === scheduleDisplay.length - 1;
                        return (
                          <li key={row.id}>
                            <div className="list-row -mx-4 grid min-h-[52px] grid-cols-[44px_16px_1fr_auto] gap-2 px-4">
                              <span className="pt-3 text-[13px] font-semibold tabular-nums">
                                {start ?? "—"}
                              </span>
                              <span aria-hidden className="relative flex justify-center">
                                {!first && (
                                  <span className="absolute left-1/2 top-0 h-[14px] w-[2px] -translate-x-1/2 bg-[#e3e3e8]" />
                                )}
                                {!last && (
                                  <span className="absolute bottom-0 left-1/2 top-[24px] w-[2px] -translate-x-1/2 bg-[#e3e3e8]" />
                                )}
                                <span
                                  className="relative z-10 mt-[15px] h-[10px] w-[10px] rounded-full"
                                  style={{
                                    background: isOurs
                                      ? "var(--primary)"
                                      : "#c7c7cc",
                                  }}
                                />
                              </span>
                              <button
                                type="button"
                                aria-label={`${row.label || "項目"}を編集`}
                                disabled={FIXTURE_MODE || reorderSchedule}
                                onClick={() => onEditScheduleRow(row)}
                                className="min-w-0 py-2.5 text-left disabled:opacity-100"
                              >
                                {/* fig's ruling (Issue #4): long labels
                                    wrap instead of truncating; the 出番
                                    badge flows inline right after the
                                    label and wraps along with it. */}
                                <span
                                  className="block text-[15px] leading-snug"
                                  style={{ fontWeight: isOurs ? 700 : 400 }}
                                >
                                  {row.label || "（無題）"}
                                  {isOurs && (
                                    <span className="ml-1.5 inline-flex items-center gap-1 align-[-1px] text-[11px] font-bold text-[var(--kind-impro-ink)]">
                                      <span
                                        aria-hidden
                                        className="h-[7px] w-[7px] rounded-[2px] bg-[var(--kind-impro-dot)]"
                                      />
                                      出番
                                    </span>
                                  )}
                                </span>
                                {row.notes && (
                                  <span className="mt-0.5 block whitespace-pre-line text-xs leading-relaxed text-[var(--dim)]">
                                    {row.notes}
                                  </span>
                                )}
                              </button>
                              {reorderSchedule
                                ? reorderBtns(scheduleRows, idx, row.label || "項目", (dir) =>
                                    onSaveSchedule(move(scheduleRows, idx, dir)),
                                  )
                                : row.durationMin > 0 && (
                                    <span className="pt-3 text-right text-xs tabular-nums text-[var(--dim)]">
                                      {row.durationMin}分
                                    </span>
                                  )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </section>
            )}
          </div>
        </SheetBody>
        <Fab
          label={tab === "setlist" ? "項目を追加" : "進行を追加"}
          onClick={tab === "setlist" ? onOpenAddMenu : onAddSchedule}
        />
      </BottomSheet>

      {/* Stage view: full-screen white overlay */}
      {stageMode && stageRow && (
        <div className="fixed inset-0 z-[56] overflow-y-auto bg-white">
          <div
            className="mx-auto flex min-h-full w-full max-w-[720px] flex-col px-5"
            style={{
              paddingBottom: "calc(24px + var(--bar-clear))",
            }}
          >
            <div className="flex items-center gap-3 pt-safe">
              <div className="flex items-baseline gap-3 pt-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                  Now
                </span>
                <span className="text-[13px] tabular-nums text-[var(--dim)]">
                  {stageIndex + 1} / {setlistRows.length} · 経過{" "}
                  {fmtElapsed(stageElapsed)}
                </span>
              </div>
              <button
                type="button"
                aria-label="ステージ表示を閉じる"
                onClick={() => setStageMode(false)}
                className="ml-auto flex h-11 w-11 items-center justify-center text-[var(--dim)]"
              >
                <X size={22} aria-hidden />
              </button>
            </div>

            <button
              type="button"
              aria-label="タップで次へ"
              onClick={() =>
                setStageIndex((i) => Math.min(i + 1, setlistRows.length - 1))
              }
              className="mt-10 block w-full text-left"
            >
              {stageRow.kind !== "曲" && (
                <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
                  {stageRow.kind}
                </span>
              )}
              <span className="block text-4xl font-bold leading-tight lg:text-[56px]">
                {setlistMainText(stageRow).text || stageRow.kind}
              </span>
              <span className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[15px] tabular-nums text-[var(--dim)]">
                {stageRow.key && <span>Key: {stageRow.key}</span>}
                {stageRow.tempo && <span>♩= {stageRow.tempo}</span>}
                {stageRow.durationMin > 0 && (
                  <span>{fmtMinutes(stageRow.durationMin)}</span>
                )}
              </span>
            </button>

            {stageRow.gearNotes && (
              <div className="mt-8 border-t border-[var(--border)] pt-4">
                <p className="whitespace-pre-line text-[15px] leading-relaxed">
                  {stageRow.gearNotes}
                </p>
              </div>
            )}

            {stageNextRow && (
              <div className="mt-8 flex items-baseline gap-3 border-t border-[var(--border)] pt-4">
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
                  Next
                </span>
                <span className="min-w-0 truncate text-[15px] font-medium">
                  {setlistMainText(stageNextRow).text || stageNextRow.kind}
                </span>
              </div>
            )}

            <div className="mt-auto pt-10">
              <div className="flex gap-3 pb-2">
                <button
                  type="button"
                  aria-label="前の項目"
                  disabled={stageIndex === 0}
                  onClick={() => setStageIndex((i) => Math.max(i - 1, 0))}
                  className="flex h-14 flex-1 items-center justify-center rounded-[10px] bg-[var(--surface-warm)] font-medium disabled:opacity-30"
                >
                  ‹ 前
                </button>
                <button
                  type="button"
                  aria-label="次の項目"
                  disabled={stageIndex >= setlistRows.length - 1}
                  onClick={() =>
                    setStageIndex((i) => Math.min(i + 1, setlistRows.length - 1))
                  }
                  className="flex h-14 flex-1 items-center justify-center rounded-[10px] bg-[var(--surface-warm)] font-medium disabled:opacity-30"
                >
                  次 ›
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {shareOpen && (
        <ShareImageSheet
          event={event}
          setlistRows={setlistRows}
          scheduleRows={scheduleRows}
          performers={notes.performers}
          address={notes.address}
          price={notes.price}
          onClose={() => setShareOpen(false)}
        />
      )}
    </>
  );
}

/** The setlist 「＋ 追加」 menu (曲を追加 / MC / 繋ぎ / インプロ),
 * ported from the previous UI onto the hero sheet shell. */
export function AddMenuSheet({
  onClose,
  onPickSong,
  onPickKind,
}: {
  onClose: () => void;
  onPickSong: () => void;
  onPickKind: (kind: string) => void;
}) {
  const rowCls =
    "flex min-h-[52px] w-full items-center py-2 text-left text-[15px] disabled:opacity-40";
  return (
    <BottomSheet title="追加" onClose={onClose} zClass="z-[55]">
      <SheetBody>
        <div className="px-4 pt-2">
          <button
            type="button"
            aria-label="曲を追加"
            disabled={FIXTURE_MODE}
            onClick={onPickSong}
            className={rowCls}
          >
            曲を追加
          </button>
          {["MC", "繋ぎ", "インプロ"].map((kind) => (
            <button
              key={kind}
              type="button"
              aria-label={`${kind}を追加`}
              disabled={FIXTURE_MODE}
              onClick={() => onPickKind(kind)}
              className={rowCls}
            >
              {kind}を追加
            </button>
          ))}
        </div>
      </SheetBody>
    </BottomSheet>
  );
}
