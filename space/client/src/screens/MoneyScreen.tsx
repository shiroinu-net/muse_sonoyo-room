// 物販・ギャラ screen: a Segmented switch between the sales side
// （総売上 hero number, product list with per-product aggregates, and
// the sales history grouped by date + place) and the fee side
// (recorded events only, no totals — the mock shows none). Totals
// are computed from the sales history here in the app; the sheet's
// own formula columns are never read or written. The merch sync row
// stays hidden while everything is synced and appears only when
// there is something to act on.

import { useMemo } from "react";
import { Check, ChevronRight, Plus, RefreshCw } from "lucide-react";
import type {
  EventRow,
  MerchDataset,
  MerchProductRow,
  MerchSaleRow,
  MerchSetRow,
  MerchState,
  MoneySection,
} from "../lib/types";
import { fmtMD, fmtYen } from "../lib/format";
import { productKey, productLabel, setListTotal } from "../lib/merch";
import { Segmented } from "../ui/Segmented";
import { Fab } from "../ui/Fab";
import { RoundIconButton } from "../ui/RoundIconButton";
import { FIXTURE_MODE } from "../fixture";

export function MoneyScreen({
  section,
  onSectionChange,
  merch,
  events,
  onNewSale,
  onEditSale,
  onNewProduct,
  onEditProduct,
  onNewSet,
  onEditSet,
  onEditFee,
  onAddFee,
  onPull,
  onPushRetry,
  pullPending,
}: {
  section: MoneySection;
  onSectionChange: (s: MoneySection) => void;
  merch: MerchState | undefined;
  events: EventRow[];
  onNewSale: () => void;
  onEditSale: (sale: MerchSaleRow) => void;
  onNewProduct: () => void;
  onEditProduct: (product: MerchProductRow) => void;
  onNewSet: () => void;
  onEditSet: (set: MerchSetRow) => void;
  onEditFee: (event: EventRow) => void;
  onAddFee: () => void;
  onPull: () => void;
  onPushRetry: () => void;
  pullPending: boolean;
}) {
  return (
    <div className="pt-4">
      <Segmented
        label="物販・ギャラ切替"
        className="w-full"
        options={[
          { key: "sales", label: "物販" },
          { key: "fees", label: "ギャラ" },
        ]}
        value={section}
        onChange={onSectionChange}
      />
      {section === "sales" ? (
        <SalesSection
          merch={merch}
          onNewSale={onNewSale}
          onEditSale={onEditSale}
          onNewProduct={onNewProduct}
          onEditProduct={onEditProduct}
          onNewSet={onNewSet}
          onEditSet={onEditSet}
          onPull={onPull}
          onPushRetry={onPushRetry}
          pullPending={pullPending}
        />
      ) : (
        <FeesSection events={events} onEditFee={onEditFee} onAddFee={onAddFee} />
      )}
    </div>
  );
}

function SalesSection({
  merch,
  onNewSale,
  onEditSale,
  onNewProduct,
  onEditProduct,
  onNewSet,
  onEditSet,
  onPull,
  onPushRetry,
  pullPending,
}: {
  merch: MerchState | undefined;
  onNewSale: () => void;
  onEditSale: (sale: MerchSaleRow) => void;
  onNewProduct: () => void;
  onEditProduct: (product: MerchProductRow) => void;
  onNewSet: () => void;
  onEditSet: (set: MerchSetRow) => void;
  onPull: () => void;
  onPushRetry: () => void;
  pullPending: boolean;
}) {
  const data: MerchDataset | null = merch?.data ?? null;
  const products = useMemo(
    () =>
      [...(data?.products ?? [])].sort((a, b) => a.position - b.position),
    [data?.products],
  );
  const sets = useMemo(
    () => [...(data?.sets ?? [])].sort((a, b) => a.position - b.position),
    [data?.sets],
  );
  // Aggregates are per product AND variant (name + variant key):
  // バリエーション別に販売数・売上を分けて集計する。
  const aggregateByKey = useMemo(() => {
    const map = new Map<string, { count: number; amount: number }>();
    for (const s of data?.sales ?? []) {
      const key = productKey(s.productName, s.variant);
      const cur = map.get(key) ?? { count: 0, amount: 0 };
      cur.count += s.quantity;
      cur.amount += s.unitPrice * s.quantity;
      map.set(key, cur);
    }
    return map;
  }, [data?.sales]);
  const totalAmount = (data?.sales ?? []).reduce(
    (s, r) => s + r.unitPrice * r.quantity,
    0,
  );
  const totalQuantity = (data?.sales ?? []).reduce((s, r) => s + r.quantity, 0);

  // Sales history grouped by date + place, newest date first.
  const groups = useMemo(() => {
    const sorted = [...(data?.sales ?? [])].sort((a, b) =>
      a.date === b.date
        ? b.position - a.position
        : a.date < b.date
          ? 1
          : -1,
    );
    // Group by date + place with a Map: merging only *consecutive*
    // rows would split one date+place into two groups (with duplicate
    // React keys) whenever another place interleaves in sort order.
    const byKey = new Map<
      string,
      { key: string; date: string; place: string; total: number; items: MerchSaleRow[] }
    >();
    for (const s of sorted) {
      const key = `${s.date}\u0001${s.place}`;
      const g = byKey.get(key);
      if (g) {
        g.items.push(s);
        g.total += s.unitPrice * s.quantity;
      } else {
        byKey.set(key, {
          key,
          date: s.date,
          place: s.place,
          total: s.unitPrice * s.quantity,
          items: [s],
        });
      }
    }
    return [...byKey.values()];
  }, [data?.sales]);

  const busy = merch?.syncStatus === "pulling" || merch?.syncStatus === "pushing";
  const syncActive = merch?.linked && (merch.pushPending || merch.syncStatus !== "idle");

  return (
    <div>
      {syncActive && merch && (
        <div className="mt-3">
          <div className="flex items-center">
            <span className="text-[13px] text-[var(--dim)]">
              物販シート：
              {merch.syncStatus === "error"
                ? "同期エラー"
                : merch.syncStatus === "pulling"
                  ? "読み込み中…"
                  : merch.syncStatus === "pushing"
                    ? "保存中…"
                    : merch.syncStatus === "setting_up"
                      ? "準備中…"
                      : "未送信があります"}
            </span>
            <div className="ml-auto flex items-center">
              {merch.pushPending && merch.syncStatus !== "pushing" && (
                <button
                  type="button"
                  aria-label="物販シートへ再送信"
                  onClick={onPushRetry}
                  className="flex h-11 items-center px-2 text-[13px] font-medium"
                >
                  再送信
                </button>
              )}
              <button
                type="button"
                aria-label="物販シートから読み込む"
                disabled={busy || pullPending || FIXTURE_MODE}
                onClick={onPull}
                className="flex h-11 w-11 items-center justify-center text-[var(--dim)] disabled:opacity-40"
              >
                <RefreshCw size={18} aria-hidden />
              </button>
            </div>
          </div>
          {merch.syncStatus === "error" && merch.syncMessage && (
            <p className="mt-1 text-[13px] text-[var(--danger)]">
              {merch.syncMessage}
            </p>
          )}
        </div>
      )}

      {!merch ? (
        <p className="py-16 text-center text-sm text-[var(--dim)]">読み込み中…</p>
      ) : merch.linked && data == null ? (
        <p className="py-16 text-center text-sm text-[var(--dim)]">
          物販シートから読み込んでいます…
        </p>
      ) : (
        <>
          <p className="mt-5 text-[34px] font-bold leading-none tabular-nums">
            {fmtYen(totalAmount)}
          </p>
          <p className="mt-2 text-[13px] tabular-nums text-[var(--dim)]">
            総売上 ・ {totalQuantity}個販売
          </p>

          <div className="mt-6 flex items-center gap-2">
            <h2 className="text-[13px] font-semibold text-[var(--ink-2)]">商品</h2>
            <span className="text-xs tabular-nums text-[var(--dim)]">
              {products.length}種類
            </span>
            {/* fig's ruling (Issue #4): product add lives in the round
                + beside the 商品 heading (36px face / 44px target),
                not in a text row at the card's end. */}
            <span className="ml-auto flex">
              <RoundIconButton
                label="商品を追加"
                disabled={FIXTURE_MODE}
                onClick={onNewProduct}
              >
                <Plus size={18} aria-hidden />
              </RoundIconButton>
            </span>
          </div>
          <div className="mt-2 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            <ul>
              {products.map((p) => {
                const agg = aggregateByKey.get(
                  productKey(p.name, p.variant),
                );
                return (
                  <li
                    key={p.id}
                    className="border-b border-[var(--border)] last:border-b-0"
                  >
                    <button
                      type="button"
                      aria-label={`${productLabel(p.name, p.variant)}を編集`}
                      disabled={FIXTURE_MODE}
                      onClick={() => onEditProduct(p)}
                      className="list-row -mx-4 flex min-h-[52px] w-[calc(100%+2rem)] items-center gap-2 px-4 py-2 text-left disabled:opacity-100"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">
                          {p.name || "（無題）"}
                          {p.variant && (
                            <span className="font-normal text-[var(--dim)]">
                              （{p.variant}）
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-[var(--dim)]">
                          {agg?.count ?? 0}個
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-semibold tabular-nums">
                          {fmtYen(p.price)}
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-[var(--dim)]">
                          売上 {fmtYen(agg?.amount ?? 0)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="mt-6 flex items-center gap-2">
            <h2 className="text-[13px] font-semibold text-[var(--ink-2)]">
              セット
            </h2>
            <span className="text-xs tabular-nums text-[var(--dim)]">
              {sets.length}種類
            </span>
            <span className="ml-auto flex">
              <RoundIconButton
                label="セットを追加"
                disabled={FIXTURE_MODE}
                onClick={onNewSet}
              >
                <Plus size={18} aria-hidden />
              </RoundIconButton>
            </span>
          </div>
          {sets.length === 0 ? (
            <p className="mt-2 text-[13px] text-[var(--dim)]">
              セットはまだありません。右の＋から、組み合わせとセット価格を設定できます
            </p>
          ) : (
            <div className="mt-2 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
              <ul>
                {sets.map((s) => {
                  const listTotal = setListTotal(s, products);
                  return (
                    <li
                      key={s.id}
                      className="border-b border-[var(--border)] last:border-b-0"
                    >
                      <button
                        type="button"
                        aria-label={`${s.name}を編集`}
                        disabled={FIXTURE_MODE}
                        onClick={() => onEditSet(s)}
                        className="list-row -mx-4 flex min-h-[52px] w-[calc(100%+2rem)] items-center gap-2 px-4 py-2 text-left disabled:opacity-100"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold">
                            {s.name || "（無題）"}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-[var(--dim)]">
                            {s.items
                              .map(
                                (i) =>
                                  productLabel(i.productName, i.variant) +
                                  (i.quantity > 1 ? ` ×${i.quantity}` : ""),
                              )
                              .join(" ＋ ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[15px] font-semibold tabular-nums">
                            {fmtYen(s.price)}
                          </span>
                          {listTotal > s.price && (
                            <span className="block text-xs font-semibold tabular-nums text-[var(--done-ink)]">
                              {fmtYen(listTotal - s.price)}お得
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-6 flex items-baseline gap-2">
            <h2 className="text-[13px] font-semibold text-[var(--ink-2)]">
              販売履歴
            </h2>
            <span className="text-xs tabular-nums text-[var(--dim)]">
              {(data?.sales ?? []).length}件
            </span>
          </div>
          {groups.length === 0 ? (
            <div className="mt-2 rounded-[14px] bg-[var(--gap)] p-4">
              <p className="text-sm font-semibold">まだ販売履歴がありません</p>
              <p className="mt-1 text-xs text-[var(--dim)]">
                右下の＋から記録できます
              </p>
            </div>
          ) : (
            <div className="mt-2 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
              {groups.map((g, gi) => (
                <div
                  key={g.key}
                  className={gi > 0 ? "border-t border-[var(--border)]" : ""}
                >
                  <div className="flex gap-3 pt-3">
                    <span className="w-10 shrink-0 text-[13px] font-semibold tabular-nums">
                      {fmtMD(g.date)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-[var(--dim)]">
                      {g.place}
                    </span>
                    <span className="shrink-0 text-[13px] tabular-nums text-[var(--dim)]">
                      計 {fmtYen(g.total)}
                    </span>
                  </div>
                  <ul className="pb-2 pl-[52px]">
                    {g.items.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          aria-label={`${productLabel(s.productName, s.variant)}の販売を編集`}
                          disabled={FIXTURE_MODE}
                          onClick={() => onEditSale(s)}
                          className="list-row -ml-[68px] flex min-h-[36px] w-[calc(100%+84px)] items-center gap-2 py-1 pl-[68px] pr-4 text-left disabled:opacity-100"
                        >
                          <span className="min-w-0 flex-1 truncate text-[13px]">
                            {s.productName
                              ? productLabel(s.productName, s.variant)
                              : "（商品名なし）"}
                            {s.quantity > 1 && ` ×${s.quantity}`}
                            {s.notes && (
                              <span className="text-[var(--dim)]">
                                （{s.notes}）
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-[13px] tabular-nums">
                            {fmtYen(s.unitPrice * s.quantity)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <Fab label="販売を記録" onClick={onNewSale} />
    </div>
  );
}

function FeesSection({
  events,
  onEditFee,
  onAddFee,
}: {
  events: EventRow[];
  onEditFee: (event: EventRow) => void;
  onAddFee: () => void;
}) {
  const recorded = useMemo(
    () =>
      events
        .filter((e) => e.feeRecorded)
        .sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : -1)),
    [events],
  );
  const hasUnrecorded = events.some((e) => !e.feeRecorded);

  return (
    <div>
      {recorded.length === 0 ? (
        <div className="mt-4 rounded-[14px] bg-[var(--gap)] p-4">
          <p className="text-sm font-semibold">まだギャラの記録がありません</p>
          {hasUnrecorded && (
            <p className="mt-1 text-xs text-[var(--dim)]">
              右下の＋から記録できます
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-[14px] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          <ul>
            {recorded.map((ev) => (
              <li
                key={ev.id}
                className="border-b border-[var(--border)] last:border-b-0"
              >
                <button
                  type="button"
                  aria-label={`${ev.title || "（無題）"}のギャラを編集`}
                  onClick={() => onEditFee(ev)}
                  className="list-row -mx-4 flex min-h-[60px] w-[calc(100%+2rem)] items-center gap-3 px-4 py-2 text-left"
                >
                  <span className="w-10 shrink-0 text-[13px] font-semibold tabular-nums">
                    {fmtMD(ev.date)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">
                      {ev.title || "（無題）"}
                    </span>
                    {ev.feeStatus === "受領済" ? (
                      <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-[var(--done-ink)]">
                        <Check size={12} aria-hidden />
                        受領済
                      </span>
                    ) : (
                      <span className="mt-0.5 block text-xs text-[var(--dim)]">
                        {ev.feeStatus || "未定"}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">
                    {ev.feeAmount > 0 ? fmtYen(ev.feeAmount) : "—"}
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden
                    className="shrink-0 text-[var(--dim)]"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Fab label="ギャラを記録" onClick={onAddFee} />
    </div>
  );
}
