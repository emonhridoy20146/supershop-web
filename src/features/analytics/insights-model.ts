import {
  businessDaysBetween,
  CHURN_RISKS,
  COMPARE_WITH,
  formatPercentBp,
  isBusinessDate,
  LOSS_SUBJECTS,
  type ChurnRisk,
  type CompareWith,
  type LossSubject,
} from "@supershop/shared";
import { defaultExecutivePeriod } from "./executive-model";

/**
 * BIZ-06, 07, 09 and the category, price and customer insights: the state each screen keeps in
 * the address bar, and how its figures read. Rates and changes are basis points.
 */

export interface InsightPeriod {
  readonly from: string;
  readonly to: string;
  /** Empty: every branch the person may see. */
  readonly branchId: string;
}

const MAX_DAYS = 730;

/** The period from the address bar: the 30 days before today unless a valid one is given. */
export function parsePeriod(
  params: Partial<Record<"from" | "to" | "branch", string | null>>,
  today: string,
): InsightPeriod {
  const fallback = defaultExecutivePeriod(today);
  const from = params.from && isBusinessDate(params.from) ? params.from : fallback.from;
  const to = params.to && isBusinessDate(params.to) ? params.to : fallback.to;
  const valid = from <= to && businessDaysBetween(from, to) < MAX_DAYS;
  return {
    from: valid ? from : fallback.from,
    to: valid ? to : fallback.to,
    branchId: params.branch ?? "",
  };
}

/** The API query for a period (no branch: every branch in scope). */
export function periodQuery(period: InsightPeriod): Record<string, string> {
  return {
    from: period.from,
    to: period.to,
    ...(period.branchId ? { branchId: period.branchId } : {}),
  };
}

export function pick<T extends string>(list: readonly T[], value: string | null, fallback: T): T {
  return list.find((item) => item === value) ?? fallback;
}

export const lossSubjectOf = (value: string | null): LossSubject =>
  pick(LOSS_SUBJECTS, value, "cashier");
export const compareOf = (value: string | null): CompareWith =>
  pick(COMPARE_WITH, value, "previous_year");
export const riskOf = (value: string | null): ChurnRisk | "" =>
  CHURN_RISKS.find((risk) => risk === value) ?? "";

// Loss prevention (BIZ-06) ---------------------------------------------------------------------

const TYPICAL_RATIO_BP = 10_000;
const RATIO_DECIMALS = 1;
/** Score bands: 20 is typical; 35 and over is above usual; 50 and over needs a look. */
const SCORE_ABOVE = 35;
const SCORE_ALERT = 50;

export type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export function scoreBand(score: number): { label: string; tone: Tone } {
  if (score >= SCORE_ALERT) return { label: "Needs a look", tone: "destructive" };
  if (score >= SCORE_ABOVE) return { label: "Above usual", tone: "warning" };
  return { label: "Typical", tone: "neutral" };
}

/** A rate against everyone in view: "2.3× usual", "Usual", or null when nobody had any. */
export function ratioText(ratioBp: number | null): string | null {
  if (ratioBp === null) return null;
  if (ratioBp === TYPICAL_RATIO_BP) return "Usual";
  return `${(ratioBp / TYPICAL_RATIO_BP).toFixed(RATIO_DECIMALS)}× usual`;
}

/** Twice the usual rate or more is worth drawing the eye to. */
const HIGH_RATIO_BP = 20_000;
export function ratioHigh(ratioBp: number | null): boolean {
  return ratioBp !== null && ratioBp >= HIGH_RATIO_BP;
}

// Like-for-like and changes --------------------------------------------------------------------

/** "+12.5%", "−3%", "0%", or "—" without a base. */
export function changeText(bp: number | null): string {
  if (bp === null) return "—";
  if (bp === 0) return "0%";
  return `${bp > 0 ? "+" : "−"}${formatPercentBp(Math.abs(bp))}%`;
}

export function changeTone(bp: number | null): Tone {
  if (bp === null || bp === 0) return "neutral";
  return bp > 0 ? "success" : "destructive";
}

export const COMPARE_LABELS: Readonly<Record<CompareWith, string>> = {
  previous_year: "The same days a year earlier",
  previous_period: "The same number of days just before",
};

// Price elasticity ------------------------------------------------------------------------------

const CENTI = 100;
const ELASTICITY_DECIMALS = 2;

/** −150 → "−1.50": quantity moved 1.5 % for each 1 % of price. */
export function elasticityText(centi: number | null): string {
  if (centi === null) return "—";
  const value = (Math.abs(centi) / CENTI).toFixed(ELASTICITY_DECIMALS);
  return centi < 0 ? `−${value}` : value;
}

export const ELASTICITY_DAY_CHOICES = ["30", "60", "90", "180", "365"] as const;

// Cohorts (BIZ-09) ------------------------------------------------------------------------------

export const COHORT_MONTH_CHOICES = ["6", "12", "18", "24"] as const;

const ANY_BP = 1;
const TENTH_BP = 1_000;
const QUARTER_BP = 2_500;
const HALF_BP = 5_000;
/** Retention shading steps for the heat map: none, any, a tenth, a quarter, half or more. */
const RETENTION_STEPS_BP: readonly number[] = [ANY_BP, TENTH_BP, QUARTER_BP, HALF_BP];

export type RetentionLevel = "none" | "any" | "tenth" | "quarter" | "half";
const LEVELS: readonly RetentionLevel[] = ["none", "any", "tenth", "quarter", "half"];

export function retentionLevel(retentionBp: number): RetentionLevel {
  const passed = RETENTION_STEPS_BP.filter((step) => retentionBp >= step).length;
  return LEVELS[passed] ?? "none";
}

/** "2026-07" → "Jul 2026". */
export function monthLabel(month: string): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** The month offsets a cohort table shows: 0 … the longest any cohort has. */
export function cohortOffsets(
  rows: readonly { months: readonly { offset: number }[] }[],
): number[] {
  const longest = Math.max(0, ...rows.flatMap((row) => row.months.map((month) => month.offset)));
  return Array.from({ length: longest + 1 }, (_, index) => index);
}

// Churn -----------------------------------------------------------------------------------------

export const RISK_BADGES: Readonly<Record<ChurnRisk, { label: string; tone: Tone }>> = {
  low: { label: "As usual", tone: "success" },
  medium: { label: "Overdue", tone: "warning" },
  high: { label: "At risk", tone: "destructive" },
  lost: { label: "Lost", tone: "neutral" },
};

// Scorecards (SRM-06, WMS-12, HRM-12) ------------------------------------------------------------

const GOOD_SCORE = 80;
const FAIR_SCORE = 60;

/** A 0–100 scorecard score: 80+ good, 60+ fair, below that weak. */
export function scoreTone(score: number | null): Tone {
  if (score === null) return "neutral";
  if (score >= GOOD_SCORE) return "success";
  if (score >= FAIR_SCORE) return "warning";
  return "destructive";
}

const MINUTES_PER_HOUR = 60;

/** 125 → "2 h 5 min", 45 → "45 min", null → "—". */
export function minutesText(minutes: number | null): string {
  if (minutes === null) return "—";
  const hours = Math.trunc(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
