import type { OrderProblemDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  approveBody,
  approvedLines,
  approveProblems,
  decidedQty,
  emptyApprove,
  problemValue,
  rejectBody,
  rejectProblem,
} from "./problems-model";

const EGGS_QTY = 3000;
const EGGS_PRICE = 1250;
const RICE_QTY = 1500;
const RICE_PRICE = 8000;
const ONE = 1000;
const TWO = 2000;
const EGGS_VALUE = 3750;
const RICE_VALUE = 12000;

const problem: OrderProblemDto = {
  id: "p1",
  order: { id: "o1", number: "OL-1" },
  branch: { id: "b1", code: "MN", name: "Main" },
  customer: { id: "c1", name: "Rahim" },
  status: "open",
  requestedRemedy: "wallet",
  remedy: null,
  lines: [
    {
      itemId: "i1",
      variant: { id: "v1", sku: "S1", name: "Eggs" },
      kind: "damaged",
      qtyMilli: EGGS_QTY,
      approvedQtyMilli: null,
      unitPricePaisa: EGGS_PRICE,
    },
    {
      itemId: "i2",
      variant: { id: "v2", sku: "S2", name: "Rice" },
      kind: "missing",
      qtyMilli: RICE_QTY,
      approvedQtyMilli: null,
      unitPricePaisa: RICE_PRICE,
    },
  ],
  note: "",
  photos: [],
  windowEndsAt: "2026-12-09T10:00:00.000Z",
  fresh: false,
  reportedAt: "2026-12-08T10:00:00.000Z",
  resolvedAt: null,
  resolvedBy: null,
  resolutionNote: null,
  saleReturnId: null,
  replacementOrder: null,
  refund: { state: "none", amountPaisa: 0 },
};

describe("problem value", () => {
  it("adds the reported units at the line prices", () => {
    expect(problemValue(problem.lines)).toBe(EGGS_VALUE + RICE_VALUE);
  });

  it("uses the approved units once decided", () => {
    const decided = problem.lines.map((line) => ({ ...line, approvedQtyMilli: ONE }));
    expect(decided.map(decidedQty)).toEqual([ONE, ONE]);
    expect(problemValue(decided)).toBe(EGGS_PRICE + RICE_PRICE);
  });
});

describe("approve form", () => {
  it("starts from the report: same remedy, every unit", () => {
    const form = emptyApprove(problem);
    expect(form.remedy).toBe("wallet");
    expect(form.qty).toEqual({ i1: "3", i2: "1.500" });
    expect(approveProblems(form, problem)).toEqual({});
    expect(approveBody(form, problem)).toEqual({ decision: "approve", lines: [] });
  });

  it("refuses no units, nonsense and more than reported", () => {
    const form = { ...emptyApprove(problem), qty: { i1: "0", i2: "2" } };
    expect(approveProblems(form, problem)).toEqual({
      "qty.i1": "Enter the units to approve",
      "qty.i2": "At most 1.500, as reported",
    });
    expect(approveProblems({ ...form, qty: { i1: "x", i2: "1" } }, problem)).toEqual({
      "qty.i1": "Enter the units to approve",
    });
  });

  it("sends only fewer units, another remedy, the slot of a replacement and the note", () => {
    const form = {
      remedy: "replacement" as const,
      qty: { i1: "2", i2: "1.500" },
      slot: "s1|2026-12-09",
      note: " Two were broken ",
    };
    expect(approveBody(form, problem)).toEqual({
      decision: "approve",
      remedy: "replacement",
      lines: [{ itemId: "i1", qtyMilli: TWO }],
      slotId: "s1",
      slotDate: "2026-12-09",
      note: "Two were broken",
    });
    expect(approvedLines(form, problem).map(decidedQty)).toEqual([TWO, RICE_QTY]);
  });

  it("drops the slot unless it is a replacement", () => {
    const form = { ...emptyApprove(problem), remedy: "refund" as const, slot: "s1|2026-12-09" };
    expect(approveBody(form, problem)).toEqual({
      decision: "approve",
      remedy: "refund",
      lines: [],
    });
  });

  it("previews the reported units while a field is invalid", () => {
    const form = { ...emptyApprove(problem), qty: { i1: "9", i2: "" } };
    expect(approvedLines(form, problem).map(decidedQty)).toEqual([EGGS_QTY, RICE_QTY]);
  });
});

describe("reject", () => {
  it("needs a reason the customer reads", () => {
    expect(rejectProblem("  ")).toBe("Say why, the customer reads it");
    expect(rejectProblem("Photo shows it intact")).toBeUndefined();
    expect(rejectBody(" Intact ")).toEqual({ decision: "reject", note: "Intact" });
  });
});
