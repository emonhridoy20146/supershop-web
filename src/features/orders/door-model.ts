import {
  MASKED_CALL_FINAL_STATUSES,
  paisa,
  subtractPaisa,
  type MaskedCallStatus,
  type Paisa,
  type PaymentIntentStatus,
} from "@supershop/shared";

/**
 * ONL-29 and ONL-30 (D-210): at the customer's door — calling through the shop's virtual
 * number, and taking part or all of the cash on delivery by Bangla QR.
 */

/** How often the rider's screen asks whether the door QR was paid. */
export const DOOR_QR_POLL_MS = 3_000;
/** How often an open call's status is read while the log is open. */
export const CALL_POLL_MS = 5_000;

const SECONDS_PER_MINUTE = 60;
const PAD = 2;
const WAITING: ReadonlySet<PaymentIntentStatus> = new Set(["created", "pending"]);

/** Keep asking while the QR waits for the customer's app. */
export function doorQrWaiting(status: PaymentIntentStatus | undefined): boolean {
  return status !== undefined && WAITING.has(status);
}

/** What is left in cash once the QR part is paid; never below nothing. */
export function cashPart(due: number, qrPaid: number): Paisa {
  return qrPaid >= due ? paisa(0) : subtractPaisa(paisa(due), paisa(qrPaid));
}

/** The QR amount: more than nothing, at most the cash due. */
export function qrAmountProblem(amount: number | null, due: number): string | undefined {
  if (amount === null || amount <= 0) return "Enter the amount to take by QR";
  if (amount > due) return "At most the cash due";
  return undefined;
}

/** The body for a new door QR: the amount only when it is part of what is due. */
export function doorQrBody(id: string, amount: number, due: number) {
  return amount < due ? { id, amountPaisa: amount } : { id };
}

/** A call still in progress (the log keeps refreshing). */
export function callOpen(status: MaskedCallStatus): boolean {
  return !MASKED_CALL_FINAL_STATUSES.includes(status);
}

/** "2:05" for a call's length; "—" when it never connected. */
export function callLength(seconds: number | null): string {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  return `${minutes}:${String(seconds % SECONDS_PER_MINUTE).padStart(PAD, "0")}`;
}
/** The branch's number in a `MASKED_CALL_UNAVAILABLE` error, to call it instead. */
export function branchPhoneOf(details: unknown): string | null {
  if (typeof details !== "object" || details === null || !("branchPhone" in details)) return null;
  const phone = details.branchPhone;
  return typeof phone === "string" && phone !== "" ? phone : null;
}
