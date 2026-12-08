import { paisa, type ReceivingOutcomeDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  INVOICE_SOURCE_LABELS,
  INVOICE_SOURCE_PHRASES,
  invoiceDifference,
  invoiceTotal,
  outcomeNotes,
} from "./model";

describe("supplier bills", () => {
  it("names what was not simply accepted on a receipt line", () => {
    const line = {
      shortQtyMilli: 2_000,
      quarantinedQtyMilli: 0,
      rejectedQtyMilli: 1_000,
      expiryRejectedQtyMilli: 0,
      returnedDamagedQtyMilli: 500,
      returnedExpiredQtyMilli: 0,
      returnedOtherQtyMilli: 0,
    } as ReceivingOutcomeDto["lines"][number];
    expect(outcomeNotes(line, (qty) => String(qty / 1_000))).toEqual([
      "2 short",
      "1 rejected",
      "0.5 returned damaged",
    ]);
  });

  it("totals an invoice and compares it with the receipt", () => {
    expect(invoiceTotal(paisa(100_000), paisa(15_000))).toBe(115_000);
    expect(invoiceTotal(paisa(100_000), null)).toBeNull();
    expect(invoiceDifference(paisa(115_000), 110_000)).toBe(5_000);
    expect(invoiceDifference(paisa(100_000), 110_000)).toBe(-10_000);
  });
});

describe("invoice source (SRM-12)", () => {
  it("names an invoice sent by EDI", () => {
    expect(INVOICE_SOURCE_LABELS.edi).toBe("Sent by EDI");
    expect(INVOICE_SOURCE_PHRASES.edi).toBe("sent by EDI");
    expect(Object.keys(INVOICE_SOURCE_PHRASES)).toEqual(Object.keys(INVOICE_SOURCE_LABELS));
  });
});
