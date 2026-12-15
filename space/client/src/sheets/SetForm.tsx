// Set (bundle) editor sheet. A set is a named bundle of existing
// products (name + variant + quantity) sold at one set price. Set
// definitions live in the spreadsheet's セット tab, so both partners
// share them; recording a set sale expands it into per-item sale
// rows in SaleForm, so the set price lands in the sales history
// totals.

import { useState } from "react";
import { Plus, X } from "lucide-react";
import type {
  MerchProductRow,
  MerchSetItem,
  MerchSetRow,
} from "../lib/types";
import { fmtYen, uid } from "../lib/format";
import { productKey, productLabel, setListTotal } from "../lib/merch";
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

interface ItemDraft {
  key: string; // productKey(name, variant), "" when unselected
  quantity: string;
}

export function SetForm({
  initial,
  products,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: MerchSetRow | null;
  products: MerchProductRow[];
  onClose: () => void;
  onSave: (set: MerchSetRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const init = {
    name: initial?.name ?? "",
    price: initial ? String(initial.price) : "",
    items: (initial?.items ?? []).map<ItemDraft>((i) => ({
      key: productKey(i.productName, i.variant),
      quantity: String(i.quantity),
    })),
  };
  const [name, setName] = useState(init.name);
  const [price, setPrice] = useState(init.price);
  const [items, setItems] = useState<ItemDraft[]>(
    init.items.length > 0 ? init.items : [{ key: "", quantity: "1" }],
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ name, price, items }) !==
    JSON.stringify({
      name: init.name,
      price: init.price,
      items:
        init.items.length > 0 ? init.items : [{ key: "", quantity: "1" }],
    });
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };

  const resolveItem = (d: ItemDraft): MerchSetItem | null => {
    const p = products.find(
      (x) => productKey(x.name, x.variant) === d.key,
    );
    const q = Number(d.quantity);
    if (!p || !Number.isInteger(q) || q < 1) return null;
    return { productName: p.name, variant: p.variant, quantity: q };
  };
  const draftSet: Pick<MerchSetRow, "items"> = {
    items: items
      .map(resolveItem)
      .filter((i): i is MerchSetItem => i != null),
  };
  const listTotal = setListTotal(draftSet, products);
  const priceNum = Math.max(0, Math.round(Number(price) || 0));

  const submit = () => {
    if (!name.trim()) {
      setError("セット名を入力してください");
      return;
    }
    if (items.some((d) => !d.key)) {
      setError("中身の商品をすべて選んでください");
      return;
    }
    const resolved = items.map(resolveItem);
    if (resolved.some((i) => i == null)) {
      setError("個数は1以上の整数で入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("st"),
      position: initial?.position ?? 0,
      name: name.trim(),
      price: priceNum,
      items: resolved.filter((i): i is MerchSetItem => i != null),
    });
  };

  return (
    <BottomSheet
      title={initial ? "セットを編集" : "セットを追加"}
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
          <Field label="セット名">
            <input
              aria-label="セット名"
              {...FIELDS.saveMerchData.data.sets.name}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：ピアス両耳＋ステッカー"
              className={inputCls}
            />
          </Field>
          <Field label="セット価格">
            <YenInput
              ariaLabel="セット価格（円）"
              fieldProps={{ ...FIELDS.saveMerchData.data.sets.price }}
              value={price}
              onChange={setPrice}
            />
          </Field>
          {listTotal > 0 && (
            <p className="flex items-baseline justify-between text-[15px]">
              <span className="text-[13px] font-medium text-[var(--dim)]">
                中身の通常合計
              </span>
              <span className="tabular-nums">
                {fmtYen(listTotal)}
                {priceNum > 0 && priceNum < listTotal && (
                  <span className="ml-2 font-semibold text-[var(--done-ink)]">
                    {fmtYen(listTotal - priceNum)}お得
                  </span>
                )}
              </span>
            </p>
          )}
          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">中身</span>
            <div className="space-y-2">
              {items.map((d, idx) => (
                <div key={idx} className="flex w-full min-w-0 items-start gap-2">
                  <select
                    aria-label={`中身${idx + 1}の商品`}
                    value={d.key}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...d, key: e.target.value };
                      setItems(next);
                    }}
                    onFocus={scrollFieldIntoView}
                    className={`${inputCls} min-w-0 flex-1`}
                    style={selectStyle}
                  >
                    <option value="">商品を選ぶ</option>
                    {products.map((p) => (
                      <option
                        key={p.id}
                        value={productKey(p.name, p.variant)}
                      >
                        {productLabel(p.name, p.variant)}（{fmtYen(p.price)}）
                      </option>
                    ))}
                  </select>
                  {/* Width via inline style, not a w-* class: inputCls
                      carries w-full, and in the generated CSS .w-full
                      comes AFTER .w-[72px], so a width utility class
                      here silently loses and the field stretches to
                      100%, squeezing the product select and pushing
                      the remove button off-screen. */}
                  <input
                    aria-label={`中身${idx + 1}の個数`}
                    value={d.quantity}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...d, quantity: e.target.value };
                      setItems(next);
                    }}
                    onFocus={scrollFieldIntoView}
                    inputMode="numeric"
                    style={{ width: 72 }}
                    className={`${inputCls} no-spinner shrink-0 text-center`}
                  />
                  <button
                    type="button"
                    aria-label={`中身${idx + 1}を外す`}
                    disabled={items.length <= 1}
                    onClick={() =>
                      setItems(items.filter((_, i) => i !== idx))
                    }
                    className="flex h-12 w-10 shrink-0 items-center justify-center text-[var(--dim)] disabled:opacity-30"
                  >
                    <X size={18} aria-hidden />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setItems([...items, { key: "", quantity: "1" }])
              }
              className="mt-1 flex min-h-11 items-center gap-1 text-[15px] font-medium text-[var(--dim)]"
            >
              <Plus size={16} aria-hidden />
              商品を追加
            </button>
          </div>
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="セットを削除（販売履歴は残ります）"
              confirmTitle={`「${initial.name || "（無題）"}」を削除しますか？`}
              confirmBody="セットの定義だけが削除されます。記録済みの販売履歴は残ります。"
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
