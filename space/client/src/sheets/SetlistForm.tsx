// Setlist row add/edit sheet, ported from the previous UI: kind
// select, title, key/tempo/length for songs, gear notes, memo, the
// picker's 「曲を選ぶ」 replacement entry (edit mode, songs only) and
// the 「曲リストにも追加」 toggle (picker's new-song flow only).
// Inside a flow the hero's left control is ‹ 戻る; standalone it is ×.

import { useState } from "react";
import { ChevronRight, ListMusic } from "lucide-react";
import {
  SETLIST_KINDS,
  type SetlistRow,
  type SongRow,
} from "../lib/types";
import { uid } from "../lib/format";
import { FIELDS } from "../lib/fields";
import type { PastSongGroup } from "../lib/songs";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import {
  AutoTextarea,
  DeleteSection,
  DiscardStrip,
  Field,
  MinutesInput,
  inputCls,
  scrollFieldIntoView,
  selectStyle,
} from "../ui/form";
import { MasterSongsPicker, PastSongsPicker } from "./SongPickers";

export function SetlistForm({
  eventId,
  initial,
  prefill,
  defaultKind,
  masterToggle = false,
  songPicker,
  onClose,
  onBack,
  onSave,
  onDelete,
  deletePending,
}: {
  eventId: string;
  initial: SetlistRow | null;
  /** A past song copied in as a starting point: field values only —
   * the saved row still gets a fresh id, this event's id, and end
   * position. */
  prefill?: SetlistRow | null;
  defaultKind: string;
  /** Show the 「曲リストにも追加」 toggle (picker's new-song flow only). */
  masterToggle?: boolean;
  /** Picker data for the edit form's 「曲を選ぶ」 replacement entry
   * (edit mode, 曲 rows only). `songs` undefined → legacy grouping
   * picker. Picking a song only rewrites this form's fields; nothing
   * is saved until 保存， and the master never changes. */
  songPicker?: {
    songs: SongRow[] | undefined;
    groups: PastSongGroup[];
    currentKeys: ReadonlySet<string>;
  };
  onClose: () => void;
  /** Back to the previous step of the add flow (picker or add menu).
   * With unsaved edits, back goes through the discard strip too. */
  onBack?: () => void;
  onSave: (row: SetlistRow, opts: { addToMaster: boolean }) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const src = initial ?? prefill ?? null;
  const init = {
    kind: src?.kind ?? defaultKind,
    title: src?.title ?? "",
    key: src?.key ?? "",
    tempo: src?.tempo ?? "",
    duration: src ? String(src.durationMin) : "",
    gearNotes: src?.gearNotes ?? "",
    notes: src?.notes ?? "",
  };
  const [kind, setKind] = useState(init.kind);
  const [title, setTitle] = useState(init.title);
  const [key, setKey] = useState(init.key);
  const [tempo, setTempo] = useState(init.tempo);
  const [duration, setDuration] = useState(init.duration);
  const [gearNotes, setGearNotes] = useState(init.gearNotes);
  const [notes, setNotes] = useState(init.notes);
  const [addToMaster, setAddToMaster] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingNav, setPendingNav] = useState<"close" | "back" | null>(null);
  const confirmingDiscard = pendingNav !== null;
  const [pickerOpen, setPickerOpen] = useState(false);

  const applyPickedSong = (f: {
    title: string;
    key: string;
    tempo: string;
    durationMin: number;
    gearNotes: string;
    notes: string;
  }) => {
    setTitle(f.title);
    setKey(f.key);
    setTempo(f.tempo);
    setDuration(String(f.durationMin));
    setGearNotes(f.gearNotes);
    setNotes(f.notes);
    setError(null);
    setPickerOpen(false);
  };
  const clearSongFields = () => {
    setTitle("");
    setKey("");
    setTempo("");
    setDuration("");
    setGearNotes("");
    setNotes("");
    setError(null);
    setPickerOpen(false);
  };

  const dirty =
    JSON.stringify({ kind, title, key, tempo, duration, gearNotes, notes }) !==
    JSON.stringify(init);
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
    if (kind === "曲" && !title.trim()) {
      setError("曲名を入力してください");
      return;
    }
    onSave(
      {
        id: initial?.id ?? uid("sl"),
        eventId: initial?.eventId ?? eventId,
        position: initial?.position ?? 0,
        kind,
        title: title.trim(),
        key: key.trim(),
        tempo: tempo.trim(),
        durationMin: Math.max(0, Number(duration) || 0),
        gearNotes: gearNotes.trim(),
        notes: notes.trim(),
      },
      { addToMaster: masterToggle && addToMaster },
    );
  };

  return (
    <>
      <BottomSheet
        title={initial ? "項目を編集" : "項目を追加"}
        onClose={pickerOpen ? () => undefined : requestClose}
        onBack={onBack && !pickerOpen ? requestBack : undefined}
        onSave={submit}
      >
        {confirmingDiscard && (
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
            <Field label="種別">
              <select
                aria-label="項目の種別"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={inputCls}
                style={selectStyle}
              >
                {SETLIST_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </Field>
            {initial && songPicker && kind === "曲" && (
              <button
                type="button"
                aria-label="曲を選ぶ"
                onClick={() => setPickerOpen(true)}
                className="flex min-h-[48px] w-full items-center gap-2 rounded-lg bg-[var(--surface-warm)] px-3 text-left text-base"
              >
                <ListMusic size={18} aria-hidden className="shrink-0 text-[var(--dim)]" />
                <span className="min-w-0 flex-1">曲を選ぶ</span>
                <ChevronRight size={18} aria-hidden className="shrink-0 text-[var(--dim)]" />
              </button>
            )}
            <Field label={kind === "曲" ? "曲名" : "タイトル"}>
              <input
                aria-label="タイトル"
                {...FIELDS.saveData.data.setlist.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onFocus={scrollFieldIntoView}
                placeholder={kind === "MC" ? "例：MC（自己紹介）" : ""}
                className={inputCls}
              />
            </Field>
            {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
            {kind === "曲" && (
              <div className="grid grid-cols-3 gap-2.5">
                <Field label="キー">
                  <input
                    aria-label="キー"
                    {...FIELDS.saveData.data.setlist.key}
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
                    {...FIELDS.saveData.data.setlist.tempo}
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
                    fieldProps={{ ...FIELDS.saveData.data.setlist.durationMin }}
                    value={duration}
                    onChange={setDuration}
                  />
                </Field>
              </div>
            )}
            {kind !== "曲" && (
              <Field label="長さ">
                <MinutesInput
                  ariaLabel="長さ（分）"
                  fieldProps={{ ...FIELDS.saveData.data.setlist.durationMin }}
                  value={duration}
                  onChange={setDuration}
                />
              </Field>
            )}
            <Field label="音色・機材メモ">
              <input
                aria-label="音色・機材メモ"
                {...FIELDS.saveData.data.setlist.gearNotes}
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
                {...FIELDS.saveData.data.setlist.notes}
                value={notes}
                onChange={setNotes}
                rows={2}
              />
            </Field>
            {masterToggle && kind === "曲" && (
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="text-[15px]">曲リストにも追加</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={addToMaster}
                  aria-label="曲リストにも追加"
                  onClick={() => setAddToMaster((v) => !v)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    addToMaster ? "bg-[var(--text)]" : "bg-[var(--border)]"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-all ${
                      addToMaster ? "left-[22px]" : "left-0.5"
                    }`}
                  />
                </button>
              </div>
            )}
          </form>
          {initial && onDelete && (
            <div className="px-4">
              <DeleteSection
                note="この項目を削除"
                confirmTitle={`「${initial.title || initial.kind}」を削除しますか？`}
                confirmBody="セットリストから取り除かれます（シートにも反映されます）。"
                confirmLabel="削除する"
                onDelete={onDelete}
                pending={deletePending}
              />
            </div>
          )}
        </SheetBody>
      </BottomSheet>
      {pickerOpen &&
        songPicker &&
        (songPicker.songs !== undefined ? (
          <MasterSongsPicker
            songs={songPicker.songs}
            currentKeys={songPicker.currentKeys}
            onClose={() => setPickerOpen(false)}
            onBack={() => setPickerOpen(false)}
            onPick={(song) => applyPickedSong(song)}
            onNewSong={clearSongFields}
          />
        ) : (
          <PastSongsPicker
            groups={songPicker.groups}
            currentKeys={songPicker.currentKeys}
            onClose={() => setPickerOpen(false)}
            onBack={() => setPickerOpen(false)}
            onPick={(row) => applyPickedSong(row)}
            onNewSong={clearSongFields}
          />
        ))}
    </>
  );
}
