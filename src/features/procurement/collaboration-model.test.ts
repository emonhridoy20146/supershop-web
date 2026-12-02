import { milliQty, paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  answerBody,
  asnLines,
  expiryText,
  openMilli,
  portalAllowsFraction,
  proposalRows,
  type AnswerDraft,
  type OrderLineRef,
} from "./collaboration-model";

const lines: OrderLineRef[] = [
  {
    itemId: "a",
    lineNo: 1,
    name: "Soap",
    unitCode: "pc",
    qtyMilli: 10_000,
    receivedMilli: 4_000,
    costPaisa: 4_000,
  },
  {
    itemId: "b",
    lineNo: 2,
    name: "Rice",
    unitCode: "kg",
    qtyMilli: 50_000,
    receivedMilli: 0,
    costPaisa: 9_000,
  },
];

const draft = (patch: Partial<AnswerDraft>): AnswerDraft => ({
  response: "confirmed",
  note: "",
  expectedDate: "",
  lines: {},
  ...patch,
});

describe("answerBody (SRM-08)", () => {
  it("confirms without a note and needs one to decline", () => {
    expect(answerBody(draft({}), lines)).toEqual({ body: { response: "confirmed", note: null } });
    expect(answerBody(draft({ response: "declined" }), lines)).toEqual({
      problem: "Say why you decline",
    });
    expect(answerBody(draft({ response: "declined", note: " Out of stock " }), lines)).toEqual({
      body: { response: "declined", note: "Out of stock" },
    });
  });

  it("proposes only the lines that changed", () => {
    const result = answerBody(
      draft({
        response: "changes_proposed",
        note: "Price rose",
        lines: {
          a: { qty: milliQty(10_000), cost: paisa(4_200) },
          b: { qty: milliQty(50_000), cost: paisa(9_000) },
        },
      }),
      lines,
    );
    expect(result).toEqual({
      body: {
        response: "changes_proposed",
        note: "Price rose",
        expectedDate: null,
        lines: [{ itemId: "a", qtyMilli: null, costPaisa: 4_200 }],
      },
    });
  });

  it("needs some change for a proposal, a date being enough", () => {
    const base = draft({ response: "changes_proposed", note: "Later" });
    expect(answerBody(base, lines)).toEqual({
      problem: "Change a quantity, a cost or the delivery date",
    });
    expect(answerBody({ ...base, expectedDate: "2026-12-20" }, lines)).toMatchObject({
      body: { expectedDate: "2026-12-20", lines: [] },
    });
  });
});

describe("proposalRows", () => {
  it("puts each proposed line next to the order's values", () => {
    expect(
      proposalRows(lines, {
        response: "changes_proposed",
        note: "x",
        proposal: {
          expectedDate: null,
          lines: [{ itemId: "b", lineNo: 2, qtyMilli: 40_000, costPaisa: null }],
        },
        respondedAt: "2026-12-02T10:00:00Z",
        respondedBy: "Acme",
      }),
    ).toEqual([
      {
        lineNo: 2,
        name: "Rice",
        unitCode: "kg",
        qtyMilli: 50_000,
        proposedQtyMilli: 40_000,
        costPaisa: 9_000,
        proposedCostPaisa: null,
      },
    ]);
    expect(proposalRows(lines, null)).toEqual([]);
  });
});

describe("asnLines (SRM-07)", () => {
  const line = (key: string, itemId: string, qty: number | null, batchNo = "") => ({
    key,
    itemId,
    qty: qty === null ? null : milliQty(qty),
    batchNo,
    expiryDate: "",
  });

  it("sends the lines with a quantity, split by batch", () => {
    expect(
      asnLines(
        [line("1", "a", 3_000, "B1"), line("2", "a", 2_000, "B2"), line("3", "b", null)],
        lines,
      ),
    ).toEqual({
      lines: [
        { purchaseOrderItemId: "a", qtyMilli: 3_000, batchNo: "B1", expiryDate: null },
        { purchaseOrderItemId: "a", qtyMilli: 2_000, batchNo: "B2", expiryDate: null },
      ],
    });
  });

  it("refuses more than is still to deliver, repeats and an empty notice", () => {
    expect(openMilli({ qtyMilli: 10_000, receivedMilli: 4_000 })).toBe(6_000);
    expect(asnLines([line("1", "a", 7_000)], lines)).toEqual({
      problem: "Line 1 has only 6 pc still to deliver",
      key: "1",
    });
    expect(asnLines([line("1", "b", 1_000, "X"), line("2", "b", 1_000, "X")], lines)).toEqual({
      problem: "A line and batch are listed twice",
      key: "2",
    });
    expect(asnLines([line("1", "a", null)], lines)).toEqual({
      problem: "Enter what you are sending on at least one line",
    });
  });
});

describe("expiryText (SRM-10)", () => {
  it("says when a document runs out", () => {
    expect(expiryText({ expiresOn: null, daysToExpiry: null })).toBe("No expiry date");
    expect(expiryText({ expiresOn: "2027-01-03", daysToExpiry: 32 })).toBe(
      "Expires 3 Jan 2027 (in 32 days)",
    );
    expect(expiryText({ expiresOn: "2026-11-05", daysToExpiry: -1 })).toBe(
      "Expired 5 Nov 2026 (1 day ago)",
    );
  });
});

describe("portalAllowsFraction", () => {
  it("allows fractions for weighed units and fractional orders only", () => {
    expect(portalAllowsFraction("kg", 5_000)).toBe(true);
    expect(portalAllowsFraction("pc", 5_000)).toBe(false);
    expect(portalAllowsFraction("pc", 5_500)).toBe(true);
  });
});
