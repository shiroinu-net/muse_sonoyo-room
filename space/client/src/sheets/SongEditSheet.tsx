// Song master add/edit sheet: title, version, key/tempo/length,
// gear notes, memo. Editing or deleting here never touches events'
// setlists — those hold copies.

import { useState } from "react";
import type { SongRow } from "../lib/types";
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
} from "../ui/form";

export function SongEditSheet({
  initial,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: SongRow | null;
  onClose: () => void;
  onSave: (song: SongRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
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
    <BottomSheet
      title={initial ? "曲を編集" : "曲を追加"}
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
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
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
          <div className="grid grid-cols-3 gap-2.5">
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
              rows={3}
              minHeight={88}
            />
          </Field>
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="曲リストから削除（セットリストには残るよ）"
              confirmTitle={`「${initial.title || "（無題）"}」を削除しますか？`}
              confirmBody="曲リストからだけ削除されます。セットリストには残ります。"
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
