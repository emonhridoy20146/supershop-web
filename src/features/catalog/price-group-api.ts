"use client";

import type { PriceGroupDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";

/* Price groups' queries, apart from their screens: the product page reads every group (05 §11). */

export const priceGroupKeys = {
  all: ["price-groups"] as const,
  list: (query: object) => ["price-groups", "list", query] as const,
  every: (status: string) => ["price-groups", "every", status] as const,
  detail: (id: string) => ["price-groups", "detail", id] as const,
  prices: (id: string, query: object) => ["price-groups", "prices", id, query] as const,
};

/** Every price group (for the price dialog and filters), by code. */
export function useAllPriceGroups(status: "active" | "all" = "active") {
  return useQuery({
    queryKey: priceGroupKeys.every(status),
    queryFn: () => fetchAllPages<PriceGroupDto>("/price-groups", { status, sort: "code" }),
    staleTime: 60_000,
  });
}

export function usePriceGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch" | "put"; path: string; body?: unknown }) =>
      api[input.method]<PriceGroupDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: priceGroupKeys.all }),
        // Branch prices resolve through groups.
        queryClient.invalidateQueries({ queryKey: ["products"] }),
      ]),
  });
}
