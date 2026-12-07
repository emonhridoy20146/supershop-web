import type { CustomerInsightsDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { daysBetween, hasPattern, lastVisitText, visitsText } from "./insights-model";

const TODAY = "2026-12-07";
const TWELVE = 12;
const MONTH_VISITS = 3;
const QUARTER_VISITS = 9;
const YEAR_VISITS = 1_040;
const LIFETIME = 125_000;

const NEVER: CustomerInsightsDto = {
  customerId: "019a0000-0000-7000-8000-000000000001",
  visits: { days30: 0, days90: 0, days365: 0 },
  lastVisitOn: null,
  averageBasketPaisa: null,
  averageItemsMilli: null,
  last12MonthsPaisa: 0,
  lifetimeValuePaisa: 0,
  topCategories: [],
  topProducts: [],
  channels: [],
  preferredBranch: null,
  churnRisk: null,
};

describe("customer insights", () => {
  it("knows when there is nothing to describe", () => {
    expect(hasPattern(NEVER)).toBe(false);
    expect(hasPattern({ ...NEVER, lastVisitOn: TODAY })).toBe(true);
    expect(hasPattern({ ...NEVER, lifetimeValuePaisa: LIFETIME })).toBe(true);
  });

  it("writes the last visit", () => {
    expect(daysBetween("2026-11-25", TODAY)).toBe(TWELVE);
    expect(lastVisitText(null, TODAY)).toBeNull();
    expect(lastVisitText(TODAY, TODAY)).toBe("Today");
    expect(lastVisitText("2026-12-06", TODAY)).toBe("Yesterday");
    expect(lastVisitText("2026-11-25", TODAY)).toBe("12 days ago");
  });

  it("writes visits over three windows", () => {
    expect(visitsText({ days30: MONTH_VISITS, days90: QUARTER_VISITS, days365: YEAR_VISITS })).toBe(
      "3 in 30 days · 9 in 90 · 1,040 in a year",
    );
  });
});
