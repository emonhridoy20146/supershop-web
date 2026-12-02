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
  /** POS-24: serials of the pieces coming back, as typed or scanned (spaces or commas between). */
  readonly serials?: string;
}

/** "imei1, imei2 imei3" → ["IMEI1", "IMEI2", "IMEI3"]. */
export function serialList(text: string | undefined): string[] {
  return (text ?? "")
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toUpperCase())
    .filter(Boolean);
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
  /** POS-24: serial-tracked products name one serial per piece coming back. */
  isTracked: (variantId: string) => boolean = () => false,
): {
  lines: { saleItemId: string; qtyMilli: number; restock: boolean; serialNos?: string[] }[];
  errors: Record<string, string>;
} {
  const body: { saleItemId: string; qtyMilli: number; restock: boolean; serialNos?: string[] }[] =
    [];
  const errors: Record<string, string> = {};
  for (const line of lines) {
    const entry = state[line.id];
    if (!entry || entry.qty === null || entry.qty === 0) continue;
    const left = returnableMilli(line, line.returnedMilli);
    if (entry.qty < 0) errors[line.id] = "Enter a quantity above zero";
    else if (entry.qty > left)
      errors[line.id] = `Only ${formatQty(milliQty(left))} is left to return`;
    else if (isTracked(line.variant.id)) {
      const serialNos = serialList(entry.serials);
      const pieces = entry.qty / 1000;
      if (new Set(serialNos).size !== serialNos.length)
        errors[line.id] = "A serial is listed twice";
      else if (serialNos.length !== pieces)
        errors[line.id] =
          `Scan the serial of each piece: ${pieces} needed, ${serialNos.length} given`;
      else
        body.push({ saleItemId: line.id, qtyMilli: entry.qty, restock: entry.restock, serialNos });
    } else body.push({ saleItemId: line.id, qtyMilli: entry.qty, restock: entry.restock });
  }
  return { lines: body, errors };
}
