import { paisa, type SupplierTermDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  accrualPeriods,
  claimRefHref,
  claimRefLabel,
  emptyTermDraft,
  periodText,
  termConfigOf,
  termDraftOf,
  termSummary,
} from "./trade-model";

const term = (type: SupplierTermDto["type"], config: Record<string, unknown>): SupplierTermDto => ({
  id: "t",
  supplier: { id: "s", code: "S1", name: "Acme" },
  type,
  name: "Deal",
  config,
  validFrom: "2026-01-01",
  validTo: null,
  isActive: true,
  accrues: type !== "base_discount" && type !== "payment_discount",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

describe("termSummary (SRM-03)", () => {
  it("says what each type gives", () => {
    expect(termSummary(term("base_discount", { rateBp: 500 }))).toBe("5% off every order");
    expect(termSummary(term("payment_discount", { rateBp: 150, withinDays: 10 }))).toBe(
      "1.5% off if paid within 10 days",
    );
    expect(termSummary(term("listing_fee", { amountPaisa: 500_000, period: "month" }))).toBe(
      "৳5,000.00 a month",
    );
    expect(
      termSummary(
        term("volume_rebate", {
          period: "quarter",
          slabs: [
            { fromPaisa: 0, rateBp: 100 },
            { fromPaisa: 10_000_000, rateBp: 200 },
          ],
        }),
      ),
    ).toBe("1% from ৳0.00 · 2% from ৳1,00,000.00 of purchases a quarter");
  });

  it("does not break on a config it cannot read", () => {
    expect(termSummary(term("promo_fund", { amount: 1 }))).toBe("—");
  });
});

describe("termConfigOf", () => {
  const base = emptyTermDraft("volume_rebate", "2026-12-01");

  it("builds slabs in order and refuses ones that do not go up", () => {
    const draft = {
      ...base,
      name: "Quarterly rebate",
      slabs: [
        { from: paisa(0), rate: "1" },
        { from: paisa(10_000_000), rate: "2.5" },
      ],
    };
    expect(termConfigOf(draft)).toEqual({
      config: {
        period: "quarter",
        slabs: [
          { fromPaisa: 0, rateBp: 100 },
          { fromPaisa: 10_000_000, rateBp: 250 },
        ],
      },
    });
    expect(
      termConfigOf({ ...draft, slabs: [...draft.slabs, { from: paisa(5_000_000), rate: "3" }] }),
    ).toEqual({ problem: { field: "slab-2", message: "Each slab starts above the one before" } });
  });

  it("checks the name, the dates and each type's fields", () => {
    expect(termConfigOf(base)).toMatchObject({ problem: { field: "name" } });
    const named = { ...base, name: "x" };
    expect(termConfigOf({ ...named, validTo: "2026-11-30" })).toMatchObject({
      problem: { field: "validTo" },
    });
    expect(termConfigOf({ ...named, type: "base_discount", rate: "101" })).toMatchObject({
      problem: { field: "rate" },
    });
    expect(
      termConfigOf({ ...named, type: "payment_discount", rate: "2", withinDays: "0" }),
    ).toMatchObject({ problem: { field: "withinDays" } });
    expect(termConfigOf({ ...named, type: "display_fee" })).toMatchObject({
      problem: { field: "amount" },
    });
    expect(
      termConfigOf({ ...named, type: "display_fee", amount: paisa(250_000), feePeriod: "once" }),
    ).toEqual({ config: { amountPaisa: 250_000, period: "once" } });
  });

  it("round-trips an existing term through the form", () => {
    const saved = term("payment_discount", { rateBp: 125, withinDays: 7 });
    expect(termConfigOf(termDraftOf(saved))).toEqual({ config: { rateBp: 125, withinDays: 7 } });
    const rebate = term("volume_rebate", {
      period: "month",
      slabs: [{ fromPaisa: 100, rateBp: 50 }],
    });
    expect(termConfigOf(termDraftOf(rebate))).toEqual({ config: rebate.config });
  });
});

describe("accrual periods (SRM-04)", () => {
  it("offers only finished calendar months, quarters and years", () => {
    const periods = accrualPeriods("2026-02-15");
    expect(periods[0]).toMatchObject({ from: "2026-01-01", to: "2026-01-31", kind: "month" });
    expect(periods.find((period) => period.kind === "quarter")).toMatchObject({
      from: "2025-10-01",
      to: "2025-12-31",
      label: "Q4 2025 (Oct–Dec)",
    });
    expect(periods.find((period) => period.kind === "year")).toMatchObject({
      from: "2025-01-01",
      to: "2025-12-31",
    });
    expect(periods.filter((period) => period.kind === "month")).toHaveLength(12);
    expect(periods.find((period) => period.value === "m-2025-2")?.to).toBe("2025-02-28");
  });

  it("names a period briefly", () => {
    expect(periodText("2026-11-01", "2026-11-30")).toBe("Nov 2026");
    expect(periodText("2026-07-01", "2026-09-30")).toBe("Q3 2026");
    expect(periodText("2025-01-01", "2025-12-31")).toBe("2025");
  });
});

describe("claimRefHref", () => {
  it("links the document a claim is about", () => {
    expect(claimRefHref("goods_receipt", "r")).toBe("/purchasing/receipts/r");
    expect(claimRefHref(null, null)).toBeNull();
  });

  it("links a promotion-funding claim back to its funder claim (D-192)", () => {
    expect(claimRefHref("funder_claim", "f")).toBe("/promotions/claims/f");
    expect(claimRefLabel("funder_claim")).toBe("Promotion funder claim");
  });
});
