import { allocate, paisa, type BudgetDto, type Paisa } from "@supershop/shared";

/** One account's twelve monthly amounts as typed (null = empty), in fiscal-year order. */
export interface BudgetGridRow {
  readonly account: BudgetDto["rows"][number]["account"];
  readonly months: readonly (Paisa | null)[];
}

const twelve = <T>(value: T): T[] => Array.from({ length: 12 }, () => value);

/**
 * The rows of exactly this scope — one branch (or the business-wide budget) and one cost centre
 * (or none) — as an editable grid, accounts in code order.
 */
export function budgetGrid(
  budget: Pick<BudgetDto, "rows">,
  scope: { branchId: string; costCentreId: string },
): BudgetGridRow[] {
  return budget.rows
    .filter(
      (row) =>
        (row.branch?.id ?? "") === scope.branchId &&
        (row.costCentre?.id ?? "") === scope.costCentreId,
    )
    .map((row) => ({
      account: row.account,
      months: row.months.map((amount) => (amount === 0 ? null : paisa(amount))),
    }))
    .sort((a, b) => a.account.code.localeCompare(b.account.code, "en"));
}

/** An account added to the grid with nothing budgeted yet. */
export function emptyRow(account: BudgetGridRow["account"]): BudgetGridRow {
  return { account, months: twelve<Paisa | null>(null) };
}

/** A yearly amount spread over twelve months, exactly (the remainder on the first months). */
export function spreadEvenly(total: Paisa): Paisa[] {
  return allocate(total, twelve(1));
}

export function rowTotal(row: Pick<BudgetGridRow, "months">): Paisa {
  return paisa(row.months.reduce<number>((sum, amount) => sum + (amount ?? 0), 0));
}

/**
 * The cells that changed, as the PUT body's rows: calendar month from the fiscal months, 0 for a
 * cell cleared (which removes it).
 */
export function budgetChanges(
  before: readonly BudgetGridRow[],
  after: readonly BudgetGridRow[],
  months: readonly string[],
  scope: { branchId: string; costCentreId: string },
): {
  accountId: string;
  branchId: string | null;
  costCentreId: string | null;
  month: number;
  amountPaisa: number;
}[] {
  const was = new Map(before.map((row) => [row.account.id, row.months]));
  return after.flatMap((row) =>
    row.months.flatMap((amount, index) => {
      const old = was.get(row.account.id)?.[index] ?? null;
      if ((old ?? 0) === (amount ?? 0)) return [];
      return [
        {
          accountId: row.account.id,
          branchId: scope.branchId || null,
          costCentreId: scope.costCentreId || null,
          month: Number(months[index]?.slice(5) ?? "0"),
          amountPaisa: amount ?? 0,
        },
      ];
    }),
  );
}
