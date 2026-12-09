import type {
  AdBillDto,
  AdBillStatus,
  AdBookingStatus,
  AdPerformanceDto,
  AdUnit,
} from "@supershop/shared";
import { formatPercent } from "@/lib/format";

/** ADS-02 (D-225): proof of play per booking, and the tax invoices that bill suppliers for it. */

export const AD_BILLS = "/accounting/ad-bills";
export const adBillHref = (id: string): string => `${AD_BILLS}/${id}`;

export const BILL_STATUS_LABELS: Readonly<Record<AdBillStatus, string>> = {
  posted: "Issued",
  cancelled: "Cancelled",
};

export const BILL_STATUS_TONES: Readonly<Record<AdBillStatus, "success" | "destructive">> = {
  posted: "success",
  cancelled: "destructive",
};

const UNIT_NUMBER = new Intl.NumberFormat("en-US");

/** "1 play", "2,400 views". */
export function adUnitsText(units: number, unit: AdUnit): string {
  return `${UNIT_NUMBER.format(units)} ${unit}${units === 1 ? "" : "s"}`;
}

/** What a bill charges for: the units delivered since the last bill, and where they run to. */
export function billedUnitsText(bill: Pick<AdBillDto, "unitsFrom" | "unitsTo" | "unit">): string {
  const units = Math.max(bill.unitsTo - bill.unitsFrom, 0);
  return `${adUnitsText(units, bill.unit)} (delivered ${UNIT_NUMBER.format(bill.unitsFrom)} to ${UNIT_NUMBER.format(bill.unitsTo)})`;
}

/** The VAT line of a bill: its rate, or why there is none (the branch is not VAT-registered). */
export function vatLineLabel(vatRateBp: number): string {
  return vatRateBp === 0 ? "No VAT: not VAT-registered" : `VAT at ${formatPercent(vatRateBp)}`;
}

const FULL_BAR = 100;
const BP_PER_PERCENT = 100;

/** How far delivery has come against the promise: a bar's width (0–100) and the words. */
export function guaranteeView(
  performance: Pick<AdPerformanceDto, "guaranteeBp" | "guaranteedUnits" | "unit">,
): { percent: number; text: string } | null {
  if (performance.guaranteeBp === null || performance.guaranteedUnits === null) return null;
  const percent = Math.min(
    Math.max(Math.floor(performance.guaranteeBp / BP_PER_PERCENT), 0),
    FULL_BAR,
  );
  return {
    percent,
    text: `${formatPercent(performance.guaranteeBp)} of ${adUnitsText(performance.guaranteedUnits, performance.unit)} promised`,
  };
}

/** Taps as a share of views, or a dash before any view. */
export const clickThroughText = (bp: number | null): string =>
  bp === null ? "—" : formatPercent(bp);

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/** Time on screen: "45 s", "12 min", "3 h 5 min". */
export function playedText(ms: number): string {
  const seconds = Math.floor(ms / MS_PER_SECOND);
  if (seconds < SECONDS_PER_MINUTE) return `${seconds} s`;
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** The day a bill runs to by default: today, or the booking's last day once it has ended. */
export function billThroughDefault(booking: { endsOn: string }, today: string): string {
  return booking.endsOn < today ? booking.endsOn : today;
}

/** Why a booking cannot be billed yet, or null. */
export function billBlock(
  booking: { status: AdBookingStatus; startsOn: string },
  today: string,
): string | null {
  if (booking.status === "draft") return "Book the ad before billing it";
  if (booking.startsOn > today) return "It has not started yet: nothing is delivered to bill";
  return null;
}

/** Proof of play shows once a booking is booked (or was, before it was cancelled). */
export const hasDelivery = (booking: { status: AdBookingStatus }): boolean =>
  booking.status !== "draft";

/** The body of a bill: its id is made once per dialog, so a retried send bills only once. */
export function billBody(
  id: string,
  throughDate: string,
  note: string,
): { id: string; throughDate: string; note: string | null } {
  const trimmed = note.trim();
  return { id, throughDate, note: trimmed === "" ? null : trimmed };
}

/**
 * Only a booking's latest bill not cancelled may be cancelled (D-225): bills of a booking follow
 * one another, so the latest is the one with the highest number in its series.
 */
export function canCancelBill(
  bill: Pick<AdBillDto, "id" | "status">,
  latest: Pick<AdBillDto, "id"> | null | undefined,
): boolean {
  return bill.status === "posted" && latest?.id === bill.id;
}

/** A period query for the proof of play: empty dates mean the booking's whole run so far. */
export function performanceQuery(range: { from: string; to: string }): {
  from: string | undefined;
  to: string | undefined;
} {
  return {
    from: range.from === "" ? undefined : range.from,
    to: range.to === "" ? undefined : range.to,
  };
}
