// Date / time / money formatting helpers shared by every screen.
// Moved out of the old single-file App without behavior changes,
// plus the date-block helpers the rebuilt design needs.

import type { SetlistRow } from "./types";

export function fmtYen(n: number): string {
  return `¥${Math.round(n).toLocaleString("ja-JP")}`;
}

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

export function fmtDateLabel(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date || "日付未定";
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = new Intl.DateTimeFormat("ja-JP", { weekday: "short" }).format(dt);
  return `${m}/${d}(${wd})`;
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
  /** One-kanji weekday: 日 月 火 水 木 金 土. */
  weekday: string;
  /** Mock-style caption weekday: 日曜 月曜 … */
  weekdayLong: string;
}

export function dateParts(date: string): DateParts | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat("ja-JP", { weekday: "short" }).format(dt);
  return { year: y, month: m, day: d, weekday, weekdayLong: `${weekday}曜` };
}

/** "2026年12月" group heading for the lives list. */
export function fmtMonthHeading(date: string): string {
  const p = dateParts(date);
  if (!p) return "日付未定";
  return `${p.year}年${p.month}月`;
}

/** "12/13" short date for fee rows. */
export function fmtMD(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const [, m = "01", d = "01"] = date.split("-");
  return `${Number(m)}/${Number(d)}`;
}

export function fmtMinutes(min: number): string {
  if (min <= 0) return "0分";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h > 0) return m > 0 ? `${h}時間${m}分` : `${h}時間`;
  return `${Math.round(min)}分`;
}

export function fmtElapsed(min: number): string {
  const totalSec = Math.round(min * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function addMinutesToTime(time: string, min: number): string | null {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + Math.round(min);
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mm = String(wrapped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function renumber<T extends { position: number }>(rows: T[]): T[] {
  return rows.map((r, i) => ({ ...r, position: i + 1 }));
}

export function todayLocalStr(): string {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

export function firstLine(text: string): string {
  return text.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
}

// What a setlist row shows in its title column (stage view). Non-song
// rows whose title is empty or just repeats the kind name show nothing
// here; their memo's first line shows in gray instead.
export function setlistMainText(row: SetlistRow): { text: string; gray: boolean } {
  if (row.kind === "曲") return { text: row.title || "（無題）", gray: false };
  if (row.title && row.title !== row.kind) return { text: row.title, gray: false };
  const memo = firstLine(row.notes);
  return memo ? { text: memo, gray: true } : { text: "", gray: true };
}
