import {
  CREDIT_MANDATE_STATUS_LABELS,
  formatBDT,
  MANDATE_LAST_DAY,
  PAYMENT_INTENT_STATUS_LABELS,
  paisa,
  type CreditMandateChargeDto,
  type CreditMandateStatus,
  type OwnCreditMandateDto,
  type Paisa,
} from "@supershop/shared";

/**
 * CRD-20 (D-202): bKash auto-debit of credit dues. The customer chooses the most one charge may
 * take and the day of the month, and confirms the agreement at bKash. The server charges what has
 * fallen due on that day, up to the cap; these helpers check the form and word what came back.
 */

export { CREDIT_MANDATE_STATUS_LABELS };

export const MANDATE_STATUS_TONES: Readonly<
  Record<CreditMandateStatus, "warning" | "success" | "neutral" | "destructive">
> = {
  pending: "warning",
  active: "success",
  cancelled: "neutral",
  failed: "destructive",
};

/** Days 1 to 28: every month has them. */
export const MANDATE_DAYS: readonly number[] = Array.from(
  { length: MANDATE_LAST_DAY },
  (_, index) => index + 1,
);

const DEFAULT_DAY = 5;

const DECIMAL = 10;
const TEENS = 1;
const SUFFIXES: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };

/** "1st", "2nd", "3rd", "4th" … "11th", "21st", "22nd", "28th". */
export function ordinal(day: number): string {
  const tens = Math.floor(day / DECIMAL) % DECIMAL;
  const suffix = tens === TEENS ? "th" : (SUFFIXES[day % DECIMAL] ?? "th");
  return `${day}${suffix}`;
}

export interface MandateForm {
  readonly maxPerChargePaisa: Paisa | null;
  readonly dayOfMonth: number;
}

/** The cap starts at what is owed now (or nothing to suggest), on the 5th. */
export function emptyMandate(balancePaisa: number): MandateForm {
  return {
    maxPerChargePaisa: balancePaisa > 0 ? paisa(balancePaisa) : null,
    dayOfMonth: DEFAULT_DAY,
  };
}

export function mandateProblems(form: MandateForm): Partial<Record<keyof MandateForm, string>> {
  return {
    ...(form.maxPerChargePaisa === null || form.maxPerChargePaisa <= 0
      ? { maxPerChargePaisa: "Enter the most one charge may take" }
      : {}),
    ...(MANDATE_DAYS.includes(form.dayOfMonth) ? {} : { dayOfMonth: "Choose a day from 1 to 28" }),
  };
}

export function mandateBody(form: MandateForm, id: string) {
  return {
    id,
    provider: "bkash" as const,
    maxPerChargePaisa: form.maxPerChargePaisa ?? 0,
    dayOfMonth: form.dayOfMonth,
  };
}

/** "Up to ৳5,000.00 on the 5th of each month". */
export function mandateSummary(
  mandate: Pick<OwnCreditMandateDto, "maxPerChargePaisa" | "dayOfMonth">,
): string {
  return `Up to ${formatBDT(paisa(mandate.maxPerChargePaisa))} on the ${ordinal(mandate.dayOfMonth)} of each month`;
}

/** The agreement still runs (set up or waiting for bKash): a new one cannot be made. */
export function isLive(mandate: Pick<OwnCreditMandateDto, "status"> | null): boolean {
  return mandate !== null && (mandate.status === "active" || mandate.status === "pending");
}

/** "Dec 2026: Paid ৳1,200.00", or the try count and status while it fails. */
export function chargeText(charge: CreditMandateChargeDto | null): string {
  if (!charge) return "Not charged yet";
  const [year, month] = charge.period.split("-");
  const when = new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(year), Number(month) - 1, 1)));
  const status = charge.status ? PAYMENT_INTENT_STATUS_LABELS[charge.status] : "Nothing due";
  const amount = charge.amountPaisa === null ? "" : ` ${formatBDT(paisa(charge.amountPaisa))}`;
  const tries = charge.attempts > 1 ? ` (try ${charge.attempts})` : "";
  return `${when}: ${status}${amount}${tries}`;
}

/** The headline and sentence after coming back from bKash. */
export function resultText(
  mandate: Pick<
    OwnCreditMandateDto,
    "status" | "failureReason" | "maxPerChargePaisa" | "dayOfMonth"
  >,
): { title: string; text: string } {
  const TEXTS: Readonly<Record<CreditMandateStatus, { title: string; text: string }>> = {
    active: {
      title: "Auto-debit is on",
      text: `${mandateSummary(mandate)}, what has fallen due is taken from your bKash account.`,
    },
    pending: {
      title: "Waiting for bKash",
      text: "bKash has not confirmed the agreement yet. This page updates when it does.",
    },
    failed: {
      title: "Auto-debit was not set up",
      text: mandate.failureReason ?? "bKash did not confirm it. Nothing will be taken.",
    },
    cancelled: { title: "Auto-debit is off", text: "This agreement was cancelled." },
  };
  return TEXTS[mandate.status];
}
