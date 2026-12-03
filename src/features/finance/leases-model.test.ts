import { leasePresentValue, paisa, type LeaseTaxRowDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  fiscalQuarterOf,
  fiscalYearLabel,
  fiscalYearOf,
  leaseEndOn,
  escalationText,
  leasePreview,
  leaseTaxTotals,
  previousQuarter,
} from "./leases-model";

describe("fiscal year and quarter", () => {
  it("starts the year in July", () => {
    expect(fiscalYearOf("2026-07-01")).toBe(2026);
    expect(fiscalYearOf("2027-06-30")).toBe(2026);
    expect(fiscalYearLabel(2026)).toBe("2026–27");
    expect(fiscalYearLabel(2099)).toBe("2099–00");
  });

  it("numbers the quarters from July", () => {
    expect(fiscalQuarterOf("2026-07-15")).toEqual({ fiscalYearStart: 2026, quarter: 1 });
    expect(fiscalQuarterOf("2026-12-03")).toEqual({ fiscalYearStart: 2026, quarter: 2 });
    expect(fiscalQuarterOf("2027-01-01")).toEqual({ fiscalYearStart: 2026, quarter: 3 });
    expect(fiscalQuarterOf("2027-06-30")).toEqual({ fiscalYearStart: 2026, quarter: 4 });
    expect(previousQuarter({ fiscalYearStart: 2026, quarter: 1 })).toEqual({
      fiscalYearStart: 2025,
      quarter: 4,
    });
    expect(previousQuarter({ fiscalYearStart: 2026, quarter: 3 })).toEqual({
      fiscalYearStart: 2026,
      quarter: 2,
    });
  });
});

describe("leases", () => {
  it("ends the day before the same date after the term", () => {
    expect(leaseEndOn("2026-07-01", 24)).toBe("2028-06-30");
    expect(leaseEndOn("2026-01-31", 1)).toBe("2026-03-02");
  });

  it("previews what the lease books, the liability ending at zero", () => {
    const preview = leasePreview({
      monthlyRentPaisa: paisa(5_000_000),
      termMonths: 36,
      discountRateBp: 1_200,
    });
    expect(preview?.presentValuePaisa).toBe(
      leasePresentValue({ monthlyRentPaisa: 5_000_000, months: 36, rateBp: 1_200 }),
    );
    expect(preview?.rows).toHaveLength(36);
    expect(preview?.rows.at(-1)?.closingPaisa).toBe(0);
    expect(preview?.totalRentPaisa).toBe(180_000_000);
  });

  it("waits for usable inputs", () => {
    expect(leasePreview({ monthlyRentPaisa: null, termMonths: 12, discountRateBp: 0 })).toBeNull();
    expect(
      leasePreview({ monthlyRentPaisa: paisa(100), termMonths: 1, discountRateBp: 0 }),
    ).toBeNull();
  });

  it("totals the tax reconciliation", () => {
    const row = (book: number, rent: number): LeaseTaxRowDto => ({
      lease: { id: "l", code: "L", description: "" },
      depreciationPaisa: book - 100,
      interestPaisa: 100,
      bookExpensePaisa: book,
      rentPaisa: rent,
      differencePaisa: rent - book,
    });
    expect(leaseTaxTotals([row(1_000, 1_200), row(500, 400)])).toEqual({
      depreciationPaisa: 1_300,
      interestPaisa: 200,
      bookExpensePaisa: 1_500,
      rentPaisa: 1_600,
      differencePaisa: 100,
    });
  });

  it("previews rent in advance and escalation with the shared calculation (D-159, Q-FIN13)", () => {
    const flat = leasePreview({
      monthlyRentPaisa: paisa(10_000),
      termMonths: 24,
      discountRateBp: 1200,
    });
    const advance = leasePreview({
      monthlyRentPaisa: paisa(10_000),
      termMonths: 24,
      discountRateBp: 1200,
      rentTiming: "advance",
    });
    const rising = leasePreview({
      monthlyRentPaisa: paisa(10_000),
      termMonths: 24,
      discountRateBp: 1200,
      escalation: { everyMonths: 12, percentBp: 500 },
    });
    // Paying at the start of each month owes more today; a rising rent costs more in total.
    expect(advance?.presentValuePaisa).toBeGreaterThan(flat?.presentValuePaisa ?? 0);
    expect(rising?.rows[12]?.rentPaisa).toBe(10_500);
    expect(rising?.totalRentPaisa).toBe(12 * 10_000 + 12 * 10_500);
    // Both schedules end with nothing owed.
    expect(advance?.rows.at(-1)?.closingPaisa ?? 0).toBe(0);
    expect(escalationText({ everyMonths: 12, percentBp: 500 })).toBe("5% every 12 months");
    expect(escalationText(null)).toBe("None");
  });
});
