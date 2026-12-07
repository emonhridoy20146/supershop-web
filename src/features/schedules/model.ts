/**
 * Scheduled and recurring orders (ONL-17, task 7.19 on 7.10, D-172): the customer's form, its
 * checks and bodies, and how a schedule reads in a list. Pure; the screens call these.
 */
import {
  addBusinessDays,
  ORDER_SCHEDULE_FREQUENCY_LABELS,
  WEEKDAY_LABELS,
  type OrderFulfilment,
  type OrderPaymentMethod,
  type OrderScheduleDto,
  type OrderScheduleFrequency,
  type OrderScheduleRunOutcome,
  type OrderScheduleStatus,
  type SaleType,
  type SubstitutionPreference,
} from "@supershop/shared";
import {
  addressBody,
  addressProblems,
  EMPTY_ADDRESS,
  type AddressInput,
} from "@/features/store/address";

/** A product in the schedule, as the form keeps it. */
export interface ScheduleLine {
  readonly variantId: string;
  readonly name: string;
  readonly qtyMilli: number;
  /** "per kg", "per piece": shown next to the quantity. */
  readonly unitLabel: string;
  /** Known for lines from the cart; null for lines already saved. */
  readonly saleType: SaleType | null;
  readonly substitution?: SubstitutionPreference;
}

export interface ScheduleForm {
  readonly name: string;
  readonly frequency: OrderScheduleFrequency;
  readonly firstDate: string;
  readonly endsOn: string;
  readonly fulfilment: OrderFulfilment;
  readonly address: AddressInput;
  readonly slotId: string;
  readonly paymentMethod: OrderPaymentMethod;
  readonly substitutionPreference: SubstitutionPreference;
  readonly note: string;
  readonly lines: readonly ScheduleLine[];
}

/** The payment ways a run can use: nothing is paid when the order is set up. */
export const SCHEDULE_PAYMENT_METHODS = [
  "cod",
  "credit",
] as const satisfies readonly OrderPaymentMethod[];

export const SCHEDULE_PAYMENT_LABELS: Readonly<
  Record<(typeof SCHEDULE_PAYMENT_METHODS)[number], string>
> = {
  cod: "Cash on delivery (or at the shop)",
  credit: "On my account (baki)",
};

/** The first run is tomorrow at the earliest (D-172). */
export const earliestRun = (today: string): string => addBusinessDays(today, 1);

/** 0 = Sunday, as delivery slots count weekdays. */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

export function emptyScheduleForm(today: string, lines: readonly ScheduleLine[]): ScheduleForm {
  return {
    name: "",
    frequency: "weekly",
    firstDate: earliestRun(today),
    endsOn: "",
    fulfilment: "delivery",
    address: EMPTY_ADDRESS,
    slotId: "",
    paymentMethod: "cod",
    substitutionPreference: "call_me",
    note: "",
    lines,
  };
}

/** The form for an existing schedule, to change it. */
export function scheduleToForm(schedule: OrderScheduleDto, today: string): ScheduleForm {
  const address = schedule.address;
  return {
    name: schedule.name,
    frequency: schedule.frequency,
    firstDate: schedule.nextRunOn ?? earliestRun(today),
    endsOn: schedule.endsOn ?? "",
    fulfilment: schedule.fulfilment,
    address: address
      ? {
          line: address.line,
          area: address.area,
          upazila: address.upazila ?? "",
          district: address.district ?? "",
          division: address.division ?? "",
          postcode: address.postcode ?? "",
          landmark: address.landmark ?? "",
          location: address.location ?? null,
        }
      : EMPTY_ADDRESS,
    slotId: schedule.slot?.id ?? "",
    paymentMethod: schedule.paymentMethod,
    substitutionPreference: schedule.substitutionPreference,
    note: schedule.note ?? "",
    lines: schedule.lines.map((line) => ({
      variantId: line.variantId,
      name: line.name,
      qtyMilli: line.qtyMilli,
      unitLabel: "",
      saleType: null,
      ...(line.substitution ? { substitution: line.substitution } : {}),
    })),
  };
}

export type ScheduleField = "name" | "firstDate" | "endsOn" | "lines" | keyof AddressInput;

/** What stops the schedule from being saved, by field; the API checks the rest. */
export function scheduleProblems(
  form: ScheduleForm,
  today: string,
): Partial<Record<ScheduleField, string>> {
  const problems: Partial<Record<ScheduleField, string>> = {};
  if (!form.name.trim()) problems.name = "Give it a name, e.g. Weekly groceries";
  if (!form.firstDate) problems.firstDate = "Choose the day of the first order";
  else if (form.firstDate < earliestRun(today))
    problems.firstDate = "The first order can be tomorrow at the earliest";
  if (form.endsOn && form.firstDate && form.endsOn < form.firstDate)
    problems.endsOn = "The end is before the first order";
  if (form.lines.length === 0) problems.lines = "Add at least one product";
  if (form.fulfilment !== "pickup")
    Object.assign(
      problems,
      addressProblems(form.address, { needDistrict: form.fulfilment === "courier" }),
    );
  return problems;
}

/** The parts both creating and changing send. */
function shapeBody(form: ScheduleForm) {
  return {
    name: form.name.trim(),
    fulfilment: form.fulfilment,
    address: form.fulfilment === "pickup" ? null : addressBody(form.address),
    slotId: form.fulfilment === "delivery" && form.slotId ? form.slotId : null,
    paymentMethod: form.paymentMethod,
    substitutionPreference: form.substitutionPreference,
    note: form.note.trim() || null,
    frequency: form.frequency,
    endsOn: form.endsOn || null,
    lines: form.lines.map((line) => ({
      variantId: line.variantId,
      qtyMilli: line.qtyMilli,
      ...(line.substitution ? { substitution: line.substitution } : {}),
    })),
  };
}

export const createScheduleBody = (id: string, branchId: string, form: ScheduleForm) => ({
  id,
  branchId,
  firstDate: form.firstDate,
  ...shapeBody(form),
});

/** A change sends everything again, with the next run moved to the form's date. */
export const updateScheduleBody = (form: ScheduleForm) => ({
  ...shapeBody(form),
  nextRunOn: form.firstDate,
});

/** "yyyy-mm-dd".slice(DAY_OF_MONTH) is "dd". */
const DAY_OF_MONTH = "yyyy-mm-".length;

/** "Every week on Sunday", "Every month on the 14th", "Once". */
export function cadenceText(frequency: OrderScheduleFrequency, date: string | null): string {
  if (frequency === "once" || !date) return ORDER_SCHEDULE_FREQUENCY_LABELS[frequency];
  if (frequency === "monthly")
    return `Every month on the ${ordinal(Number(date.slice(DAY_OF_MONTH)))}`;
  return `${ORDER_SCHEDULE_FREQUENCY_LABELS[frequency]} on ${WEEKDAY_LABELS[weekdayOf(date)]}`;
}

const TEEN_LOW = 11;
const TEEN_HIGH = 13;
const TENS = 10;
const HUNDREDS = 100;
/** The last digit's suffix: 1st, 2nd, 3rd; everything else takes "th". */
const SUFFIXES: readonly string[] = ["th", "st", "nd", "rd"];

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(day: number): string {
  const teen = day % HUNDREDS >= TEEN_LOW && day % HUNDREDS <= TEEN_HIGH;
  return `${day}${teen ? "th" : (SUFFIXES[day % TENS] ?? "th")}`;
}

export type ScheduleAction = "pause" | "resume" | "skip" | "unskip" | "cancel";

export const SCHEDULE_ACTION_LABELS: Readonly<Record<ScheduleAction, string>> = {
  pause: "Pause",
  resume: "Resume",
  skip: "Skip the next order",
  unskip: "Do not skip the next order",
  cancel: "Stop for good",
};

/** What can be done to a schedule now. */
export function scheduleActions(
  schedule: Pick<OrderScheduleDto, "status" | "skipNext" | "nextRunOn">,
): ScheduleAction[] {
  if (schedule.status === "paused") return ["resume", "cancel"];
  if (schedule.status !== "active") return [];
  const next = schedule.nextRunOn ? [schedule.skipNext ? "unskip" : "skip"] : [];
  return ["pause", ...(next as ScheduleAction[]), "cancel"];
}

export const SCHEDULE_STATUS_TONES: Readonly<
  Record<OrderScheduleStatus, "success" | "warning" | "neutral">
> = {
  active: "success",
  paused: "warning",
  ended: "neutral",
  cancelled: "neutral",
};

export const RUN_OUTCOME_TONES: Readonly<
  Record<OrderScheduleRunOutcome, "success" | "warning" | "destructive" | "neutral">
> = {
  placed: "success",
  partial: "warning",
  failed: "destructive",
  skipped: "neutral",
};

/** The cart's lines, as a schedule's products. */
export function linesFromCart(
  lines: readonly {
    variantId: string;
    name: string;
    qtyMilli: number;
    unitLabel: string;
    saleType: SaleType;
    substitution?: SubstitutionPreference;
  }[],
): ScheduleLine[] {
  return lines.map((line) => ({
    variantId: line.variantId,
    name: line.name,
    qtyMilli: line.qtyMilli,
    unitLabel: line.unitLabel,
    saleType: line.saleType,
    ...(line.substitution ? { substitution: line.substitution } : {}),
  }));
}
