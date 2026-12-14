import { describe, expect, it } from "vitest";
import {
  choiceFromValue,
  choiceValue,
  defaultExpiryChoice,
  resolveExpiry,
  type ExpiryChoice,
} from "./label-expiry";

// FEFO order, as GET /stock/variants/:id returns them.
const batches = [
  { id: "b0", batchNo: "OLD", expiryDate: "2026-12-01", expired: true },
  { id: "b1", batchNo: "L-17", expiryDate: "2027-01-12", expired: false },
  { id: "b2", batchNo: "L-20", expiryDate: "2027-03-01", expired: false },
  { id: "b3", batchNo: null, expiryDate: null, expired: false },
];
const received = { expiryDate: "2027-06-30", batchNo: "GRN-9" };

describe("expiry on shelf and barcode labels (CAT-12)", () => {
  it("defaults to the batch that came in on the receipt", () => {
    expect(defaultExpiryChoice(batches, received)).toEqual({ kind: "receipt" });
  });

  it("otherwise defaults to the first batch still in date (FEFO)", () => {
    expect(defaultExpiryChoice(batches, null)).toEqual({ kind: "batch", batchId: "b1" });
  });

  it("asks for a typed date when no batch has one", () => {
    expect(defaultExpiryChoice([batches[3]!], null)).toEqual({ kind: "typed", date: "" });
  });

  it("prints the chosen batch's date and number", () => {
    expect(resolveExpiry({ kind: "batch", batchId: "b2" }, batches, null)).toEqual({
      expiryDate: "2027-03-01",
      batchNo: "L-20",
    });
    expect(resolveExpiry({ kind: "receipt" }, batches, received)).toEqual(received);
  });

  it("prints nothing for no date, a batch without one, or an unfinished typed date", () => {
    expect(resolveExpiry({ kind: "none" }, batches, received)).toBeNull();
    expect(resolveExpiry({ kind: "batch", batchId: "b3" }, batches, null)).toBeNull();
    expect(resolveExpiry({ kind: "typed", date: "2027-0" }, batches, null)).toBeNull();
    expect(resolveExpiry({ kind: "typed", date: "2027-02-28" }, batches, null)).toEqual({
      expiryDate: "2027-02-28",
      batchNo: null,
    });
  });

  it("round-trips a choice through the select's value", () => {
    const choices: ExpiryChoice[] = [
      { kind: "none" },
      { kind: "receipt" },
      { kind: "batch", batchId: "b1" },
      { kind: "typed", date: "2027-02-28" },
    ];
    for (const choice of choices)
      expect(choiceFromValue(choiceValue(choice), "2027-02-28")).toEqual(choice);
  });
});
