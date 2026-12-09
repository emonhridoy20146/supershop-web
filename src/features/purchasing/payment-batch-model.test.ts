import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  missingPayees,
  railPreview,
  returnsBody,
  transfersProblem,
  type DraftTransfer,
} from "./payment-batch-model";

const limits = { rtgsMinPaisa: 10_000_000, npsbMaxPaisa: 50_000_000, beftnMaxPaisa: 5_000_000_000 };
const acme = { id: "s1", code: "SUP-1", name: "Acme Foods" };
const bengal = { id: "s2", code: "SUP-2", name: "Bengal Traders" };

describe("railPreview", () => {
  it("puts each transfer on its rail and totals the rails", () => {
    const lines: DraftTransfer[] = [
      { key: "a", supplier: acme, amountPaisa: paisa(2_500_000), urgency: null },
      { key: "b", supplier: bengal, amountPaisa: paisa(15_000_000), urgency: "urgent" },
      { key: "c", supplier: acme, amountPaisa: paisa(40_000), urgency: "urgent" },
      { key: "d", supplier: null, amountPaisa: null, urgency: null },
    ];
    const preview = railPreview(lines, "normal", limits);
    expect(preview.rails.get("a")).toBe("beftn");
    expect(preview.rails.get("b")).toBe("rtgs");
    expect(preview.rails.get("c")).toBe("npsb");
    expect(preview.rails.has("d")).toBe(false);
    expect(preview.byRail.beftn).toEqual({ count: 1, amountPaisa: 2_500_000 });
    expect(preview.totalPaisa).toBe(17_540_000);
  });

  it("uses the batch urgency for lines without their own", () => {
    const preview = railPreview(
      [{ key: "a", supplier: acme, amountPaisa: paisa(40_000), urgency: null }],
      "urgent",
      limits,
    );
    expect(preview.rails.get("a")).toBe("npsb");
  });

  it("totals the transfers but chooses no rail while the limits load", () => {
    const amount = paisa(40_000);
    const preview = railPreview(
      [{ key: "a", supplier: acme, amountPaisa: amount, urgency: null }],
      "normal",
      null,
    );
    expect(preview.rails.size).toBe(0);
    expect(preview.byRail.npsb.count).toBe(0);
    expect(preview.totalPaisa).toBe(amount);
  });
});

describe("checks", () => {
  it("says what is missing before sending", () => {
    expect(transfersProblem([])).toBe("Add at least one supplier");
    expect(transfersProblem([{ key: "a", supplier: acme, amountPaisa: null, urgency: null }])).toBe(
      "Line 1: enter the amount",
    );
    expect(
      transfersProblem([
        { key: "a", supplier: acme, amountPaisa: paisa(100), urgency: null },
        { key: "b", supplier: acme, amountPaisa: paisa(100), urgency: null },
      ]),
    ).toBe("Line 2: Acme Foods is listed twice");
  });

  it("names the suppliers without a bank account", () => {
    expect(
      missingPayees({ supplierIds: ["s2"] }, [
        { key: "a", supplier: acme, amountPaisa: paisa(1), urgency: null },
        { key: "b", supplier: bengal, amountPaisa: paisa(1), urgency: null },
      ]),
    ).toEqual(["Bengal Traders"]);
  });
});

describe("returnsBody", () => {
  const lines = [
    { id: "l1", reference: "PB-1-1" },
    { id: "l2", reference: "PB-1-2" },
    { id: "l3", reference: "PB-1-3" },
  ];
  it("sends only the answered lines", () => {
    expect(
      returnsBody(lines, {
        l1: { status: "paid", reason: "ignored" },
        l2: { status: "returned", reason: " Account closed " },
        l3: { status: "", reason: "" },
      }),
    ).toEqual({
      lines: [
        { reference: "PB-1-1", status: "paid", reason: null },
        { reference: "PB-1-2", status: "returned", reason: "Account closed" },
      ],
    });
  });

  it("asks for the reason of a return and for at least one answer", () => {
    expect(returnsBody(lines, {})).toBe("Mark at least one transfer paid or returned");
    expect(returnsBody(lines, { l2: { status: "returned", reason: "" } })).toBe(
      "Give the bank's reason for PB-1-2",
    );
  });
});
