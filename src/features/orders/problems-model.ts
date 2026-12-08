import {
  addPaisa,
  formatQty,
  lineAmount,
  milliQty,
  ORDER_PROBLEM_REFUND_STATE_LABELS,
  ORDER_PROBLEM_REMEDY_LABELS,
  paisa,
  parseQty,
  type OrderProblemDto,
  type OrderProblemLineDto,
  type OrderProblemRefundState,
  type OrderProblemRemedy,
  type OrderProblemStatus,
  type Paisa,
  type ResolveOrderProblemBody,
} from "@supershop/shared";

/**
 * ONL-24 (D-207): staff decide a customer's report of a problem with a delivered order —
 * approve (possibly fewer units or another remedy) or reject with a note.
 */

export const PROBLEM_STATUS_TONES: Readonly<
  Record<OrderProblemStatus, "warning" | "success" | "destructive">
> = {
  open: "warning",
  approved: "success",
  rejected: "destructive",
};

/** Staff read the status plainly; the customer sees `ORDER_PROBLEM_STATUS_LABELS`. */
export const STAFF_PROBLEM_STATUS_LABELS: Readonly<Record<OrderProblemStatus, string>> = {
  open: "To decide",
  approved: "Approved",
  rejected: "Rejected",
};

/** What each remedy does, said to the staff member deciding. */
export const REMEDY_NOTES: Readonly<Record<OrderProblemRemedy, string>> = {
  replacement:
    "A new order for the same units, cash on delivery with no delivery fee, paid by the credit the return gives.",
  wallet: "The value goes to the customer's store credit at once.",
  refund:
    "The value goes back by the way they paid; cash for a cash-on-delivery order is paid from your open shift.",
};

export const REFUND_STATE_TONES: Readonly<
  Record<OrderProblemRefundState, "neutral" | "info" | "success" | "warning">
> = {
  none: "neutral",
  credited: "success",
  processing: "info",
  refunded: "success",
  failed: "warning",
  cash_given: "success",
};

export function remedyLabel(remedy: OrderProblemRemedy): string {
  return ORDER_PROBLEM_REMEDY_LABELS[remedy];
}

export function refundStateLabel(state: OrderProblemRefundState): string {
  return ORDER_PROBLEM_REFUND_STATE_LABELS[state];
}

/** The units of a line the decision is about: approved once decided, else as reported. */
export function decidedQty(line: OrderProblemLineDto): number {
  return line.approvedQtyMilli ?? line.qtyMilli;
}

/** The value of the reported (or approved) units at the bill's line prices. */
export function problemValue(lines: readonly OrderProblemLineDto[]): Paisa {
  return addPaisa(
    ...lines.map((line) => lineAmount(paisa(line.unitPricePaisa), milliQty(decidedQty(line)))),
  );
}

export interface ApproveForm {
  readonly remedy: OrderProblemRemedy;
  /** Units to approve per line (itemId → typed text). */
  readonly qty: Readonly<Record<string, string>>;
  /** A delivery slot for a replacement (`slotId|date`), or "" for as soon as ready. */
  readonly slot: string;
  readonly note: string;
}

export function emptyApprove(problem: OrderProblemDto): ApproveForm {
  return {
    remedy: problem.requestedRemedy,
    qty: Object.fromEntries(
      problem.lines.map((line) => [line.itemId, formatQty(milliQty(line.qtyMilli))]),
    ),
    slot: "",
    note: "",
  };
}

function parsedQty(text: string | undefined): number | null {
  try {
    return parseQty(text ?? "");
  } catch {
    return null;
  }
}

/** Field errors keyed `qty.<itemId>`; empty when the form can be sent. */
export function approveProblems(
  form: ApproveForm,
  problem: OrderProblemDto,
): Record<string, string> {
  const entries = problem.lines.flatMap((line): [string, string][] => {
    const qty = parsedQty(form.qty[line.itemId]);
    if (qty === null || qty <= 0) return [[`qty.${line.itemId}`, "Enter the units to approve"]];
    if (qty > line.qtyMilli)
      return [[`qty.${line.itemId}`, `At most ${formatQty(milliQty(line.qtyMilli))}, as reported`]];
    return [];
  });
  return Object.fromEntries(entries);
}

/** The approved units per line, falling back to the reported units while a field is invalid. */
export function approvedLines(form: ApproveForm, problem: OrderProblemDto): OrderProblemLineDto[] {
  return problem.lines.map((line) => {
    const qty = parsedQty(form.qty[line.itemId]);
    const valid = qty !== null && qty > 0 && qty <= line.qtyMilli;
    return { ...line, approvedQtyMilli: valid ? qty : line.qtyMilli };
  });
}

/** Only what differs from the report is sent: fewer units, another remedy, a slot. */
export function approveBody(form: ApproveForm, problem: OrderProblemDto): ResolveOrderProblemBody {
  const lines = approvedLines(form, problem)
    .filter((line) => decidedQty(line) < line.qtyMilli)
    .map((line) => ({ itemId: line.itemId, qtyMilli: decidedQty(line) }));
  const [slotId, slotDate] = form.slot ? form.slot.split("|") : [];
  const note = form.note.trim();
  return {
    decision: "approve",
    ...(form.remedy === problem.requestedRemedy ? {} : { remedy: form.remedy }),
    lines,
    ...(form.remedy === "replacement" && slotId && slotDate ? { slotId, slotDate } : {}),
    ...(note ? { note } : {}),
  };
}

export function rejectProblem(note: string): string | undefined {
  return note.trim() === "" ? "Say why, the customer reads it" : undefined;
}

export function rejectBody(note: string): ResolveOrderProblemBody {
  return { decision: "reject", note: note.trim() };
}
