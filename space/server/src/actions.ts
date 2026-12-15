// Actions for SONOYO部屋データベース.
//
// The Google Spreadsheet is the source of truth. This DB holds only:
//   - sheet_link:    pointer (id/URL) to the shared spreadsheet
//   - cache_snapshot: last known sheet contents, for instant rendering
//   - push_payload:  edits waiting to be written back to the sheet
//   - sync_state:    human-readable sync status
//
// All sheet I/O goes through background agent tasks (ctx.agent.spawnTask)
// because the Google Sheets connector CLI is agent-only. A task reads or
// writes the sheet with `/opt/hatch/bin/hatch_gws_cli sheets ...` and
// reports back through the callback actions below.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";

export const SHEET_TITLE = "SONOYO部屋データベース";
export const TAB_EVENTS = "events";
export const TAB_SETLIST = "setlist";
export const TAB_SCHEDULE = "schedule";
export const TAB_SONGS = "songs";
export const TAB_IDEAS = "ideas";
export const EVENT_HEADERS = [
  "id", "title", "date", "kind", "venue", "open_time", "start_time", "notes",
  "fee_amount", "fee_status", "fee_recorded",
];
export const SETLIST_HEADERS = [
  "id", "event_id", "position", "kind", "title", "key", "tempo",
  "duration_min", "gear_notes", "notes",
];
export const SCHEDULE_HEADERS = [
  "id", "event_id", "position", "time", "label", "duration_min", "notes",
];
export const SONG_HEADERS = [
  "id", "position", "title", "version", "key", "tempo",
  "duration_min", "gear_notes", "notes",
];
export const IDEA_HEADERS = [
  "id", "title", "detail", "tags", "created_at", "updated_at", "status",
];

const eventRow = z.object({
  id: z.string().min(1).max(64),
  title: z.string().max(200),
  date: z.string().max(10),
  kind: z.string().max(40),
  venue: z.string().max(200),
  openTime: z.string().max(5),
  startTime: z.string().max(5),
  notes: z.string().max(2000),
  // Fee (ギャラ) fields. Defaulted so datasets/sheets written before the
  // fee columns existed still parse: amount 0, status "" (= 未定).
  // feeRecorded distinguishes "no fee record yet" from a record saved
  // with an empty amount and status 未定 — the ギャラ page lists only
  // recorded events.
  feeAmount: z.number().min(0).max(1000000000).default(0),
  feeStatus: z.string().max(20).default(""),
  feeRecorded: z.boolean().default(false),
});
const setlistRow = z.object({
  id: z.string().min(1).max(64),
  eventId: z.string().min(1).max(64),
  position: z.number().int().min(0).max(100000),
  kind: z.string().max(40),
  title: z.string().max(200),
  key: z.string().max(20),
  tempo: z.string().max(10),
  durationMin: z.number().min(0).max(600),
  gearNotes: z.string().max(1000),
  notes: z.string().max(2000),
});
const scheduleRow = z.object({
  id: z.string().min(1).max(64),
  eventId: z.string().min(1).max(64),
  position: z.number().int().min(0).max(100000),
  time: z.string().max(5),
  label: z.string().max(200),
  durationMin: z.number().min(0).max(600),
  notes: z.string().max(2000),
});
const songRow = z.object({
  id: z.string().min(1).max(64),
  position: z.number().int().min(0).max(100000),
  title: z.string().max(200),
  version: z.string().max(100),
  key: z.string().max(20),
  tempo: z.string().max(10),
  durationMin: z.number().min(0).max(600),
  gearNotes: z.string().max(1000),
  notes: z.string().max(2000),
});
const ideaRow = z.object({
  id: z.string().min(1).max(64),
  title: z.string().max(200),
  // Free-form detail text (the pre-rebuild schema called this `body`).
  // Defaulted so rows written under the old schema still parse; the
  // body→detail upgrade happens in upgradeIdeaRows before parsing.
  detail: z.string().max(5000).default(""),
  // Space-separated tag list, stored as-is in the tags column.
  // Defaulted so datasets/sheets written before the tags column existed
  // still parse (no tags).
  tags: z.string().max(500).default(""),
  // ISO timestamp strings, stored in the sheet as-is. createdAt is
  // defaulted for the same legacy reason (old rows only had
  // updated_at; upgradeIdeaRows fills createdAt from it).
  createdAt: z.string().max(40).default(""),
  updatedAt: z.string().max(40).default(""),
  // Work status: "未着手" / "進行中" / "完了", stored in the sheet
  // as-is. Defaulted "" (= 未着手) so rows written before the status
  // column existed still parse; upgradeIdeaRows normalizes anything
  // outside the three values back to "".
  status: z.string().max(20).default(""),
});
// `songs` is the song master (one record per version of a song). It is
// optional on purpose: datasets written before the master existed have no
// songs at all, and "absent" must stay distinguishable from "empty" — an
// absent songs must never wipe or recreate the songs tab.
// `ideas` follows the same rule: optional, so pre-ideas caches/sheets
// parse unchanged and an absent ideas never wipes the ideas tab.
const datasetSchema = z.object({
  events: z.array(eventRow).max(200),
  setlist: z.array(setlistRow).max(2000),
  schedule: z.array(scheduleRow).max(2000),
  songs: z.array(songRow).max(2000).optional(),
  ideas: z.array(ideaRow).max(2000).optional(),
});
type Dataset = z.infer<typeof datasetSchema>;

const EMPTY_DATASET: Dataset = { events: [], setlist: [], schedule: [] };

const okResponse = z.object({ ok: z.literal(true) });

type Db = ReturnType<Ctx["db"]>;

async function readLink(db: Db) {
  const rows = await db.select().from(schema.sheetLink);
  return rows[0] ?? null;
}

async function setSync(
  db: Db,
  status: "idle" | "setting_up" | "pulling" | "pushing" | "error",
  message: string,
) {
  await db
    .insert(schema.syncState)
    .values({ id: 1, status, message, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.syncState.id,
      set: { status, message, updatedAt: new Date() },
    });
}

async function writeCache(db: Db, data: Dataset) {
  await db
    .insert(schema.cacheSnapshot)
    .values({ id: 1, dataJson: JSON.stringify(data), updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.cacheSnapshot.id,
      set: { dataJson: JSON.stringify(data), updatedAt: new Date() },
    });
}

async function clearPush(db: Db) {
  await db.delete(schema.pushPayload);
}

async function readCacheDataset(db: Db): Promise<Dataset | null> {
  const rows = await db.select().from(schema.cacheSnapshot);
  const cache = rows[0] ?? null;
  if (!cache) return null;
  const raw: unknown = JSON.parse(cache.dataJson);
  upgradeIdeaRows(raw);
  // Legacy upgrade: caches written before the feeRecorded flag existed
  // have no such key on their events. A fee the user already entered
  // under the old build (amount > 0 or a status chosen) IS a record —
  // reconstruct the flag from the values so it stays listed. Caches
  // written by the current build always carry the key (true or false),
  // so an explicit false is never upgraded.
  if (raw != null && typeof raw === "object" && "events" in raw) {
    const events = (raw as { events: unknown }).events;
    if (Array.isArray(events)) {
      for (const ev of events) {
        if (ev != null && typeof ev === "object" && !("feeRecorded" in ev)) {
          const e = ev as { feeAmount?: unknown; feeStatus?: unknown };
          (ev as { feeRecorded: boolean }).feeRecorded =
            (typeof e.feeAmount === "number" && e.feeAmount > 0) ||
            (typeof e.feeStatus === "string" && e.feeStatus !== "");
        }
      }
    }
  }
  const parsed = datasetSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// A fee record exists when the flag says so OR when fee values are
// present (rows written before the flag existed, or edited directly in
// the sheet). Deleting a record clears the amount and status together
// with the flag, so this upgrade can never resurrect a deleted record.
function withRecordedFees(data: Dataset): Dataset {
  return {
    ...data,
    events: data.events.map((e) =>
      e.feeRecorded || e.feeAmount > 0 || e.feeStatus !== ""
        ? { ...e, feeRecorded: true }
        : e,
    ),
  };
}

// Legacy ideas upgrade, applied to raw (pre-zod) dataset JSON read
// from the cache or from a stored push payload: rows written under
// the old idea schema ({position, title, body, updated_at}) get their
// `body` text moved to `detail` and their `createdAt` filled from
// `updatedAt`, so no detail text is lost when the new schema parses
// them. The backfills key on "no usable value", not key absence: a
// row that carries `createdAt: ""` (or an empty `detail` next to a
// non-empty legacy `body`) is upgraded too. Old rows also stored
// tags comma-separated; they are rewritten to the new space-separated
// format here, so the next push writes the new format (the client
// parser accepts both either way). Rows already in the new shape are
// left untouched.
function upgradeIdeaRows(raw: unknown): void {
  if (raw == null || typeof raw !== "object" || !("ideas" in raw)) return;
  const ideas = (raw as { ideas: unknown }).ideas;
  if (!Array.isArray(ideas)) return;
  for (const idea of ideas) {
    if (idea == null || typeof idea !== "object") continue;
    const o = idea as Record<string, unknown>;
    if (
      (typeof o.detail !== "string" || o.detail === "") &&
      typeof o.body === "string" &&
      o.body !== ""
    ) {
      o.detail = o.body;
    }
    if (typeof o.createdAt !== "string" || o.createdAt === "") {
      o.createdAt = typeof o.updatedAt === "string" ? o.updatedAt : "";
    }
    if (typeof o.tags === "string" && /[、,]/.test(o.tags)) {
      const seen = new Set<string>();
      const parts: string[] = [];
      for (const part of o.tags.split(/[\s、,]+/)) {
        const t = part.replace(/^#/, "").trim();
        if (t && !seen.has(t)) {
          seen.add(t);
          parts.push(t);
        }
      }
      o.tags = parts.join(" ");
    }
    // Status: only the three known values survive; anything else
    // (including a missing key on pre-status rows) becomes "" which
    // the UI reads as 未着手.
    if (
      o.status !== "未着手" &&
      o.status !== "進行中" &&
      o.status !== "完了"
    ) {
      o.status = "";
    }
  }
}

function pullInstructions(spreadsheetId: string): string {
  return [
    `Googleスプレッドシート（ID: ${spreadsheetId}）の内容を読み取り、SONOYOアプリのキャッシュへ反映するタスクです。`,
    `手順1: まずタブ一覧を確認してください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets get --params '{"spreadsheetId":"${spreadsheetId}"}'（返ってくる sheets[].properties.title がタブ名です）。あわせて、返ってくる properties.title（スプレッドシート自体の名前）を控えておいてください。`,
    `手順2: "${TAB_SONGS}" タブと "${TAB_IDEAS}" タブの有無をそれぞれ独立に判定し、両方のケースを処理してから読み取りを行ってください。`,
    `【songs タブがある場合】batchGet の ranges に songs を含めてください。`,
    `【songs タブが無い場合（移行）】移行は冪等で、既存3タブ（${TAB_EVENTS}／${TAB_SETLIST}／${TAB_SCHEDULE}）には一切書き込みません。`,
    `S1. まず既存タブだけを batchGet で取得してください。`,
    `S2. タブを1つ追加してください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets batchUpdate --params '{"spreadsheetId":"${spreadsheetId}"}' --json '{"requests":[{"addSheet":{"properties":{"title":"${TAB_SONGS}"}}}]}'`,
    `S3. songs タブの A1 にヘッダー行を書いてください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets values update --params '{"spreadsheetId":"${spreadsheetId}","range":"${TAB_SONGS}!A1","valueInputOption":"RAW"}' --json '{"values":[${JSON.stringify(SONG_HEADERS)}]}'`,
    `S4. S1 で読んだ setlist のうち kind が「曲」の行から種データを作ってください。まとめ方: 曲名を NFKC 正規化＋前後の空白除去＋小文字化したものと、[duration_min, key, tempo, gear_notes] の組み合わせが同じ行は1レコードにまとめます（最初に現れた行を採用）。id は "sg_" + 採用した setlist 行の id としてください（再実行しても同じ id になります）。version は空文字です。並び順は曲名の読み順（日本語の五十音順。同名のものは duration_min の小さい順）で、position は 1 からの連番にしてください。`,
    `S5. 種データを songs タブへ書いてください: values update（範囲 "${TAB_SONGS}!A1"、valueInputOption: RAW）で、ヘッダー行＋種データ行をまとめて書きます。種データが0件ならヘッダー行だけを書いてください。`,
    `S6. 移行の途中で失敗したら、applyPulledData は呼ばずに reportSyncError アクションを message 付きで呼んでください。`,
    `【注意】songs タブが既にある場合は、中身が空でも種データを自動では作らないでください（全曲削除した状態を復活させないため）。種データを作るのは「タブが無かった」場合だけです。`,
    `【ideas タブがある場合】batchGet の ranges に ideas を含めてください。`,
    `【ideas タブが無い場合（新設）】種データは作りません。タブを1つ追加してください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets batchUpdate --params '{"spreadsheetId":"${spreadsheetId}"}' --json '{"requests":[{"addSheet":{"properties":{"title":"${TAB_IDEAS}"}}}]}'、続けて ideas タブの A1 にヘッダー行だけを書いてください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets values update --params '{"spreadsheetId":"${spreadsheetId}","range":"${TAB_IDEAS}!A1","valueInputOption":"RAW"}' --json '{"values":[${JSON.stringify(IDEA_HEADERS)}]}'。この場合 data の ideas は空配列です。新設に失敗したら applyPulledData は呼ばずに reportSyncError アクションを message 付きで呼んでください。`,
    `手順3: 存在するタブを一括取得してください（songs 移行を行った場合は移行で作った songs の内容を、ideas を新設した場合は空配列を、それぞれ data に含めてください）:`,
    `/opt/hatch/bin/hatch_gws_cli sheets spreadsheets values batchGet --params '{"spreadsheetId":"${spreadsheetId}","ranges":["${TAB_EVENTS}!A1:Z1000","${TAB_SETLIST}!A1:Z1000","${TAB_SCHEDULE}!A1:Z1000","${TAB_SONGS}!A1:Z1000","${TAB_IDEAS}!A1:Z1000"]}'（タブが無いものは ranges から除いてください）`,
    `列の対応（1行目はヘッダー）:`,
    `${TAB_EVENTS}: ${EVENT_HEADERS.join(",")} → {id,title,date,kind,venue,openTime,startTime,notes,feeAmount,feeStatus,feeRecorded}`,
    `${TAB_SETLIST}: ${SETLIST_HEADERS.join(",")} → {id,eventId,position,kind,title,key,tempo,durationMin,gearNotes,notes}`,
    `${TAB_SCHEDULE}: ${SCHEDULE_HEADERS.join(",")} → {id,eventId,position,time,label,durationMin,notes}`,
    `${TAB_SONGS}: ${SONG_HEADERS.join(",")} → {id,position,title,version,key,tempo,durationMin,gearNotes,notes}`,
    `${TAB_IDEAS}: ${IDEA_HEADERS.join(",")} → {id,title,detail,tags,createdAt,updatedAt,status}`,
    `【ideas の旧ヘッダー対応】ideas タブのヘッダーが旧形式（id, position, title, body, updated_at, tags）の場合は、列名で対応付けてください: body の値を detail とし、created_at 列が無いので createdAt は updated_at の値にしてください。position は捨ててください。tags は文字列のまま（スペース区切り）です。status 列が無い場合は status は空文字（＝未着手）です。`,
    `読み取り時の注意: 行の末尾の空セルは省略されて返ります。不足分は空文字で補ってください。position と durationMin は数値に変換し、変換できなければ 0 にしてください。feeAmount は数値に変換してください（「¥」やカンマが含まれていたら取り除いてから変換し、変換できなければ 0）。fee_status 列が無い・空の場合は feeStatus は空文字です（＝未定）。feeRecorded は fee_recorded セルの値が TRUE または 1 のとき true、それ以外は false です。ただし fee_recorded 列自体が無いシート（列追加前のシート）では、fee_amount が 0 より大きい行、または fee_status が空でない行を feeRecorded: true としてください（既存のギャラ記入を記録として引き継ぐため）。updated_at は文字列のまま updatedAt としてください（空なら空文字）。tags 列が無いシート（列追加前のシート）では tags は空文字です。status は「未着手」「進行中」「完了」のいずれかです。それ以外の値（空を含む）は空文字としてください（アプリ側で未着手として扱います）。それ以外はすべて文字列です。id が空の行は捨ててください。タブが空（values なし）の場合は空配列です。`,
    `変換した {events, setlist, schedule, songs, ideas} を、この後に案内されるコールバックアクションの引数 data としてそのまま渡し、手順1で控えたスプレッドシート自体の名前を sheetTitle としても渡してください（シート名の変更にアプリ側の表示が追随するためです）。（移行・新設が成功した場合も songs と ideas を含めてください）。失敗した場合は reportSyncError アクションを message 付きで呼んでください。`,
  ].join("\n");
}

function pushInstructions(spreadsheetId: string): string {
  return [
    `SONOYOアプリの編集内容を Googleスプレッドシート（ID: ${spreadsheetId}）へ書き戻すタスクです。`,
    `まず、このSpace（slug: sonoyo-setutorisuto-jin-xing-biao）の getPushPayload アクションを呼んで {spreadsheetId, data, payloadUpdatedAt, includeSongs, includeIdeas} を取得してください。data が null なら何もせず終了してください。payloadUpdatedAt の値は最後のコールバックでそのまま返してください。`,
    `data をタブの行列に変換してください（1行目はヘッダー、列順は厳密にこの通り）。`,
    `${TAB_EVENTS} ヘッダー: ${JSON.stringify(EVENT_HEADERS)} / 行: [id,title,date,kind,venue,openTime,startTime,notes,feeAmount,feeStatus,feeRecorded]（feeAmount は数値、feeRecorded は TRUE/FALSE）`,
    `${TAB_SETLIST} ヘッダー: ${JSON.stringify(SETLIST_HEADERS)} / 行: [id,eventId,position,kind,title,key,tempo,durationMin,gearNotes,notes]（position と durationMin は数値）`,
    `${TAB_SCHEDULE} ヘッダー: ${JSON.stringify(SCHEDULE_HEADERS)} / 行: [id,eventId,position,time,label,durationMin,notes]（position と durationMin は数値）`,
    `${TAB_SONGS} ヘッダー: ${JSON.stringify(SONG_HEADERS)} / 行: [id,position,title,version,key,tempo,durationMin,gearNotes,notes]（position と durationMin は数値）`,
    `${TAB_IDEAS} ヘッダー: ${JSON.stringify(IDEA_HEADERS)} / 行: [id,title,detail,tags,createdAt,updatedAt,status]（すべて文字列のまま。status は「未着手」「進行中」「完了」のいずれか、未着手は空文字でもよい）`,
    `【重要】${TAB_SONGS} タブへ書き込むのは includeSongs が true の場合だけです。includeSongs が false の場合、data.songs が含まれていても songs タブには一切触らないでください（タブを作ったり、空にしたり、書き換えたりしない）。`,
    `includeSongs が true で songs タブがまだ無い場合は、spreadsheets batchUpdate の addSheet でタブを作ってから書き込んでください。`,
    `【重要】${TAB_IDEAS} タブへ書き込むのは includeIdeas が true の場合だけです。includeIdeas が false の場合、data.ideas が含まれていても ideas タブには一切触らないでください（タブを作ったり、空にしたり、書き換えたりしない）。`,
    `includeIdeas が true で ideas タブがまだ無い場合は、spreadsheets batchUpdate の addSheet でタブを作ってから書き込んでください。`,
    `書き込み前に各タブの現在の行数を values get（範囲 "<tab>!A:A"）で数え、書き込み後に余った旧行が残る場合は values clear（範囲 "<tab>!A<新行数+1>:Z<旧行数>"）で消してください。values clear が使えない場合は空文字の行で values update して上書きしてください。`,
    `書き込みは各タブ: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets values update --params '{"spreadsheetId":"${spreadsheetId}","range":"<tab>!A1","valueInputOption":"RAW"}' --json '{"values":[[...],...]}'`,
    `全タブの書き込みが終わったら、この後に案内されるコールバックアクション（confirmPushed）を {payloadUpdatedAt: 取得した値} 付きで呼んでください。途中で失敗したら reportSyncError アクションを message 付きで呼んでください。`,
  ].join("\n");
}

// ---- Merch tabs (商品リスト / 販売履歴) ----
// The merch data lives in two tabs of the MAIN spreadsheet (the same
// sheet_link as events/setlist/schedule/songs/ideas — there is no
// second spreadsheet link anymore):
//   商品リスト: A 商品名 / B バリエーション / C 価格 / D 販売数 /
//     E 売上 — variation sits next to the name so each product row is
//     one variant. D:E hold one SUMPRODUCT formula per product row
//     aggregating 販売履歴 by 商品名＋バリエーション (two conditions),
//     so variants of one product count separately. The totals summary
//     lives OUTSIDE the table at the top right: G1:H1 = 総売上
//     (=SUM of 販売履歴 金額), G2:H2 = 総販売数 (=SUM of 数量); F is a
//     blank spacer column. The app writes A:E only (A:C values, D:E
//     formulas) and never touches F:H.
//   販売履歴: A 日付 / B イベント・販売場所 / C 商品名 /
//     D バリエーション / E 単価 / F 数量 / G 金額 / H 備考 — fully
//     app-owned; 金額 is written as a computed value (単価 × 数量),
//     and 日付 cells are real sheet dates.
//   セット: A セット名 / B セット価格 / C 商品名 / D バリエーション /
//     E 数量 — one row per set item; consecutive rows sharing
//     セット名＋セット価格 form one set definition.
// None of the tabs has an id column: ids are derived from the 1-based
// data row order at pull time (mp_N / ms_N / st_N) and rows are
// rewritten in dataset order on push, so they stay stable across
// syncs.
export const TAB_PRODUCTS = "商品リスト";
export const TAB_SALES = "販売履歴";
export const TAB_SETS = "セット";
export const SET_DEF_HEADERS = [
  "セット名", "セット価格", "商品名", "バリエーション", "数量",
];
export const PRODUCT_HEADERS = ["商品名", "バリエーション", "価格"];
export const PRODUCT_FORMULA_HEADERS = ["販売数", "売上"];
export const SALE_HEADERS = [
  "日付", "イベント・販売場所", "商品名", "バリエーション", "単価",
  "数量", "金額", "備考",
];
export const VARIANT_HEADER = "バリエーション";

// Per-row aggregate formulas for 商品リスト D (販売数) / E (売上).
// Two conditions (販売履歴 C=商品名 and D=バリエーション) so each
// variant aggregates separately; row N references its own row's A/B.
function productCountFormula(row: number): string {
  return `=SUMPRODUCT(('${TAB_SALES}'!$C$2:$C$1000=$A${row})*('${TAB_SALES}'!$D$2:$D$1000=$B${row})*'${TAB_SALES}'!$F$2:$F$1000)`;
}
function productRevenueFormula(row: number): string {
  return `=SUMPRODUCT(('${TAB_SALES}'!$C$2:$C$1000=$A${row})*('${TAB_SALES}'!$D$2:$D$1000=$B${row})*'${TAB_SALES}'!$G$2:$G$1000)`;
}

const merchProductRow = z.object({
  id: z.string().min(1).max(64),
  position: z.number().int().min(0).max(100000),
  name: z.string().max(200),
  price: z.number().min(0).max(100000000),
  // Variation label (e.g. 両耳 / 片耳). Defaulted so pre-variation
  // caches and sheets parse unchanged ("" = no variation). A product
  // is identified by name + variant everywhere (picker, aggregates).
  variant: z.string().max(100).default(""),
});
const merchSaleRow = z.object({
  id: z.string().min(1).max(64),
  position: z.number().int().min(0).max(100000),
  date: z.string().max(10),
  place: z.string().max(200),
  productName: z.string().max(200),
  // The variation of the product sold; "" for products without one.
  // Defaulted for pre-variation rows.
  variant: z.string().max(100).default(""),
  unitPrice: z.number().min(0).max(100000000),
  quantity: z.number().int().min(0).max(100000),
  notes: z.string().max(2000),
});
// A set (bundle) sold at one set price. Set definitions live in the
// spreadsheet's セット tab (one row per set item, grouped by
// consecutive rows sharing セット名＋セット価格), so both partners'
// Spaces read and write the same definitions. Recording a set sale
// expands it into one sale row per item with the set price allocated
// across the items, so the sheet's sales history — and every total
// computed from it — reflects the set price exactly.
const merchSetItem = z.object({
  productName: z.string().max(200),
  variant: z.string().max(100).default(""),
  quantity: z.number().int().min(1).max(1000),
});
const merchSetRow = z.object({
  id: z.string().min(1).max(64),
  position: z.number().int().min(0).max(100000),
  name: z.string().max(200),
  price: z.number().min(0).max(100000000),
  items: z.array(merchSetItem).min(1).max(50),
});
const merchDatasetSchema = z.object({
  products: z.array(merchProductRow).max(500),
  sales: z.array(merchSaleRow).max(5000),
  // Optional like songs/ideas on the main dataset: "absent" must stay
  // distinguishable from "user deleted all sets" (an explicit empty
  // array DOES clear them). A pull that had to create the セット tab
  // arrives without sets, and the handlers then preserve the cached
  // sets (which the next push writes into the new tab).
  sets: z.array(merchSetRow).max(200).optional(),
});
type MerchDataset = z.infer<typeof merchDatasetSchema>;

function merchPullInstructions(spreadsheetId: string): string {
  return [
    `Googleスプレッドシート「${SHEET_TITLE}」（ID: ${spreadsheetId}）の物販タブ（${TAB_PRODUCTS}／${TAB_SALES}／${TAB_SETS}）を読み取り、SONOYOアプリの物販キャッシュへ反映するタスクです。原則として読み取り専用ですが、${TAB_SETS} タブが無い場合だけ、後述の手順でタブの新設を行ってください。`,
    `手順1: まずタブ一覧を確認してください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets get --params '{"spreadsheetId":"${spreadsheetId}"}'（返ってくる sheets[].properties.title がタブ名です）。`,
    `【${TAB_SETS} タブがある場合】batchGet の ranges に ${TAB_SETS} を含め、後述の変換で data.sets を作ってください（0件なら空配列です）。`,
    `【${TAB_SETS} タブが無い場合（新設）】種データは作らず、data に sets を含めないでください（アプリ側のキャッシュにある既存のセット定義が保持され、次の保存時に新しいタブへ書き込まれます）。タブを1つ追加してください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets batchUpdate --params '{"spreadsheetId":"${spreadsheetId}"}' --json '{"requests":[{"addSheet":{"properties":{"title":"${TAB_SETS}"}}}]}'、続けて ${TAB_SETS} タブの A1 にヘッダー行だけを書いてください: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets values update --params '{"spreadsheetId":"${spreadsheetId}","range":"${TAB_SETS}!A1","valueInputOption":"RAW"}' --json '{"values":[${JSON.stringify(SET_DEF_HEADERS)}]}'。新設に失敗したら applyMerchPulledData は呼ばずに reportMerchSyncError アクションを message 付きで呼んでください。`,
    `手順2: 次のコマンドでタブを取得してください（${TAB_SETS} を新設した場合は ranges から除いてください）: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets values batchGet --params '{"spreadsheetId":"${spreadsheetId}","ranges":["${TAB_PRODUCTS}!A1:C1000","${TAB_SALES}!A1:H1000","${TAB_SETS}!A1:E1000"]}'`,
    `【重要】${TAB_PRODUCTS} は A列（商品名）・B列（バリエーション）・C列（価格）だけを取得してください。D・E列（販売数・売上の数式）と F〜H列（表の外の右上にある総売上・総販売数のまとめ）には触らないでください。`,
    `${TAB_PRODUCTS} の変換: 1行目はヘッダー（A:商品名, B:バリエーション, C:価格）。2行目以降、商品名が空でない行をデータ行とし、上から順に position = 1,2,3…、id = "mp_" + position としてください。価格は「¥」とカンマを取り除いて数値に変換し、変換できなければ 0 にしてください。バリエーションは B列の値です（空の場合は空文字）。→ {id, position, name, price, variant}`,
    `${TAB_SALES} の変換: 1行目はヘッダー（日付,イベント・販売場所,商品名,バリエーション,単価,数量,金額,備考）。2行目以降、日付・商品名・場所のいずれかが空でない行をデータ行とし、上から順に position = 1,2,3…、id = "ms_" + position としてください。日付は "YYYY/MM/DD" 形式で返るので "YYYY-MM-DD" に変換してください（すでに "YYYY-MM-DD" ならそのまま）。単価（E列）と数量（F列）は「¥」とカンマを取り除いて数値に変換し、変換できなければ 0 にしてください。金額（G列）は読み捨ててください（アプリ側で単価×数量を再計算します）。バリエーションは D列の値です（無い・空の場合は空文字）。備考は H列です。行の末尾の空セルは省略されて返るので、不足分は空文字で補ってください。→ {id, position, date, place, productName, variant, unitPrice, quantity, notes}`,
    `${TAB_SETS} の変換: 1行目はヘッダー（A:セット名, B:セット価格, C:商品名, D:バリエーション, E:数量）。1行がセットの中身1件で、連続する行のうち A列（セット名）と B列（セット価格）が同じ行の集まりが1つのセットです。セット名が空の行は捨ててください。各セットは現れた順に position = 1,2,3…、id = "st_" + position としてください。セット価格と数量は「¥」とカンマを取り除いて数値に変換し、変換できなければ価格は 0、数量は 1 にしてください。→ {id, position, name, price, items: [{productName, variant, quantity}, …]}`,
    `変換した {products, sales}（${TAB_SETS} タブがあった場合は sets も）を、この後に案内されるコールバックアクション（applyMerchPulledData）の引数 data としてそのまま渡してください。失敗した場合は reportMerchSyncError アクションを message 付きで呼んでください。`,
  ].join("\n");
}

function merchPushInstructions(spreadsheetId: string): string {
  return [
    `SONOYOアプリの物販の編集内容を Googleスプレッドシート「${SHEET_TITLE}」（ID: ${spreadsheetId}）の物販タブ（${TAB_PRODUCTS}／${TAB_SALES}／${TAB_SETS}）へ書き戻すタスクです。他のタブ（events／setlist／schedule／songs／ideas）には一切触らないでください。`,
    `まず、このSpace（slug: sonoyo-setutorisuto-jin-xing-biao）の getMerchPushPayload アクションを呼んで {spreadsheetId, data, payloadUpdatedAt, includeSets} を取得してください。data が null なら何もせず終了してください。payloadUpdatedAt の値は最後のコールバックでそのまま返してください。`,
    `【最重要】${TAB_PRODUCTS} タブで書き込んでよいのは A〜E列だけです（A:商品名 / B:バリエーション / C:価格 / D:販売数 / E:売上）。F列は空の区切り列、G1:H2 には表の外のまとめ（総売上・総販売数の SUM 数式）が入っています。F〜H列は絶対に書き込んだり消したりしないでください。`,
    `【セットについて】${TAB_SETS} タブへ書き込むのは includeSets が true の場合だけです。includeSets が false の場合、data.sets が含まれていても ${TAB_SETS} タブには一切触らないでください（タブを作ったり、空にしたり、書き換えたりしない）。セット販売の記録自体は ${TAB_SALES} 側に中身ごとの販売行として展開済みで、そちらは常に対象です。`,
    `${TAB_SETS} への書き込み（includeSets が true の場合）: タブがまだ無い場合は、spreadsheets batchUpdate の addSheet でタブを作ってください。まず現在のデータ行数を values get（範囲 "${TAB_SETS}!A:A"）で数えてください。次に values update（範囲 "${TAB_SETS}!A1"、valueInputOption: RAW）で、ヘッダー行 ${JSON.stringify(SET_DEF_HEADERS)} ＋ セット定義行を書いてください。行の並びは data.sets の順で、1セットの中身1件が1行です: [セット名（set.name）, セット価格（set.price、数値）, 商品名（item.productName）, バリエーション（item.variant）, 数量（item.quantity、数値）]。同じセットの行は連続させてください。旧データ行数が新しい行数より多い場合は、余った行を values clear（範囲 "${TAB_SETS}!A<新データ最終行+1>:E<旧データ最終行+1>"）で消してください。`,
    `${TAB_PRODUCTS} への書き込み: まず現在のデータ行数を values get（範囲 "${TAB_PRODUCTS}!A:A"）で数えてください。次に values update（範囲 "${TAB_PRODUCTS}!A1"、valueInputOption: RAW）で、ヘッダー行 ${JSON.stringify(PRODUCT_HEADERS)} ＋ 商品行 [name, variant, price]（price は数値）を A1:C に書いてください。続けて values update（範囲 "${TAB_PRODUCTS}!D1"、valueInputOption: USER_ENTERED）で、ヘッダー行 ${JSON.stringify(PRODUCT_FORMULA_HEADERS)} ＋ 商品行ごとの集計数式を D1:E に書いてください。数式は行ごとに、その行の商品名（A列）とバリエーション（B列）の2条件で ${TAB_SALES} を集計する SUMPRODUCT で、行番号はその行自身の番号に読み替えてください（2行目の例: D列 = ${productCountFormula(2)} / E列 = ${productRevenueFormula(2)}）。旧データ行数が新しい行数より多い場合は、余った行の A:E だけを values clear（範囲 "${TAB_PRODUCTS}!A<新データ最終行+1>:E<旧データ最終行+1>"）で消してください（F〜H列は消さないこと）。`,
    `${TAB_SALES} への書き込み: まず現在のデータ行数を values get（範囲 "${TAB_SALES}!A:A"）で数えてください。次に values update（範囲 "${TAB_SALES}!A1"、valueInputOption: USER_ENTERED）で、ヘッダー行 ${JSON.stringify(SALE_HEADERS)} ＋ 販売行を書いてください。各行は [date, place, productName, variant, unitPrice, quantity, amount, notes] で、date は data の "YYYY-MM-DD" を "YYYY/MM/DD" に変換した文字列（USER_ENTERED で日付として保存されます）、unitPrice と quantity と amount は数値、amount は unitPrice × quantity をアプリ側で計算した値です。旧データ行数が新しい行数より多い場合は、余った行を values clear（範囲 "${TAB_SALES}!A<新データ最終行+1>:H<旧データ最終行+1>"）で消してください。`,
    `対象タブすべての書き込みが終わったら、この後に案内されるコールバックアクション（confirmMerchPushed）を {payloadUpdatedAt: 取得した値} 付きで呼んでください。途中で失敗したら reportMerchSyncError アクションを message 付きで呼んでください。`,
  ].join("\n");
}

type MerchDb = ReturnType<Ctx["db"]>;

// Merch sync targets the MAIN spreadsheet: the link is the shared
// sheet_link row, so "merch linked" is exactly "main sheet linked".
async function readMerchLink(db: MerchDb) {
  const rows = await db.select().from(schema.sheetLink);
  return rows[0] ?? null;
}

async function setMerchSync(
  db: MerchDb,
  status: "idle" | "setting_up" | "pulling" | "pushing" | "error",
  message: string,
) {
  await db
    .insert(schema.merchSyncState)
    .values({ id: 1, status, message, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.merchSyncState.id,
      set: { status, message, updatedAt: new Date() },
    });
}

async function writeMerchCache(db: MerchDb, data: MerchDataset) {
  await db
    .insert(schema.merchCache)
    .values({ id: 1, dataJson: JSON.stringify(data), updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.merchCache.id,
      set: { dataJson: JSON.stringify(data), updatedAt: new Date() },
    });
}

async function clearMerchPush(db: MerchDb) {
  await db.delete(schema.merchPushPayload);
}

async function readMerchCacheDataset(db: MerchDb): Promise<MerchDataset | null> {
  const rows = await db.select().from(schema.merchCache);
  const cache = rows[0] ?? null;
  if (!cache) return null;
  const parsed = merchDatasetSchema.safeParse(JSON.parse(cache.dataJson));
  return parsed.success ? parsed.data : null;
}

function setupInstructions(): string {
  return [
    `SONOYOの共有用 Googleスプレッドシートを新規作成し、初期化するタスクです。`,
    `1. 作成: /opt/hatch/bin/hatch_gws_cli sheets spreadsheets create --json '{"properties":{"title":"${SHEET_TITLE}"}}' → spreadsheetId と spreadsheetUrl を控える。`,
    `2. spreadsheets get で既定タブの title を確認し、spreadsheets batchUpdate の updateSheetProperties でそのタブ名を "${TAB_EVENTS}" に変更する。`,
    `3. batchUpdate の addSheet で "${TAB_SETLIST}" と "${TAB_SCHEDULE}" と "${TAB_SONGS}" と "${TAB_IDEAS}" のタブを追加する。`,
    `4. 各タブの A1 にヘッダー行を values update（valueInputOption: RAW）で書く。`,
    `${TAB_EVENTS}: ${JSON.stringify(EVENT_HEADERS)}`,
    `${TAB_SETLIST}: ${JSON.stringify(SETLIST_HEADERS)}`,
    `${TAB_SCHEDULE}: ${JSON.stringify(SCHEDULE_HEADERS)}`,
    `${TAB_SONGS}: ${JSON.stringify(SONG_HEADERS)}`,
    `${TAB_IDEAS}: ${JSON.stringify(IDEA_HEADERS)}`,
    `5. values get で5タブのヘッダーが読めることを確認する。`,
    `6. この後に案内されるコールバックアクション（completeSetup）に {spreadsheetId, url} を渡す。失敗した場合は reportSyncError アクションを message 付きで呼ぶ。`,
  ].join("\n");
}

export const Actions = {
  getState: defineAction({
    description:
      "Returns the sheet link, sync status, and the cached setlist/run-sheet dataset (the sheet itself is the source of truth).",
    request: z.object({}),
    response: z.object({
      linked: z.boolean(),
      spreadsheetId: z.string().nullable(),
      spreadsheetUrl: z.string().nullable(),
      sheetTitle: z.string().nullable(),
      syncStatus: z.string(),
      syncMessage: z.string(),
      syncUpdatedAt: z.string().nullable(),
      data: datasetSchema.nullable(),
      dataUpdatedAt: z.string().nullable(),
      pushPending: z.boolean(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const link = await readLink(db);
      const syncRows = await db.select().from(schema.syncState);
      const sync = syncRows[0] ?? null;
      const cacheRows = await db.select().from(schema.cacheSnapshot);
      const cache = cacheRows[0] ?? null;
      const pushRows = await db.select().from(schema.pushPayload);
      const data = await readCacheDataset(db);
      return {
        linked: link != null,
        spreadsheetId: link?.spreadsheetId ?? null,
        spreadsheetUrl: link?.url ?? null,
        sheetTitle: link?.title ?? null,
        syncStatus: sync?.status ?? "idle",
        syncMessage: sync?.message ?? "",
        syncUpdatedAt: sync ? sync.updatedAt.toISOString() : null,
        data,
        dataUpdatedAt: cache ? cache.updatedAt.toISOString() : null,
        pushPending: pushRows.length > 0,
      };
    },
  }),

  requestSetup: defineAction({
    description:
      "Starts background creation and initialization of the shared SONOYO Google Spreadsheet.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readLink(db);
      if (link) {
        throw new Error("すでにスプレッドシートが連携されています");
      }
      await setSync(db, "setting_up", "スプレッドシートを作成しています…");
      const result = await ctx.agent.spawnTask(setupInstructions(), {
        expectsAction: "completeSetup",
        dedupeKey: "sonoyo-setup",
      });
      if (!result.ok) {
        await setSync(db, "error", `作成を開始できませんでした: ${result.error}`);
        throw new Error("スプレッドシートの作成を開始できませんでした");
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  completeSetup: defineAction({
    description:
      "Callback for the setup task: stores the created spreadsheet's link pointer and an empty cache.",
    request: z.object({
      spreadsheetId: z.string().min(1).max(128),
      url: z.string().min(1).max(500),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.sheetLink)
        .values({
          id: 1,
          spreadsheetId: args.spreadsheetId,
          url: args.url,
          title: SHEET_TITLE,
          linkedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.sheetLink.id,
          set: {
            spreadsheetId: args.spreadsheetId,
            url: args.url,
            title: SHEET_TITLE,
            linkedAt: new Date(),
          },
        });
      await writeCache(db, { ...EMPTY_DATASET, songs: [], ideas: [] });
      await clearPush(db);
      await setSync(db, "idle", "スプレッドシートを作成しました");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  linkSheet: defineAction({
    description:
      "Links an existing Google Spreadsheet by URL or ID, then starts a background pull of its contents.",
    request: z.object({ spreadsheetIdOrUrl: z.string().trim().min(1).max(1000) }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const match = args.spreadsheetIdOrUrl.match(/\/d\/([\w-]{20,})/);
      const id = match?.[1] ?? args.spreadsheetIdOrUrl.trim();
      if (!/^[\w-]{20,}$/.test(id)) {
        throw new Error("スプレッドシートのURLまたはIDを読み取れませんでした");
      }
      const url = `https://docs.google.com/spreadsheets/d/${id}/edit`;
      await db
        .insert(schema.sheetLink)
        .values({ id: 1, spreadsheetId: id, url, title: SHEET_TITLE, linkedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.sheetLink.id,
          set: { spreadsheetId: id, url, title: SHEET_TITLE, linkedAt: new Date() },
        });
      await setSync(db, "pulling", "シートから読み込んでいます…");
      const result = await ctx.agent.spawnTask(pullInstructions(id), {
        expectsAction: "applyPulledData",
        dedupeKey: "sonoyo-pull",
      });
      if (!result.ok) {
        await setSync(db, "error", `読み込みを開始できませんでした: ${result.error}`);
        throw new Error("読み込みを開始できませんでした");
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  requestPull: defineAction({
    description:
      "Starts a background pull that refreshes the cache from the shared spreadsheet.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readLink(db);
      if (!link) throw new Error("スプレッドシートが連携されていません");
      const pending = await db.select().from(schema.pushPayload);
      if (pending.length > 0) {
        throw new Error(
          "まだシートへ送信できていない編集があります。「再送信」してから読み込んでください",
        );
      }
      await setSync(db, "pulling", "シートから読み込んでいます…");
      const result = await ctx.agent.spawnTask(pullInstructions(link.spreadsheetId), {
        expectsAction: "applyPulledData",
        dedupeKey: "sonoyo-pull",
      });
      if (!result.ok) {
        await setSync(db, "error", `読み込みを開始できませんでした: ${result.error}`);
        throw new Error("読み込みを開始できませんでした");
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  applyPulledData: defineAction({
    description:
      "Callback for pull tasks: replaces the cache with the dataset read from the spreadsheet, and refreshes the stored sheet title when the task reports the spreadsheet's current name.",
    request: z.object({
      data: datasetSchema,
      // The spreadsheet's own current title, read by the pull task
      // from spreadsheets get. Optional so older task runs without it
      // still apply; when present it replaces the stored link title
      // so a rename on the sheet side shows up in the app.
      sheetTitle: z.string().trim().min(1).max(300).optional(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      if (args.sheetTitle) {
        const link = await readLink(db);
        if (link && link.title !== args.sheetTitle) {
          await db
            .update(schema.sheetLink)
            .set({ title: args.sheetTitle })
            .where(eq(schema.sheetLink.id, link.id));
        }
      }
      let data = withRecordedFees(args.data);
      if (data.songs === undefined || data.ideas === undefined) {
        // A pull that could not read the songs / ideas tab must not
        // erase what the cache already knows about them.
        const cached = await readCacheDataset(db);
        if (data.songs === undefined && cached?.songs !== undefined) {
          data = { ...data, songs: cached.songs };
        }
        if (data.ideas === undefined && cached?.ideas !== undefined) {
          data = { ...data, ideas: cached.ideas };
        }
      }
      await writeCache(db, data);
      await clearPush(db);
      await setSync(db, "idle", "シートと同期済み");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  saveData: defineAction({
    description:
      "Saves an edited dataset to the cache and starts a background push that writes it back to the spreadsheet.",
    request: z.object({ data: datasetSchema }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readLink(db);
      if (!link) throw new Error("スプレッドシートが連携されていません");
      // Compatibility guard: a dataset without `songs` / `ideas` (e.g.
      // from an old client) must not wipe the song master or the idea
      // notes. Fill them in from the cache, and mark the payload so the
      // push leaves those tabs completely untouched.
      const includeSongs = args.data.songs !== undefined;
      const includeIdeas = args.data.ideas !== undefined;
      let data = withRecordedFees(args.data);
      if (!includeSongs || !includeIdeas) {
        const cached = await readCacheDataset(db);
        if (!includeSongs && cached?.songs !== undefined) {
          data = { ...data, songs: cached.songs };
        }
        if (!includeIdeas && cached?.ideas !== undefined) {
          data = { ...data, ideas: cached.ideas };
        }
      }
      await writeCache(db, data);
      const payloadJson = JSON.stringify({ data, includeSongs, includeIdeas });
      await db
        .insert(schema.pushPayload)
        .values({ id: 1, dataJson: payloadJson, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.pushPayload.id,
          set: { dataJson: payloadJson, updatedAt: new Date() },
        });
      await setSync(db, "pushing", "シートへ保存しています…");
      const result = await ctx.agent.spawnTask(pushInstructions(link.spreadsheetId), {
        expectsAction: "confirmPushed",
        dedupeKey: "sonoyo-push",
      });
      if (!result.ok) {
        // The edit itself is safely stored in the cache + push payload; only
        // the background writer could not start. Keep the edit, surface the
        // state, and let the user retry with requestPush.
        await setSync(
          db,
          "error",
          "編集は保存済みですが、シートへの送信を開始できませんでした。「再送信」を押してください",
        );
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  requestPush: defineAction({
    description:
      "Retries the background push for edits that are stored locally but not yet written to the spreadsheet.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readLink(db);
      if (!link) throw new Error("スプレッドシートが連携されていません");
      const pending = await db.select().from(schema.pushPayload);
      if (pending.length === 0) {
        await setSync(db, "idle", "シートと同期済み");
        ctx.invalidateQueries();
        return { ok: true as const };
      }
      await setSync(db, "pushing", "シートへ保存しています…");
      const result = await ctx.agent.spawnTask(pushInstructions(link.spreadsheetId), {
        expectsAction: "confirmPushed",
        dedupeKey: "sonoyo-push",
      });
      if (!result.ok) {
        await setSync(db, "error", `送信を開始できませんでした: ${result.error}`);
        throw new Error("シートへの送信を開始できませんでした");
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  getPushPayload: defineAction({
    description:
      "Returns the pending dataset a push task must write to the spreadsheet, or null data when nothing is pending.",
    request: z.object({}),
    response: z.object({
      spreadsheetId: z.string().nullable(),
      data: datasetSchema.nullable(),
      payloadUpdatedAt: z.string().nullable(),
      includeSongs: z.boolean(),
      includeIdeas: z.boolean(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const link = await readLink(db);
      const rows = await db.select().from(schema.pushPayload);
      const row = rows[0] ?? null;
      let data: Dataset | null = null;
      let includeSongs = false;
      let includeIdeas = false;
      if (row) {
        const raw: unknown = JSON.parse(row.dataJson);
        // Payloads stored by a pre-rebuild client carry old-schema
        // idea rows; upgrade them in place (on the wrapper or on the
        // bare dataset) so their detail text survives the write-back.
        upgradeIdeaRows(raw);
        upgradeIdeaRows(
          raw != null && typeof raw === "object" && "data" in raw
            ? (raw as { data: unknown }).data
            : null,
        );
        // Current payloads are wrapped as { data, includeSongs,
        // includeIdeas }; payloads written before the song master are
        // bare datasets (their songs, if any, came from a client that
        // knew the master, so they may be written back). Payloads from
        // before ideas existed lack includeIdeas — treat as false so
        // the ideas tab is left alone.
        const wrapped = z
          .object({
            data: datasetSchema,
            includeSongs: z.boolean(),
            includeIdeas: z.boolean().optional(),
          })
          .safeParse(raw);
        if (wrapped.success) {
          data = wrapped.data.data;
          includeSongs = wrapped.data.includeSongs;
          includeIdeas = wrapped.data.includeIdeas ?? false;
        } else {
          const parsed = datasetSchema.safeParse(raw);
          data = parsed.success ? parsed.data : null;
          includeSongs = data?.songs !== undefined;
          includeIdeas = data?.ideas !== undefined;
        }
      }
      return {
        spreadsheetId: link?.spreadsheetId ?? null,
        data,
        payloadUpdatedAt: row ? row.updatedAt.toISOString() : null,
        includeSongs,
        includeIdeas,
      };
    },
  }),

  confirmPushed: defineAction({
    description:
      "Callback for push tasks: marks the pending edits as written to the spreadsheet; if newer edits arrived meanwhile, starts another push for them.",
    request: z.object({ payloadUpdatedAt: z.string().max(40).optional() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.pushPayload);
      const row = rows[0] ?? null;
      if (
        row &&
        args.payloadUpdatedAt &&
        row.updatedAt.toISOString() !== args.payloadUpdatedAt
      ) {
        // Newer edits landed while this push was running; push again.
        const link = await readLink(db);
        if (link) {
          await setSync(db, "pushing", "シートへ保存しています…");
          await ctx.agent.spawnTask(pushInstructions(link.spreadsheetId), {
            expectsAction: "confirmPushed",
            dedupeKey: "sonoyo-push",
          });
        }
        ctx.invalidateQueries();
        return { ok: true as const };
      }
      await clearPush(db);
      await setSync(db, "idle", "シートと同期済み");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  reportSyncError: defineAction({
    description:
      "Callback for sync tasks: records a sync failure message shown in the UI.",
    request: z.object({ message: z.string().min(1).max(500) }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await setSync(db, "error", args.message);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  unlinkSheet: defineAction({
    description:
      "Removes the spreadsheet link and clears the local caches, including the merch cache (the spreadsheet itself is untouched).",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.sheetLink);
      await db.delete(schema.cacheSnapshot);
      await clearPush(db);
      await setSync(db, "idle", "");
      // The merch tabs live in this same spreadsheet, so unlinking it
      // unlinks the merch data too.
      await db.delete(schema.merchCache);
      await clearMerchPush(db);
      await setMerchSync(db, "idle", "");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  getMerchState: defineAction({
    description:
      "Returns the main spreadsheet link, the merch sync status, and the cached merch dataset (products, sales history, and set definitions from the main sheet's 商品リスト/販売履歴/セット tabs, which are the source of truth).",
    request: z.object({}),
    response: z.object({
      linked: z.boolean(),
      spreadsheetId: z.string().nullable(),
      spreadsheetUrl: z.string().nullable(),
      sheetTitle: z.string().nullable(),
      syncStatus: z.string(),
      syncMessage: z.string(),
      syncUpdatedAt: z.string().nullable(),
      data: merchDatasetSchema.nullable(),
      dataUpdatedAt: z.string().nullable(),
      pushPending: z.boolean(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const link = await readMerchLink(db);
      const syncRows = await db.select().from(schema.merchSyncState);
      const sync = syncRows[0] ?? null;
      const cacheRows = await db.select().from(schema.merchCache);
      const cache = cacheRows[0] ?? null;
      const pushRows = await db.select().from(schema.merchPushPayload);
      const data = await readMerchCacheDataset(db);
      return {
        linked: link != null,
        spreadsheetId: link?.spreadsheetId ?? null,
        spreadsheetUrl: link?.url ?? null,
        sheetTitle: link?.title ?? null,
        syncStatus: sync?.status ?? "idle",
        syncMessage: sync?.message ?? "",
        syncUpdatedAt: sync ? sync.updatedAt.toISOString() : null,
        data,
        dataUpdatedAt: cache ? cache.updatedAt.toISOString() : null,
        pushPending: pushRows.length > 0,
      };
    },
  }),

  requestMerchPull: defineAction({
    description:
      "Starts a background pull that refreshes the merch cache from the main spreadsheet's merch tabs.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readMerchLink(db);
      if (!link) throw new Error("スプレッドシートが連携されていません");
      const pending = await db.select().from(schema.merchPushPayload);
      if (pending.length > 0) {
        throw new Error(
          "まだ物販シートへ送信できていない編集があります。「再送信」してから読み込んでください",
        );
      }
      await setMerchSync(db, "pulling", "物販シートから読み込んでいます…");
      const result = await ctx.agent.spawnTask(
        merchPullInstructions(link.spreadsheetId),
        { expectsAction: "applyMerchPulledData", dedupeKey: "sonoyo-merch-pull" },
      );
      if (!result.ok) {
        await setMerchSync(db, "error", `読み込みを開始できませんでした: ${result.error}`);
        throw new Error("読み込みを開始できませんでした");
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  applyMerchPulledData: defineAction({
    description:
      "Callback for merch pull tasks: replaces the merch cache with the dataset read from the main spreadsheet's merch tabs.",
    request: z.object({ data: merchDatasetSchema }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      // A pull that had to create the セット tab arrives without
      // sets: it must not erase the set definitions stored in the
      // cache (the next push writes them into the new tab).
      let data = args.data;
      if (data.sets === undefined) {
        const cached = await readMerchCacheDataset(db);
        if (cached?.sets !== undefined) data = { ...data, sets: cached.sets };
      }
      await writeMerchCache(db, data);
      await clearMerchPush(db);
      await setMerchSync(db, "idle", "物販シートと同期済み");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  saveMerchData: defineAction({
    description:
      "Saves an edited merch dataset to the cache and starts a background push that writes it back to the main spreadsheet's merch tabs (products: name/variant/price values plus the per-row aggregate formulas, the totals summary block never touched; set definitions go to the セット tab).",
    request: z.object({ data: merchDatasetSchema }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readMerchLink(db);
      if (!link) throw new Error("スプレッドシートが連携されていません");
      // Same guard as the main dataset: a save without `sets` (an
      // older client) must not wipe the set definitions. Fill them
      // from the cache, and mark the payload so the push leaves the
      // セット tab completely untouched.
      const includeSets = args.data.sets !== undefined;
      let data = args.data;
      if (!includeSets) {
        const cached = await readMerchCacheDataset(db);
        if (cached?.sets !== undefined) data = { ...data, sets: cached.sets };
      }
      await writeMerchCache(db, data);
      const payloadJson = JSON.stringify({ data, includeSets });
      await db
        .insert(schema.merchPushPayload)
        .values({ id: 1, dataJson: payloadJson, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.merchPushPayload.id,
          set: { dataJson: payloadJson, updatedAt: new Date() },
        });
      await setMerchSync(db, "pushing", "物販シートへ保存しています…");
      const result = await ctx.agent.spawnTask(
        merchPushInstructions(link.spreadsheetId),
        { expectsAction: "confirmMerchPushed", dedupeKey: "sonoyo-merch-push" },
      );
      if (!result.ok) {
        await setMerchSync(
          db,
          "error",
          "編集は保存済みですが、物販シートへの送信を開始できませんでした。「再送信」を押してください",
        );
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  requestMerchPush: defineAction({
    description:
      "Retries the background push for merch edits that are stored locally but not yet written to the main spreadsheet's merch tabs.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const link = await readMerchLink(db);
      if (!link) throw new Error("スプレッドシートが連携されていません");
      const pending = await db.select().from(schema.merchPushPayload);
      if (pending.length === 0) {
        await setMerchSync(db, "idle", "物販シートと同期済み");
        ctx.invalidateQueries();
        return { ok: true as const };
      }
      await setMerchSync(db, "pushing", "物販シートへ保存しています…");
      const result = await ctx.agent.spawnTask(
        merchPushInstructions(link.spreadsheetId),
        { expectsAction: "confirmMerchPushed", dedupeKey: "sonoyo-merch-push" },
      );
      if (!result.ok) {
        await setMerchSync(db, "error", `送信を開始できませんでした: ${result.error}`);
        throw new Error("物販シートへの送信を開始できませんでした");
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  getMerchPushPayload: defineAction({
    description:
      "Returns the pending merch dataset a push task must write to the main spreadsheet's merch tabs, or null data when nothing is pending.",
    request: z.object({}),
    response: z.object({
      spreadsheetId: z.string().nullable(),
      data: merchDatasetSchema.nullable(),
      payloadUpdatedAt: z.string().nullable(),
      includeSets: z.boolean(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const link = await readMerchLink(db);
      const rows = await db.select().from(schema.merchPushPayload);
      const row = rows[0] ?? null;
      let data: MerchDataset | null = null;
      let includeSets = false;
      if (row) {
        const raw: unknown = JSON.parse(row.dataJson);
        // Current payloads are wrapped as { data, includeSets };
        // payloads written before set definitions moved into the
        // sheet lack includeSets — for those, sets may be written
        // back only when the payload itself carries them.
        const wrapped = z
          .object({
            data: merchDatasetSchema,
            includeSets: z.boolean().optional(),
          })
          .safeParse(raw);
        if (wrapped.success) {
          data = wrapped.data.data;
          includeSets = wrapped.data.includeSets ?? data.sets !== undefined;
        } else {
          const parsed = merchDatasetSchema.safeParse(raw);
          data = parsed.success ? parsed.data : null;
          includeSets = data?.sets !== undefined;
        }
      }
      return {
        spreadsheetId: link?.spreadsheetId ?? null,
        data,
        payloadUpdatedAt: row ? row.updatedAt.toISOString() : null,
        includeSets,
      };
    },
  }),

  confirmMerchPushed: defineAction({
    description:
      "Callback for merch push tasks: marks the pending merch edits as written to the spreadsheet; if newer edits arrived meanwhile, starts another push for them.",
    request: z.object({ payloadUpdatedAt: z.string().max(40).optional() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.merchPushPayload);
      const row = rows[0] ?? null;
      if (
        row &&
        args.payloadUpdatedAt &&
        row.updatedAt.toISOString() !== args.payloadUpdatedAt
      ) {
        const link = await readMerchLink(db);
        if (link) {
          await setMerchSync(db, "pushing", "物販シートへ保存しています…");
          await ctx.agent.spawnTask(merchPushInstructions(link.spreadsheetId), {
            expectsAction: "confirmMerchPushed",
            dedupeKey: "sonoyo-merch-push",
          });
        }
        ctx.invalidateQueries();
        return { ok: true as const };
      }
      await clearMerchPush(db);
      await setMerchSync(db, "idle", "物販シートと同期済み");
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  reportMerchSyncError: defineAction({
    description:
      "Callback for merch sync tasks: records a merch sync failure message shown in the UI.",
    request: z.object({ message: z.string().min(1).max(500) }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await setMerchSync(db, "error", args.message);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

} satisfies ActionsModule;
