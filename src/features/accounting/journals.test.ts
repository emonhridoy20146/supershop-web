import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  emptyLine,
  journalAccounts,
  journalProblem,
  journalTotals,
  sourceHref,
  sourceLabel,
  type DraftLine,
} from "./journals";

const line = (accountId: string, debit: number | null, credit: number | null): DraftLine => ({
  ...emptyLine(),
  accountId,
  debitPaisa: debit === null ? null : paisa(debit),
  creditPaisa: credit === null ? null : paisa(credit),
});

describe("journal lines", () => {
  it("totals debits and credits and what is out of balance", () => {
    expect(journalTotals([line("a", 1000, null), line("b", null, 400)])).toEqual({
      debit: 1000,
      credit: 400,
      difference: 600,
      outBy: 600,
    });
    expect(journalTotals([line("a", 100, null), line("b", null, 400)]).outBy).toBe(300);
  });
  it("posts a balanced entry of two or more lines", () => {
    expect(journalProblem([line("a", 1000, null), line("b", null, 1000)])).toBeNull();
    expect(
      journalProblem([
        line("a", 1000, null),
        line("b", null, 600),
        line("c", null, 400),
        emptyLine(),
      ]),
    ).toBeNull();
  });
  it("names what is wrong", () => {
    expect(journalProblem([line("a", 1000, null), emptyLine()])).toBe(
      "An entry needs at least two lines",
    );
    expect(journalProblem([line("a", 1000, null), line("", null, 1000)])).toBe(
      "Line 2: choose the account",
    );
    expect(journalProblem([line("a", 1000, 1000), line("b", null, 1000)])).toBe(
      "Line 1: enter a debit or a credit, not both",
    );
    expect(journalProblem([line("a", null, null), line("b", null, null)])).toBe(
      "Line 1: enter a debit or a credit, not both",
    );
    expect(journalProblem([line("a", 1000, null), line("b", null, 999)])).toBe(
      "Debits and credits must be equal",
    );
  });
  it("leaves out accounts a sub-ledger keeps and accounts switched off", () => {
    const base = {
      name: "x",
      type: "asset" as const,
      parentId: null,
      createdAt: "",
      updatedAt: "",
    };
    const rows = journalAccounts([
      { ...base, id: "1", code: "1300", systemKey: "inventory", isActive: true },
      { ...base, id: "2", code: "1500", systemKey: null, isActive: true },
      { ...base, id: "3", code: "1400", systemKey: null, isActive: false },
      { ...base, id: "4", code: "1100", systemKey: "accounts_receivable", isActive: true },
      { ...base, id: "5", code: "1510", systemKey: null, isActive: true },
    ]);
    expect(rows.map((row) => row.code)).toEqual(["1500", "1510"]);
  });
});

describe("journal sources", () => {
  it("names and links the document that posted an entry", () => {
    expect(sourceLabel("goods_receipt")).toBe("Goods receipt");
    expect(sourceLabel("something_new")).toBe("something new");
    expect(sourceHref({ sourceType: "expense", sourceId: "e1" })).toBe("/expenses/e1");
    expect(sourceHref({ sourceType: "manual", sourceId: "m1" })).toBeNull();
    expect(sourceHref({ sourceType: "sale", sourceId: null })).toBeNull();
  });
});
