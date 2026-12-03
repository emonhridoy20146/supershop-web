import { milliQty, paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  draftBody,
  draftProblem,
  draftTotals,
  wastageBp,
  type CoefficientDraft,
} from "./coefficient-model";

const flour = { id: "v-flour", name: "Flour", sku: "FLR", unitCode: "kg" };
const sugar = { id: "v-sugar", name: "Sugar", sku: "SGR", unitCode: "kg" };
const cake = { id: "v-cake", name: "Cake", sku: "CAKE", unitCode: "pc" };

const draft: CoefficientDraft = {
  branchId: "b1",
  output: cake,
  outputQtyMilli: milliQty(100_000),
  effectiveFrom: "2026-12-01",
  inputs: [
    { key: "1", variant: flour, qtyMilli: milliQty(10_000), wastage: "2", unitCostPaisa: null },
    {
      key: "2",
      variant: sugar,
      qtyMilli: milliQty(5_000),
      wastage: "",
      unitCostPaisa: paisa(12_000),
    },
  ],
  additions: [{ key: "a", kind: "labour", description: " Bakers ", amountPaisa: paisa(150_000) }],
  note: "",
};

describe("Mushak-4.3 draft", () => {
  it("reads wastage as a percentage up to 50", () => {
    expect(wastageBp("")).toBe(0);
    expect(wastageBp("2.5")).toBe(250);
    expect(wastageBp("51")).toBeNull();
    expect(wastageBp("x")).toBeNull();
  });

  it("works the totals out with the branch's cost where none is typed", () => {
    // Flour 10 kg + 2 % = 10.2 kg × ৳60 = ৳612; sugar 5 kg × ৳120 = ৳600; labour ৳1,500.
    const totals = draftTotals(draft, (id) => (id === "v-flour" ? 6_000 : null));
    expect(totals?.inputTotalPaisa).toBe(121_200);
    expect(totals?.batchTotalPaisa).toBe(271_200);
    // 100 cakes: ৳27.12 each.
    expect(totals?.unitPricePaisa).toBe(2_712);
  });

  it("waits while a cost is unknown", () => {
    expect(draftTotals(draft, () => null)).toBeNull();
  });

  it("names the first problem", () => {
    expect(draftProblem(draft)).toBeNull();
    expect(
      draftProblem({
        ...draft,
        inputs: [
          ...draft.inputs,
          { key: "3", variant: flour, qtyMilli: milliQty(1_000), wastage: "", unitCostPaisa: null },
        ],
      }),
    ).toBe("Input 3: Flour is listed twice");
    expect(
      draftProblem({
        ...draft,
        inputs: [
          { key: "1", variant: cake, qtyMilli: milliQty(1), wastage: "", unitCostPaisa: null },
        ],
      }),
    ).toBe("Input 1: the item cannot be its own input");
  });

  it("sends costs only where typed", () => {
    const body = draftBody(draft);
    expect(body.inputs).toEqual([
      { variantId: "v-flour", qtyMilli: 10_000, wastageBp: 200 },
      { variantId: "v-sugar", qtyMilli: 5_000, wastageBp: 0, unitCostPaisa: 12_000 },
    ]);
    expect(body.valueAdditions).toEqual([
      { kind: "labour", description: "Bakers", amountPaisa: 150_000 },
    ]);
  });
});
