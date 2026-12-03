import { paisa, type BudgetDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { budgetChanges, budgetGrid, emptyRow, rowTotal, spreadEvenly } from "./budgets-model";

const months = [
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
  "2026-11",
  "2026-12",
  "2027-01",
  "2027-02",
  "2027-03",
  "2027-04",
  "2027-05",
  "2027-06",
];
const rent = { id: "rent", code: "6100", name: "Rent", type: "expense" };
const sales = { id: "sales", code: "4000", name: "Sales", type: "income" };
const budget: Pick<BudgetDto, "rows"> = {
  rows: [
    {
      account: rent,
      branch: null,
      costCentre: null,
      months: Array(12).fill(5_000_000),
      totalPaisa: 60_000_000,
    },
    {
      account: sales,
      branch: { id: "b1", code: "B1", name: "Main" },
      costCentre: null,
      months: Array(12)
        .fill(0)
        .map((_, i) => (i === 0 ? 100 : 0)),
      totalPaisa: 100,
    },
  ],
};

describe("budget grid (FIN-04)", () => {
  it("keeps only the chosen scope, empty months blank", () => {
    expect(
      budgetGrid(budget, { branchId: "", costCentreId: "" }).map((row) => row.account.id),
    ).toEqual(["rent"]);
    const branch = budgetGrid(budget, { branchId: "b1", costCentreId: "" });
    expect(branch[0]?.months[0]).toBe(100);
    expect(branch[0]?.months[1]).toBeNull();
  });

  it("spreads a year exactly and totals a row", () => {
    const spread = spreadEvenly(paisa(1_000_001));
    expect(spread).toHaveLength(12);
    expect(spread.reduce((sum, amount) => sum + amount, 0)).toBe(1_000_001);
    expect(rowTotal({ months: spread })).toBe(1_000_001);
  });

  it("sends only the changed cells, clearing with 0, by calendar month", () => {
    const before = budgetGrid(budget, { branchId: "", costCentreId: "" });
    const after = [
      {
        ...(before[0] as (typeof before)[number]),
        months: (before[0] as (typeof before)[number]).months.map((amount, i) =>
          i === 6 ? paisa(5_500_000) : i === 11 ? null : amount,
        ),
      },
      {
        ...emptyRow(sales),
        months: emptyRow(sales).months.map((amount, i) => (i === 0 ? paisa(9_000) : amount)),
      },
    ];
    expect(budgetChanges(before, after, months, { branchId: "", costCentreId: "" })).toEqual([
      { accountId: "rent", branchId: null, costCentreId: null, month: 1, amountPaisa: 5_500_000 },
      { accountId: "rent", branchId: null, costCentreId: null, month: 6, amountPaisa: 0 },
      { accountId: "sales", branchId: null, costCentreId: null, month: 7, amountPaisa: 9_000 },
    ]);
  });
});
