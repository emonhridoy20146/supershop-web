import { saleBuyerSchema, type SaleBuyer } from "@supershop/shared";

/**
 * POS-32: the buyer block of a large tax invoice (Mushak-6.3). The server decides when one is
 * needed (`sales.buyerDetailsThresholdPaisa` on a VAT-registered business) and refuses the sale
 * with `BUYER_DETAILS_REQUIRED`; the counter then asks for it and sends the sale again.
 */

export interface BuyerInput {
  readonly name: string;
  readonly address: string;
  readonly bin: string;
}

export type BuyerField = keyof BuyerInput;

export type BuyerParse =
  | { readonly ok: true; readonly buyer: SaleBuyer }
  | { readonly ok: false; readonly errors: Partial<Record<BuyerField, string>> };

const MESSAGES: Record<BuyerField, string> = {
  name: "Enter the buyer's name (up to 120 letters)",
  address: "Enter the buyer's address (up to 300 letters)",
  bin: "A BIN has 9 or 13 digits; leave it empty for a person without one",
};

/** The dialog's text as the sale's `buyer`; an empty BIN means an unregistered buyer. */
export function parseBuyer(input: BuyerInput): BuyerParse {
  const bin = input.bin.trim();
  const parsed = saleBuyerSchema.safeParse({
    name: input.name.trim(),
    address: input.address.trim(),
    bin: bin === "" ? null : bin,
  });
  if (parsed.success) return { ok: true, buyer: parsed.data };
  const errors: Partial<Record<BuyerField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (field === "name" || field === "address" || field === "bin") errors[field] = MESSAGES[field];
  }
  return { ok: false, errors };
}

/** The threshold the server named when it asked for the buyer, if it did. */
export function buyerThresholdOf(details: unknown): number | null {
  if (typeof details !== "object" || details === null) return null;
  const value = (details as { thresholdPaisa?: unknown }).thresholdPaisa;
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}
