"use client";

import type { SessionDto, TrustedDeviceDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api.post<{ endedSessions: number }>("/auth/password", body, { branchId: null }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.me }),
  });
}

export function useChangePin() {
  return useMutation({
    mutationFn: (body: { currentPassword: string; pin: string }) =>
      api.post<{ endedSessions: number }>("/auth/pin", body, { branchId: null }),
  });
}

export function useMySessions() {
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: () => api.get<SessionDto[]>("/auth/sessions"),
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<void>(`/auth/sessions/${id}/revoke`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  });
}

export function useRevokeAllSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ ended: number }>("/auth/sessions/revoke-all", { keepCurrent: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
      // AUTH-03: signing out everywhere also forgets the remembered devices.
      void queryClient.invalidateQueries({ queryKey: queryKeys.trustedDevices });
    },
  });
}

/** AUTH-03: the devices that skip the sign-in code. */
export function useTrustedDevices() {
  return useQuery({
    queryKey: queryKeys.trustedDevices,
    queryFn: () => api.get<TrustedDeviceDto[]>("/auth/trusted-devices"),
  });
}

/** AUTH-03: forget every remembered device; each one asks for a code at its next sign-in. */
export function useForgetTrustedDevices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<{ forgotten: number }>("/auth/trusted-devices"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.trustedDevices }),
  });
}
