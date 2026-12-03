import {
  paisa,
  subtractPaisa,
  weekdayOf,
  type DockAppointmentStatus,
  type DockSlot,
  type Paisa,
  type ProductProposalStatus,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const PROPOSAL_STATUS: Readonly<
  Record<ProductProposalStatus, { label: string; tone: Tone }>
> = {
  submitted: { label: "Waiting for the shop", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "destructive" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const DOCK_STATUS: Readonly<Record<DockAppointmentStatus, { label: string; tone: Tone }>> = {
  booked: { label: "Booked", tone: "info" },
  arrived: { label: "At the dock", tone: "warning" },
  completed: { label: "Unloaded", tone: "success" },
  no_show: { label: "Did not come", tone: "destructive" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const PRICE_LIST_STATUS: Readonly<
  Record<"draft" | "submitted" | "approved" | "rejected", { label: string; tone: Tone }>
> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Waiting for the shop", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "destructive" },
};

/** New cost less the cost in force; null when there was none. */
export function costChange(costPaisa: number, previousPaisa: number | null): Paisa | null {
  if (previousPaisa === null) return null;
  return subtractPaisa(paisa(costPaisa), paisa(previousPaisa));
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** "Closed on Friday", "Closed on Friday and Saturday", or null when open every day. */
export function closedDaysText(closed: readonly number[]): string | null {
  const names = [...closed].sort((a, b) => a - b).map((day) => WEEKDAYS[day] ?? "");
  if (names.length === 0) return null;
  if (names.length === 1) return `Closed on ${names[0]}`;
  return `Closed on ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function isClosedOn(date: string, closed: readonly number[]): boolean {
  return closed.includes(weekdayOf(date));
}

/**
 * Whether `count` consecutive slots from `startTime` are all free; the booking takes them
 * together (SUP-16, 1–4 slots).
 */
export function runIsFree(slots: readonly DockSlot[], startTime: string, count: number): boolean {
  const at = slots.findIndex((slot) => slot.startTime === startTime);
  if (at < 0 || at + count > slots.length) return false;
  return slots.slice(at, at + count).every((slot) => slot.free > 0);
}

/** The start times a booking of `count` slots can take. */
export function bookableStarts(slots: readonly DockSlot[], count: number): string[] {
  return slots.filter((slot) => runIsFree(slots, slot.startTime, count)).map((s) => s.startTime);
}

/** "09:00–11:00" for a run of slots. */
export function runText(slots: readonly DockSlot[], startTime: string, count: number): string {
  const at = slots.findIndex((slot) => slot.startTime === startTime);
  const last = slots[at + count - 1];
  return last ? `${startTime}–${last.endTime}` : startTime;
}

/** A date `days` after `date` (YYYY-MM-DD). */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
