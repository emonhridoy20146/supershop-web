"use client";

import type { CustomerDto, CustomerGroupDto, CustomerTierDto, TierDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";

/** Customers, groups, points and credit are cached under "customers". */
export const customerKeys = {
  all: ["customers"] as const,
  list: (query: object) => ["customers", "list", query] as const,
  detail: (id: string) => ["customers", "detail", id] as const,
  points: (id: string) => ["customers", "points", id] as const,
  pointsLedger: (id: string, query: object) => ["customers", "points-ledger", id, query] as const,
  sales: (id: string, query: object) => ["customers", "sales", id, query] as const,
  insights: (id: string) => ["customers", "insights", id] as const,
  groups: (query: object) => ["customers", "groups", query] as const,
  everyGroup: (status: string) => ["customers", "groups", "every", status] as const,
  tiers: (active: string) => ["customers", "tiers", active] as const,
  customerTier: (id: string) => ["customers", "tier", id] as const,
};

export const useCustomer = (id: string) =>
  useQuery({
    queryKey: customerKeys.detail(id),
    queryFn: () => api.get<CustomerDto>(`/customers/${id}`),
  });

/** Every customer group (for pickers and filters), by name. */
export function useAllCustomerGroups(status: "active" | "all" = "active") {
  return useQuery({
    queryKey: customerKeys.everyGroup(status),
    queryFn: () => fetchAllPages<CustomerGroupDto>("/customer-groups", { status, sort: "name" }),
    staleTime: 60_000,
  });
}

/** MKT-01: the membership tiers, lowest rank first. */
export function useTiers(active: "active" | "inactive" | "all" = "active") {
  return useQuery({
    queryKey: customerKeys.tiers(active),
    queryFn: () => fetchAllPages<TierDto>("/tiers", { active, sort: "rank" }),
    staleTime: 60_000,
  });
}

export const useCustomerTier = (id: string) =>
  useQuery({
    queryKey: customerKeys.customerTier(id),
    queryFn: () => api.get<CustomerTierDto>(`/tiers/customers/${id}`),
  });

/** Any customer write; every customer query is refreshed afterwards. */
export function useCustomerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      method: "post" | "patch" | "put" | "delete";
      path: string;
      body?: unknown;
    }) => {
      if (input.method === "delete") return api.delete<unknown>(input.path);
      return api[input.method]<unknown>(input.path, input.body);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: customerKeys.all }),
  });
}
