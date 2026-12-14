// Schedule （進行表） row add/edit sheet: label (with kind
// suggestions), optional pinned start time, duration, memo.

import { useState } from "react";
import { SCHEDULE_KINDS, type ScheduleRow } from "../lib/types";
import { uid } from "../lib/format";
import { FIELDS } from "../lib/fields";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import {
  AutoTextarea,
  DeleteSection,
  DiscardStrip,
  Field,
  MinutesInput,
  inputCls,
  scrollFieldIntoView,
  timeColorCls,
} from "../ui/form";

export function ScheduleForm({
  eventId,
  initial,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  eventId: string;
  initial: ScheduleRow | null;
  onClose: () => void;
  onSave: (row: ScheduleRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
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
    <BottomSheet
      title={initial ? "進行を編集" : "進行を追加"}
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
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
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
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="この進行を削除"
              confirmTitle={`「${initial.label || "（無題）"}」を削除しますか？`}
              confirmBody="進行表から取り除かれます（シートにも反映されます）。"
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
