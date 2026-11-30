import { describe, expect, it } from "vitest";
import { currentMonth, monthDates, monthLabel, previousMonth, rateLabel } from "./api";
import { noteSourceHref } from "./notes";
import { registerRange, registerTotals } from "./registers";
import { minus, netPosition, rateRows } from "./summary";

describe("VAT months", () => {
  it("names and spans a month", () => {
    expect(monthLabel("2026-11")).toBe("November 2026");
    expect(monthDates("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthDates("2028-02").to).toBe("2028-02-29");
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("2026-11")).toBe("2026-10");
  });
  it("takes the month in Dhaka time", () => {
    // 20:00 UTC on 30 November is 1 December in Dhaka (UTC+6).
    expect(currentMonth(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12");
  });
  it("writes a rate", () => {
    expect(rateLabel(1500)).toBe("15%");
    expect(rateLabel(750)).toBe("7.5%");
    expect(rateLabel(0)).toBe("0%");
  });
});

describe("VAT summary", () => {
  it("says whether the month is payable", () => {
    expect(netPosition(100)).toBe("payable");
    expect(netPosition(-1)).toBe("carried");
    expect(netPosition(0)).toBe("nil");
    expect(minus(250)).toBe(-250);
  });
  it("puts sales and returns of a rate side by side, highest rate first", () => {
    const rows = rateRows(
      [
        { vatRateBp: 500, taxablePaisa: 1000, vatPaisa: 50 },
        { vatRateBp: 1500, taxablePaisa: 2000, vatPaisa: 300 },
      ],
      [{ vatRateBp: 750, taxablePaisa: 100, vatPaisa: 8 }],
    );
    expect(rows.map((row) => row.rateBp)).toEqual([1500, 750, 500]);
    expect(rows[1]?.sales).toBeNull();
    expect(rows[1]?.returns?.vatPaisa).toBe(8);
  });
});

describe("VAT registers", () => {
  it("reads the totals the list adds to its meta", () => {
    const totals = { taxablePaisa: 1, vatPaisa: 2, totalPaisa: 3 };
    expect(registerTotals({ total: 4, totals })).toEqual(totals);
    expect(registerTotals({ total: 4 })).toBeNull();
    expect(registerTotals({ totals: { vatPaisa: 1 } })).toBeNull();
  });
  it("always covers a period", () => {
    const month = monthDates(currentMonth());
    expect(registerRange("", "")).toEqual(month);
    expect(registerRange("2026-10-01", "")).toEqual({ from: "2026-10-01", to: month.to });
    expect(registerRange("2026-10-01", "2026-10-31")).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
    });
  });
  it("links a note to its return", () => {
    expect(noteSourceHref({ sourceType: "sale_return", sourceId: "r" })).toBe("/sales/returns/r");
    expect(noteSourceHref({ sourceType: "purchase_return", sourceId: "p" })).toBe(
      "/purchasing/returns/p",
    );
  });
});
