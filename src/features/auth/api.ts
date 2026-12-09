"use client";

import type { MeDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";

// Only what every screen needs (the signed-in user, signing out) lives here, because the shells
// load it; the sign-in and account hooks are in ./login-api and ./account-api (05 §11).

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api.get<MeDto>("/auth/me"),
    staleTime: 60_000,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>("/auth/logout", undefined, { branchId: null }),
    onSettled: () => queryClient.clear(),
  });
}
