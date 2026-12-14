// ギャラ flow sheets: the event picker (unrecorded events only) and
// the fee-only editor (amount + status for one event). Saving marks
// the event feeRecorded; deleting clears the record — the event
// itself always stays.

import { useMemo, useState } from "react";
import { FEE_STATUSES, type EventRow } from "../lib/types";
import { fmtDateLabel } from "../lib/format";
import { FIELDS } from "../lib/fields";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import {
  DeleteSection,
  DiscardStrip,
  Field,
  YenInput,
  inputCls,
  scrollFieldIntoView,
  selectStyle,
} from "../ui/form";

export function FeeEventPicker({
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
    <BottomSheet title="イベントを選ぶ" onClose={onClose}>
      <SheetBody>
        {candidates.length === 0 ? (
          <p className="px-4 py-4 text-[15px] text-[var(--dim)]">
            記録できるイベントがありません
          </p>
        ) : (
          <ul className="mt-3 bg-white">
            {candidates.map((ev) => (
              <li
                key={ev.id}
                className="border-b border-[var(--border)] last:border-b-0"
              >
                <button
                  type="button"
                  aria-label={`${ev.title || "（無題）"}のギャラを追加`}
                  onClick={() => onPick(ev)}
                  className="block min-h-[52px] w-full px-4 py-2.5 text-left"
                >
                  <span className="block truncate text-[15px] font-medium">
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
      </SheetBody>
    </BottomSheet>
  );
}

export function FeeEditForm({
  event,
  onClose,
  onSave,
  onBack,
  onDelete,
  deletePending,
}: {
  event: EventRow;
  onClose: () => void;
  onSave: (ev: EventRow) => void;
  /** One step back to the event picker (add flow only). */
  onBack?: () => void;
  /** Clear this event's fee record (edit mode only). */
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const isNew = !event.feeRecorded;
  const init = {
    amount: event.feeAmount > 0 ? String(event.feeAmount) : "",
    status: event.feeStatus || "未定",
  };
  const [amount, setAmount] = useState(init.amount);
  const [status, setStatus] = useState(init.status);
  const [pendingNav, setPendingNav] = useState<"close" | "back" | null>(null);

  const dirty = JSON.stringify({ amount, status }) !== JSON.stringify(init);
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
    <BottomSheet
      title={isNew ? "ギャラを追加" : "ギャラを編集"}
      onClose={requestClose}
      onBack={onBack ? requestBack : undefined}
      onSave={submit}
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
      <SheetBody>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3 px-4 py-4"
        >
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
              className={inputCls}
              style={selectStyle}
            >
              {FEE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </form>
        {!isNew && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="ギャラの記録を削除（イベントは残ります）"
              confirmTitle="ギャラの記録を削除しますか？"
              confirmBody="金額と状態が消えます。イベント自体は残ります。"
              confirmLabel="削除する"
              onDelete={onDelete}
              pending={deletePending}
            />
          </div>
        )}
      </SheetBody>
    </BottomSheet>
  );
}
