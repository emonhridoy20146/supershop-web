import { formatPercentBp } from "@supershop/shared";

/**
 * Settings stored as a small object of numbers and switches (BIZ-03 forecast, BIZ-04 classes,
 * SRM-06 supplier score weights). Each field is typed as text — a whole number or a percentage —
 * or turned on and off; the editor keeps what was typed and the schema judges the whole object.
 */
export type ConfigFieldKind = "int" | "signedInt" | "percent" | "switch";

export interface ConfigField {
  readonly key: string;
  readonly label: string;
  readonly kind: ConfigFieldKind;
}

export type ConfigKind =
  | "forecasting"
  | "assortmentRules"
  | "scoreWeights"
  | "darkStoreSla"
  | "courierRisk"
  | "dueReminders"
  | "healthThresholds"
  | "dataRetention";

export const CONFIG_SETTINGS: Readonly<Record<string, ConfigKind>> = {
  "inventory.forecasting": "forecasting",
  "inventory.assortmentRules": "assortmentRules",
  "purchasing.supplierScoreWeights": "scoreWeights",
  "online.darkStoreSla": "darkStoreSla",
  "online.courierRiskCheck": "courierRisk",
  "credit.dueReminders": "dueReminders",
  "security.healthThresholds": "healthThresholds",
  "security.dataRetention": "dataRetention",
};

export const CONFIG_FIELDS: Readonly<Record<ConfigKind, readonly ConfigField[]>> = {
  forecasting: [
    { key: "lookbackWeeks", label: "Weeks of sales history", kind: "int" },
    { key: "horizonDays", label: "Days ahead", kind: "int" },
    { key: "promotionUpliftBp", label: "Lift on promotion days (%)", kind: "percent" },
    { key: "feedReorder", label: "Reorder suggestions use the forecast", kind: "switch" },
    {
      key: "hijriAdjustDays",
      label: "Hijri dates: days to add for the local moon sighting (−2 to 2)",
      kind: "signedInt",
    },
    {
      key: "spikeFactor",
      label: "A one-off spike: a day above this many times a usual day",
      kind: "int",
    },
  ],
  assortmentRules: [
    { key: "windowWeeks", label: "Weeks of sales", kind: "int" },
    { key: "aShareBp", label: "A: first share of sales (%)", kind: "percent" },
    { key: "bShareBp", label: "B: up to share of sales (%)", kind: "percent" },
    { key: "xCvBp", label: "X: weekly demand varies under (%)", kind: "percent" },
    { key: "yCvBp", label: "Y: varies up to (%)", kind: "percent" },
  ],
  scoreWeights: [
    { key: "onTimeBp", label: "On-time delivery (%)", kind: "percent" },
    { key: "fillRateBp", label: "Fill rate (%)", kind: "percent" },
    { key: "qualityBp", label: "Quality: returns (%)", kind: "percent" },
    { key: "priceBp", label: "Price stability (%)", kind: "percent" },
    { key: "claimsBp", label: "Claims (%)", kind: "percent" },
  ],
  darkStoreSla: [
    { key: "acceptMinutes", label: "Waiting to be picked (minutes)", kind: "int" },
    { key: "pickMinutes", label: "Picking (minutes)", kind: "int" },
    { key: "handoverMinutes", label: "Waiting for a rider (minutes)", kind: "int" },
    {
      key: "scheduledLeadMinutes",
      label: "Slot orders: clock starts before (minutes)",
      kind: "int",
    },
  ],
  courierRisk: [
    { key: "enabled", label: "Check the customer's phone before a COD parcel", kind: "switch" },
    {
      key: "highBelowBp",
      label: "High risk below this share of parcels delivered (%)",
      kind: "percent",
    },
    { key: "minParcels", label: "Parcels needed before a record counts", kind: "int" },
    { key: "reuseHours", label: "Reuse a check for (hours, 0 = always ask)", kind: "int" },
  ],
  dueReminders: [
    { key: "enabled", label: "Send due reminders by SMS", kind: "switch" },
    { key: "daysBefore", label: "Days before the due date (0 = on the day)", kind: "int" },
    {
      key: "overdueEveryDays",
      label: "Repeat while overdue every (days, 0 = once)",
      kind: "int",
    },
  ],
  healthThresholds: [
    {
      key: "terminalOfflineMinutes",
      label: "A till is offline after (minutes unseen)",
      kind: "int",
    },
    {
      key: "syncStaleMinutes",
      label: "A desktop till is behind after (minutes unsynced)",
      kind: "int",
    },
    {
      key: "backupMaxAgeHours",
      label: "Warn when the last backup is older than (hours)",
      kind: "int",
    },
    {
      key: "restoreTestMaxAgeDays",
      label: "Warn when the last restore test is older than (days)",
      kind: "int",
    },
    {
      key: "workerSilentMinutes",
      label: "Warn when no background job has run for (minutes)",
      kind: "int",
    },
  ],
  dataRetention: [
    {
      key: "securityRecordsDays",
      label: "Ended sign-ins, used codes and expired devices kept for (days)",
      kind: "int",
    },
    {
      key: "operationalLogMonths",
      label: "Job runs, webhook deliveries, imports and notifications kept for (months)",
      kind: "int",
    },
    {
      key: "messageContentMonths",
      label: "Text and address of sent messages kept for (months)",
      kind: "int",
    },
    { key: "abandonedCartDays", label: "Abandoned carts kept for (days)", kind: "int" },
    {
      key: "archiveAfterMonths",
      label: "Move a month to archive storage after (months)",
      kind: "int",
    },
  ],
};

export const CONFIG_ERRORS: Readonly<Record<ConfigKind, string>> = {
  forecasting:
    "2–52 weeks of history, 7–90 days ahead, a promotion lift of 0–500 %, a Hijri shift of −2 to 2 days and a spike factor of 2–10",
  assortmentRules:
    "4–52 weeks; A from 10 to 99 % with B above it; X from 5 to 200 % with Y above it",
  scoreWeights: "Each weight from 0 to 100 %, together 100 %",
  darkStoreSla: "1–240 minutes for each stage, and 0–720 minutes of lead for slot orders",
  courierRisk: "High risk from 10 to 95 %, 1–50 parcels, and 0–168 hours",
  dueReminders: "0–30 days before the due date, and a repeat every 0–30 days",
  healthThresholds:
    "A till offline after 1–1,440 minutes, behind after 5–10,080 minutes; a backup 1–168 hours old, a restore test 1–365 days old, jobs silent 2–1,440 minutes",
  dataRetention:
    "Sign-in records 30–3,650 days, logs 3–120 months, message text 6–144 months, carts 7–365 days, archive after 13–240 months",
};

type ConfigValue = Readonly<Record<string, number | boolean>>;

/** The text each typed field starts from. */
export function configTexts(kind: ConfigKind, value: ConfigValue): Record<string, string> {
  return Object.fromEntries(
    CONFIG_FIELDS[kind]
      .filter((field) => field.kind !== "switch")
      .map((field) => {
        const raw = Number(value[field.key] ?? 0);
        return [field.key, field.kind === "percent" ? formatPercentBp(raw) : String(raw)];
      }),
  );
}

/** A typed whole number: "12" is 12, "12.5" or "x" is not a number. */
// https://regex101.com/?regex=%5E%5Cd%2B%24&testString=12
const WHOLE = /^\d+$/;
/**
 * A typed whole number that may be negative: "-1", "2" and "+1" match; "1.5", "--1" and "x" do not.
 * https://regex101.com/?regex=%5E%5B-%2B%E2%88%92%5D%3F%5Cd%2B%24&testString=-1
 */
const SIGNED_WHOLE = /^[-+−]?\d+$/u;
const MINUS_SIGN = "−";

/**
 * A percentage up to two decimals, as typed: "30", "7.5" or "150%"; not "-5", "7.555" or "x".
 * https://regex101.com/?regex=%5E(%5Cd%7B1%2C3%7D)(%3F%3A%5C.(%5Cd%7B1%2C2%7D))%3F%25%3F%24&testString=7.5%25
 */
const PERCENT = /^(\d{1,3})(?:\.(\d{1,2}))?%?$/;
const BP_PER_PERCENT = 100;
const FRACTION_DIGITS = 2;

/**
 * Basis points from a typed percentage of up to 999.99 % (shared `parsePercentBp` stops at 100 %,
 * these settings go higher: a festival lifts demand by 200 %). NaN when it is not a percentage.
 */
export function readPercentBp(text: string): number {
  const match = PERCENT.exec(text.trim());
  if (!match) return Number.NaN;
  const [, whole = "0", fraction = ""] = match;
  return Number(whole) * BP_PER_PERCENT + Number(fraction.padEnd(FRACTION_DIGITS, "0"));
}

function readField(field: ConfigField, text: string): number {
  if (field.kind === "int") return WHOLE.test(text.trim()) ? Number(text) : Number.NaN;
  if (field.kind === "signedInt")
    return SIGNED_WHOLE.test(text.trim())
      ? Number(text.trim().replace(MINUS_SIGN, "-"))
      : Number.NaN;
  return readPercentBp(text);
}

/** The value to store: the typed fields read, switches as they stand (NaN fails the schema). */
export function configValue(
  kind: ConfigKind,
  texts: Readonly<Record<string, string>>,
  switches: Readonly<Record<string, boolean>>,
): Record<string, number | boolean> {
  return Object.fromEntries(
    CONFIG_FIELDS[kind].map((field) => [
      field.key,
      field.kind === "switch"
        ? (switches[field.key] ?? false)
        : readField(field, texts[field.key] ?? ""),
    ]),
  );
}

/** "Hijri dates as computed", "Hijri dates +1 day", "Hijri dates −2 days". */
export function hijriShiftText(days: number): string {
  if (days === 0) return "Hijri dates as computed";
  const size = Math.abs(days);
  return `Hijri dates ${days > 0 ? "+" : MINUS_SIGN}${size} day${size === 1 ? "" : "s"}`;
}

/** One line for the rules list, e.g. "8 weeks · 28 days ahead · +30% on promotion · feeds reorder". */
export function configSummary(kind: ConfigKind, value: ConfigValue): string {
  const number = (key: string) => Number(value[key] ?? 0);
  const percent = (key: string) => `${formatPercentBp(number(key))}%`;
  if (kind === "forecasting")
    return `${number("lookbackWeeks")} weeks of history · ${number("horizonDays")} days ahead · +${percent("promotionUpliftBp")} on promotion · ${value.feedReorder ? "feeds reorder" : "reorder uses the sales average"} · ${hijriShiftText(number("hijriAdjustDays"))} · spikes above ${number("spikeFactor")}×`;
  if (kind === "assortmentRules")
    return `${number("windowWeeks")} weeks · A to ${percent("aShareBp")}, B to ${percent("bShareBp")} of sales · X under ${percent("xCvBp")}, Y to ${percent("yCvBp")} variation`;
  if (kind === "courierRisk")
    return value.enabled
      ? `Checked before COD parcels · high risk under ${percent("highBelowBp")} delivered · from ${number("minParcels")} parcels · reused for ${number("reuseHours")} h`
      : "Not checked";
  if (kind === "dueReminders")
    return value.enabled
      ? dueRemindersSummary(number("daysBefore"), number("overdueEveryDays"))
      : "Off";
  if (kind === "healthThresholds")
    return `Till offline after ${number("terminalOfflineMinutes")} min · behind after ${number("syncStaleMinutes")} min · backup older than ${number("backupMaxAgeHours")} h · restore test older than ${number("restoreTestMaxAgeDays")} days · jobs silent ${number("workerSilentMinutes")} min`;
  if (kind === "dataRetention")
    return `Sign-in records ${number("securityRecordsDays")} days · logs ${number("operationalLogMonths")} months · message text ${number("messageContentMonths")} months · carts ${number("abandonedCartDays")} days · archive after ${number("archiveAfterMonths")} months · sales, stock, accounts and audit kept 12 years`;
  if (kind === "darkStoreSla")
    return `Pick within ${number("acceptMinutes")} min · pick in ${number("pickMinutes")} min · out in ${number("handoverMinutes")} min · slots start ${number("scheduledLeadMinutes")} min ahead`;
  return `On time ${percent("onTimeBp")} · fill ${percent("fillRateBp")} · quality ${percent("qualityBp")} · price ${percent("priceBp")} · claims ${percent("claimsBp")}`;
}

/** CRD-08: "2 days before it is due · when overdue, then every 7 days". */
function dueRemindersSummary(before: number, every: number): string {
  const lead =
    before === 0 ? "On the due date" : `${before} day${before === 1 ? "" : "s"} before it is due`;
  const repeat =
    every === 0
      ? "once when overdue"
      : `when overdue, then every ${every} day${every === 1 ? "" : "s"}`;
  return `${lead} · ${repeat}`;
}
