import {
  formatPercentBp,
  formatQty,
  milliQty,
  type OrderProposalDecision,
  type OrderProposalDto,
  type OrderProposalException,
  type OrderProposalLineDto,
  type OrderProposalStatus,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/** PUR-14 (D-193): the buyer workbench — order proposals reviewed by exception. */

export const ORDER_PROPOSALS = "/purchasing/proposals";

export function proposalHref(id: string): string {
  return `${ORDER_PROPOSALS}/${id}`;
}

export const PROPOSAL_STATUS_STYLE: Readonly<
  Record<OrderProposalStatus, { status: Status; label: string }>
> = {
  open: { status: "pending", label: "Open" },
  converted: { status: "completed", label: "Ordered" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export const DECISION_STYLE: Readonly<
  Record<OrderProposalDecision, { status: Status; label: string }>
> = {
  auto: { status: "approved", label: "Accepted (no exception)" },
  pending: { status: "pending", label: "Needs a decision" },
  accepted: { status: "approved", label: "Accepted" },
  rejected: { status: "rejected", label: "Rejected" },
};

/** Exceptions that stop a line being ordered as it stands, shown in red. */
const BLOCKING: ReadonlySet<OrderProposalException> = new Set(["no_supplier", "no_cost"]);

export function exceptionTone(exception: OrderProposalException): "destructive" | "warning" {
  return BLOCKING.has(exception) ? "destructive" : "warning";
}

/** Whether a line goes on a purchase order when the proposal is converted. */
export function isOrdered(line: Pick<OrderProposalLineDto, "decision">): boolean {
  return line.decision === "auto" || line.decision === "accepted";
}

const qty = (value: number) => formatQty(milliQty(value));

/**
 * How the proposed quantity came about, step by step: what the reorder rule asked (with its
 * safety stock), the shelf-life cap, and the waste and markdown cut.
 */
export function quantitySteps(line: OrderProposalLineDto): string[] {
  const steps = [
    `Reorder rule asks ${qty(line.suggestedQtyMilli)} (${qty(line.safetyStockMilli)} safety stock, ${line.leadTimeDays} day lead time)`,
  ];
  if (line.shelfLifeCapMilli !== null && line.shelfLifeCapMilli < line.suggestedQtyMilli)
    steps.push(`Shelf life allows ${qty(line.shelfLifeCapMilli)}`);
  if (line.feedbackBp > 0) {
    const why = [
      line.wasteBp > 0 ? `waste ${formatPercentBp(line.wasteBp)}% of sales` : null,
      line.markdowns > 0 ? `${line.markdowns} markdown${line.markdowns === 1 ? "" : "s"}` : null,
    ].filter((part): part is string => part !== null);
    steps.push(
      `${formatPercentBp(line.feedbackBp)}% less for ${why.length > 0 ? why.join(" and ") : "waste and markdowns"}`,
    );
  }
  steps.push(`Proposed ${qty(line.proposedQtyMilli)}`);
  return steps;
}

/** "3.5 a day (forecast; history 2.0)", or the plain history. */
export function dailyText(line: OrderProposalLineDto): string {
  if (line.dailySource === "history") return `${qty(line.dailySalesMilli)} a day`;
  return `${qty(line.dailySalesMilli)} a day (forecast; history ${qty(line.historyDailyMilli)})`;
}

/** What is wrong with the quantity typed when accepting a line, or null. */
export function acceptProblem(qtyMilli: number | null): string | null {
  if (qtyMilli === null || qtyMilli <= 0) return "Enter how many to order";
  return null;
}

/** Why the proposal cannot become purchase orders yet, or null when it can. */
export function convertBlocker(
  proposal: Pick<OrderProposalDto, "status" | "pendingCount">,
  lines: readonly Pick<OrderProposalLineDto, "decision" | "supplier">[],
): string | null {
  if (proposal.status !== "open") return "This proposal is closed";
  if (proposal.pendingCount > 0)
    return `${proposal.pendingCount} flagged line${proposal.pendingCount === 1 ? "" : "s"} still need${proposal.pendingCount === 1 ? "s" : ""} a decision`;
  if (!lines.some((line) => isOrdered(line) && line.supplier !== null))
    return "No accepted line with a supplier is left to order";
  return null;
}

/** How many purchase orders converting makes: one per supplier of an ordered line. */
export function ordersToMake(
  lines: readonly Pick<OrderProposalLineDto, "decision" | "supplier">[],
): number {
  return new Set(
    lines.filter((line) => isOrdered(line) && line.supplier).map((line) => line.supplier?.id),
  ).size;
}

const MILLI_PER_UNIT = 1000;

/** How a line's quantities are counted: its base unit, and whether fractions are allowed. */
export interface LineUnit {
  readonly unitCode: string;
  readonly allowsFraction: boolean;
}

/**
 * The unit of a proposal or allocation line's variant. Pieces are whole; weighed and measured
 * goods take decimals (07 §2). Lines from before the API sent the unit read their quantity.
 */
export function lineUnit(
  variant: { readonly unitCode?: string; readonly saleType?: string },
  qtyMilli: number,
): LineUnit {
  return {
    unitCode: variant.unitCode ?? "units",
    allowsFraction: variant.saleType
      ? variant.saleType !== "piece"
      : qtyMilli % MILLI_PER_UNIT !== 0,
  };
}

/** "12 pcs", "1.500 kg". */
export function qtyWithUnit(qtyMilli: number, unit: LineUnit): string {
  return `${formatQty(milliQty(qtyMilli))} ${unit.unitCode}`;
}
