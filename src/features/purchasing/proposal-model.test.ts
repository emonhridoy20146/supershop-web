import type { OrderProposalLineDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  acceptProblem,
  convertBlocker,
  dailyText,
  exceptionTone,
  isOrdered,
  lineUnit,
  ordersToMake,
  qtyWithUnit,
  quantitySteps,
} from "./proposal-model";

const UNIT = 1000;
const ON_HAND = 2 * UNIT;
const DAILY = 5 * UNIT;
const FORECAST_DAILY = 7 * UNIT;
const LEAD_DAYS = 2;
const SAFETY = 10 * UNIT;
const SUGGESTED = 40 * UNIT;
const SHELF_CAP = 30 * UNIT;
const AFTER_FEEDBACK = 24 * UNIT;
const WASTE_BP = 1200;
const MARKDOWNS = 2;
const FEEDBACK_BP = 2000;
const LAST_COST = 5000;
const ESTIMATED_COST = 200_000;
const TWO_PENDING = 2;
const TWO_ORDERS = 2;
const SUPPLIER_A = { id: "a", code: "AC", name: "Acme" };
const SUPPLIER_B = { id: "b", code: "BG", name: "Bengal" };

const line: OrderProposalLineDto = {
  lineNo: 1,
  variant: { id: "v", sku: "S1", name: "Milk" },
  supplier: SUPPLIER_A,
  onHandMilli: ON_HAND,
  onOrderMilli: 0,
  dailySalesMilli: DAILY,
  dailySource: "history",
  historyDailyMilli: DAILY,
  leadTimeDays: LEAD_DAYS,
  safetyStockMilli: SAFETY,
  suggestedQtyMilli: SUGGESTED,
  shelfLifeCapMilli: null,
  wasteBp: 0,
  markdowns: 0,
  feedbackBp: 0,
  proposedQtyMilli: SUGGESTED,
  packFactorMilli: null,
  minOrderMilli: null,
  lastCostPaisa: LAST_COST,
  estimatedCostPaisa: ESTIMATED_COST,
  exceptions: [],
  decision: "auto",
  finalQtyMilli: SUGGESTED,
  note: null,
  decidedBy: null,
  decidedAt: null,
  purchaseOrder: null,
};

describe("quantitySteps", () => {
  it("shows the rule alone when nothing cut it", () => {
    expect(quantitySteps(line)).toEqual([
      "Reorder rule asks 40 (10 safety stock, 2 day lead time)",
      "Proposed 40",
    ]);
  });

  it("explains the shelf-life cap and the waste and markdown cut", () => {
    const steps = quantitySteps({
      ...line,
      shelfLifeCapMilli: SHELF_CAP,
      wasteBp: WASTE_BP,
      markdowns: MARKDOWNS,
      feedbackBp: FEEDBACK_BP,
      proposedQtyMilli: AFTER_FEEDBACK,
    });
    expect(steps).toEqual([
      "Reorder rule asks 40 (10 safety stock, 2 day lead time)",
      "Shelf life allows 30",
      "20% less for waste 12% of sales and 2 markdowns",
      "Proposed 24",
    ]);
  });
});

describe("dailyText", () => {
  it("names the forecast beside the history", () => {
    expect(dailyText(line)).toBe("5 a day");
    expect(dailyText({ ...line, dailySource: "forecast", dailySalesMilli: FORECAST_DAILY })).toBe(
      "7 a day (forecast; history 5)",
    );
  });
});

describe("decisions", () => {
  it("orders automatic and accepted lines only", () => {
    expect(isOrdered({ decision: "auto" })).toBe(true);
    expect(isOrdered({ decision: "accepted" })).toBe(true);
    expect(isOrdered({ decision: "pending" })).toBe(false);
    expect(isOrdered({ decision: "rejected" })).toBe(false);
  });

  it("needs a quantity to accept", () => {
    expect(acceptProblem(null)).toBe("Enter how many to order");
    expect(acceptProblem(UNIT)).toBeNull();
  });

  it("marks a line that cannot be ordered as it stands in red", () => {
    expect(exceptionTone("no_supplier")).toBe("destructive");
    expect(exceptionTone("high_waste")).toBe("warning");
  });
});

describe("convertBlocker and ordersToMake", () => {
  const lines = [
    { decision: "auto" as const, supplier: SUPPLIER_A },
    { decision: "accepted" as const, supplier: SUPPLIER_B },
    { decision: "auto" as const, supplier: SUPPLIER_A },
    { decision: "rejected" as const, supplier: null },
  ];

  it("waits for flagged lines, then makes one order per supplier", () => {
    expect(convertBlocker({ status: "open", pendingCount: TWO_PENDING }, lines)).toBe(
      "2 flagged lines still need a decision",
    );
    expect(convertBlocker({ status: "open", pendingCount: 1 }, lines)).toBe(
      "1 flagged line still needs a decision",
    );
    expect(convertBlocker({ status: "open", pendingCount: 0 }, lines)).toBeNull();
    expect(ordersToMake(lines)).toBe(TWO_ORDERS);
  });

  it("refuses a closed or empty proposal", () => {
    expect(convertBlocker({ status: "converted", pendingCount: 0 }, lines)).toBe(
      "This proposal is closed",
    );
    expect(
      convertBlocker({ status: "open", pendingCount: 0 }, [
        { decision: "rejected", supplier: null },
      ]),
    ).toBe("No accepted line with a supplier is left to order");
  });
});

describe("lineUnit", () => {
  const WHOLE = 12_000;
  const PART = 1_500;
  it("takes the variant's unit and sale type", () => {
    expect(lineUnit({ unitCode: "kg", saleType: "weight" }, WHOLE)).toEqual({
      unitCode: "kg",
      allowsFraction: true,
    });
    expect(lineUnit({ unitCode: "pcs", saleType: "piece" }, WHOLE)).toEqual({
      unitCode: "pcs",
      allowsFraction: false,
    });
  });
  it("reads the quantity when the unit is not sent", () => {
    expect(lineUnit({}, PART)).toEqual({ unitCode: "units", allowsFraction: true });
    expect(lineUnit({}, WHOLE).allowsFraction).toBe(false);
  });
  it("says the quantity with its unit", () => {
    expect(qtyWithUnit(PART, { unitCode: "kg", allowsFraction: true })).toBe("1.500 kg");
  });
});
