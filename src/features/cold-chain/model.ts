import {
  formatTemperature,
  MAX_TEMPERATURE_DECI,
  MIN_TEMPERATURE_DECI,
  type ColdDeviationSeverity,
  type ColdDeviationStatus,
  type ColdUnitState,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const UNIT_STATE: Readonly<Record<ColdUnitState, { label: string; tone: Tone }>> = {
  ok: { label: "In range", tone: "success" },
  out_of_range: { label: "Out of range", tone: "destructive" },
  overdue: { label: "Reading overdue", tone: "warning" },
  no_readings: { label: "No readings yet", tone: "neutral" },
  inactive: { label: "Not in use", tone: "neutral" },
};

export const DEVIATION_STATUS: Readonly<
  Record<ColdDeviationStatus, { label: string; tone: Tone }>
> = {
  open: { label: "Open", tone: "destructive" },
  acknowledged: { label: "Being handled", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
};

export const SEVERITY: Readonly<Record<ColdDeviationSeverity, { label: string; tone: Tone }>> = {
  minor: { label: "Minor", tone: "warning" },
  critical: { label: "Critical", tone: "destructive" },
};

/**
 * A typed temperature in °C ("4", "-18.5", "−18.5", "+3.2") as tenths of a degree, without any
 * floating point; an error for anything else or outside −40 … 60 °C.
 */
export function parseTemperature(text: string): { deci: number } | { error: string } {
  const cleaned = text
    .trim()
    .replace(/−/g, "-")
    .replace(/\s*°?\s*C?$/i, "");
  const match = /^([+-]?)(\d{1,2})(?:[.,](\d))?$/.exec(cleaned);
  if (!match) return { error: "Enter degrees Celsius with at most one decimal, e.g. 4 or -18.5" };
  const sign = match[1] === "-" ? -1 : 1;
  const deci = sign * (Number(match[2]) * 10 + Number(match[3] ?? "0"));
  if (deci < MIN_TEMPERATURE_DECI) return { error: "Below −40 °C — check the reading" };
  if (deci > MAX_TEMPERATURE_DECI) return { error: "Above 60 °C — check the reading" };
  return { deci: deci === 0 ? 0 : deci };
}

/** Tenths of a degree as the text a field shows ("-18.5", "4.0"). */
export function temperatureText(deci: number): string {
  const sign = deci < 0 ? "-" : "";
  const abs = Math.abs(deci);
  return `${sign}${Math.trunc(abs / 10)}.${abs % 10}`;
}

/** "0.0 °C to 5.0 °C"; a frozen range with no real lower limit reads "−18.0 °C or colder". */
export function rangeText(minDeci: number, maxDeci: number): string {
  if (minDeci <= MIN_TEMPERATURE_DECI) return `${formatTemperature(maxDeci)} or colder`;
  return `${formatTemperature(minDeci)} to ${formatTemperature(maxDeci)}`;
}

/** "every 4 hours", "every 30 minutes", "every 1 hour 30 minutes". */
export function intervalText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts = [
    hours > 0 ? `${hours} hour${hours === 1 ? "" : "s"}` : "",
    rest > 0 ? `${rest} minute${rest === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return `every ${parts.join(" ")}`;
}
