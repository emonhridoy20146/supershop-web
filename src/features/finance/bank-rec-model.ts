import type { BankLineStatus, BankReconciliationDto, BankStatementDto } from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/** FIN-03 */
export const BANK_LINE_STATUS: Readonly<Record<BankLineStatus, { status: Status; label: string }>> =
  {
    unmatched: { status: "pending", label: "To match" },
    matched: { status: "approved", label: "Matched" },
    ignored: { status: "inactive", label: "Ignored" },
  };

/** How far a statement is: lines matched or ignored out of all. */
export function statementProgress(counts: BankStatementDto["counts"]): {
  done: number;
  total: number;
  complete: boolean;
} {
  const total = counts.unmatched + counts.matched + counts.ignored;
  const done = counts.matched + counts.ignored;
  return { done, total, complete: total > 0 && counts.unmatched === 0 };
}

/** "Money in" or "Money out" for a signed statement or book amount (into the bank is +). */
export function direction(amountPaisa: number): "in" | "out" {
  return amountPaisa >= 0 ? "in" : "out";
}

/**
 * The reconciliation as the steps an accountant writes it: the book balance, less book items the
 * bank has not seen, plus bank lines the books do not have, less the difference where the
 * statements start — which should land on the statement's closing balance.
 */
export function reconciliationSteps(report: BankReconciliationDto): {
  label: string;
  amountPaisa: number;
}[] {
  const start = report.startDifferencePaisa ?? 0;
  return [
    { label: "Balance in the books", amountPaisa: report.bookBalancePaisa },
    { label: "Less: in the books, not yet on a statement", amountPaisa: -report.outstandingPaisa },
    { label: "Add: on the statement, not in the books", amountPaisa: report.unmatchedPaisa },
    ...(start === 0
      ? []
      : [{ label: "Less: difference where the statements start", amountPaisa: -start }]),
    {
      label: "Expected statement balance",
      amountPaisa: report.statementClosingPaisa + report.differencePaisa,
    },
    { label: "Statement closing balance", amountPaisa: report.statementClosingPaisa },
  ];
}
