// Event add/edit sheet. Fee fields are edited only in the ギャラ
// flow; they are carried through untouched here.

import { useState } from "react";
import { EVENT_KINDS, type EventRow } from "../lib/types";
import { uid } from "../lib/format";
import { FIELDS } from "../lib/fields";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import {
  AutoTextarea,
  DeleteSection,
  DiscardStrip,
  Field,
  inputCls,
  scrollFieldIntoView,
  selectStyle,
  timeColorCls,
} from "../ui/form";

export function EventForm({
  initial,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: EventRow | null;
  onClose: () => void;
  onSave: (ev: EventRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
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
      feeAmount: initial?.feeAmount ?? 0,
      feeStatus: initial?.feeStatus ?? "",
      feeRecorded: initial?.feeRecorded ?? false,
    });
  };

  return (
    <BottomSheet
      title={initial ? "ライブを編集" : "ライブを追加"}
      onClose={requestClose}
      onSave={submit}
    >
      {confirmingDiscard && (
        <DiscardStrip
          onDiscard={onClose}
          onResume={() => setConfirmingDiscard(false)}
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
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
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
                className={inputCls}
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
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="このライブを削除"
              confirmTitle={`「${initial.title || "（無題）"}」を削除しますか？`}
              confirmBody="このイベントのセットリストと進行表も一緒に削除されます（シートにも反映されます）。"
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
