import {
  addBusinessDays,
  analyticsPeriodRange,
  nextAnalyticsRunOn,
  type AnalyticsFrequency,
  type AnalyticsPeriod,
  type AnalyticsSavedQuery,
  type AnalyticsScheduleDto,
} from "@supershop/shared";
import { z } from "zod";

/** BIZ-02: a saved question e-mailed as a spreadsheet on a schedule, as the form holds it. */
export interface ScheduleForm {
  readonly name: string;
  readonly period: AnalyticsPeriod;
  readonly frequency: AnalyticsFrequency;
  /** "" or "0" (Sunday) … "6" (Saturday). */
  readonly weekday: string;
  /** "" or "1" … "28". */
  readonly monthDay: string;
  /** Addresses separated by commas, spaces or new lines. */
  readonly recipients: string;
  readonly isActive: boolean;
}

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const FREQUENCY_LABELS: Readonly<Record<AnalyticsFrequency, string>> = {
  daily: "Every day",
  weekly: "Once a week",
  monthly: "Once a month",
};

export const MAX_RECIPIENTS = 20;
export const LAST_MONTH_DAY = 28;
/** Saturday: the first day of the Bangladesh working week. */
const SATURDAY = 6;

export function emptySchedule(name = ""): ScheduleForm {
  return {
    name,
    period: "last_week",
    frequency: "weekly",
    weekday: String(SATURDAY),
    monthDay: "",
    recipients: "",
    isActive: true,
  };
}

export function scheduleForm(schedule: AnalyticsScheduleDto): ScheduleForm {
  return {
    name: schedule.name,
    period: schedule.period,
    frequency: schedule.frequency,
    weekday: schedule.weekday === null ? "" : String(schedule.weekday),
    monthDay: schedule.monthDay === null ? "" : String(schedule.monthDay),
    recipients: schedule.recipients.join("\n"),
    isActive: schedule.isActive,
  };
}

/** The addresses typed, in order, as written. */
export function recipientsOf(text: string): string[] {
  // Split on any run of commas, semicolons or white space: matches ", " in "a@x.bd, b@x.bd" and
  // the new line in "a@x.bd\nb@x.bd"; does not match inside "a.b@x.bd".
  // https://regex101.com/?regex=%5B%5Cs%2C%3B%5D%2B&testString=a%40x.bd%2C%20b%40x.bd
  return text.split(/[\s,;]+/).filter((part) => part !== "");
}

const emailSchema = z.email();

function numberOrNull(value: string): number | null {
  return value === "" ? null : Number(value);
}

/** The day fields that apply to the frequency: the others are cleared. */
function timingOf(form: ScheduleForm) {
  return {
    frequency: form.frequency,
    weekday: form.frequency === "weekly" ? numberOrNull(form.weekday) : null,
    monthDay: form.frequency === "monthly" ? numberOrNull(form.monthDay) : null,
  };
}

export type ScheduleProblems = Partial<
  Record<"name" | "recipients" | "weekday" | "monthDay", string>
>;

function recipientProblem(addresses: readonly string[]): string | undefined {
  if (addresses.length === 0) return "Add at least one e-mail address";
  if (addresses.length > MAX_RECIPIENTS) return `Send to at most ${MAX_RECIPIENTS} addresses`;
  const wrong = addresses.filter((address) => !emailSchema.safeParse(address).success);
  if (wrong.length > 0) return `Not an e-mail address: ${wrong.join(", ")}`;
  const lower = addresses.map((address) => address.toLowerCase());
  if (new Set(lower).size !== lower.length) return "An address is listed twice";
  return undefined;
}

export function scheduleProblems(form: ScheduleForm): ScheduleProblems {
  const timing = timingOf(form);
  const entries: [keyof ScheduleProblems, string | undefined][] = [
    ["name", form.name.trim() === "" ? "Give the email a name" : undefined],
    ["recipients", recipientProblem(recipientsOf(form.recipients))],
    [
      "weekday",
      form.frequency === "weekly" && timing.weekday === null
        ? "Choose the day of the week"
        : undefined,
    ],
    [
      "monthDay",
      form.frequency === "monthly" && timing.monthDay === null
        ? "Choose the day of the month"
        : undefined,
    ],
  ];
  return Object.fromEntries(entries.filter((entry) => entry[1] !== undefined));
}

/** The body of `POST /analytics/schedules`. */
export function scheduleBody(id: string, form: ScheduleForm, query: AnalyticsSavedQuery) {
  return {
    id,
    name: form.name.trim(),
    query,
    period: form.period,
    ...timingOf(form),
    recipients: recipientsOf(form.recipients),
    isActive: form.isActive,
  };
}

/** The body of `PATCH /analytics/schedules/:id` (the question changes on its own). */
export function scheduleChanges(form: ScheduleForm) {
  return {
    name: form.name.trim(),
    period: form.period,
    ...timingOf(form),
    recipients: recipientsOf(form.recipients),
    isActive: form.isActive,
  };
}

/** "Every Saturday", "Every month on day 5". */
export function timingText(timing: {
  readonly frequency: AnalyticsFrequency;
  readonly weekday: number | null;
  readonly monthDay: number | null;
}): string {
  if (timing.frequency === "weekly")
    return `Every ${WEEKDAY_NAMES[timing.weekday ?? SATURDAY] ?? "week"}`;
  if (timing.frequency === "monthly") return `Every month on day ${timing.monthDay ?? 1}`;
  return "Every day";
}

/**
 * When the first email would go and the days it would cover (the server sets the real date; an
 * email sends at 07:15 with whole days before the run day).
 */
export function firstRunPreview(
  form: ScheduleForm,
  today: string,
): { runOn: string; from: string; to: string } | null {
  const timing = timingOf(form);
  if (timing.frequency === "weekly" && timing.weekday === null) return null;
  if (timing.frequency === "monthly" && timing.monthDay === null) return null;
  const runOn = nextAnalyticsRunOn(timing, addBusinessDays(today, -1));
  return { runOn, ...analyticsPeriodRange(form.period, runOn) };
}
