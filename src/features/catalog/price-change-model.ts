import type { PriceChangeDto, PriceChangeStatus } from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/**
 * Price changes and their maker-checker (PRC-01, PRC-02, AUTH-16, D-188): a change waits for
 * someone else with `product.price.approve` before it moves the price.
 */

export const PRICE_CHANGES = "/products/price-changes";

export const PRICE_STATUS: Readonly<Record<PriceChangeStatus, Status>> = {
  pending_approval: "pending",
  scheduled: "approved",
  applied: "posted",
  rejected: "rejected",
  cancelled: "cancelled",
  failed: "voided",
};

export const PRICE_STATUS_LABEL: Readonly<Record<PriceChangeStatus, string>> = {
  pending_approval: "Waiting for approval",
  scheduled: "Scheduled",
  applied: "Applied",
  rejected: "Rejected",
  cancelled: "Cancelled",
  failed: "Failed",
};

/** Where a price change applies: one branch, a price group, or the base price. */
export function whereOf(change: Pick<PriceChangeDto, "branch" | "priceGroup">): string {
  if (change.branch) return change.branch.code;
  if (change.priceGroup) return `Group ${change.priceGroup.code}`;
  return "All branches";
}

/** The maker can withdraw a change until it applies. */
export function canCancel(change: Pick<PriceChangeDto, "status">): boolean {
  return change.status === "scheduled" || change.status === "pending_approval";
}

/** Someone other than the maker decides a waiting change (the API checks it again). */
export function canDecide(
  change: Pick<PriceChangeDto, "status" | "createdBy">,
  userId: string | null,
): boolean {
  return change.status === "pending_approval" && userId !== null && change.createdBy?.id !== userId;
}

/** True when the change is the signed-in person's own and waits for someone else. */
export function isOwnWaiting(
  change: Pick<PriceChangeDto, "status" | "createdBy">,
  userId: string | null,
): boolean {
  return change.status === "pending_approval" && userId !== null && change.createdBy?.id === userId;
}

/** Who decided the change, and why when it was rejected; null while it waits. */
export function decisionText(
  change: Pick<PriceChangeDto, "approvedBy" | "rejectedBy" | "rejectReason">,
): string | null {
  if (change.rejectedBy)
    return `Rejected by ${change.rejectedBy.name}${change.rejectReason ? `: ${change.rejectReason}` : ""}`;
  if (change.approvedBy) return `Approved by ${change.approvedBy.name}`;
  return null;
}

/** The note under a change: its reason, who asked, who decided. */
export function changeNote(change: PriceChangeDto): string {
  return [
    change.reason ?? change.failureReason,
    change.createdBy ? `by ${change.createdBy.name}` : null,
    decisionText(change),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What to tell the maker once a change is saved. */
export function savedMessage(
  status: PriceChangeStatus,
  fallback: string,
): { text: string; waiting: boolean } {
  if (status === "pending_approval")
    return {
      text: "Sent for approval. The price changes once someone else approves it.",
      waiting: true,
    };
  return { text: fallback, waiting: false };
}

/** A count of saved changes in words, saying how many wait for approval. */
export function savedPricesText(changes: readonly Pick<PriceChangeDto, "status">[]): string {
  const waiting = changes.filter((change) => change.status === "pending_approval").length;
  const plural = (count: number) => `${count} price${count === 1 ? "" : "s"}`;
  if (waiting === 0) return `Saved ${plural(changes.length)}`;
  if (waiting === changes.length) return `Sent ${plural(waiting)} for approval`;
  return `Saved ${plural(changes.length - waiting)}; ${plural(waiting)} ${waiting === 1 ? "waits" : "wait"} for approval`;
}

const STATUSES: ReadonlySet<string> = new Set<PriceChangeStatus>([
  "pending_approval",
  "scheduled",
  "applied",
  "rejected",
  "cancelled",
  "failed",
]);

/** The status of a saved change from an untyped mutation result; null when it is not one. */
export function statusOf(result: unknown): PriceChangeStatus | null {
  if (typeof result !== "object" || result === null || !("status" in result)) return null;
  const { status } = result;
  return typeof status === "string" && STATUSES.has(status) ? (status as PriceChangeStatus) : null;
}

/**
 * What an empty price means: for a branch or group it falls back to the base price; for a
 * base-price change it was not recorded yet (the change has not applied).
 */
export function emptyPriceText(change: Pick<PriceChangeDto, "branch" | "priceGroup">): string {
  return change.branch || change.priceGroup ? "Base" : "—";
}
