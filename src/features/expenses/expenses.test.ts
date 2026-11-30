import { paisa, type GenerateRecurringResultDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { expenseAccounts, metaNumber } from "./api";
import { expenseProblems } from "./expense-form";
import { paidTo } from "./expenses";
import { generateSummary, isRecurringDue, ordinalDay } from "./recurring";

const account = (over: Partial<{ type: string; isActive: boolean; code: string }>) => ({
  id: over.code ?? "x",
  code: over.code ?? "5000",
  name: "Account",
  type: (over.type ?? "expense") as "expense",
  parentId: null,
  systemKey: null,
  isActive: over.isActive ?? true,
  createdAt: "",
  updatedAt: "",
});

describe("expenseProblems", () => {
  const base = {
    kind: "expense" as const,
    categoryId: "c",
    amountPaisa: 50_000,
    account: { type: "bank" as const, balancePaisa: 0 },
    businessDate: "2026-11-30",
    staffUserId: null,
  };
  it("accepts a complete expense (a bank can go below what the books show)", () => {
    expect(expenseProblems(base, "2026-11-30")).toEqual({});
  });
  it("needs a category, an amount and an account", () => {
    expect(
      expenseProblems({ ...base, categoryId: "", amountPaisa: null, account: null }, "2026-11-30"),
    ).toEqual({
      category: "Choose the category",
      amount: "Enter the amount",
      account: "Choose where the money comes from",
    });
  });
  it("stops more than the safe or a wallet holds", () => {
    expect(
      expenseProblems({ ...base, account: { type: "safe", balancePaisa: 49_999 } }, "2026-11-30")
        .amount,
    ).toBe("More than the account holds");
    expect(
      expenseProblems({ ...base, account: { type: "safe", balancePaisa: 50_000 } }, "2026-11-30"),
    ).toEqual({});
  });
  it("needs the staff member for a salary or an advance", () => {
    expect(expenseProblems({ ...base, kind: "salary" }, "2026-11-30").staff).toBeDefined();
    expect(
      expenseProblems({ ...base, kind: "staff_advance", staffUserId: "u" }, "2026-11-30"),
    ).toEqual({});
  });
  it("refuses a future date", () => {
    expect(
      expenseProblems({ ...base, businessDate: "2026-12-01" }, "2026-11-30").date,
    ).toBeDefined();
  });
});

describe("expense helpers", () => {
  it("names the staff member before the payee", () => {
    expect(paidTo({ payee: "Landlord", staff: null })).toBe("Landlord");
    expect(paidTo({ payee: null, staff: { id: "u", name: "Rahim" } })).toBe("Rahim");
    expect(paidTo({ payee: null, staff: null })).toBe("—");
  });
  it("reads a number the list adds to its meta", () => {
    expect(metaNumber({ total: 3, activePaisa: 1200 }, "activePaisa")).toBe(1200);
    expect(metaNumber({ total: 3 }, "activePaisa")).toBeNull();
    expect(metaNumber(undefined, "activePaisa")).toBeNull();
  });
  it("offers expense accounts in use, by code", () => {
    const rows = expenseAccounts([
      account({ code: "5200" }),
      account({ code: "5100" }),
      account({ code: "5300", isActive: false }),
      account({ code: "1000", type: "asset" }),
    ]);
    expect(rows.map((row) => row.code)).toEqual(["5100", "5200"]);
  });
});

describe("recurring expenses", () => {
  it("writes the day of the month", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28].map(ordinalDay)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
      "28th",
    ]);
  });
  it("is due once its next date has come, unless paused", () => {
    expect(isRecurringDue({ isActive: true, nextDueOn: "2026-11-30" }, "2026-11-30")).toBe(true);
    expect(isRecurringDue({ isActive: true, nextDueOn: "2026-12-01" }, "2026-11-30")).toBe(false);
    expect(isRecurringDue({ isActive: false, nextDueOn: "2026-11-01" }, "2026-11-30")).toBe(false);
  });
  it("sums up a generate run", () => {
    const run = (created: number, skipped: number): GenerateRecurringResultDto => ({
      created,
      expenseIds: [],
      skipped: Array.from({ length: skipped }, (_, index) => ({
        recurringId: String(index),
        reason: "The safe holds only ৳0.00",
      })),
    });
    expect(generateSummary(run(0, 0))).toBe("Nothing was due");
    expect(generateSummary(run(1, 0))).toBe("1 expense recorded");
    expect(generateSummary(run(3, 1))).toBe("3 expenses recorded; 1 could not be recorded");
    expect(paisa(0)).toBe(0);
  });
});
