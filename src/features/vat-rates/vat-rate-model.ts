import {
  parsePercentBp,
  VAT_APPROVAL_SLOT_LABELS,
  VAT_APPROVAL_SLOTS,
  type VatApprovalSlot,
  type VatRateChangeDto,
  type VatRateChangeStatus,
} from "@supershop/shared";
import { formatPercent } from "@/lib/format";

/**
 * AUTH-16 part 2 (D-189): a product's VAT rate or exemption changes through a request that a VAT
 * officer and a finance head approve — two different people, neither the one who asked.
 */

export const VAT_RATE_CHANGES = "/vat/rate-changes";

export type Tone = "neutral" | "success" | "warning" | "destructive";

export const REQUEST_STATUS_TONES: Readonly<Record<VatRateChangeStatus, Tone>> = {
  pending: "warning",
  applied: "success",
  rejected: "destructive",
  cancelled: "neutral",
};

export const REQUEST_STATUS_LABELS: Readonly<Record<VatRateChangeStatus, string>> = {
  pending: "Waiting for approval",
  applied: "Applied",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** "Exempt", or the rate: "15%". */
export function vatText(rateBp: number, exempt: boolean): string {
  return exempt ? "Exempt" : formatPercent(rateBp);
}

export function fromText(change: VatRateChangeDto): string {
  return vatText(change.oldVatRateBp, change.oldVatExempt);
}

export function toText(change: VatRateChangeDto): string {
  return vatText(change.newVatRateBp, change.newVatExempt);
}

type Person = { readonly id: string; readonly name: string } | null;

function approverOf(change: VatRateChangeDto, slot: VatApprovalSlot): Person {
  return slot === "vat" ? change.vatApprovedBy : change.financeApprovedBy;
}

function approvedAtOf(change: VatRateChangeDto, slot: VatApprovalSlot): string | null {
  return slot === "vat" ? change.vatApprovedAt : change.financeApprovedAt;
}

export interface SlotView {
  readonly slot: VatApprovalSlot;
  readonly label: string;
  readonly by: string | null;
  readonly at: string | null;
}

/** Both approvals, given or not. */
export function slotsOf(change: VatRateChangeDto): SlotView[] {
  return VAT_APPROVAL_SLOTS.map((slot) => ({
    slot,
    label: VAT_APPROVAL_SLOT_LABELS[slot],
    by: approverOf(change, slot)?.name ?? null,
    at: approvedAtOf(change, slot),
  }));
}

/** How many of the two approvals are given: "1 of 2 approvals". */
export function approvalCount(change: VatRateChangeDto): string {
  const given = VAT_APPROVAL_SLOTS.filter((slot) => approverOf(change, slot) !== null).length;
  return `${given} of ${VAT_APPROVAL_SLOTS.length} approvals`;
}

/**
 * The approvals the signed-in person may give now: a slot not yet given, for which they hold the
 * permission, when they did not ask and did not give the other slot (the API checks it again).
 */
export function slotsFor(
  change: VatRateChangeDto,
  userId: string,
  held: Readonly<Record<VatApprovalSlot, boolean>>,
): VatApprovalSlot[] {
  if (change.status !== "pending" || change.createdBy?.id === userId) return [];
  const gaveOne = VAT_APPROVAL_SLOTS.some((slot) => approverOf(change, slot)?.id === userId);
  if (gaveOne) return [];
  return VAT_APPROVAL_SLOTS.filter((slot) => held[slot] && approverOf(change, slot) === null);
}

/** A checker who did not ask may reject a waiting request. */
export function canRejectRequest(
  change: VatRateChangeDto,
  userId: string,
  holdsEither: boolean,
): boolean {
  return change.status === "pending" && holdsEither && change.createdBy?.id !== userId;
}

/** Whoever may change products may withdraw a waiting request. */
export function canCancelRequest(change: Pick<VatRateChangeDto, "status">): boolean {
  return change.status === "pending";
}

/** The line under a request: who asked, and what happened to it. */
export function outcomeText(change: VatRateChangeDto): string | null {
  if (change.status === "rejected")
    return `Rejected by ${change.rejectedBy?.name ?? "someone"}${change.rejectReason ? `: ${change.rejectReason}` : ""}`;
  if (change.status === "cancelled") return `Cancelled by ${change.cancelledBy?.name ?? "someone"}`;
  if (change.status === "applied") return "Applied to the product";
  return approvalCount(change);
}

export interface RequestForm {
  rate: string;
  exempt: boolean;
  reason: string;
}

export function requestFormOf(product: { vatRateBp: number; vatExempt: boolean }): RequestForm {
  return {
    rate: formatPercent(product.vatRateBp, { symbol: false }),
    exempt: product.vatExempt,
    reason: "",
  };
}

/** The rate typed, in basis points; null when it does not read as a rate. */
export function rateOf(text: string): number | null {
  try {
    return parsePercentBp(text);
  } catch {
    return null;
  }
}

export function requestProblems(
  form: RequestForm,
  current: { vatRateBp: number; vatExempt: boolean },
): Record<string, string> {
  const problems: Record<string, string> = {};
  const rate = rateOf(form.rate);
  if (rate === null) problems.rate = "Enter a rate from 0 to 100, e.g. 15 or 7.5";
  else if (rate === current.vatRateBp && form.exempt === current.vatExempt)
    problems.rate = "Choose a different rate or exemption";
  if (!form.reason.trim()) problems.reason = "Say why, e.g. the SRO that changes it";
  return problems;
}

export function requestBody(form: RequestForm, id: string, productId: string) {
  return {
    id,
    productId,
    vatRateBp: rateOf(form.rate) ?? 0,
    vatExempt: form.exempt,
    reason: form.reason.trim(),
  };
}
