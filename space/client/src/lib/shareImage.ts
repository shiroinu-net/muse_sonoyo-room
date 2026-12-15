// Share-image rendering: draws the setlist + schedule for one event
// onto a canvas straight from the data (never a screenshot of the
// screen), in the app's Style 02 tone (indigo primary / the kind
// colors from theme.css). The layout is borderless: one white
// surface, with whitespace and section headings separating the
// blocks — no card frames, row rules, or timeline lines (user
// request); the meaningful colors (kind dots/ink, the SONOYO 出番
// mark, the primary kind pill) stay. The canvas is 1080px wide and
// as tall as the content needs; layout runs in a narrower logical
// width (LW, below) scaled up to the canvas, so text stays legible
// at phone-screen size.

import type { EventRow, ScheduleRow, SetlistRow } from "./types";
import { addMinutesToTime, dateParts, firstLine } from "./format";

export interface ShareImageInput {
  event: EventRow;
  setlistRows: SetlistRow[];
  scheduleRows: ScheduleRow[];
  performers: string;
  address: string;
  price: string;
}

export interface ShareImageResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  filename: string;
}

const W = 1080;
// Logical layout width: layout and drawing happen in units of LW,
// and the canvas context is scaled by S = W / LW when drawing.
// The image is viewed on a phone screen (~390px wide), where fonts
// drawn for a 1080-wide layout would render at barely 11px for
// body text; the 1.35x scale brings body text to ~15px on screen,
// and the smallest notes are additionally bumped below.
const LW = 800;
const S = W / LW;
// Side margins stay slim: the image is read on a phone, so the body
// gets as much of the width as possible. PAD is the outer margin and
// CARD_PAD the inner inset; content runs CONTENT_X..CONTENT_R.
const PAD = 28;
const CARD_PAD = 20;
const CONTENT_X = PAD + CARD_PAD;
const CONTENT_R = LW - PAD - CARD_PAD;
const INNER_W = CONTENT_R - CONTENT_X;
// Fixed columns reserved inside every row, so wrapped titles can
// never run under them: the right-hand duration column, and — on
// SONOYO schedule rows — the 出番 badge after the label's last line.
const DUR_W = 76;
const BADGE_W = 84;
// Setlist columns (offsets from CONTENT_X): number circle, start
// time, then the title block.
const SET_TIME_OFF = 56;
const SET_TITLE_OFF = 128;
const SET_TITLE_X = CONTENT_X + SET_TITLE_OFF;
const SET_TITLE_W = CONTENT_R - DUR_W - SET_TITLE_X;
const SET_SUB_W = CONTENT_R - SET_TITLE_X;
// Schedule columns: start time, timeline dot, then the label block.
const SCH_DOT_OFF = 104;
const SCH_LABEL_X = CONTENT_X + SCH_DOT_OFF + 30;
const SCH_LABEL_W = CONTENT_R - DUR_W - SCH_LABEL_X;
const SCH_LABEL_OURS_W = SCH_LABEL_W - BADGE_W;
const SCH_NOTES_W = CONTENT_R - SCH_LABEL_X;

const C = {
  surface: "#ffffff",
  text: "#1c1c1e",
  dim: "#5c5c58",
  primary: "#4f46e5",
  warm: "#ececf0",
  hero: "#e2e1f4",
  ink2: "#3a3a3c",
  improDot: "#9b7bf0",
  improInk: "#5b3fc0",
  mcDot: "#f07a9b",
  mcInk: "#b23a5e",
  grayDot: "#c7c7cc",
};

const FONT = `"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif`;

function font(weight: number, size: number): string {
  return `${weight} ${size}px ${FONT}`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Character-wise wrapping (Japanese has no word spaces). Splits on
 * explicit newlines first; each returned line fits `maxWidth`. */
function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    if (para === "") {
      out.push("");
      continue;
    }
    let line = "";
    for (const ch of para) {
      const next = line + ch;
      if (line && ctx.measureText(next).width > maxWidth) {
        out.push(line);
        line = ch;
      } else {
        line = next;
      }
    }
    if (line) out.push(line);
  }
  return out.length > 0 ? out : [""];
}

function kindColors(kind: string): { dot: string; ink: string } {
  if (kind === "インプロ") return { dot: C.improDot, ink: C.improInk };
  if (kind === "MC") return { dot: C.mcDot, ink: C.mcInk };
  return { dot: C.grayDot, ink: C.dim };
}

interface RowLayout {
  height: number;
  titleLines: string[];
  subLines: string[];
}

export function shareFilename(event: EventRow): string {
  const title = (event.title || "ライブ")
    .replace(/[\\/:*?"<>|\s]+/g, "_")
    .slice(0, 40);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? event.date : "日付未定";
  return `SONOYO_${date}_${title}.png`;
}

export async function generateShareImage(
  input: ShareImageInput,
): Promise<ShareImageResult> {
  const { event, setlistRows, scheduleRows } = input;

  // Make sure the JP font is ready before measuring / drawing.
  try {
    if (typeof document !== "undefined" && document.fonts) {
      await Promise.all([
        document.fonts.load(`700 44px ${FONT}`),
        document.fonts.load(`600 30px ${FONT}`),
        document.fonts.load(`400 26px ${FONT}`),
      ]);
      await document.fonts.ready;
    }
  } catch {
    // Fall back to whatever font is available; layout still holds.
  }

  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("画像を生成できませんでした");
  const ctx: CanvasRenderingContext2D = measure;

  // ---- derived data (same rules as the event sheet) ----------------
  const parts = dateParts(event.date);
  const dateLine = parts
    ? `${parts.year}年${parts.month}月${parts.day}日（${parts.weekday}）`
    : event.date || "日付未定";
  const kindLine = event.kind || "ライブ";

  const totalMin = setlistRows.reduce((s, r) => s + (r.durationMin || 0), 0);
  const kindCounts = new Map<string, number>();
  for (const r of setlistRows)
    kindCounts.set(r.kind, (kindCounts.get(r.kind) ?? 0) + 1);
  const countsLine = [
    `曲${kindCounts.get("曲") ?? 0}`,
    (kindCounts.get("インプロ") ?? 0) > 0 &&
      `インプロ${kindCounts.get("インプロ")}`,
    (kindCounts.get("MC") ?? 0) > 0 && `MC${kindCounts.get("MC")}`,
  ]
    .filter(Boolean)
    .join("・");
  const setlistEnd =
    event.startTime && setlistRows.length > 0
      ? addMinutesToTime(event.startTime, totalMin)
      : null;
  const setlistSummary = setlistEnd
    ? `${countsLine} ・ ${event.startTime}〜${setlistEnd} ・ 全${totalMin}分`
    : setlistRows.length > 0
      ? `${countsLine} ・ 全${totalMin}分`
      : "";

  let cursor: string | null = event.startTime || null;
  const setlistStarts = setlistRows.map((row) => {
    const start = cursor;
    if (cursor) cursor = addMinutesToTime(cursor, row.durationMin || 0);
    return start;
  });
  let num = 0;
  const setlistNumbers = setlistRows.map((row) =>
    row.kind === "MC" ? null : ++num,
  );

  let sCursor: string | null = null;
  const scheduleDisplay = scheduleRows.map((row) => {
    let start: string | null = null;
    if (row.time) {
      start = row.time;
      sCursor = row.time;
    } else if (sCursor) {
      start = sCursor;
    }
    if (start) sCursor = addMinutesToTime(start, row.durationMin || 0);
    return { row, start };
  });
  const firstSched = scheduleDisplay[0];
  const lastSched = scheduleDisplay[scheduleDisplay.length - 1];
  let scheduleSummary = "";
  if (firstSched?.start && lastSched?.start) {
    const end = addMinutesToTime(lastSched.start, lastSched.row.durationMin || 0);
    if (end)
      scheduleSummary = `${firstSched.start} ${firstSched.row.label} 〜 ${end}頃 終演`;
  }

  // Section headings: the summary sits right-aligned on the heading
  // line only when it fits beside the title; a long summary drops to
  // its own line under the title instead of running over it.
  const headLayout = (title: string, summary: string) => {
    ctx.font = font(700, 32);
    const titleW = ctx.measureText(title).width;
    ctx.font = font(400, 24);
    const twoLine =
      summary !== "" && titleW + 24 + ctx.measureText(summary).width > INNER_W;
    return { twoLine, h: twoLine ? 88 : 52 };
  };
  const setlistHead = headLayout("セットリスト", setlistSummary);
  const scheduleHead = headLayout("進行表", scheduleSummary);

  // ---- layout measurement -------------------------------------------
  // Header card
  ctx.font = font(700, 46);
  const titleLines = wrapLines(ctx, event.title || "（無題）", INNER_W);
  const metaRows: Array<{ label: string; value: string; sub?: string }> = [];
  if (event.openTime || event.startTime) {
    metaRows.push({
      label: "時間",
      value: [
        event.openTime && `開場 ${event.openTime}`,
        event.startTime && `開演 ${event.startTime}`,
      ]
        .filter(Boolean)
        .join(" ・ "),
    });
  }
  if (input.price) metaRows.push({ label: "料金", value: input.price });
  if (event.venue || input.address) {
    metaRows.push({
      label: "会場",
      value: event.venue,
      sub: input.address || undefined,
    });
  }
  ctx.font = font(400, 25);
  const perfLines = input.performers
    ? wrapLines(ctx, input.performers, INNER_W)
    : [];
  let headerH = CARD_PAD + 34 + 14; // date line + gap
  headerH += titleLines.length * 60;
  headerH += perfLines.length * 38;
  headerH += 18;
  ctx.font = font(400, 26);
  for (const row of metaRows) {
    const vLines = wrapLines(ctx, row.value || "", INNER_W - 110);
    headerH += Math.max(1, vLines.length) * 36;
    if (row.sub) {
      ctx.font = font(400, 24);
      headerH += wrapLines(ctx, row.sub, INNER_W - 110).length * 34;
      ctx.font = font(400, 26);
    }
    headerH += 8;
  }
  headerH += CARD_PAD - 8;

  // Setlist rows
  const setlistLayouts: RowLayout[] = setlistRows.map((row) => {
    const isSong = row.kind === "曲";
    const displayTitle = isSong
      ? row.title || "（無題）"
      : row.title || row.kind;
    ctx.font = font(isSong ? 600 : 500, 30);
    const titleLines = wrapLines(ctx, displayTitle, SET_TITLE_W);
    let subText = "";
    if (isSong) {
      subText = [
        row.key,
        row.tempo && `♩=${row.tempo.replace(/^♩=?\s*/, "")}`,
      ]
        .filter(Boolean)
        .join(" ・ ");
    } else if (displayTitle !== row.kind) {
      const memo = firstLine(row.notes);
      subText = memo ? `${row.kind} ・ ${memo}` : row.kind;
    } else {
      subText = firstLine(row.notes);
    }
    let subLines: string[] = [];
    if (subText) {
      ctx.font = font(400, 24);
      // The kind-dot variant draws a 14px dot + gap before the text.
      const dotW = !isSong && displayTitle !== row.kind ? 22 : 0;
      subLines = wrapLines(ctx, subText, SET_SUB_W - dotW);
    }
    const h = Math.max(80, 30 + titleLines.length * 40 + subLines.length * 34 + 16);
    return { height: h, titleLines, subLines };
  });
  const setlistCardH =
    setlistRows.length === 0
      ? 120
      : setlistLayouts.reduce((s, l) => s + l.height, 0) + 16;

  // Schedule rows
  const scheduleLayouts: RowLayout[] = scheduleDisplay.map(({ row }) => {
    const isOurs = row.label.includes("SONOYO");
    ctx.font = font(isOurs ? 700 : 400, 30);
    const titleLines = wrapLines(
      ctx,
      row.label || "（無題）",
      isOurs ? SCH_LABEL_OURS_W : SCH_LABEL_W,
    );
    const subLines: string[] = [];
    if (row.notes) {
      ctx.font = font(400, 24);
      for (const line of wrapLines(ctx, row.notes, SCH_NOTES_W))
        subLines.push(line);
    }
    const h = Math.max(
      72,
      26 + titleLines.length * 40 + subLines.length * 32 + 14,
    );
    return { height: h, titleLines, subLines };
  });
  const scheduleCardH =
    scheduleRows.length === 0
      ? 120
      : scheduleLayouts.reduce((s, l) => s + l.height, 0) + 16;

  const totalH =
    PAD +
    headerH +
    44 +
    setlistHead.h +
    setlistCardH +
    44 +
    scheduleHead.h +
    scheduleCardH +
    36 +
    30 +
    PAD;

  // ---- draw ----------------------------------------------------------
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = Math.ceil(totalH * S);
  const g = canvas.getContext("2d");
  if (!g) throw new Error("画像を生成できませんでした");

  g.scale(S, S);
  g.fillStyle = C.surface;
  g.fillRect(0, 0, LW, Math.ceil(totalH));
  g.textBaseline = "alphabetic";

  let y = PAD;

  // Header block (no card — text sits directly on the white surface)
  let ty = y + CARD_PAD;
  const tx = CONTENT_X;
  g.fillStyle = C.primary;
  roundRectPath(g, tx, ty - 28, 150, 40, 20);
  g.fill();
  g.fillStyle = "#ffffff";
  g.font = font(700, 24);
  g.textAlign = "center";
  g.fillText(kindLine, tx + 75, ty);
  g.textAlign = "left";
  g.fillStyle = C.dim;
  g.font = font(600, 26);
  g.fillText(dateLine, tx + 168, ty);
  ty += 14;
  g.fillStyle = C.text;
  g.font = font(700, 46);
  for (const line of titleLines) {
    ty += 60;
    g.fillText(line, tx, ty);
  }
  if (perfLines.length > 0) {
    g.fillStyle = C.dim;
    g.font = font(400, 25);
    for (const line of perfLines) {
      ty += 38;
      g.fillText(line, tx, ty);
    }
  }
  ty += 18;
  for (const row of metaRows) {
    g.fillStyle = C.dim;
    g.font = font(400, 24);
    g.fillText(row.label, tx, ty + 34);
    g.fillStyle = C.text;
    g.font = font(400, 26);
    const vLines = wrapLines(g, row.value || "", INNER_W - 110);
    let vy = ty;
    for (const line of vLines) {
      vy += 36;
      g.fillText(line, tx + 110, vy);
    }
    ty = vy;
    if (row.sub) {
      g.fillStyle = C.dim;
      g.font = font(400, 24);
      for (const line of wrapLines(g, row.sub, INNER_W - 110)) {
        ty += 34;
        g.fillText(line, tx + 110, ty);
      }
    }
    ty += 8;
  }
  y += headerH + 44;

  // Section heading helper
  const sectionHead = (
    title: string,
    summary: string,
    head: { twoLine: boolean; h: number },
  ) => {
    g.fillStyle = C.text;
    g.font = font(700, 32);
    g.fillText(title, CONTENT_X, y + 36);
    if (summary) {
      g.fillStyle = C.dim;
      g.font = font(400, 24);
      if (head.twoLine) {
        g.fillText(summary, CONTENT_X, y + 72);
      } else {
        g.textAlign = "right";
        g.fillText(summary, CONTENT_R, y + 36);
        g.textAlign = "left";
      }
    }
    y += head.h;
  };

  // Setlist
  sectionHead("セットリスト", setlistSummary, setlistHead);
  if (setlistRows.length === 0) {
    g.fillStyle = C.dim;
    g.font = font(500, 27);
    g.fillText("まだ曲がありません", CONTENT_X, y + 72);
  } else {
    let ry = y + 8;
    setlistRows.forEach((row, idx) => {
      const layout = setlistLayouts[idx];
      if (!layout) return;
      const isSong = row.kind === "曲";
      const ks = kindColors(row.kind);
      const n = setlistNumbers[idx];
      // number circle
      if (n != null) {
        g.fillStyle = C.warm;
        g.beginPath();
        g.arc(CONTENT_X + 22, ry + 42, 22, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = C.ink2;
        g.font = font(600, 23);
        g.textAlign = "center";
        g.fillText(String(n), CONTENT_X + 22, ry + 50);
        g.textAlign = "left";
      }
      // start time
      g.fillStyle = C.dim;
      g.font = font(400, 23);
      g.fillText(setlistStarts[idx] ?? "", CONTENT_X + SET_TIME_OFF, ry + 50);
      // title
      const displayTitle = isSong
        ? row.title || "（無題）"
        : row.title || row.kind;
      g.font = font(isSong ? 600 : 500, 30);
      g.fillStyle =
        !isSong && displayTitle === row.kind ? ks.ink : C.text;
      let ly = ry + 24;
      for (const line of layout.titleLines) {
        ly += 40;
        g.fillText(line, SET_TITLE_X, ly);
      }
      // sub lines (kind / key / memo) — all wrapped lines are drawn;
      // the kind dot rides on the first line only.
      layout.subLines.forEach((sub, si) => {
        ly += 34;
        if (!isSong && displayTitle !== row.kind) {
          if (si === 0) {
            g.fillStyle = ks.dot;
            fillRoundRect(g, SET_TITLE_X, ly - 18, 14, 14, 4, ks.dot);
          }
          g.fillStyle = ks.ink;
          g.font = font(600, 24);
          g.fillText(sub, SET_TITLE_X + 22, ly);
        } else {
          g.fillStyle = C.dim;
          g.font = font(400, 24);
          g.fillText(sub, SET_TITLE_X, ly);
        }
      });
      // duration (its column is reserved in the title wrap width)
      if (row.durationMin > 0) {
        g.fillStyle = C.text;
        g.font = font(400, 25);
        g.textAlign = "right";
        g.fillText(`${row.durationMin}分`, CONTENT_R, ry + 50);
        g.textAlign = "left";
      }
      ry += layout.height;
    });
  }
  y += setlistCardH + 44;

  // Schedule
  sectionHead("進行表", scheduleSummary, scheduleHead);
  if (scheduleRows.length === 0) {
    g.fillStyle = C.dim;
    g.font = font(500, 27);
    g.fillText("まだ進行がありません", CONTENT_X, y + 72);
  } else {
    let ry = y + 8;
    scheduleDisplay.forEach(({ row, start }, idx) => {
      const layout = scheduleLayouts[idx];
      if (!layout) return;
      const isOurs = row.label.includes("SONOYO");
      const timeX = CONTENT_X;
      g.fillStyle = C.text;
      g.font = font(600, 25);
      g.fillText(start ?? "—", timeX, ry + 48);
      // timeline dot (no connecting line — whitespace separates rows)
      const dotX = timeX + SCH_DOT_OFF;
      const dotY = ry + 40;
      g.fillStyle = isOurs ? C.primary : C.grayDot;
      g.beginPath();
      g.arc(dotX, dotY, 10, 0, Math.PI * 2);
      g.fill();
      // label (wrap width already reserves the duration column and,
      // for SONOYO rows, the 出番 badge after the last line)
      const labelX = SCH_LABEL_X;
      g.font = font(isOurs ? 700 : 400, 30);
      g.fillStyle = C.text;
      let ly = ry + 22;
      layout.titleLines.forEach((line, li) => {
        ly += 40;
        g.fillText(line, labelX, ly);
        if (isOurs && li === layout.titleLines.length - 1) {
          const w = g.measureText(line).width;
          g.fillStyle = C.improDot;
          fillRoundRect(g, labelX + w + 16, ly - 20, 13, 13, 4, C.improDot);
          g.fillStyle = C.improInk;
          g.font = font(700, 21);
          g.fillText("出番", labelX + w + 37, ly);
          g.font = font(isOurs ? 700 : 400, 30);
          g.fillStyle = C.text;
        }
      });
      // notes
      g.fillStyle = C.dim;
      g.font = font(400, 24);
      for (const line of layout.subLines) {
        ly += 32;
        g.fillText(line, labelX, ly);
      }
      // duration
      if (row.durationMin > 0) {
        g.fillStyle = C.dim;
        g.font = font(400, 23);
        g.textAlign = "right";
        g.fillText(`${row.durationMin}分`, CONTENT_R, ry + 48);
        g.textAlign = "left";
      }
      ry += layout.height;
    });
  }
  y += scheduleCardH + 36;

  g.fillStyle = C.dim;
  g.font = font(500, 24);
  g.textAlign = "center";
  g.fillText("SONOYO ・ セットリスト／進行表", LW / 2, y + 26);
  g.textAlign = "left";

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("画像を生成できませんでした");
  const dataUrl = canvas.toDataURL("image/png");
  return {
    blob,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    filename: shareFilename(event),
  };
}
