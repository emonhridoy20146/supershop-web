import {
  addBusinessDays,
  businessDateOf,
  businessDaysBetween,
  formatPercentBp,
  formatQty,
  milliQty,
  PORTAL_INSIGHT_MAX_DAYS,
  PORTAL_SELL_THROUGH_DEFAULT_DAYS,
  PORTAL_SELL_THROUGH_MAX_DAYS,
  type OrderProposalDecision,
  type PortalForecastRowDto,
  type PortalSellThroughDayDto,
} from "@supershop/shared";

/**
 * 7.E13 (D-211): the supplier portal's insights — sell-through and near-expiry (SUP-11),
 * promotion results and bill-back claims (SUP-12), the scorecard (SUP-15) and the shared
 * forecast and order plan (SUP-18). Periods, percentages and the tables' shapes.
 */

export const INSIGHT_PATHS = {
  sellThrough: "/supplier/sell-through",
  promotions: "/supplier/promotions",
  claims: "/supplier/claims",
  scorecard: "/supplier/scorecard",
  forecast: "/supplier/forecast",
} as const;

export function claimHref(id: string): string {
  return `${INSIGHT_PATHS.claims}/${encodeURIComponent(id)}`;
}

export interface Period {
  readonly from: string;
  readonly to: string;
}

/** The last `days` days up to today. */
export function lastDays(days: number, today: Date = new Date()): Period {
  const to = businessDateOf(today);
  return { from: addBusinessDays(to, 1 - days), to };
}

export const SELL_THROUGH_DEFAULT = (): Period => lastDays(PORTAL_SELL_THROUGH_DEFAULT_DAYS);
/** A year back, the most the promotion results and the scorecard look at. */
export const YEAR_DEFAULT = (): Period => lastDays(PORTAL_INSIGHT_MAX_DAYS);
const QUARTER_FOR_SCORECARD = 90;
export const SCORECARD_DEFAULT = (): Period => lastDays(QUARTER_FOR_SCORECARD);

/** The same check the API makes, said before asking: ordered, and not longer than `maxDays`. */
export function periodProblem(period: Period, maxDays: number): string | undefined {
  if (period.to < period.from) return "The period ends before it starts";
  if (businessDaysBetween(period.from, period.to) >= maxDays)
    return `Choose at most ${maxDays} days`;
  return undefined;
}

export const SELL_THROUGH_MAX = PORTAL_SELL_THROUGH_MAX_DAYS;
export const INSIGHT_MAX = PORTAL_INSIGHT_MAX_DAYS;

/** "42.5%", "−12%" (uplift can fall), or "—" when there is nothing to measure. */
export function percentText(bp: number | null): string {
  if (bp === null) return "—";
  return bp < 0 ? `−${formatPercentBp(-bp)}%` : `${formatPercentBp(bp)}%`;
}

/** "+18%" for an uplift, "−5%" for a fall, "—" without a baseline. */
export function upliftText(bp: number | null): string {
  if (bp === null) return "—";
  return bp > 0 ? `+${percentText(bp)}` : percentText(bp);
}

export function qtyText(milli: number, unitCode?: string): string {
  const qty = formatQty(milliQty(milli));
  return unitCode ? `${qty} ${unitCode}` : qty;
}

/** The days of the period with their net units, all branches together, oldest first. */
export function dailyTotals(
  days: readonly PortalSellThroughDayDto[],
): { date: string; netMilli: number; soldMilli: number; returnedMilli: number }[] {
  const byDate = new Map<string, { netMilli: number; soldMilli: number; returnedMilli: number }>();
  days.forEach((day) => {
    const total = byDate.get(day.date) ?? { netMilli: 0, soldMilli: 0, returnedMilli: 0 };
    byDate.set(day.date, {
      netMilli: total.netMilli + day.netMilli,
      soldMilli: total.soldMilli + day.soldMilli,
      returnedMilli: total.returnedMilli + day.returnedMilli,
    });
  });
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, total]) => ({ date, ...total }));
}

/** The forecast's dates as table columns (every row has the same days). */
export function forecastDates(rows: readonly PortalForecastRowDto[]): string[] {
  return [...new Set(rows.flatMap((row) => row.days.map((day) => day.date)))].sort();
}

export function forecastQty(row: PortalForecastRowDto, date: string): number {
  return row.days.find((day) => day.date === date)?.qtyMilli ?? 0;
}

/** How the buyer's decision on a planned line reads to the supplier. */
export const PLAN_DECISION_LABELS: Readonly<Record<OrderProposalDecision, string>> = {
  auto: "Planned",
  pending: "Being reviewed",
  accepted: "Agreed by the buyer",
  rejected: "Dropped",
};

export const PLAN_DECISION_TONES: Readonly<
  Record<OrderProposalDecision, "neutral" | "warning" | "success">
> = {
  auto: "neutral",
  pending: "warning",
  accepted: "success",
  rejected: "neutral",
};

/** Days left before expiry, said plainly. */
export function expiryText(daysLeft: number): string {
  if (daysLeft < 0) return `Expired ${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago`;
  if (daysLeft === 0) return "Expires today";
  return `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
}

const ONE_WEEK = 7;
const TWO_WEEKS = 14;
const FOUR_WEEKS = 28;
const ONE_MONTH = 30;
const TWO_MONTHS = 60;
const THREE_MONTHS = 90;
export const FORECAST_DAY_CHOICES = [ONE_WEEK, TWO_WEEKS, FOUR_WEEKS] as const;
export const EXPIRY_DAY_CHOICES = [
  ONE_WEEK,
  TWO_WEEKS,
  ONE_MONTH,
  TWO_MONTHS,
  THREE_MONTHS,
] as const;
