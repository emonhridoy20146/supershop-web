import type { VatRateChangeDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  approvalCount,
  canCancelRequest,
  canRejectRequest,
  fromText,
  outcomeText,
  rateOf,
  requestBody,
  requestFormOf,
  requestProblems,
  slotsFor,
  slotsOf,
  toText,
} from "./vat-rate-model";

const maker = { id: "u-maker", name: "Rina" };
const officer = { id: "u-vat", name: "Karim" };
const finance = { id: "u-fin", name: "Nila" };
const both = { vat: true, finance: true };

const request: VatRateChangeDto = {
  id: "r1",
  product: { id: "p1", name: "Soap" },
  oldVatRateBp: 1500,
  oldVatExempt: false,
  newVatRateBp: 750,
  newVatExempt: false,
  reason: "SRO 2026",
  status: "pending",
  createdBy: maker,
  createdAt: "2026-12-08T00:00:00.000Z",
  vatApprovedBy: null,
  vatApprovedAt: null,
  financeApprovedBy: null,
  financeApprovedAt: null,
  rejectedBy: null,
  rejectedAt: null,
  rejectReason: null,
  cancelledBy: null,
  cancelledAt: null,
  appliedAt: null,
};

describe("VAT-rate joint approval", () => {
  it("reads the change", () => {
    expect(fromText(request)).toBe("15%");
    expect(toText(request)).toBe("7.5%");
    expect(toText({ ...request, newVatExempt: true })).toBe("Exempt");
  });

  it("offers each holder the approvals still open, never the maker", () => {
    expect(slotsFor(request, officer.id, { vat: true, finance: false })).toEqual(["vat"]);
    expect(slotsFor(request, finance.id, { vat: false, finance: true })).toEqual(["finance"]);
    expect(slotsFor(request, officer.id, both)).toEqual(["vat", "finance"]);
    expect(slotsFor(request, maker.id, both)).toEqual([]);
  });

  it("never lets one person give both approvals", () => {
    const half = { ...request, vatApprovedBy: officer, vatApprovedAt: "2026-12-08T01:00:00.000Z" };
    expect(slotsFor(half, officer.id, both)).toEqual([]);
    expect(slotsFor(half, finance.id, both)).toEqual(["finance"]);
    expect(approvalCount(half)).toBe("1 of 2 approvals");
    expect(slotsOf(half).map((slot) => slot.by)).toEqual(["Karim", null]);
  });

  it("closes a decided request", () => {
    const applied = { ...request, status: "applied" as const };
    expect(slotsFor(applied, officer.id, both)).toEqual([]);
    expect(canRejectRequest(applied, officer.id, true)).toBe(false);
    expect(canCancelRequest(applied)).toBe(false);
    expect(canRejectRequest(request, officer.id, true)).toBe(true);
    expect(canRejectRequest(request, maker.id, true)).toBe(false);
    expect(canRejectRequest(request, officer.id, false)).toBe(false);
  });

  it("says what happened", () => {
    expect(outcomeText(request)).toBe("0 of 2 approvals");
    expect(
      outcomeText({ ...request, status: "rejected", rejectedBy: finance, rejectReason: "No SRO" }),
    ).toBe("Rejected by Nila: No SRO");
    expect(outcomeText({ ...request, status: "cancelled", cancelledBy: maker })).toBe(
      "Cancelled by Rina",
    );
  });

  it("checks the request form", () => {
    const current = { vatRateBp: 1500, vatExempt: false };
    const form = requestFormOf(current);
    expect(form.rate).toBe("15");
    expect(requestProblems({ ...form, reason: "x" }, current).rate).toBe(
      "Choose a different rate or exemption",
    );
    expect(requestProblems({ ...form, rate: "abc", reason: "x" }, current).rate).toMatch(
      /0 to 100/,
    );
    expect(requestProblems({ ...form, rate: "7.5" }, current).reason).toBeDefined();
    expect(requestProblems({ ...form, exempt: true, reason: "x" }, current)).toEqual({});
    expect(requestBody({ rate: "7.5", exempt: false, reason: " SRO " }, "id", "p1")).toEqual({
      id: "id",
      productId: "p1",
      vatRateBp: 750,
      vatExempt: false,
      reason: "SRO",
    });
    expect(rateOf("101")).toBeNull();
  });
});
