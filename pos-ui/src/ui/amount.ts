import { parseQty, parseTaka, type MilliQty, type Paisa } from "@supershop/shared";

/** Taka typed by the cashier as paisa; null when empty or not a valid amount. */
export function takaOf(text: string): Paisa | null {
  const trimmed = text.trim().replace(/[৳,\s]/g, "");
  if (trimmed === "") return null;
  try {
    const value = parseTaka(trimmed);
    return value >= 0 ? value : null;
  } catch {
    return null;
  }
}

/** A quantity typed by the cashier as milli-units; null when empty or invalid. */
export function qtyOf(text: string): MilliQty | null {
  const trimmed = text.trim().replace(/,/g, "");
  if (trimmed === "") return null;
  try {
    const value = parseQty(trimmed);
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}
