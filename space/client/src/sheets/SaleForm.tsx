// Sale record sheet and product sheet, ported from the previous UI.
// Picking a product fills in its current price; the price stays
// editable for one-off discounts. The amount is 単価 × 数量.
// The product sheet writes name + price only — the app never touches
// the sheet's 販売数/売上 formula columns, and deleting a product
// leaves the sales history (which references products by name)
// untouched.

import { useMemo, useState } from "react";
import type { MerchProductRow, MerchSaleRow, MerchSet } from "../lib/types";
import { fmtYen, todayLocalStr, uid } from "../lib/format";
import { groupVariants, joinProductName, productVariantKey, splitProductName } from "../lib/merch";
import { buildSetSaleRows, formatSetMark, newGroupId, parseSetMark, rescaleSetSale, type SetSaleGroup } from "../lib/merchSets";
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
  sets,
  initialGroup,
  existingGroupIds,
  products,
  placeSuggestions,
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: MerchSaleRow | null;
  sets: MerchSet[];
  initialGroup?: SetSaleGroup;
  existingGroupIds: string[];
  products: MerchProductRow[];
  placeSuggestions: string[];
  onClose: () => void;
  onSave: (sale: MerchSaleRow | { setRows: MerchSaleRow[]; groupId: string }) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const [setId, setSetId] = useState("");
  const selectedSet = sets.find((s) => s.id === setId);
  const isSet = !!selectedSet || !!initialGroup;
  const init = {
    date: initial?.date ?? todayLocalStr(),
    place: initial?.place ?? "",
    productName: initial?.productName ?? "",
    unitPrice: initialGroup ? String(initialGroup.setQuantity ? initialGroup.amount / initialGroup.setQuantity : initialGroup.amount) : initial ? String(initial.unitPrice) : "",
    quantity: initialGroup ? String(initialGroup.setQuantity ?? 1) : initial ? String(initial.quantity) : "1",
    notes: initialGroup ? parseSetMark(initialGroup.rows[0]!.notes)?.rest ?? "" : initial?.notes ?? "",
  };
  const [date, setDate] = useState(init.date);
  const [place, setPlace] = useState(init.place);
  const [productName, setProductName] = useState(init.productName);
  const [base, setBase] = useState(splitProductName(init.productName).base);
  const [unitPrice, setUnitPrice] = useState(init.unitPrice);
  const [quantity, setQuantity] = useState(init.quantity);
  const [notes, setNotes] = useState(init.notes);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty =
    JSON.stringify({ date, place, productName, unitPrice, quantity, notes, base, setId }) !==
    JSON.stringify({ ...init, base: splitProductName(init.productName).base, setId: "" });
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
    if (!isSet && !productName.trim()) {
      setError(base && hasVersions ? "バージョンを選んでください" : "商品を選んでください");
      return;
    }
    if (!quantityValid) {
      setError("数量は1以上の整数で入力してください");
      return;
    }
    if (isSet) {
      try {
        if (initialGroup) {
          const rows = initialGroup.setQuantity == null ? initialGroup.rows : rescaleSetSale(initialGroup.rows, initialGroup.setQuantity, quantityNum);
          const setRows = rows.map((r) => ({ ...r, date, place: place.trim(), notes: formatSetMark(initialGroup.setName, initialGroup.groupId) + notes.trim() }));
          if (setRows.some((r) => r.notes.length > 2000)) throw new Error("備考が長すぎます");
          onSave({ setRows, groupId: initialGroup.groupId });
        } else if (selectedSet) {
          if (!unitPrice.trim()) throw new Error("セット価格を入力してください");
          const groupId = newGroupId(existingGroupIds);
          onSave({ setRows: buildSetSaleRows({ set: selectedSet, products, price: Number(unitPrice), quantity: quantityNum, date, place: place.trim(), notes: notes.trim(), groupId }), groupId });
        }
      } catch (e) { setError(e instanceof Error ? e.message : "保存できませんでした"); }
      return;
    }
    onSave({
      id: initial?.id ?? uid("ms"),
      position: initial?.position ?? 0,
      date,
      place: place.trim(),
      productName,
      unitPrice: Math.max(0, Math.round(Number(unitPrice) || 0)),
      quantity: quantityNum,
      notes: notes.trim(),
    });
  };
  // The current name stays selectable even if the product was renamed
  // or removed from the product list after this sale was recorded.
  const productGroups = useMemo(() => {
    const options = [...products];
    if (initial && !options.some((p) => p.name === initial.productName)) {
      options.unshift({ id: "sale-original", position: -1, name: initial.productName, price: initial.unitPrice });
    }
    return groupVariants(options);
  }, [products, initial]);
  const variants = productGroups.get(base) ?? [];
  const hasVersions = variants.some((p) => splitProductName(p.name).version !== "");
  const chooseProduct = (name: string) => {
    setProductName(name);
    const product = variants.find((p) => p.name === name);
    if (product) setUnitPrice(String(product.price));
    setError(null);
  };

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
            {initialGroup ? <p className="truncate text-[15px] font-semibold">{initialGroup.setName}</p> : productGroups.size > 0 || sets.length > 0 ? (
              <select
                aria-label="商品"
                value={setId ? `set:${setId}` : base ? `product:${base}` : ""}
                onChange={(e) => {
                  const nextValue = e.target.value;
                  const nextBase = nextValue.startsWith("set:") ? nextValue : nextValue.slice("product:".length);
                  if (nextBase.startsWith("set:")) {
                    const next = sets.find((s) => s.id === nextBase.slice(4));
                    setSetId(next?.id ?? ""); setBase(""); setProductName(""); setUnitPrice(next ? String(next.price) : ""); setError(null); return;
                  }
                  setSetId("");
                  setBase(nextBase);
                  const nextVariants = productGroups.get(nextBase) ?? [];
                  const unversioned = nextVariants.find((p) => !splitProductName(p.name).version);
                  setProductName(unversioned?.name ?? "");
                  setUnitPrice(unversioned ? String(unversioned.price) : "");
                  setError(null);
                }}
                onFocus={scrollFieldIntoView}
                className={inputCls}
                style={selectStyle}
              >
                <option value="">選んでください</option>
                {[...productGroups.keys()].map((n) => (
                  <option key={n} value={`product:${n}`}>
                    {n}
                  </option>
                ))}
                <optgroup label="セット">{sets.map((s) => { const missing = s.items.some((i) => !products.some((p) => p.name === i.productName)); return <option key={s.id} value={`set:${s.id}`} disabled={missing}>{s.name}{missing ? "（商品が見つかりません）" : ""}</option>; })}</optgroup>
              </select>
            ) : (
              <input
                aria-label="商品名"
                {...FIELDS.saveMerchData.data.sales.productName}
                value={productName}
                onChange={(e) => { setProductName(e.target.value); setBase(e.target.value); }}
                onFocus={scrollFieldIntoView}
                className={inputCls}
              />
            )}
          </Field>
          {isSet && <div className="text-sm text-[var(--dim)]">{initialGroup ? [...new Set(initialGroup.rows.map((r) => r.productName))].map((name) => <p key={name}>{name.replace("｜", " ")}</p>) : selectedSet?.items.map((i) => <p key={i.productName}>{i.productName.replace("｜", " ")} ×{i.qty}</p>)}</div>}
          {!isSet && hasVersions && (
            <Field label="バージョン">
              <select
                aria-label="バージョン"
                value={productName}
                onChange={(e) => chooseProduct(e.target.value)}
                onFocus={scrollFieldIntoView}
                className={inputCls}
                style={selectStyle}
              >
                <option value="">選んでください</option>
                {variants.map((p) => (
                  <option key={p.id} value={p.name}>
                    {splitProductName(p.name).version || "（なし）"}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
          {initialGroup && <p className="text-xs text-[var(--dim)]">数量は販売行からの推定です。構成数によって実際のセット数と異なる場合があります。</p>}
          {initialGroup && initialGroup.setQuantity == null && <p className="text-sm text-[var(--dim)]">数量不明（数量は変更できません）</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label={isSet ? "セット価格" : "単価"}>
              {initialGroup ? <p className="py-3 text-base tabular-nums">{fmtYen(Number(unitPrice))}（変更不可）</p> : <YenInput
                ariaLabel={isSet ? "セット価格（円）" : "単価（円）"}
                fieldProps={{ ...FIELDS.saveMerchData.data.sales.unitPrice }}
                value={unitPrice}
                onChange={setUnitPrice}
              />}
            </Field>
            <Field label={initialGroup ? "数量（推定）" : "数量"}>
              <input
                disabled={!!initialGroup && initialGroup.setQuantity == null}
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
            <span className="font-bold tabular-nums">{fmtYen(initialGroup?.setQuantity == null && initialGroup ? initialGroup.amount : amount)}</span>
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
  products,
  sales,
  usedBySets = [],
  onClose,
  onSave,
  onDelete,
  deletePending,
}: {
  initial: MerchProductRow | null;
  products: MerchProductRow[];
  sales: MerchSaleRow[];
  usedBySets?: string[];
  onClose: () => void;
  onSave: (product: MerchProductRow, options: { renameSalesFrom?: string }) => void;
  onDelete?: () => void;
  deletePending: boolean;
}) {
  const init = {
    ...splitProductName(initial?.name ?? ""),
    price: initial ? String(initial.price) : "",
  };
  const [name, setName] = useState(init.base);
  const [version, setVersion] = useState(init.version);
  const [renameSales, setRenameSales] = useState(true);
  // A price-only edit must not normalize an imported name.
  const fullName = name === init.base && version === init.version && initial
    ? initial.name : joinProductName(name, version);
  const matchingSales = initial ? sales.filter((s) => s.productName === initial.name).length : 0;
  const nameChanged = initial != null && fullName !== initial.name;
  const [price, setPrice] = useState(init.price);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const dirty = JSON.stringify({ base: name, version, price }) !== JSON.stringify(init) || (nameChanged && (matchingSales > 0 || usedBySets.length > 0) && !renameSales);
  const requestClose = () => {
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const submit = () => {
    if (!name.trim()) {
      setError("商品名を入力してください");
      return;
    }
    if (/[｜|]/.test(name) || /[｜|]/.test(version)) {
      setError("商品名・バージョンに ｜ や | は使えません");
      return;
    }
    if (fullName.length > 200) {
      setError("商品名とバージョンは合わせて200文字以内で入力してください");
      return;
    }
    if (products.some((p) => p.id !== initial?.id && productVariantKey(p.name) === productVariantKey(fullName))) {
      setError("同じ商品名とバージョンの商品がすでにあります");
      return;
    }
    onSave({
      id: initial?.id ?? uid("mp"),
      position: initial?.position ?? 0,
      name: fullName,
      price: Math.max(0, Math.round(Number(price) || 0)),
    }, { renameSalesFrom: nameChanged && renameSales && (matchingSales > 0 || usedBySets.length > 0) ? initial.name : undefined });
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
          <Field label="バージョン" optional>
            <input
              aria-label="バージョン"
              placeholder="例：片耳"
              maxLength={200}
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              onFocus={scrollFieldIntoView}
              className={inputCls}
            />
          </Field>
          {nameChanged && (matchingSales > 0 || usedBySets.length > 0) && (
            <label className="flex min-h-11 items-center gap-2 text-[13px] text-[var(--dim)]">
              <input type="checkbox" checked={renameSales} onChange={(e) => setRenameSales(e.target.checked)} />
              販売履歴の{matchingSales}件・セット定義も新しい名前にそろえる
            </label>
          )}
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
              confirmBody={`商品リストからだけ削除されます。販売履歴は残ります。${usedBySets.length ? ` セット「${usedBySets.join("」「")}」で使われています。削除するとこのセットを販売できなくなります。` : ""}`}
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
