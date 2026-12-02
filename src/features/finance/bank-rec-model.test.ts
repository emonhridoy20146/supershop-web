import { describe, expect, it } from "vitest";
import { direction, reconciliationSteps, statementProgress } from "./bank-rec-model";

describe("statementProgress (FIN-03)", () => {
  it("counts matched and ignored lines as done", () => {
    expect(statementProgress({ unmatched: 2, matched: 5, ignored: 1 })).toEqual({
      done: 6,
      total: 8,
      complete: false,
    });
    expect(statementProgress({ unmatched: 0, matched: 3, ignored: 0 }).complete).toBe(true);
    expect(statementProgress({ unmatched: 0, matched: 0, ignored: 0 }).complete).toBe(false);
  });

  it("reads into the bank as money in", () => {
    expect(direction(500)).toBe("in");
    expect(direction(-1)).toBe("out");
  });
});

describe("reconciliationSteps", () => {
  const base = {
    statementId: "s",
    periodTo: "2026-11-30",
    statementClosingPaisa: 1_000_000,
    bookBalancePaisa: 1_050_000,
    outstanding: [],
    outstandingPaisa: 80_000,
    unmatchedLines: [],
    unmatchedPaisa: 30_000,
  };

  it("walks from the books to the statement and lands on its closing balance when it agrees", () => {
    const steps = reconciliationSteps({ ...base, startDifferencePaisa: 0, differencePaisa: 0 });
    expect(steps.map((step) => step.amountPaisa)).toEqual([
      1_050_000, -80_000, 30_000, 1_000_000, 1_000_000,
    ]);
    // books − outstanding + unmatched = expected closing
    expect(1_050_000 - 80_000 + 30_000).toBe(steps.at(-2)?.amountPaisa);
  });

  it("shows the start difference and an unexplained difference", () => {
    const steps = reconciliationSteps({
      ...base,
      startDifferencePaisa: 5_000,
      differencePaisa: -5_000,
    });
    expect(steps.map((step) => step.label)).toContain(
      "Less: difference where the statements start",
    );
    expect(steps.at(-2)?.amountPaisa).toBe(995_000);
  });
});
