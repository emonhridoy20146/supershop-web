"use client";

import type { SupplierListItemDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { purchasingKeys } from "@/features/purchasing/api";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";

export const procurementKeys = {
  all: ["procurement"] as const,
  list: (kind: "requisitions" | "rfqs" | "price-lists", query: object) =>
    ["procurement", kind, query] as const,
  one: (kind: "requisitions" | "rfqs" | "price-lists", id: string) =>
    ["procurement", kind, "one", id] as const,
  comparison: (rfqId: string) => ["procurement", "rfqs", "comparison", rfqId] as const,
  toOrder: ["procurement", "requisitions", "to-order"] as const,
  terms: (supplierId: string) => ["procurement", "terms", supplierId] as const,
  trade: (kind: "rebates" | "claims" | "debit-notes", query: object) =>
    ["procurement", kind, query] as const,
  tradeOne: (kind: "claims" | "debit-notes", id: string) =>
    ["procurement", kind, "one", id] as const,
};

/** Every procurement write: purchase orders may appear from it, so purchasing refreshes too. */
export function useProcurementMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [procurementKeys.all, purchasingKeys.all, ["audit"], ["workflow"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

/** Every active supplier, for choosing one per product. */
export function useActiveSuppliers() {
  return useQuery({
    queryKey: ["procurement", "suppliers", "active"],
    queryFn: () =>
      fetchAllPages<SupplierListItemDto>("/suppliers", { status: "active", sort: "name" }),
    staleTime: 60_000,
  });
}
