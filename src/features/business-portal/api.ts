"use client";

import type { PortalMeDto } from "@supershop/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Query } from "@/lib/api";

/** Portal requests carry no back-office branch: the company is read from the buyer's session. */
export const NO_BRANCH = { branchId: null } as const;
export const BUSINESS_PAGE_SIZE = 20;
const ME_STALE_MS = 300_000;

export const businessKeys = {
  all: ["business-portal"] as const,
  me: ["business-portal", "me"] as const,
  list: (path: string, query: object) => ["business-portal", "list", path, query] as const,
  one: (path: string, id: string) => ["business-portal", "one", path, id] as const,
};

export function useBuyer() {
  return useQuery({
    queryKey: businessKeys.me,
    queryFn: () => api.get<PortalMeDto>("/business-portal/me", NO_BRANCH),
    staleTime: ME_STALE_MS,
    retry: false,
  });
}

export function useBusinessList<T>(path: string, query: Query) {
  return useQuery({
    queryKey: businessKeys.list(path, query),
    queryFn: () =>
      api.list<T>(`/business-portal/${path}`, {
        ...NO_BRANCH,
        query: { ...query, pageSize: BUSINESS_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useBusinessDocument<T>(path: string, id: string) {
  return useQuery({
    queryKey: businessKeys.one(path, id),
    queryFn: () => api.get<T>(`/business-portal/${path}/${encodeURIComponent(id)}`, NO_BRANCH),
  });
}

/** Every portal write: orders, approvals and quote answers touch each other's lists. */
export function useBusinessMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      api.post<T>(`/business-portal/${path}`, body, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: businessKeys.all }),
  });
}
