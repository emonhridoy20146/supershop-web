import type { BinCountSheetLineDto } from "@supershop/shared";

/**
 * WMS-10 on the handheld: a cycle count is walked bin by bin (the sheet's order); each place
 * holding a product is counted on its own, and the count sent to the stock count is the sum per
 * product and batch (the count engine knows the location, not the bins).
 */
type SheetLine = Pick<BinCountSheetLineDto, "bin" | "variant" | "batch">;

/** One sheet line: a product (and batch) in one place. */
export const lineKey = (line: SheetLine) =>
  `${line.bin?.id ?? "-"}|${line.variant.id}|${line.batch?.id ?? "-"}`;

/** The product and batch a count is sent for. */
const productKey = (line: SheetLine) => `${line.variant.id}|${line.batch?.id ?? "-"}`;

export interface BinGroup<T extends SheetLine> {
  readonly key: string;
  readonly code: string | null;
  readonly lines: readonly T[];
}

/** The sheet's lines in walking order, one group per bin; stock outside bins comes last. */
export function groupByBin<T extends SheetLine>(lines: readonly T[]): BinGroup<T>[] {
  const groups: { key: string; code: string | null; lines: T[] }[] = [];
  for (const line of lines) {
    const key = line.bin?.id ?? "-";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.lines.push(line);
    else groups.push({ key, code: line.bin?.code ?? null, lines: [line] });
  }
  return groups;
}

/** The first place with a line not counted yet, or null when everything is counted. */
export function nextGroup<T extends SheetLine>(
  groups: readonly BinGroup<T>[],
  counts: Readonly<Record<string, number>>,
): BinGroup<T> | null {
  return (
    groups.find((group) => group.lines.some((line) => counts[lineKey(line)] === undefined)) ?? null
  );
}

/** A place is finished: whatever was not found there counts as nothing. */
export function finishGroup<T extends SheetLine>(
  group: BinGroup<T>,
  counts: Readonly<Record<string, number>>,
): Record<string, number> {
  const next = { ...counts };
  for (const line of group.lines) next[lineKey(line)] ??= 0;
  return next;
}

/**
 * The body of `PUT /stock-counts/:id/lines`: per product and batch, the units found in all its
 * places. Only products whose every place is counted are sent — a partial sum would replace the
 * count with too little.
 */
export function countLinesBody(
  lines: readonly SheetLine[],
  counts: Readonly<Record<string, number>>,
): { variantId: string; batchId: string | null; countedMilli: number }[] {
  const totals = new Map<
    string,
    { variantId: string; batchId: string | null; countedMilli: number; complete: boolean }
  >();
  for (const line of lines) {
    const key = productKey(line);
    const counted = counts[lineKey(line)];
    const entry = totals.get(key) ?? {
      variantId: line.variant.id,
      batchId: line.batch?.id ?? null,
      countedMilli: 0,
      complete: true,
    };
    if (counted === undefined) entry.complete = false;
    else entry.countedMilli += counted;
    totals.set(key, entry);
  }
  return [...totals.values()]
    .filter((entry) => entry.complete)
    .map(({ variantId, batchId, countedMilli }) => ({ variantId, batchId, countedMilli }));
}

/** The line a scanned SKU names within one place. */
export function lineInGroupBySku<T extends SheetLine>(group: BinGroup<T>, code: string): T | null {
  const wanted = code.trim().toUpperCase();
  return group.lines.find((line) => line.variant.sku.toUpperCase() === wanted) ?? null;
}
