import { describe, expect, test } from "bun:test";
import { buildFixtureMerchDataset, FIXTURE_SETS } from "../fixture";
import { allocateSetPrice, buildSetSaleRows, formatSetMark, groupSetSales, parseMerchSelectValue, parseSetMark, rescaleSetSale } from "./merchSets";
const { products, sales } = buildFixtureMerchDataset();
const amount = (rows: ReturnType<typeof allocateSetPrice>) => rows.reduce((n, r) => n + r.unitPrice * r.units, 0);
describe("merch select values", () => {
  test("kind is judged on the raw prefixed value", () => {
    expect(parseMerchSelectValue("set:abc123")).toEqual({ kind: "set", id: "abc123" });
    expect(parseMerchSelectValue("product:ステッカー")).toEqual({ kind: "product", base: "ステッカー" });
    expect(parseMerchSelectValue("")).toEqual({ kind: "none" });
  });
  test("a product name starting with set: stays a product", () => {
    expect(parseMerchSelectValue("product:set:限定")).toEqual({ kind: "product", base: "set:限定" });
    expect(parseMerchSelectValue("product:product:限定")).toEqual({ kind: "product", base: "product:限定" });
  });
});
describe("set prices", () => {
  test("largest remainder allocation totals exactly, deterministically and with integer prices", () => {
    const input = FIXTURE_SETS[0]!.items;
    const allocation = allocateSetPrice(input, products, 5000);
    expect(allocation.find((r) => r.productName === "ステッカー")?.unitPrice).toBe(283);
    expect(allocation.find((r) => r.productName === "シンバルピアス｜両耳")?.unitPrice).toBe(4717);
    for (const price of [0, 1, 5000, 100000000]) {
      const result = allocateSetPrice(input, products, price);
      expect(amount(result)).toBe(price);
      expect(result.every((r) => Number.isInteger(r.unitPrice) && r.unitPrice >= 0)).toBe(true);
      expect(result).toEqual(allocateSetPrice(input, products, price));
    }
  });
  test("zero weights distribute evenly, and multiple units can have different prices", () => {
    const items = [{ productName: "ステッカー", qty: 3 }];
    const zeros = products.map((p) => ({ ...p, price: 0 }));
    expect(allocateSetPrice(items, zeros, 800)).toEqual([{ productName: "ステッカー", unitPrice: 267, units: 2 }, { productName: "ステッカー", unitPrice: 266, units: 1 }]);
    expect(amount(allocateSetPrice(items, products, 800))).toBe(800);
  });
  test("imported decimal and exponent prices retain their ratios", () => {
    const tiny = [{ ...products[0]!, price: 1e-7 }, { ...products[1]!, price: 2e-7 }];
    expect(allocateSetPrice(tiny.map((p) => ({ productName: p.name, qty: 1 })), tiny, 300).map((r) => r.unitPrice)).toEqual([100, 200]);
    expect(amount(allocateSetPrice(FIXTURE_SETS[0]!.items, products.map((p) => ({ ...p, price: p.price / 10 })), 5000))).toBe(5000);
  });
  test("invalid/missing products, fractional quantities and negative prices are rejected", () => {
    expect(() => allocateSetPrice([{ productName: "missing", qty: 1 }], products, 1)).toThrow();
    expect(() => allocateSetPrice([{ productName: "ステッカー", qty: 1.5 }], products, 1)).toThrow();
    expect(() => allocateSetPrice(FIXTURE_SETS[0]!.items, products, -1)).toThrow();
  });
});
test("set mark round trip and malformed/non-leading marks remain single rows", () => {
  expect(parseSetMark(formatSetMark("セット", "abc123") + "備考")).toEqual({ setName: "セット", groupId: "abc123", rest: "備考" });
  for (const notes of ["備考", "前置き［セット：セット#abc123］", "［セット：セット#???］", "［セット：セット#abc123"]) {
    expect(parseSetMark(notes)).toBeNull();
    expect(groupSetSales([{ ...sales[0]!, notes }])[0]!.kind).toBe("single");
  }
});
test("mixed rows and repeated set sales have distinct groups, including date/place/name collisions", () => {
  const grouped = groupSetSales(sales);
  expect(grouped).toHaveLength(7);
  const set = grouped.find((g) => g.kind === "set");
  expect(set?.kind === "set" && set.setQuantity).toBe(1);
  expect(set?.amount).toBe(5000);
  const rows = sales.filter((r) => parseSetMark(r.notes));
  const repeated = rows.map((r) => ({ ...r, notes: r.notes.replace("fx0001", "fx0002") }));
  expect(groupSetSales([...rows, ...repeated])).toHaveLength(2);
  expect(groupSetSales([...rows, ...rows.map((r) => ({ ...r, place: "別会場" }))])).toHaveLength(2);
  expect(groupSetSales([{ ...rows[0]!, quantity: 0 }])[0]).toMatchObject({ setQuantity: null });
});
test("rescale preserves prices and rows, rejects non-divisible quantities", () => {
  expect(() => rescaleSetSale([sales[0]!], 2, 3)).toThrow();
  expect(rescaleSetSale([sales[0]!], 1, 3)[0]).toEqual({ ...sales[0]!, quantity: 3 });
  const rows = buildSetSaleRows({ set: FIXTURE_SETS[1]!, products, price: 800, quantity: 2, date: "2026-12-14", place: "", notes: "割引", groupId: "abc123" });
  expect(rows.reduce((n, r) => n + r.unitPrice * r.quantity, 0)).toBe(1600);
  expect(rows.reduce((n, r) => n + r.quantity, 0)).toBe(6);
  expect(() => rescaleSetSale(rows, 2, 100001)).toThrow();
});
test("fixture totals 20800 yen and 13 physical items", () => {
  expect(sales.reduce((n, r) => n + r.unitPrice * r.quantity, 0)).toBe(20800);
  expect(sales.reduce((n, r) => n + r.quantity, 0)).toBe(13);
});

test("row replacement appends, replaces a single sale, and keeps noncontiguous groups at their first slot", async () => {
  const { replaceSaleRows } = await import("./merchSets");
  const rows = [0, 1, 2, 3].map((i) => ({ ...sales[0]!, id: `row-${i}`, position: i }));
  const inserted = { ...rows[0]!, id: "inserted" };
  expect(replaceSaleRows(rows, [], [inserted]).map((r) => r.id)).toEqual(["row-0", "row-1", "row-2", "row-3", "inserted"]);
  expect(replaceSaleRows(rows, ["row-1"], [inserted]).map((r) => r.id)).toEqual(["row-0", "inserted", "row-2", "row-3"]);
  expect(replaceSaleRows(rows, ["row-1", "row-3"], [inserted]).map((r) => r.id)).toEqual(["row-0", "inserted", "row-2"]);
  const sameMark = formatSetMark("セット", "abc123");
  const collision = rows.map((r, i) => ({ ...r, notes: sameMark, place: i % 2 ? "A" : "B" }));
  const selected = groupSetSales(collision).find((g) => g.rows[0]!.place === "A")!;
  expect(replaceSaleRows(collision, selected.rows.map((r) => r.id), []).map((r) => r.id)).toEqual(["row-0", "row-2"]);
  expect(rows).toHaveLength(4);
});
