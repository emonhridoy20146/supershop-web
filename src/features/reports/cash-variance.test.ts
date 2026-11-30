import type { ShiftDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { isClosedWithCount, varianceSummary, type ClosedShift } from "./cash-variance";

const shift = (number: string, cashier: string, expected: number, counted: number): ClosedShift =>
  ({
    id: number,
    number,
    status: "closed",
    cashier: { id: cashier, name: cashier },
    openingFloatPaisa: 100_000,
    expectedCashPaisa: expected,
    countedCashPaisa: counted,
    variancePaisa: counted - expected,
  }) as unknown as ClosedShift;

describe("varianceSummary", () => {
  it("adds the server's figures and finds the worst short drawer", () => {
    const summary = varianceSummary([
      shift("S1", "Rina", 500_000, 500_000),
      shift("S2", "Karim", 300_000, 295_000),
      shift("S3", "Asha", 200_000, 201_000),
      shift("S4", "Mitu", 100_000, 99_000),
    ]);
    expect(summary).toMatchObject({
      count: 4,
      expected: 1_100_000,
      counted: 1_095_000,
      floats: 400_000,
      variance: -5000,
      shortCount: 2,
      overCount: 1,
    });
    expect(summary.worst?.cashier.name).toBe("Karim");
  });

  it("is zero and has no worst drawer without shifts", () => {
    expect(varianceSummary([])).toMatchObject({ count: 0, variance: 0, worst: null });
  });
});

describe("isClosedWithCount", () => {
  it("keeps only closed shifts with a count", () => {
    expect(
      isClosedWithCount({ status: "open", expectedCashPaisa: null } as unknown as ShiftDto),
    ).toBe(false);
    expect(isClosedWithCount(shift("S1", "Rina", 1, 1))).toBe(true);
  });
});
