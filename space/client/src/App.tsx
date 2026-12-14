import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  House,
  Download,
  ExternalLink,
  Lightbulb,
  ListMusic,
  MapPin,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShoppingBag,
  Unlink,
  X,
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { FIXTURE_MODE, FIXTURE_PROBES, FIXTURE_VIEW } from "./fixture";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Dataset = NonNullable<State["data"]>;
type EventRow = Dataset["events"][number];
type SetlistRow = Dataset["setlist"][number];
type ScheduleRow = Dataset["schedule"][number];
type SongRow = NonNullable<Dataset["songs"]>[number];
type IdeaRow = NonNullable<Dataset["ideas"]>[number];
type MerchState = ApiResponse<typeof api, "getMerchState">;
type MerchDataset = NonNullable<MerchState["data"]>;
type MerchProductRow = MerchDataset["products"][number];
type MerchSaleRow = MerchDataset["sales"][number];

const FEE_STATUSES = ["未定", "確定", "受領済"] as const;

function fmtYen(n: number): string {
  return `¥${Math.round(n).toLocaleString("ja-JP")}`;
}

const EVENT_KINDS = ["ライブ", "本録音", "リハーサル", "その他"];
const SETLIST_KINDS = ["曲", "MC", "繋ぎ", "インプロ", "休憩", "その他"];
const SCHEDULE_KINDS = ["入り", "サウンドチェック", "本番", "その他"];

// Style 02 category labels: tiny uppercase English.
const EVENT_KIND_EN: Record<string, string> = {
  ライブ: "LIVE",
  本録音: "RECORDING",
  リハーサル: "REHEARSAL",
  その他: "EVENT",
};
const SETLIST_KIND_ABBR: Record<string, string> = {
  MC: "MC",
  繋ぎ: "繋ぎ",
  インプロ: "インプロ",
  休憩: "BREAK",
  その他: "OTHER",
};

function uid(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

function fmtDateLabel(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date || "日付未定";
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = new Intl.DateTimeFormat("ja-JP", { weekday: "short" }).format(dt);
  return `${m}/${d}(${wd})`;
}

function fmtDateEn(date: string): { md: string; wd: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = new Intl.DateTimeFormat("en-US", { weekday: "short" })
    .format(dt)
    .toUpperCase();
  return { md: `${m}/${d}`, wd };
}

function fmtMinutes(min: number): string {
  if (min <= 0) return "0分";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h > 0) return m > 0 ? `${h}時間${m}分` : `${h}時間`;
  return `${Math.round(min)}分`;
}

function fmtElapsed(min: number): string {
  const totalSec = Math.round(min * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function addMinutesToTime(time: string, min: number): string | null {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + Math.round(min);
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mm = String(wrapped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function renumber<T extends { position: number }>(rows: T[]): T[] {
  return rows.map((r, i) => ({ ...r, position: i + 1 }));
}

function todayLocalStr(): string {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

function firstLine(text: string): string {
  return text.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
}

// Idea tags are stored as one comma-separated string in the sheet.
// parseTags splits it for display/filtering; normalizeTags is what the
// form saves back (trimmed, de-duplicated, ", "-joined).
function parseTags(tags: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of tags.split(",")) {
    const t = part.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function normalizeTags(tags: string): string {
  return parseTags(tags).join(", ");
}

// What a setlist row shows in its title column. Non-song rows whose title
// is empty or just repeats the kind name show nothing here (the kind
// abbreviation sits inline ahead of this text); their memo's first line
// shows in gray instead. This removes the old "MC MC" duplication.
function setlistMainText(row: SetlistRow): { text: string; gray: boolean } {
  if (row.kind === "曲") return { text: row.title || "（無題）", gray: false };
  if (row.title && row.title !== row.kind) return { text: row.title, gray: false };
  const memo = firstLine(row.notes);
  return memo ? { text: memo, gray: true } : { text: "", gray: true };
}

// ---- Past-song reuse (client-only view over the dataset) ----
// Songs are grouped by a normalized title (trim, full/half-width unified
// via NFKC, case-insensitive). The sheet data itself is never merged or
// rewritten; this grouping exists only for the picker display.

function normalizeTitleKey(title: string): string {
  return title.normalize("NFKC").trim().toLowerCase();
}

// Search matching additionally ignores the katakana/hiragana distinction.
function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60),
    );
}

function fmtMD(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const [, m = "01", d = "01"] = date.split("-");
  return `${m}/${d}`;
}

// Idea updated_at is an ISO timestamp; show it viewer-local as M/D HH:MM.
function fmtUpdatedAt(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

interface PastSongVersion {
  row: SetlistRow;
  eventDate: string;
}

interface PastSongGroup {
  key: string;
  title: string;
  representative: PastSongVersion;
  /** Distinct versions, most recently used first. */
  versions: PastSongVersion[];
}

function buildPastSongGroups(data: Dataset): PastSongGroup[] {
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

// ---- Song master (data.songs) ----
// One record per version of a song. Setlist rows are copies taken from
// the master; neither side ever writes back into the other.

/** Display/storage order: by title reading order (Japanese collation),
 * versions of the same title adjacent, then by duration. Positions are
 * renumbered to match. */
function sortSongs(rows: SongRow[]): SongRow[] {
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
function songVersionSig(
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

/** Seed the master from every event's 曲 rows. Idempotent: records whose
 * title+version signature already exists in the master are skipped, and
 * ids are derived from the source setlist row, so re-running changes
 * nothing. Used by the manual 「セットリストから取り込む」 recovery. */
function buildSongSeed(setlist: SetlistRow[], existing: SongRow[]): SongRow[] {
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
function songToSetlistRow(s: SongRow): SetlistRow {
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

type ModalState =
  | { type: "event-new" }
  | { type: "event-edit"; event: EventRow }
  | { type: "event-delete"; event: EventRow }
  | { type: "setlist-new"; kind: string; prefill?: SetlistRow; fromPickerNew?: boolean; fromPicker?: boolean; fromMenu?: boolean }
  | { type: "setlist-edit"; row: SetlistRow }
  | { type: "setlist-delete"; row: SetlistRow }
  | { type: "schedule-new" }
  | { type: "schedule-edit"; row: ScheduleRow }
  | { type: "schedule-delete"; row: ScheduleRow }
  | { type: "song-new" }
  | { type: "song-edit"; song: SongRow }
  | { type: "fee-edit"; event: EventRow }
  | { type: "fee-picker" }
  | { type: "fee-new"; event: EventRow }
  | { type: "products" }
  | { type: "sale-new" }
  | { type: "sale-edit"; sale: MerchSaleRow }
  | { type: "idea-new" }
  | { type: "idea-edit"; idea: IdeaRow }
  | null;

const CONTAINER = "mx-auto w-full max-w-[720px] px-5 lg:max-w-[1040px]";

export function App() {
  const queryClient = useQueryClient();
  // Fixture mode uses its own query namespace so the production cache is
  // never read or written while verifying.
  const stateQueryKey = FIXTURE_MODE ? ["state", "fixture"] : ["state"];
  const stateQuery = useQuery({
    queryKey: stateQueryKey,
    queryFn: () => api.getState({}),
    refetchInterval: (q) => {
      const s = q.state.data?.syncStatus;
      return s === "setting_up" || s === "pulling" || s === "pushing" ? 4000 : false;
    },
  });
  const state = stateQuery.data;
  const data: Dataset = state?.data ?? { events: [], setlist: [], schedule: [] };

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [tab, setTab] = useState<"setlist" | "schedule">("setlist");
  const [stageMode, setStageMode] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [modal, setModal] = useState<ModalState>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState("");
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [showUnlink, setShowUnlink] = useState(false);
  const [eventListOpen, setEventListOpen] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  // Desktop (1024px+) starts with the memo expanded; phones start closed.
  const [notesOpen, setNotesOpen] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches,
  );
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [pastPickerOpen, setPastPickerOpen] = useState(false);
  const [reorderSetlist, setReorderSetlist] = useState(false);
  const [reorderSchedule, setReorderSchedule] = useState(false);
  // Style 02 L0-4: the fixed header's rule is shown only while page
  // content is scrolled underneath it, never at rest at the top.
  const [headerScrolled, setHeaderScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setHeaderScrolled(window.scrollY > 0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // Pages: the home screen is the initial view (no hash, or #home).
  // Sub-pages live at hashes (#events / #songs / #merch / #ideas) so
  // they can be deep-linked (and captured separately in audits).
  // 物販 and ギャラ share one merged page at #merch, split by a
  // second-level tab （物販 | ギャラ）; the legacy #fees hash opens
  // the same page with the ギャラ tab selected.
  // Sub-pages render under the shared header + page tabs;
  // home shows neither the tab bar nor a header sync status — its
  // sync status sits at the bottom of the home page instead, and it
  // is the only place the sync status appears. Switching is instant
  // and the browser/swipe back gesture still walks the hash history.
  // Home is not a tab: sub-pages reach it via the House icon button
  // at the left end of the tab bar instead. The tab bar row is five
  // equal flex-1 slots — the home button plus the four sub-page tabs
  // — and nothing else. Sheet-link operations live in the home page's
  // シート連携 section at the bottom, not in any header menu.
  // The tabs are icon-only (plan F).
  type Page = "home" | "events" | "songs" | "merch" | "ideas";
  type MerchSection = "merch" | "fees";
  const pageFromHash = (): Page => {
    if (typeof window === "undefined") return "home";
    const h = window.location.hash;
    if (h === "#fees") return "merch";
    return h === "#events" ||
      h === "#songs" ||
      h === "#merch" ||
      h === "#ideas"
      ? (h.slice(1) as Page)
      : "home";
  };
  const sectionFromHash = (): MerchSection | null => {
    if (typeof window === "undefined") return null;
    const h = window.location.hash;
    if (h === "#fees") return "fees";
    if (h === "#merch") return "merch";
    return null;
  };
  const [page, setPage] = useState<Page>(() => {
    const fromHash = pageFromHash();
    if (fromHash !== "home") return fromHash;
    // Fixture captures that name a view state target the events page;
    // land there directly so existing probe URLs keep working.
    if (
      FIXTURE_MODE &&
      (FIXTURE_PROBES.size > 0 ||
        FIXTURE_VIEW.tab != null ||
        FIXTURE_VIEW.stage != null ||
        FIXTURE_VIEW.modal != null ||
        FIXTURE_VIEW.picker != null ||
        FIXTURE_VIEW.sort ||
        FIXTURE_VIEW.memo)
    ) {
      return "events";
    }
    return "home";
  });

  // Which side of the merged 物販・ギャラ page is showing. The hash
  // picks it on load and on later hash navigation (#fees → ギャラ,
  // #merch → 物販）; the in-page tab switches it without touching
  // the hash.
  const [merchSection, setMerchSection] = useState<MerchSection>(
    () =>
      sectionFromHash() ??
      (FIXTURE_MODE && FIXTURE_VIEW.mtab === "fees" ? "fees" : "merch"),
  );

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash());
      const s = sectionFromHash();
      if (s) setMerchSection(s);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const openPage = (p: Page) => {
    if (p === "home") {
      goHome();
      return;
    }
    window.location.hash = p;
    setPage(p);
  };
  const goHome = () => {
    window.history.pushState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    setPage("home");
  };

  const sortedEvents = useMemo(
    () =>
      [...data.events].sort((a, b) =>
        (a.date || "9999") < (b.date || "9999") ? -1 : 1,
      ),
    [data.events],
  );

  useEffect(() => {
    if (selectedEventId && !data.events.some((e) => e.id === selectedEventId)) {
      setSelectedEventId(null);
    }
    if (!selectedEventId && sortedEvents.length > 0) {
      const todayStr = todayLocalStr();
      const next =
        sortedEvents.find((e) => e.date >= todayStr) ??
        sortedEvents[sortedEvents.length - 1];
      if (next) setSelectedEventId(next.id);
    }
  }, [data.events, selectedEventId, sortedEvents]);

  // Reset per-event view state whenever the event changes.
  useEffect(() => {
    setNotesOpen(
      typeof window !== "undefined" &&
        window.matchMedia("(min-width: 1024px)").matches,
    );
    setStageIndex(0);
    setStageMode(false);
    setAddMenuOpen(false);
    setPastPickerOpen(false);
    setReorderSetlist(false);
    setReorderSchedule(false);
  }, [selectedEventId]);

  // Fixture mode: mark the tab title so captures are unmistakably fake data.
  useEffect(() => {
    if (!FIXTURE_MODE) return;
    const prev = document.title;
    document.title = `[検証] ${prev}`;
    return () => {
      document.title = prev;
    };
  }, []);

  const selectedEvent =
    sortedEvents.find((e) => e.id === selectedEventId) ?? null;
  const selectedIndex = sortedEvents.findIndex((e) => e.id === selectedEventId);
  const prevEvent =
    selectedIndex > 0 ? sortedEvents[selectedIndex - 1] : undefined;
  const nextEvent =
    selectedIndex >= 0 && selectedIndex < sortedEvents.length - 1
      ? sortedEvents[selectedIndex + 1]
      : undefined;

  const todayStr = todayLocalStr();
  const upcomingEvents = sortedEvents.filter((e) => (e.date || "9999") >= todayStr);
  const pastEvents = sortedEvents
    .filter((e) => (e.date || "") < todayStr)
    .reverse();

  const setlistRows = useMemo(
    () =>
      selectedEvent
        ? data.setlist
            .filter((r) => r.eventId === selectedEvent.id)
            .sort((a, b) => a.position - b.position)
        : [],
    [data.setlist, selectedEvent],
  );
  const scheduleRows = useMemo(
    () =>
      selectedEvent
        ? data.schedule
            .filter((r) => r.eventId === selectedEvent.id)
            .sort((a, b) => a.position - b.position)
        : [],
    [data.schedule, selectedEvent],
  );

  // Past-song reuse: groups over every event's songs, plus the set of
  // normalized titles already present in the selected event.
  const pastSongGroups = useMemo(
    () => buildPastSongGroups(data),
    [data],
  );
  const currentSongKeys = useMemo(
    () =>
      new Set(
        setlistRows
          .filter((r) => r.kind === "曲")
          .map((r) => normalizeTitleKey(r.title))
          .filter((k) => k.length > 0),
      ),
    [setlistRows],
  );

  useEffect(() => {
    if (stageIndex > setlistRows.length - 1) {
      setStageIndex(Math.max(0, setlistRows.length - 1));
    }
  }, [setlistRows.length, stageIndex]);

  // Fixture-mode view state: `?probe=` surfaces and the `tab` / `stage` /
  // `modal` / `sort` / `memo` params select the exact display state for a
  // capture. Fixture mode only; production rendering never reads them.
  const viewApplied = useRef(false);
  useEffect(() => {
    if (!FIXTURE_MODE || viewApplied.current) return;
    if (!state?.data || !selectedEventId) return;
    viewApplied.current = true;
    const view = FIXTURE_VIEW;
    if (FIXTURE_PROBES.has("sheet")) setEventListOpen(true);
    if (FIXTURE_PROBES.has("menu")) setAddMenuOpen(true);
    if (view.picker) setPastPickerOpen(true);
    if (FIXTURE_PROBES.has("memo") || view.memo) setNotesOpen(true);
    if (view.sort) {
      setReorderSetlist(true);
      setReorderSchedule(true);
    }
    const tabWanted =
      view.tab ??
      (FIXTURE_PROBES.has("schedule")
        ? "schedule"
        : FIXTURE_PROBES.has("stage")
          ? "setlist"
          : null);
    if (tabWanted) setTab(tabWanted);
    const stageWanted =
      view.stage ?? (FIXTURE_PROBES.has("stage") ? 1 : null);
    if (stageWanted != null) {
      setTab("setlist");
      setStageMode(true);
      setStageIndex(stageWanted - 1);
    }
    if (view.modal) {
      const ev = data.events.find((e) => e.id === selectedEventId);
      if (view.modal === "event" && ev) {
        setModal({ type: "event-edit", event: ev });
      } else if (view.modal === "new") {
        setModal({ type: "setlist-new", kind: "曲" });
      } else if (view.modal === "copy") {
        const master = data.songs?.[0];
        const g = pastSongGroups[0];
        const prefill = master
          ? songToSetlistRow(master)
          : g?.representative.row;
        if (prefill) {
          setModal({ type: "setlist-new", kind: "曲", prefill });
        }
      } else if (view.modal.startsWith("edit:")) {
        const row = setlistRows[Number(view.modal.slice(5)) - 1];
        if (row) setModal({ type: "setlist-edit", row });
      } else if (view.modal.startsWith("sched:")) {
        const row = scheduleRows[Number(view.modal.slice(6)) - 1];
        if (row) setModal({ type: "schedule-edit", row });
      }
    }
    if (view.fee === "picker") {
      setModal({ type: "fee-picker" });
    } else if (view.fee === "new") {
      const target = data.events.find((e) => !e.feeRecorded);
      if (target) setModal({ type: "fee-new", event: target });
    } else if (view.fee === "edit") {
      const target = data.events.find((e) => e.feeRecorded);
      if (target) setModal({ type: "fee-edit", event: target });
    }
    if (view.idea === "new") {
      setModal({ type: "idea-new" });
    } else if (view.idea === "edit") {
      const target = [...(data.ideas ?? [])].sort((a, b) =>
        a.updatedAt < b.updatedAt ? 1 : -1,
      )[0];
      if (target) setModal({ type: "idea-edit", idea: target });
    }
  }, [
    state?.data,
    selectedEventId,
    data.events,
    setlistRows,
    scheduleRows,
    pastSongGroups,
  ]);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: stateQueryKey });
  const onErr = (e: Error) => setNotice(e.message);

  const saveMut = useMutation({
    mutationFn: async (next: Dataset) => await api.saveData({ data: next }),
    onSuccess: invalidate,
    onError: onErr,
    onSettled: invalidate,
  });
  const pushMut = useMutation({
    mutationFn: async () => await api.requestPush({}),
    onSuccess: invalidate,
    onError: onErr,
    onSettled: invalidate,
  });
  const pullMut = useMutation({
    mutationFn: async () => await api.requestPull({}),
    onSuccess: invalidate,
    onError: onErr,
  });
  const setupMut = useMutation({
    mutationFn: async () => await api.requestSetup({}),
    onSuccess: invalidate,
    onError: onErr,
  });
  const linkMut = useMutation({
    mutationFn: async (v: string) =>
      await api.linkSheet({ spreadsheetIdOrUrl: v }),
    onSuccess: () => {
      setLinkInput("");
      setShowLinkForm(false);
      invalidate();
    },
    onError: onErr,
  });
  const unlinkMut = useMutation({
    mutationFn: async () => await api.unlinkSheet({}),
    onSuccess: () => {
      setShowUnlink(false);
      setSelectedEventId(null);
      invalidate();
    },
    onError: onErr,
  });

  // Merch tabs (商品リスト / 販売履歴 in the main sheet): their own
  // query namespace + sync lifecycle, mirroring the main dataset's.
  const merchQueryKey = FIXTURE_MODE
    ? ["merch-state", "fixture"]
    : ["merch-state"];
  const merchQuery = useQuery({
    queryKey: merchQueryKey,
    queryFn: () => api.getMerchState({}),
    refetchInterval: (q) => {
      const s = q.state.data?.syncStatus;
      return s === "setting_up" || s === "pulling" || s === "pushing"
        ? 4000
        : false;
    },
  });
  const merchState = merchQuery.data;
  const merchData: MerchDataset = merchState?.data ?? { products: [], sales: [] };
  const invalidateMerch = () =>
    queryClient.invalidateQueries({ queryKey: merchQueryKey });
  const merchSaveMut = useMutation({
    mutationFn: async (next: MerchDataset) =>
      await api.saveMerchData({ data: next }),
    onSuccess: invalidateMerch,
    onError: onErr,
    onSettled: invalidateMerch,
  });
  const merchPullMut = useMutation({
    mutationFn: async () => await api.requestMerchPull({}),
    onSuccess: invalidateMerch,
    onError: onErr,
  });
  const merchPushMut = useMutation({
    mutationFn: async () => await api.requestMerchPush({}),
    onSuccess: invalidateMerch,
    onError: onErr,
    onSettled: invalidateMerch,
  });
  const saveMerch = (next: MerchDataset) => {
    merchSaveMut.mutate({
      products: renumber(
        [...next.products].sort((a, b) => a.position - b.position),
      ),
      sales: renumber([...next.sales].sort((a, b) => a.position - b.position)),
    });
  };

  // First open with a linked sheet but no cache yet: pull once.
  const autoPulledFor = useRef<string | null>(null);
  useEffect(() => {
    if (
      state?.linked &&
      state.data == null &&
      state.spreadsheetId &&
      (state.syncStatus === "idle" || state.syncStatus === "error") &&
      autoPulledFor.current !== state.spreadsheetId
    ) {
      autoPulledFor.current = state.spreadsheetId;
      pullMut.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.linked, state?.data, state?.spreadsheetId, state?.syncStatus]);

  // Same first-open pull for the merch sheet.
  const merchAutoPulledFor = useRef<string | null>(null);
  useEffect(() => {
    if (
      merchState?.linked &&
      merchState.data == null &&
      merchState.spreadsheetId &&
      (merchState.syncStatus === "idle" || merchState.syncStatus === "error") &&
      merchAutoPulledFor.current !== merchState.spreadsheetId
    ) {
      merchAutoPulledFor.current = merchState.spreadsheetId;
      merchPullMut.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    merchState?.linked,
    merchState?.data,
    merchState?.spreadsheetId,
    merchState?.syncStatus,
  ]);

  // Fixture mode only: `&sale=new|edit` opens the sale form and
  // `&mtab=products` opens the products modal, once the fixture merch
  // data is available (capture aids; no production effect).
  const merchViewApplied = useRef(false);
  useEffect(() => {
    if (!FIXTURE_MODE || merchViewApplied.current) return;
    if (!FIXTURE_VIEW.sale && FIXTURE_VIEW.mtab !== "products") return;
    if (!merchState?.data) return;
    merchViewApplied.current = true;
    if (FIXTURE_VIEW.mtab === "products") {
      setModal({ type: "products" });
    } else if (FIXTURE_VIEW.sale === "new") {
      setModal({ type: "sale-new" });
    } else if (FIXTURE_VIEW.sale === "edit") {
      const first = merchState.data.sales[0];
      if (first) setModal({ type: "sale-edit", sale: first });
    }
  }, [merchState?.data]);

  const saveSetlist = (rows: SetlistRow[]) => {
    if (!selectedEvent) return;
    const others = data.setlist.filter((r) => r.eventId !== selectedEvent.id);
    saveMut.mutate({ ...data, setlist: [...others, ...renumber(rows)] });
  };
  const saveSchedule = (rows: ScheduleRow[]) => {
    if (!selectedEvent) return;
    const others = data.schedule.filter((r) => r.eventId !== selectedEvent.id);
    saveMut.mutate({ ...data, schedule: [...others, ...renumber(rows)] });
  };
  const saveSongs = (rows: SongRow[]) => {
    saveMut.mutate({ ...data, songs: sortSongs(rows) });
  };
  const saveIdeas = (rows: IdeaRow[]) => {
    // Stored order = display order: most recently updated first.
    const sorted = [...rows].sort((a, b) =>
      a.updatedAt === b.updatedAt
        ? a.position - b.position
        : a.updatedAt < b.updatedAt
          ? 1
          : -1,
    );
    saveMut.mutate({ ...data, ideas: renumber(sorted) });
  };
  const move = <T,>(rows: T[], idx: number, dir: -1 | 1): T[] => {
    const j = idx + dir;
    if (j < 0 || j >= rows.length) return rows;
    const next = [...rows];
    const a = next[idx];
    const b = next[j];
    if (a === undefined || b === undefined) return rows;
    next[idx] = b;
    next[j] = a;
    return next;
  };

  const busy =
    state?.syncStatus === "setting_up" ||
    state?.syncStatus === "pulling" ||
    state?.syncStatus === "pushing";

  const totalMin = setlistRows.reduce((s, r) => s + (r.durationMin || 0), 0);
  const songCount = setlistRows.filter((r) => r.kind === "曲").length;
  const scheduleTotalMin = scheduleRows.reduce(
    (s, r) => s + (r.durationMin || 0),
    0,
  );

  // Computed schedule start times. `pinDiffers` is true only when the row's
  // pinned time disagrees with the start time accumulated from the rows
  // before it — the "指定" sub-line is shown only in that case.
  const scheduleDisplay = useMemo(() => {
    let cursor: string | null = null;
    return scheduleRows.map((row) => {
      const accumulated = cursor;
      let start: string | null = null;
      if (row.time) {
        start = row.time;
        cursor = row.time;
      } else if (cursor) {
        start = cursor;
      }
      if (start) cursor = addMinutesToTime(start, row.durationMin || 0);
      const pinDiffers =
        row.time !== "" &&
        accumulated !== null &&
        addMinutesToTime(accumulated, 0) !== addMinutesToTime(row.time, 0);
      return { row, start, pinDiffers };
    });
  }, [scheduleRows]);

  const stageRow =
    setlistRows[Math.min(stageIndex, Math.max(0, setlistRows.length - 1))];
  const stageNextRow =
    stageIndex + 1 < setlistRows.length ? setlistRows[stageIndex + 1] : undefined;
  const stageElapsed = setlistRows
    .slice(0, stageIndex)
    .reduce((s, r) => s + (r.durationMin || 0), 0);

  const pickEvent = (id: string) => {
    setSelectedEventId(id);
    setEventListOpen(false);
  };

  const iconBtnCls =
    "flex h-11 w-11 shrink-0 items-center justify-center text-[var(--dim)] disabled:opacity-40";

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[15px] text-[var(--text)]">
      <header
        className={`sticky top-0 z-20 border-b bg-[var(--bg)]/95 pt-safe backdrop-blur ${
          headerScrolled
            ? "border-[var(--border)]"
            : "border-transparent"
        }`}
      >
        {FIXTURE_MODE && (
          <div className="bg-amber-300 px-4 py-1.5 text-center text-[13px] font-bold text-amber-950">
            検証用データ（保存されません）
          </div>
        )}
        {state?.linked && page !== "home" && (
          <nav className={CONTAINER} aria-label="ページ切替">
            <div className="flex items-center">
              <button
                type="button"
                aria-label="ホームに戻る"
                onClick={() => openPage("home")}
                className="flex h-11 flex-1 items-center justify-center text-[var(--text)]"
              >
                <House size={20} aria-hidden />
              </button>
              <div
                className="contents"
                role="tablist"
                aria-label="ページ"
              >
              {(
                [
                  {
                    key: "events",
                    label: "イベント",
                    aria: "イベントページ",
                    icon: Calendar,
                  },
                  {
                    key: "songs",
                    label: "曲リスト",
                    aria: "曲リストページ",
                    icon: ListMusic,
                  },
                  {
                    key: "merch",
                    label: "物販・ギャラ",
                    aria: "物販・ギャラページ",
                    icon: ShoppingBag,
                  },
                  {
                    key: "ideas",
                    label: "アイディア",
                    aria: "アイディアページ",
                    icon: Lightbulb,
                  },
                ] as const
              ).map((t) => {
                const active = page === t.key;
                const Icon = t.icon;
                return (
                  <button
                    key={t.label}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={t.aria}
                    onClick={() => openPage(t.key)}
                    className="relative flex h-11 flex-1 items-center justify-center"
                  >
                    <Icon
                      size={20}
                      strokeWidth={active ? 2.5 : 2}
                      aria-hidden
                      className={`shrink-0 ${
                        active ? "text-[var(--primary)]" : "text-[var(--dim)]"
                      }`}
                    />
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--primary)]"
                      />
                    )}
                  </button>
                );
              })}
              </div>
            </div>
          </nav>
        )}
        {state?.linked && state.syncStatus === "error" && state.syncMessage && (
          <div className={`${CONTAINER} pb-2`}>
            <p className="text-[13px] text-red-700">{state.syncMessage}</p>
          </div>
        )}
        {notice && (
          <div className={`${CONTAINER} pb-2`}>
            <p className="flex items-center gap-2 text-sm text-red-800">
              <span className="min-w-0 flex-1">{notice}</span>
              <button
                type="button"
                aria-label="通知を閉じる"
                className="-my-2 flex h-11 w-11 shrink-0 items-center justify-center"
                onClick={() => setNotice(null)}
              >
                <X size={16} aria-hidden />
              </button>
            </p>
          </div>
        )}
      </header>

      <main className={`${CONTAINER} pb-20`}>
        {stateQuery.isPending && (
          <p className="py-16 text-center text-sm text-[var(--dim)]">読み込み中…</p>
        )}
        {stateQuery.error && (
          <p className="py-16 text-center text-sm text-red-700">
            読み込めませんでした。時間をおいて開き直してください。
          </p>
        )}

        {state && !state.linked && (
          <section className="py-10">
            <h1 className="text-[22px] font-bold leading-snug">
              SONOYOのセットリストと
              <br />
              当日の進行を、1枚のシートで。
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
              データはGoogleスプレッドシートに保存されます。シートを蔵本孔介さんと共有すれば、2人で同じセットリスト・進行表を見て編集できます。
            </p>
            <div className="mt-8 border-t border-[var(--border)] pt-6">
              <h2 className="text-base font-bold">はじめる</h2>
              <button
                type="button"
                disabled={setupMut.isPending || busy}
                onClick={() => setupMut.mutate()}
                className="mt-4 flex h-11 w-full items-center justify-center rounded-full bg-[var(--text)] px-4 font-bold text-white disabled:opacity-50"
              >
                {state.syncStatus === "setting_up"
                  ? "作成しています…"
                  : "スプレッドシートを新規作成"}
              </button>
              {state.syncStatus === "error" && (
                <p className="mt-3 text-sm text-red-700">{state.syncMessage}</p>
              )}
              <div className="mt-6">
                {!showLinkForm ? (
                  <button
                    type="button"
                    onClick={() => setShowLinkForm(true)}
                    className="flex min-h-11 items-center gap-1 text-[15px] font-medium text-[var(--dim)]"
                  >
                    既存のスプレッドシートを連携する
                    <ChevronDown size={16} aria-hidden />
                  </button>
                ) : (
                  <div>
                    <label htmlFor="link-input" className="text-sm font-medium">
                      スプレッドシートのURLまたはID
                    </label>
                    <input
                      id="link-input"
                      aria-label="スプレッドシートのURLまたはID"
                      {...FIELDS.linkSheet.spreadsheetIdOrUrl}
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/…"
                      className="mt-2 h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-base focus:border-[var(--text)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!linkInput.trim() || linkMut.isPending}
                      onClick={() => linkMut.mutate(linkInput)}
                      className="mt-3 flex h-11 w-full items-center justify-center rounded-full bg-[var(--text)] px-4 font-bold text-white disabled:opacity-50"
                    >
                      連携して読み込む
                    </button>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                      events / setlist / schedule / songs / ideas
                      のタブを持つシートが対象です（新規作成したシートと同じ構成）。
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {state?.linked && state.data == null && (
          <p className="py-16 text-center text-sm text-[var(--dim)]">
            シートから読み込んでいます…
          </p>
        )}

        {page === "home" && state?.linked && state.data != null && (
          <>
            <HomePage
              data={data}
              merchSales={merchState?.data?.sales ?? null}
              onOpen={openPage}
            />
            <section aria-label="シート連携" className="mt-10">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold">シート連携</h2>
                <SyncStatus state={state} />
              </div>
              <ul className="mt-2">
                {state.spreadsheetUrl && (
                  <li className="border-b border-[var(--border)] last:border-b-0">
                    <a
                      href={state.spreadsheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-[15px] text-[var(--text)]"
                    >
                      <ExternalLink
                        size={20}
                        aria-hidden
                        className="shrink-0 text-[var(--dim)]"
                      />
                      シートを開く
                    </a>
                  </li>
                )}
                <li className="border-b border-[var(--border)] last:border-b-0">
                  <button
                    type="button"
                    disabled={busy || pullMut.isPending || FIXTURE_MODE}
                    onClick={() => pullMut.mutate()}
                    className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-[15px] text-[var(--text)] disabled:opacity-40"
                  >
                    <Download
                      size={20}
                      aria-hidden
                      className="shrink-0 text-[var(--dim)]"
                    />
                    シートから読み込む
                  </button>
                </li>
                {state.pushPending && state.syncStatus !== "pushing" && (
                  <li className="border-b border-[var(--border)] last:border-b-0">
                    <button
                      type="button"
                      disabled={pushMut.isPending}
                      onClick={() => pushMut.mutate()}
                      className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-[15px] text-[var(--text)] disabled:opacity-40"
                    >
                      <Send
                        size={20}
                        aria-hidden
                        className="shrink-0 text-[var(--dim)]"
                      />
                      再送信
                    </button>
                  </li>
                )}
                <li className="border-b border-[var(--border)] last:border-b-0">
                  <button
                    type="button"
                    disabled={FIXTURE_MODE}
                    onClick={() => setShowUnlink(true)}
                    className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-[15px] text-red-700 disabled:opacity-40"
                  >
                    <Unlink
                      size={20}
                      aria-hidden
                      className="shrink-0"
                    />
                    シート連携を解除する
                  </button>
                </li>
              </ul>
            </section>
          </>
        )}

        {page === "events" && state?.linked && state.data != null && (
          <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-12">
            <div className="lg:sticky lg:top-16 lg:self-start">
              {/* Event selector: one-line header */}
              {selectedEvent ? (
                <section aria-label="イベント選択">
                  <div className="flex items-center border-b border-[var(--border)]">
                    <button
                      type="button"
                      aria-label="前のイベント"
                      disabled={!prevEvent}
                      onClick={() => prevEvent && setSelectedEventId(prevEvent.id)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--dim)] disabled:opacity-25"
                    >
                      <ChevronLeft size={22} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label="イベント一覧を開く"
                      onClick={() => setEventListOpen(true)}
                      className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 py-2"
                    >
                      <span className="truncate text-[15px]">
                        <span className="tabular-nums text-[var(--dim)]">
                          {fmtDateLabel(selectedEvent.date)}
                        </span>
                      </span>
                      <ChevronDown
                        size={15}
                        aria-hidden
                        className="shrink-0 text-[var(--dim)]"
                      />
                    </button>
                    <button
                      type="button"
                      aria-label="次のイベント"
                      disabled={!nextEvent}
                      onClick={() => nextEvent && setSelectedEventId(nextEvent.id)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--dim)] disabled:opacity-25"
                    >
                      <ChevronRight size={22} aria-hidden />
                    </button>
                  </div>
                </section>
              ) : (
                <section aria-label="イベント選択" className="pt-6">
                  <p className="text-[15px] text-[var(--dim)]">
                    まだイベントがありません
                  </p>
                  <button
                    type="button"
                    disabled={FIXTURE_MODE}
                    onClick={() => setModal({ type: "event-new" })}
                    className="mt-1 flex min-h-11 items-center gap-1 font-medium text-[var(--text)] disabled:opacity-40"
                  >
                    <Plus size={17} aria-hidden />
                    イベント追加
                  </button>
                </section>
              )}

              {selectedEvent && (
                <section aria-label="イベント詳細" className="pt-5">
                  <div className="flex items-start gap-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
                        {EVENT_KIND_EN[selectedEvent.kind] ?? "EVENT"}
                        {fmtDateEn(selectedEvent.date) && (
                          <>
                            {" · "}
                            <span className="tabular-nums">
                              {fmtDateEn(selectedEvent.date)?.md}{" "}
                              {fmtDateEn(selectedEvent.date)?.wd}
                            </span>
                          </>
                        )}
                        {selectedEvent.date === todayStr && (
                          <span className="text-[var(--primary)]"> · TODAY</span>
                        )}
                      </p>
                      <h2 className="mt-2 text-[22px] font-bold leading-snug">
                        {selectedEvent.title || "（無題）"}
                      </h2>
                      {selectedEvent.venue && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <p className="min-w-0 truncate text-[15px]">
                            {selectedEvent.venue}
                          </p>
                          <span aria-hidden className="shrink-0 text-[var(--dim)]">
                            ·
                          </span>
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              [
                                selectedEvent.venue,
                                selectedEvent.notes
                                  .split("\n")
                                  .map((line) => line.trim())
                                  .find((line) => line.startsWith("住所："))
                                  ?.slice("住所：".length)
                                  .trim(),
                              ]
                                .filter(Boolean)
                                .join(" "),
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="Googleマップで会場を開く"
                            className="-my-2.5 flex h-11 shrink-0 items-center gap-0.5 text-[var(--text)]"
                          >
                            <MapPin size={15} aria-hidden />
                            <span className="text-[13px] font-medium underline underline-offset-2">
                              Map
                            </span>
                          </a>
                        </div>
                      )}
                      {(selectedEvent.openTime || selectedEvent.startTime) && (
                        <p className="mt-1.5 text-sm tabular-nums text-[var(--dim)]">
                          {[
                            selectedEvent.openTime &&
                              `開場 ${selectedEvent.openTime}`,
                            selectedEvent.startTime &&
                              `開演 ${selectedEvent.startTime}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="イベントを編集"
                      disabled={FIXTURE_MODE}
                      onClick={() =>
                        setModal({ type: "event-edit", event: selectedEvent })
                      }
                      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-[var(--dim)] disabled:opacity-40"
                    >
                      <Pencil size={18} aria-hidden />
                    </button>
                  </div>
                  {selectedEvent.notes && (
                    <div className="mt-4 border-t border-[var(--border)]">
                      <button
                        type="button"
                        aria-label={notesOpen ? "メモを閉じる" : "メモを開く"}
                        aria-expanded={notesOpen}
                        onClick={() => setNotesOpen((v) => !v)}
                        className="flex min-h-11 w-full items-center gap-2 py-2 text-left"
                      >
                        <span className="shrink-0 text-[13px] font-medium">
                          メモ
                        </span>
                        {!notesOpen && (
                          <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--dim)]">
                            {firstLine(selectedEvent.notes)}
                          </span>
                        )}
                        <ChevronDown
                          size={18}
                          aria-hidden
                          className={`ml-auto shrink-0 text-[var(--dim)] transition-transform ${
                            notesOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {notesOpen && (
                        <p className="whitespace-pre-line pb-3 text-sm leading-relaxed text-[var(--dim)]">
                          {selectedEvent.notes}
                        </p>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>

            {selectedEvent && (
              <div className="mt-8 min-w-0 lg:mt-0">
                {/* Underline tabs */}
                <div
                  className="flex border-b border-[var(--border)]"
                  role="tablist"
                  aria-label="表示切替"
                >
                  {(
                    [
                      { key: "setlist", label: "セットリスト" },
                      { key: "schedule", label: "進行表" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.key}
                      onClick={() => setTab(t.key)}
                      className={`relative mr-7 flex min-h-11 items-center pb-2.5 pt-2 text-[13px] ${
                        tab === t.key
                          ? "font-semibold text-[var(--text)]"
                          : "text-[var(--dim)]"
                      }`}
                    >
                      {t.label}
                      {tab === t.key && (
                        <span
                          aria-hidden
                          className="absolute inset-x-0 -bottom-px h-[2px] bg-[var(--primary)]"
                        />
                      )}
                    </button>
                  ))}
                </div>

                {tab === "setlist" && (
                  <section aria-label="セットリスト">
                    <div className="flex items-center gap-3">
                      <span className="text-[13px] tabular-nums text-[var(--dim)]">
                        {songCount}曲 · {fmtMinutes(totalMin)}
                      </span>
                      <div className="ml-auto flex items-center">
                        <button
                          type="button"
                          aria-label="ステージ表示"
                          onClick={() => {
                            setStageIndex(0);
                            setStageMode(true);
                          }}
                          disabled={setlistRows.length === 0}
                          className={iconBtnCls}
                        >
                          <Play size={18} aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label="並べ替え"
                          aria-pressed={reorderSetlist}
                          onClick={() => setReorderSetlist((v) => !v)}
                          className={`flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-40 ${
                            reorderSetlist
                              ? "text-[var(--text)]"
                              : "text-[var(--dim)]"
                          }`}
                        >
                          <ArrowUpDown size={18} aria-hidden />
                        </button>
                      </div>
                    </div>

                    {setlistRows.length === 0 && (
                      <div className="py-6">
                        <p className="text-[15px] text-[var(--dim)]">
                          まだ曲がありません
                        </p>
                        <button
                          type="button"
                          disabled={FIXTURE_MODE}
                          onClick={() => setPastPickerOpen(true)}
                          className="mt-1 flex min-h-11 items-center gap-1 font-medium text-[var(--text)] disabled:opacity-40"
                        >
                          <Plus size={17} aria-hidden />
                          曲を追加
                        </button>
                      </div>
                    )}

                    {setlistRows.length > 0 && (
                      <ol>
                        {setlistRows.map((row, idx) => {
                          const isSong = row.kind === "曲";
                          const main = setlistMainText(row);
                          return (
                            <li
                              key={row.id}
                              className="border-b border-[var(--border)] last:border-b-0"
                            >
                              <div className="flex items-center">
                                <span className="flex w-7 shrink-0 items-center justify-center">
                                  {isSong && (
                                    <span className="text-[13px] tabular-nums text-[var(--dim)]">
                                      {idx + 1}
                                    </span>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`${row.title || row.kind}を編集`}
                                  disabled={FIXTURE_MODE || reorderSetlist}
                                  onClick={() =>
                                    setModal({ type: "setlist-edit", row })
                                  }
                                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 text-left disabled:opacity-100"
                                >
                                  {!isSong && (
                                    <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[var(--dim)]">
                                      {SETLIST_KIND_ABBR[row.kind] ?? row.kind}
                                    </span>
                                  )}
                                  {main.text && (
                                    <span
                                      className={`truncate text-base ${
                                        main.gray
                                          ? "text-[var(--dim)]"
                                          : "font-medium"
                                      }`}
                                    >
                                      {main.text}
                                    </span>
                                  )}
                                </button>
                                {!reorderSetlist && row.durationMin > 0 && (
                                  <span className="shrink-0 pl-3 text-[13px] tabular-nums text-[var(--dim)]">
                                    {fmtMinutes(row.durationMin)}
                                  </span>
                                )}
                                {reorderSetlist && (
                                  <span className="flex shrink-0">
                                    <button
                                      type="button"
                                      aria-label={`${row.title || "項目"}を上へ`}
                                      disabled={idx === 0 || FIXTURE_MODE}
                                      onClick={() =>
                                        saveSetlist(move(setlistRows, idx, -1))
                                      }
                                      className="flex h-11 w-11 items-center justify-center text-[var(--text)] disabled:opacity-25"
                                    >
                                      <ArrowUp size={18} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`${row.title || "項目"}を下へ`}
                                      disabled={
                                        idx === setlistRows.length - 1 ||
                                        FIXTURE_MODE
                                      }
                                      onClick={() =>
                                        saveSetlist(move(setlistRows, idx, 1))
                                      }
                                      className="flex h-11 w-11 items-center justify-center text-[var(--text)] disabled:opacity-25"
                                    >
                                      <ArrowDown size={18} aria-hidden />
                                    </button>
                                  </span>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}

                    {setlistRows.length > 0 && (
                      <button
                        type="button"
                        aria-label="追加"
                        aria-expanded={addMenuOpen}
                        aria-haspopup="dialog"
                        disabled={FIXTURE_MODE}
                        onClick={() => setAddMenuOpen(true)}
                        className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] py-2 text-left text-[15px] text-[var(--dim)] disabled:opacity-40"
                      >
                        <Plus size={18} aria-hidden />
                        追加
                      </button>
                    )}
                  </section>
                )}

                {tab === "schedule" && (
                  <section aria-label="進行表">
                    <div className="flex items-center gap-3">
                      <span className="text-[13px] tabular-nums text-[var(--dim)]">
                        {scheduleRows.length}項目 · {fmtMinutes(scheduleTotalMin)}
                      </span>
                      <div className="ml-auto flex items-center">
                        <button
                          type="button"
                          aria-label="並べ替え"
                          aria-pressed={reorderSchedule}
                          onClick={() => setReorderSchedule((v) => !v)}
                          className={`flex h-11 w-11 shrink-0 items-center justify-center ${
                            reorderSchedule
                              ? "text-[var(--text)]"
                              : "text-[var(--dim)]"
                          }`}
                        >
                          <ArrowUpDown size={18} aria-hidden />
                        </button>
                      </div>
                    </div>

                    {scheduleRows.length === 0 && (
                      <div className="py-6">
                        <p className="text-[15px] text-[var(--dim)]">
                          まだ進行がありません
                        </p>
                        <button
                          type="button"
                          disabled={FIXTURE_MODE}
                          onClick={() => setModal({ type: "schedule-new" })}
                          className="mt-1 flex min-h-11 items-center gap-1 font-medium text-[var(--text)] disabled:opacity-40"
                        >
                          <Plus size={17} aria-hidden />
                          進行を追加
                        </button>
                      </div>
                    )}

                    {scheduleRows.length > 0 && (
                      <>
                        <ol>
                          {scheduleDisplay.map(({ row, start, pinDiffers }, idx) => (
                            <li
                              key={row.id}
                              className="border-b border-[var(--border)] last:border-b-0"
                            >
                              <div className="flex items-start gap-3 py-2.5">
                                <span className="w-12 shrink-0 pt-px text-[15px] font-semibold tabular-nums">
                                  {start ?? "—"}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`${row.label || "項目"}を編集`}
                                  disabled={FIXTURE_MODE || reorderSchedule}
                                  onClick={() =>
                                    setModal({ type: "schedule-edit", row })
                                  }
                                  className="min-w-0 flex-1 text-left disabled:opacity-100"
                                >
                                  <span className="block text-[15px] font-medium leading-snug">
                                    {row.label || "（無題）"}
                                  </span>
                                  {pinDiffers && (
                                    <span className="mt-1 flex items-center gap-1 text-xs tabular-nums text-[var(--dim)]">
                                      <Pin size={11} aria-hidden />
                                      指定 {row.time}
                                    </span>
                                  )}
                                  {row.notes && (
                                    <span className="mt-1 block whitespace-pre-line text-[13px] leading-relaxed text-[var(--dim)]">
                                      {row.notes}
                                    </span>
                                  )}
                                </button>
                                {!reorderSchedule && row.durationMin > 0 && (
                                  <span className="shrink-0 pt-0.5 text-[13px] tabular-nums text-[var(--dim)]">
                                    {fmtMinutes(row.durationMin)}
                                  </span>
                                )}
                                {reorderSchedule && (
                                  <span className="flex shrink-0">
                                    <button
                                      type="button"
                                      aria-label={`${row.label || "項目"}を上へ`}
                                      disabled={idx === 0 || FIXTURE_MODE}
                                      onClick={() =>
                                        saveSchedule(move(scheduleRows, idx, -1))
                                      }
                                      className="flex h-11 w-11 items-center justify-center text-[var(--text)] disabled:opacity-25"
                                    >
                                      <ArrowUp size={18} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`${row.label || "項目"}を下へ`}
                                      disabled={
                                        idx === scheduleRows.length - 1 ||
                                        FIXTURE_MODE
                                      }
                                      onClick={() =>
                                        saveSchedule(move(scheduleRows, idx, 1))
                                      }
                                      className="flex h-11 w-11 items-center justify-center text-[var(--text)] disabled:opacity-25"
                                    >
                                      <ArrowDown size={18} aria-hidden />
                                    </button>
                                  </span>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                        <button
                          type="button"
                          aria-label="進行を追加"
                          disabled={FIXTURE_MODE}
                          onClick={() => setModal({ type: "schedule-new" })}
                          className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] py-2 text-left text-[15px] text-[var(--dim)] disabled:opacity-40"
                        >
                          <Plus size={18} aria-hidden />
                          追加
                        </button>
                      </>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>
        )}
        {/* Song master page (#songs) */}
        {page === "songs" && state?.linked && state.data != null && (
          <SongsPage
            songs={data.songs}
            setlist={data.setlist}
            onNew={() => setModal({ type: "song-new" })}
            onEdit={(song) => setModal({ type: "song-edit", song })}
            onImport={() =>
              saveMut.mutate({
                ...data,
                songs: buildSongSeed(data.setlist, data.songs ?? []),
              })
            }
          />
        )}

        {/* 物販・ギャラ page (#merch; the legacy #fees hash lands
            here too, on the ギャラ tab): a second-level tab splits
            物販 (the sales history; the product list lives in a
            modal opened from it) from ギャラ (the former fees page
            content, unchanged). */}
        {page === "merch" && state?.linked && (
          <div>
            <div
              className="flex border-b border-[var(--border)]"
              role="tablist"
              aria-label="物販・ギャラ切替"
            >
              {(
                [
                  { key: "merch", label: "物販" },
                  { key: "fees", label: "ギャラ" },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={merchSection === t.key}
                  aria-label={t.key === "merch" ? "物販タブ" : "ギャラタブ"}
                  onClick={() => setMerchSection(t.key)}
                  className={`relative mr-7 flex min-h-11 items-center pb-2.5 pt-2 text-[13px] ${
                    merchSection === t.key
                      ? "font-semibold text-[var(--text)]"
                      : "text-[var(--dim)]"
                  }`}
                >
                  {t.label}
                  {merchSection === t.key && (
                    <span
                      aria-hidden
                      className="absolute inset-x-0 -bottom-px h-[2px] bg-[var(--primary)]"
                    />
                  )}
                </button>
              ))}
            </div>
            {merchSection === "merch" ? (
              <MerchPage
                merch={merchState}
                onOpenProducts={() => setModal({ type: "products" })}
                onNewSale={() => setModal({ type: "sale-new" })}
                onEditSale={(sale) => setModal({ type: "sale-edit", sale })}
                onPull={() => merchPullMut.mutate()}
                onPushRetry={() => merchPushMut.mutate()}
                pullPending={merchPullMut.isPending}
              />
            ) : state.data != null ? (
              <FeesPage
                events={data.events}
                onEdit={(event) => setModal({ type: "fee-edit", event })}
                onAdd={() => setModal({ type: "fee-picker" })}
              />
            ) : (
              <p className="py-16 text-center text-sm text-[var(--dim)]">
                読み込み中…
              </p>
            )}
          </div>
        )}

        {/* Ideas page (#ideas) */}
        {page === "ideas" && state?.linked && state.data != null && (
          <IdeasPage
            ideas={data.ideas}
            onNew={() => setModal({ type: "idea-new" })}
            onEdit={(idea) => setModal({ type: "idea-edit", idea })}
            initialTagFilter={FIXTURE_MODE ? FIXTURE_VIEW.tag : null}
          />
        )}
      </main>

      {/* Stage view: full-screen white overlay */}
      {stageMode && stageRow && selectedEvent && (
        <div className="fixed inset-0 z-30 overflow-y-auto bg-white">
          <div className="mx-auto flex min-h-full w-full max-w-[720px] flex-col px-5">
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
                  {SETLIST_KIND_ABBR[stageRow.kind] ?? stageRow.kind}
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
                  className="flex h-14 flex-1 items-center justify-center rounded-[10px] bg-[var(--space-surface-alt)] font-medium disabled:opacity-30"
                >
                  ‹ 前
                </button>
                <button
                  type="button"
                  aria-label="次の項目"
                  disabled={stageIndex >= setlistRows.length - 1}
                  onClick={() =>
                    setStageIndex((i) =>
                      Math.min(i + 1, setlistRows.length - 1),
                    )
                  }
                  className="flex h-14 flex-1 items-center justify-center rounded-[10px] bg-[var(--space-surface-alt)] font-medium disabled:opacity-30"
                >
                  次 ›
                </button>
              </div>
              <div aria-hidden className="pb-safe" />
            </div>
          </div>
        </div>
      )}

      {/* Event list sheet */}
      {eventListOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="イベント一覧"
          onClick={() => setEventListOpen(false)}
        >
          <div
            className="max-h-[85dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[20px] bg-white px-5 pb-safe pt-1 sm:rounded-[20px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
                Events
              </span>
              <button
                type="button"
                aria-label="一覧を閉じる"
                onClick={() => setEventListOpen(false)}
                className="-mr-2 flex h-11 w-11 items-center justify-center text-[var(--dim)]"
              >
                <X size={20} aria-hidden />
              </button>
            </div>

            <p className="pb-1 pt-2 text-[13px] font-medium text-[var(--dim)]">
              今後
            </p>
            {upcomingEvents.length === 0 && (
              <p className="py-2 text-[15px] text-[var(--dim)]">なし</p>
            )}
            <ul>
              {upcomingEvents.map((ev) => (
                <EventListRow
                  key={ev.id}
                  ev={ev}
                  selected={ev.id === selectedEventId}
                  onPick={pickEvent}
                />
              ))}
            </ul>

            <button
              type="button"
              aria-expanded={pastOpen}
              aria-label={pastOpen ? "過去のイベントを閉じる" : "過去のイベントを開く"}
              onClick={() => setPastOpen((v) => !v)}
              className="flex min-h-11 w-full items-center justify-between py-2 text-left"
            >
              <span className="text-[13px] font-medium text-[var(--dim)]">
                過去
              </span>
              {pastOpen ? (
                <ChevronDown size={16} aria-hidden className="text-[var(--dim)]" />
              ) : (
                <ChevronRight size={16} aria-hidden className="text-[var(--dim)]" />
              )}
            </button>
            {pastOpen && (
              <ul>
                {pastEvents.map((ev) => (
                  <EventListRow
                    key={ev.id}
                    ev={ev}
                    selected={ev.id === selectedEventId}
                    onPick={pickEvent}
                  />
                ))}
              </ul>
            )}

            <button
              type="button"
              disabled={FIXTURE_MODE}
              onClick={() => {
                setEventListOpen(false);
                setModal({ type: "event-new" });
              }}
              className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-[15px] text-[var(--dim)] disabled:opacity-40"
            >
              <Plus size={18} aria-hidden />
              イベント追加
            </button>
          </div>
        </div>
      )}

      {/* Add menu sheet: an overlay, so the list behind it never shifts */}
      {addMenuOpen && (
        <AddMenuSheet
          onClose={() => setAddMenuOpen(false)}
          onPickSong={() => {
            setAddMenuOpen(false);
            setPastPickerOpen(true);
          }}
          onPickKind={(kind) => {
            setAddMenuOpen(false);
            setModal({ type: "setlist-new", kind, fromMenu: true });
          }}
        />
      )}

      {showUnlink && (
        <ConfirmModal
          title="シート連携を解除しますか？"
          body="連携を解除してもスプレッドシート自体は残ります。このアプリのキャッシュだけが消えます。"
          confirmLabel="解除する"
          onCancel={() => setShowUnlink(false)}
          onConfirm={() => unlinkMut.mutate()}
        />
      )}

      {modal?.type === "event-new" && (
        <EventForm
          initial={null}
          onClose={() => setModal(null)}
          onSave={(ev) => {
            saveMut.mutate({ ...data, events: [...data.events, ev] });
            setSelectedEventId(ev.id);
            setModal(null);
          }}
        />
      )}
      {modal?.type === "event-edit" && selectedEvent && (
        <EventForm
          initial={modal.event}
          onClose={() => setModal(null)}
          onSave={(ev) => {
            saveMut.mutate({
              ...data,
              events: data.events.map((e) => (e.id === ev.id ? ev : e)),
            });
            setModal(null);
          }}
          onDelete={() => setModal({ type: "event-delete", event: modal.event })}
        />
      )}
      {modal?.type === "event-delete" && (
        <ConfirmModal
          title={`「${modal.event.title || "（無題）"}」を削除しますか？`}
          body="このイベントのセットリストと進行表も一緒に削除されます（シートにも反映されます）。"
          confirmLabel="削除する"
          onCancel={() => setModal(null)}
          onConfirm={() => {
            const id = modal.event.id;
            saveMut.mutate({
              events: data.events.filter((e) => e.id !== id),
              setlist: data.setlist.filter((r) => r.eventId !== id),
              schedule: data.schedule.filter((r) => r.eventId !== id),
            });
            setModal(null);
          }}
        />
      )}
      {pastPickerOpen && selectedEvent && data.songs !== undefined && (
        <MasterSongsPicker
          songs={data.songs}
          currentKeys={currentSongKeys}
          onClose={() => setPastPickerOpen(false)}
          onBack={() => {
            setPastPickerOpen(false);
            setAddMenuOpen(true);
          }}
          onPick={(song) => {
            setPastPickerOpen(false);
            setModal({
              type: "setlist-new",
              kind: "曲",
              prefill: songToSetlistRow(song),
              fromPicker: true,
            });
          }}
          onNewSong={() => {
            setPastPickerOpen(false);
            setModal({
              type: "setlist-new",
              kind: "曲",
              fromPickerNew: true,
              fromPicker: true,
            });
          }}
        />
      )}
      {pastPickerOpen && selectedEvent && data.songs === undefined && (
        <PastSongsPicker
          groups={pastSongGroups}
          currentKeys={currentSongKeys}
          startWithVersions={FIXTURE_MODE && FIXTURE_VIEW.picker === "versions"}
          onClose={() => setPastPickerOpen(false)}
          onBack={() => {
            setPastPickerOpen(false);
            setAddMenuOpen(true);
          }}
          onPick={(row) => {
            setPastPickerOpen(false);
            setModal({
              type: "setlist-new",
              kind: "曲",
              prefill: row,
              fromPicker: true,
            });
          }}
          onNewSong={() => {
            setPastPickerOpen(false);
            setModal({ type: "setlist-new", kind: "曲", fromPicker: true });
          }}
        />
      )}
      {(modal?.type === "setlist-new" || modal?.type === "setlist-edit") &&
        selectedEvent && (
          <SetlistForm
            eventId={selectedEvent.id}
            initial={modal.type === "setlist-edit" ? modal.row : null}
            prefill={
              modal.type === "setlist-new" ? (modal.prefill ?? null) : null
            }
            defaultKind={modal.type === "setlist-new" ? modal.kind : "曲"}
            masterToggle={
              modal.type === "setlist-new" &&
              modal.fromPickerNew === true &&
              data.songs !== undefined
            }
            songPicker={
              modal.type === "setlist-edit"
                ? {
                    songs: data.songs,
                    groups: pastSongGroups,
                    currentKeys: currentSongKeys,
                  }
                : undefined
            }
            onClose={() => setModal(null)}
            onBack={
              modal.type === "setlist-new" && modal.fromPicker
                ? () => {
                    setModal(null);
                    setPastPickerOpen(true);
                  }
                : modal.type === "setlist-new" && modal.fromMenu
                  ? () => {
                      setModal(null);
                      setAddMenuOpen(true);
                    }
                  : undefined
            }
            onSave={(row, opts) => {
              if (modal.type === "setlist-edit") {
                saveSetlist(
                  setlistRows.map((r) => (r.id === row.id ? row : r)),
                );
              } else if (opts.addToMaster && row.kind === "曲" && data.songs !== undefined) {
                // One save writes both the setlist copy and the new
                // master record.
                const others = data.setlist.filter(
                  (r) => r.eventId !== selectedEvent.id,
                );
                saveMut.mutate({
                  ...data,
                  setlist: [
                    ...others,
                    ...renumber([...setlistRows, row]),
                  ],
                  songs: sortSongs([
                    ...data.songs,
                    {
                      id: uid("sg"),
                      position: 0,
                      title: row.title,
                      version: "",
                      key: row.key,
                      tempo: row.tempo,
                      durationMin: row.durationMin,
                      gearNotes: row.gearNotes,
                      notes: row.notes,
                    },
                  ]),
                });
              } else {
                saveSetlist([...setlistRows, row]);
              }
              setModal(null);
            }}
            onDelete={
              modal.type === "setlist-edit"
                ? () => setModal({ type: "setlist-delete", row: modal.row })
                : undefined
            }
          />
        )}
      {modal?.type === "setlist-delete" && (
        <ConfirmModal
          title={`「${modal.row.title || "（無題）"}」を削除しますか？`}
          body="セットリストから取り除かれます（シートにも反映されます）。"
          confirmLabel="削除する"
          onCancel={() => setModal(null)}
          onConfirm={() => {
            saveSetlist(setlistRows.filter((r) => r.id !== modal.row.id));
            setModal(null);
          }}
        />
      )}
      {(modal?.type === "schedule-new" || modal?.type === "schedule-edit") &&
        selectedEvent && (
          <ScheduleForm
            eventId={selectedEvent.id}
            initial={modal.type === "schedule-edit" ? modal.row : null}
            onClose={() => setModal(null)}
            onSave={(row) => {
              if (modal.type === "schedule-edit") {
                saveSchedule(
                  scheduleRows.map((r) => (r.id === row.id ? row : r)),
                );
              } else {
                saveSchedule([...scheduleRows, row]);
              }
              setModal(null);
            }}
            onDelete={
              modal.type === "schedule-edit"
                ? () => setModal({ type: "schedule-delete", row: modal.row })
                : undefined
            }
          />
        )}
      {modal?.type === "schedule-delete" && (
        <ConfirmModal
          title={`「${modal.row.label || "（無題）"}」を削除しますか？`}
          body="進行表から取り除かれます（シートにも反映されます）。"
          confirmLabel="削除する"
          onCancel={() => setModal(null)}
          onConfirm={() => {
            saveSchedule(scheduleRows.filter((r) => r.id !== modal.row.id));
            setModal(null);
          }}
        />
      )}
      {(modal?.type === "song-new" || modal?.type === "song-edit") && (
        <SongForm
          initial={modal.type === "song-edit" ? modal.song : null}
          onClose={() => setModal(null)}
          onSave={(song) => {
            const current = data.songs ?? [];
            saveSongs(
              modal.type === "song-edit"
                ? current.map((s) => (s.id === song.id ? song : s))
                : [...current, song],
            );
            setModal(null);
          }}
          onDelete={
            modal.type === "song-edit"
              ? () => {
                  saveSongs(
                    (data.songs ?? []).filter((s) => s.id !== modal.song.id),
                  );
                  setModal(null);
                }
              : undefined
          }
        />
      )}
      {modal?.type === "fee-edit" && (
        <FeeEditForm
          event={modal.event}
          onClose={() => setModal(null)}
          onSave={(ev) => {
            saveMut.mutate({
              ...data,
              events: data.events.map((e) => (e.id === ev.id ? ev : e)),
            });
            setModal(null);
          }}
          onDelete={() => {
            saveMut.mutate({
              ...data,
              events: data.events.map((e) =>
                e.id === modal.event.id
                  ? { ...e, feeAmount: 0, feeStatus: "", feeRecorded: false }
                  : e,
              ),
            });
            setModal(null);
          }}
        />
      )}
      {modal?.type === "fee-picker" && (
        <FeeEventPicker
          events={data.events}
          onClose={() => setModal(null)}
          onPick={(event) => setModal({ type: "fee-new", event })}
        />
      )}
      {modal?.type === "fee-new" && (
        <FeeEditForm
          event={modal.event}
          onClose={() => setModal(null)}
          onBack={() => setModal({ type: "fee-picker" })}
          onSave={(ev) => {
            saveMut.mutate({
              ...data,
              events: data.events.map((e) => (e.id === ev.id ? ev : e)),
            });
            setModal(null);
          }}
        />
      )}
      {(modal?.type === "idea-new" || modal?.type === "idea-edit") && (
        <IdeaForm
          initial={modal.type === "idea-edit" ? modal.idea : null}
          onClose={() => setModal(null)}
          onSave={(idea) => {
            const current = data.ideas ?? [];
            saveIdeas(
              modal.type === "idea-edit"
                ? current.map((i) => (i.id === idea.id ? idea : i))
                : [...current, idea],
            );
            setModal(null);
          }}
          onDelete={
            modal.type === "idea-edit"
              ? () => {
                  saveIdeas(
                    (data.ideas ?? []).filter((i) => i.id !== modal.idea.id),
                  );
                  setModal(null);
                }
              : undefined
          }
        />
      )}
      {modal?.type === "products" && merchState?.data != null && (
        <ProductsModal
          data={merchData}
          onClose={() => setModal(null)}
          onSaveProduct={(product) => {
            saveMerch({
              ...merchData,
              products: merchData.products.some((p) => p.id === product.id)
                ? merchData.products.map((p) =>
                    p.id === product.id ? product : p,
                  )
                : [...merchData.products, product],
            });
          }}
          onDeleteProduct={(id) => {
            saveMerch({
              ...merchData,
              products: merchData.products.filter((p) => p.id !== id),
            });
          }}
        />
      )}
      {(modal?.type === "sale-new" || modal?.type === "sale-edit") && (
        <SaleForm
          initial={modal.type === "sale-edit" ? modal.sale : null}
          products={merchData.products}
          placeSuggestions={[
            ...new Set([
              ...data.events.map((e) => e.title).filter(Boolean),
              ...merchData.sales.map((s) => s.place).filter(Boolean),
            ]),
          ]}
          onClose={() => setModal(null)}
          onSave={(sale) => {
            saveMerch(
              modal.type === "sale-edit"
                ? {
                    ...merchData,
                    sales: merchData.sales.map((s) =>
                      s.id === sale.id ? sale : s,
                    ),
                  }
                : { ...merchData, sales: [...merchData.sales, sale] },
            );
            setModal(null);
          }}
          onDelete={
            modal.type === "sale-edit"
              ? () => {
                  saveMerch({
                    ...merchData,
                    sales: merchData.sales.filter((s) => s.id !== modal.sale.id),
                  });
                  setModal(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function EventListRow({
  ev,
  selected,
  onPick,
}: {
  ev: EventRow;
  selected: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <li className="border-b border-[var(--border)] last:border-b-0">
      <button
        type="button"
        onClick={() => onPick(ev.id)}
        aria-pressed={selected}
        className="relative flex min-h-11 w-full items-center py-2.5 pl-4 pr-1 text-left"
      >
        {selected && (
          <span
            aria-hidden
            className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-[var(--primary)]"
          />
        )}
        <span className="min-w-0">
          <span className="block text-xs tabular-nums text-[var(--dim)]">
            {fmtDateLabel(ev.date)}
            {ev.kind ? ` · ${ev.kind}` : ""}
          </span>
          <span
            className={`mt-0.5 block truncate text-[15px] leading-snug ${
              selected ? "font-semibold" : ""
            }`}
          >
            {ev.title || "（無題）"}
          </span>
        </span>
      </button>
    </li>
  );
}

// Song picker ("曲を選ぶ") over the song master: one row per record —
// each version is its own record, told apart by its version label and
// duration (no ×N grouping). Songs already in the current event (matched
// by normalized title) carry a check on every record of that title.
// Tapping a row hands the record to the normal add form as a prefill (a
// copy, never a link); the "＋ 新しい曲" row opens the blank add form.
function MasterSongsPicker({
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
  /** One step back inside the flow (add sheet, or the edit form this
   * picker was opened from). Omitted → no back affordance. */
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
    <ModalShell title="曲を選ぶ" onClose={onClose} onBack={onBack}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 px-5 py-3">
          <input
            aria-label="曲名で検索"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="曲名"
            className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-base focus:border-[var(--text)] focus:outline-none"
          />
        </div>
        <div className="shrink-0 border-b border-[var(--border)]">
          <button
            type="button"
            aria-label="新しい曲を追加"
            onClick={onNewSong}
            className="flex min-h-11 w-full items-center gap-1.5 px-5 py-2.5 text-left text-base font-medium"
          >
            <Plus size={17} aria-hidden className="shrink-0" />
            新しい曲
          </button>
        </div>
        {visible.length === 0 ? (
          <p className="px-5 py-4 text-[15px] text-[var(--dim)]">なし</p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto pb-safe">
            {visible.map((s) => {
              const meta = [
                s.key && `Key: ${s.key}`,
                s.tempo && `♩= ${s.tempo}`,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={s.id} className="border-b border-[var(--border)] last:border-b-0">
                  <button
                    type="button"
                    aria-label={s.version ? `${s.title}（${s.version}）` : s.title}
                    onClick={() => onPick(s)}
                    className="block min-h-11 w-full px-5 py-2.5 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-base font-medium">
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
                      {/* Fixed-width slot: the duration column's right
                          edge stays put whether the row is checked or
                          not. */}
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
      </div>
    </ModalShell>
  );
}

// Legacy song picker, used only when the dataset has no song master yet
// (old cache): groups every event's 曲 rows by normalized title, with a
// ×N version drill-in. Same prefill-copy flow as the master picker.
function PastSongsPicker({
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
  /** One step back inside the flow (add sheet, or the edit form this
   * picker was opened from). From the versions drill-in, back first
   * returns to the picker list. Omitted → no back affordance. */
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
      className="block min-h-11 w-full px-5 py-2.5 text-left"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-base font-medium">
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
        {/* Fixed-width slot (only in lists that mark used songs): the
            duration column's right edge stays put whether the row is
            checked or not. */}
        {opts.checked !== undefined && (
          <span
            aria-hidden
            className="flex w-[15px] shrink-0 items-center justify-center"
          >
            {opts.checked && (
              <Check size={15} className="text-[var(--dim)]" />
            )}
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
    <ModalShell
      title="曲を選ぶ"
      onClose={onClose}
      onBack={drill ? () => setDrillKey(null) : onBack}
    >
      {drill ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-[var(--border)]">
            <button
              type="button"
              aria-label="曲の一覧に戻る"
              onClick={() => setDrillKey(null)}
              className="flex min-h-11 w-full items-center gap-1 px-4 text-left text-[15px] font-medium"
            >
              <ChevronLeft size={18} aria-hidden className="shrink-0" />
              <span className="min-w-0 truncate">{drill.title}</span>
            </button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto pb-safe">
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
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 px-5 py-3">
            <input
              aria-label="曲名で検索"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="曲名"
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-base focus:border-[var(--text)] focus:outline-none"
            />
          </div>
          <div className="shrink-0 border-b border-[var(--border)]">
            <button
              type="button"
              aria-label="新しい曲を追加"
              onClick={onNewSong}
              className="flex min-h-11 w-full items-center gap-1.5 px-5 py-2.5 text-left text-base font-medium"
            >
              <Plus size={17} aria-hidden className="shrink-0" />
              新しい曲
            </button>
          </div>
          {visible.length === 0 ? (
            <p className="px-5 py-4 text-[15px] text-[var(--dim)]">なし</p>
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto pb-safe">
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
        </div>
      )}
    </ModalShell>
  );
}

// Home page (no hash / #home): the app's initial screen. A modest
// 「SONOYO部屋」 title heading sits at the top (home only), then one
// large ruled row per page — icon, page name, and a one-line status —
// that navigates to that page. Home itself shows no tab bar (the rows
// are the navigation); the sync status renders small at the bottom of
// this page (in App) and nowhere else.
function HomePage({
  data,
  merchSales,
  onOpen,
}: {
  data: Dataset;
  merchSales: MerchDataset["sales"] | null;
  onOpen: (p: "events" | "songs" | "merch" | "ideas") => void;
}) {
  const todayStr = todayLocalStr();
  const sortedEvents = [...data.events].sort((a, b) =>
    (a.date || "9999") < (b.date || "9999") ? -1 : 1,
  );
  const nextEvent =
    sortedEvents.find((e) => (e.date || "9999") >= todayStr) ??
    sortedEvents[sortedEvents.length - 1];
  const eventStatus = nextEvent
    ? `${fmtDateLabel(nextEvent.date)} ${nextEvent.title || "（無題）"}`
    : "まだイベントがありません";

  const songCount = data.songs
    ? data.songs.length
    : buildPastSongGroups(data).length;

  const recordedFees = data.events.filter((e) => e.feeRecorded);
  const receivedTotal = recordedFees
    .filter((e) => e.feeStatus === "受領済")
    .reduce((s, e) => s + (e.feeAmount || 0), 0);
  const merchFeesStatus =
    merchSales == null
      ? "読み込み中…"
      : `総売上 ${fmtYen(
          merchSales.reduce((s, r) => s + r.unitPrice * r.quantity, 0),
        )}・ギャラ ${
          recordedFees.length === 0
            ? "まだ記録がありません"
            : `${recordedFees.length}件 ${fmtYen(receivedTotal)}`
        }`;

  const rows = [
    { key: "events", label: "イベント", icon: Calendar, status: eventStatus },
    { key: "songs", label: "曲リスト", icon: ListMusic, status: `${songCount}曲` },
    { key: "merch", label: "物販・ギャラ", icon: ShoppingBag, status: merchFeesStatus },
    {
      key: "ideas",
      label: "アイディア",
      icon: Lightbulb,
      status: `${(data.ideas ?? []).length}件`,
    },
  ] as const;

  return (
    <div>
      <h1 className="pt-5 text-[22px] font-bold leading-snug">SONOYO部屋</h1>
      <nav aria-label="ページ一覧" className="pt-4">
      <ul>
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <li key={r.key} className="last:[&>button]:border-b-0">
              <button
                type="button"
                aria-label={`${r.label}ページを開く`}
                onClick={() => onOpen(r.key)}
                className="flex min-h-[76px] w-full items-center gap-4 border-b border-[var(--border)] py-4 text-left"
              >
                <Icon
                  size={24}
                  strokeWidth={1.8}
                  aria-hidden
                  className="shrink-0 text-[var(--text)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold">
                    {r.label}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] tabular-nums text-[var(--dim)]">
                    {r.status}
                  </span>
                </span>
                <ChevronRight
                  size={20}
                  aria-hidden
                  className="shrink-0 text-[var(--dim)]"
                />
              </button>
            </li>
          );
        })}
      </ul>
      </nav>
    </div>
  );
}

// Song master page (#songs): the repertoire itself, independent of any
// event. Editing or deleting here never touches events' setlists — those
// hold copies. When the master is empty, the only action offered is the
// manual, idempotent import from the setlists (recovery for a songs tab
// that was created but never seeded). Renders inline under the shared
// header + page tabs (no overlay, no back button).
function SongsPage({
  songs,
  setlist,
  onNew,
  onEdit,
  onImport,
}: {
  songs: SongRow[] | undefined;
  setlist: SetlistRow[];
  onNew: () => void;
  onEdit: (song: SongRow) => void;
  onImport: () => void;
}) {
  const [query, setQuery] = useState("");
  const list = songs ?? [];
  const sorted = useMemo(() => sortSongs(list), [list]);
  const q = normalizeForSearch(query);
  const visible = q
    ? sorted.filter((s) => normalizeForSearch(s.title).includes(q))
    : sorted;
  const importable = useMemo(
    () => buildSongSeed(setlist, list).length > list.length,
    [setlist, list],
  );
  const isEmpty = list.length === 0;

  return (
    <div className="pt-4">
        <p className="text-[13px] tabular-nums text-[var(--dim)]">
          {list.length}曲
        </p>

        {isEmpty ? (
          <div className="mt-6">
            {importable ? (
              <button
                type="button"
                disabled={FIXTURE_MODE}
                onClick={onImport}
                className="flex h-11 w-full items-center justify-center rounded-full bg-[var(--text)] px-4 font-bold text-white disabled:opacity-40"
              >
                セットリストから取り込む
              </button>
            ) : (
              <button
                type="button"
                disabled={FIXTURE_MODE}
                onClick={onNew}
                className="flex min-h-11 items-center gap-1 font-medium disabled:opacity-40"
              >
                <Plus size={17} aria-hidden />
                新しい曲
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="mt-4">
              <input
                aria-label="曲名で検索"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="曲名"
                className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-base focus:border-[var(--text)] focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={FIXTURE_MODE}
              onClick={onNew}
              className="flex min-h-11 w-full items-center gap-2 border-b border-[var(--border)] py-2 text-left text-[15px] disabled:opacity-40"
            >
              <Plus size={18} aria-hidden />
              新しい曲
            </button>
            {visible.length === 0 ? (
              <p className="py-4 text-[15px] text-[var(--dim)]">なし</p>
            ) : (
              <ul>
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
                        aria-label={`${s.title}を編集`}
                        disabled={FIXTURE_MODE}
                        onClick={() => onEdit(s)}
                        className="block min-h-11 w-full py-2.5 text-left disabled:opacity-100"
                      >
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-base font-medium">
                            {s.title || "（無題）"}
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
          </>
        )}
    </div>
  );
}

// Master song form: the setlist song form minus kind/position, plus the
// version field. Deleting goes through the footer's inline confirmation
// and removes only the master record.
function SongForm({
  initial,
  onClose,
  onSave,
  onDelete,
}: {
  initial: SongRow | null;
  onClose: () => void;
  onSave: (song: SongRow) => void;
  onDelete?: () => void;
}) {
  const init = {
    title: initial?.title ?? "",
    version: initial?.version ?? "",
    key: initial?.key ?? "",
    tempo: initial?.tempo ?? "",
    duration: initial ? String(initial.durationMin) : "",
    gearNotes: initial?.gearNotes ?? "",
    notes: initial?.notes ?? "",
  };
  const [title, setTitle] = useState(init.title);
  const [version, setVersion] = useState(init.version);
  const [key, setKey] = useState(init.key);
  const [tempo, setTempo] = useState(init.tempo);
  const [duration, setDuration] = useState(init.duration);
  const [gearNotes, setGearNotes] = useState(init.gearNotes);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ title, version, key, tempo, duration, gearNotes, notes }) !==
    JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!title.trim()) {
      setError("曲名を入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("sg"),
      position: initial?.position ?? 0,
      title: title.trim(),
      version: version.trim(),
      key: key.trim(),
      tempo: tempo.trim(),
      durationMin: Math.max(0, Number(duration) || 0),
      gearNotes: gearNotes.trim(),
      notes: notes.trim(),
    });
  };

  return (
    <ModalShell
      title={initial ? "曲を編集" : "曲を追加"}
      onClose={requestClose}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={onClose}
            onResume={() => setConfirmingDiscard(false)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="曲名">
            <input
              aria-label="曲名"
              {...FIELDS.saveData.data.songs.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <Field label="版" optional>
            <input
              aria-label="版"
              {...FIELDS.saveData.data.songs.version}
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：5分版"
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="キー">
              <input
                aria-label="キー"
                {...FIELDS.saveData.data.songs.key}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onFocus={scrollFieldIntoView}
                placeholder="Am"
                className={inputCls}
              />
            </Field>
            <Field label="テンポ ♩=">
              <input
                aria-label="テンポ"
                {...FIELDS.saveData.data.songs.tempo}
                value={tempo}
                onChange={(e) => setTempo(e.target.value)}
                onFocus={scrollFieldIntoView}
                inputMode="numeric"
                placeholder="92"
                className={`${inputCls} no-spinner`}
              />
            </Field>
            <Field label="長さ">
              <MinutesInput
                ariaLabel="長さ（分）"
                fieldProps={{ ...FIELDS.saveData.data.songs.durationMin }}
                value={duration}
                onChange={setDuration}
              />
            </Field>
          </div>
          <Field label="音色・機材メモ">
            <input
              aria-label="音色・機材メモ"
              {...FIELDS.saveData.data.songs.gearNotes}
              value={gearNotes}
              onChange={(e) => setGearNotes(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：Vib + ディレイ長め、Synはパッド"
              className={inputCls}
            />
          </Field>
          <Field label="メモ">
            <AutoTextarea
              aria-label="メモ"
              {...FIELDS.saveData.data.songs.notes}
              value={notes}
              onChange={setNotes}
              rows={2}
            />
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter
            onDelete={onDelete}
            note="曲リストから削除（セットリストは残ります）"
          />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

// Numeric input with the native spinner removed; the yen unit sits
// inside the field's right edge, mirroring MinutesInput.
function YenInput({
  value,
  onChange,
  ariaLabel,
  fieldProps,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  fieldProps?: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  return (
    <span className="relative block">
      <input
        aria-label={ariaLabel}
        {...fieldProps}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={scrollFieldIntoView}
        inputMode="numeric"
        placeholder="例：30000"
        className={`${inputCls} no-spinner pr-9`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--dim)]"
      >
        円
      </span>
    </span>
  );
}

// ギャラ tab of the 物販・ギャラ page (#merch; #fees lands here too):
// only events with a saved ギャラ record appear in
// the list, newest first, separate from the event detail screens.
// Unrecorded events stay out of the list; they are added through the
// 「＋ 追加」 row, which opens an event picker (unrecorded events only)
// and then the fee form. Tapping a recorded row opens the same fee-only
// editor; the event form never shows these fields. Renders inline under
// the shared header + page tabs (no overlay, no back button).
function FeesPage({
  events,
  onEdit,
  onAdd,
}: {
  events: EventRow[];
  onEdit: (event: EventRow) => void;
  onAdd: () => void;
}) {
  const recorded = useMemo(
    () => events.filter((e) => e.feeRecorded),
    [events],
  );
  const sorted = useMemo(
    () =>
      [...recorded].sort((a, b) =>
        (a.date || "") < (b.date || "") ? 1 : -1,
      ),
    [recorded],
  );
  const hasUnrecorded = events.some((e) => !e.feeRecorded);
  const receivedTotal = recorded
    .filter((e) => e.feeStatus === "受領済")
    .reduce((s, e) => s + (e.feeAmount || 0), 0);
  const confirmedTotal = recorded
    .filter((e) => e.feeStatus === "確定")
    .reduce((s, e) => s + (e.feeAmount || 0), 0);

  return (
    <div className="pt-4">
        <p className="text-[13px] tabular-nums text-[var(--dim)]">
          {recorded.length}件
        </p>

        {sorted.length === 0 ? (
          <div className="py-6">
            <p className="text-[15px] text-[var(--dim)]">
              まだギャラの記録がありません
            </p>
            {hasUnrecorded && (
              <button
                type="button"
                aria-label="ギャラを追加"
                onClick={onAdd}
                className="mt-1 flex min-h-11 items-center gap-1 font-medium text-[var(--text)]"
              >
                <Plus size={17} aria-hidden />
                追加
              </button>
            )}
          </div>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-4 py-3">
              <div>
                <dt className="text-[13px] text-[var(--dim)]">受領済みの合計</dt>
                <dd className="mt-0.5 text-xl font-bold tabular-nums">
                  {fmtYen(receivedTotal)}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-[var(--dim)]">確定（未受領）の合計</dt>
                <dd className="mt-0.5 text-xl font-bold tabular-nums">
                  {fmtYen(confirmedTotal)}
                </dd>
              </div>
            </dl>

            <ul>
              {sorted.map((ev) => (
                <li key={ev.id} className="border-b border-[var(--border)] last:border-b-0">
                  <button
                    type="button"
                    aria-label={`${ev.title || "（無題）"}のギャラを編集`}
                    onClick={() => onEdit(ev)}
                    className="block min-h-11 w-full py-2.5 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-base font-medium">
                        {ev.title || "（無題）"}
                      </span>
                      <span className="shrink-0 text-base font-medium tabular-nums">
                        {ev.feeAmount > 0 ? fmtYen(ev.feeAmount) : "—"}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] tabular-nums text-[var(--dim)]">
                      {[
                        fmtDateLabel(ev.date),
                        ev.venue,
                        ev.feeStatus || "未定",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {hasUnrecorded && (
              <button
                type="button"
                aria-label="ギャラを追加"
                onClick={onAdd}
                className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] py-2 text-left text-[15px] text-[var(--dim)]"
              >
                <Plus size={18} aria-hidden />
                追加
              </button>
            )}
          </>
        )}
    </div>
  );
}

// Event picker for a new ギャラ record: only events without a record
// are candidates (recorded ones never appear). Picking one opens the
// fee form for that event. This is the top of the add flow, so the
// shell shows just the ×; the form reached from here gets the 戻る.
function FeeEventPicker({
  events,
  onClose,
  onPick,
}: {
  events: EventRow[];
  onClose: () => void;
  onPick: (event: EventRow) => void;
}) {
  const candidates = useMemo(
    () =>
      events
        .filter((e) => !e.feeRecorded)
        .sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : -1)),
    [events],
  );
  return (
    <ModalShell title="イベントを選ぶ" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col">
        {candidates.length === 0 ? (
          <p className="px-5 py-4 text-[15px] text-[var(--dim)]">
            記録できるイベントがありません
          </p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto pb-safe">
            {candidates.map((ev) => (
              <li key={ev.id} className="border-b border-[var(--border)] last:border-b-0">
                <button
                  type="button"
                  aria-label={`${ev.title || "（無題）"}のギャラを追加`}
                  onClick={() => onPick(ev)}
                  className="block min-h-11 w-full px-5 py-2.5 text-left"
                >
                  <span className="block truncate text-base font-medium">
                    {ev.title || "（無題）"}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] tabular-nums text-[var(--dim)]">
                    {[fmtDateLabel(ev.date), ev.venue]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalShell>
  );
}

// Fee-only editor: amount + status for one event. Nothing else about
// the event can change here. Used both to add a record (from the event
// picker — then it carries onBack to the picker, and saving marks the
// event feeRecorded) and to edit an existing record (then it carries
// onDelete, which clears the record; the event itself stays). The
// amount may stay empty — a record with only a status is valid.
function FeeEditForm({
  event,
  onClose,
  onSave,
  onBack,
  onDelete,
}: {
  event: EventRow;
  onClose: () => void;
  onSave: (ev: EventRow) => void;
  /** One step back to the event picker (add flow only). */
  onBack?: () => void;
  /** Clear this event's fee record (edit mode only). */
  onDelete?: () => void;
}) {
  const isNew = !event.feeRecorded;
  const init = {
    amount: event.feeAmount > 0 ? String(event.feeAmount) : "",
    status: event.feeStatus || "未定",
  };
  const [amount, setAmount] = useState(init.amount);
  const [status, setStatus] = useState(init.status);
  const [pendingNav, setPendingNav] = useState<"close" | "back" | null>(null);

  const dirty =
    JSON.stringify({ amount, status }) !== JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setPendingNav("close");
    else onClose();
  };
  const requestBack = () => {
    if (!onBack) return;
    if (dirty) setPendingNav("back");
    else onBack();
  };
  const submit = () => {
    onSave({
      ...event,
      feeAmount: Math.max(0, Math.round(Number(amount) || 0)),
      feeStatus: status === "未定" ? "" : status,
      feeRecorded: true,
    });
  };

  return (
    <ModalShell
      title={isNew ? "ギャラを追加" : "ギャラを編集"}
      onClose={requestClose}
      onBack={onBack ? requestBack : undefined}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {pendingNav && (
          <DiscardStrip
            onDiscard={() => {
              if (pendingNav === "back" && onBack) onBack();
              else onClose();
            }}
            onResume={() => setPendingNav(null)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <p className="text-[15px]">
            <span className="font-medium">{event.title || "（無題）"}</span>
            <span className="ml-2 text-[13px] tabular-nums text-[var(--dim)]">
              {fmtDateLabel(event.date)}
              {event.venue ? ` · ${event.venue}` : ""}
            </span>
          </p>
          <Field label="ギャラ金額">
            <YenInput
              ariaLabel="ギャラ金額（円）"
              fieldProps={{ ...FIELDS.saveData.data.events.feeAmount }}
              value={amount}
              onChange={setAmount}
            />
          </Field>
          <Field label="状態">
            <select
              aria-label="ギャラの状態"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={`${inputCls} pr-9`}
              style={selectStyle}
            >
              {FEE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter
            onDelete={onDelete}
            note="ギャラの記録を削除（イベントは残ります）"
          />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

// Ideas page (#ideas): free-form notes (title + body), most recently
// updated first, backed by the main sheet's ideas tab with the same
// save/push/pull sync as everything else. Renders inline under the
// shared header + page tabs (no overlay, no back button).
function IdeasPage({
  ideas,
  onNew,
  onEdit,
  initialTagFilter,
}: {
  ideas: IdeaRow[] | undefined;
  onNew: () => void;
  onEdit: (idea: IdeaRow) => void;
  // Fixture-only: pre-applies a tag filter for captures.
  initialTagFilter?: string | null;
}) {
  const list = ideas ?? [];
  const sorted = useMemo(
    () =>
      [...list].sort((a, b) =>
        a.updatedAt === b.updatedAt
          ? a.position - b.position
          : a.updatedAt < b.updatedAt
            ? 1
            : -1,
      ),
    [list],
  );
  const [tagFilter, setTagFilter] = useState<string | null>(
    initialTagFilter ?? null,
  );
  const visible = tagFilter
    ? sorted.filter((idea) => parseTags(idea.tags).includes(tagFilter))
    : sorted;

  return (
    <div className="pt-4">
      <p className="text-[13px] tabular-nums text-[var(--dim)]">
        {visible.length}件
      </p>

      {tagFilter && (
        <div className="mt-1 flex items-center gap-2">
          <span className="text-[13px] text-[var(--dim)]">
            タグ「{tagFilter}」で絞り込み中
          </span>
          <button
            type="button"
            aria-label="タグの絞り込みを解除"
            onClick={() => setTagFilter(null)}
            className="flex items-center gap-0.5 text-[13px] font-medium text-[var(--text)]"
          >
            <X size={14} aria-hidden />
            解除
          </button>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="py-6">
          <p className="text-[15px] text-[var(--dim)]">
            まだアイディアがありません
          </p>
          <button
            type="button"
            aria-label="アイディアを追加"
            disabled={FIXTURE_MODE}
            onClick={onNew}
            className="mt-1 flex min-h-11 items-center gap-1 font-medium text-[var(--text)] disabled:opacity-40"
          >
            <Plus size={17} aria-hidden />
            追加
          </button>
        </div>
      ) : (
        <>
          {visible.length === 0 && (
            <p className="py-6 text-[15px] text-[var(--dim)]">
              このタグのアイディアはありません
            </p>
          )}
          <ul>
            {visible.map((idea) => {
              const tags = parseTags(idea.tags);
              return (
                <li key={idea.id} className="border-b border-[var(--border)] last:border-b-0">
                  <div className="py-2.5">
                    <button
                      type="button"
                      aria-label={`${idea.title || "（無題）"}を編集`}
                      disabled={FIXTURE_MODE}
                      onClick={() => onEdit(idea)}
                      className="block w-full text-left disabled:opacity-100"
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-base font-medium">
                          {idea.title || "（無題）"}
                        </span>
                        {fmtUpdatedAt(idea.updatedAt) && (
                          <span className="shrink-0 text-[13px] tabular-nums text-[var(--dim)]">
                            {fmtUpdatedAt(idea.updatedAt)}
                          </span>
                        )}
                      </span>
                      {firstLine(idea.body) && (
                        <span className="mt-0.5 block truncate text-[13px] text-[var(--dim)]">
                          {firstLine(idea.body)}
                        </span>
                      )}
                    </button>
                    {tags.length > 0 && (
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {tags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            aria-label={`タグ「${tag}」で絞り込む`}
                            aria-pressed={tagFilter === tag}
                            onClick={() =>
                              setTagFilter(tagFilter === tag ? null : tag)
                            }
                            className={`rounded-lg px-2 py-0.5 text-[12px] leading-5 ${
                              tagFilter === tag
                                ? "bg-[var(--text)] font-medium text-white"
                                : "bg-[var(--space-surface-alt)] text-[var(--dim)]"
                            }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            aria-label="アイディアを追加"
            disabled={FIXTURE_MODE}
            onClick={onNew}
            className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] py-2 text-left text-[15px] text-[var(--dim)] disabled:opacity-40"
          >
            <Plus size={18} aria-hidden />
            追加
          </button>
        </>
      )}
    </div>
  );
}

// Idea form: title + body + tags (comma-separated). Saving stamps updatedAt with the
// current time, which is what the list's newest-first order reads.
// Deleting goes through the footer's inline confirmation, like the
// other forms.
function IdeaForm({
  initial,
  onClose,
  onSave,
  onDelete,
}: {
  initial: IdeaRow | null;
  onClose: () => void;
  onSave: (idea: IdeaRow) => void;
  onDelete?: () => void;
}) {
  const init = {
    title: initial?.title ?? "",
    body: initial?.body ?? "",
    tags: initial?.tags ?? "",
  };
  const [title, setTitle] = useState(init.title);
  const [body, setBody] = useState(init.body);
  const [tags, setTags] = useState(init.tags);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ title, body, tags }) !== JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!title.trim() && !body.trim()) {
      setError("タイトルか本文を入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("id"),
      position: initial?.position ?? 0,
      title: title.trim(),
      body: body.trim(),
      updatedAt: new Date().toISOString(),
      tags: normalizeTags(tags),
    });
  };

  return (
    <ModalShell
      title={initial ? "アイディアを編集" : "アイディアを追加"}
      onClose={requestClose}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={onClose}
            onResume={() => setConfirmingDiscard(false)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="タイトル">
            <input
              aria-label="タイトル"
              {...FIELDS.saveData.data.ideas.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <Field label="本文">
            <AutoTextarea
              aria-label="本文"
              {...FIELDS.saveData.data.ideas.body}
              value={body}
              onChange={setBody}
              rows={5}
              minHeight={120}
            />
          </Field>
          <Field label="タグ">
            <input
              aria-label="タグ"
              {...FIELDS.saveData.data.ideas.tags}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="カンマ区切りで複数入力可"
              className={inputCls}
            />
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter onDelete={onDelete} />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

// 物販 tab of the 物販・ギャラ page (#merch): the sales history over
// the 商品リスト / 販売履歴 tabs of the main shared spreadsheet — totals （総売上 /
// 総販売数） plus the sales list with add/edit/delete. The product
// list is NOT on this page: a 「商品」 row under the totals opens
// ProductsModal, where products and their per-product aggregates
// are managed. Totals are computed from the sales history here in
// the app (the sheet's own formula columns are never read or
// written by the app). Renders inline under the shared header +
// page tabs (no overlay, no back button). The merch sync row stays
// hidden while everything is synced; it appears only when there is
// something to act on — a pending push, an in-flight pull/push, or
// an error — carrying the 再送信 / 再読み込み controls with it.
function MerchPage({
  merch,
  onOpenProducts,
  onNewSale,
  onEditSale,
  onPull,
  onPushRetry,
  pullPending,
}: {
  merch: MerchState | undefined;
  onOpenProducts: () => void;
  onNewSale: () => void;
  onEditSale: (sale: MerchSaleRow) => void;
  onPull: () => void;
  onPushRetry: () => void;
  pullPending: boolean;
}) {
  const data = merch?.data ?? null;
  const products = useMemo(
    () =>
      [...(data?.products ?? [])].sort((a, b) => a.position - b.position),
    [data?.products],
  );
  const salesNewestFirst = useMemo(
    () =>
      [...(data?.sales ?? [])].sort((a, b) =>
        a.date === b.date
          ? b.position - a.position
          : a.date < b.date
            ? 1
            : -1,
      ),
    [data?.sales],
  );
  const totalAmount = (data?.sales ?? []).reduce(
    (s, r) => s + r.unitPrice * r.quantity,
    0,
  );
  const totalQuantity = (data?.sales ?? []).reduce(
    (s, r) => s + r.quantity,
    0,
  );
  const busy =
    merch?.syncStatus === "pulling" || merch?.syncStatus === "pushing";
  // The sync row renders only while there is something to act on:
  // a pending push, an in-flight pull/push, setup, or an error.
  // Fully synced (idle, nothing pending) shows nothing at all.
  const syncActive =
    merch?.linked &&
    (merch.pushPending || merch.syncStatus !== "idle");

  return (
    <div className="pt-4">
        {syncActive && merch && (
          <>
            <div className="flex items-center">
              <span className="text-[13px] text-[var(--dim)]">
                物販シート：
                {merch.syncStatus === "error"
                  ? "同期エラー"
                  : merch.syncStatus === "pulling"
                    ? "読み込み中…"
                    : merch.syncStatus === "pushing"
                      ? "保存中…"
                      : merch.syncStatus === "setting_up"
                        ? "準備中…"
                        : "未送信があります"}
              </span>
              <div className="ml-auto flex items-center">
                {merch.pushPending && merch.syncStatus !== "pushing" && (
                  <button
                    type="button"
                    aria-label="物販シートへ再送信"
                    onClick={onPushRetry}
                    className="flex h-11 items-center px-2 text-[13px] font-medium disabled:opacity-50"
                  >
                    再送信
                  </button>
                )}
                <button
                  type="button"
                  aria-label="物販シートから読み込む"
                  disabled={busy || pullPending || FIXTURE_MODE}
                  onClick={onPull}
                  className="flex h-11 w-11 items-center justify-center text-[var(--dim)] disabled:opacity-40"
                >
                  <RefreshCw size={18} aria-hidden />
                </button>
                {merch.spreadsheetUrl && (
                  <a
                    href={merch.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="物販シートを開く"
                    className="flex h-11 w-11 items-center justify-center text-[var(--dim)]"
                  >
                    <ArrowUpRight size={19} aria-hidden />
                  </a>
                )}
              </div>
            </div>
            {merch.syncStatus === "error" && merch.syncMessage && (
              <p className="mt-2 text-[13px] text-red-700">
                {merch.syncMessage}
              </p>
            )}
          </>
        )}

        {!merch && (
          <p className="py-16 text-center text-sm text-[var(--dim)]">
            読み込み中…
          </p>
        )}

        {merch?.linked &&
          (data == null ? (
            <p className="py-16 text-center text-sm text-[var(--dim)]">
              物販シートから読み込んでいます…
            </p>
          ) : (
            <>
            <dl className="mt-4 grid grid-cols-2 gap-4 py-3">
              <div>
                <dt className="text-[13px] text-[var(--dim)]">総売上</dt>
                <dd className="mt-0.5 text-xl font-bold tabular-nums">
                  {fmtYen(totalAmount)}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-[var(--dim)]">総販売数</dt>
                <dd className="mt-0.5 text-xl font-bold tabular-nums">
                  {totalQuantity}点
                </dd>
              </div>
            </dl>

            <button
              type="button"
              aria-label="商品リストを開く"
              onClick={onOpenProducts}
              className="mt-2 flex min-h-11 w-full items-center gap-2 border-b border-[var(--border)] py-2 text-left"
            >
              <span className="text-[15px] font-medium">商品</span>
              <span className="text-[13px] tabular-nums text-[var(--dim)]">
                {products.length}点
              </span>
              <ChevronRight
                size={18}
                aria-hidden
                className="ml-auto shrink-0 text-[var(--dim)]"
              />
            </button>

            <section aria-label="販売履歴" className="mt-6">
              <p className="text-[13px] tabular-nums text-[var(--dim)]">
                販売履歴 {salesNewestFirst.length}件
              </p>
              <button
                type="button"
                disabled={FIXTURE_MODE}
                onClick={onNewSale}
                className="flex min-h-11 w-full items-center gap-2 border-b border-[var(--border)] py-2 text-left text-[15px] disabled:opacity-40"
              >
                <Plus size={18} aria-hidden />
                販売を記録
              </button>
              {salesNewestFirst.length === 0 ? (
                <p className="py-4 text-[15px] text-[var(--dim)]">
                  まだ販売履歴がありません
                </p>
              ) : (
                <ul>
                  {salesNewestFirst.map((s) => (
                    <li
                      key={s.id}
                      className="border-b border-[var(--border)] last:border-b-0"
                    >
                      <button
                        type="button"
                        aria-label={`${s.productName}の販売を編集`}
                        disabled={FIXTURE_MODE}
                        onClick={() => onEditSale(s)}
                        className="block min-h-11 w-full py-2.5 text-left disabled:opacity-100"
                      >
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-base font-medium">
                            {s.productName || "（商品名なし）"}
                          </span>
                          <span className="shrink-0 text-base font-medium tabular-nums">
                            {fmtYen(s.unitPrice * s.quantity)}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-[13px] tabular-nums text-[var(--dim)]">
                          {[
                            fmtDateLabel(s.date),
                            s.place,
                            `×${s.quantity}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {s.notes && (
                          <span className="mt-0.5 block whitespace-pre-line text-[13px] leading-relaxed text-[var(--dim)]">
                            {s.notes}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            </>
          ))}
    </div>
  );
}

// Products modal: opened from the merch page's 「商品」 row. Holds
// the product list — name / price / per-product 販売数・売上
// aggregated from the sales history by product name — with add /
// edit / delete, following the other modals' conventions: while
// the product form is open it renders in place of the list, and
// closing or saving it returns here (the same pattern as the
// setlist form's song picker).
function ProductsModal({
  data,
  onClose,
  onSaveProduct,
  onDeleteProduct,
}: {
  data: MerchDataset;
  onClose: () => void;
  onSaveProduct: (product: MerchProductRow) => void;
  onDeleteProduct: (id: string) => void;
}) {
  const [form, setForm] = useState<{
    product: MerchProductRow | null;
  } | null>(null);
  const products = useMemo(
    () => [...data.products].sort((a, b) => a.position - b.position),
    [data.products],
  );
  const aggregateByName = useMemo(() => {
    const map = new Map<string, { count: number; amount: number }>();
    for (const s of data.sales) {
      const cur = map.get(s.productName) ?? { count: 0, amount: 0 };
      cur.count += s.quantity;
      cur.amount += s.unitPrice * s.quantity;
      map.set(s.productName, cur);
    }
    return map;
  }, [data.sales]);

  if (form) {
    const editing = form.product;
    return (
      <ProductForm
        initial={editing}
        onClose={() => setForm(null)}
        onSave={(product) => {
          onSaveProduct(product);
          setForm(null);
        }}
        onDelete={
          editing
            ? () => {
                onDeleteProduct(editing.id);
                setForm(null);
              }
            : undefined
        }
      />
    );
  }

  return (
    <ModalShell title="商品" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-safe">
          <button
            type="button"
            disabled={FIXTURE_MODE}
            onClick={() => setForm({ product: null })}
            className="flex min-h-11 w-full items-center gap-2 border-b border-[var(--border)] py-2 text-left text-[15px] disabled:opacity-40"
          >
            <Plus size={18} aria-hidden />
            商品を追加
          </button>
          {products.length === 0 ? (
            <p className="py-4 text-[15px] text-[var(--dim)]">
              まだ商品がありません
            </p>
          ) : (
            <ul>
              {products.map((p) => {
                const agg = aggregateByName.get(p.name);
                return (
                  <li
                    key={p.id}
                    className="border-b border-[var(--border)] last:border-b-0"
                  >
                    <button
                      type="button"
                      aria-label={`${p.name}を編集`}
                      disabled={FIXTURE_MODE}
                      onClick={() => setForm({ product: p })}
                      className="block min-h-11 w-full py-2.5 text-left disabled:opacity-100"
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-base font-medium">
                          {p.name || "（無題）"}
                        </span>
                        <span className="shrink-0 text-[15px] tabular-nums text-[var(--dim)]">
                          {fmtYen(p.price)}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[13px] tabular-nums text-[var(--dim)]">
                        販売数 {agg?.count ?? 0} · 売上{" "}
                        {fmtYen(agg?.amount ?? 0)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// Product form: name + price only. The app never writes the sheet's
// 販売数/売上 formula columns; deleting a product leaves the sales
// history (which references products by name) untouched.
function ProductForm({
  initial,
  onClose,
  onSave,
  onDelete,
}: {
  initial: MerchProductRow | null;
  onClose: () => void;
  onSave: (product: MerchProductRow) => void;
  onDelete?: () => void;
}) {
  const init = {
    name: initial?.name ?? "",
    price: initial ? String(initial.price) : "",
  };
  const [name, setName] = useState(init.name);
  const [price, setPrice] = useState(init.price);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty = JSON.stringify({ name, price }) !== JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!name.trim()) {
      setError("商品名を入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("mp"),
      position: initial?.position ?? 0,
      name: name.trim(),
      price: Math.max(0, Math.round(Number(price) || 0)),
    });
  };

  return (
    <ModalShell
      title={initial ? "商品を編集" : "商品を追加"}
      onClose={requestClose}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={onClose}
            onResume={() => setConfirmingDiscard(false)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="商品名">
            <input
              aria-label="商品名"
              {...FIELDS.saveMerchData.data.products.name}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <Field label="価格">
            <YenInput
              ariaLabel="価格（円）"
              fieldProps={{ ...FIELDS.saveMerchData.data.products.price }}
              value={price}
              onChange={setPrice}
            />
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter
            onDelete={onDelete}
            note="商品リストから削除（販売履歴は残ります）"
          />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

// Sale form: picking a product fills in its current price; the price
// stays editable for one-off discounts. The amount shown (and written
// to the sheet) is 単価 × 数量, computed here.
function SaleForm({
  initial,
  products,
  placeSuggestions,
  onClose,
  onSave,
  onDelete,
}: {
  initial: MerchSaleRow | null;
  products: MerchProductRow[];
  placeSuggestions: string[];
  onClose: () => void;
  onSave: (sale: MerchSaleRow) => void;
  onDelete?: () => void;
}) {
  const init = {
    date: initial?.date ?? todayLocalStr(),
    place: initial?.place ?? "",
    productName: initial?.productName ?? "",
    unitPrice: initial ? String(initial.unitPrice) : "",
    quantity: initial ? String(initial.quantity) : "1",
    notes: initial?.notes ?? "",
  };
  const [date, setDate] = useState(init.date);
  const [place, setPlace] = useState(init.place);
  const [productName, setProductName] = useState(init.productName);
  const [unitPrice, setUnitPrice] = useState(init.unitPrice);
  const [quantity, setQuantity] = useState(init.quantity);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ date, place, productName, unitPrice, quantity, notes }) !==
    JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const amount =
    Math.max(0, Math.round(Number(unitPrice) || 0)) *
    Math.max(0, Math.round(Number(quantity) || 0));
  const submit = () => {
    if (!date) {
      setError("日付を入力してください");
      return;
    }
    if (!productName.trim()) {
      setError("商品を選んでください");
      return;
    }
    if (!(Math.round(Number(quantity) || 0) >= 1)) {
      setError("数量は1以上で入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("ms"),
      position: initial?.position ?? 0,
      date,
      place: place.trim(),
      productName: productName.trim(),
      unitPrice: Math.max(0, Math.round(Number(unitPrice) || 0)),
      quantity: Math.max(0, Math.round(Number(quantity) || 0)),
      notes: notes.trim(),
    });
  };
  // The current name stays selectable even if the product was renamed
  // or removed from the product list after this sale was recorded.
  const productOptions = useMemo(() => {
    const names = products.map((p) => p.name);
    if (init.productName && !names.includes(init.productName)) {
      return [init.productName, ...names];
    }
    return names;
  }, [products, init.productName]);

  return (
    <ModalShell
      title={initial ? "販売を編集" : "販売を記録"}
      onClose={requestClose}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={onClose}
            onResume={() => setConfirmingDiscard(false)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="日付">
            <input
              aria-label="日付"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={`${inputCls} ${timeColorCls(date)}`}
            />
          </Field>
          <Field label="イベント・販売場所" optional>
            <input
              aria-label="イベント・販売場所"
              {...FIELDS.saveMerchData.data.sales.place}
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              onFocus={scrollFieldIntoView}
              list="sale-place-suggestions"
              className={inputCls}
            />
            <datalist id="sale-place-suggestions">
              {placeSuggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="商品">
            {products.length > 0 ? (
              <select
                aria-label="商品"
                value={productName}
                onChange={(e) => {
                  const name = e.target.value;
                  setProductName(name);
                  const p = products.find((x) => x.name === name);
                  if (p) setUnitPrice(String(p.price));
                }}
                onFocus={scrollFieldIntoView}
                className={`${inputCls} pr-9`}
                style={selectStyle}
              >
                <option value="">選んでください</option>
                {productOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label="商品名"
                {...FIELDS.saveMerchData.data.sales.productName}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={inputCls}
              />
            )}
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="単価">
              <YenInput
                ariaLabel="単価（円）"
                fieldProps={{ ...FIELDS.saveMerchData.data.sales.unitPrice }}
                value={unitPrice}
                onChange={setUnitPrice}
              />
            </Field>
            <Field label="数量">
              <input
                aria-label="数量"
                {...FIELDS.saveMerchData.data.sales.quantity}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                onFocus={scrollFieldIntoView}
                inputMode="numeric"
                className={`${inputCls} no-spinner`}
              />
            </Field>
          </div>
          <p className="flex items-baseline justify-between text-[15px]">
            <span className="text-[13px] font-medium text-[var(--dim)]">
              金額
            </span>
            <span className="font-bold tabular-nums">{fmtYen(amount)}</span>
          </p>
          <Field label="備考" optional>
            <input
              aria-label="備考"
              {...FIELDS.saveMerchData.data.sales.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter onDelete={onDelete} note="販売履歴から削除" />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

function SyncStatus({ state }: { state: State | undefined }) {
  if (!state) return <span className="text-[13px] text-[var(--dim)]">…</span>;
  if (!state.linked)
    return <span className="text-[13px] text-[var(--dim)]">未連携</span>;
  const s = state.syncStatus;
  const dot =
    s === "idle" || s === "error"
      ? "bg-[var(--dim)]"
      : "animate-pulse bg-[var(--dim)]";
  const label =
    s === "error"
      ? "同期エラー"
      : s === "idle"
        ? "同期済み"
        : s === "pulling"
          ? "読み込み中…"
          : s === "pushing"
            ? "保存中…"
            : "作成中…";
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px]">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
      <span className={s === "error" ? "text-red-700" : "text-[var(--dim)]"}>
        {label}
      </span>
    </span>
  );
}

// Add-menu sheet for the setlist's 「＋ 追加」: same shell rules as the
// event list sheet (bottom sheet on phones, centered on wider screens,
// black/30 backdrop, backdrop tap and Esc close, close is a bare × icon
// only). It floats over the list, so opening it never pushes rows down.
function AddMenuSheet({
  onClose,
  onPickSong,
  onPickKind,
}: {
  onClose: () => void;
  onPickSong: () => void;
  onPickKind: (kind: string) => void;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const rowCls =
    "flex min-h-11 w-full items-center py-2 text-left text-[15px] disabled:opacity-40";
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="追加"
      onClick={onClose}
    >
      <div
        className="max-h-[85dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[20px] bg-white px-5 pb-safe pt-1 sm:rounded-[20px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
            Add
          </span>
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            className="-mr-2 flex h-11 w-11 items-center justify-center text-[var(--dim)]"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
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
    </div>
  );
}

// Modal shell per the 2026-12-09 component rules, Style 02 edition:
// - Edit modals are sheets: full-screen on phones; from 560px viewport
//   width up they float centered (max 560px, side margins guaranteed) —
//   the same width the add/event sheets cap at. Confirm modals are
//   always centered.
// - Backdrop is black/30; Esc and backdrop tap close.
// - The close control is a bare × icon button (44px, no border, no fill).
//   Header controls are split by role, left vs. right:
//   - In-flow form (onBack + onSave): "‹ 戻る" left, 保存 (black pill,
//     44px) right, and NO × — leaving the flow means stepping back to
//     the flow's top, whose × closes everything.
//   - Standalone save form (onSave only): close sits left and save is
//     the black pill at the header's right.
//   - Picker (onBack only): "‹ 戻る" left, × right.
//   - Otherwise close sits right.
// - Header fixed / body scrolls / footer fixed; the footer carries only
//   the delete affordance (see DeleteFooter).
// - When the header carries controls on both sides — a "‹ 戻る"
//   (onBack), or a save form's × left + 保存 right — the title is
//   centered between them (equal-width side columns keep it off the
//   buttons). A plain modal with only title-left / ×-right keeps the
//   title left-aligned as before.
function ModalShell({
  title,
  children,
  onClose,
  onSave,
  onBack,
  variant = "sheet",
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  onSave?: () => void;
  /** Optional in-flow "‹ 戻る": steps one screen back inside a modal
   * flow (e.g. picker → add sheet). Distinct from close (×), which
   * still abandons the whole flow. */
  onBack?: () => void;
  variant?: "sheet" | "center";
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const closeBtn = (
    <button
      type="button"
      aria-label="閉じる"
      onClick={onClose}
      className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--dim)]"
    >
      <X size={20} aria-hidden />
    </button>
  );

  const backBtn = onBack ? (
    <button
      type="button"
      aria-label="戻る"
      onClick={onBack}
      className="flex h-11 shrink-0 items-center gap-0.5 py-2 pl-1 pr-2 text-[15px] font-medium"
    >
      <ChevronLeft size={20} aria-hidden className="shrink-0" />
      戻る
    </button>
  ) : null;

  if (variant === "center") {
    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-5"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={onClose}
      >
        <div
          className="flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-[14px] bg-white"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex shrink-0 items-center py-1 pl-5 pr-2">
            <h3 className="min-w-0 flex-1 truncate text-base font-bold">
              {title}
            </h3>
            {closeBtn}
          </div>
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 min-[560px]:items-center min-[560px]:px-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-white min-[560px]:h-auto min-[560px]:max-h-[92dvh] min-[560px]:max-w-[560px] min-[560px]:rounded-[20px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`shrink-0 items-center gap-1 border-b border-[var(--border)] px-2 py-1 pt-safe min-[560px]:pt-1 ${
            backBtn || onSave
              ? "grid grid-cols-[1fr_minmax(0,auto)_1fr]"
              : "flex"
          }`}
        >
          {onSave ? (
            backBtn ? (
              <>
                <div className="flex min-w-0 items-center justify-start">
                  {backBtn}
                </div>
                <h3 className="min-w-0 truncate text-center text-base font-bold">
                  {title}
                </h3>
                <div className="flex min-w-0 items-center justify-end pr-1">
                  <button
                    type="button"
                    onClick={onSave}
                    className="flex h-11 items-center rounded-full bg-[var(--text)] px-6 font-bold text-white"
                  >
                    保存
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex min-w-0 items-center justify-start">
                  {closeBtn}
                </div>
                <h3 className="min-w-0 truncate text-center text-base font-bold">
                  {title}
                </h3>
                <div className="flex min-w-0 items-center justify-end pr-1">
                  <button
                    type="button"
                    onClick={onSave}
                    className="flex h-11 items-center rounded-full bg-[var(--text)] px-6 font-bold text-white"
                  >
                    保存
                  </button>
                </div>
              </>
            )
          ) : backBtn ? (
            <>
              <div className="flex min-w-0 items-center justify-start">
                {backBtn}
              </div>
              <h3 className="min-w-0 truncate text-center text-base font-bold">
                {title}
              </h3>
              <div className="flex min-w-0 items-center justify-end">
                {closeBtn}
              </div>
            </>
          ) : (
            <>
              <h3 className="min-w-0 flex-1 truncate pl-3 text-base font-bold">
                {title}
              </h3>
              {closeBtn}
            </>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

// Shown under the header when the user tries to close a form with unsaved
// changes; closing only proceeds after an explicit discard.
function DiscardStrip({
  onDiscard,
  onResume,
}: {
  onDiscard: () => void;
  onResume: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 bg-[var(--space-surface-alt)] px-5 py-1">
      <span className="min-w-0 flex-1 text-sm">未保存の変更があります</span>
      <button
        type="button"
        onClick={onDiscard}
        className="flex h-11 shrink-0 items-center px-2 text-sm font-bold text-red-700"
      >
        破棄する
      </button>
      <button
        type="button"
        onClick={onResume}
        className="flex h-11 shrink-0 items-center px-2 text-sm font-medium"
      >
        編集に戻る
      </button>
    </div>
  );
}

// The only footer in edit modals: a filled pill button at the right edge
// that turns into an inline confirmation — the prompt "削除する？" beside
// a red filled "はい" pill and a gray "やめる" pill, so both states read
// as buttons by shape, not just by their labels. An optional note sits at
// the left edge (the song form uses it for its delete wording — the one
// place that explanation appears).
function DeleteFooter({
  onDelete,
  note,
}: {
  onDelete: () => void;
  note?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <div className="flex shrink-0 flex-col gap-3 border-t border-[var(--border)] px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
        {note && (
          <span className="min-w-0 text-[13px] leading-snug text-[var(--dim)] sm:mr-auto sm:pr-4">
            {note}
          </span>
        )}
        {confirming ? (
          <span className="flex items-center gap-3 self-end sm:self-auto">
            <span className="mr-2 shrink-0 whitespace-nowrap text-sm">削除する？</span>
            <button
              type="button"
              onClick={onDelete}
              className="flex h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-red-600 px-6 text-sm font-bold text-white"
            >
              はい
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="flex h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--space-surface-alt)] px-6 text-sm font-medium text-[var(--text)]"
            >
              やめる
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex h-11 shrink-0 items-center self-end whitespace-nowrap rounded-full bg-red-50 px-6 text-sm font-medium text-red-700 sm:self-auto"
          >
            削除
          </button>
        )}
      </div>
      <div aria-hidden className="shrink-0 pb-safe" />
    </>
  );
}

function Field({
  label,
  optional,
  children,
}: {
  label: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-medium text-[var(--dim)]">
        {label}
        {optional && <span className="ml-1 font-normal">任意</span>}
      </span>
      {children}
    </label>
  );
}

// All modal inputs share one height (44px), a 1px border, 6px radius and
// 16px text (16px also stops iOS focus zoom); the border takes the body
// text color on focus. Date/time values are forced left-aligned so their
// text starts at the same x as the other fields.
const inputCls =
  "h-11 w-full appearance-none rounded-lg border border-[var(--border)] bg-white px-3 text-left text-base focus:border-[var(--text)] focus:outline-none [&::-webkit-date-and-time-value]:text-left";

const selectStyle: React.CSSProperties = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8' fill='none'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%2371717a' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 12px center",
};

// Time inputs read light gray while empty and body color once set.
function timeColorCls(value: string): string {
  return value ? "text-[var(--text)]" : "text-[var(--dim)]";
}

function scrollFieldIntoView(e: React.FocusEvent<HTMLElement>) {
  e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" });
}

// Textarea that grows with its content (field-sizing where supported,
// scrollHeight fallback elsewhere) and never shows a resize handle.
function AutoTextarea({
  value,
  onChange,
  minHeight = 68,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  minHeight?: number;
} & Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("field-sizing", "content")
    ) {
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };
  useEffect(() => {
    resize();
    // Run once on open only; later resizes happen in onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        resize();
      }}
      onFocus={scrollFieldIntoView}
      style={{ minHeight, maxHeight: 200 }}
      className="w-full resize-none overflow-y-auto rounded-lg border border-[var(--border)] bg-white px-3 pb-3 pt-2.5 text-base leading-relaxed focus:border-[var(--text)] focus:outline-none [field-sizing:content]"
      {...rest}
    />
  );
}

// Numeric input with the native spinner removed; the unit sits inside the
// field's right edge in small auxiliary type.
function MinutesInput({
  value,
  onChange,
  ariaLabel,
  fieldProps,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  fieldProps?: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  return (
    <span className="relative block">
      <input
        aria-label={ariaLabel}
        {...fieldProps}
        step={0.5}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={scrollFieldIntoView}
        inputMode="numeric"
        placeholder="例：5"
        className={`${inputCls} no-spinner pr-9`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[var(--dim)]"
      >
        分
      </span>
    </span>
  );
}

function EventForm({
  initial,
  onClose,
  onSave,
  onDelete,
}: {
  initial: EventRow | null;
  onClose: () => void;
  onSave: (ev: EventRow) => void;
  onDelete?: () => void;
}) {
  const init = {
    title: initial?.title ?? "",
    date: initial?.date ?? "",
    kind: initial?.kind ?? "ライブ",
    venue: initial?.venue ?? "",
    openTime: initial?.openTime ?? "",
    startTime: initial?.startTime ?? "",
    notes: initial?.notes ?? "",
  };
  const [title, setTitle] = useState(init.title);
  const [date, setDate] = useState(init.date);
  const [kind, setKind] = useState(init.kind);
  const [venue, setVenue] = useState(init.venue);
  const [openTime, setOpenTime] = useState(init.openTime);
  const [startTime, setStartTime] = useState(init.startTime);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ title, date, kind, venue, openTime, startTime, notes }) !==
    JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!title.trim()) {
      setError("タイトルを入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("ev"),
      title: title.trim(),
      date,
      kind,
      venue: venue.trim(),
      openTime,
      startTime,
      notes: notes.trim(),
      // Fee fields are edited only on the ギャラ page; carry them
      // through untouched here.
      feeAmount: initial?.feeAmount ?? 0,
      feeStatus: initial?.feeStatus ?? "",
      feeRecorded: initial?.feeRecorded ?? false,
    });
  };

  return (
    <ModalShell
      title={initial ? "イベントを編集" : "イベントを追加"}
      onClose={requestClose}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={onClose}
            onResume={() => setConfirmingDiscard(false)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="タイトル">
            <input
              aria-label="イベントのタイトル"
              {...FIELDS.saveData.data.events.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：CHANG-MiSA リリパ"
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="日付">
              <input
                aria-label="日付"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={`${inputCls} ${timeColorCls(date)}`}
              />
            </Field>
            <Field label="種別">
              <select
                aria-label="種別"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={`${inputCls} pr-9`}
                style={selectStyle}
              >
                {EVENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="会場">
            <input
              aria-label="会場"
              {...FIELDS.saveData.data.events.venue}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="開場">
              <input
                aria-label="開場時刻"
                type="time"
                value={openTime}
                onChange={(e) => setOpenTime(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={`${inputCls} ${timeColorCls(openTime)}`}
              />
            </Field>
            <Field label="開演">
              <input
                aria-label="開演時刻"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={`${inputCls} ${timeColorCls(startTime)}`}
              />
            </Field>
          </div>
          <Field label="メモ">
            <AutoTextarea
              aria-label="イベントのメモ"
              {...FIELDS.saveData.data.events.notes}
              value={notes}
              onChange={setNotes}
              rows={3}
              minHeight={84}
            />
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter onDelete={onDelete} />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

function SetlistForm({
  eventId,
  initial,
  prefill,
  defaultKind,
  masterToggle = false,
  songPicker,
  onClose,
  onBack,
  onSave,
  onDelete,
}: {
  eventId: string;
  initial: SetlistRow | null;
  /** A past song copied in as a starting point: field values only — the
   * saved row still gets a fresh id, this event's id, and end position. */
  prefill?: SetlistRow | null;
  defaultKind: string;
  /** Show the 「曲リストにも追加」 toggle (picker's new-song flow only). */
  masterToggle?: boolean;
  /** Picker data for the edit form's 「曲を選ぶ」 replacement entry
   * (edit mode, 曲 rows only). `songs` undefined → legacy grouping
   * picker. Picking a song only rewrites this form's fields; nothing is
   * saved until the form's 保存 is pressed, and the master never
   * changes. */
  songPicker?: {
    songs: SongRow[] | undefined;
    groups: PastSongGroup[];
    currentKeys: ReadonlySet<string>;
  };
  onClose: () => void;
  /** Back to the previous step of the add flow this form was reached
   * from (the song picker, or the add sheet for the direct kind forms).
   * Add flow only — edit modals never pass it. With unsaved edits, back
   * goes through the same discard strip as close — nothing is dropped
   * silently. */
  onBack?: () => void;
  onSave: (row: SetlistRow, opts: { addToMaster: boolean }) => void;
  onDelete?: () => void;
}) {
  const src = initial ?? prefill ?? null;
  const init = {
    kind: src?.kind ?? defaultKind,
    title: src?.title ?? "",
    key: src?.key ?? "",
    tempo: src?.tempo ?? "",
    duration: src ? String(src.durationMin) : "",
    gearNotes: src?.gearNotes ?? "",
    notes: src?.notes ?? "",
  };
  const [kind, setKind] = useState(init.kind);
  const [title, setTitle] = useState(init.title);
  const [key, setKey] = useState(init.key);
  const [tempo, setTempo] = useState(init.tempo);
  const [duration, setDuration] = useState(init.duration);
  const [gearNotes, setGearNotes] = useState(init.gearNotes);
  const [notes, setNotes] = useState(init.notes);
  const [addToMaster, setAddToMaster] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Which navigation (close vs. back) is waiting on the discard strip.
  const [pendingNav, setPendingNav] = useState<"close" | "back" | null>(null);
  const confirmingDiscard = pendingNav !== null;
  const [pickerOpen, setPickerOpen] = useState(false);

  // Song replacement (edit mode, 曲 rows): picking a song in the picker
  // rewrites only this form's song fields. The row's id / position /
  // kind stay as they are, the master is never touched, and nothing is
  // committed until 保存 — so the dirty check below (and its discard
  // strip) covers a replacement exactly like a manual edit.
  const applyPickedSong = (f: {
    title: string;
    key: string;
    tempo: string;
    durationMin: number;
    gearNotes: string;
    notes: string;
  }) => {
    setTitle(f.title);
    setKey(f.key);
    setTempo(f.tempo);
    setDuration(String(f.durationMin));
    setGearNotes(f.gearNotes);
    setNotes(f.notes);
    setError(null);
    setPickerOpen(false);
  };
  // The picker's 「新しい曲」 in replacement context: clear the song
  // fields so a brand-new song can be typed into this row instead.
  const clearSongFields = () => {
    setTitle("");
    setKey("");
    setTempo("");
    setDuration("");
    setGearNotes("");
    setNotes("");
    setError(null);
    setPickerOpen(false);
  };

  const dirty =
    JSON.stringify({ kind, title, key, tempo, duration, gearNotes, notes }) !==
    JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setPendingNav("close");
    else onClose();
  };
  const requestBack = () => {
    if (!onBack) return;
    if (dirty) setPendingNav("back");
    else onBack();
  };
  const submit = () => {
    if (kind === "曲" && !title.trim()) {
      setError("曲名を入力してください");
      return;
    }
    onSave(
      {
        id: initial?.id ?? uid("sl"),
        eventId: initial?.eventId ?? eventId,
        position: initial?.position ?? 0,
        kind,
        title: title.trim(),
        key: key.trim(),
        tempo: tempo.trim(),
        durationMin: Math.max(0, Number(duration) || 0),
        gearNotes: gearNotes.trim(),
        notes: notes.trim(),
      },
      { addToMaster: masterToggle && addToMaster },
    );
  };

  return (
    <>
    <ModalShell
      title={initial ? "項目を編集" : "項目を追加"}
      onClose={pickerOpen ? () => undefined : requestClose}
      onBack={onBack && !pickerOpen ? requestBack : undefined}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={() => {
              if (pendingNav === "back" && onBack) onBack();
              else onClose();
            }}
            onResume={() => setPendingNav(null)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="種別">
            <select
              aria-label="項目の種別"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={`${inputCls} pr-9`}
              style={selectStyle}
            >
              {SETLIST_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </Field>
          {initial && songPicker && kind === "曲" && (
            <button
              type="button"
              aria-label="曲を選ぶ"
              onClick={() => setPickerOpen(true)}
              className="flex min-h-11 w-full items-center gap-2 rounded-[10px] bg-[var(--space-surface-alt)] px-3 text-left text-base"
            >
              <ListMusic
                size={18}
                aria-hidden
                className="shrink-0 text-[var(--dim)]"
              />
              <span className="min-w-0 flex-1">曲を選ぶ</span>
              <ChevronRight
                size={18}
                aria-hidden
                className="shrink-0 text-[var(--dim)]"
              />
            </button>
          )}
          <Field label={kind === "曲" ? "曲名" : "タイトル"}>
            <input
              aria-label="タイトル"
              {...FIELDS.saveData.data.setlist.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder={kind === "MC" ? "例：MC（自己紹介）" : ""}
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          {kind === "曲" && (
            <div className="grid grid-cols-3 gap-3">
              <Field label="キー">
                <input
                  aria-label="キー"
                  {...FIELDS.saveData.data.setlist.key}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  onFocus={scrollFieldIntoView}
                  placeholder="Am"
                  className={inputCls}
                />
              </Field>
              <Field label="テンポ ♩=">
                <input
                  aria-label="テンポ"
                  {...FIELDS.saveData.data.setlist.tempo}
                  value={tempo}
                  onChange={(e) => setTempo(e.target.value)}
                  onFocus={scrollFieldIntoView}
                  inputMode="numeric"
                  placeholder="92"
                  className={`${inputCls} no-spinner`}
                />
              </Field>
              <Field label="長さ">
                <MinutesInput
                  ariaLabel="長さ（分）"
                  fieldProps={{ ...FIELDS.saveData.data.setlist.durationMin }}
                  value={duration}
                  onChange={setDuration}
                />
              </Field>
            </div>
          )}
          {kind !== "曲" && (
            <Field label="長さ">
              <MinutesInput
                ariaLabel="長さ（分）"
                fieldProps={{ ...FIELDS.saveData.data.setlist.durationMin }}
                value={duration}
                onChange={setDuration}
              />
            </Field>
          )}
          <Field label="音色・機材メモ">
            <input
              aria-label="音色・機材メモ"
              {...FIELDS.saveData.data.setlist.gearNotes}
              value={gearNotes}
              onChange={(e) => setGearNotes(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：Vib + ディレイ長め、Synはパッド"
              className={inputCls}
            />
          </Field>
          <Field label="メモ">
            <AutoTextarea
              aria-label="メモ"
              {...FIELDS.saveData.data.setlist.notes}
              value={notes}
              onChange={setNotes}
              rows={2}
            />
          </Field>
          {masterToggle && kind === "曲" && (
            <div className="flex min-h-11 items-center justify-between gap-3">
              <span className="text-[15px]">曲リストにも追加</span>
              <button
                type="button"
                role="switch"
                aria-checked={addToMaster}
                aria-label="曲リストにも追加"
                onClick={() => setAddToMaster((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  addToMaster ? "bg-[var(--text)]" : "bg-[var(--border)]"
                }`}
              >
                <span
                  aria-hidden
                  className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-all ${
                    addToMaster ? "left-[22px]" : "left-0.5"
                  }`}
                />
              </button>
            </div>
          )}
        </div>
        {onDelete ? (
          <DeleteFooter onDelete={onDelete} />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
    {pickerOpen &&
      songPicker &&
      (songPicker.songs !== undefined ? (
        <MasterSongsPicker
          songs={songPicker.songs}
          currentKeys={songPicker.currentKeys}
          onClose={() => setPickerOpen(false)}
          onBack={() => setPickerOpen(false)}
          onPick={(song) => applyPickedSong(song)}
          onNewSong={clearSongFields}
        />
      ) : (
        <PastSongsPicker
          groups={songPicker.groups}
          currentKeys={songPicker.currentKeys}
          onClose={() => setPickerOpen(false)}
          onBack={() => setPickerOpen(false)}
          onPick={(row) => applyPickedSong(row)}
          onNewSong={clearSongFields}
        />
      ))}
    </>
  );
}

function ScheduleForm({
  eventId,
  initial,
  onClose,
  onSave,
  onDelete,
}: {
  eventId: string;
  initial: ScheduleRow | null;
  onClose: () => void;
  onSave: (row: ScheduleRow) => void;
  onDelete?: () => void;
}) {
  const init = {
    label: initial?.label ?? "",
    time: initial?.time ?? "",
    duration: initial ? String(initial.durationMin) : "",
    notes: initial?.notes ?? "",
  };
  const [label, setLabel] = useState(init.label);
  const [time, setTime] = useState(init.time);
  const [duration, setDuration] = useState(init.duration);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ label, time, duration, notes }) !== JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!label.trim()) {
      setError("内容を入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("sc"),
      eventId: initial?.eventId ?? eventId,
      position: initial?.position ?? 0,
      time,
      label: label.trim(),
      durationMin: Math.max(0, Number(duration) || 0),
      notes: notes.trim(),
    });
  };

  return (
    <ModalShell
      title={initial ? "進行を編集" : "進行を追加"}
      onClose={requestClose}
      onSave={submit}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        {confirmingDiscard && (
          <DiscardStrip
            onDiscard={onClose}
            onResume={() => setConfirmingDiscard(false)}
          />
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <Field label="内容">
            <input
              aria-label="進行の内容"
              {...FIELDS.saveData.data.schedule.label}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：サウンドチェック"
              list="schedule-kind-suggestions"
              className={inputCls}
            />
            <datalist id="schedule-kind-suggestions">
              {SCHEDULE_KINDS.map((k) => (
                <option key={k} value={k} />
              ))}
              <option value="リハーサル" />
              <option value="転換" />
              <option value="物販" />
              <option value="打ち上げ" />
            </datalist>
          </Field>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="開始時刻" optional>
              <input
                aria-label="開始時刻"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={`${inputCls} ${timeColorCls(time)}`}
              />
            </Field>
            <Field label="所要時間">
              <MinutesInput
                ariaLabel="所要時間（分）"
                fieldProps={{ ...FIELDS.saveData.data.schedule.durationMin }}
                value={duration}
                onChange={setDuration}
              />
            </Field>
          </div>
          <Field label="メモ">
            <AutoTextarea
              aria-label="メモ"
              {...FIELDS.saveData.data.schedule.notes}
              value={notes}
              onChange={setNotes}
              rows={2}
            />
          </Field>
        </div>
        {onDelete ? (
          <DeleteFooter onDelete={onDelete} />
        ) : (
          <div aria-hidden className="shrink-0 pb-safe" />
        )}
      </form>
    </ModalShell>
  );
}

function ConfirmModal({
  title,
  body,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ModalShell title="確認" onClose={onCancel} variant="center">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        <p className="font-bold leading-snug">{title}</p>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">{body}</p>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex h-11 items-center rounded-full bg-[var(--space-surface-alt)] px-5"
        >
          やめる
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="flex h-11 items-center rounded-full bg-red-700 px-5 font-bold text-white"
        >
          {confirmLabel}
        </button>
      </div>
      <div aria-hidden className="shrink-0 pb-safe" />
    </ModalShell>
  );
}
