import { describe, expect, it } from "vitest";
import { issueProblems, lastEndedMonth, movementRows, recentMonths } from "./month-invoices-model";

const OPENING = 100_000;
const SALES = 250_000;
const PAID = 200_000;
const CLOSING = 150_000;

describe("monthly consolidated invoice (CRD-23)", () => {
  it("knows the latest month that has ended", () => {
    expect(lastEndedMonth("2026-12-08")).toBe("2026-11");
    expect(lastEndedMonth("2027-01-01")).toBe("2026-12");
    expect(recentMonths("2027-02-08", 3)).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("refuses a month that has not ended", () => {
    expect(issueProblems({ customerId: "", period: "" }, "2026-12-08")).toEqual({
      customerId: "Choose the customer",
      period: "Choose the month",
    });
    expect(issueProblems({ customerId: "c", period: "2026-12" }, "2026-12-08")).toEqual({
      period: "Only a month that has ended can be invoiced",
    });
    expect(issueProblems({ customerId: "c", period: "2026-11" }, "2026-12-08")).toEqual({});
  });

  it("lists the month's account, leaving out what did not move", () => {
    const rows = movementRows({
      openingBalancePaisa: OPENING,
      salesPaisa: SALES,
      returnsPaisa: 0,
      paymentsPaisa: PAID,
      otherPaisa: 0,
      closingBalancePaisa: CLOSING,
    });
    expect(rows.map((row) => [row.label, row.amountPaisa, row.less])).toEqual([
      ["Owed at the start of the month", OPENING, false],
      ["Credit sales", SALES, false],
      ["Payments", PAID, true],
      ["Owed at the end of the month", CLOSING, false],
    ]);
  });
});
