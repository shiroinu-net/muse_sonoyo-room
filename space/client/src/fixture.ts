// Fixture (verification) mode.
//
// Activated ONLY by the `?fixture=1` URL query. There is no UI entry point.
// In fixture mode the client never constructs the real API client (see
// api.ts): every action is served by the in-memory fake below (saveData
// swaps the fake's in-memory dataset so post-save rendering can be
// verified; it still persists nothing), and nothing touches the network,
// the production sheet/DB, or the production React Query cache namespace.
// Normal mode (no query) is completely unaffected — this module's exports
// are inert constants then.
//
// Optional probes (`&probe=sheet,menu,memo,schedule,stage,hmenu`) ask
// the UI to open a specific surface after first render so audit captures
// can see it. Probes are only ever read inside fixture mode.
//
// View-state params (fixture mode only) select the exact display state for
// a capture: `&tab=run|list`, `&stage=N` (1-based stage position),
// `&modal=edit:N|sched:N|event|new|copy` ("copy" = the add form prefilled
// from a past song), `&picker=1|versions` (past-song picker, optionally
// drilled into the first multi-version song), `&sort=1` (reorder mode),
// `&memo=1` (event memo expanded), `&fee=picker|new|edit` (ギャラ flow,
// with the #fees hash), `&idea=new|edit` (idea form, with the #ideas
// hash), `&tag=<name>` (ideas page pre-filtered by that tag, with the
// #ideas hash). They never affect production mode or the API.

import type { ActionClient, ApiResponse } from "@hatch/space-sdk/client";
import type { Actions } from "../../server/src/actions";

type Client = ActionClient<typeof Actions>;
type StateResponse = ApiResponse<Client, "getState">;
type Dataset = NonNullable<StateResponse["data"]>;
type EventRow = Dataset["events"][number];
type SetlistRow = Dataset["setlist"][number];
type ScheduleRow = Dataset["schedule"][number];
type SongRow = NonNullable<Dataset["songs"]>[number];
type IdeaRow = NonNullable<Dataset["ideas"]>[number];
type MerchStateResponse = ApiResponse<Client, "getMerchState">;
type MerchDataset = NonNullable<MerchStateResponse["data"]>;
type MerchProductRow = MerchDataset["products"][number];
type MerchSaleRow = MerchDataset["sales"][number];

const QUERY: URLSearchParams | null = (() => {
  if (typeof window === "undefined") return null;
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return null;
  }
})();

export const FIXTURE_MODE: boolean = QUERY?.get("fixture") === "1";

const PROBE_NAMES = ["sheet", "menu", "memo", "schedule", "stage", "hmenu"] as const;
export type ProbeName = (typeof PROBE_NAMES)[number];

export const FIXTURE_PROBES: ReadonlySet<ProbeName> = (() => {
  const set = new Set<ProbeName>();
  if (!FIXTURE_MODE) return set;
  const raw = QUERY?.get("probe") ?? "";
  for (const part of raw.split(",")) {
    const name = part.trim();
    if ((PROBE_NAMES as readonly string[]).includes(name)) {
      set.add(name as ProbeName);
    }
  }
  return set;
})();

export interface FixtureView {
  tab: "setlist" | "schedule" | null;
  /** 1-based stage position, or null. */
  stage: number | null;
  /** Raw `modal` param: "edit:N" | "sched:N" | "event" | "new" | "copy". */
  modal: string | null;
  /** Raw `picker` param: "1" (list) | "versions" (drilled into versions). */
  picker: string | null;
  sort: boolean;
  memo: boolean;
  /** Raw `fee` param: "picker" (event picker) | "new" (fee form for the
   * first unrecorded event) | "edit" (fee form for the first recorded
   * event). Used with the #fees hash to capture the ギャラ flow. */
  fee: string | null;
  /** Raw `idea` param: "new" (idea form) | "edit" (idea form for the
   * most recently updated idea). Used with the #ideas hash. */
  idea: string | null;
  /** Raw `tag` param: tag name the ideas page starts filtered by.
   * Used with the #ideas hash. */
  tag: string | null;
  /** Raw `mtab` param: "products" opens the 物販・ギャラ page's
   * 商品 modal on load; "fees" starts the page on its ギャラ tab.
   * Used with the #merch hash. */
  mtab: string | null;
  /** Raw `sale` param: "new" (sale form) | "edit" (sale form for the
   * first fixture sale). Used with the #merch hash. */
  sale: string | null;
}

export const FIXTURE_VIEW: FixtureView = (() => {
  const view: FixtureView = {
    tab: null,
    stage: null,
    modal: null,
    picker: null,
    sort: false,
    memo: false,
    fee: null,
    idea: null,
    tag: null,
    mtab: null,
    sale: null,
  };
  if (!FIXTURE_MODE || !QUERY) return view;
  const tab = QUERY.get("tab");
  if (tab === "run" || tab === "schedule") view.tab = "schedule";
  if (tab === "list" || tab === "setlist") view.tab = "setlist";
  const stageRaw = QUERY.get("stage");
  if (stageRaw != null) {
    const n = Number.parseInt(stageRaw, 10);
    if (Number.isFinite(n) && n >= 1) view.stage = n;
  }
  view.modal = QUERY.get("modal");
  view.picker = QUERY.get("picker");
  view.fee = QUERY.get("fee");
  view.idea = QUERY.get("idea");
  view.tag = QUERY.get("tag");
  view.mtab = QUERY.get("mtab");
  view.sale = QUERY.get("sale");
  view.sort = QUERY.get("sort") === "1";
  view.memo = QUERY.get("memo") === "1";
  return view;
})();

function dateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

// 300+ character dummy memo (layout / expand-collapse verification only).
const LONG_MEMO =
  "検証用の長文メモです。当日の流れをここにまとめておきます。入りは開場の2時間前、到着したらまず会場の担当者へ挨拶して搬入経路を確認します。機材はステージ上手に集約し、セッティングが終わり次第サウンドチェックに入ります。チェックでは全体のバランスよりも先に、返しの聞こえ方とハウリングの有無を優先して確認します。本番中は曲間のつなぎを短くし、MCは1回だけに絞ります。終演後は物販の列が落ち着くまで控室で待機し、撤収はスタッフの誘導に従います。忘れ物チェックは2人で声を掛け合いながら行い、最後に会場へお礼を伝えて解散します。当日の天候や交通状況によっては集合時刻が前後する可能性があるため、前日夜のうちに最終確認の連絡を取り合います。このメモは表示確認のためのダミーであり、実際の予定ではありません。";

type SetlistSeed = Omit<SetlistRow, "id" | "eventId" | "position">;

const SONG = (
  title: string,
  key: string,
  tempo: string,
  durationMin: number,
  gearNotes = "",
  notes = "",
): SetlistSeed => ({ kind: "曲", title, key, tempo, durationMin, gearNotes, notes });

// The upcoming event carries a full setlist (7 songs + MC + impro + link +
// break) so the phone-height fit and the non-song rows can be verified. MC
// and break rows intentionally repeat their kind as the title (the old
// "MC MC" duplication case) and the MC row's memo first line is what should
// show. The インプロ and 繋ぎ rows carry real titles on purpose: their kind
// labels are wider than the 28px number column, so this is the regression
// case for the label overlapping the title.
const NEXT_SETLIST: SetlistSeed[] = [
  SONG("ダミー曲1", "Am", "92", 5, "Vib: ハードマレット、Syn: パッド系"),
  SONG("ダミー曲2", "G", "120", 5, "HandSonic メイン、ルーパー併用"),
  {
    kind: "インプロ",
    title: "River",
    key: "",
    tempo: "",
    durationMin: 4,
    gearNotes: "",
    notes: "",
  },
  {
    kind: "MC",
    title: "MC",
    key: "",
    tempo: "",
    durationMin: 2,
    gearNotes: "",
    notes: "メンバー紹介と次回ライブの告知\n物販の案内もここで",
  },
  SONG("ダミー曲3", "Dm", "76", 6, "reface CP: ローズ系、ディレイ長め"),
  {
    kind: "繋ぎ",
    title: "マテリアル系",
    key: "",
    tempo: "",
    durationMin: 3,
    gearNotes: "",
    notes: "",
  },
  SONG("ダミー曲4", "C", "104", 4),
  {
    kind: "休憩",
    title: "休憩",
    key: "",
    tempo: "",
    durationMin: 10,
    gearNotes: "",
    notes: "",
  },
  SONG("ダミー曲5", "Em", "88", 5, "", "照明は暗めから入る"),
  SONG("ダミー曲6", "A", "132", 5),
  SONG("ダミー曲7（アンコール）", "D", "96", 4),
];

const PAST_SETLIST: SetlistSeed[] = [
  SONG("ダミー曲1", "Am", "92", 4.5, "Vib: ハードマレット、Syn: パッド系"),
  SONG("ダミー曲2", "G", "120", 5, "HandSonic メイン、ルーパー併用"),
  // Same title as the G version above (and in the upcoming event) but a
  // different key: the past-song picker must show ダミー曲2 with a ×N
  // version badge and let the version be chosen.
  SONG("ダミー曲2", "A", "118", 5, "HandSonic サブ、ルーパーなし"),
  {
    kind: "MC",
    title: "MC",
    key: "",
    tempo: "",
    durationMin: 2,
    gearNotes: "",
    notes: "",
  },
  SONG("ダミー曲3", "Dm", "76", 6, "reface CP: ローズ系、ディレイ長め"),
  {
    kind: "休憩",
    title: "休憩",
    key: "",
    tempo: "",
    durationMin: 10,
    gearNotes: "",
    notes: "",
  },
];

function fixtureSetlist(eventId: string, tag: string): SetlistRow[] {
  const rows = tag === "next" ? NEXT_SETLIST : PAST_SETLIST;
  return rows.map((r, i) => ({
    ...r,
    id: `fx-sl-${tag}-${i + 1}`,
    eventId,
    position: i + 1,
  }));
}

function fixtureSchedule(eventId: string, tag: string): ScheduleRow[] {
  // The upcoming event's run sheet has one mid-list pinned start time
  // (15:15 soundcheck) that differs from the accumulated start (15:00),
  // so the "指定" second line can be verified in its shown state.
  const rows: Array<Omit<ScheduleRow, "id" | "eventId" | "position">> =
    tag === "next"
      ? [
          { time: "13:00", label: "入り・セッティング", durationMin: 60, notes: "" },
          { time: "", label: "搬入・セッティング確認", durationMin: 60, notes: "" },
          {
            time: "15:15",
            label: "サウンドチェック",
            durationMin: 15,
            notes: "返しのバランスを先に確認\nハウリング注意",
          },
          { time: "", label: "客入れ", durationMin: 30, notes: "" },
          { time: "", label: "本番", durationMin: 45, notes: "" },
        ]
      : [
          { time: "13:00", label: "入り・セッティング", durationMin: 60, notes: "" },
          { time: "", label: "サウンドチェック", durationMin: 45, notes: "" },
          { time: "", label: "本番", durationMin: 90, notes: "" },
        ];
  return rows.map((r, i) => ({
    ...r,
    id: `fx-sc-${tag}-${i + 1}`,
    eventId,
    position: i + 1,
  }));
}

// Song master fixture: the setlists' songs as master records, Session in
// two versions (3分版 / 5分版), ダミー曲2 in two key versions, and one
// master-only song that no event has played yet.
const FIXTURE_SONGS: Array<Omit<SongRow, "id" | "position">> = [
  { title: "Session", version: "3分版", key: "Em", tempo: "100", durationMin: 3, gearNotes: "HandSonic のみ", notes: "" },
  { title: "Session", version: "5分版", key: "Em", tempo: "100", durationMin: 5, gearNotes: "HandSonic + ルーパー", notes: "後半で展開する" },
  { title: "ダミー曲1", version: "", key: "Am", tempo: "92", durationMin: 5, gearNotes: "Vib: ハードマレット、Syn: パッド系", notes: "" },
  { title: "ダミー曲2", version: "", key: "G", tempo: "120", durationMin: 5, gearNotes: "HandSonic メイン、ルーパー併用", notes: "" },
  { title: "ダミー曲2", version: "別Key版", key: "A", tempo: "118", durationMin: 5, gearNotes: "HandSonic サブ、ルーパーなし", notes: "" },
  { title: "ダミー曲3", version: "", key: "Dm", tempo: "76", durationMin: 6, gearNotes: "reface CP: ローズ系、ディレイ長め", notes: "" },
  { title: "ダミー曲4", version: "", key: "C", tempo: "104", durationMin: 4, gearNotes: "", notes: "" },
  { title: "ダミー曲5", version: "", key: "Em", tempo: "88", durationMin: 5, gearNotes: "", notes: "照明は暗めから入る" },
  { title: "ダミー曲6", version: "", key: "A", tempo: "132", durationMin: 5, gearNotes: "", notes: "" },
  { title: "ダミー曲7（アンコール）", version: "", key: "D", tempo: "96", durationMin: 4, gearNotes: "", notes: "" },
  { title: "未演奏の新曲", version: "", key: "Bm", tempo: "84", durationMin: 4, gearNotes: "", notes: "まだライブで演奏していない曲" },
];

function fixtureSongs(): SongRow[] {
  return FIXTURE_SONGS.map((s, i) => ({
    ...s,
    id: `fx-sg-${i + 1}`,
    position: i + 1,
  }));
}

// Idea notes fixture: three memos with staggered updated_at values so
// the newest-first ordering is visible in captures. Tags overlap on
// purpose ("機材" on two rows, "演出" on one) so tag display and the
// tag filter are both verifiable.
const FIXTURE_IDEAS: Array<Omit<IdeaRow, "id" | "position">> = [
  {
    title: "検証アイディア（古い）",
    body: "これは表示確認用のダミーのアイディアです。本文の冒頭が一覧に出ることを確認するための文章です。",
    updatedAt: "2026-12-01T10:00:00.000Z",
    tags: "機材",
  },
  {
    title: "検証アイディア（新しい）",
    body: "更新の新しい順に並ぶかを確認するためのダミーです。\n2行目も入っています。",
    updatedAt: "2026-12-12T09:30:00.000Z",
    tags: "機材, 演出",
  },
  {
    title: "検証アイディア（中間）",
    body: "3件の並び順（新しい順）を確認するためのダミーです。",
    updatedAt: "2026-12-08T18:45:00.000Z",
    tags: "",
  },
];

function fixtureIdeas(): IdeaRow[] {
  return FIXTURE_IDEAS.map((s, i) => ({
    ...s,
    id: `fx-id-${i + 1}`,
    position: i + 1,
  }));
}

function buildFixtureDataset(): Dataset {
  const past: EventRow = {
    id: "fx-event-past",
    title: "検証イベント（過去）",
    date: dateOffset(-14),
    kind: "ライブ",
    venue: "テスト会場A",
    openTime: "17:30",
    startTime: "18:00",
    notes: LONG_MEMO,
    feeAmount: 30000,
    feeStatus: "受領済",
    feeRecorded: true,
  };
  const next: EventRow = {
    id: "fx-event-next",
    title: "検証イベント（今後）",
    date: dateOffset(7),
    kind: "ライブ",
    venue: "テスト会場B",
    openTime: "15:30",
    startTime: "16:00",
    notes: LONG_MEMO,
    feeAmount: 25000,
    feeStatus: "確定",
    feeRecorded: true,
  };
  // No ギャラ record: the fees page must not list this event, and the
  // add-flow picker must offer it as the candidate.
  const unrecorded: EventRow = {
    id: "fx-event-unrecorded",
    title: "検証イベント（ギャラ未記録）",
    date: dateOffset(-30),
    kind: "ライブ",
    venue: "テスト会場C",
    openTime: "17:30",
    startTime: "18:00",
    notes: "",
    feeAmount: 0,
    feeStatus: "",
    feeRecorded: false,
  };
  return {
    events: [unrecorded, past, next],
    setlist: [
      ...fixtureSetlist(past.id, "past"),
      ...fixtureSetlist(next.id, "next"),
    ],
    schedule: [
      ...fixtureSchedule(past.id, "past"),
      ...fixtureSchedule(next.id, "next"),
    ],
    songs: fixtureSongs(),
    ideas: fixtureIdeas(),
  };
}

const FIXTURE_STATE: StateResponse = {
  linked: true,
  spreadsheetId: "fx-spreadsheet",
  spreadsheetUrl: null,
  sheetTitle: "検証用データ",
  syncStatus: "idle",
  syncMessage: "",
  syncUpdatedAt: null,
  data: buildFixtureDataset(),
  dataUpdatedAt: null,
  pushPending: false,
};

// Merch fixture: mirrors the merch tabs of the real main sheet (4
// products, 5 sales) so the page's history-derived totals can be
// checked against known numbers — 総売上 ¥15,800 / 総販売数 11.
const FIXTURE_PRODUCTS: Array<Omit<MerchProductRow, "id" | "position">> = [
  { name: "ステッカー", price: 300 },
  { name: "シンバルキーホルダー", price: 2000 },
  { name: "シンバルピアス 片耳", price: 3000 },
  { name: "シンバルピアス 両耳", price: 5000 },
];

const FIXTURE_SALES: Array<Omit<MerchSaleRow, "id" | "position">> = [
  { date: "2026-10-30", place: "Shimmer", productName: "ステッカー", unitPrice: 300, quantity: 1, notes: "" },
  { date: "2026-10-30", place: "Shimmer", productName: "シンバルキーホルダー", unitPrice: 2000, quantity: 3, notes: "" },
  { date: "2026-10-30", place: "Shimmer", productName: "シンバルピアス 両耳", unitPrice: 5000, quantity: 1, notes: "" },
  { date: "2026-11-07", place: "Sound Pit vol.2", productName: "ステッカー", unitPrice: 300, quantity: 5, notes: "マグマカイロ付き" },
  { date: "2026-12-12", place: "", productName: "シンバルピアス 片耳", unitPrice: 3000, quantity: 1, notes: "" },
];

function buildFixtureMerchDataset(): MerchDataset {
  return {
    products: FIXTURE_PRODUCTS.map((p, i) => ({
      ...p,
      id: `mp_${i + 1}`,
      position: i + 1,
    })),
    sales: FIXTURE_SALES.map((s, i) => ({
      ...s,
      id: `ms_${i + 1}`,
      position: i + 1,
    })),
  };
}

const FIXTURE_MERCH_STATE: MerchStateResponse = {
  linked: true,
  spreadsheetId: "fx-spreadsheet",
  spreadsheetUrl: null,
  sheetTitle: "SONOYO セットリスト・進行表（検証用）",
  syncStatus: "idle",
  syncMessage: "",
  syncUpdatedAt: null,
  data: buildFixtureMerchDataset(),
  dataUpdatedAt: null,
  pushPending: false,
};

// In-memory working copy for the fixture fake: `saveData` replaces it
// and `getState` serves it, so a save made during verification is
// reflected in the list and totals exactly like production. It lives
// only in this module's memory — no network, no storage, and a reload
// resets it to the seed dataset above.
let fixtureData: Dataset = buildFixtureDataset();
let fixtureMerchData: MerchDataset = buildFixtureMerchDataset();

/**
 * Fake API for fixture mode. getState returns the in-memory fixture
 * dataset; saveData swaps that in-memory copy (see above) and every
 * other write action is a no-op that resolves successfully — nothing
 * ever touches the network or production storage.
 */
export function createFixtureApi(): Client {
  const ok = async (): Promise<{ ok: true }> => ({ ok: true });
  const api: Client = {
    getState: async () => ({ ...FIXTURE_STATE, data: fixtureData }),
    requestSetup: ok,
    completeSetup: ok,
    linkSheet: ok,
    requestPull: ok,
    applyPulledData: ok,
    saveData: async (args) => {
      // The request type leaves defaulted fields (feeAmount/feeStatus)
      // optional; the served dataset type has them filled.
      fixtureData = {
        ...args.data,
        events: args.data.events.map((e) => ({
          ...e,
          feeAmount: e.feeAmount ?? 0,
          feeStatus: e.feeStatus ?? "",
          feeRecorded: e.feeRecorded ?? false,
        })),
        ideas: args.data.ideas?.map((i) => ({ ...i, tags: i.tags ?? "" })),
      };
      return { ok: true as const };
    },
    requestPush: ok,
    getPushPayload: async () => ({
      spreadsheetId: "fx-spreadsheet",
      data: null,
      payloadUpdatedAt: null,
      includeSongs: false,
      includeIdeas: false,
    }),
    confirmPushed: ok,
    reportSyncError: ok,
    unlinkSheet: ok,
    getMerchState: async () => ({ ...FIXTURE_MERCH_STATE, data: fixtureMerchData }),
    requestMerchPull: ok,
    applyMerchPulledData: ok,
    saveMerchData: async (args) => {
      fixtureMerchData = args.data;
      return { ok: true as const };
    },
    requestMerchPush: ok,
    getMerchPushPayload: async () => ({
      spreadsheetId: "fx-spreadsheet",
      data: null,
      payloadUpdatedAt: null,
    }),
    confirmMerchPushed: ok,
    reportMerchSyncError: ok,
  };
  return api;
}
