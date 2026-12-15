// Sale record sheet and product sheet.
//
// Products are identified by name + variant: picking a product in
// the sale form picks its variant too, the unit price fills in from
// the product's current price (still editable for one-off
// discounts), and per-variant sales are aggregated separately in
// the product list.
//
// The sale form also records SET sales: a 単品 / セット radio
// toggle sits right above the picker, and each select lists only
// its own kind, so neither list grows with the other (one merged
// 商品・セット select made the list too long). Picking a set shows
// its contents, the set price fills in (editable for this sale
// only), and saving expands the sale into one row per item with
// the set price allocated across them (lib/merch expandSetSale) —
// so the history, the product aggregates and the grand totals all
// reflect the set price exactly. Each expanded row's notes carry
// the set name so the history shows what was sold as a set. Set
// mode is also available when editing an existing record: saving
// then replaces that record with the expanded set rows, which is
// how an already-recorded single sale is converted into a set
// sale.
//
// The product sheet writes name + price + variant — the app never
// touches the sheet's 販売数/売上 formula columns, and deleting a
// product leaves the sales history (which references products by
// name + variant) untouched.

import { useMemo, useState } from "react";
import type {
  MerchProductRow,
  MerchSaleRow,
  MerchSetRow,
} from "../lib/types";
import { fmtYen, todayLocalStr, uid } from "../lib/format";
import {
  expandSetSale,
  findProduct,
  productKey,
  productLabel,
  setListTotal,
} from "../lib/merch";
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
  sets,
  placeSuggestions,
  onClose,
  onSave,
  onSaveSet,
  onDelete,
  deletePending,
}: {
  initial: MerchSaleRow | null;
  products: MerchProductRow[];
  sets: MerchSetRow[];
  placeSuggestions: string[];
  onClose: () => void;
  onSave: (sale: MerchSaleRow) => void;
  /**
   * Set sale: the expanded per-item rows (already priced). When
   * converting an existing record, replaceId names the record the
   * rows take the place of.
   */
  onSaveSet: (sales: MerchSaleRow[], replaceId?: string) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const init = {
    date: initial?.date ?? todayLocalStr(),
    place: initial?.place ?? "",
    productName: initial?.productName ?? "",
    variant: initial?.variant ?? "",
    unitPrice: initial ? String(initial.unitPrice) : "",
    quantity: initial ? String(initial.quantity) : "1",
    notes: initial?.notes ?? "",
  };
  const [date, setDate] = useState(init.date);
  const [place, setPlace] = useState(init.place);
  const [productName, setProductName] = useState(init.productName);
  const [variant, setVariant] = useState(init.variant);
  const [unitPrice, setUnitPrice] = useState(init.unitPrice);
  const [quantity, setQuantity] = useState(init.quantity);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  // 単品 / セット radio toggle above the picker. With no sets
  // registered yet, set mode shows a hint pointing to where sets
  // are added.
  const [mode, setMode] = useState<"product" | "set">("product");
  const [setId, setSetId] = useState("");
  const [setPrice, setSetPrice] = useState("");
  const [setCount, setSetCount] = useState("1");
  const selectedSet = sets.find((s) => s.id === setId) ?? null;
  const setList = selectedSet ? setListTotal(selectedSet, products) : 0;
  const setCountNum = Number(setCount);
  const setCountValid =
    setCount.trim() !== "" &&
    Number.isInteger(setCountNum) &&
    setCountNum >= 1;
  const setAmount =
    Math.max(0, Math.round(Number(setPrice) || 0)) *
    (setCountValid ? setCountNum : 0);

  const dirty =
    JSON.stringify({
      date,
      place,
      productName,
      variant,
      unitPrice,
      quantity,
      notes,
      mode,
      setId,
      setPrice,
      setCount,
    }) !==
    JSON.stringify({ ...init, mode: "product", setId: "", setPrice: "", setCount: "1" });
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
    if (mode === "set") {
      if (!selectedSet) {
        setError("セットを選んでください");
        return;
      }
      if (!setCountValid) {
        setError("セット数は1以上の整数で入力してください");
        return;
      }
      const price = Math.max(0, Math.round(Number(setPrice) || 0));
      const lines = expandSetSale(selectedSet, products, setCountNum, price);
      const setNote = `セット：${selectedSet.name}`;
      const rowNotes = notes.trim()
        ? `${notes.trim()}／${setNote}`
        : setNote;
      onSaveSet(
        lines.map((l) => ({
          id: uid("ms"),
          position: 0,
          date,
          place: place.trim(),
          productName: l.productName,
          variant: l.variant,
          unitPrice: l.unitPrice,
          quantity: l.quantity,
          notes: rowNotes,
        })),
        // Editing: the expanded rows replace the edited record.
        initial?.id,
      );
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
      variant: variant.trim(),
      unitPrice: Math.max(0, Math.round(Number(unitPrice) || 0)),
      quantity: quantityNum,
      notes: notes.trim(),
    });
  };
  // The current name + variant stays selectable even if the product
  // was renamed or removed from the product list after this sale
  // was recorded.
  const productOptions = useMemo(() => {
    const opts = products.map((p) => ({
      key: productKey(p.name, p.variant),
      label: productLabel(p.name, p.variant),
      name: p.name,
      variant: p.variant,
    }));
    if (
      init.productName &&
      !opts.some(
        (o) => o.name === init.productName && o.variant === init.variant,
      )
    ) {
      return [
        {
          key: productKey(init.productName, init.variant),
          label: productLabel(init.productName, init.variant),
          name: init.productName,
          variant: init.variant,
        },
        ...opts,
      ];
    }
    return opts;
  }, [products, init.productName, init.variant]);
  const selectedKey = productKey(productName, variant);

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
          <div>
            <span className="mb-1.5 block text-[13px] font-semibold">
              商品・セット
            </span>
            <div
              role="radiogroup"
              aria-label="単品かセットか"
              className="mb-2 flex gap-2"
            >
              {(
                [
                  { key: "product", label: "単品" },
                  { key: "set", label: "セット" },
                ] as const
              ).map((o) => {
                const active = mode === o.key;
                return (
                  <button
                    key={o.key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setMode(o.key)}
                    className={
                      active
                        ? "flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--primary)] bg-[var(--sheet-hero)] text-sm font-semibold text-[var(--text)]"
                        : "flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-white text-sm text-[var(--ink-2)]"
                    }
                  >
                    <span
                      aria-hidden
                      className={
                        active
                          ? "flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[var(--primary)]"
                          : "flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[var(--input-border)]"
                      }
                    >
                      {active && (
                        <span className="h-2 w-2 rounded-full bg-[var(--primary)]" />
                      )}
                    </span>
                    {o.label}
                  </button>
                );
              })}
            </div>
            {mode === "set" ? (
              sets.length > 0 ? (
                <select
                  aria-label="セット"
                  value={setId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const s = sets.find((x) => x.id === id);
                    setSetId(id);
                    if (s) setSetPrice(String(s.price));
                  }}
                  onFocus={scrollFieldIntoView}
                  className={inputCls}
                  style={selectStyle}
                >
                  <option value="">選んでください</option>
                  {sets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}（{fmtYen(s.price)}）
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs leading-relaxed text-[var(--dim)]">
                  セットはまだ登録されていません。物販画面の「セット」の＋から追加できます。
                </p>
              )
            ) : products.length > 0 ? (
              <select
                aria-label="商品"
                value={productName ? selectedKey : ""}
                onChange={(e) => {
                  const opt = productOptions.find(
                    (o) => o.key === e.target.value,
                  );
                  if (!opt) {
                    setProductName("");
                    setVariant("");
                    return;
                  }
                  setProductName(opt.name);
                  setVariant(opt.variant);
                  const p = findProduct(products, opt.name, opt.variant);
                  if (p) setUnitPrice(String(p.price));
                }}
                onFocus={scrollFieldIntoView}
                className={inputCls}
                style={selectStyle}
              >
                <option value="">選んでください</option>
                {productOptions.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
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
          </div>
          {mode === "set" ? (
            <>
              {selectedSet && (
                <div className="rounded-[10px] bg-[var(--surface-alt)] px-3 py-2.5">
                  <p className="text-[13px] font-semibold">中身</p>
                  <ul className="mt-1 space-y-0.5">
                    {selectedSet.items.map((item, i) => {
                      const p = findProduct(
                        products,
                        item.productName,
                        item.variant,
                      );
                      return (
                        <li
                          key={i}
                          className="flex items-baseline justify-between text-[13px]"
                        >
                          <span>
                            {productLabel(item.productName, item.variant)}
                            {item.quantity > 1 && ` ×${item.quantity}`}
                          </span>
                          <span className="tabular-nums text-[var(--dim)]">
                            {p ? fmtYen(p.price * item.quantity) : "—"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {setList > 0 && (
                    <p className="mt-1.5 text-right text-[13px] tabular-nums text-[var(--dim)]">
                      通常合計 {fmtYen(setList)}
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label="セット価格">
                  <YenInput
                    ariaLabel="セット価格（円）"
                    value={setPrice}
                    onChange={setSetPrice}
                  />
                </Field>
                <Field label="セット数">
                  <input
                    aria-label="セット数"
                    value={setCount}
                    onChange={(e) => setSetCount(e.target.value)}
                    onFocus={scrollFieldIntoView}
                    inputMode="numeric"
                    className={`${inputCls} no-spinner`}
                  />
                </Field>
              </div>
              <p className="flex items-baseline justify-between text-[15px]">
                <span className="text-[13px] font-medium text-[var(--dim)]">
                  金額
                </span>
                <span className="font-bold tabular-nums">
                  {fmtYen(setAmount)}
                </span>
              </p>
              <p className="text-xs leading-relaxed text-[var(--dim)]">
                {initial
                  ? "保存すると、この記録は中身ごとのセット販売に置き換わり、金額はセット価格で集計されます。"
                  : "保存すると中身ごとに分けて販売履歴へ記録され、金額はセット価格で集計されます。"}
              </p>
            </>
          ) : (
            <>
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
                <span className="text-[13px] font-medium text-[var(--dim)]">
                  金額
                </span>
                <span className="font-bold tabular-nums">{fmtYen(amount)}</span>
              </p>
            </>
          )}
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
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
    variant: initial?.variant ?? "",
    price: initial ? String(initial.price) : "",
  };
  const [name, setName] = useState(init.name);
  const [variant, setVariant] = useState(init.variant);
  const [price, setPrice] = useState(init.price);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ name, variant, price }) !== JSON.stringify(init);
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
      variant: variant.trim(),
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
          <Field label="バリエーション" optional>
            <input
              aria-label="バリエーション"
              {...FIELDS.saveMerchData.data.products.variant}
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="例：両耳／片耳、色、サイズなど"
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
          <p className="text-xs leading-relaxed text-[var(--dim)]">
            バリエーションごとに価格・販売数・売上を分けて管理します。同じ商品名でバリエーションを変えて追加してください。
          </p>
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection
              note="商品リストから削除（販売履歴は残ります）"
              confirmTitle={`「${productLabel(initial.name, initial.variant) || "（無題）"}」を削除しますか？`}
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
