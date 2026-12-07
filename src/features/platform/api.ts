"use client";

import type {
  EffectiveFeatureFlagsDto,
  FeatureFlagDto,
  FeatureFlagKey,
  ImpersonationDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import { defaultOf } from "./flags-model";

const ROOT = ["platform"] as const;
const FLAGS_FRESH_MS = 60_000;
const HISTORY_PAGE_SIZE = 25;

export const platformKeys = {
  all: ROOT,
  flags: [...ROOT, "feature-flags"] as const,
  effective: (branchId: string | null) =>
    [...ROOT, "feature-flags", "effective", branchId] as const,
  viewAs: (query: object) => [...ROOT, "impersonation", query] as const,
  myViews: (page: number) => [...ROOT, "impersonation", "mine", page] as const,
};

export const FEATURE_FLAGS = "/settings/feature-flags";
export const VIEW_AS_HISTORY = "/settings/view-as";

export const useFeatureFlags = () =>
  useQuery({
    queryKey: platformKeys.flags,
    queryFn: () => api.get<FeatureFlagDto[]>("/feature-flags"),
  });

/** OPS-05: whether a flag is on at the branch being worked in (its default until the API answers). */
export function useFeature(key: FeatureFlagKey): boolean {
  const { activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const flags = useQuery({
    queryKey: platformKeys.effective(branchId),
    queryFn: () => api.get<EffectiveFeatureFlagsDto>("/feature-flags/effective"),
    staleTime: FLAGS_FRESH_MS,
  });
  return flags.data?.[key] ?? defaultOf(key);
}

export const useViewAsHistory = (query: { page: number; targetUserId?: string }) =>
  useQuery({
    queryKey: platformKeys.viewAs(query),
    queryFn: () =>
      api.list<ImpersonationDto>("/impersonation", {
        query: { page: query.page, pageSize: HISTORY_PAGE_SIZE, targetUserId: query.targetUserId },
      }),
  });

const MY_VIEWS_PAGE_SIZE = 10;

/** OPS-08: when someone viewed the system as the signed-in user. */
export const useMyViews = (page: number) =>
  useQuery({
    queryKey: platformKeys.myViews(page),
    queryFn: () =>
      api.list<ImpersonationDto>("/impersonation/mine", {
        query: { page, pageSize: MY_VIEWS_PAGE_SIZE },
      }),
  });

export function useSetFlag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { key: FeatureFlagKey; body: unknown }) =>
      api.put<FeatureFlagDto>(`/feature-flags/${input.key}`, input.body),
    // The list and every branch's effective flags change with it.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: platformKeys.all }),
  });
}

/**
 * OPS-08: starting or stopping a view swaps who the session is, so everything cached is for the
 * other person: drop it all and read `/auth/me` again.
 */
export function useViewAs() {
  const queryClient = useQueryClient();
  const reset = async () => {
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== queryKeys.me[0] });
    await queryClient.invalidateQueries({ queryKey: queryKeys.me });
  };
  const start = useMutation({
    mutationFn: (body: unknown) => api.post<ImpersonationDto>("/impersonation/start", body),
    onSuccess: reset,
  });
  const stop = useMutation({
    mutationFn: () => api.post<ImpersonationDto>("/impersonation/stop", {}),
    onSuccess: reset,
  });
  return { start, stop };
}
