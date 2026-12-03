import { DEDUCTION_CATEGORIES, type ComplianceItemDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  categoriesWithAmounts,
  changeRows,
  changesBetween,
  changeText,
  checkChanges,
  valuesOf,
} from "./model";

const items: ComplianceItemDto[] = [
  { item: "bin", number: "123456789", expiresOn: null, state: "no_expiry" },
  { item: "tin", number: null, expiresOn: null, state: "missing" },
  { item: "trade_licence", number: "TL-1", expiresOn: "2026-12-31", state: "expiring" },
  { item: "bfsa", number: null, expiresOn: null, state: "missing" },
  { item: "bsti", number: null, expiresOn: null, state: "missing" },
  { item: "psr", number: null, expiresOn: "2027-06-30", state: "valid" },
];

describe("compliance form values", () => {
  it("reads every item's number and expiry", () => {
    const values = valuesOf(items);
    expect(values.bin).toBe("123456789");
    expect(values.tin).toBe("");
    expect(values.tradeLicenceNo).toBe("TL-1");
    expect(values.tradeLicenceExpiresOn).toBe("2026-12-31");
    expect(values.psrValidUntil).toBe("2027-06-30");
  });

  it("sends only what changed, blank as a removal", () => {
    const before = valuesOf(items);
    const after = {
      ...before,
      tradeLicenceExpiresOn: "2027-12-31",
      bfsaRegNo: " BFSA-9 ",
      bin: "",
    };
    expect(changesBetween(before, after)).toEqual({
      tradeLicenceExpiresOn: "2027-12-31",
      bfsaRegNo: "BFSA-9",
      bin: null,
    });
  });

  it("checks the changes with the shared rules", () => {
    expect(checkChanges({})).toEqual({ ok: false, errors: { form: "Change at least one item" } });
    const bad = checkChanges({ tin: "12" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.tin).toBeTruthy();
    expect(checkChanges({ tradeLicenceExpiresOn: "2027-12-31" })).toEqual({
      ok: true,
      changes: { tradeLicenceExpiresOn: "2027-12-31" },
    });
  });
});

describe("request before and after", () => {
  it("lists the changed keys in form order with their old values", () => {
    expect(
      changeRows(
        { psrValidUntil: "2027-06-30", bin: "987654321" },
        { psrValidUntil: null, bin: "123456789" },
      ),
    ).toEqual([
      { key: "bin", label: "BIN", before: "123456789", after: "987654321" },
      { key: "psrValidUntil", label: "PSR valid until", before: null, after: "2027-06-30" },
    ]);
  });

  it("formats dates and blanks", () => {
    const format = (date: string) => `D:${date}`;
    expect(changeText("psrValidUntil", "2027-06-30", format)).toBe("D:2027-06-30");
    expect(changeText("bin", "123456789", format)).toBe("123456789");
    expect(changeText("bin", null, format)).toBe("—");
  });
});

describe("deduction categories", () => {
  it("keeps the categories with an amount, in order", () => {
    const totals = Object.fromEntries(DEDUCTION_CATEGORIES.map((c) => [c, 0])) as Record<
      (typeof DEDUCTION_CATEGORIES)[number],
      number
    >;
    totals.rebate = 5000;
    totals.display_rent = 20000;
    expect(categoriesWithAmounts(DEDUCTION_CATEGORIES, totals)).toEqual(["display_rent", "rebate"]);
  });
});
