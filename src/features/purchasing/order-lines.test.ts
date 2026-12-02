import {
  milliQty,
  paisa,
  type PurchaseOrderLineDto,
  type SupplierCostDto,
} from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  baseQtyOf,
  lineTotalOf,
  orderLineBody,
  orderLineErrors,
  orderLineOf,
  orderTotal,
  startingCost,
  type OrderLine,
} from "./order-lines";

const carton = { id: "pack-ctn", unitCode: "ctn", factorMilli: 12_000 };
const item = { variantId: "v1", sku: "P1", name: "Rice", unitCode: "pc", allowsFraction: false };
const line = (patch: Partial<OrderLine> = {}): OrderLine => ({
  key: "v1",
  item,
  packId: null,
  qty: milliQty(5000),
  costMode: "unit",
  cost: paisa(30_000),
  notes: "",
  ...patch,
});

describe("order lines (PUR-03)", () => {
  it("turns packs into base units", () => {
    expect(baseQtyOf(line({ packId: carton.id, qty: milliQty(3000) }), [carton])).toBe(36_000);
    expect(baseQtyOf(line(), [carton])).toBe(5000);
    expect(baseQtyOf(line({ qty: null }), [carton])).toBeNull();
    // An unknown pack (packs still loading) gives no quantity rather than a wrong one.
    expect(baseQtyOf(line({ packId: carton.id }), [])).toBeNull();
  });

  it("totals a unit cost or keeps a typed line total", () => {
    expect(lineTotalOf(line(), milliQty(5000))).toBe(150_000);
    expect(lineTotalOf(line({ costMode: "total", cost: paisa(149_999) }), milliQty(5000))).toBe(
      149_999,
    );
    expect(lineTotalOf(line({ cost: null }), milliQty(5000))).toBeNull();
    expect(orderTotal([paisa(150_000), null, paisa(1)])).toBe(150_001);
  });

  it("flags missing quantities and costs", () => {
    expect(orderLineErrors([line({ qty: null, cost: null })])).toEqual({
      "qty-v1": "Enter a quantity",
      "cost-v1": "Enter the unit cost",
    });
    expect(orderLineErrors([line({ costMode: "total", cost: null })])).toEqual({
      "cost-v1": "Enter the line total",
    });
    expect(orderLineErrors([line()])).toEqual({});
  });

  it("builds the request body with exactly one cost", () => {
    expect(
      orderLineBody(line({ packId: carton.id, qty: milliQty(2000), notes: " x " }), [carton]),
    ).toEqual({
      variantId: "v1",
      qtyMilli: 24_000,
      packId: carton.id,
      notes: "x",
      costPaisa: 30_000,
    });
    expect(orderLineBody(line({ costMode: "total", cost: paisa(99) }), [])).toEqual({
      variantId: "v1",
      qtyMilli: 5000,
      packId: null,
      notes: null,
      lineTotalPaisa: 99,
    });
  });

  it("restores a saved line in its pack, and a typed total as a total", () => {
    const saved: PurchaseOrderLineDto = {
      id: "l1",
      lineNo: 1,
      variant: {
        id: "v1",
        sku: "P1",
        name: "Rice",
        productName: "Rice",
        unitCode: "pc",
        trackExpiry: false,
      },
      pack: { id: carton.id, unitCode: "ctn", factorMilli: 12_000 },
      qtyMilli: 36_000,
      receivedMilli: 0,
      costPaisa: 30_000,
      lineTotalPaisa: 1_080_000,
      notes: null,
    };
    const allowsFraction = () => false;
    expect(orderLineOf(saved, allowsFraction)).toMatchObject({
      packId: carton.id,
      qty: 3000,
      costMode: "unit",
      cost: 30_000,
    });
    // 30 pcs is not a whole number of cartons: back in pieces.
    expect(
      orderLineOf({ ...saved, qtyMilli: 30_000, lineTotalPaisa: 900_000 }, allowsFraction),
    ).toMatchObject({ packId: null, qty: 30_000 });
    // A total that is not cost × quantity was typed from the bill.
    expect(
      orderLineOf({ ...saved, costPaisa: 29_999, lineTotalPaisa: 1_079_950 }, allowsFraction),
    ).toMatchObject({ costMode: "total", cost: 1_079_950 });
  });
});

describe("startingCost (SRM-11)", () => {
  const expected = (costPaisa: number, source: SupplierCostDto["source"]): SupplierCostDto => ({
    variant: {
      id: "v",
      sku: "P1",
      name: "Soap",
      productName: "Soap",
      unitCode: "pc",
      trackExpiry: false,
    },
    costPaisa,
    source,
    priceListId: source === "price_list" ? "l" : null,
    effectiveFrom: source === "price_list" ? "2026-12-01" : null,
  });

  it("starts from the supplier's expected cost before the product list's last cost", () => {
    expect(startingCost(expected(4_400, "price_list"), 4_000)).toBe(4_400);
    expect(startingCost(expected(4_100, "last_cost"), 4_000)).toBe(4_100);
  });

  it("falls back to the last cost, then to nothing", () => {
    expect(startingCost(undefined, 4_000)).toBe(4_000);
    expect(startingCost(undefined, null)).toBeNull();
    expect(startingCost(undefined, undefined)).toBeNull();
  });
});
