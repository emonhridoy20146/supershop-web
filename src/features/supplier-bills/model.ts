import {
  addPaisa,
  paisa,
  subtractPaisa,
  type BillMatchStatus,
  type MushakAcceptance,
  type Paisa,
  type ReceivingOutcomeDto,
  type SupplierInvoiceStatus,
  type SupplierInvoiceSource,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

/** How a supplier invoice came in (SRM-12 adds EDI); the phrase reads inside a sentence. */
export const INVOICE_SOURCE_LABELS: Readonly<Record<SupplierInvoiceSource, string>> = {
  portal: "From the portal",
  staff: "Keyed from paper",
  edi: "Sent by EDI",
};
export const INVOICE_SOURCE_PHRASES: Readonly<Record<SupplierInvoiceSource, string>> = {
  portal: "from the portal",
  staff: "keyed from paper",
  edi: "sent by EDI",
};

export const INVOICE_STATUS: Readonly<
  Record<SupplierInvoiceStatus, { label: string; tone: Tone }>
> = {
  submitted: { label: "Waiting for the shop", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  disputed: { label: "Disputed", tone: "destructive" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const MATCH_STATUS: Readonly<Record<BillMatchStatus, { label: string; tone: Tone }>> = {
  matched: { label: "Matched", tone: "success" },
  variance: { label: "Variance", tone: "destructive" },
  invoice_missing: { label: "No invoice yet", tone: "warning" },
  no_order: { label: "No order", tone: "neutral" },
};

export const MUSHAK_STATUS: Readonly<Record<MushakAcceptance, { label: string; tone: Tone }>> = {
  accepted: { label: "Mushak-6.3 accepted", tone: "success" },
  not_accepted: { label: "Mushak-6.3 not accepted", tone: "destructive" },
  not_required: { label: "Mushak-6.3 not needed", tone: "neutral" },
};

export const MUSHAK_REASONS: Readonly<
  Record<NonNullable<ReceivingOutcomeDto["mushak"]["reason"]>, string>
> = {
  mushak_missing: "No Mushak-6.3 came with the goods",
  bin_mismatch: "The BIN on the Mushak-6.3 is not yours on record",
  bin_missing: "No BIN on record for you",
};

/** The quantities on a receiving outcome line that are not simply accepted, as words. */
export function outcomeNotes(
  line: ReceivingOutcomeDto["lines"][number],
  format: (qtyMilli: number) => string,
): string[] {
  const parts: [number, string][] = [
    [line.shortQtyMilli, "short"],
    [line.quarantinedQtyMilli, "held at the quality check"],
    [line.rejectedQtyMilli, "rejected"],
    [line.expiryRejectedQtyMilli, "held back for expiry"],
    [line.returnedDamagedQtyMilli, "returned damaged"],
    [line.returnedExpiredQtyMilli, "returned expired"],
    [line.returnedOtherQtyMilli, "returned"],
  ];
  return parts.filter(([qty]) => qty > 0).map(([qty, label]) => `${format(qty)} ${label}`);
}

/** Subtotal plus VAT of an invoice being typed; null until both are in. */
export function invoiceTotal(subtotal: Paisa | null, vat: Paisa | null): Paisa | null {
  if (subtotal === null || vat === null) return null;
  return addPaisa(subtotal, vat);
}

/** Invoice total less the receipt's total: what the supplier asks beyond (or below) the receipt. */
export function invoiceDifference(total: Paisa | null, receiptTotalPaisa: number): Paisa | null {
  if (total === null) return null;
  return subtractPaisa(total, paisa(receiptTotalPaisa));
}
