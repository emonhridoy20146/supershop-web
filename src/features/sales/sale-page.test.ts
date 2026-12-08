import { describe, expect, it } from "vitest";
import { changeCreditLabel, fundedText } from "./sale-page";

const FUNDED = 1200;
const POINTS = 5;

describe("the sale page's money lines", () => {
  it("names who funds a discount, and stays quiet when the shop bears it", () => {
    expect(fundedText({ fundedPaisa: FUNDED, funder: { name: "City Bank" } })).toBe(
      "৳12.00 funded by City Bank",
    );
    expect(fundedText({ fundedPaisa: 0, funder: { name: "City Bank" } })).toBeUndefined();
    expect(fundedText({ fundedPaisa: FUNDED, funder: null })).toBeUndefined();
  });

  it("says where kept change went", () => {
    expect(changeCreditLabel({ to: "wallet", amountPaisa: FUNDED, points: null })).toBe(
      "Change kept in the wallet",
    );
    expect(changeCreditLabel({ to: "points", amountPaisa: FUNDED, points: POINTS })).toBe(
      "Change kept as 5 points",
    );
  });
});
