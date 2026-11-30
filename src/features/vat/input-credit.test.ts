import { describe, expect, it } from "vitest";
import { daysUntil, inputCreditTotals } from "./input-credit";

describe("input credit", () => {
  it("reads the totals from the list meta", () => {
    const totals = {
      claimedVatPaisa: 1,
      atRiskVatPaisa: 2,
      blockedVatPaisa: 3,
      takenBackVatPaisa: 4,
    };
    expect(inputCreditTotals({ total: 1, totals })).toEqual(totals);
    expect(inputCreditTotals({ total: 1 })).toBeNull();
  });
  it("counts days to a deadline", () => {
    expect(daysUntil("2026-12-05", "2026-11-30")).toBe(5);
    expect(daysUntil("2026-11-28", "2026-11-30")).toBe(-2);
    expect(daysUntil("2026-11-30", "2026-11-30")).toBe(0);
  });
});
