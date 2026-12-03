"use client";

import type {
  FarmBenchmarkDto,
  FarmCollectionDto,
  FarmerDto,
  FarmPayoutDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const farmKeys = {
  all: ["farm"] as const,
  farmers: (query: object) => ["farm", "farmers", query] as const,
  farmer: (id: string) => ["farm", "farmer", id] as const,
  benchmarks: (branchId: string, date: string) => ["farm", "benchmarks", branchId, date] as const,
  collections: (query: object) => ["farm", "collections", query] as const,
  collection: (id: string) => ["farm", "collection", id] as const,
  payout: (id: string) => ["farm", "payout", id] as const,
};

export const farmerRoute = (id: string) => `/purchasing/farm/farmers/${id}`;
export const collectionRoute = (id: string) => `/purchasing/farm/collections/${id}`;
export const payoutRoute = (id: string) => `/purchasing/farm/payouts/${id}`;

export function useFarmer(id: string) {
  return useQuery({
    queryKey: farmKeys.farmer(id),
    queryFn: () => api.get<FarmerDto>(`/farmers/${id}`),
  });
}

/** Active farmers matching the typed name, code or mobile (for pickers). */
export async function searchFarmers(q: string): Promise<readonly FarmerDto[]> {
  return (
    await api.list<FarmerDto>("/farmers", { query: { q, pageSize: 20, sort: "name" } })
  ).data.filter((farmer) => farmer.isActive);
}

/** A centre's benchmark prices for a day; `null` waits. */
export function useBenchmarks(branchId: string | null, date: string) {
  return useQuery({
    queryKey: farmKeys.benchmarks(branchId ?? "none", date),
    queryFn: () =>
      api.get<FarmBenchmarkDto[]>("/farm-benchmarks", {
        query: { branchId: branchId ?? "", date },
      }),
    enabled: branchId !== null && branchId !== "",
  });
}

export function useCollection(id: string) {
  return useQuery({
    queryKey: farmKeys.collection(id),
    queryFn: () => api.get<FarmCollectionDto>(`/farm-collections/${id}`),
  });
}

/** Every unpaid collection of a centre (what a payout can cover). */
export function useUnpaidCollections(branchId: string) {
  return useQuery({
    queryKey: farmKeys.collections({ branchId, paid: "false", every: true }),
    queryFn: async () => {
      const rows: FarmCollectionDto[] = [];
      for (let page = 1; page <= 10; page += 1) {
        const result = await api.list<FarmCollectionDto>("/farm-collections", {
          query: { branchId, paid: "false", page, pageSize: 100, sort: "collectedOn" },
        });
        rows.push(...result.data);
        if (rows.length >= result.meta.total || result.data.length === 0) break;
      }
      return rows;
    },
    enabled: branchId !== "",
  });
}

export function usePayout(id: string) {
  return useQuery({
    queryKey: farmKeys.payout(id),
    queryFn: () => api.get<FarmPayoutDto>(`/farm-payouts/${id}`),
  });
}

/** Writes to the farm endpoints; everything farm (and stock, payables) is re-read after. */
export function useFarmMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "put"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [farmKeys.all, ["purchasing"], ["inventory"], ["suppliers"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
