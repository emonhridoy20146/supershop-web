import { describe, expect, it } from "vitest";
import {
  changeText,
  daysToPayText,
  latestText,
  limitChangeReason,
  peakShareText,
  reasonsText,
} from "./limit-review-model";

const LIMIT = 5_000_000;
const RAISED = 6_250_000;
const PEAK = 4_250_000;
const DAYS = 12;
const LATE = 3;

describe("credit limit review (CRD-21)", () => {
  it("says what changes and why", () => {
    expect(changeText({ limitPaisa: LIMIT, suggestedLimitPaisa: RAISED })).toBe(
      "৳50,000.00 → ৳62,500.00",
    );
    expect(changeText({ limitPaisa: LIMIT, suggestedLimitPaisa: LIMIT })).toBe("৳50,000.00");
    expect(reasonsText(["overdue_now", "paid_very_late"])).toBe(
      "Has bills more than 30 days overdue now; Paid a bill more than 60 days late in the period",
    );
    expect(
      limitChangeReason({
        reasons: ["limit_tight_pays_on_time"],
        from: "2026-06-01",
        to: "2026-11-30",
      }),
    ).toBe("Limit review 2026-06-01 to 2026-11-30: Uses most of the limit and pays on time");
  });

  it("reads the facts", () => {
    expect(peakShareText({ peakBalancePaisa: PEAK, limitPaisa: LIMIT })).toBe("85%");
    expect(peakShareText({ peakBalancePaisa: PEAK, limitPaisa: 0 })).toBeNull();
    expect(daysToPayText({ avgDaysToPay: DAYS })).toBe("12 days on average");
    expect(daysToPayText({ avgDaysToPay: 1 })).toBe("1 day on average");
    expect(daysToPayText({ avgDaysToPay: null })).toBe("Nothing paid in the period");
    expect(latestText({ maxDaysLate: 0 })).toBe("Always on time");
    expect(latestText({ maxDaysLate: LATE })).toBe("Up to 3 days late");
  });
});
