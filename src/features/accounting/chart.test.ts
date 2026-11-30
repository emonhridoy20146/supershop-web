import type { AccountDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { accountTree, parentChoices } from "./chart";

const account = (
  id: string,
  code: string,
  type: AccountDto["type"],
  parentId: string | null = null,
  isActive = true,
): AccountDto => ({
  id,
  code,
  name: `Account ${code}`,
  type,
  parentId,
  systemKey: null,
  isActive,
  createdAt: "",
  updatedAt: "",
});

const chart = [
  account("rent", "6200", "expense"),
  account("power", "6300", "expense"),
  account("rent-b2", "6210", "expense", "rent"),
  account("rent-b1", "6201", "expense", "rent"),
  account("old", "6400", "expense", null, false),
  account("cash", "1100", "asset"),
  account("stray", "6500", "expense", "cash"),
];

describe("accountTree", () => {
  it("orders each type by code with sub-accounts under their parent", () => {
    const tree = accountTree(chart, { includeInactive: false });
    expect(tree.expense.map((row) => [row.account.code, row.depth])).toEqual([
      ["6200", 0],
      ["6201", 1],
      ["6210", 1],
      ["6300", 0],
      ["6500", 0],
    ]);
    expect(tree.asset.map((row) => row.account.code)).toEqual(["1100"]);
    expect(tree.income).toEqual([]);
  });

  it("shows switched-off accounts only when asked", () => {
    const codes = accountTree(chart, { includeInactive: true }).expense.map(
      (row) => row.account.code,
    );
    expect(codes).toContain("6400");
  });
});

describe("parentChoices", () => {
  it("offers active accounts of the same type, never the account itself or one below it", () => {
    const rent = chart[0] ?? null;
    expect(parentChoices(chart, "expense", rent).map((entry) => entry.code)).toEqual([
      "6300",
      "6500",
    ]);
    expect(parentChoices(chart, "asset", null).map((entry) => entry.code)).toEqual(["1100"]);
  });
});
