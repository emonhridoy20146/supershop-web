import type {
  CreateRiderTripBody,
  RiderTripDto,
  RiderTripStatus,
  RiderTripSuggestionDto,
} from "@supershop/shared";

/**
 * ONL-28 (D-209): rider trips — planning a trip from the suggested batches, and the handover
 * scan that checks every bag before the trip goes out.
 */

export const TRIPS = "/online-orders/trips";
export const NEW_TRIP = `${TRIPS}/new`;

export function tripHref(id: string): string {
  return `${TRIPS}/${encodeURIComponent(id)}`;
}

export const TRIP_STATUS_TONES: Readonly<
  Record<RiderTripStatus, "neutral" | "info" | "success" | "warning">
> = {
  planned: "warning",
  out: "info",
  completed: "success",
  cancelled: "neutral",
};

/**
 * Scanned codes split on spaces, commas or new lines, upper case, each once:
 * "on-1, ON-2\nON-1" matches as ["ON-1", "ON-2"]; nothing else is a separator ("ON 1" is two codes).
 * https://regex101.com/?regex=%5B%5Cs%2C%5D%2B&testString=on-1%2C%20ON-2
 */
const SEPARATORS = /[\s,]+/u;

export function scanCodes(text: string): string[] {
  const codes = text
    .split(SEPARATORS)
    .map((code) => code.trim().toUpperCase())
    .filter((code) => code !== "");
  return [...new Set(codes)];
}

/** Orders still to go out on the trip: not yet delivered, returned or cancelled. */
const DONE: ReadonlySet<string> = new Set(["delivered", "returned", "cancelled"]);

export interface ScanCheck {
  /** Order numbers of the trip not scanned yet. */
  readonly missing: readonly string[];
  /** Scanned codes that are not on this trip. */
  readonly unknown: readonly string[];
}

/** What the scan still lacks, before it goes to the API (which checks again). */
export function scanCheck(trip: Pick<RiderTripDto, "stops">, codes: readonly string[]): ScanCheck {
  const open = trip.stops.filter((stop) => !DONE.has(stop.order.status));
  const seen = new Set(codes);
  const matches = (order: { number: string; id: string }) =>
    seen.has(order.number.toUpperCase()) || seen.has(order.id.toUpperCase());
  const known = new Set(
    open.flatMap((stop) => [stop.order.number.toUpperCase(), stop.order.id.toUpperCase()]),
  );
  return {
    missing: open.filter((stop) => !matches(stop.order)).map((stop) => stop.order.number),
    unknown: codes.filter((code) => !known.has(code)),
  };
}

/** The API's `RIDER_TRIP_SCAN_MISMATCH` details, read safely. */
export function mismatchOf(details: unknown): ScanCheck | null {
  if (typeof details !== "object" || details === null) return null;
  const record = details as Record<string, unknown>;
  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  if (!("missing" in record) && !("unknown" in record)) return null;
  return { missing: list(record.missing), unknown: list(record.unknown) };
}

export interface PlanForm {
  readonly riderId: string;
  readonly orderIds: readonly string[];
}

/** Problems keyed `rider` and `orders`. */
export function planProblems(form: PlanForm, maxStops: number): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.riderId) problems.rider = "Choose the rider";
  if (form.orderIds.length === 0) problems.orders = "Tick the orders for this trip";
  else if (form.orderIds.length > maxStops)
    problems.orders = `A trip carries at most ${maxStops} orders`;
  return problems;
}

export function planBody(id: string, branchId: string, form: PlanForm): CreateRiderTripBody {
  return { id, branchId, riderId: form.riderId, orderIds: [...form.orderIds] };
}

/** Ticks or unticks one order, keeping the list's order. */
export function toggleOrder(ids: readonly string[], id: string, on: boolean): string[] {
  if (on) return ids.includes(id) ? [...ids] : [...ids, id];
  return ids.filter((other) => other !== id);
}

/** Every order of the suggestion, once, in batch order. */
export function suggestedOrderIds(suggestion: Pick<RiderTripSuggestionDto, "batches">): string[] {
  return [...new Set(suggestion.batches.flatMap((batch) => batch.orderIds))];
}

/** "Zone North · 9 Dec", "Zone North", "No zone". */
export function batchTitle(
  batch: RiderTripSuggestionDto["batches"][number],
  formatDate: (date: string) => string,
): string {
  const zone = batch.zone ? batch.zone.name : "No zone";
  return batch.slotDate ? `${zone} · ${formatDate(batch.slotDate)}` : zone;
}
