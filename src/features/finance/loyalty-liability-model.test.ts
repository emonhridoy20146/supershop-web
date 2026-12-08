import type { LoyaltyLiabilityRunDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  bookingLines,
  dayChange,
  movementLines,
  periodTotals,
  runProblem,
} from "./loyalty-liability-model";

const ZERO_MOVES = {
  earnedWithSales: 0,
  granted: 0,
  changeIn: 0,
  changeOut: 0,
  redeemed: 0,
  restored: 0,
  reversed: 0,
  expired: 0,
  removed: 0,
};
const ZERO_RESULT = {
  openingRecognisedPaisa: 0,
  deferredPaisa: 0,
  grantedPaisa: 0,
  changePaisa: 0,
  releasedPaisa: 0,
  reversedPaisa: 0,
  breakagePaisa: 0,
  removedPaisa: 0,
  reclassifiedPaisa: 0,
};
const EARNED = 120;
const REDEEMED = 40;
const DEFERRED_PAISA = 11_500;
const RELEASED_PAISA = 4_000;
const RECLASSIFIED_PAISA = -2_500;
const OPENING_PAISA = 50_000;
const CLOSING_PAISA = 57_500;

const run = (over: Partial<LoyaltyLiabilityRunDto>): LoyaltyLiabilityRunDto => ({
  businessDate: "2026-12-07",
  openingPoints: 0,
  closingPoints: 0,
  openingLiabilityPaisa: OPENING_PAISA,
  closingLiabilityPaisa: CLOSING_PAISA,
  movements: ZERO_MOVES,
  result: ZERO_RESULT,
  expectedRedemptionBp: 10_000,
  journalEntryId: null,
  createdAt: "2026-12-08T00:40:00.000Z",
  ...over,
});

describe("a day's journal and movements", () => {
  it("lists only what moved, negatives included", () => {
    const result = {
      ...ZERO_RESULT,
      deferredPaisa: DEFERRED_PAISA,
      reclassifiedPaisa: RECLASSIFIED_PAISA,
    };
    expect(bookingLines(result).map((line) => [line.key, line.amountPaisa])).toEqual([
      ["deferredPaisa", DEFERRED_PAISA],
      ["reclassifiedPaisa", RECLASSIFIED_PAISA],
    ]);
    expect(movementLines({ ...ZERO_MOVES, redeemed: REDEEMED })).toEqual([
      { key: "redeemed", label: "Redeemed", points: REDEEMED },
    ]);
    expect(dayChange(run({}))).toBe(CLOSING_PAISA - OPENING_PAISA);
  });
});

describe("periodTotals", () => {
  it("adds up each booking and each movement over the days", () => {
    const one = run({
      movements: { ...ZERO_MOVES, earnedWithSales: EARNED },
      result: { ...ZERO_RESULT, deferredPaisa: DEFERRED_PAISA },
    });
    const two = run({
      businessDate: "2026-12-08",
      movements: { ...ZERO_MOVES, earnedWithSales: EARNED, redeemed: REDEEMED },
      result: { ...ZERO_RESULT, deferredPaisa: DEFERRED_PAISA, releasedPaisa: RELEASED_PAISA },
    });
    const totals = periodTotals([one, two]);
    expect(totals.result.deferredPaisa).toBe(DEFERRED_PAISA * 2);
    expect(totals.result.releasedPaisa).toBe(RELEASED_PAISA);
    expect(totals.movements.earnedWithSales).toBe(EARNED * 2);
    expect(periodTotals([]).result.deferredPaisa).toBe(0);
  });
});

describe("runProblem", () => {
  it("allows only days that are over", () => {
    expect(runProblem("", "2026-12-08")).toBeNull();
    expect(runProblem("2026-12-07", "2026-12-08")).toBeNull();
    expect(runProblem("2026-12-08", "2026-12-08")).toBe("Only a day that is over can be measured");
  });
});
