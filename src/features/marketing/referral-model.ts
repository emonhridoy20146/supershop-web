/**
 * Pure helpers of the referral screens (task 7.6, MKT-07, D-168): statuses, the "who referred
 * them" form checked like the API, and how a referral reads from one customer's side.
 */
import { createReferralBodySchema, type ReferralDto, type ReferralStatus } from "@supershop/shared";
import type { Tone } from "./model";

export const REFERRAL_STATUS_TONES: Readonly<Record<ReferralStatus, Tone>> = {
  pending: "info",
  qualified: "warning",
  rewarded: "success",
  cancelled: "neutral",
};

/** Only a referral not yet rewarded can be cancelled. */
export const canCancelReferral = (status: ReferralStatus): boolean =>
  status === "pending" || status === "qualified";

export type ReferrerBy = "code" | "customer";

export interface ReferralForm {
  readonly by: ReferrerBy;
  readonly code: string;
  readonly referrerId: string | null;
}

export const emptyReferralForm = (): ReferralForm => ({ by: "code", code: "", referrerId: null });

export function referralBody(form: ReferralForm, id: string, refereeId: string) {
  return {
    id,
    refereeId,
    referrerCode: form.by === "code" ? form.code.trim().toUpperCase() || null : null,
    referrerId: form.by === "customer" ? form.referrerId : null,
  };
}

export function referralProblem(form: ReferralForm, id: string, refereeId: string): string | null {
  if (form.by === "code" && !form.code.trim()) return "Type the referral code the customer gave";
  if (form.by === "customer" && !form.referrerId) return "Choose who referred them";
  const parsed = createReferralBodySchema.safeParse(referralBody(form, id, refereeId));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the referral");
}

/** From one customer's page: who they brought, or who brought them. */
export function referralSideText(
  referral: Pick<ReferralDto, "referrer" | "referee">,
  customerId: string,
) {
  return referral.referee.id === customerId
    ? `Referred by ${referral.referrer.name}`
    : `Brought ${referral.referee.name}`;
}

/** "120 + 50 points" once rewarded. */
export function rewardText(
  referral: Pick<ReferralDto, "status" | "referrerPoints" | "refereePoints">,
) {
  if (referral.status !== "rewarded") return "—";
  return `${referral.referrerPoints.toLocaleString("en-US")} + ${referral.refereePoints.toLocaleString("en-US")} points`;
}
