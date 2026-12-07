import type { CustomerInsightsDto } from "@supershop/shared";

/** MKT-11: words for the customer 360 view's buying pattern. */

const MS_PER_DAY = 86_400_000;

/** Whether the customer has bought anything we can describe. */
export function hasPattern(insights: CustomerInsightsDto): boolean {
  return insights.lastVisitOn !== null || insights.lifetimeValuePaisa > 0;
}

/** Whole days between two business dates ("yyyy-mm-dd"). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY);
}

/** "Today", "Yesterday", "12 days ago", or null when they have never visited. */
export function lastVisitText(lastVisitOn: string | null, today: string): string | null {
  if (lastVisitOn === null) return null;
  const days = daysBetween(lastVisitOn, today);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days.toLocaleString("en-US")} days ago`;
}

/** "3 in 30 days · 9 in 90 · 40 in a year". */
export function visitsText(visits: CustomerInsightsDto["visits"]): string {
  const count = (value: number) => value.toLocaleString("en-US");
  return `${count(visits.days30)} in 30 days · ${count(visits.days90)} in 90 · ${count(visits.days365)} in a year`;
}
