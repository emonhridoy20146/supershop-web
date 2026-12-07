"use client";

import type { LocationDto, StockCardDto, UnitDto, VariantStockDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api, type Query } from "@/lib/api";

/** Everything stock-related is cached under "inventory" so any posting refreshes all of it. */
export const inventoryKeys = {
  all: ["inventory"] as const,
  stock: (query: object) => ["inventory", "stock", query] as const,
  variant: (variantId: string, branchId: string | null) =>
    ["inventory", "variant", variantId, branchId ?? "acting"] as const,
  card: (variantId: string, query: object) => ["inventory", "card", variantId, query] as const,
  locations: (branchId: string | null, status: string) =>
    ["inventory", "locations", branchId ?? "acting", status] as const,
  documents: (kind: string, query?: object) =>
    query ? (["inventory", kind, query] as const) : (["inventory", kind] as const),
  document: (kind: string, id: string) => ["inventory", kind, "detail", id] as const,
};

export function useLocations(branchId: string | null, status: "active" | "all" = "active") {
  return useQuery({
    queryKey: inventoryKeys.locations(branchId, status),
    queryFn: () =>
      api.get<LocationDto[]>("/locations", {
        query: { status, ...(branchId ? { branchId } : {}) },
      }),
    staleTime: 60_000,
  });
}

export const useVariantStock = (variantId: string, branchId: string | null) =>
  useQuery({
    queryKey: inventoryKeys.variant(variantId, branchId),
    queryFn: () =>
      api.get<VariantStockDto>(`/stock/variants/${variantId}`, {
        query: branchId ? { branchId } : {},
      }),
  });

export const useStockCard = (variantId: string, query: Query) =>
  useQuery({
    queryKey: inventoryKeys.card(variantId, query),
    queryFn: () => api.getPage<StockCardDto>(`/stock/variants/${variantId}/card`, { query }),
    placeholderData: (previous) => previous,
  });

/** Any inventory write; every inventory list and card is refreshed afterwards. */
export function useInventoryMutation() {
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
    onSuccess: () =>
      Promise.all(
        [inventoryKeys.all, ["workflow"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Whether a unit takes decimals (kg, l) or only whole numbers (pc, ctn), by its code. */
export function useFractionUnits(): ((unitCode: string) => boolean) & { ready: boolean } {
  const units = useQuery({
    queryKey: ["units", { every: "all" }],
    queryFn: () => fetchAllPages<UnitDto>("/units", { status: "all", sort: "code" }),
    staleTime: 60_000,
  });
  const allows = (unitCode: string) =>
    units.data?.find((unit) => unit.code === unitCode)?.allowsFraction ?? false;
  return Object.assign(allows, { ready: units.isSuccess });
}
