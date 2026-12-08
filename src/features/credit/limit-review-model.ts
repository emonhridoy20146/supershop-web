import {
  CREDIT_LIMIT_REASON_LABELS,
  divRoundHalfUp,
  formatBDT,
  formatPercentBp,
  paisa,
  type CreditLimitAction,
  type CreditLimitReviewDto,
  type CreditReviewFacts,
} from "@supershop/shared";

/**
 * CRD-21 (D-198): reading the limit review suggestions. A person decides: applying one is the
 * ordinary limit change, with its reason and history.
 */

export const LIMIT_ACTION_LABELS: Readonly<Record<CreditLimitAction, string>> = {
  raise: "Raise",
  lower: "Lower",
  keep: "Keep",
};

export const LIMIT_ACTION_TONES: Readonly<
  Record<CreditLimitAction, "success" | "warning" | "neutral">
> = {
  raise: "success",
  lower: "warning",
  keep: "neutral",
};

/** "Uses most of the limit and pays on time; …". */
export function reasonsText(reasons: CreditLimitReviewDto["reasons"]): string {
  return reasons.map((reason) => CREDIT_LIMIT_REASON_LABELS[reason]).join("; ");
}

/** "৳50,000.00 → ৳62,500.00", or the limit alone when it stays. */
export function changeText(
  review: Pick<CreditLimitReviewDto, "limitPaisa" | "suggestedLimitPaisa">,
): string {
  const now = formatBDT(paisa(review.limitPaisa));
  if (review.suggestedLimitPaisa === review.limitPaisa) return now;
  return `${now} → ${formatBDT(paisa(review.suggestedLimitPaisa))}`;
}

const MAX_REASON = 300;
const BASIS_POINTS = 10_000n;

/** The reason kept in the limit history when a suggestion is applied (at most 300 characters). */
export function limitChangeReason(
  review: Pick<CreditLimitReviewDto, "reasons" | "from" | "to">,
): string {
  return `Limit review ${review.from} to ${review.to}: ${reasonsText(review.reasons)}`.slice(
    0,
    MAX_REASON,
  );
}

/** The highest balance as a share of the limit, "85%"; null without a limit. */
export function peakShareText(
  facts: Pick<CreditReviewFacts, "peakBalancePaisa" | "limitPaisa">,
): string | null {
  if (facts.limitPaisa <= 0) return null;
  const bp = divRoundHalfUp(
    BigInt(facts.peakBalancePaisa) * BASIS_POINTS,
    BigInt(facts.limitPaisa),
  );
  return `${formatPercentBp(Number(bp))}%`;
}

/** "12 days on average", or why there is no figure. */
export function daysToPayText(facts: Pick<CreditReviewFacts, "avgDaysToPay">): string {
  if (facts.avgDaysToPay === null) return "Nothing paid in the period";
  return `${facts.avgDaysToPay} day${facts.avgDaysToPay === 1 ? "" : "s"} on average`;
}

/** "Always on time", or the latest a payment came. */
export function latestText(facts: Pick<CreditReviewFacts, "maxDaysLate">): string {
  if (facts.maxDaysLate <= 0) return "Always on time";
  return `Up to ${facts.maxDaysLate} day${facts.maxDaysLate === 1 ? "" : "s"} late`;
}
