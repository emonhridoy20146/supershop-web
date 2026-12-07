import { describe, expect, it } from "vitest";
import {
  addNotifyResults,
  notifyText,
  onHandTotal,
  recallBody,
  recallProblems,
  type RecallForm,
} from "./recall-model";

const ID = "019a0000-0000-7000-8000-000000000001";
const VARIANT = { id: "019a0000-0000-7000-8000-000000000002", label: "Milk 1 L" };
const BRANCH = { id: ID, name: "Main branch" };
const TWO_UNITS = 2000;
const HALF_UNIT = 500;
const SENT_FIRST = 180;
const FAILED = 3;
const UNREACHABLE = 17;
const SENT_SECOND = 40;
const FIRST = { sent: SENT_FIRST, failed: FAILED, unreachable: UNREACHABLE, remaining: SENT_SECOND };
const SECOND = { sent: SENT_SECOND, failed: 0, unreachable: 0, remaining: 0 };

const FORM: RecallForm = {
  reason: " Contaminated batch ",
  severity: "critical",
  customerAction: " Return it for a full refund ",
  items: [
    { key: "a", variant: VARIANT, batchNo: " B-12 " },
    { key: "b", variant: VARIANT, batchNo: "" },
  ],
};

describe("recall form", () => {
  it("needs a reason, what buyers should do and a product per row", () => {
    expect(
      recallProblems({ reason: "", severity: "minor", customerAction: "", items: [] }),
    ).toEqual({
      reason: "Say why the product is recalled",
      customerAction: "Tell buyers what to do (sent in the notice)",
      items: "Add at least one product",
    });
    expect(
      recallProblems({ ...FORM, items: [{ key: "a", variant: null, batchNo: "" }] }),
    ).toEqual({ "item-0": "Choose the product" });
  });

  it("finds the same product and batch listed twice", () => {
    const twice = {
      ...FORM,
      items: [
        { key: "a", variant: VARIANT, batchNo: "B-12" },
        { key: "b", variant: VARIANT, batchNo: " B-12" },
      ],
    };
    expect(recallProblems(twice)).toEqual({
      "item-1": "This product and batch is listed twice",
    });
    expect(recallProblems(FORM)).toEqual({});
  });

  it("sends a missing batch as every batch", () => {
    expect(recallBody(ID, FORM)).toEqual({
      id: ID,
      reason: "Contaminated batch",
      severity: "critical",
      customerAction: "Return it for a full refund",
      items: [
        { variantId: VARIANT.id, batchNo: "B-12" },
        { variantId: VARIANT.id, batchNo: null },
      ],
    });
  });
});

describe("onHandTotal", () => {
  it("adds the blocked stock across branches", () => {
    expect(
      onHandTotal({
        onHand: [
          { branch: BRANCH, qtyMilli: TWO_UNITS },
          { branch: BRANCH, qtyMilli: HALF_UNIT },
        ],
      }),
    ).toBe(TWO_UNITS + HALF_UNIT);
    expect(onHandTotal({ onHand: [] })).toBe(0);
  });
});

describe("notify batches", () => {
  it("adds up the batches and keeps the latest remaining count", () => {
    const total = addNotifyResults(addNotifyResults(null, FIRST), SECOND);
    expect(total).toEqual({
      sent: SENT_FIRST + SENT_SECOND,
      failed: FAILED,
      unreachable: UNREACHABLE,
      remaining: 0,
    });
    expect(notifyText(FIRST)).toBe(
      "Sent 180 · failed 3 · no phone or e-mail 17 · 40 still to send",
    );
    expect(notifyText(total)).toBe("Sent 220 · failed 3 · no phone or e-mail 17 · everyone told");
  });
});
