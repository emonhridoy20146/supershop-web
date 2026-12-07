import type { SerialEvent, SerialStatus } from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/** "imei1, imei2\nimei3" → ["IMEI1", "IMEI2", "IMEI3"]: scanners end each code with Enter. */
export function parseSerials(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toUpperCase())
    .filter(Boolean);
}

/** The first serial listed twice, or null. */
export function repeatedSerial(serials: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const serial of serials) {
    if (seen.has(serial)) return serial;
    seen.add(serial);
  }
  return null;
}

/** What a typed list of serials still lacks for `required` pieces, or null when it is right. */
export function serialCountProblem(serials: readonly string[], required: number): string | null {
  const repeated = repeatedSerial(serials);
  if (repeated) return `${repeated} is listed twice`;
  if (serials.length < required) return `${required - serials.length} more to scan`;
  if (serials.length > required) return `${serials.length - required} too many`;
  return null;
}

export const SERIAL_STATUS: Readonly<Record<SerialStatus, { status: Status; label: string }>> = {
  in_stock: { status: "active", label: "In stock" },
  sold: { status: "completed", label: "Sold" },
  returned: { status: "pending", label: "Returned (damaged)" },
  scrapped: { status: "voided", label: "Scrapped" },
  in_transit: { status: "approved", label: "In transit" },
  supplier_returned: { status: "cancelled", label: "Returned to the supplier" },
};

export const SERIAL_EVENT_LABELS: Readonly<Record<SerialEvent, string>> = {
  received: "Received",
  registered: "Registered from stock on hand",
  sold: "Sold",
  returned: "Returned damaged",
  restocked: "Returned to stock",
  moved: "Moved to another branch",
  dispatched: "Sent to another branch",
  supplier_returned: "Returned to the supplier",
  corrected: "Serial corrected",
  scrapped: "Scrapped",
  service_in: "Taken in for warranty service",
  service_out: "Back from warranty service",
  replaced: "Replaced under warranty",
};
