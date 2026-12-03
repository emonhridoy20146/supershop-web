import {
  addPaisa,
  businessDateOf,
  leaseSchedule,
  paisa,
  type LeaseScheduleRow,
  type LeaseTaxRowDto,
  type Paisa,
} from "@supershop/shared";

/** The tax (fiscal) year a date falls in, by its start year: July 2026 – June 2027 is 2026. */
export function fiscalYearOf(date: string): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return month >= 7 ? year : year - 1;
}

/** "2026–27" for the fiscal year starting in 2026. */
export function fiscalYearLabel(start: number): string {
  return `${start}–${String((start + 1) % 100).padStart(2, "0")}`;
}

/** The fiscal quarter a date falls in: July–September is Q1. */
export function fiscalQuarterOf(date: string): { fiscalYearStart: number; quarter: 1 | 2 | 3 | 4 } {
  const month = Number(date.slice(5, 7));
  const index = (month + 5) % 12; // July → 0 … June → 11
  return {
    fiscalYearStart: fiscalYearOf(date),
    quarter: (Math.floor(index / 3) + 1) as 1 | 2 | 3 | 4,
  };
}

/** The quarter before this one (for the return due now). */
export function previousQuarter(current: { fiscalYearStart: number; quarter: 1 | 2 | 3 | 4 }): {
  fiscalYearStart: number;
  quarter: 1 | 2 | 3 | 4;
} {
  return current.quarter === 1
    ? { fiscalYearStart: current.fiscalYearStart - 1, quarter: 4 }
    : { fiscalYearStart: current.fiscalYearStart, quarter: (current.quarter - 1) as 1 | 2 | 3 };
}

/** The last day of the lease: the day before the same date `termMonths` later. */
export function leaseEndOn(startOn: string, termMonths: number): string {
  const [year, month, day] = startOn.split("-").map(Number) as [number, number, number];
  const end = new Date(Date.UTC(year, month - 1 + termMonths, day));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

/**
 * What a lease being typed will book: the present value (right-of-use asset and liability) and
 * its schedule, from the shared calculation the server uses; null until the inputs are usable.
 */
export function leasePreview(input: {
  monthlyRentPaisa: Paisa | null;
  termMonths: number | null;
  discountRateBp: number | null;
}): { presentValuePaisa: Paisa; rows: LeaseScheduleRow[]; totalRentPaisa: Paisa } | null {
  const { monthlyRentPaisa, termMonths, discountRateBp } = input;
  if (monthlyRentPaisa === null || monthlyRentPaisa <= 0) return null;
  if (termMonths === null || !Number.isInteger(termMonths) || termMonths < 2 || termMonths > 360)
    return null;
  if (discountRateBp === null || discountRateBp < 0 || discountRateBp > 5_000) return null;
  const schedule = leaseSchedule({ monthlyRentPaisa, months: termMonths, rateBp: discountRateBp });
  return {
    presentValuePaisa: schedule.presentValuePaisa,
    rows: schedule.rows,
    totalRentPaisa: addPaisa(paisa(0), ...schedule.rows.map((row) => paisa(row.rentPaisa))),
  };
}

/** The tax reconciliation's totals over every lease. */
export function leaseTaxTotals(rows: readonly LeaseTaxRowDto[]): {
  depreciationPaisa: Paisa;
  interestPaisa: Paisa;
  bookExpensePaisa: Paisa;
  rentPaisa: Paisa;
  differencePaisa: Paisa;
} {
  const sum = (pick: (row: LeaseTaxRowDto) => number) =>
    addPaisa(paisa(0), ...rows.map((row) => paisa(pick(row))));
  return {
    depreciationPaisa: sum((row) => row.depreciationPaisa),
    interestPaisa: sum((row) => row.interestPaisa),
    bookExpensePaisa: sum((row) => row.bookExpensePaisa),
    rentPaisa: sum((row) => row.rentPaisa),
    differencePaisa: sum((row) => row.differencePaisa),
  };
}

/** Today's business date (Dhaka), outside components so render stays pure. */
export function financeToday(): string {
  return businessDateOf(new Date());
}
