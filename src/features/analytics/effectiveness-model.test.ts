import type { CampaignEffectivenessRowDto, PromotionEffectivenessRowDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  campaignTotals,
  promotionTotals,
  responseWindowOf,
  returnText,
} from "./effectiveness-model";

const ID = "019a0000-0000-7000-8000-000000000001";
const OTHER = "019a0000-0000-7000-8000-000000000002";
const COST_A = 12_550;
const COST_B = 7_450;
const SALES_A = 300_000;
const SALES_B = 150_025;
const GAIN = 4_000;
const REDEEMED = 3;
const SENT = 120;
const RESPONDED = 18;
const FOUR_AND_A_QUARTER = 42_500;
const WEEK = 7;
const ONE_UNIT = 1_000;

function promotion(
  id: string,
  costPaisa: number,
  salesPaisa: number,
  incrementalMarginPaisa: number | null,
): PromotionEffectivenessRowDto {
  return {
    promotion: { id, name: id, type: "percent" },
    from: "2026-12-01",
    to: "2026-12-07",
    days: WEEK,
    bills: 1,
    customers: 1,
    discountPaisa: costPaisa,
    fundedPaisa: 0,
    costPaisa,
    qtyMilli: ONE_UNIT,
    salesPaisa,
    marginPaisa: null,
    baselineDailyMilli: 0,
    dailyMilli: 0,
    upliftBp: null,
    incrementalMarginPaisa,
    couponsIssued: REDEEMED,
    couponsRedeemed: REDEEMED,
    redemptionBp: null,
  };
}

function campaign(id: string): CampaignEffectivenessRowDto {
  return {
    campaign: { id, name: id },
    channel: "sms",
    launchedAt: null,
    sent: SENT,
    failed: 0,
    costPaisa: COST_A,
    couponsIssued: 0,
    couponsRedeemed: 0,
    redemptionBp: null,
    responders: RESPONDED,
    responseBp: null,
    revenuePaisa: SALES_A,
    discountPaisa: 0,
    revenuePerCostBp: null,
  };
}

describe("effectiveness", () => {
  it("adds up promotions, keeping hidden margin hidden", () => {
    const totals = promotionTotals([
      promotion(ID, COST_A, SALES_A, null),
      promotion(OTHER, COST_B, SALES_B, GAIN),
    ]);
    expect(totals.costPaisa).toBe(COST_A + COST_B);
    expect(totals.salesPaisa).toBe(SALES_A + SALES_B);
    expect(totals.incrementalMarginPaisa).toBe(GAIN);
    expect(totals.couponsRedeemed).toBe(REDEEMED + REDEEMED);
    expect(
      promotionTotals([promotion(ID, COST_A, SALES_A, null)]).incrementalMarginPaisa,
    ).toBeNull();
  });

  it("adds up campaigns", () => {
    expect(campaignTotals([campaign(ID), campaign(OTHER)])).toEqual({
      sent: SENT + SENT,
      responders: RESPONDED + RESPONDED,
      costPaisa: COST_A + COST_A,
      revenuePaisa: SALES_A + SALES_A,
    });
  });

  it("reads the window and writes the return", () => {
    expect(responseWindowOf("30")).toBe("30");
    expect(responseWindowOf("5")).toBe("14");
    expect(returnText(FOUR_AND_A_QUARTER)).toBe("৳4.25 per ৳1");
    expect(returnText(null)).toBe("—");
  });
});
