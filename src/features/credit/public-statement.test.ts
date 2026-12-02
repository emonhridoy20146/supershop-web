import { CUSTOMER_LEDGER_TYPES } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { ageingRows, periodText, PUBLIC_LEDGER_LABELS } from "./public-statement";

describe("public statement", () => {
  it("names every ledger entry in the customer's words", () => {
    for (const type of CUSTOMER_LEDGER_TYPES) expect(PUBLIC_LEDGER_LABELS[type]).toBeTruthy();
    expect(PUBLIC_LEDGER_LABELS.sale).toBe("Bought on credit");
  });

  it("reads the period with or without a start", () => {
    expect(periodText("2026-11-01", "2026-11-30")).toBe("1 Nov 2026 – 30 Nov 2026");
    expect(periodText(null, "2026-11-30")).toBe("Up to 30 Nov 2026");
  });

  it("lists only the ages that hold money, youngest first", () => {
    expect(
      ageingRows({ d0to7: 0, d8to15: 5000, d16to30: 0, d31to60: 0, over60: 12000 }),
    ).toEqual([
      { bucket: "d8to15", label: "8–15 days", amountPaisa: 5000 },
      { bucket: "over60", label: "Over 60 days", amountPaisa: 12000 },
    ]);
  });
});
