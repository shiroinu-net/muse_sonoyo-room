// Sale record sheet and product sheet, ported from the previous UI.
// Picking a product fills in its current price; the price stays
// editable for one-off discounts. The amount is 単価 × 数量.
// The product sheet writes name + price only — the app never touches
// the sheet's 販売数/売上 formula columns, and deleting a product
// leaves the sales history (which references products by name)
// untouched.

import { useMemo, useState } from "react";
import type { MerchProductRow, MerchSaleRow } from "../lib/types";
import { fmtYen, todayLocalStr, uid } from "../lib/format";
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
  timeColorCls,
} from "../ui/form";

export function SaleForm({
  initial,
  products,
  placeSuggestions,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: MerchSaleRow | null;
  products: MerchProductRow[];
  placeSuggestions: string[];
  onClose: () => void;
  onSave: (sale: MerchSaleRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const init = {
    date: initial?.date ?? todayLocalStr(),
    place: initial?.place ?? "",
    productName: initial?.productName ?? "",
    unitPrice: initial ? String(initial.unitPrice) : "",
    quantity: initial ? String(initial.quantity) : "1",
    notes: initial?.notes ?? "",
  };
  const [date, setDate] = useState(init.date);
  const [place, setPlace] = useState(init.place);
  const [productName, setProductName] = useState(init.productName);
  const [unitPrice, setUnitPrice] = useState(init.unitPrice);
  const [quantity, setQuantity] = useState(init.quantity);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ date, place, productName, unitPrice, quantity, notes }) !==
    JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  // Quantity is a count of items: it must be a whole number. Never
  // round it silently (1.5 must not become 2) — reject it instead.
  const quantityNum = Number(quantity);
  const quantityValid =
    quantity.trim() !== "" && Number.isInteger(quantityNum) && quantityNum >= 1;
  const amount =
    Math.max(0, Math.round(Number(unitPrice) || 0)) *
    (Number.isFinite(quantityNum) && quantityNum > 0 ? quantityNum : 0);
  const submit = () => {
    if (!date) {
      setError("日付を入力してください");
      return;
    }
    if (!productName.trim()) {
      setError("商品を選んでください");
      return;
    }
    if (!quantityValid) {
      setError("数量は1以上の整数で入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("ms"),
      position: initial?.position ?? 0,
      date,
      place: place.trim(),
      productName: productName.trim(),
      unitPrice: Math.max(0, Math.round(Number(unitPrice) || 0)),
      quantity: quantityNum,
      notes: notes.trim(),
    });
  };
  // The current name stays selectable even if the product was renamed
  // or removed from the product list after this sale was recorded.
  const productOptions = useMemo(() => {
    const names = products.map((p) => p.name);
    if (init.productName && !names.includes(init.productName)) {
      return [init.productName, ...names];
    }
    return names;
  }, [products, init.productName]);

  return (
    <BottomSheet
      title={initial ? "販売を編集" : "販売を記録"}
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
          <Field label="イベント・販売場所" optional>
            <input
              aria-label="イベント・販売場所"
              {...FIELDS.saveMerchData.data.sales.place}
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              onFocus={scrollFieldIntoView}
              list="sale-place-suggestions"
              className={inputCls}
            />
            <datalist id="sale-place-suggestions">
              {placeSuggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="商品">
            {products.length > 0 ? (
              <select
                aria-label="商品"
                value={productName}
                onChange={(e) => {
                  const name = e.target.value;
                  setProductName(name);
                  const p = products.find((x) => x.name === name);
                  if (p) setUnitPrice(String(p.price));
                }}
                onFocus={scrollFieldIntoView}
                className={inputCls}
                style={selectStyle}
              >
                <option value="">選んでください</option>
                {productOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label="商品名"
                {...FIELDS.saveMerchData.data.sales.productName}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={inputCls}
              />
            )}
          </Field>
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="単価">
              <YenInput
                ariaLabel="単価（円）"
                fieldProps={{ ...FIELDS.saveMerchData.data.sales.unitPrice }}
                value={unitPrice}
                onChange={setUnitPrice}
              />
            </Field>
            <Field label="数量">
              <input
                aria-label="数量"
                {...FIELDS.saveMerchData.data.sales.quantity}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                onFocus={scrollFieldIntoView}
                inputMode="numeric"
                className={`${inputCls} no-spinner`}
              />
            </Field>
          </div>
          <p className="flex items-baseline justify-between text-[15px]">
            <span className="text-[13px] font-medium text-[var(--dim)]">金額</span>
            <span className="font-bold tabular-nums">{fmtYen(amount)}</span>
          </p>
          <Field label="備考" optional>
            <input
              aria-label="備考"
              {...FIELDS.saveMerchData.data.sales.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="販売履歴から削除"
              confirmTitle="この販売記録を削除しますか？"
              confirmBody="販売履歴から取り除かれます（シートにも反映されます）。"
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

export function ProductForm({
  initial,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: MerchProductRow | null;
  onClose: () => void;
  onSave: (product: MerchProductRow) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const init = {
    name: initial?.name ?? "",
    price: initial ? String(initial.price) : "",
  };
  const [name, setName] = useState(init.name);
  const [price, setPrice] = useState(init.price);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty = JSON.stringify({ name, price }) !== JSON.stringify(init);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!name.trim()) {
      setError("商品名を入力してください");
      return;
    }
    onSave({
      id: initial?.id ?? uid("mp"),
      position: initial?.position ?? 0,
      name: name.trim(),
      price: Math.max(0, Math.round(Number(price) || 0)),
    });
  };

  return (
    <BottomSheet
      title={initial ? "商品を編集" : "商品を追加"}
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
          <Field label="商品名">
            <input
              aria-label="商品名"
              {...FIELDS.saveMerchData.data.products.name}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
          <Field label="価格">
            <YenInput
              ariaLabel="価格（円）"
              fieldProps={{ ...FIELDS.saveMerchData.data.products.price }}
              value={price}
              onChange={setPrice}
            />
          </Field>
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="商品リストから削除（販売履歴は残ります）"
              confirmTitle={`「${initial.name || "（無題）"}」を削除しますか？`}
              confirmBody="商品リストからだけ削除されます。販売履歴は残ります。"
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
