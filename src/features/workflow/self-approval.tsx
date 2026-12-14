import type { MeDto } from "@supershop/shared";
import { cn } from "@/lib/cn";

/**
 * Owner decisions 2026-12-14: the owner may approve documents they created (D-272,
 * `security.ownerMayApproveOwn`), and in small-team mode so may anyone who holds the approve
 * permission (D-273, `security.smallTeamMode`); the API records it as a self-approval. The API
 * checks it again.
 */
export function mayApproveOwn(me: Pick<MeDto, "mayApproveOwn"> | null | undefined): boolean {
  return me?.mayApproveOwn === true;
}

/** Whether the signed-in person may approve a document these people made, and if as its maker. */
export function approvalByMaker(
  me:
    (Pick<MeDto, "mayApproveOwn"> & { readonly user: { readonly id: string } }) | null | undefined,
  makerIds: readonly (string | null | undefined)[],
): { readonly allowed: boolean; readonly self: boolean } {
  const self = me !== null && me !== undefined && makerIds.includes(me.user.id);
  return { allowed: !self || mayApproveOwn(me), self };
}

export const SELF_APPROVAL_NOTE =
  "You created this. You may approve it yourself (owner, or small-team mode); it is recorded as a self-approval.";

/** The line under an approve button when the owner approves their own document. */
export function SelfApprovalNote({ className }: { className?: string }) {
  return <p className={cn("text-xs text-muted-foreground", className)}>{SELF_APPROVAL_NOTE}</p>;
}

/**
 * What the maker of a draft sees about approving it, for screens whose approve button every
 * approver gets: the self-approval note for the owner, else that someone else approves.
 */
export function MakerApprovalNote({
  me,
  makerId,
  what,
}: {
  me: Parameters<typeof approvalByMaker>[0];
  makerId: string | undefined;
  what: string;
}) {
  const own = approvalByMaker(me, [makerId]);
  if (!own.self) return null;
  return own.allowed ? (
    <SelfApprovalNote />
  ) : (
    <p className="text-sm text-muted-foreground">
      You prepared this {what}, so someone else approves it.
    </p>
  );
}

/**
 * " (self-approval)" after the approver's name when the maker approved their own document (only
 * the owner can, D-272), so the document's history says so.
 */
export function selfApprovalSuffix(
  createdBy: { readonly id: string } | null | undefined,
  approvedBy: { readonly id: string } | null | undefined,
): string {
  return createdBy && approvedBy && createdBy.id === approvedBy.id ? " (self-approval)" : "";
}
