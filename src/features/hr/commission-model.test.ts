import { paisa, type CommissionSchemeDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  EMPTY_TIER,
  emptyScheme,
  hasProblems,
  monthOf,
  previewPay,
  rateText,
  ruleOf,
  schemeBody,
  schemeChanges,
  schemeForm,
  schemeProblems,
  tierLines,
  withBasis,
  type SchemeForm,
} from "./commission-model";

const TODAY = "2026-12-07";
const ID = "019a0000-0000-7000-8000-000000000001";
const EMPLOYEE = "019a0000-0000-7000-8000-000000000002";
const FIFTY_THOUSAND = 5_000_000;
const TWO_PERCENT = 200;
const THREE_PERCENT = 300;
const HUNDRED_UNITS = 100_000;
const THREE_TAKA = 300;
const SALES = 8_000_000;
const PAY_AT_THREE = 240_000;

function twoTiers(): SchemeForm {
  const base = emptyScheme(TODAY);
  return {
    ...base,
    name: "Counter sales",
    tiers: [
      { ...base.tiers[0], ...EMPTY_TIER, fromPaisa: paisa(0), fromQty: "0", ratePercent: "2" },
      { ...EMPTY_TIER, fromPaisa: paisa(FIFTY_THOUSAND), ratePercent: "3" },
    ],
  };
}

describe("commission scheme form", () => {
  it("asks for a name and a rate, and orders the tiers", () => {
    const problems = schemeProblems(emptyScheme(TODAY));
    expect(problems.name).toBe("Enter a name");
    expect(problems.tierRate[0]).toBe("From 0 % to 100 %");
    expect(hasProblems(problems)).toBe(true);
    const form = twoTiers();
    expect(hasProblems(schemeProblems(form))).toBe(false);
    const backwards = {
      ...form,
      tiers: [
        form.tiers[0] ?? EMPTY_TIER,
        { ...EMPTY_TIER, fromPaisa: paisa(0), ratePercent: "3" },
      ],
    };
    expect(schemeProblems(backwards).tierFrom[1]).toBe("Start above the tier before");
    expect(schemeProblems({ ...form, validTo: "2026-12-01" }).validTo).toBe(
      "The scheme ends before it starts",
    );
  });

  it("builds the rule and the body", () => {
    const form = { ...twoTiers(), employees: [{ id: EMPLOYEE, name: "Rina" }] };
    expect(ruleOf(form)).toEqual({
      basis: "net_sales",
      method: "whole",
      tiers: [
        { from: 0, rate: TWO_PERCENT },
        { from: FIFTY_THOUSAND, rate: THREE_PERCENT },
      ],
      minimum: 0,
      capPaisa: null,
      branchIds: null,
      categoryIds: null,
      employeeIds: [EMPLOYEE],
    });
    expect(schemeBody(ID, form)).toMatchObject({ id: ID, name: "Counter sales", validTo: null });
  });

  it("types quantity schemes in units and taka a unit", () => {
    const form = withBasis(twoTiers(), "quantity");
    expect(form.tiers[1]).toEqual(EMPTY_TIER);
    const typed: SchemeForm = {
      ...form,
      tiers: [
        { ...EMPTY_TIER, fromQty: "0", ratePaisa: paisa(THREE_TAKA) },
        { ...EMPTY_TIER, fromQty: "100", ratePaisa: paisa(THREE_TAKA + THREE_TAKA) },
      ],
      minimumQty: "x",
    };
    expect(schemeProblems(typed).minimum).toBe("Enter a quantity, e.g. 25 or 2.5");
    expect(ruleOf({ ...typed, minimumQty: "" }).tiers[1]?.from).toBe(HUNDRED_UNITS);
    expect(rateText("quantity", THREE_TAKA)).toBe("৳3.00 a unit");
  });

  it("round-trips a saved scheme and sends only changes", () => {
    const scheme: CommissionSchemeDto = {
      id: ID,
      name: "Counter sales",
      rule: ruleOf(twoTiers()),
      validFrom: TODAY,
      validTo: null,
      isActive: true,
      createdAt: "2026-12-07T00:00:00Z",
      updatedAt: "2026-12-07T00:00:00Z",
    };
    const form = schemeForm(scheme, {});
    expect(schemeChanges(scheme, form)).toEqual({});
    expect(schemeChanges(scheme, { ...form, isActive: false })).toEqual({ isActive: false });
    expect(tierLines(scheme.rule)).toEqual(["From ৳0.00: 2 %", "From ৳50,000.00: 3 %"]);
    expect(previewPay(scheme.rule, { amountPaisa: paisa(SALES), amountQty: "" })).toBe(
      PAY_AT_THREE,
    );
    expect(previewPay(scheme.rule, { amountPaisa: null, amountQty: "" })).toBeNull();
    expect(monthOf(TODAY)).toBe("2026-12");
  });
});
