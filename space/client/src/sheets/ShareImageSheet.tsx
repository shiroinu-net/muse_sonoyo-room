// Preview + share for the generated setlist/schedule image.
// The image itself is drawn from data by lib/shareImage (canvas),
// never captured from the screen.
//
// There is ONE action button: it opens the system share sheet via
// the Web Share API with a File, and that sheet itself offers both
// destinations — send it to an app, or 「画像を保存」 to put the PNG
// into Photos. (An <a download> click does nothing inside the iOS
// app WebView, so that path is gone.) When file sharing is
// unavailable, the fallback is the preview image itself with a
// long-press hint. The sheet never claims 「保存しました」: a
// completed share() only means the share sheet finished, not that
// the image reached Photos, and the long-press path saves outside
// the page's sight entirely.

import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import type { EventRow, ScheduleRow, SetlistRow } from "../lib/types";
import {
  generateShareImage,
  type ShareImageResult,
} from "../lib/shareImage";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";

export function ShareImageSheet({
  event,
  setlistRows,
  scheduleRows,
  performers,
  address,
  price,
  onClose,
}: {
  event: EventRow;
  setlistRows: SetlistRow[];
  scheduleRows: ScheduleRow[];
  performers: string;
  address: string;
  price: string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<ShareImageResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    generateShareImage({
      event,
      setlistRows,
      scheduleRows,
      performers,
      address,
      price,
    })
      .then((r) => {
        if (!cancelled) setResult(r);
      })
      .catch(() => {
        if (!cancelled)
          setError("画像を生成できませんでした。もう一度お試しください。");
      });
    return () => {
      cancelled = true;
    };
    // Regenerate only on an explicit retry; the rows are stable while
    // this sheet is open (edits happen in other sheets above it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  /** Share the PNG file via the system share sheet. Returns true
   * when the sheet ran to completion, false when the user cancelled
   * (nothing further to show), and "unavailable" when file sharing
   * cannot be used here at all. */
  const shareFile = async (
    r: ShareImageResult,
  ): Promise<boolean | "unavailable"> => {
    const file = new File([r.blob], r.filename, { type: "image/png" });
    const nav = navigator as Navigator & {
      canShare?: (data: { files: File[] }) => boolean;
    };
    if (!nav.share || !nav.canShare?.({ files: [file] })) {
      return "unavailable";
    }
    try {
      await nav.share({
        files: [file],
        title: event.title || "SONOYO セットリスト・進行表",
      });
      return true;
    } catch (e) {
      // User cancelled the share sheet: nothing to do.
      if (e instanceof DOMException && e.name === "AbortError") return false;
      return "unavailable";
    }
  };

  const LONG_PRESS_HINT = "上の画像を長押しすると保存できます";

  // The single button: opens the share sheet with the PNG file.
  // From there the user can send it on or pick 「画像を保存」 —
  // sharing and saving are the same sheet, so there is no separate
  // save button. share() resolving does not prove the user picked
  // save, so no "saved" claim either way.
  const handleShare = async () => {
    if (!result) return;
    const shared = await shareFile(result);
    if (shared === "unavailable") setNotice(LONG_PRESS_HINT);
    else setNotice(null);
  };

  return (
    <BottomSheet title="画像で共有" onClose={onClose} top={16} zClass="z-[58]">
      <SheetBody>
        <div className="px-4 pt-3">
          {!result && !error && (
            <p className="py-16 text-center text-sm text-[var(--dim)]">
              画像を生成しています…
            </p>
          )}
          {error && (
            <div className="py-12 text-center">
              <p className="text-sm text-[var(--danger)]">{error}</p>
              <button
                type="button"
                aria-label="画像生成を再試行"
                onClick={() => setAttempt((a) => a + 1)}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold leading-[22px] text-white"
              >
                <span className="block leading-[22px]">再試行</span>
              </button>
            </div>
          )}
          {result && (
            <>
              <img
                src={result.dataUrl}
                alt="セットリストと進行表の共有画像プレビュー"
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--bg)]"
              />
              <p className="mt-2 text-center text-xs tabular-nums text-[var(--dim)]">
                {result.width} × {result.height} px ・ PNG
              </p>
              {notice && (
                <p className="mt-2 text-center text-sm text-[var(--dim)]">
                  {notice}
                </p>
              )}
              <div className="mt-4 pb-2">
                <button
                  type="button"
                  aria-label="画像を共有する"
                  onClick={handleShare}
                  className="inline-flex h-12 min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--primary)] px-5 py-3 text-sm font-semibold leading-[22px] text-white disabled:opacity-50"
                >
                  <Share2 size={17} aria-hidden />
                  <span className="block leading-[22px]">共有する</span>
                </button>
              </div>
            </>
          )}
        </div>
      </SheetBody>
    </BottomSheet>
  );
}
