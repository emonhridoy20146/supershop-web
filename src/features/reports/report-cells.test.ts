import { describe, expect, it } from "vitest";
import { milliQty } from "@supershop/shared";
import {
  compareCells,
  csvCell,
  formatCell,
  formatQtyGrouped,
  groupByLabel,
  isNumericKind,
  linkHref,
} from "./report-cells";
import {
  missingFilter,
  reportFigures,
  reportQuery,
  reportScreen,
  type ReportParams,
} from "./report-view";
import { REPORT_AREAS, visibleAreas } from "./reports-home";

const empty: ReportParams = {
  from: "",
  to: "",
  asOf: "",
  branch: "",
  groupBy: "",
  category: "",
  supplier: "",
  supplierName: "",
  variant: "",
  variantName: "",
  account: "",
  cashAccount: "",
  cashier: "",
  cashierName: "",
  days: "",
};

describe("report cells", () => {
  it("formats each kind", () => {
    expect(formatCell("money", 123456)).toBe("৳1,234.56");
    expect(formatCell("money", -500)).toContain("5.00");
    expect(formatCell("qty", 1500)).toBe("1.500");
    expect(formatCell("int", 12345)).toBe("12,345");
    expect(formatCell("percent_bp", 1250)).toBe("12.5%");
    expect(formatCell("percent_bp", -300)).toBe("-3%");
    expect(formatCell("date", "2026-11-30")).toBe("30 Nov 2026");
    expect(formatCell("text", "Rice")).toBe("Rice");
    expect(formatCell("text", "2026-11-30")).toBe("30 Nov 2026");
    expect(formatCell("money", null)).toBe("—");
  });
  it("writes plain values to CSV", () => {
    expect(csvCell("money", 123456)).toBe("1234.56");
    expect(csvCell("percent_bp", 750)).toBe("7.5");
    expect(csvCell("int", 3)).toBe(3);
    expect(csvCell("text", null)).toBe("");
  });
  it("sorts numbers by value, text naturally, empty last", () => {
    expect([3, null, 1, 2].sort(compareCells)).toEqual([1, 2, 3, null]);
    expect(["B10", "B9", "A"].sort(compareCells)).toEqual(["A", "B9", "B10"]);
  });
  it("aligns numbers right", () => {
    expect(isNumericKind("money")).toBe(true);
    expect(isNumericKind("date")).toBe(false);
  });
  it("drills down to the record or the account's ledger", () => {
    expect(linkHref({ type: "sale", id: "s" })).toBe("/sales/s");
    expect(linkHref({ type: "variant", id: "v" })).toBe("/inventory/stock/v");
    expect(linkHref({ type: "account", id: "a" }, "from=2026-11-01&to=2026-11-30")).toBe(
      "/reports/general_ledger?account=a&from=2026-11-01&to=2026-11-30",
    );
    expect(linkHref({ type: "unknown", id: "x" })).toBeNull();
    expect(linkHref(null)).toBeNull();
    expect(groupByLabel("terminal")).toBe("By counter");
  });
});

describe("report query", () => {
  it("saves views under a screen name the API accepts", () => {
    expect(reportScreen("sales_summary")).toBe("report.sales-summary");
    expect(reportScreen("sales_summary")).toMatch(/^[a-z][a-z0-9]*(?:[-.][a-z0-9]+)*$/);
  });
  it("sends only the filters a report takes, with a period always set", () => {
    expect(
      reportQuery(
        { filters: ["period", "branch"] },
        { ...empty, branch: "b", category: "c" },
        "2026-11-30",
      ),
    ).toEqual({ from: "2026-11-24", to: "2026-11-30", branchId: "b" });
    expect(
      reportQuery(
        { filters: ["asOf", "branch", "category"] },
        { ...empty, asOf: "2026-10-31", category: "c" },
        "2026-11-30",
      ),
    ).toEqual({ asOf: "2026-10-31", categoryId: "c" });
    expect(
      reportQuery({ filters: ["branch", "days"] }, { ...empty, days: "60" }, "2026-11-30"),
    ).toEqual({
      days: "60",
    });
  });
  it("waits for the general ledger's account", () => {
    expect(missingFilter({ key: "general_ledger" }, { account: "" })).toBe("Choose an account");
    expect(missingFilter({ key: "general_ledger" }, { account: "a" })).toBeNull();
    expect(missingFilter({ key: "trial_balance" }, { account: "" })).toBeNull();
  });
  it("shows up to three money totals and the row count", () => {
    const columns = [
      { key: "name", label: "Name", kind: "text" as const },
      { key: "net", label: "Net sales", kind: "money" as const },
      { key: "vat", label: "VAT", kind: "money" as const },
      { key: "qty", label: "Qty", kind: "qty" as const },
    ];
    expect(
      reportFigures(columns, { totals: { net: 10000, vat: 1500, qty: 2000 }, total: 1234 }),
    ).toEqual([
      { label: "Net sales", text: "৳100.00" },
      { label: "VAT", text: "৳15.00" },
      { label: "Rows", text: "1,234" },
    ]);
  });
});

describe("report centre", () => {
  it("lists only what the role may open, and finds by words", () => {
    const salesOnly = visibleAreas(REPORT_AREAS, (permission) => permission === "report.sales", "");
    expect(salesOnly.map((area) => area.title)).toEqual(["Sales"]);
    const found = visibleAreas(REPORT_AREAS, () => true, "balance sheet");
    expect(found.flatMap((area) => area.reports.map((report) => report.href))).toEqual([
      "/reports/balance_sheet",
      "/reports/consolidated_balance_sheet",
    ]);
    // Consolidated reports also need consolidation.view, not only the accounting reports.
    const accountsOnly = visibleAreas(
      REPORT_AREAS,
      (permission) => permission === "report.accounting",
      "balance sheet",
    );
    expect(accountsOnly.flatMap((area) => area.reports.map((report) => report.href))).toEqual([
      "/reports/balance_sheet",
    ]);
  });
});

describe("formatQtyGrouped (D-278)", () => {
  it("groups quantity totals like money and keeps the three decimals of weighed goods", () => {
    expect(formatQtyGrouped(milliQty(4_489_100))).toBe("4,489.100");
    expect(formatQtyGrouped(milliQty(120_000_000))).toBe("1,20,000");
    expect(formatQtyGrouped(milliQty(-1_234_500))).toBe("-1,234.500");
    expect(formatQtyGrouped(milliQty(-500))).toBe("-0.500");
  });
});
