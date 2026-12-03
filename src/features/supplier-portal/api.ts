"use client";

import {
  addPaisa,
  paisa,
  subtractPaisa,
  type PortalDashboardDto,
  type PortalSupplierDto,
  type PurchaseOrderStatus,
  type SupplierLedgerType,
} from "@supershop/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, type Query } from "@/lib/api";

/** Portal requests carry no back-office branch: the supplier is read from the session. */
export const NO_BRANCH = { branchId: null } as const;

export const portalKeys = {
  all: ["portal"] as const,
  me: ["portal", "me"] as const,
  dashboard: ["portal", "dashboard"] as const,
  list: (path: string, query: object) => ["portal", "list", path, query] as const,
  one: (path: string, id: string) => ["portal", "one", path, id] as const,
};

export function usePortalSupplier() {
  return useQuery({
    queryKey: portalKeys.me,
    queryFn: () => api.get<PortalSupplierDto>("/supplier-portal/me", NO_BRANCH),
    staleTime: 5 * 60_000,
  });
}

export function usePortalDashboard() {
  return useQuery({
    queryKey: portalKeys.dashboard,
    queryFn: () => api.get<PortalDashboardDto>("/supplier-portal/dashboard", NO_BRANCH),
  });
}

export const PORTAL_PAGE_SIZE = 20;

/** One page of a portal list (orders, bills, returns, payments). */
export function usePortalList<T>(path: string, query: Query) {
  return useQuery({
    queryKey: portalKeys.list(path, query),
    queryFn: () =>
      api.list<T>(`/supplier-portal/${path}`, {
        ...NO_BRANCH,
        query: { ...query, pageSize: PORTAL_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
}

export function usePortalDocument<T>(path: string, id: string) {
  return useQuery({
    queryKey: portalKeys.one(path, id),
    queryFn: () => api.get<T>(`/supplier-portal/${path}/${encodeURIComponent(id)}`, NO_BRANCH),
  });
}

/** How an order reads to the supplier. */
export const PORTAL_ORDER_STATUS: Readonly<
  Record<PurchaseOrderStatus, { label: string; tone: "info" | "success" | "neutral" | "warning" }>
> = {
  draft: { label: "Draft", tone: "neutral" },
  approved: { label: "To deliver", tone: "info" },
  partial: { label: "Partly delivered", tone: "warning" },
  received: { label: "Delivered", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const PORTAL_LEDGER_TYPES: Readonly<Record<SupplierLedgerType, string>> = {
  opening: "Opening balance",
  purchase: "Bill",
  return: "Return to you",
  payment: "Payment",
  advance: "Advance",
  adjustment: "Adjustment",
  debit_note: "Debit note",
  consignment: "Consignment sales",
  rent: "Rent",
  advance_tax: "Advance tax you collected",
};

/** What is still unpaid on a bill: total less paid and returned (never below zero). */
export function billOpen(bill: {
  totalPaisa: number;
  paidPaisa: number;
  returnedPaisa: number;
}): number {
  const open = subtractPaisa(
    paisa(bill.totalPaisa),
    addPaisa(paisa(bill.paidPaisa), paisa(bill.returnedPaisa)),
  );
  return open > 0 ? open : 0;
}

/** The first and last day of the last N days, for a statement's default range. */
export function lastDays(days: number, today: string): { from: string; to: string } {
  const end = new Date(`${today}T00:00:00Z`);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to: today };
}
