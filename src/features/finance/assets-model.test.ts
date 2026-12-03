import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  assetBody,
  depreciationPreview,
  lifeText,
  loanBody,
  monthLabel,
  previousMonth,
  type AssetDraft,
  type LoanDraft,
} from "./assets-model";

const asset: AssetDraft = {
  code: "FA-001",
  name: "Display fridge",
  category: "Refrigeration",
  branchId: "b",
  acquiredOn: "2026-01-15",
  cost: paisa(12_000_000),
  salvage: paisa(0),
  method: "straight_line",
  lifeMonths: "60",
  rate: "",
  taxBook: false,
  taxMethod: "reducing_balance",
  taxRate: "",
  taxCap: null,
  assetAccountId: "",
  serialNo: "",
  note: "",
  funding: "capital",
  supplierId: "",
  cashAccountId: "",
};

describe("assetBody (FIN-02)", () => {
  it("builds the body for a straight-line asset bought by the owner", () => {
    expect(assetBody(asset)).toMatchObject({
      body: {
        code: "FA-001",
        costPaisa: 12_000_000,
        salvagePaisa: 0,
        lifeMonths: 60,
        rateBp: null,
        taxMethod: null,
        taxRateBp: null,
        funding: { source: "capital" },
      },
    });
  });

  it("needs a rate for reducing balance and a tax rate for a tax book", () => {
    expect(assetBody({ ...asset, method: "reducing_balance" })).toMatchObject({
      problem: { field: "rate" },
    });
    expect(assetBody({ ...asset, method: "reducing_balance", rate: "20" })).toMatchObject({
      body: { rateBp: 2000 },
    });
    expect(assetBody({ ...asset, taxBook: true })).toMatchObject({ problem: { field: "taxRate" } });
    expect(assetBody({ ...asset, taxBook: true, taxRate: "10" })).toMatchObject({
      body: { taxMethod: "reducing_balance", taxRateBp: 1000 },
    });
  });

  it("checks the code, the salvage and the funding", () => {
    expect(assetBody({ ...asset, code: "FA 1" })).toMatchObject({ problem: { field: "code" } });
    expect(assetBody({ ...asset, salvage: paisa(12_000_000) })).toMatchObject({
      problem: { field: "salvage" },
    });
    expect(assetBody({ ...asset, funding: "cash" })).toMatchObject({
      problem: { field: "cashAccountId" },
    });
    expect(assetBody({ ...asset, funding: "supplier", supplierId: "s" })).toMatchObject({
      body: { funding: { source: "supplier", supplierId: "s" } },
    });
  });
});

describe("depreciationPreview", () => {
  it("spreads straight line evenly from the month of purchase", () => {
    expect(
      depreciationPreview({
        costPaisa: 12_000_000,
        salvagePaisa: 0,
        method: "straight_line",
        lifeMonths: 60,
        rateBp: null,
        acquiredOn: "2026-01-15",
      }),
    ).toEqual({
      firstMonthPaisa: 200_000,
      firstYearPaisa: 2_400_000,
      bookAfterYearPaisa: 9_600_000,
    });
  });
});

describe("loanBody (FIN-09)", () => {
  const loan: LoanDraft = {
    code: "LN-1",
    type: "bank_loan",
    lender: "Sonali Bank",
    branchId: "",
    principal: paisa(50_000_000),
    rate: "9.5",
    startOn: "2026-12-01",
    termMonths: "24",
    repaymentMethod: "emi",
    cashAccountId: "c",
    liabilityAccountId: "",
    note: "",
  };

  it("builds the body, an empty rate meaning interest-free", () => {
    expect(loanBody(loan)).toMatchObject({
      body: { rateBp: 950, termMonths: 24, branchId: null, liabilityAccountId: null },
    });
    expect(loanBody({ ...loan, rate: "" })).toMatchObject({ body: { rateBp: 0 } });
  });

  it("carries the repayment method (D-159, Q-FIN1)", () => {
    expect(loanBody(loan)).toMatchObject({ body: { repaymentMethod: "emi" } });
    expect(loanBody({ ...loan, repaymentMethod: "equal_principal" })).toMatchObject({
      body: { repaymentMethod: "equal_principal" },
    });
  });

  it("checks the term and where the money came in", () => {
    expect(loanBody({ ...loan, termMonths: "0" })).toMatchObject({
      problem: { field: "termMonths" },
    });
    expect(loanBody({ ...loan, cashAccountId: "" })).toMatchObject({
      problem: { field: "cashAccountId" },
    });
  });
});

describe("months", () => {
  it("names and steps months", () => {
    expect(monthLabel("2026-11")).toBe("November 2026");
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(lifeText(42)).toBe("3 years 6 months");
    expect(lifeText(12)).toBe("1 year");
  });
});
