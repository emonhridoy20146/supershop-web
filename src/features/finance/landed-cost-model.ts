import type { LandedCostBasis, LandedCostType, MilliQty, Paisa } from "@supershop/shared";

/** FIN-01 */
export const LANDED_COST_TYPE_LABELS: Readonly<Record<LandedCostType, string>> = {
  freight: "Freight",
  labour: "Loading and unloading",
  customs: "Customs and duties",
  insurance: "Insurance",
  other: "Other",
};

export const LANDED_COST_BASIS_LABELS: Readonly<Record<LandedCostBasis, string>> = {
  value: "By value",
  qty: "By quantity",
  weight: "By weight",
};

export const LANDED_COST_BASIS_HINTS: Readonly<Record<LandedCostBasis, string>> = {
  value: "Each line carries the charge in proportion to what it cost.",
  qty: "Each unit received carries the same share.",
  weight: "Each line carries the charge in proportion to its weight. Enter the weights once.",
};

/** The form's values; only complete ones are previewed or posted. */
export interface LandedCostDraft {
  readonly goodsReceiptId: string;
  readonly type: LandedCostType;
  readonly basis: LandedCostBasis;
  readonly amount: Paisa | null;
  /** Weight per receipt line in kilograms, as typed (milli-kg). */
  readonly weights: Readonly<Record<string, MilliQty | null>>;
}

/**
 * The API stores weight in grams × 1000; the form takes kilograms (milli-kg = grams), so one
 * gram typed is 1000 stored. Integers throughout.
 */
export function weightMilliOfKg(kgMilli: number): number {
  return kgMilli * 1000;
}

/**
 * The preview / post body for a draft, or null while it is incomplete. Weights go only for the
 * weight basis, and only the lines given (lines weighed before keep their stored weight).
 */
export function landedCostBody(draft: LandedCostDraft): {
  goodsReceiptId: string;
  type: LandedCostType;
  basis: LandedCostBasis;
  amountPaisa: number;
  weights: { goodsReceiptItemId: string; weightMilli: number }[];
} | null {
  if (!draft.goodsReceiptId || draft.amount === null || draft.amount <= 0) return null;
  const weights =
    draft.basis === "weight"
      ? Object.entries(draft.weights).flatMap(([goodsReceiptItemId, kg]) =>
          kg !== null && kg > 0 ? [{ goodsReceiptItemId, weightMilli: weightMilliOfKg(kg) }] : [],
        )
      : [];
  return {
    goodsReceiptId: draft.goodsReceiptId,
    type: draft.type,
    basis: draft.basis,
    amountPaisa: draft.amount,
    weights,
  };
}

/** A stored weight (grams × 1000) back in milli-kg for display, rounded to the gram. */
export function kgMilliOfWeight(weightMilli: number): number {
  return Math.round(weightMilli / 1000);
}
