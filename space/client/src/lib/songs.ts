// Song master (data.songs) and past-song reuse helpers, moved out of
// the old single-file App without behavior changes. One master record
// per version of a song; setlist rows are copies taken from the
// master, and neither side ever writes back into the other.

import type { Dataset, SetlistRow, SongRow } from "./types";

/** Songs are grouped by a normalized title (trim, full/half-width
 * unified via NFKC, case-insensitive). The sheet data itself is never
 * merged or rewritten; grouping exists only for picker display. */
export function normalizeTitleKey(title: string): string {
  return title.normalize("NFKC").trim().toLowerCase();
}

/** Search matching additionally ignores the katakana/hiragana distinction. */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60),
    );
}

/** Display/storage order: by title reading order (Japanese collation),
 * versions of the same title adjacent, then by duration. Positions
 * are renumbered to match. */
export function sortSongs(rows: SongRow[]): SongRow[] {
  const sorted = [...rows].sort((a, b) => {
    const t = a.title.localeCompare(b.title, "ja");
    if (t !== 0) return t;
    const v = a.version.localeCompare(b.version, "ja");
    if (v !== 0) return v;
    return a.durationMin - b.durationMin;
  });
  return sorted.map((r, i) => ({ ...r, position: i + 1 }));
}

/** The values that distinguish one version of a song from another. */
export function songVersionSig(
  title: string,
  key: string,
  tempo: string,
  durationMin: number,
  gearNotes: string,
): string {
  return [normalizeTitleKey(title), key, tempo, String(durationMin), gearNotes].join(
    "\u0001",
  );
}

/** Seed the master from every event's 曲 rows. Idempotent: records
 * whose title+version signature already exists in the master are
 * skipped, and ids are derived from the source setlist row, so
 * re-running changes nothing. Used by the manual 「セットリストから
 * 取り込む」 recovery. */
export function buildSongSeed(setlist: SetlistRow[], existing: SongRow[]): SongRow[] {
  const seen = new Set(
    existing.map((s) =>
      songVersionSig(s.title, s.key, s.tempo, s.durationMin, s.gearNotes),
    ),
  );
  const added: SongRow[] = [];
  for (const r of setlist) {
    if (r.kind !== "曲") continue;
    const sig = songVersionSig(r.title, r.key, r.tempo, r.durationMin, r.gearNotes);
    if (seen.has(sig)) continue;
    seen.add(sig);
    added.push({
      id: `sg_${r.id}`,
      position: 0,
      title: r.title,
      version: "",
      key: r.key,
      tempo: r.tempo,
      durationMin: r.durationMin,
      gearNotes: r.gearNotes,
      notes: r.notes,
    });
  }
  return sortSongs([...existing, ...added]);
}

/** A master record shaped as a setlist row, for the add-form prefill.
 * Only the field values are used; the saved row gets a fresh id. */
export function songToSetlistRow(s: SongRow): SetlistRow {
  return {
    id: s.id,
    eventId: "",
    position: 0,
    kind: "曲",
    title: s.title,
    key: s.key,
    tempo: s.tempo,
    durationMin: s.durationMin,
    gearNotes: s.gearNotes,
    notes: s.notes,
  };
}

// ---- Session(river) exclusion ----
// The songs sheet keeps a "Session(river)" record, but per DESIGN.md
// it is not a repertoire song: the song list never shows it. The
// record itself is never deleted or rewritten by this filter — it
// only narrows what the list renders (saves carry the full master).
const SESSION_RIVER_TITLE = "Session(river)";

export function isSessionRiver(title: string): boolean {
  return normalizeTitleKey(title) === normalizeTitleKey(SESSION_RIVER_TITLE);
}

export function visibleSongs(rows: SongRow[]): SongRow[] {
  return rows.filter((s) => !isSessionRiver(s.title));
}

// ---- Past-song reuse (client-only view over the dataset) ----

export interface PastSongVersion {
  row: SetlistRow;
  eventDate: string;
}

export interface PastSongGroup {
  key: string;
  title: string;
  representative: PastSongVersion;
  /** Distinct versions, most recently used first. */
  versions: PastSongVersion[];
}

export function buildPastSongGroups(data: Dataset): PastSongGroup[] {
  const dateByEvent = new Map(data.events.map((e) => [e.id, e.date]));
  const byKey = new Map<string, PastSongVersion[]>();
  for (const row of data.setlist) {
    if (row.kind !== "曲") continue;
    const key = normalizeTitleKey(row.title);
    if (!key) continue;
    const entry: PastSongVersion = {
      row,
      eventDate: dateByEvent.get(row.eventId) ?? "",
    };
    const arr = byKey.get(key);
    if (arr) arr.push(entry);
    else byKey.set(key, [entry]);
  }
  const groups: PastSongGroup[] = [];
  for (const [key, all] of byKey) {
    const sorted = [...all].sort((a, b) =>
      a.eventDate === b.eventDate
        ? b.row.position - a.row.position
        : a.eventDate < b.eventDate
          ? 1
          : -1,
    );
    const rep = sorted[0];
    if (!rep) continue;
    // A "version" differs when key / tempo / duration / gear notes
    // differ; rows identical on those four count as one version.
    const seen = new Map<string, PastSongVersion>();
    for (const v of sorted) {
      const sig = [
        v.row.key,
        v.row.tempo,
        String(v.row.durationMin),
        v.row.gearNotes,
      ].join("\u0001");
      if (!seen.has(sig)) seen.set(sig, v);
    }
    groups.push({
      key,
      title: rep.row.title,
      representative: rep,
      versions: [...seen.values()],
    });
  }
  groups.sort((a, b) => {
    const da = a.representative.eventDate;
    const db = b.representative.eventDate;
    if (da !== db) return da < db ? 1 : -1;
    return a.title < b.title ? -1 : a.title > b.title ? 1 : 0;
  });
  return groups;
}
