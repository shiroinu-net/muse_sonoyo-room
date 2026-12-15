// Bottom sheet, two faces from the mocks:
// - hero (forms: song edit, idea edit, …): a sheet-hero band with the
//   drag handle, a white round × (or a ‹ 戻る text button inside a
//   flow), the centered 16px title, and a primary 保存 pill. The
//   sheet starts 16px (song) or 48px (idea) below the top.
// - plain (event detail, pickers, menus): the page background with a
//   gray handle; the caller renders its own header inside.
// Content scrolls under the fixed header; the bottom padding keeps
// the last field / save column clear of Muse's bottom bar
// (24px + --bar-clear, the bar counted once — see theme.css). A
// sheet that carries its own FAB needs the taller clearance
// (96px + --bar-clear, N0-4) so the FAB cannot cover the last
// row — pass `fab` to SheetBody there.
//
// Drag to close: the handle/header affordance is real, not just a
// picture. Dragging down from the header (either face) — or from the
// top edge of the body while it is scrolled all the way up — moves
// the sheet with the finger; past ~110px, or on a downward flick, it
// slides the rest of the way out and closes. Anything less snaps
// back. Taps on header buttons never start a drag, and the backdrop
// tap / Escape / × close paths are unchanged.
//
// One catch: a form's onClose may not close at all — a dirty form
// answers with its 破棄しますか strip instead. The slide-out must not
// commit blindly: after asking to close, the sheet checks whether it
// is still mounted a beat later, and if the close was intercepted it
// snaps back into place (with the confirmation strip now visible)
// instead of staying half-retracted off-screen with a dead backdrop.

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ChevronLeft, X } from "lucide-react";
import { RoundIconButton } from "./RoundIconButton";

const CLOSE_DISTANCE = 110;
const FLICK_VELOCITY = 0.5; // px per ms, downward

type DragSource = "header" | "body";

export function BottomSheet({
  title,
  onClose,
  onSave,
  saveLabel = "保存",
  onBack,
  hero = true,
  top = 16,
  zClass = "z-50",
  children,
}: {
  title: string;
  onClose: () => void;
  /** Renders the primary save pill in the hero header. */
  onSave?: () => void;
  saveLabel?: string;
  /** In-flow back: replaces the × with a ‹ 戻る text button. */
  onBack?: () => void;
  hero?: boolean;
  /** Distance from the viewport top to the sheet's top edge (px). */
  top?: number;
  zClass?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // --- drag to close -------------------------------------------------
  const sheetRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    source: DragSource;
    startY: number;
    lastY: number;
    lastT: number;
    velocity: number;
    y: number;
  } | null>(null);
  const closingRef = useRef(false);
  // Timers of an in-flight drag-close; cleared on unmount so a sheet
  // that really closed never fires its recovery snap-back.
  const timersRef = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const startDrag = (source: DragSource, y: number) => {
    if (closingRef.current) return;
    dragRef.current = {
      source,
      startY: y,
      lastY: y,
      lastT: performance.now(),
      velocity: 0,
      y: 0,
    };
    setDragging(true);
  };

  const moveDrag = (y: number) => {
    const d = dragRef.current;
    if (!d) return;
    const now = performance.now();
    const dt = now - d.lastT;
    if (dt > 0) {
      const v = (y - d.lastY) / dt;
      d.velocity = d.velocity * 0.7 + v * 0.3;
    }
    d.lastY = y;
    d.lastT = now;
    d.y = Math.max(0, y - d.startY);
    setDragY(d.y);
  };

  const endDrag = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (!d || closingRef.current) return;
    if (d.y > CLOSE_DISTANCE || (d.y > 24 && d.velocity > FLICK_VELOCITY)) {
      // Slide the rest of the way out, then close for real.
      closingRef.current = true;
      setDragY(window.innerHeight);
      later(() => onCloseRef.current(), 190);
      // If the sheet is still mounted after the close request, the
      // close was intercepted (a dirty form showing its discard
      // confirmation): restore the sheet so the confirmation is
      // reachable instead of leaving the sheet retracted off-screen.
      later(() => {
        if (!closingRef.current) return;
        closingRef.current = false;
        setDragY(0);
      }, 450);
    } else {
      setDragY(0);
    }
  };

  // Header drag (pointer events cover mouse + touch; the header is
  // touch-none so a touch drag there never turns into a scroll).
  const onHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (
      (e.target as HTMLElement).closest(
        "button, a, input, select, textarea, [role='button']",
      )
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startDrag("header", e.clientY);
  };
  const onHeaderPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.source === "header") moveDrag(e.clientY);
  };
  const onHeaderPointerEnd = () => {
    if (dragRef.current?.source === "header") endDrag();
  };

  // Body drag: a touch that starts while the body is scrolled to its
  // very top and pulls down hands over to the sheet once it moves
  // past a small slop, so the sections visibly sink with the finger
  // instead of dead-ending at the frame edge. Native listeners —
  // touchmove must be non-passive to hold the scroll back.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    let scroller: HTMLElement | null = null;
    let startY = 0;
    let tracking = false;

    const onTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      scroller = (target?.closest?.("[data-sheet-body]") ??
        null) as HTMLElement | null;
      tracking = !!scroller && scroller.scrollTop <= 0;
      const t = e.touches[0];
      if (tracking && t) startY = t.clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (!dragRef.current) {
        if (!tracking || !scroller || scroller.scrollTop > 0) return;
        if (t.clientY - startY > 8) startDrag("body", startY);
        else return;
      }
      const d = dragRef.current;
      if (!d || d.source !== "body") return;
      if (e.cancelable) e.preventDefault();
      moveDrag(t.clientY);
    };
    const onTouchEnd = () => {
      tracking = false;
      if (dragRef.current?.source === "body") endDrag();
    };

    sheet.addEventListener("touchstart", onTouchStart, { passive: true });
    sheet.addEventListener("touchmove", onTouchMove, { passive: false });
    sheet.addEventListener("touchend", onTouchEnd);
    sheet.addEventListener("touchcancel", onTouchEnd);
    return () => {
      sheet.removeEventListener("touchstart", onTouchStart);
      sheet.removeEventListener("touchmove", onTouchMove);
      sheet.removeEventListener("touchend", onTouchEnd);
      sheet.removeEventListener("touchcancel", onTouchEnd);
    };
    // Drag state lives in refs, so the listeners bind once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const backdropOpacity = 0.3 * (1 - Math.min(dragY / 500, 0.75));

  const headerDragProps = {
    onPointerDown: onHeaderPointerDown,
    onPointerMove: onHeaderPointerMove,
    onPointerUp: onHeaderPointerEnd,
    onPointerCancel: onHeaderPointerEnd,
    // If capture is lost without an up/cancel (system gesture, shell
    // takeover), still settle the drag — never freeze mid-retraction.
    onLostPointerCapture: onHeaderPointerEnd,
  };

  return (
    <div
      className={`fixed inset-0 ${zClass}`}
      style={{ backgroundColor: `rgba(0, 0, 0, ${backdropOpacity})` }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[720px] flex-col overflow-hidden rounded-t-[20px] bg-[var(--bg)] shadow-[0_-4px_24px_rgba(0,0,0,.12)]"
        style={{
          top,
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: dragging ? "none" : "transform 200ms ease-out",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {hero ? (
          <div
            className="shrink-0 cursor-grab touch-none bg-[var(--sheet-hero)] px-3 pb-2.5 pt-2 active:cursor-grabbing"
            {...headerDragProps}
          >
            <div
              aria-hidden
              className="mx-auto h-[5px] w-9 rounded-full bg-[var(--handle-hero)]"
            />
            <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center">
              <div className="flex items-center justify-start">
                {onBack ? (
                  <button
                    type="button"
                    aria-label="戻る"
                    onClick={onBack}
                    className="flex h-11 shrink-0 items-center gap-0.5 py-2 pl-1 pr-2 text-[15px] font-medium text-[var(--text)]"
                  >
                    <ChevronLeft size={20} aria-hidden className="shrink-0" />
                    戻る
                  </button>
                ) : (
                  <RoundIconButton label="閉じる" onClick={onClose} tone="white">
                    <X size={18} aria-hidden />
                  </RoundIconButton>
                )}
              </div>
              <h2 className="min-w-0 truncate text-center text-base font-bold">
                {title}
              </h2>
              <div className="flex items-center justify-end">
                {onSave ? (
                  <button
                    type="button"
                    onClick={onSave}
                    className="inline-flex h-11 min-h-[44px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold leading-[22px] text-white"
                  >
                    <span className="block leading-[22px]">{saveLabel}</span>
                  </button>
                ) : (
                  <span aria-hidden className="w-11" />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            className="shrink-0 cursor-grab touch-none px-4 pb-1.5 pt-2 active:cursor-grabbing"
            {...headerDragProps}
          >
            <div
              aria-hidden
              className="mx-auto h-[5px] w-9 rounded-full bg-[var(--handle)]"
            />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Scrollable sheet body with the Muse-bar clearance baked in.
 * `fab` raises the clearance to the N0-4 amount for sheets whose own
 * FAB floats over the body's bottom-right corner. The
 * `data-sheet-body` marker lets BottomSheet hand a pull-down at the
 * body's top edge over to the sheet's drag-to-close. */
export function SheetBody({
  children,
  className = "",
  fab = false,
}: {
  children: ReactNode;
  className?: string;
  fab?: boolean;
}) {
  return (
    <div
      data-sheet-body=""
      className={`min-h-0 flex-1 overflow-y-auto ${className}`}
      style={{
        paddingBottom: fab
          ? "calc(96px + var(--bar-clear))"
          : "calc(24px + var(--bar-clear))",
      }}
    >
      {children}
    </div>
  );
}
