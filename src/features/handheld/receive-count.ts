import type { ShipmentLineDto } from "@supershop/shared";
import type { ReceiveCount } from "@/features/warehouse/distribution";

/**
 * Counting a shipment on the handheld (WMS-07): every scan adds what the barcode holds (one
 * piece, or a whole pack) to its line. The count is kept on the phone until it is sent, so a
 * dropped signal or a closed tab loses nothing.
 */
export interface ReceiveDraft {
  readonly counts: Readonly<Record<string, ReceiveCount>>;
  /** The receiver pressed Receive with no signal: send as soon as it returns. */
  readonly pendingSend: boolean;
}

export const draftKey = (shipmentId: string) => `supershop.handheld.receive.${shipmentId}`;

/** Counting starts at nothing: the receiver counts what is really there. */
export function emptyCounts(lines: readonly Pick<ShipmentLineDto, "itemId">[]) {
  return Object.fromEntries(
    lines.map((line) => [line.itemId, { receivedMilli: 0, damagedMilli: 0 }]),
  ) as Record<string, ReceiveCount>;
}

export function parseDraft(
  raw: string | null,
  lines: readonly Pick<ShipmentLineDto, "itemId">[],
): ReceiveDraft | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const draft = value as Partial<ReceiveDraft>;
    if (typeof draft.counts !== "object" || draft.counts === null) return null;
    const counts = emptyCounts(lines);
    for (const line of lines) {
      const count = (draft.counts as Record<string, Partial<ReceiveCount>>)[line.itemId];
      if (!count) continue;
      const received = count.receivedMilli;
      const damaged = count.damagedMilli;
      counts[line.itemId] = {
        receivedMilli: Number.isInteger(received) ? (received as number) : null,
        damagedMilli: Number.isInteger(damaged) ? (damaged as number) : 0,
      };
    }
    return { counts, pendingSend: draft.pendingSend === true };
  } catch {
    return null;
  }
}

/** One scan: adds `stepMilli` to the line's count. */
export function addScan(
  counts: Readonly<Record<string, ReceiveCount>>,
  itemId: string,
  stepMilli: number,
): Record<string, ReceiveCount> {
  const current = counts[itemId] ?? { receivedMilli: 0, damagedMilli: 0 };
  return {
    ...counts,
    [itemId]: { ...current, receivedMilli: (current.receivedMilli ?? 0) + stepMilli },
  };
}

/** The line a scanned SKU names, when the code is a SKU. */
export function lineBySku<T extends { readonly variant: { readonly sku: string } }>(
  lines: readonly T[],
  code: string,
): T | null {
  const wanted = code.trim().toUpperCase();
  return lines.find((line) => line.variant.sku.toUpperCase() === wanted) ?? null;
}
