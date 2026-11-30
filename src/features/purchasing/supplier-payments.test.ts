import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { overdueOf } from "./payables";
import { allocationProblem, autoAllocate } from "./supplier-payments";

const bills = [
  { id: "b2", number: "GRN-2", dueDate: "2026-11-20", openPaisa: 30_000 },
  { id: "b1", number: "GRN-1", dueDate: "2026-11-10", openPaisa: 50_000 },
  { id: "b3", number: "GRN-3", dueDate: "2026-12-05", openPaisa: 40_000 },
];

describe("autoAllocate", () => {
  it("pays the oldest-due bills first until the amount runs out", () => {
    expect(autoAllocate(65_000, bills)).toEqual({ b1: 50_000, b2: 15_000 });
    expect(autoAllocate(200_000, bills)).toEqual({ b1: 50_000, b2: 30_000, b3: 40_000 });
    expect(autoAllocate(0, bills)).toEqual({});
  });
});

describe("allocationProblem", () => {
  it("refuses more than a bill has open or than is left to apply", () => {
    expect(allocationProblem({ b1: paisa(60_000) }, bills, 100_000)).toBe(
      "GRN-1 has only ৳500.00 open",
    );
    expect(allocationProblem({ b1: paisa(50_000), b2: paisa(30_000) }, bills, 70_000)).toBe(
      "That is more than is left to apply",
    );
    expect(allocationProblem({ b1: null }, bills, 70_000)).toBe(
      "Enter an amount against at least one bill",
    );
    expect(allocationProblem({ b1: paisa(50_000), b2: paisa(20_000) }, bills, 70_000)).toBeNull();
  });
});

describe("overdueOf", () => {
  it("adds every bucket past its due date", () => {
    expect(overdueOf({ notDue: 100, d1to30: 200, d31to60: 300, d61to90: 400, over90: 500 })).toBe(
      1400,
    );
  });
});

describe("advanceLeft", () => {
  it("is what the bills do not take, never below zero", async () => {
    const { advanceLeft } = await import("./payment-form");
    expect(advanceLeft(100_000, { a: paisa(30_000), b: null })).toBe(70_000);
    expect(advanceLeft(100_000, { a: paisa(120_000) })).toBe(0);
    expect(advanceLeft(null, {})).toBe(0);
  });
});
