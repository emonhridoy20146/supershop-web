"use client";

import type { SegmentDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAllCategories } from "@/features/catalog/api";
import { useAllCustomerGroups, useTiers } from "@/features/customers/api";
import { useAllBranches } from "@/features/settings/common";
import { api } from "@/lib/api";
import type { NameLookup } from "./model";

export const segmentKeys = {
  all: ["segments"] as const,
  list: (query: object) => ["segments", "list", query] as const,
  item: (id: string) => ["segments", "item", id] as const,
  members: (id: string, query: object) => ["segments", "members", id, query] as const,
  preview: (rules: object) => ["segments", "preview", rules] as const,
};

export const useSegment = (id: string) =>
  useQuery({
    queryKey: segmentKeys.item(id),
    queryFn: () => api.get<SegmentDto>(`/segments/${id}`),
  });

/** Segment writes refresh the segments, customers (coupons, tiers) and the audit trail. */
export function useSegmentMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown; method?: "post" | "patch" }) =>
      api[input.method ?? "post"]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [segmentKeys.all, ["customers"], ["audit"], ["promotions"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** The lists the condition editors choose from, and one name lookup over all of them. */
export function useConditionChoices() {
  const tiers = useTiers("all");
  const groups = useAllCustomerGroups("all");
  const branches = useAllBranches("all");
  const categories = useAllCategories("all");
  const names = new Map<string, string>([
    ...(tiers.data ?? []).map((tier) => [tier.id, tier.name] as const),
    ...(groups.data ?? []).map((group) => [group.id, group.name] as const),
    ...(branches.data ?? []).map((branch) => [branch.id, branch.name] as const),
    ...(categories.data ?? []).map(
      (category) => [category.id, category.path.join(" › ") || category.name] as const,
    ),
  ]);
  const lookup: NameLookup = (id) => names.get(id);
  return { tiers, groups, branches, categories, lookup };
}
