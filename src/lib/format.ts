import {
  businessDateOf,
  businessDateStart,
  formatBDT,
  formatBdPhone,
  formatQty,
  type MilliQty,
  type Paisa,
} from "@supershop/shared";

/**
 * Display formats (docs/05-design-system.md §8): dates "12 Dec 2026", date-times
 * "12 Dec 2026, 3:45 PM", always in Asia/Dhaka; relative time only within 24 hours.
 */
const TIME_ZONE = "Asia/Dhaka";
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** "12 Dec 2026" (also accepts a business date "2026-12-12"). */
export function formatDate(value: string | Date): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return dateFormat.format(new Date(`${value}T12:00:00+06:00`));
  }
  return dateFormat.format(toDate(value));
}

/** "12 Dec 2026, 3:45 PM" */
export function formatDateTime(value: string | Date): string {
  const date = toDate(value);
  return `${dateFormat.format(date)}, ${timeFormat.format(date)}`;
}

/** "3:45 PM" in Dhaka. */
export function formatTime(value: string | Date): string {
  return timeFormat.format(toDate(value));
}

/** "5 min ago" within the last 24 hours, otherwise the date-time. */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  const date = toDate(value);
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 0 || seconds >= 24 * 60 * 60) return formatDateTime(date);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

export function formatPhone(phone: string): string {
  return formatBdPhone(phone);
}

export function formatMoney(amount: Paisa): string {
  return formatBDT(amount);
}

export function formatQuantity(qty: MilliQty): string {
  return formatQty(qty);
}

/** Basis points as a percentage: 1500 → "15%", 750 → "7.5%", 1525 → "15.25%". */
export function formatPercent(basisPoints: number, options: { symbol?: boolean } = {}): string {
  const sign = basisPoints < 0 ? "-" : "";
  const abs = Math.abs(basisPoints);
  const whole = Math.trunc(abs / 100);
  const fraction = abs % 100;
  const digits = fraction === 0 ? "" : `.${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
  return `${sign}${whole}${digits}${options.symbol === false ? "" : "%"}`;
}

/**
 * An expected time (ONL-20): "3 Dec 2026, 4:30 PM", or "end of 3 Dec 2026" when it falls on
 * midnight in Dhaka (a next-day delivery is due by the end of that day, not "4 Dec, 12:00 AM").
 */
export function formatEta(value: string | Date): string {
  const instant = typeof value === "string" ? new Date(value) : value;
  if (businessDateStart(businessDateOf(instant)).getTime() === instant.getTime())
    return `end of ${formatDate(businessDateOf(new Date(instant.getTime() - 60_000)))}`;
  return formatDateTime(instant);
}

/**
 * What a paste added to a form's lines, said beside them: "2 parcels added", "1 line added; row
 * 1 skipped", "3 lines added; rows 1, 4 skipped". `noun` is the singular and plural.
 */
export function pastedLinesText(
  added: number,
  skipped: readonly number[],
  noun: { readonly one: string; readonly other: string },
): string {
  const lines = `${added} ${added === 1 ? noun.one : noun.other} added`;
  if (skipped.length === 0) return lines;
  return `${lines}; ${skipped.length === 1 ? "row" : "rows"} ${skipped.join(", ")} skipped`;
}
