import type { CreateSaleBody, PricedLine, PricingResult } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { PosDataError } from "./data-source";
import {
  isUnreachable,
  offlinePaymentProblem,
  offlineReceipt,
  offlineReference,
  paidBillOfReceipt,
  toOfflineSaleBody,
} from "./offline";

const priced = (lineId: string, unitPricePaisa: number, extra: Partial<PricedLine> = {}) =>
  ({
    lineId,
    sourceLineId: null,
    lineNo: 1,
    variantId: "v1",
    sku: "P1",
    name: "Rice",
    batchId: null,
    qtyMilli: 2000,
    listUnitPricePaisa: unitPricePaisa,
    unitPricePaisa,
    priceSource: "branch",
    mrpPaisa: null,
    grossPaisa: unitPricePaisa * 2,
    promotionId: null,
    lineDiscountPaisa: 0,
    lineDiscountKind: null,
    isReward: false,
    lineTotalPaisa: unitPricePaisa * 2,
    billDiscountPaisa: 0,
    netPaisa: unitPricePaisa * 2,
    vatRateBp: 0,
    vatExempt: false,
    vatPaisa: 0,
    pointsEligiblePaisa: 0,
    ...extra,
  }) as PricedLine;

const body: CreateSaleBody = {
  id: "0193a000-0000-7000-8000-00000000abcd",
  customerId: null,
  lines: [
    { id: "l1", variantId: "v1", qtyMilli: 2000 },
    { id: "l2", variantId: "v2", qtyMilli: 1000 },
  ],
  payments: [{ method: "cash", amountPaisa: 20000 }],
  expectedTotalPaisa: 18000,
};

describe("isUnreachable", () => {
  it("is true only when the request did not reach the API", () => {
    expect(isUnreachable(new PosDataError("x", null, null, 0))).toBe(true);
    expect(isUnreachable(new PosDataError("x", null, null, 503))).toBe(true);
    expect(isUnreachable(new PosDataError("x", "PRICING_MISMATCH", null, 422))).toBe(false);
    expect(isUnreachable(new PosDataError("x", null, null, 500))).toBe(false);
    expect(isUnreachable(new Error("x"))).toBe(false);
  });
});

describe("offlinePaymentProblem", () => {
  it("allows cash, cards and wallets and refuses credit, store credit and gift cards", () => {
    expect(offlinePaymentProblem([{ method: "cash" }, { method: "bkash" }])).toBeNull();
    expect(offlinePaymentProblem([{ method: "cash" }, { method: "credit" }])).toMatch(
      /Credit \(baki\) cannot be taken offline/,
    );
    expect(offlinePaymentProblem([{ method: "store_credit" }])).toMatch(/Store credit/);
    expect(offlinePaymentProblem([{ method: "gift_card" }])).toMatch(
      /Gift cards cannot be taken offline/,
    );
  });
});

describe("toOfflineSaleBody", () => {
  it("adds the time sold and the price the counter charged per line", () => {
    const result = toOfflineSaleBody(
      body,
      [
        priced("l1", 9000),
        priced("l2-free", 0, { sourceLineId: "l2", isReward: true }),
        priced("l2", 5000),
      ],
      "2026-11-30T05:00:00.000Z",
    );
    expect(result).toMatchObject({
      origin: "offline",
      soldAt: "2026-11-30T05:00:00.000Z",
      lines: [
        { id: "l1", counterUnitPricePaisa: 9000 },
        { id: "l2", counterUnitPricePaisa: 5000 },
      ],
    });
    expect(result.expectedTotalPaisa).toBe(18000);
  });
});

describe("offlineReceipt", () => {
  const result = {
    businessDate: "2026-11-30",
    lines: [priced("l1", 9000)],
    charges: [],
    payments: [
      {
        id: "p1",
        method: "bkash",
        amountPaisa: 18000,
        points: null,
        reference: "8N7A6B5C4D",
        cardBin: null,
      },
    ],
    totals: {
      subtotalPaisa: 18000,
      lineDiscountPaisa: 0,
      billDiscountPaisa: 0,
      discountPaisa: 0,
      chargesPaisa: 0,
      netPaisa: 18000,
      vatPaisa: 0,
      roundingPaisa: 0,
      totalPaisa: 18000,
      cashTotalPaisa: 18000,
      paidPaisa: 18000,
      changePaisa: 0,
      balanceDuePaisa: 0,
      creditPaisa: 0,
      pointsRedeemed: 0,
      pointsRedeemedValuePaisa: 0,
    },
    savings: { totalPaisa: 0 },
    points: { eligiblePaisa: 0, earned: 0, redeemed: 0, redeemedValuePaisa: 0 },
  } as unknown as PricingResult;
  const session = {
    user: { id: "u1", name: "Rina" },
    branch: { id: "b1", code: "B1", name: "Main" },
    can: () => true,
  };

  it("is a provisional receipt with the offline reference, never a tax invoice", () => {
    const receipt = offlineReceipt({
      id: body.id,
      soldAt: "2026-11-30T05:00:00.000Z",
      result,
      session,
      terminalCode: "01",
      header: null,
      layout: {
        headerText: "Fresh every day",
        footerText: "Thank you",
        paperWidthMm: 80,
        showSavings: true,
        showPoints: true,
        showCashier: true,
        showBarcode: true,
        showReceiptLinkQr: true,
      },
      customer: null,
      buyer: null,
    });
    expect(receipt.invoiceNo).toBe(offlineReference(body.id));
    expect(receipt.invoiceNo).toBe("OFF-0000ABCD");
    expect(receipt.kind).toBe("receipt");
    expect(receipt.mushak).toBeNull();
    expect(receipt.layout?.headerText).toMatch(/^OFFLINE BILL/);
    expect(receipt.layout?.headerText).toContain("Fresh every day");
    expect(receipt.layout?.showBarcode).toBe(false);
    expect(receipt.layout?.showReceiptLinkQr).toBe(false);
    expect(receipt.business.name).toBe("Main");
    expect(receipt.payments).toEqual([{ method: "bkash", amountPaisa: 18000, reference: "5C4D" }]);
    expect(paidBillOfReceipt(body.id, receipt)).toMatchObject({
      offline: true,
      invoiceNo: "OFF-0000ABCD",
      totalPaisa: 18000,
      cashPaid: false,
    });
  });
});
