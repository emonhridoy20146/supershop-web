import type { FunderReconciliationDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  claimPeriodText,
  claimProblems,
  createClaimBody,
  emptyClaimForm,
  paidByReceipt,
  receiptProblem,
  reconciliationText,
} from "./claim-model";

const NOW = new Date("2026-12-08T06:00:00Z");
const OUTSTANDING = 100;
const OVER = 200;
const LEDGER = 10_000;
const EXPLAINED = 8000;
const DIFFERENCE = 2000;

describe("emptyClaimForm", () => {
  it("defaults to last month, which is closed", () => {
    const form = emptyClaimForm(NOW);
    expect(form.from).toBe("2026-11-01");
    expect(form.to).toBe("2026-11-30");
    expect(claimProblems({ ...form, funderId: "f" }, NOW)).toEqual({});
  });
});

describe("claimProblems", () => {
  const base = { ...emptyClaimForm(NOW), funderId: "f" };

  it("needs a funder, and a supplier for a brand", () => {
    expect(claimProblems({ ...base, funderId: "" }, NOW).funderId).toBe("Choose who pays");
    expect(claimProblems({ ...base, source: "brand" }, NOW).supplierId).toContain("supplier");
  });

  it("keeps the period closed and in order", () => {
    expect(claimProblems({ ...base, to: "2026-12-08" }, NOW).to).toContain("yesterday");
    expect(claimProblems({ ...base, from: "2026-11-20", to: "2026-11-10" }, NOW).to).toBe(
      "The end is before the start",
    );
  });
});

describe("createClaimBody", () => {
  it("names a supplier only for a brand and trims the note", () => {
    const form = { ...emptyClaimForm(NOW), funderId: "f", supplierId: "s", note: "  hi " };
    expect(createClaimBody("id", "b", form)).toMatchObject({ supplierId: null, note: "hi" });
    expect(createClaimBody("id", "b", { ...form, source: "brand" }).supplierId).toBe("s");
    expect(createClaimBody("id", "b", { ...form, note: " " }).note).toBeNull();
  });
});

describe("receipts", () => {
  it("only banks and wallets pay by receipt", () => {
    expect(paidByReceipt("bank")).toBe(true);
    expect(paidByReceipt("brand")).toBe(false);
  });

  it("takes no more than is outstanding", () => {
    expect(receiptProblem(null, OUTSTANDING)).toBe("Enter the amount received");
    expect(receiptProblem(OVER, OUTSTANDING)).toBe("Only ৳1.00 is outstanding on this claim");
    expect(receiptProblem(OUTSTANDING, OUTSTANDING)).toBeNull();
  });
});

describe("claimPeriodText and reconciliationText", () => {
  it("shows one day once", () => {
    expect(claimPeriodText({ from: "2026-11-01", to: "2026-11-01" })).toBe("1 Nov 2026");
    expect(claimPeriodText({ from: "2026-11-01", to: "2026-11-30" })).toContain("–");
  });

  it("explains a difference in the receivable account", () => {
    const data: FunderReconciliationDto = {
      branch: { id: "b", code: "B1", name: "Main" },
      rows: [],
      ledgerPaisa: LEDGER,
      explainedPaisa: LEDGER,
      differencePaisa: 0,
    };
    expect(reconciliationText(data)).toContain("fully explained");
    expect(
      reconciliationText({ ...data, explainedPaisa: EXPLAINED, differencePaisa: DIFFERENCE }),
    ).toContain("difference of ৳20.00");
  });
});
