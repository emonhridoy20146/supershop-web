import { describe, expect, it } from "vitest";
import {
  breachText,
  budgetScope,
  mayOverride,
  otbHoldOf,
  periodLabel,
  planLines,
  planProblem,
  shortagesOf,
  shortageText,
  skusOf,
  skuTotal,
  usageTone,
  usedPercent,
} from "./otb-model";

const BUDGET = 100_000;
const HALF = 50_000;
const NEAR = 95_000;
const OVER = 120_000;
const FIVE = 5000;
const THREE = 3000;
const HALF_PERCENT = 50;
const MILK = { id: "m", sku: "M1", name: "Milk" };
const RICE = { id: "r", sku: "R1", name: "Rice" };

describe("budget usage", () => {
  it("rounds the share spent and warns near and past the budget", () => {
    expect(usedPercent({ budgetPaisa: BUDGET, spentPaisa: HALF })).toBe(HALF_PERCENT);
    expect(usageTone({ budgetPaisa: BUDGET, spentPaisa: HALF })).toBe("success");
    expect(usageTone({ budgetPaisa: BUDGET, spentPaisa: NEAR })).toBe("warning");
    expect(usageTone({ budgetPaisa: BUDGET, spentPaisa: OVER })).toBe("destructive");
  });

  it("names the scope and the month", () => {
    expect(budgetScope({ branch: null, category: null })).toBe("Every branch · All goods");
    expect(budgetScope({ branch: { name: "Main" }, category: { name: "Rice" } })).toBe(
      "Main · Rice",
    );
    expect(periodLabel("2026-12")).toBe("December 2026");
  });
});

describe("an approval held by a budget", () => {
  const breach = {
    budgetId: "b",
    period: "2026-12",
    branchId: null,
    categoryId: null,
    budgetPaisa: BUDGET,
    spentPaisa: NEAR,
    orderPaisa: HALF,
  };

  it("reads the breaches from the error and who may go past them", () => {
    const hold = otbHoldOf("OTB_EXCEEDED", {
      breaches: [breach],
      control: "block",
      canOverride: false,
    });
    expect(hold?.breaches).toHaveLength(1);
    expect(hold && mayOverride(hold)).toBe(false);
    expect(mayOverride({ breaches: [], control: "warn", canOverride: false })).toBe(true);
    expect(otbHoldOf("OTHER", { breaches: [] })).toBeNull();
  });

  it("says how far over the order takes the budget", () => {
    expect(breachText(breach)).toBe(
      "Budget ৳1,000.00, spent ৳950.00; this order ৳500.00 takes it ৳450.00 over",
    );
  });
});

describe("allocation plans", () => {
  const lines = [
    { variant: MILK, toBranch: { id: "a" }, qtyMilli: FIVE },
    { variant: RICE, toBranch: { id: "a" }, qtyMilli: THREE },
    { variant: MILK, toBranch: { id: "b" }, qtyMilli: THREE },
  ];

  it("groups lines by SKU and back, leaving out empty branches", () => {
    const skus = skusOf(lines);
    expect(skus.map((sku) => sku.variant.id)).toEqual(["m", "r"]);
    expect(skus[0] && skuTotal(skus[0])).toBe(FIVE + THREE);
    const withEmpty = [...skus, { variant: { ...RICE, id: "x" }, split: { a: 0 } }];
    expect(planLines(withEmpty)).toEqual([
      { variantId: "m", toBranchId: "a", qtyMilli: FIVE },
      { variantId: "m", toBranchId: "b", qtyMilli: THREE },
      { variantId: "r", toBranchId: "a", qtyMilli: THREE },
    ]);
  });

  it("needs a source, SKUs and quantities, and never sends to the source", () => {
    const skus = skusOf(lines);
    expect(planProblem("", skus)).toBe("Choose where the goods come from");
    expect(planProblem("s", [])).toBe("Add the SKUs to send");
    expect(planProblem("a", skus)).toBe("A branch cannot send to itself");
    expect(planProblem("s", [{ variant: MILK, split: { a: 0 } }])).toBe(
      "Give at least one branch a quantity",
    );
    expect(planProblem("s", skus)).toBeNull();
  });

  it("explains what the source is short of", () => {
    const [shortage] = shortagesOf("ALLOCATION_SHORT", {
      shortages: [{ variantId: "m", neededMilli: FIVE, onHandMilli: THREE }],
    });
    expect(shortage && shortageText(shortage, "Milk")).toBe("Milk: needs 5, holds 3");
    expect(shortagesOf("OTHER", {})).toEqual([]);
  });
});
