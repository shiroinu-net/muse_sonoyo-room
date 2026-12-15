// Idea add/edit sheet (new ideas schema): title, detail, tags
// (space-separated). Saving stamps updatedAt with the current time —
// the home list's newest-first order reads it — and createdAt is set
// once, at creation. The edit footer shows both stamps above the
// delete section, per the mock.

import { useState } from "react";
import type { IdeaRow } from "../lib/types";
import { uid } from "../lib/format";
import {
  IDEA_STATUSES,
  fmtStampFull,
  ideaStatus,
  normalizeTags,
  parseTags,
  type IdeaStatus,
} from "../lib/ideas";
import { FIELDS } from "../lib/fields";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import { Segmented } from "../ui/Segmented";
import {
  AutoTextarea,
  DeleteSection,
  DiscardStrip,
  Field,
  inputCls,
  scrollFieldIntoView,
} from "../ui/form";

export function IdeaSheet({
  initial,
  existingTags = [],
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: IdeaRow | null;
  /** Tag names already used by other ideas, offered as toggle chips. */
  existingTags?: string[];
  onClose: () => void;
  onSave: (idea: IdeaRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const init = {
    title: initial?.title ?? "",
    detail: initial?.detail ?? "",
    tags: initial?.tags ?? "",
    status: (initial ? ideaStatus(initial) : "未着手") as IdeaStatus,
  };
  const [title, setTitle] = useState(init.title);
  const [detail, setDetail] = useState(init.detail);
  const [tags, setTags] = useState(init.tags);
  const [status, setStatus] = useState<IdeaStatus>(init.status);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ title, detail, tags, status }) !== JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const selectedTags = parseTags(tags);
  const toggleTag = (tag: string) => {
    setTags(
      selectedTags.includes(tag)
        ? selectedTags.filter((t) => t !== tag).join(" ")
        : [...selectedTags, tag].join(" "),
    );
  };
  const submit = () => {
    if (!title.trim()) {
      setError("タイトルを入力してください");
      return;
    }
    const now = new Date().toISOString();
    onSave({
      id: initial?.id ?? uid("id"),
      title: title.trim(),
      detail: detail.trim(),
      tags: normalizeTags(tags),
      status,
      createdAt: initial?.createdAt ? initial.createdAt : now,
      updatedAt: now,
    });
  };

  return (
    <BottomSheet
      title={initial ? "アイディアを編集" : "アイディアを追加"}
      top={48}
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
              aria-label="タイトル"
              {...FIELDS.saveData.data.ideas.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
          <Field label="ステータス">
            <Segmented
              label="ステータス"
              options={IDEA_STATUSES.map((s) => ({ key: s, label: s }))}
              value={status}
              onChange={setStatus}
            />
          </Field>
          <Field label="詳細">
            <AutoTextarea
              aria-label="詳細"
              {...FIELDS.saveData.data.ideas.detail}
              value={detail}
              onChange={setDetail}
              rows={5}
              minHeight={112}
            />
          </Field>
          <Field label="タグ">
            <input
              aria-label="タグ"
              {...FIELDS.saveData.data.ideas.tags}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="スペース区切りで複数入力可"
              className={inputCls}
            />
            {existingTags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="既存タグから選ぶ">
                {existingTags.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleTag(tag)}
                      className={
                        active
                          ? "flex min-h-[36px] items-center rounded-full bg-[var(--primary)] px-3 text-[13px] font-semibold text-white"
                          : "flex min-h-[36px] items-center rounded-full border border-[var(--border)] bg-white px-3 text-[13px]"
                      }
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
            )}
          </Field>
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <p className="text-xs tabular-nums text-[var(--dim)]">
              追加 {fmtStampFull(initial.createdAt) || "—"} ・ 更新{" "}
              {fmtStampFull(initial.updatedAt) || "—"}
            </p>
            <DeleteSection
              confirmTitle="このアイディアを削除しますか？"
              confirmBody="シートにも反映されます。"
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
