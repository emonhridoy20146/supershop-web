import type { BatchDto } from "@supershop/shared";

/** What a shelf or barcode label prints about expiry (CAT-12). */
export interface LabelExpiry {
  /** `YYYY-MM-DD`, printed with `formatDate`. */
  readonly expiryDate: string;
  readonly batchNo: string | null;
}

/**
 * Where a label's expiry date comes from. Expiry belongs to a batch, never to the product: the
 * batch that came in on the goods receipt, a batch the branch holds, or a date typed by hand.
 */
export type ExpiryChoice =
  | { readonly kind: "none" }
  | { readonly kind: "receipt" }
  | { readonly kind: "batch"; readonly batchId: string }
  | { readonly kind: "typed"; readonly date: string };

/** The choice's value in a select, and back. */
export function choiceValue(choice: ExpiryChoice): string {
  switch (choice.kind) {
    case "none":
      return "none";
    case "receipt":
      return "receipt";
    case "batch":
      return `batch:${choice.batchId}`;
    case "typed":
      return "typed";
  }
}

export function choiceFromValue(value: string, typedDate: string): ExpiryChoice {
  if (value === "receipt") return { kind: "receipt" };
  if (value === "typed") return { kind: "typed", date: typedDate };
  if (value.startsWith("batch:")) return { kind: "batch", batchId: value.slice("batch:".length) };
  return { kind: "none" };
}

/**
 * The first choice offered: the receipt's own batch when the label is for goods just received,
 * else the batch that expires first and is still in date (FEFO), else a typed date.
 */
export function defaultExpiryChoice(
  batches: readonly Pick<BatchDto, "id" | "expiryDate" | "expired">[],
  received: LabelExpiry | null,
): ExpiryChoice {
  if (received) return { kind: "receipt" };
  const first = batches.find((batch) => batch.expiryDate !== null && !batch.expired);
  return first ? { kind: "batch", batchId: first.id } : { kind: "typed", date: "" };
}

/** What the label prints for a choice; null prints nothing. */
export function resolveExpiry(
  choice: ExpiryChoice,
  batches: readonly Pick<BatchDto, "id" | "expiryDate" | "batchNo">[],
  received: LabelExpiry | null,
): LabelExpiry | null {
  switch (choice.kind) {
    case "none":
      return null;
    case "receipt":
      return received;
    case "batch": {
      const batch = batches.find((entry) => entry.id === choice.batchId);
      return batch?.expiryDate ? { expiryDate: batch.expiryDate, batchNo: batch.batchNo } : null;
    }
    case "typed":
      return /^\d{4}-\d{2}-\d{2}$/.test(choice.date)
        ? { expiryDate: choice.date, batchNo: null }
        : null;
  }
}
