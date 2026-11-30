"use client";

import { businessDateOf, formatPercentBp, monthRange } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const vatKeys = {
  all: ["vat"] as const,
  summary: (month: string, branch: string) => ["vat", "summary", month, branch] as const,
  register: (kind: "sales" | "purchase", query: object) => ["vat", kind, query] as const,
  notes: (query: object) => ["vat", "notes", query] as const,
  note: (id: string) => ["vat", "note", id] as const,
  candidates: (query: object) => ["vat", "candidates", query] as const,
};

/** `YYYY-MM` of a business date. */
export function monthOf(businessDate: string): string {
  return businessDate.slice(0, 7);
}

/** The current VAT month and the one before it (the return usually being prepared). */
export function currentMonth(now: Date = new Date()): string {
  return monthOf(businessDateOf(now));
}

export function previousMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, "0")}`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "November 2026". */
export function monthLabel(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`;
}

/** The first and last day of a month, for the registers' date range. */
export function monthDates(month: string): { from: string; to: string } {
  return monthRange(month);
}

/** "15%", "7.5%", "0%" — a VAT rate in basis points. */
export function rateLabel(rateBp: number): string {
  return `${formatPercentBp(rateBp)}%`;
}

export function useVatMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) =>
      api.post<unknown>(input.path, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: vatKeys.all }),
  });
}
