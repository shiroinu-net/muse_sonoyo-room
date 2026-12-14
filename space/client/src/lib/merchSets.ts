import type { MerchProductRow, MerchSaleRow, MerchSet } from "./types";
import { uid } from "./format";

export const SET_MARK_RE = /^［セット：(.+?)#([0-9a-z]{4,8})］\s?/;
export function formatSetMark(name: string, groupId: string) {
  if (!name || /[［］＃｜#\r\n]/.test(name) || !/^[0-9a-z]{4,8}$/.test(groupId)) throw new Error("セットの印が不正です");
  return `［セット：${name}#${groupId}］`;
}
export function parseSetMark(notes: string) {
  const m = SET_MARK_RE.exec(notes);
  return m && !/[［］＃｜#\r\n]/.test(m[1]!) ? { setName: m[1]!, groupId: m[2]!, rest: notes.slice(m[0].length) } : null;
}
// The sale form's 商品 select encodes its options as `product:<base name>`
// or `set:<set id>`. The kind must be judged on this raw value: a product
// base name may itself start with "set:" (e.g. 商品名 `set:限定` has the
// value `product:set:限定`), so stripping the prefix first misroutes it.
export type MerchSelectValue =
  | { kind: "set"; id: string }
  | { kind: "product"; base: string }
  | { kind: "none" };
export function parseMerchSelectValue(value: string): MerchSelectValue {
  if (value.startsWith("set:")) return { kind: "set", id: value.slice("set:".length) };
  if (value.startsWith("product:")) return { kind: "product", base: value.slice("product:".length) };
  return { kind: "none" };
}
export function newGroupId(existing: readonly string[] = []): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const id = (values[0]! % 2176782336).toString(36).padStart(6, "0");
  return existing.includes(id) ? newGroupId(existing) : id;
}
export function allocateSetPrice(items: MerchSet["items"], products: readonly MerchProductRow[], setPrice: number) {
  if (!Number.isInteger(setPrice) || setPrice < 0 || setPrice > 100000000 || !items.length) throw new Error("セット価格が不正です");
  const units = items.flatMap((item) => {
    const product = products.find((p) => p.name === item.productName);
    if (!product) throw new Error(`商品が見つかりません：${item.productName}`);
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99 || !Number.isFinite(product.price) || product.price < 0) throw new Error("中身の数量・価格が不正です");
    // Imported prices may contain decimals. Convert their decimal strings
    // to a common fixed-point weight before doing exact integer division.
    return Array.from({ length: item.qty }, () => ({ productName: item.productName, price: product.price }));
  });
  const decimalParts = units.map((u) => {
    const [mantissa = "0", exponent = "0"] = String(u.price).toLowerCase().split("e");
    const [whole = "0", fraction = ""] = mantissa.split(".");
    return { digits: BigInt(whole + fraction), exponent: Number(exponent) - fraction.length };
  });
  const minExponent = Math.min(...decimalParts.map((p) => p.exponent));
  const weights = decimalParts.map((p) => p.digits * 10n ** BigInt(p.exponent - minExponent));
  let total = weights.reduce((a, b) => a + b, 0n);
  if (total === 0n) { weights.fill(1n); total = BigInt(units.length); }
  const allocated = units.map((u, i) => {
    const numerator = BigInt(setPrice) * weights[i]!;
    return { ...u, unitPrice: Number(numerator / total), remainder: numerator % total, index: i };
  });
  const missing = setPrice - allocated.reduce((s, u) => s + u.unitPrice, 0);
  const order = [...allocated].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; i < missing; i++) order[i]!.unitPrice++;
  const result: { productName: string; unitPrice: number; units: number }[] = [];
  for (const u of allocated) {
    const found = result.find((r) => r.productName === u.productName && r.unitPrice === u.unitPrice);
    if (found) found.units++; else result.push({ productName: u.productName, unitPrice: u.unitPrice, units: 1 });
  }
  return result;
}
export function buildSetSaleRows({ set, products, price, quantity, date, place, notes, groupId }: {
  set: MerchSet; products: readonly MerchProductRow[]; price: number; quantity: number; date: string; place: string; notes: string; groupId: string;
}): MerchSaleRow[] {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error("数量は1以上の整数で入力してください");
  const mark = formatSetMark(set.name, groupId);
  const rows = allocateSetPrice(set.items, products, price).map((r, i) => ({ id: uid("ms"), position: i, date, place, productName: r.productName, unitPrice: r.unitPrice, quantity: r.units * quantity, notes: mark + notes }));
  if (rows.some((r) => r.quantity > 100000 || r.notes.length > 2000)) throw new Error("数量または備考が上限を超えています");
  return rows;
}
export type SetSaleGroup = { kind: "set"; setName: string; groupId: string; rows: MerchSaleRow[]; setQuantity: number | null; amount: number };
export type SaleGroup = SetSaleGroup | { kind: "single"; rows: [MerchSaleRow]; amount: number };
export function groupSetSales(sales: readonly MerchSaleRow[]): SaleGroup[] {
  const result: SaleGroup[] = [];
  const byKey = new Map<string, SetSaleGroup>();
  for (const row of sales) {
    const mark = parseSetMark(row.notes);
    const amount = row.unitPrice * row.quantity;
    if (!mark) { result.push({ kind: "single", rows: [row], amount }); continue; }
    const key = JSON.stringify([mark.groupId, row.date, row.place, mark.setName]);
    const found = byKey.get(key);
    if (found) { found.rows.push(row); found.amount += amount; }
    else { const group: SetSaleGroup = { kind: "set", setName: mark.setName, groupId: mark.groupId, rows: [row], setQuantity: null, amount }; byKey.set(key, group); result.push(group); }
  }
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  for (const g of byKey.values()) {
    if (g.rows.every((r) => Number.isSafeInteger(r.quantity) && r.quantity > 0)) g.setQuantity = g.rows.reduce((n, r) => gcd(n, r.quantity), 0);
  }
  return result;
}
export function rescaleSetSale(rows: readonly MerchSaleRow[], oldQty: number, newQty: number): MerchSaleRow[] {
  if (!Number.isSafeInteger(oldQty) || oldQty < 1 || !Number.isSafeInteger(newQty) || newQty < 1 || rows.some((r) => r.quantity % oldQty !== 0 || r.quantity / oldQty * newQty > 100000)) throw new Error("数量を割り切れないため変更できません");
  return rows.map((r) => ({ ...r, quantity: r.quantity / oldQty * newQty }));
}

// Replace exactly the selected rows, keeping the first removed slot.
// IDs, rather than the mark alone, protect other dates/places from collisions.
export function replaceSaleRows(sales: readonly MerchSaleRow[], removedIds: readonly string[], inserted: readonly MerchSaleRow[]) {
  const ids = new Set(removedIds);
  const first = sales.findIndex((r) => ids.has(r.id));
  const next = sales.filter((r) => !ids.has(r.id));
  next.splice(first < 0 ? next.length : first, 0, ...inserted);
  return next;
}
