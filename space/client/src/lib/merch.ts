// Merch helpers: product identity is name + variant everywhere
// (picker options, per-product aggregates), and set sales expand
// into per-item sale rows whose amounts sum exactly to the set
// price — that expansion is what makes the set price show up in
// the sales history and in every total computed from it.

import type { MerchProductRow, MerchSetRow } from "./types";

export function productKey(name: string, variant: string): string {
  return `${name}${variant}`;
}

/** Display label: 商品名（バリエーション）, or just the name. */
export function productLabel(name: string, variant: string): string {
  return variant ? `${name}（${variant}）` : name;
}

export function findProduct(
  products: MerchProductRow[],
  name: string,
  variant: string,
): MerchProductRow | undefined {
  return products.find((p) => p.name === name && p.variant === variant);
}

/** Sum of the items' current list prices × quantities for one set. */
export function setListTotal(
  set: Pick<MerchSetRow, "items">,
  products: MerchProductRow[],
): number {
  return set.items.reduce((sum, item) => {
    const p = findProduct(products, item.productName, item.variant);
    return sum + (p ? p.price : 0) * item.quantity;
  }, 0);
}

export interface SetSaleLine {
  productName: string;
  variant: string;
  unitPrice: number;
  quantity: number;
}

/**
 * Expand one set sale into per-item lines. The set price (× setCount)
 * is allocated across the items in proportion to their list-price
 * totals, in whole yen, with the largest-remainder method so the
 * lines' amounts sum EXACTLY to setPrice × setCount. Each line's
 * unitPrice is its allocated total ÷ its quantity (an integer
 * whenever the allocation divides evenly, which is the norm for
 * quantity-1 items). Items with no list price (unknown product)
 * get weight 0; when every weight is 0 the price splits evenly.
 */
export function expandSetSale(
  set: Pick<MerchSetRow, "items" | "price">,
  products: MerchProductRow[],
  setCount: number,
  priceOverride?: number,
): SetSaleLine[] {
  const perSetPrice = Math.max(
    0,
    Math.round(priceOverride ?? set.price),
  );
  const total = perSetPrice * setCount;
  const weights = set.items.map((item) => {
    const p = findProduct(products, item.productName, item.variant);
    return (p ? p.price : 0) * item.quantity;
  });
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const effective =
    weightSum > 0 ? weights : set.items.map((i) => i.quantity);
  const effSum = effective.reduce((a, b) => a + b, 0);

  // Largest-remainder allocation of `total` across the items.
  const raw = effective.map((w) => (effSum > 0 ? (total * w) / effSum : 0));
  const alloc = raw.map((v) => Math.floor(v));
  let rest = total - alloc.reduce((a, b) => a + b, 0);
  const byRemainder = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of byRemainder) {
    if (rest <= 0) break;
    const line = alloc[i];
    if (line !== undefined) {
      alloc[i] = line + 1;
      rest -= 1;
    }
  }

  return set.items.map((item, i) => {
    const quantity = item.quantity * setCount;
    const lineTotal = alloc[i] ?? 0;
    return {
      productName: item.productName,
      variant: item.variant,
      unitPrice: quantity > 0 ? lineTotal / quantity : 0,
      quantity,
    };
  });
}
