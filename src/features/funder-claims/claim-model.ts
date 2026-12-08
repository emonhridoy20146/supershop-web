import {
  addBusinessDays,
  businessDateOf,
  formatBDT,
  paisa,
  type CreateFunderClaimBody,
  type FunderClaimDto,
  type FunderClaimSource,
  type FunderClaimStatus,
  type FunderReconciliationDto,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";
import { formatDate } from "@/lib/format";

/** PRC-15 / PRC-16 / PRC-19 (D-192): claims on the funders of promotions. */

export const FUNDER_CLAIMS = "/promotions/claims";
/** Length of "2026-11", the month part of a business date. */
const MONTH_PART = 7;
export const FUNDER_RECONCILIATION = "/promotions/reconciliation";

export function funderClaimHref(id: string): string {
  return `${FUNDER_CLAIMS}/${id}`;
}

export const FUNDER_CLAIM_SOURCE_LABELS: Readonly<Record<FunderClaimSource, string>> = {
  bank: "Bank",
  mfs: "Mobile wallet",
  supplier: "Supplier",
  brand: "Brand owner",
};

export const FUNDER_CLAIM_STATUS_STYLE: Readonly<
  Record<FunderClaimStatus, { status: Status; label: string }>
> = {
  open: { status: "pending", label: "Open" },
  settled: { status: "completed", label: "Settled" },
  closed: { status: "cancelled", label: "Closed" },
};

/** Banks and wallets pay into an account; suppliers and brands are billed back by supplier claim. */
export function paidByReceipt(source: FunderClaimSource): boolean {
  return source === "bank" || source === "mfs";
}

/** "1 Nov 2026 – 30 Nov 2026", or one day. */
export function claimPeriodText(claim: Pick<FunderClaimDto, "from" | "to">): string {
  return claim.from === claim.to
    ? formatDate(claim.from)
    : `${formatDate(claim.from)} – ${formatDate(claim.to)}`;
}

export interface ClaimForm {
  readonly source: FunderClaimSource;
  readonly funderId: string;
  readonly supplierId: string;
  readonly from: string;
  readonly to: string;
  readonly note: string;
}

/** Last month, which is closed, by default; the end is never later than yesterday. */
export function emptyClaimForm(now: Date): ClaimForm {
  const today = businessDateOf(now);
  const firstOfMonth = `${today.slice(0, MONTH_PART)}-01`;
  const to = addBusinessDays(firstOfMonth, -1);
  return {
    source: "bank",
    funderId: "",
    supplierId: "",
    from: `${to.slice(0, MONTH_PART)}-01`,
    to,
    note: "",
  };
}

export type ClaimProblems = Partial<Record<keyof ClaimForm, string>>;

/** What stops a claim being generated, before the server checks what is left to claim. */
export function claimProblems(form: ClaimForm, now: Date): ClaimProblems {
  const problems: ClaimProblems = {};
  if (form.funderId === "") problems.funderId = "Choose who pays";
  if (form.source === "brand" && form.supplierId === "")
    problems.supplierId = "Choose the supplier that pays the brand's share";
  if (form.from === "") problems.from = "Choose the first day";
  if (form.to === "") problems.to = "Choose the last day";
  else if (form.to >= businessDateOf(now))
    problems.to = "A claim covers closed days: end it yesterday or earlier";
  else if (form.from !== "" && form.from > form.to) problems.to = "The end is before the start";
  return problems;
}

export function createClaimBody(
  id: string,
  branchId: string,
  form: ClaimForm,
): CreateFunderClaimBody {
  return {
    id,
    branchId,
    source: form.source,
    funderId: form.funderId,
    supplierId: form.source === "brand" ? form.supplierId : null,
    from: form.from,
    to: form.to,
    note: form.note.trim() === "" ? null : form.note.trim(),
  };
}

/** What is wrong with a receipt amount, or null. */
export function receiptProblem(
  amountPaisa: number | null,
  outstandingPaisa: number,
): string | null {
  if (amountPaisa === null || amountPaisa <= 0) return "Enter the amount received";
  if (amountPaisa > outstandingPaisa)
    return `Only ${formatBDT(paisa(outstandingPaisa))} is outstanding on this claim`;
  return null;
}

/** How the funder receivable account squares with claims, in one sentence. */
export function reconciliationText(data: FunderReconciliationDto): string {
  if (data.differencePaisa === 0)
    return `The funder receivable account (${formatBDT(paisa(data.ledgerPaisa))}) is fully explained by unclaimed shares and open claims.`;
  return `The funder receivable account holds ${formatBDT(paisa(data.ledgerPaisa))}; unclaimed shares and open claims explain ${formatBDT(paisa(data.explainedPaisa))}. The difference of ${formatBDT(paisa(data.differencePaisa))} came from somewhere else, such as a manual journal.`;
}
