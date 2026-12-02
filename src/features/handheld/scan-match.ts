import type { BinDto, PutawayTaskDto } from "@supershop/shared";

/** Open tasks whose product has this SKU (what a shelf label or a typed code gives). */
export function tasksBySku(tasks: readonly PutawayTaskDto[], code: string): PutawayTaskDto[] {
  const wanted = code.trim().toUpperCase();
  return tasks.filter((task) => task.variant.sku.toUpperCase() === wanted);
}

/** The bin a scanned label names, among the bins of the task's location. */
export function binByCode(bins: readonly BinDto[], code: string): BinDto | null {
  const wanted = code.trim().toUpperCase();
  return bins.find((bin) => bin.code.toUpperCase() === wanted) ?? null;
}
