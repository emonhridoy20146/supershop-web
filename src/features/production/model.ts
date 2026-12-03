import {
  formatQty,
  milliQty,
  type LineVariantDto,
  type ProductionOrderStatus,
  type RecipeStatus,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const RECIPE_TONE: Readonly<Record<RecipeStatus, Tone>> = {
  draft: "warning",
  active: "success",
  retired: "neutral",
};

export const ORDER_TONE: Readonly<Record<ProductionOrderStatus, Tone>> = {
  planned: "info",
  in_progress: "warning",
  completed: "success",
  cancelled: "neutral",
};

/** Weighed and measured goods take decimals; everything else is counted whole. */
export function allowsFraction(unitCode: string): boolean {
  return ["kg", "g", "l", "ltr", "ml"].includes(unitCode.toLowerCase());
}

/** "Bread · Large" when the variant has its own name, else the product name. */
export function variantName(variant: Pick<LineVariantDto, "name" | "productName">): string {
  return variant.name && variant.name !== variant.productName
    ? `${variant.productName} · ${variant.name}`
    : variant.productName;
}

/** "12.500 kg", "24 pc". */
export function qtyText(qtyMilli: number, unitCode: string): string {
  return `${formatQty(milliQty(qtyMilli))} ${unitCode}`;
}

/** A quantity change with its sign: "+0.250 kg", "−1 pc", "0 kg". */
export function signedQtyText(qtyMilli: number, unitCode: string): string {
  if (qtyMilli === 0) return qtyText(0, unitCode);
  return `${qtyMilli > 0 ? "+" : "−"}${qtyText(Math.abs(qtyMilli), unitCode)}`;
}

/** Basis points as a percentage with up to one decimal: 9650 → "96.5%". */
export function bpPercent(bp: number): string {
  // Half away from zero, in whole tenths of a percent.
  const abs = Math.trunc((Math.abs(bp) + 5) / 10);
  const sign = bp < 0 && abs > 0 ? "−" : "";
  const rest = abs % 10;
  return `${sign}${Math.trunc(abs / 10)}${rest ? `.${rest}` : ""}%`;
}

/** Yield in words with a tone: below 95 % is a warning, below 85 % a problem. */
export function yieldTone(bp: number | null): Tone {
  if (bp === null) return "neutral";
  if (bp < 8500) return "destructive";
  if (bp < 9500) return "warning";
  return "success";
}

/** "2 batches of 24 pc", "1 batch of 5 kg". */
export function batchesText(batches: number, batchMilli: number, unitCode: string): string {
  return `${batches} batch${batches === 1 ? "" : "es"} of ${qtyText(batchMilli, unitCode)}`;
}

/** Whether a quantity is a whole number of batches. */
export function isWholeBatches(qtyMilli: number, batchMilli: number): boolean {
  return batchMilli > 0 && qtyMilli % batchMilli === 0;
}
