"use client";

import type { LoginResultDto, SecondStepMethod, SecondStepRequiredDto } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import type { PortalAudience } from "./portals";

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
      /** OPS-10: the authenticator's code or a recovery code (SMS when left out). */
      method?: SecondStepMethod;
      /** OPS-10: the challenge an authenticator sign-in answered with. */
      challenge?: string;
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
