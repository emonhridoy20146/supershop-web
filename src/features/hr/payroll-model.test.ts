import type { PayLineDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { isAdjustment, lastMonth, payslipSections, periodLabel } from "./payroll-model";

const lines: PayLineDto[] = [
  { id: "1", code: "basic", label: "Basic", amountPaisa: 1_200_000 },
  { id: "2", code: "house_rent", label: "House rent", amountPaisa: 600_000 },
  { id: "3", code: "overtime", label: "Overtime 4h", amountPaisa: 46_154 },
  { id: "4", code: "absence", label: "Absent 1 day", amountPaisa: -40_000 },
  { id: "5", code: "advance", label: "Advance recovery", amountPaisa: -50_000 },
  { id: "6", code: "adjustment_deduction", label: "Uniform", amountPaisa: -20_000 },
];

describe("payslipSections (HRM-07)", () => {
  it("splits earnings and deductions and agrees with the shared totals", () => {
    const slip = payslipSections(lines);
    expect(slip.earnings.lines.map((line) => [line.label, line.amountPaisa])).toEqual([
      ["Basic", 1_200_000],
      ["House rent", 600_000],
      ["Overtime 4h", 46_154],
      ["Absent 1 day", -40_000],
    ]);
    expect(slip.earnings.totalPaisa).toBe(1_806_154);
    expect(slip.deductions.lines.map((line) => [line.label, line.amountPaisa])).toEqual([
      ["Advance recovery", 50_000],
      ["Uniform", 20_000],
    ]);
    expect(slip.deductions.totalPaisa).toBe(70_000);
    expect(slip.netPaisa).toBe(1_736_154);
  });

  it("falls back to the code's name when a line has no label", () => {
    const slip = payslipSections([{ code: "festival_bonus", label: "", amountPaisa: 1_200_000 }]);
    expect(slip.earnings.lines[0]?.label).toBe("Festival bonus");
  });
});

describe("periods", () => {
  it("names the month and finds last month", () => {
    expect(periodLabel("2026-12")).toBe("December 2026");
    expect(lastMonth("2026-12-03")).toBe("2026-11");
    expect(lastMonth("2027-01-10")).toBe("2026-12");
  });
});

it("knows a hand-made adjustment", () => {
  expect(lines.filter(isAdjustment).map((line) => line.id)).toEqual(["6"]);
});
