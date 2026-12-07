"use client";

import type { PromotionDto, SegmentDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllPages } from "@/features/settings/api";
import { api } from "@/lib/api";

export const marketingKeys = {
  all: ["marketing"] as const,
  list: (kind: string, query: object) => ["marketing", kind, "list", query] as const,
  item: (kind: string, id: string) => ["marketing", kind, "item", id] as const,
  messages: (kind: string, id: string, query: object) =>
    ["marketing", kind, "messages", id, query] as const,
};

/** Marketing writes refresh marketing, segments, the message log and the audit trail. */
export function useMarketingMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown; method?: "post" | "patch" }) =>
      api[input.method ?? "post"]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [marketingKeys.all, ["segments"], ["messaging"], ["audit"], ["customers"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Active segments, by name, to address a campaign or narrow an automation. */
export function useActiveSegments() {
  return useQuery({
    queryKey: ["segments", "every", "active"],
    queryFn: () => fetchAllPages<SegmentDto>("/segments", { active: "active", sort: "name" }),
    staleTime: 60_000,
  });
}

/** Running promotions that take coupon codes, for personal coupons. */
export function useCouponPromotions() {
  return useQuery({
    queryKey: ["promotions", "coupon-only", "running"],
    queryFn: () =>
      fetchAllPages<PromotionDto>("/promotions", {
        status: "running",
        couponOnly: true,
        sort: "name",
      }),
    staleTime: 60_000,
  });
}
