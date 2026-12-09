import {
  addPaisa,
  businessDateOf,
  chooseRail,
  paisa,
  PAYMENT_RAILS,
  type Paisa,
  type PaymentBatchLineDto,
  type PaymentRail,
  type PaymentReturnsBody,
  type PaymentUrgency,
  type RailLimits,
} from "@supershop/shared";

/** One transfer typed on the new-batch form. */
export interface DraftTransfer {
  readonly key: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly amountPaisa: Paisa | null;
  /** Null: the batch's urgency. */
  readonly urgency: PaymentUrgency | null;
}

/**
 * PAY-08: the rail each transfer will take and the batch's totals per rail, worked out with the
 * shared `chooseRail` the server also uses (the server's answer is the one kept).
 */
export function railPreview(
  lines: readonly DraftTransfer[],
  batchUrgency: PaymentUrgency,
  /** The limits in force; null while they load (the total is kept, no rail is chosen yet). */
  limits: RailLimits | null,
): {
  rails: Map<string, PaymentRail>;
  byRail: Record<PaymentRail, { count: number; amountPaisa: Paisa }>;
  totalPaisa: Paisa;
} {
  const rails = new Map<string, PaymentRail>();
  const byRail = Object.fromEntries(
    PAYMENT_RAILS.map((rail) => [rail, { count: 0, amountPaisa: paisa(0) }]),
  ) as Record<PaymentRail, { count: number; amountPaisa: Paisa }>;
  let total = paisa(0);
  for (const line of lines) {
    if (line.amountPaisa === null || line.amountPaisa <= 0) continue;
    if (!limits) {
      total = addPaisa(total, line.amountPaisa);
      continue;
    }
    const rail = chooseRail({
      amountPaisa: line.amountPaisa,
      urgency: line.urgency ?? batchUrgency,
      limits,
    });
    rails.set(line.key, rail);
    byRail[rail] = {
      count: byRail[rail].count + 1,
      amountPaisa: addPaisa(byRail[rail].amountPaisa, line.amountPaisa),
    };
    total = addPaisa(total, line.amountPaisa);
  }
  return { rails, byRail, totalPaisa: total };
}

/** What is wrong with the typed transfers; null when they can be sent. */
export function transfersProblem(lines: readonly DraftTransfer[]): string | null {
  if (lines.length === 0) return "Add at least one supplier";
  const noSupplier = lines.findIndex((line) => !line.supplier);
  if (noSupplier >= 0) return `Line ${noSupplier + 1}: choose the supplier`;
  const noAmount = lines.findIndex((line) => line.amountPaisa === null || line.amountPaisa <= 0);
  if (noAmount >= 0) return `Line ${noAmount + 1}: enter the amount`;
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const id = line.supplier?.id ?? "";
    if (seen.has(id)) return `Line ${index + 1}: ${line.supplier?.name ?? ""} is listed twice`;
    seen.add(id);
  }
  return null;
}

/** The names of the suppliers a PAYEE_ACCOUNT_MISSING refusal lists. */
export function missingPayees(details: unknown, lines: readonly DraftTransfer[]): string[] {
  if (
    typeof details !== "object" ||
    details === null ||
    !("supplierIds" in details) ||
    !Array.isArray(details.supplierIds)
  )
    return [];
  const ids = new Set(details.supplierIds.filter((id): id is string => typeof id === "string"));
  return lines.flatMap((line) =>
    line.supplier && ids.has(line.supplier.id) ? [line.supplier.name] : [],
  );
}

export type Answer = { readonly status: "paid" | "returned" | ""; readonly reason: string };

/** The bank's answer typed line by line, as the returns body; only lines answered are sent. */
export function returnsBody(
  lines: readonly Pick<PaymentBatchLineDto, "id" | "reference">[],
  answers: Readonly<Record<string, Answer>>,
): PaymentReturnsBody | string {
  const answered = lines.flatMap((line) => {
    const answer = answers[line.id];
    if (!answer || answer.status === "") return [];
    return [{ line, answer }];
  });
  if (answered.length === 0) return "Mark at least one transfer paid or returned";
  const noReason = answered.find(
    ({ answer }) => answer.status === "returned" && answer.reason.trim() === "",
  );
  if (noReason) return `Give the bank's reason for ${noReason.line.reference}`;
  return {
    lines: answered.map(({ line, answer }) => ({
      reference: line.reference,
      status: answer.status === "returned" ? "returned" : "paid",
      reason: answer.status === "returned" ? answer.reason.trim() : null,
    })),
  };
}

/** Today's business date (Dhaka), outside components so render stays pure. */
export function batchToday(): string {
  return businessDateOf(new Date());
}
