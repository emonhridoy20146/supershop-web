import { parseQty } from "@supershop/shared";

/** One weight read from a scale over a serial line (POS-02, POS-29). */
export interface ScaleReading {
  /** Grams for a kg scale: milli-units of a kg. */
  readonly qtyMilli: number;
  /** The scale says the weight has settled (ST); unstable (US) readings are not added. */
  readonly stable: boolean;
}

/**
 * Reads the lines retail scales send: "ST,GS,+  1.250kg" (A&D, Mettler Toledo continuous
 * mode, ST/US for stable or not, GS/NT for gross or net), "+001.250 kg", "W: 1.250", "1250 g".
 * Overload, negative and unreadable lines give null.
 */
export function parseScaleReading(line: string): ScaleReading | null {
  const text = line.trim().toUpperCase();
  if (text === "" || text.startsWith("OL") || text.includes("OVER")) return null;
  const status = /^(ST|US)\b/.exec(text)?.[1] ?? null;
  const match = /([+-]?)\s*(\d+(?:\.\d+)?)\s*(KG|G)?\s*$/.exec(text);
  if (!match) return null;
  const [, sign, digits = "", unit] = match;
  if (sign === "-") return null;
  let qtyMilli: number;
  try {
    qtyMilli = unit === "G" ? Number(parseQty(digits)) / 1000 : Number(parseQty(digits));
  } catch {
    return null;
  }
  if (!Number.isSafeInteger(qtyMilli) || qtyMilli <= 0) return null;
  return { qtyMilli, stable: status !== "US" };
}
