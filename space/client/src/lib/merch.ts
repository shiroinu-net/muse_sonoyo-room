import type { MerchProductRow, MerchSaleRow } from "./types";

export const VARIANT_SEP = "｜";

export function splitProductName(full: string): { base: string; version: string } {
  const index = full.indexOf(VARIANT_SEP);
  return index < 0
    ? { base: full.trim(), version: "" }
    : { base: full.slice(0, index).trim(), version: full.slice(index + 1).trim() };
}

export function joinProductName(base: string, version: string): string {
  return version.trim() ? `${base.trim()}${VARIANT_SEP}${version.trim()}` : base.trim();
}

// Normalized identity used ONLY for the save-time duplicate check in
// SaleForm, so a new product cannot collide with an existing one through
// width/case/separator-whitespace differences. Never use it for
// aggregation: Sheets matches the raw stored names exactly, so
// aggregateSales keys by the stored string itself.
export function productVariantKey(full: string): string {
  const { base, version } = splitProductName(full);
  return JSON.stringify([base, version].map((s) => s.normalize("NFKC").trim().toLowerCase()));
}

// Keyed by the exact stored product name, mirroring the sheet formulas'
// exact-match aggregation. Names written by the app are canonicalized by
// joinProductName, so they match as-is; hand-edited spelling variants in
// the sheet stay separate products here too, exactly as on the sheet.
export function aggregateSales(sales: readonly MerchSaleRow[]) {
  const map = new Map<string, { count: number; amount: number }>();
  for (const sale of sales) {
    const key = sale.productName;
    const current = map.get(key) ?? { count: 0, amount: 0 };
    current.count += sale.quantity;
    current.amount += sale.unitPrice * sale.quantity;
    map.set(key, current);
  }
  return map;
}

export function groupVariants(products: readonly MerchProductRow[]) {
  const groups = new Map<string, MerchProductRow[]>();
  for (const product of [...products].sort((a, b) => a.position - b.position)) {
    const { base } = splitProductName(product.name);
    const variants = groups.get(base) ?? [];
    variants.push(product);
    groups.set(base, variants);
  }
  return groups;
}

// A single dataset is passed to saveMerch, so product and histories save together.
export function renameProductSales(sales: MerchSaleRow[], oldName: string | undefined, newName: string) {
  return oldName === undefined ? sales : sales.map((sale) =>
    sale.productName === oldName ? { ...sale, productName: newName } : sale,
  );
}
