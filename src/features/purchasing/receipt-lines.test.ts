import { milliQty, paisa, type PurchaseOrderDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  lineFromScan,
  receiptLineBody,
  receiptLineErrors,
  receiptLinesFromOrder,
  receiptTotal,
  type ReceiptLine,
} from "./receipt-lines";

const line = (patch: Partial<ReceiptLine> = {}): ReceiptLine => ({
  key: "k1",
  item: { variantId: "v1", sku: "P1", name: "Rice", unitCode: "pc", allowsFraction: false },
  trackExpiry: false,
  purchaseOrderItemId: null,
  openMilli: null,
  qty: milliQty(10_000),
  freeQty: milliQty(0),
  costMode: "unit",
  cost: paisa(30_000),
  vat: paisa(0),
  mrp: null,
  batchNo: "",
  expiryDate: "",
  manufactureDate: "",
  ...patch,
});

describe("receipt lines (PUR-05)", () => {
  it("totals lines, less the discount, plus charges", () => {
    const lines = [line(), line({ key: "k2", costMode: "total", cost: paisa(99_999) })];
    expect(receiptTotal(lines, paisa(10_000), paisa(500))).toEqual({
      subtotal: 399_999,
      total: 390_499,
    });
    expect(receiptTotal([line({ cost: null })], null, null).total).toBe(0);
  });

  it("checks quantity, cost, VAT and dates", () => {
    expect(
      receiptLineErrors([
        line({
          qty: null,
          cost: null,
          trackExpiry: true,
        }),
      ]),
    ).toEqual({
      "qtyMilli-k1": "Enter a quantity",
      "costPaisa-k1": "Enter the unit cost",
      "expiryDate-k1": "This product needs an expiry date",
    });
    expect(receiptLineErrors([line({ vat: paisa(300_001) })])).toEqual({
      "vatPaisa-k1": "More than the line total",
    });
    expect(
      receiptLineErrors([line({ expiryDate: "2027-01-01", manufactureDate: "2027-02-01" })]),
    ).toEqual({ "expiryDate-k1": "Before the manufacture date" });
  });

  it("sends exactly one cost and empty fields as null", () => {
    expect(receiptLineBody(line({ batchNo: " B1 ", mrp: paisa(35_000) }))).toEqual({
      variantId: "v1",
      purchaseOrderItemId: null,
      qtyMilli: 10_000,
      freeQtyMilli: 0,
      costPaisa: 30_000,
      vatPaisa: 0,
      mrpPaisa: 35_000,
      batchNo: "B1",
      expiryDate: null,
      manufactureDate: null,
    });
    expect(receiptLineBody(line({ costMode: "total", cost: paisa(5) }))).toMatchObject({
      lineTotalPaisa: 5,
    });
  });

  it("starts from what is still open on the order", () => {
    const variant = {
      id: "v1",
      sku: "P1",
      name: "Rice",
      productName: "Rice",
      unitCode: "pc",
      trackExpiry: true,
    };
    const order = {
      lines: [
        {
          id: "a",
          lineNo: 1,
          variant,
          pack: null,
          qtyMilli: 36_000,
          receivedMilli: 24_000,
          costPaisa: 30_000,
          notes: null,
        },
        {
          id: "b",
          lineNo: 2,
          variant,
          pack: null,
          qtyMilli: 5000,
          receivedMilli: 5000,
          costPaisa: 100,
          notes: null,
        },
      ],
    } as unknown as PurchaseOrderDto;
    const lines = receiptLinesFromOrder(order, () => false);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      purchaseOrderItemId: "a",
      openMilli: 12_000,
      qty: 12_000,
      cost: 30_000,
      trackExpiry: true,
    });
  });
});

describe("lineFromScan", () => {
  const pick = {
    variantId: "v1",
    productId: "p1",
    sku: "P000001",
    name: "Rice",
    variantName: "Rice",
    unitCode: "pc",
    packQtyMilli: 12_000,
  } as unknown as Parameters<typeof lineFromScan>[0];

  it("takes the batch, the dates and the count from a GS1 code", () => {
    expect(
      lineFromScan({
        ...pick,
        gs1: {
          gtin: "08901234567893",
          batch: "B42",
          expiryDate: "2027-06-30",
          bestBeforeDate: null,
          productionDate: "2026-11-01",
          serial: null,
          netWeightMilli: null,
          pricePaisa: null,
          count: 24,
        },
      }),
    ).toEqual({
      batchNo: "B42",
      expiryDate: "2027-06-30",
      manufactureDate: "2026-11-01",
      qty: 24_000,
    });
  });

  it("uses the best-before date and one pack when the code has no expiry or count", () => {
    expect(
      lineFromScan({
        ...pick,
        gs1: {
          gtin: null,
          batch: null,
          expiryDate: null,
          bestBeforeDate: "2027-01-31",
          productionDate: null,
          serial: null,
          netWeightMilli: null,
          pricePaisa: null,
          count: null,
        },
      }),
    ).toEqual({ batchNo: "", expiryDate: "2027-01-31", manufactureDate: "", qty: 12_000 });
    expect(lineFromScan(pick).qty).toBe(12_000);
  });
});
