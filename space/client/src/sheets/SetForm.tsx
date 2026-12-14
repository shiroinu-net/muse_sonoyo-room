import { useState } from "react";
import type { MerchProductRow, MerchSet } from "../lib/types";
import { allocateSetPrice } from "../lib/merchSets";
import { groupVariants, splitProductName } from "../lib/merch";
import { fmtYen, uid } from "../lib/format";
import { BottomSheet, SheetBody } from "../ui/BottomSheet";
import { DeleteSection, DiscardStrip, Field, YenInput, inputCls, selectStyle } from "../ui/form";

export function SetForm({ initial, sets, products, onClose, onSave, onDelete, pending }: {
  initial: MerchSet | null;
  sets: MerchSet[];
  products: MerchProductRow[];
  onClose: () => void;
  onSave: (set: MerchSet) => void;
  onDelete?: () => void;
  pending: boolean;
}) {
  const init = {
    name: initial?.name ?? "",
    price: initial ? String(initial.price) : "",
    items: initial?.items ?? [{ productName: "", qty: 1 }],
  };
  const [name, setName] = useState(init.name);
  const [price, setPrice] = useState(init.price);
  const [items, setItems] = useState(init.items);
  const [error, setError] = useState<string | null>(null);
  const [discard, setDiscard] = useState(false);
  const dirty = JSON.stringify({ name, price, items }) !== JSON.stringify(init);
  const change = (index: number, patch: Partial<MerchSet["items"][number]>) => {
    setItems(items.map((item, i) => index === i ? { ...item, ...patch } : item));
  };
  const key = (s: string) => s.normalize("NFKC").trim();
  let allocation: ReturnType<typeof allocateSetPrice> = [];
  try {
    allocation = allocateSetPrice(items, products, Number(price));
  } catch { /* Preview only when all inputs are valid. */ }
  const singleTotal = items.reduce((n, item) => {
    const unitPrice = products.find((p) => p.name === item.productName)?.price ?? 0;
    return n + unitPrice * (Number.isFinite(item.qty) ? item.qty : 0);
  }, 0);
  const submit = () => {
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 60 || /[［］＃｜#\r\n]/.test(trimmed)) {
      return setError("セット名は60文字以内で、［ ］ ＃ # ｜を使わず入力してください");
    }
    if (sets.some((s) => s.id !== initial?.id && key(s.name) === key(trimmed)) ||
        products.some((p) => key(p.name) === key(trimmed))) {
      return setError("同じ名前のセットまたは商品があります");
    }
    if (!initial && sets.length >= 100) return setError("セットは100件までです");
    if (new Set(items.map((i) => i.productName)).size !== items.length) {
      return setError("同じ商品は数量にまとめてください");
    }
    if (!price.trim() || !allocation.length) {
      return setError("商品・数量（1〜99）・セット価格（0〜100000000の整数）を確認してください");
    }
    onSave({
      id: initial?.id ?? uid("set"),
      position: initial?.position ?? sets.length,
      name: trimmed,
      price: Number(price),
      items,
    });
  };
  const groups = groupVariants(products);
  const difference = Number(price) - singleTotal;
  return (
    <BottomSheet
      title={initial ? "セットを編集" : "セットを追加"}
      onClose={() => dirty ? setDiscard(true) : onClose()}
      onSave={submit}
    >
      {discard && <DiscardStrip onDiscard={onClose} onResume={() => setDiscard(false)} />}
      <SheetBody>
        <form className="space-y-3 px-4 py-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label="セット名">
            <input aria-label="セット名" maxLength={60} value={name}
              onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="中身">
            <div className="space-y-3">
              {items.map((item, i) => {
                const { base } = splitProductName(item.productName);
                const variants = groups.get(base) ?? [];
                return (
                  <div key={i} className="space-y-2">
                    <select
                      aria-label={`中身${i + 1}の商品`}
                      value={base} className={inputCls} style={selectStyle}
                      onChange={(e) => {
                        const options = groups.get(e.target.value) ?? [];
                        const unversioned = options.find((p) => !splitProductName(p.name).version);
                        change(i, { productName: unversioned?.name ?? options[0]?.name ?? "" });
                      }}
                    >
                      <option value="">商品を選んでください</option>
                      {item.productName && !products.some((p) => p.name === item.productName) && (
                        <option value={base}>{base}（商品が見つかりません）</option>
                      )}
                      {[...groups.keys()].map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                    {variants.some((p) => splitProductName(p.name).version) && (
                      <select aria-label={`中身${i + 1}のバージョン`} value={item.productName}
                        onChange={(e) => change(i, { productName: e.target.value })}
                        className={inputCls} style={selectStyle}>
                        {variants.map((p) => (
                          <option key={p.id} value={p.name}>{splitProductName(p.name).version || "（なし）"}</option>
                        ))}
                      </select>
                    )}
                    <div className="flex items-center gap-3">
                      <input
                        aria-label={`中身${i + 1}の数量`} type="number" min={1} max={99}
                        value={Number.isNaN(item.qty) ? "" : item.qty}
                        onChange={(e) => change(i, { qty: e.target.value === "" ? NaN : Number(e.target.value) })}
                        className={`${inputCls} min-w-0 flex-1`}
                      />
                      <button type="button" disabled={items.length === 1}
                        onClick={() => setItems(items.filter((_, j) => j !== i))}
                        className="min-h-11 px-2 text-sm text-[var(--dim)] disabled:opacity-40">削除</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Field>
          <button type="button" disabled={items.length >= 10}
            onClick={() => setItems([...items, { productName: "", qty: 1 }])}
            className="min-h-11 text-sm text-[var(--dim)] disabled:opacity-40">＋中身を追加</button>
          <Field label="セット価格">
            <YenInput ariaLabel="セット価格（円）" fieldProps={{ min: 0, max: 100000000 }}
              value={price} onChange={setPrice} />
          </Field>
          <p className="text-xs tabular-nums text-[var(--dim)]">
            単品合計 {fmtYen(singleTotal)} ・ 差額 {difference < 0 ? "−" : "+"}{fmtYen(Math.abs(difference))}
          </p>
          {allocation.length > 0 && (
            <div className="text-xs text-[var(--dim)]">
              <p>価格の割り振り</p>
              {allocation.map((r, i) => (
                <p key={i}>{r.productName.replace("｜", " ")}：{fmtYen(r.unitPrice)} ×{r.units}</p>
              ))}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        </form>
        {initial && onDelete && (
          <div className="px-4">
            <DeleteSection note="セットの定義を削除（販売履歴は残ります）"
              confirmTitle="このセットを削除しますか？" confirmBody="過去の販売履歴は残ります。"
              confirmLabel="削除する" onDelete={onDelete} pending={pending} />
          </div>
        )}
      </SheetBody>
    </BottomSheet>
  );
}
