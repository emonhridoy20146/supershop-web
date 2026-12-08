import {
  FORECAST_EVENT_RECURRENCE_LABELS,
  FORECAST_EVENT_RECURRENCES,
  forecastEventRuleShape,
  formatPercentBp,
  HIJRI_MONTH_NAMES,
  ruleProblems,
  type EventOccurrence,
  type ForecastCalendarDto,
  type ForecastDetailDto,
  type ForecastEventDto,
  type ForecastEventRecurrence,
  type ForecastEventRule,
  type HijriDate,
  type ForecastEventKind,
  type ForecastRowDto,
  type AssortmentAction,
} from "@supershop/shared";
import { readPercentBp } from "@/features/settings/config-fields";
import { formatDate } from "@/lib/format";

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

// The event form (BIZ-11, BIZ-12) -------------------------------------------------------------

export interface EventForm {
  readonly name: string;
  readonly kind: ForecastEventKind;
  readonly recurrence: ForecastEventRecurrence;
  /** `once`: the dates. */
  readonly startsOn: string;
  readonly endsOn: string;
  /** The rule's numbers as typed ("" when not used). */
  readonly hijriMonth: string;
  readonly hijriDay: string;
  readonly month: string;
  readonly dayOfMonth: string;
  readonly lengthDays: string;
  readonly uplift: string;
  /** BIZ-12: the build-up before the event and the wind-down after it. */
  readonly rampUpDays: string;
  readonly rampUp: string;
  readonly rampDownDays: string;
  readonly rampDown: string;
  /** Empty: every branch. */
  readonly branchIds: readonly string[];
  /** Empty: every product. */
  readonly categoryIds: readonly string[];
  readonly note: string;
  readonly isActive: boolean;
}

type RuleField =
  "startsOn" | "endsOn" | "hijriMonth" | "hijriDay" | "month" | "dayOfMonth" | "lengthDays";
type NumberField = Exclude<RuleField, "startsOn" | "endsOn">;
type RampDaysField = "rampUpDays" | "rampDownDays";

/** Which inputs each kind of date shows (the API's rule, shared `ruleProblems`, decides). */
export const RECURRENCE_FIELDS: Readonly<Record<ForecastEventRecurrence, readonly RuleField[]>> = {
  once: ["startsOn", "endsOn"],
  hijri: ["hijriMonth", "hijriDay", "lengthDays"],
  yearly: ["month", "dayOfMonth", "lengthDays"],
  monthly: ["dayOfMonth", "lengthDays"],
  dated: ["lengthDays"],
};

const NUMBER_FIELDS: readonly NumberField[] = [
  "hijriMonth",
  "hijriDay",
  "month",
  "dayOfMonth",
  "lengthDays",
];

export const RECURRENCE_OPTIONS = FORECAST_EVENT_RECURRENCES.map((recurrence) => ({
  value: recurrence,
  label: FORECAST_EVENT_RECURRENCE_LABELS[recurrence],
}));

export const HIJRI_MONTH_OPTIONS = HIJRI_MONTH_NAMES.map((name, index) => ({
  value: String(index + 1),
  label: name,
}));

const MONTHS_IN_YEAR = 12;
const LABEL_YEAR = 2000;
const monthName = (month: number) =>
  new Date(Date.UTC(LABEL_YEAR, month - 1, 1)).toLocaleString("en-GB", {
    month: "long",
    timeZone: "UTC",
  });

export const MONTH_OPTIONS = Array.from({ length: MONTHS_IN_YEAR }, (_, index) => ({
  value: String(index + 1),
  label: monthName(index + 1),
}));

export function emptyEvent(today: string): EventForm {
  return {
    name: "",
    kind: "festival",
    recurrence: "once",
    startsOn: today,
    endsOn: today,
    hijriMonth: "",
    hijriDay: "1",
    month: "",
    dayOfMonth: "1",
    lengthDays: "1",
    uplift: "",
    rampUpDays: "0",
    rampUp: "",
    rampDownDays: "0",
    rampDown: "",
    branchIds: [],
    categoryIds: [],
    note: "",
    isActive: true,
  };
}

const signedPercent = (bp: number) => `${bp < 0 ? "-" : ""}${formatPercentBp(Math.abs(bp))}`;
const numberText = (value: number | null, fallback: string) =>
  value === null ? fallback : String(value);
const percentOrEmpty = (bp: number) => (bp === 0 ? "" : signedPercent(bp));

export function eventForm(event: ForecastEventDto): EventForm {
  return {
    name: event.name,
    kind: event.kind,
    recurrence: event.recurrence,
    startsOn: event.startsOn ?? "",
    endsOn: event.endsOn ?? "",
    hijriMonth: numberText(event.hijriMonth, ""),
    hijriDay: numberText(event.hijriDay, "1"),
    month: numberText(event.month, ""),
    dayOfMonth: numberText(event.dayOfMonth, "1"),
    lengthDays: numberText(event.lengthDays, "1"),
    uplift: signedPercent(event.upliftBp),
    rampUpDays: String(event.rampUpDays),
    rampUp: percentOrEmpty(event.rampUpBp),
    rampDownDays: String(event.rampDownDays),
    rampDown: percentOrEmpty(event.rampDownBp),
    branchIds: (event.branches ?? []).map((branch) => branch.id),
    categoryIds: (event.categories ?? []).map((category) => category.id),
    note: event.note ?? "",
    isActive: event.isActive,
  };
}

export type EventProblems = Partial<
  Record<"name" | "uplift" | "note" | RuleField | RampDaysField | "rampUp" | "rampDown", string>
>;

/**
 * A typed whole number: "12" matches; "1.5", "-1" and "x" do not.
 * https://regex101.com/?regex=%5E%5Cd%2B%24&testString=12
 */
const WHOLE_NUMBER = /^\d+$/u;
const wholeOf = (text: string): number | null =>
  WHOLE_NUMBER.test(text.trim()) ? Number(text.trim()) : null;

const RANGE_TEXT: Readonly<Record<NumberField | RampDaysField, string>> = {
  hijriMonth: "Choose the Hijri month",
  hijriDay: "A day from 1 to 30",
  month: "Choose the month",
  dayOfMonth: "A day from 1 to 31",
  lengthDays: "From 1 to 60 days",
  rampUpDays: "From 0 to 30 days",
  rampDownDays: "From 0 to 30 days",
};

/** The rule as the API reads it: fields the recurrence does not use are empty. */
export function eventRule(form: EventForm): ForecastEventRule {
  const used = new Set<RuleField>(RECURRENCE_FIELDS[form.recurrence]);
  const number = (field: NumberField) => (used.has(field) ? wholeOf(form[field]) : null);
  return {
    recurrence: form.recurrence,
    startsOn: used.has("startsOn") && form.startsOn ? form.startsOn : null,
    endsOn: used.has("endsOn") && form.endsOn ? form.endsOn : null,
    hijriMonth: number("hijriMonth"),
    hijriDay: number("hijriDay"),
    month: number("month"),
    dayOfMonth: number("dayOfMonth"),
    lengthDays: number("lengthDays"),
    upliftBp: parseUplift(form.uplift) ?? 0,
    rampUpDays: wholeOf(form.rampUpDays) ?? 0,
    rampUpBp: form.rampUp.trim() === "" ? 0 : (parseUplift(form.rampUp) ?? 0),
    rampDownDays: wholeOf(form.rampDownDays) ?? 0,
    rampDownBp: form.rampDown.trim() === "" ? 0 : (parseUplift(form.rampDown) ?? 0),
  };
}

function upliftProblem(text: string): string | null {
  const uplift = parseUplift(text);
  if (uplift === null) return "Write the change as a percentage, e.g. 40 or -20";
  if (uplift < UPLIFT_MIN_BP || uplift > UPLIFT_MAX_BP) return "From −90 % to +500 %";
  return null;
}

const optionalUpliftProblem = (text: string) => (text.trim() === "" ? null : upliftProblem(text));

/** A typed number that is not whole or out of range, by field. */
function numberProblems(form: EventForm): EventProblems {
  const used = RECURRENCE_FIELDS[form.recurrence].filter(
    (field): field is NumberField => field !== "startsOn" && field !== "endsOn",
  );
  const fields: readonly (NumberField | RampDaysField)[] = [...used, "rampUpDays", "rampDownDays"];
  return Object.fromEntries(
    fields
      .filter((field) => {
        const value = wholeOf(form[field]);
        return value === null || !forecastEventRuleShape[field].safeParse(value).success;
      })
      .map((field) => [field, RANGE_TEXT[field]]),
  );
}

/** The rule's ramp percentages are typed in the form's `rampUp` and `rampDown`. */
const PROBLEM_FIELDS: Readonly<Record<string, string>> = {
  rampUpBp: "rampUp",
  rampDownBp: "rampDown",
};

export function eventProblems(form: EventForm): EventProblems {
  const uplift = upliftProblem(form.uplift);
  const rampUp = optionalUpliftProblem(form.rampUp);
  const rampDown = optionalUpliftProblem(form.rampDown);
  const rule = Object.fromEntries(
    ruleProblems(eventRule(form))
      .reverse()
      .map((problem) => [PROBLEM_FIELDS[problem.path] ?? problem.path, problem.message]),
  );
  return {
    ...rule,
    ...numberProblems(form),
    ...(form.name.trim() === "" ? { name: "Give the event a name" } : {}),
    ...(form.name.trim().length > NAME_MAX ? { name: `At most ${NAME_MAX} characters` } : {}),
    ...(uplift === null ? {} : { uplift }),
    ...(rampUp === null ? {} : { rampUp }),
    ...(rampDown === null ? {} : { rampDown }),
    ...(form.note.length > NOTE_MAX ? { note: `At most ${NOTE_MAX} characters` } : {}),
  };
}

const listOrNull = (ids: readonly string[]) => (ids.length === 0 ? null : [...ids]);

/** The create body; call only without problems. */
export function eventBody(id: string, form: EventForm) {
  return {
    id,
    name: form.name.trim(),
    kind: form.kind,
    ...eventRule(form),
    branchIds: listOrNull(form.branchIds),
    categoryIds: listOrNull(form.categoryIds),
    note: form.note.trim() === "" ? null : form.note.trim(),
    isActive: form.isActive,
  };
}

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

const RULE_KEYS = ["recurrence", ...NUMBER_FIELDS, "startsOn", "endsOn"] as const;
const RAMP_KEYS = ["upliftBp", "rampUpDays", "rampUpBp", "rampDownDays", "rampDownBp"] as const;

/**
 * The PATCH body: only what changed (empty when nothing did). A change to when the event falls
 * sends the whole rule, since the API checks it as a whole.
 */
export function eventChanges(event: ForecastEventDto, form: EventForm): Record<string, unknown> {
  const before = eventForm(event);
  const body = eventBody(event.id, form);
  const ruleChanged = RULE_KEYS.some((key) => body[key] !== event[key]);
  const rule = ruleChanged ? Object.fromEntries(RULE_KEYS.map((key) => [key, body[key]])) : {};
  const ramps = Object.fromEntries(
    RAMP_KEYS.filter((key) => body[key] !== event[key]).map((key) => [key, body[key]]),
  );
  return {
    ...(body.name === event.name ? {} : { name: body.name }),
    ...(form.kind === event.kind ? {} : { kind: form.kind }),
    ...rule,
    ...ramps,
    ...(sameIds(before.branchIds, form.branchIds) ? {} : { branchIds: body.branchIds }),
    ...(sameIds(before.categoryIds, form.categoryIds) ? {} : { categoryIds: body.categoryIds }),
    ...(body.note === event.note ? {} : { note: body.note }),
    ...(form.isActive === event.isActive ? {} : { isActive: form.isActive }),
  };
}

// Reading an event ------------------------------------------------------------------------------

const daysText = (days: number) => `${days} day${days === 1 ? "" : "s"}`;

/** "8 Mar 2027", or "8 Mar 2027 to 12 Mar 2027". */
export function dateRangeText(startsOn: string, endsOn: string): string {
  return startsOn === endsOn
    ? formatDate(startsOn)
    : `${formatDate(startsOn)} to ${formatDate(endsOn)}`;
}

const hijriMonthName = (month: number | null) =>
  month === null ? "" : (HIJRI_MONTH_NAMES[month - 1] ?? "");

/** When an event falls, in words: its dates, or how it recurs. */
export function whenText(rule: ForecastEventRule): string {
  const length = daysText(rule.lengthDays ?? 1);
  if (rule.recurrence === "once")
    return rule.startsOn && rule.endsOn ? dateRangeText(rule.startsOn, rule.endsOn) : "No dates";
  if (rule.recurrence === "hijri")
    return `From ${rule.hijriDay ?? 1} ${hijriMonthName(rule.hijriMonth)} · ${length} · every Hijri year`;
  if (rule.recurrence === "yearly")
    return `From ${rule.dayOfMonth ?? 1} ${monthName(rule.month ?? 1)} · ${length} · every year`;
  if (rule.recurrence === "monthly")
    return `From day ${rule.dayOfMonth ?? 1} · ${length} · every month`;
  return `${length} · dates entered each year`;
}

export const OCCURRENCE_SOURCE_LABELS: Readonly<Record<EventOccurrence["source"], string>> = {
  computed: "Expected",
  confirmed: "Confirmed",
};

/** "30 Mar 2027 to 1 Apr 2027 (expected)", or "None in the next year". */
export function nextText(next: EventOccurrence | null): string {
  if (!next) return "None in the next year";
  return `${dateRangeText(next.startsOn, next.endsOn)} (${OCCURRENCE_SOURCE_LABELS[next.source].toLowerCase()})`;
}

/** "7 days building to +20%", "3 days settling from −20%", or "None". */
export function rampText(direction: "up" | "down", days: number, bp: number): string {
  if (days === 0) return "None";
  return direction === "up"
    ? `${daysText(days)} building to ${upliftText(bp)}`
    : `${daysText(days)} settling from ${upliftText(bp)}`;
}

const MONTH_KEY_LENGTH = 7;
const YEAR_KEY_LENGTH = 4;

/** A cycle as people say it: "1448 AH", "2027", "December 2026", or "This event". */
export function cycleText(cycle: string, recurrence: ForecastEventRecurrence): string {
  if (cycle === "once") return "This event";
  if (recurrence === "hijri") return `${cycle} AH`;
  if (cycle.length === MONTH_KEY_LENGTH) {
    const month = Number(cycle.slice(YEAR_KEY_LENGTH + 1));
    return `${monthName(month)} ${cycle.slice(0, YEAR_KEY_LENGTH)}`;
  }
  return cycle;
}

/** "1 Ramadan 1448 AH". */
export function hijriText(date: HijriDate): string {
  return `${date.day} ${hijriMonthName(date.month)} ${date.year} AH`;
}

/** Confirmed dates must keep start before end. */
export function datesProblem(startsOn: string, endsOn: string): string | null {
  if (!startsOn || !endsOn) return "Choose both days";
  return endsOn < startsOn ? "The event ends before it starts" : null;
}

// The calendar (BIZ-11, BIZ-12) -----------------------------------------------------------------

export const CALENDAR_DAY_CHOICES = [
  { value: "90", label: "Next 3 months" },
  { value: "180", label: "Next 6 months" },
  { value: "365", label: "Next 12 months" },
] as const;

type CalendarEvent = ForecastCalendarDto["events"][number];
export type CalendarRow = CalendarEvent["occurrences"][number] & {
  readonly event: Omit<CalendarEvent, "occurrences" | "missingCycles">;
};

/** Every occurrence in the window, by first day, grouped by month ("December 2026"). */
export function calendarMonths(
  calendar: ForecastCalendarDto,
): { key: string; label: string; rows: CalendarRow[] }[] {
  const rows = calendar.events
    .flatMap((event) =>
      event.occurrences.map((occurrence) => ({
        ...occurrence,
        event: {
          id: event.id,
          name: event.name,
          kind: event.kind,
          recurrence: event.recurrence,
          isActive: event.isActive,
        },
      })),
    )
    .sort(
      (a, b) => a.startsOn.localeCompare(b.startsOn) || a.event.name.localeCompare(b.event.name),
    );
  const keys = [...new Set(rows.map((row) => row.startsOn.slice(0, MONTH_KEY_LENGTH)))];
  return keys.map((key) => ({
    key,
    label: cycleText(key, "monthly"),
    rows: rows.filter((row) => row.startsOn.startsWith(key)),
  }));
}

/** Years of `dated` events that still need their dates. */
export function missingDates(calendar: ForecastCalendarDto) {
  return calendar.events.flatMap((event) =>
    event.missingCycles.map((cycle) => ({ eventId: event.id, name: event.name, cycle })),
  );
}

const LIFT_MAX_BP = 50_000;

/** A promotion's lift as typed: empty means learnt from past promotions. */
export function liftProblem(text: string): string | null {
  if (text.trim() === "") return null;
  const bp = readPercentBp(text.trim());
  if (Number.isNaN(bp)) return "Write the lift as a percentage, e.g. 25";
  return bp > LIFT_MAX_BP ? "At most 500 %" : null;
}

export const liftValue = (text: string): number | null =>
  text.trim() === "" ? null : readPercentBp(text.trim());

/** "+25% (set)" or "Learnt from past promotions". */
export const promotionLiftText = (bp: number | null) =>
  bp === null ? "Learnt from past promotions" : `${upliftText(bp)} (set)`;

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
