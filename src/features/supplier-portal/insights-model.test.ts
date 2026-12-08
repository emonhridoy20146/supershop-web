import type { PortalForecastRowDto, PortalSellThroughDayDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  claimHref,
  dailyTotals,
  expiryText,
  forecastDates,
  forecastQty,
  INSIGHT_MAX,
  lastDays,
  percentText,
  periodProblem,
  PLAN_DECISION_LABELS,
  qtyText,
  SELL_THROUGH_MAX,
  upliftText,
} from "./insights-model";

const FOUR_WEEKS = 28;
const BP_42_5 = 4_250;
const BP_12 = 1_200;
const BP_18 = 1_800;
const BP_5 = 500;
const KG_12_5 = 12_500;
const ONE = 1_000;
const TWO = 2_000;
const THREE = 3_000;
const FOUR = 4_000;
const HALF = 500;
const THREE_AND_HALF = 3_500;
const NINE_DAYS = 9;
const FOUR_DAYS = 4;

const branchA = { id: "b1", code: "MN", name: "Main" };
const branchB = { id: "b2", code: "C1", name: "College road" };
const variant = {
  id: "v1",
  sku: "RICE-5",
  name: "5 kg",
  productName: "Miniket rice",
  unitCode: "bag",
  supplierSku: null,
};

describe("insight periods", () => {
  it("gives the last N days ending today", () => {
    expect(lastDays(FOUR_WEEKS, new Date("2026-12-08T06:00:00Z"))).toEqual({
      from: "2026-11-11",
      to: "2026-12-08",
    });
  });

  it("refuses a period backwards or longer than allowed, as the API does", () => {
    expect(periodProblem({ from: "2026-12-08", to: "2026-12-01" }, SELL_THROUGH_MAX)).toBe(
      "The period ends before it starts",
    );
    expect(periodProblem({ from: "2026-01-01", to: "2026-12-01" }, SELL_THROUGH_MAX)).toBe(
      "Choose at most 92 days",
    );
    expect(periodProblem({ from: "2026-09-08", to: "2026-12-08" }, SELL_THROUGH_MAX)).toBe(
      undefined,
    );
    expect(periodProblem({ from: "2025-12-08", to: "2026-12-08" }, INSIGHT_MAX)).toBe(undefined);
  });
});

describe("insight figures", () => {
  it("writes basis points as a percentage, signed for an uplift", () => {
    expect(percentText(BP_42_5)).toBe("42.5%");
    expect(percentText(null)).toBe("—");
    expect(percentText(-BP_12)).toBe("−12%");
    expect(upliftText(BP_18)).toBe("+18%");
    expect(upliftText(-BP_5)).toBe("−5%");
    expect(upliftText(0)).toBe("0%");
    expect(upliftText(null)).toBe("—");
  });

  it("writes quantities with their unit", () => {
    expect(qtyText(KG_12_5, "kg")).toBe("12.500 kg");
    expect(qtyText(THREE)).toBe("3");
  });

  it("adds up each day across branches, oldest first", () => {
    const days: PortalSellThroughDayDto[] = [
      { date: "2026-12-02", branch: branchA, soldMilli: THREE, returnedMilli: 0, netMilli: THREE },
      { date: "2026-12-01", branch: branchA, soldMilli: TWO, returnedMilli: 0, netMilli: TWO },
      { date: "2026-12-02", branch: branchB, soldMilli: ONE, returnedMilli: HALF, netMilli: HALF },
    ];
    expect(dailyTotals(days)).toEqual([
      { date: "2026-12-01", soldMilli: TWO, returnedMilli: 0, netMilli: TWO },
      { date: "2026-12-02", soldMilli: FOUR, returnedMilli: HALF, netMilli: THREE_AND_HALF },
    ]);
  });

  it("lays the forecast out as one column per day", () => {
    const row: PortalForecastRowDto = {
      variant,
      branch: branchA,
      totalMilli: THREE,
      days: [
        { date: "2026-12-10", qtyMilli: ONE },
        { date: "2026-12-09", qtyMilli: TWO },
      ],
    };
    expect(forecastDates([row])).toEqual(["2026-12-09", "2026-12-10"]);
    expect(forecastQty(row, "2026-12-09")).toBe(TWO);
    expect(forecastQty(row, "2026-12-11")).toBe(0);
  });

  it("says how long before expiry", () => {
    expect(expiryText(1)).toBe("1 day left");
    expect(expiryText(NINE_DAYS)).toBe("9 days left");
    expect(expiryText(0)).toBe("Expires today");
    expect(expiryText(-1)).toBe("Expired 1 day ago");
    expect(expiryText(-FOUR_DAYS)).toBe("Expired 4 days ago");
  });

  it("names the buyer's decision and links a claim", () => {
    expect(PLAN_DECISION_LABELS.accepted).toBe("Agreed by the buyer");
    expect(claimHref("c 1")).toBe("/supplier/claims/c%201");
  });
});
