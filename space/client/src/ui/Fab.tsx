// Primary-action FAB (N0-3): bottom right, right edge on the page
// margin (16px), sitting 16px above Muse's bottom bar. The bar's
// clearance is --bar-clear (theme.css): max(--bottom-padding,
// safe-area inset) — the two host measures of the same bar, counted
// once. (The previous "82px + env(...)" formula double-counted the
// bar on the real device, where the inset already contains it, and
// floated the FAB ~75px above the bar, half-covering a card.)
// Section screens only; the home screen has none.

import { Plus } from "lucide-react";

export function Fab({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="fixed right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)] text-white shadow-[0_4px_14px_rgba(0,0,0,.2)] disabled:opacity-40"
      style={{ bottom: "calc(16px + var(--bar-clear))" }}
    >
      <Plus size={24} aria-hidden />
    </button>
  );
}
