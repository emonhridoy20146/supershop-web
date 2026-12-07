import {
  formatPercentBp,
  type ForecastDetailDto,
  type ForecastEventDto,
  type ForecastEventKind,
  type ForecastRowDto,
  type AssortmentAction,
} from "@supershop/shared";
import { readPercentBp } from "@/features/settings/config-fields";

/**
 * BIZ-03, 04, 05, 11: what the forecast, event, assortment and affinity screens work out before
 * showing it. Percentages are basis points; quantities milli-units; no arithmetic in components.
 */

const BP_PER_UNIT = 10_000;
const UPLIFT_MIN_BP = -9_000;
const UPLIFT_MAX_BP = 50_000;
const NAME_MAX = 80;
const NOTE_MAX = 500;
const LIFT_DECIMALS = 2;

/** A signed change: "+30%", "−50%", or "No change". */
export function upliftText(bp: number): string {
  if (bp === 0) return "No change";
  return `${bp > 0 ? "+" : "−"}${formatPercentBp(Math.abs(bp))}%`;
}

/**
 * A typed signed percentage — "30", "+30", "-50" or "−50 %" — as basis points; null when it is
 * not one. The sign is read off first; the rest is an ordinary percentage.
 */
// A leading sign: matches "−50" or "+30", not "30" or "5-". https://regex101.com/?regex=%5E%5B%2B%E2%88%92-%5D&testString=%E2%88%9250
const SIGN = /^[+−-]/;

export function parseUplift(text: string): number | null {
  // Spaces anywhere go: "- 50 %" → "-50%". https://regex101.com/?regex=%5Cs%2B&testString=-%2050%20%25
  const trimmed = text.replace(/\s+/g, "");
  const negative = trimmed.startsWith("-") || trimmed.startsWith("−");
  const value = readPercentBp(trimmed.replace(SIGN, ""));
  if (Number.isNaN(value)) return null;
  return negative ? -value : value;
}

/** Lift as a multiple of chance: 23 500 bp → "2.35×". */
export function liftText(liftBp: number): string {
  return `${(liftBp / BP_PER_UNIT).toFixed(LIFT_DECIMALS)}×`;
}

/** How far off the forecast has been: "Off by 23%" (WAPE), or null with no sales to judge by. */
export function accuracyText(wapeBp: number | null): string | null {
  return wapeBp === null ? null : `Off by ${formatPercentBp(wapeBp)}%`;
}

/** Which way it leans: "Too high by 5%", "Too low by 5%", "Even". */
export function biasText(biasBp: number | null): string | null {
  if (biasBp === null) return null;
  if (biasBp === 0) return "Even";
  return `${biasBp > 0 ? "Too high" : "Too low"} by ${formatPercentBp(Math.abs(biasBp))}%`;
}

/** Today's stock runs out inside the days looked at. */
export function runsShort(row: Pick<ForecastRowDto, "coverDays">, days: number): boolean {
  return row.coverDays !== null && row.coverDays < days;
}

/** The days a forecast list totals: a week to three months. */
export const FORECAST_DAY_CHOICES = ["7", "14", "30", "60", "90"] as const;

/** Chart geometry for the detail: each past day's actual and forecast as 0–100 of the largest. */
export function historyBars(history: ForecastDetailDto["history"]) {
  const top = Math.max(0, ...history.flatMap((day) => [day.actualMilli, day.forecastMilli ?? 0]));
  const PERCENT = 100;
  const scale = (value: number) => (top <= 0 ? 0 : Math.round((value / top) * PERCENT));
  return history.map((day) => ({
    ...day,
    actualPercent: scale(day.actualMilli),
    forecastPercent: day.forecastMilli === null ? null : scale(day.forecastMilli),
  }));
}

/** Anything to draw: a day that sold, or one that had a forecast. */
export function hasHistory(history: ForecastDetailDto["history"]): boolean {
  return history.some((day) => day.actualMilli !== 0 || day.forecastMilli !== null);
}

/** Upcoming days' bars, scaled to the busiest. */
export function dayBars(days: ForecastDetailDto["days"]) {
  const top = Math.max(0, ...days.map((day) => day.qtyMilli));
  const PERCENT = 100;
  return days.map((day) => ({
    ...day,
    percent: top <= 0 ? 0 : Math.round((day.qtyMilli / top) * PERCENT),
  }));
}

/** Why a day differs from the usual: its weekday, events, a promotion. */
export function dayReasons(day: ForecastDetailDto["days"][number]): string[] {
  return [
    ...(day.weekdayIndexBp === BP_PER_UNIT
      ? []
      : [`Weekday ${upliftText(day.weekdayIndexBp - BP_PER_UNIT)}`]),
    ...day.eventNames.map(
      (name) => `${name}${day.eventUpliftBp === 0 ? "" : ` ${upliftText(day.eventUpliftBp)}`}`,
    ),
    ...(day.onPromotion ? [`On promotion ${upliftText(day.promotionUpliftBp)}`] : []),
  ];
}

// The event form (BIZ-11) ---------------------------------------------------------------------

export interface EventForm {
  readonly name: string;
  readonly kind: ForecastEventKind;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly uplift: string;
  /** Empty: every branch. */
  readonly branchIds: readonly string[];
  /** Empty: every product. */
  readonly categoryIds: readonly string[];
  readonly note: string;
  readonly isActive: boolean;
}

export function emptyEvent(today: string): EventForm {
  return {
    name: "",
    kind: "festival",
    startsOn: today,
    endsOn: today,
    uplift: "",
    branchIds: [],
    categoryIds: [],
    note: "",
    isActive: true,
  };
}

export function eventForm(event: ForecastEventDto): EventForm {
  return {
    name: event.name,
    kind: event.kind,
    startsOn: event.startsOn,
    endsOn: event.endsOn,
    uplift: `${event.upliftBp < 0 ? "-" : ""}${formatPercentBp(Math.abs(event.upliftBp))}`,
    branchIds: (event.branches ?? []).map((branch) => branch.id),
    categoryIds: (event.categories ?? []).map((category) => category.id),
    note: event.note ?? "",
    isActive: event.isActive,
  };
}

export type EventProblems = Partial<Record<"name" | "endsOn" | "uplift" | "note", string>>;

function upliftProblem(text: string): string | null {
  const uplift = parseUplift(text);
  if (uplift === null) return "Write the change as a percentage, e.g. 40 or -20";
  if (uplift < UPLIFT_MIN_BP || uplift > UPLIFT_MAX_BP) return "From −90 % to +500 %";
  return null;
}

export function eventProblems(form: EventForm): EventProblems {
  const uplift = upliftProblem(form.uplift);
  const problems: EventProblems = {
    ...(form.name.trim() === "" ? { name: "Give the event a name" } : {}),
    ...(form.name.trim().length > NAME_MAX ? { name: `At most ${NAME_MAX} characters` } : {}),
    ...(form.endsOn < form.startsOn ? { endsOn: "The event ends before it starts" } : {}),
    ...(uplift === null ? {} : { uplift }),
    ...(form.note.length > NOTE_MAX ? { note: `At most ${NOTE_MAX} characters` } : {}),
  };
  return problems;
}

const listOrNull = (ids: readonly string[]) => (ids.length === 0 ? null : [...ids]);

/** The create body; call only without problems. */
export function eventBody(id: string, form: EventForm) {
  return {
    id,
    name: form.name.trim(),
    kind: form.kind,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    upliftBp: parseUplift(form.uplift) ?? 0,
    branchIds: listOrNull(form.branchIds),
    categoryIds: listOrNull(form.categoryIds),
    note: form.note.trim() === "" ? null : form.note.trim(),
    isActive: form.isActive,
  };
}

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** The PATCH body: only what changed (empty when nothing did). */
export function eventChanges(event: ForecastEventDto, form: EventForm): Record<string, unknown> {
  const before = eventForm(event);
  const body = eventBody(event.id, form);
  return {
    ...(body.name === event.name ? {} : { name: body.name }),
    ...(form.kind === event.kind ? {} : { kind: form.kind }),
    ...(form.startsOn === event.startsOn ? {} : { startsOn: form.startsOn }),
    ...(form.endsOn === event.endsOn ? {} : { endsOn: form.endsOn }),
    ...(body.upliftBp === event.upliftBp ? {} : { upliftBp: body.upliftBp }),
    ...(sameIds(before.branchIds, form.branchIds) ? {} : { branchIds: body.branchIds }),
    ...(sameIds(before.categoryIds, form.categoryIds) ? {} : { categoryIds: body.categoryIds }),
    ...(body.note === event.note ? {} : { note: body.note }),
    ...(form.isActive === event.isActive ? {} : { isActive: form.isActive }),
  };
}

/** Where an event applies, in words. */
export function eventScope(event: Pick<ForecastEventDto, "branches" | "categories">): string {
  const where = event.branches
    ? event.branches.map((branch) => branch.name).join(", ")
    : "Every branch";
  const what = event.categories
    ? event.categories.map((category) => category.name).join(", ")
    : "every product";
  return `${where} · ${what}`;
}

/** What the upcoming days add up to. */
export function totalMilli(days: ForecastDetailDto["days"]): number {
  return days.reduce((sum, day) => sum + day.qtyMilli, 0);
}

/** The past days a detail can show next to their forecast. */
export const HISTORY_DAY_CHOICES = ["14", "28", "56", "90", "120"] as const;

/** BIZ-04: the review's suggestion, short, with its badge tone. */
export const ACTION_BADGES: Readonly<
  Record<
    AssortmentAction,
    { label: string; tone: "success" | "neutral" | "warning" | "destructive" }
  >
> = {
  expand: { label: "Expand", tone: "success" },
  keep: { label: "Keep", tone: "neutral" },
  review: { label: "Review", tone: "warning" },
  delist: { label: "Delist", tone: "destructive" },
};

/** BIZ-05: lift thresholds offered as a filter (10 000 = chance). */
export const LIFT_CHOICES = [
  { value: "", label: "Any lift" },
  { value: "15000", label: "1.5× or more" },
  { value: "20000", label: "2× or more" },
  { value: "30000", label: "3× or more" },
] as const;

export const PAIR_CHOICES = [
  { value: "", label: "Any number of bills" },
  { value: "5", label: "5 bills or more" },
  { value: "10", label: "10 bills or more" },
  { value: "20", label: "20 bills or more" },
  { value: "50", label: "50 bills or more" },
] as const;
