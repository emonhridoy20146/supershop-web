import {
  addPaisa,
  formatQty,
  milliQty,
  paisa,
  refundForReturn,
  returnableMilli,
  type MilliQty,
  type SaleLineDto,
} from "@supershop/shared";

export interface ReturnLineState {
  readonly qty: MilliQty | null;
  readonly restock: boolean;
}

/** The value of what is being returned: each line's exact share of its net and VAT. */
export function returnValue(
  lines: readonly SaleLineDto[],
  state: Readonly<Record<string, ReturnLineState>>,
): { amountPaisa: number; vatPaisa: number; count: number } {
  const parts = lines.flatMap((line) => {
    const qty = state[line.id]?.qty ?? null;
    if (qty === null || qty <= 0 || qty > returnableMilli(line, line.returnedMilli)) return [];
    return [
      refundForReturn({ line, returnedBeforeMilli: line.returnedMilli, returnQtyMilli: qty }),
    ];
  });
  return {
    amountPaisa: addPaisa(...parts.map((part) => paisa(part.amountPaisa))),
    vatPaisa: addPaisa(...parts.map((part) => paisa(part.vatPaisa))),
    count: parts.length,
  };
}

/** The request body for the chosen lines; an error per line that asks for too much. */
export function returnLinesOf(
  lines: readonly SaleLineDto[],
  state: Readonly<Record<string, ReturnLineState>>,
): {
  lines: { saleItemId: string; qtyMilli: number; restock: boolean }[];
  errors: Record<string, string>;
} {
  const body: { saleItemId: string; qtyMilli: number; restock: boolean }[] = [];
  const errors: Record<string, string> = {};
  for (const line of lines) {
    const entry = state[line.id];
    if (!entry || entry.qty === null || entry.qty === 0) continue;
    const left = returnableMilli(line, line.returnedMilli);
    if (entry.qty < 0) errors[line.id] = "Enter a quantity above zero";
    else if (entry.qty > left)
      errors[line.id] = `Only ${formatQty(milliQty(left))} is left to return`;
    else body.push({ saleItemId: line.id, qtyMilli: entry.qty, restock: entry.restock });
  }
  return { lines: body, errors };
}
