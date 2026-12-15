// Idea helpers for the new ideas schema:
// { id, title, detail, tags (space-separated), createdAt, updatedAt }.
// Display order is updatedAt, newest first — the new schema has no
// position column.

import type { IdeaRow } from "./types";

/** Split a stored tag string into tag names. Separators are spaces
 * (the storage format), with commas / 、 also accepted on input; a
 * leading "#" is stripped. De-duplicated, order preserved. */
export function parseTags(tags: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of tags.split(/[\s、,]+/)) {
    const t = part.replace(/^#/, "").trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

/** What the form saves back: tag names joined by a single space. */
export function normalizeTags(tags: string): string {
  return parseTags(tags).join(" ");
}

/** Newest-first by updatedAt; ties fall back to createdAt, then id,
 * so the order is stable across saves. */
export function sortIdeas(rows: IdeaRow[]): IdeaRow[] {
  return [...rows].sort((a, b) => {
    if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
}

/** "2026/12/8 22:10" in viewer-local time (idea sheet footer). */
export function fmtStampFull(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}
