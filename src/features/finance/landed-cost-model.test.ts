import { milliQty, paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  kgMilliOfWeight,
  landedCostBody,
  weightMilliOfKg,
  type LandedCostDraft,
} from "./landed-cost-model";

const draft: LandedCostDraft = {
  goodsReceiptId: "r",
  type: "freight",
  basis: "value",
  amount: paisa(150_000),
  weights: { a: milliQty(12_500), b: null },
};

describe("landedCostBody (FIN-01)", () => {
  it("waits for a receipt and an amount", () => {
    expect(landedCostBody({ ...draft, goodsReceiptId: "" })).toBeNull();
    expect(landedCostBody({ ...draft, amount: null })).toBeNull();
    expect(landedCostBody({ ...draft, amount: paisa(0) })).toBeNull();
  });

  it("sends weights only for the weight basis, in grams × 1000", () => {
    expect(landedCostBody(draft)?.weights).toEqual([]);
    expect(landedCostBody({ ...draft, basis: "weight" })).toEqual({
      goodsReceiptId: "r",
      type: "freight",
      basis: "weight",
      amountPaisa: 150_000,
      weights: [{ goodsReceiptItemId: "a", weightMilli: 12_500_000 }],
    });
  });

  it("turns typed kilograms into the stored unit without fractions", () => {
    expect(weightMilliOfKg(1)).toBe(1000);
    expect(weightMilliOfKg(2_500)).toBe(2_500_000);
    expect(kgMilliOfWeight(2_500_000)).toBe(2_500);
    expect(kgMilliOfWeight(1_499)).toBe(1);
  });
});
