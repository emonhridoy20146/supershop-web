import type { CashFlowStatementDto, CashForecastBucketDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  bucketTotals,
  forecastBucketOf,
  forecastDaysOf,
  sectionNet,
  sourceAmounts,
  statementRows,
} from "./cash-flow-model";

const ACCOUNT = { id: "019a0000-0000-7000-8000-000000000001", code: "4000", name: "Sales" };
const IN = 1_250_000;
const OUT = 300_000;
const CHEQUES = 50_025;
const PAYROLL = 900_000;
const OPENING = 5_000_000;

const STATEMENT: CashFlowStatementDto = {
  from: "2026-12-01",
  to: "2026-12-07",
  openingPaisa: OPENING,
  sections: [
    {
      activity: "operating",
      lines: [{ account: ACCOUNT, inflowPaisa: IN, outflowPaisa: OUT, netPaisa: IN - OUT }],
      netPaisa: IN - OUT,
    },
  ],
  netChangePaisa: IN - OUT,
  closingPaisa: OPENING + IN - OUT,
  reconciled: true,
};

describe("cash-flow statement", () => {
  it("lists lines under their activity and reads a section's net", () => {
    expect(statementRows(STATEMENT)).toEqual([
      expect.objectContaining({ activity: "operating", activityLabel: "Operating activities" }),
    ]);
    expect(sectionNet(STATEMENT, "operating")).toBe(IN - OUT);
    expect(sectionNet(STATEMENT, "financing")).toBe(0);
  });
});

describe("cash forecast", () => {
  it("reads its choices with a fallback", () => {
    expect(forecastDaysOf("90")).toBe("90");
    expect(forecastDaysOf("45")).toBe("30");
    expect(forecastBucketOf("day")).toBe("day");
    expect(forecastBucketOf(null)).toBe("week");
  });

  it("adds a bucket up and lists its sources in order", () => {
    const bucket: CashForecastBucketDto = {
      from: "2026-12-08",
      to: "2026-12-14",
      inflows: { cheques_in: CHEQUES, receivables: IN },
      outflows: { payroll: PAYROLL, payables: 0 },
      netPaisa: IN + CHEQUES - PAYROLL,
      closingPaisa: OPENING + IN + CHEQUES - PAYROLL,
    };
    expect(bucketTotals(bucket)).toEqual({ inPaisa: IN + CHEQUES, outPaisa: PAYROLL });
    expect(sourceAmounts(bucket.inflows).map((line) => line.source)).toEqual([
      "receivables",
      "cheques_in",
    ]);
    expect(sourceAmounts(bucket.outflows)).toEqual([
      { source: "payroll", label: "Payroll (last month's net pay)", amountPaisa: PAYROLL },
    ]);
  });
});
