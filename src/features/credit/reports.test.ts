import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { oldDebtShare, writeOffItems, writeOffProblem } from "./reports";

describe("credit ageing", () => {
  it("gives the share of debt over 30 days old", () => {
    expect(oldDebtShare({ d31to60: 2500, over60: 2500, outstandingPaisa: 10_000 })).toBe(50);
    expect(oldDebtShare({ d31to60: 0, over60: 0, outstandingPaisa: 0 })).toBe(0);
    expect(oldDebtShare({ d31to60: 1, over60: 0, outstandingPaisa: 3 })).toBe(33);
  });
});

describe("write-off", () => {
  const open = [
    { id: "a", reference: "B-1", outstandingPaisa: 5000 },
    { id: "b", reference: "B-2", outstandingPaisa: 2000 },
  ];
  it("keeps the bills with an amount", () => {
    expect(writeOffItems({ a: paisa(100), b: null, c: paisa(0) })).toEqual([
      { itemId: "a", amountPaisa: 100 },
    ]);
  });
  it("needs a bill and no more than it still owes", () => {
    expect(writeOffProblem({}, open)).toBe("Choose the bills to write off");
    expect(writeOffProblem({ a: paisa(5001) }, open)).toBe("B-1: more than is still owed");
    expect(writeOffProblem({ z: paisa(1) }, open)).toBe("A chosen bill is no longer open");
    expect(writeOffProblem({ a: paisa(5000), b: paisa(1) }, open)).toBeNull();
  });
});
