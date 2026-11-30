import type { CashAccountDto, MfsPaymentDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { groupByType } from "./accounts";
import { cashAccountLabel } from "./api";
import { isDeposit, transferAccounts } from "./transfers";
import { selectionSummary } from "./wallet";

const account = (id: string, type: CashAccountDto["type"], balancePaisa: number, isActive = true) =>
  ({
    id,
    type,
    name: `${type} ${id}`,
    branch: type === "bank" && id === "co" ? null : { id: "b1", code: "B01", name: "Main" },
    balancePaisa,
    isActive,
  }) as unknown as CashAccountDto;

describe("cash accounts", () => {
  it("groups by type in the fixed order with each type's total", () => {
    const groups = groupByType([
      account("s", "safe", 50_000),
      account("t", "till", 20_000),
      account("b2", "bank", 300_000),
      account("co", "bank", -10_000),
    ]);
    expect(groups.map((group) => [group.type, group.totalPaisa, group.rows.length])).toEqual([
      ["till", 20_000, 1],
      ["safe", 50_000, 1],
      ["bank", 290_000, 2],
    ]);
  });

  it("names company-wide accounts as such", () => {
    expect(cashAccountLabel(account("co", "bank", 0))).toBe("bank co · company");
    expect(cashAccountLabel(account("s", "safe", 0))).toBe("safe s · B01");
  });

  it("never offers the till for a transfer, and calls safe → bank a deposit", () => {
    const usable = transferAccounts([
      account("t", "till", 1),
      account("s", "safe", 1),
      account("off", "bank", 1, false),
      account("b", "bank", 1),
    ]);
    expect(usable.map((entry) => entry.id)).toEqual(["s", "b"]);
    expect(isDeposit({ type: "safe" }, { type: "bank" })).toBe(true);
    expect(isDeposit({ type: "bank" }, { type: "mfs" })).toBe(false);
    expect(isDeposit(undefined, { type: "bank" })).toBe(false);
  });
});

describe("selectionSummary", () => {
  const payment = (key: string, branch: string, amountPaisa: number) =>
    ({ key, branch: { id: branch }, amountPaisa }) as unknown as MfsPaymentDto;
  it("adds the chosen takings and checks they are of one branch", () => {
    expect(selectionSummary([payment("a", "b1", 500), payment("b", "b1", 250)])).toEqual({
      count: 2,
      totalPaisa: 750,
      oneBranch: true,
      branchId: "b1",
    });
    expect(selectionSummary([payment("a", "b1", 1), payment("b", "b2", 1)]).oneBranch).toBe(false);
  });
});
