import { describe, expect, test } from "bun:test";
import { buildFixtureMerchDataset } from "../fixture";
import { aggregateSales, groupVariants, joinProductName, productVariantKey, renameProductSales, splitProductName } from "./merch";

describe("merch variants", () => {
  test("names round-trip; legacy suffix stays unversioned", () => {
    for (const full of ["ステッカー", "シンバルピアス｜片耳", "シンバルピアス 片耳"]) {
      const { base, version } = splitProductName(full);
      expect(joinProductName(base, version)).toBe(full);
    }
    expect(splitProductName("シンバルピアス 片耳").version).toBe("");
    expect(splitProductName("シンバルピアス ｜ 片耳")).toEqual({ base: "シンバルピアス", version: "片耳" });
    expect(splitProductName("商品｜版｜補足")).toEqual({ base: "商品", version: "版｜補足" });
    expect(joinProductName(" 商品 ", " ")).toBe("商品");
  });
  test("duplicate-check identity absorbs separator whitespace, width and case, keeping legacy distinct", () => {
    expect(productVariantKey("シンバルピアス ｜ 片耳")).toBe(productVariantKey("シンバルピアス｜片耳"));
    expect(productVariantKey(" ＡＢＣ ｜ Ｖ１ ")).toBe(productVariantKey("abc｜v1"));
    expect(productVariantKey("シンバルピアス 片耳")).not.toBe(productVariantKey("シンバルピアス｜片耳"));
  });
  test("fixture totals 15,800 yen / 11 with separate variant and legacy buckets", () => {
    const { products, sales } = buildFixtureMerchDataset();
    const totals = aggregateSales(sales);
    expect([...totals.values()].reduce((sum, item) => sum + item.amount, 0)).toBe(15800);
    expect([...totals.values()].reduce((sum, item) => sum + item.count, 0)).toBe(11);
    expect(totals.get("シンバルピアス｜片耳")).toEqual({ count: 1, amount: 3000 });
    expect(totals.get("シンバルピアス 片耳")).toEqual({ count: 1, amount: 2000 });
    const spaced = { ...sales[0]!, productName: "シンバルピアス ｜ 片耳", quantity: 2, unitPrice: 3000 };
    const withSpaced = aggregateSales([...sales, spaced]);
    expect(withSpaced.get("シンバルピアス｜片耳")).toEqual({ count: 1, amount: 3000 });
    expect(withSpaced.get("シンバルピアス ｜ 片耳")).toEqual({ count: 2, amount: 6000 });
    expect(groupVariants([...products].reverse()).get("シンバルピアス")?.map((p) => p.name)).toEqual(["シンバルピアス｜片耳", "シンバルピアス｜両耳"]);
    expect(products.every((p) => sales.filter((s) => s.productName === p.name).reduce((n, s) => n + s.quantity, 0) === totals.get(p.name)?.count)).toBe(true);
  });
  test("spelling variants are not merged: aggregation matches the sheet's exact-match", () => {
    const { sales } = buildFixtureMerchDataset();
    const row = sales[0]!;
    const variants = aggregateSales([
      { ...row, productName: "ＡＢＣ", quantity: 1, unitPrice: 100 },
      { ...row, productName: "ABC", quantity: 2, unitPrice: 100 },
      { ...row, productName: "abc", quantity: 3, unitPrice: 100 },
    ]);
    expect(variants.size).toBe(3);
    expect(variants.get("ＡＢＣ")).toEqual({ count: 1, amount: 100 });
    expect(variants.get("ABC")).toEqual({ count: 2, amount: 200 });
    expect(variants.get("abc")).toEqual({ count: 3, amount: 300 });
  });
  test("rename updates exact names only, immutable input and opt-out intact", () => {
    const { sales } = buildFixtureMerchDataset();
    const oldName = "シンバルピアス 片耳";
    const renamed = renameProductSales(sales, oldName, "シンバルピアス｜旧版");
    expect(renamed.filter((s) => s.productName === "シンバルピアス｜旧版")).toHaveLength(1);
    expect(renamed.find((s) => s.productName === "シンバルピアス｜片耳")).toBe(sales.find((s) => s.productName === "シンバルピアス｜片耳"));
    expect(sales.some((s) => s.productName === oldName)).toBe(true);
    expect(renameProductSales(sales, undefined, "無視")).toBe(sales);
  });
});
