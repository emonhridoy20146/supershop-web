import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { allocationsOf } from "./collections";

describe("allocationsOf", () => {
  it("keeps the bills given an amount and checks they add up", () => {
    expect(allocationsOf({ a: paisa(10000), b: paisa(5000), c: null }, paisa(15000))).toEqual({
      allocations: [
        { itemId: "a", amountPaisa: 10000 },
        { itemId: "b", amountPaisa: 5000 },
      ],
      total: 15000,
      matches: true,
    });
  });

  it("does not match when the bills fall short or no amount is given", () => {
    expect(allocationsOf({ a: paisa(10000) }, paisa(15000)).matches).toBe(false);
    expect(allocationsOf({ a: paisa(10000) }, null).matches).toBe(false);
  });
});
