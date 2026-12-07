import {
  addPaisa,
  paisa,
  type CampaignEffectivenessRowDto,
  type Paisa,
  type PromotionEffectivenessRowDto,
} from "@supershop/shared";

/** MKT-09: promotion and campaign effectiveness — choices, totals and words. */

/** Days after a message in which a purchase counts as a response. */
export const RESPONSE_WINDOW_CHOICES = ["7", "14", "30", "60"] as const;
export type ResponseWindow = (typeof RESPONSE_WINDOW_CHOICES)[number];
export const DEFAULT_RESPONSE_WINDOW: ResponseWindow = "14";

export function responseWindowOf(value: string | null | undefined): ResponseWindow {
  return RESPONSE_WINDOW_CHOICES.find((choice) => choice === value) ?? DEFAULT_RESPONSE_WINDOW;
}

const sum = (values: readonly number[]): Paisa => addPaisa(...values.map((value) => paisa(value)));

/** Sum of the values that are known, or null when none is (margin hidden without cost rights). */
function knownSum(values: readonly (number | null)[]): Paisa | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0 ? null : sum(known);
}

export interface PromotionTotals {
  readonly costPaisa: Paisa;
  readonly salesPaisa: Paisa;
  readonly incrementalMarginPaisa: Paisa | null;
  readonly couponsRedeemed: number;
}

export function promotionTotals(rows: readonly PromotionEffectivenessRowDto[]): PromotionTotals {
  return {
    costPaisa: sum(rows.map((row) => row.costPaisa)),
    salesPaisa: sum(rows.map((row) => row.salesPaisa)),
    incrementalMarginPaisa: knownSum(rows.map((row) => row.incrementalMarginPaisa)),
    couponsRedeemed: rows.reduce((total, row) => total + row.couponsRedeemed, 0),
  };
}

export interface CampaignTotals {
  readonly sent: number;
  readonly responders: number;
  readonly costPaisa: Paisa;
  readonly revenuePaisa: Paisa;
}

export function campaignTotals(rows: readonly CampaignEffectivenessRowDto[]): CampaignTotals {
  return {
    sent: rows.reduce((total, row) => total + row.sent, 0),
    responders: rows.reduce((total, row) => total + row.responders, 0),
    costPaisa: sum(rows.map((row) => row.costPaisa)),
    revenuePaisa: sum(rows.map((row) => row.revenuePaisa)),
  };
}

const BP_PER_UNIT = 10_000;
const RATIO_DIGITS = 2;

/** Revenue per taka spent: "৳4.25 per ৳1", or "—" when nothing was spent. */
export function returnText(revenuePerCostBp: number | null): string {
  if (revenuePerCostBp === null) return "—";
  return `৳${(revenuePerCostBp / BP_PER_UNIT).toFixed(RATIO_DIGITS)} per ৳1`;
}
