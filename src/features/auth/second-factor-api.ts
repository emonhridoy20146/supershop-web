"use client";

import type {
  RecoveryCodesDto,
  SecondFactorStatusDto,
  SecondStepRequiredDto,
  TotpEnrolmentDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";

/*
 * OPS-10 (D-231): the authenticator app and recovery codes. Apart from ./api, which the app shell
 * loads on every screen; these load only with the sign-in step, the setup and My account.
 */
/** OPS-10: the authenticator is not at hand — the sign-in code by SMS instead (when allowed). */
export function useLoginSmsCode() {
  return useMutation({
    mutationFn: (body: { identifier: string; challenge: string }) =>
      api.post<SecondStepRequiredDto>("/auth/login/sms-code", body, { branchId: null }),
  });
}

/** OPS-10: where the caller's authenticator app and recovery codes stand. */
export function useSecondFactor() {
  return useQuery({
    queryKey: queryKeys.secondFactor,
    queryFn: () => api.get<SecondFactorStatusDto>("/auth/second-factor", { branchId: null }),
  });
}

/** OPS-10: the password opens the setup and returns the secret to add to the app. */
export function useStartTotp() {
  return useMutation({
    mutationFn: (password: string) =>
      api.post<TotpEnrolmentDto>(
        "/auth/second-factor/totp/start",
        { password },
        { branchId: null },
      ),
  });
}

/** OPS-10: the app's first code switches it on and returns the recovery codes (shown once). */
export function useConfirmTotp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      api.post<RecoveryCodesDto>("/auth/second-factor/totp/confirm", { code }, { branchId: null }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.secondFactor });
    },
  });
}

/** OPS-10: a new set of recovery codes; the old ones stop working. */
export function useRegenerateRecoveryCodes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      api.post<RecoveryCodesDto>("/auth/second-factor/recovery-codes", { code }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.secondFactor }),
  });
}

/** OPS-10: switch the authenticator off (refused while a role requires it). */
export function useDisableTotp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { password: string; code: string }) =>
      api.post<unknown>("/auth/second-factor/totp/disable", body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.secondFactor });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}
