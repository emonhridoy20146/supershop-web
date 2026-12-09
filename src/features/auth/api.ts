"use client";

import type {
  LoginResultDto,
  MeDto,
  SecondStepRequiredDto,
  SessionDto,
  TrustedDeviceDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import type { PortalAudience } from "./portals";

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api.get<MeDto>("/auth/me"),
    staleTime: 60_000,
  });
}

/** AUTH-13: a portal sign-in answers with this when a code went by SMS instead of a session. */
export function isSecondStep(
  result: LoginResultDto | SecondStepRequiredDto,
): result is SecondStepRequiredDto {
  return "twoStep" in result && result.twoStep === true;
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      identifier: string;
      password: string;
      /** AUTH-05: supplier-portal users sign in with `supplier`, investors with `investor`. */
      audience?: "staff" | PortalAudience;
    }) =>
      api.post<LoginResultDto | SecondStepRequiredDto>(
        "/auth/login",
        { ...body, client: "web" },
        { branchId: null },
      ),
    onSuccess: (result) => {
      if (isSecondStep(result)) return;
      queryClient.clear();
      queryClient.setQueryData(queryKeys.me, result);
    },
  });
}

/**
 * AUTH-13 / AUTH-03: the second step of a sign-in — the code from the SMS. Staff may ask for the
 * device to be remembered; the API then sets an httpOnly cookie that skips the code next time.
 */
export function useLoginVerify() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      identifier: string;
      code: string;
      audience: "staff" | PortalAudience;
      rememberDevice?: boolean;
    }) =>
      api.post<LoginResultDto>(
        "/auth/login/verify",
        { ...body, client: "web" },
        { branchId: null },
      ),
    onSuccess: (me) => {
      queryClient.clear();
      queryClient.setQueryData(queryKeys.me, me);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>("/auth/logout", undefined, { branchId: null }),
    onSettled: () => queryClient.clear(),
  });
}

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
