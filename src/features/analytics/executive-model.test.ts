import type { AnalyticsResultDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  basketsByBranch,
  billsQuery,
  basketsQuery,
  changeBp,
  companyOf,
  drillInto,
  drillUp,
  executiveLevel,
  executiveParams,
  hasBaskets,
  levelQuery,
  parseExecutive,
  priorPeriod,
  salesMeasures,
  shareBp,
  showsBills,
  totalsQuery,
  trendColumns,
} from "./executive-model";

const TODAY = "2026-12-07";
const BRANCH = "019a0000-0000-7000-8000-000000000001";
const RICE = "019a0000-0000-7000-8000-000000000003";
const MINIKET = "019a0000-0000-7000-8000-000000000004";
const UP_QUARTER = 2_500;
const DOWN_HALF = -5_000;
const THIRD_BP = 3_333;
const BEFORE = 80_000;
const NOW = 100_000;
const HALF_OF_NOW = 50_000;
const FULL = 100;
const HALF = 50;
const BILLS = 12;
const ONE_PART = 1;
const THREE_PARTS = 3;

const company = parseExecutive({}, TODAY);

describe("parseExecutive", () => {
  it("opens on the company for the 30 days before today", () => {
    expect(company).toEqual({
      from: "2026-11-07",
      to: "2026-12-06",
      branchId: "",
      categoryId: "",
      variantId: "",
    });
    expect(executiveLevel(company)).toBe("company");
  });

  it("ignores a category without its branch and a backwards period", () => {
    expect(parseExecutive({ category: RICE }, TODAY).categoryId).toBe("");
    expect(parseExecutive({ branch: BRANCH, product: MINIKET }, TODAY).variantId).toBe("");
    expect(parseExecutive({ from: "2026-12-05", to: "2026-12-01" }, TODAY).from).toBe("2026-11-07");
  });
});

describe("drilling", () => {
  it("goes from a product to its bills, filtering every figure by it", () => {
    const product = drillInto(drillInto(drillInto(company, BRANCH), RICE), MINIKET);
    expect(product).toMatchObject({ categoryId: RICE, variantId: MINIKET });
    expect(showsBills(product)).toBe(true);
    expect(executiveLevel(product)).toBe("category");
    expect(drillInto(product, "other")).toBe(product);
    expect(totalsQuery(product, product, false).filters).toEqual({
      branchIds: [BRANCH],
      categoryIds: [RICE],
      variantIds: [MINIKET],
    });
    expect(billsQuery(product)).toEqual({
      variantId: MINIKET,
      from: "2026-11-07",
      to: "2026-12-06",
      status: "all",
    });
    expect(executiveParams(product)).toMatchObject({ product: MINIKET });
    expect(drillUp(product, "category")).toMatchObject({ categoryId: RICE, variantId: "" });
    expect(drillUp(product, "branch")).toMatchObject({ categoryId: "", variantId: "" });
    expect(parseExecutive(executiveParams(product), TODAY)).toEqual(product);
  });

  it("goes company → branch → category and back", () => {
    const branch = drillInto(company, BRANCH);
    expect(executiveLevel(branch)).toBe("branch");
    const category = drillInto(branch, RICE);
    expect(category).toMatchObject({ branchId: BRANCH, categoryId: RICE });
    expect(executiveLevel(category)).toBe("category");
    expect(drillUp(category, "branch").categoryId).toBe("");
    expect(drillUp(category, "company")).toEqual(company);
    expect(executiveParams(category)).toEqual({
      from: "2026-11-07",
      to: "2026-12-06",
      branch: BRANCH,
      category: RICE,
    });
  });

  it("asks each level for its own rows", () => {
    const branch = drillInto(company, BRANCH);
    expect(levelQuery(company, true)).toMatchObject({ dimensions: ["branch"], filters: {} });
    expect(levelQuery(branch, true)).toMatchObject({
      dimensions: ["category"],
      filters: { branchIds: [BRANCH] },
    });
    expect(levelQuery(drillInto(branch, RICE), false)).toMatchObject({
      dimensions: ["product"],
      measures: ["netOfReturnsPaisa", "qtyMilli"],
      filters: { branchIds: [BRANCH], categoryIds: [RICE] },
    });
  });

  it("counts bills only for the company and a branch", () => {
    const branch = drillInto(company, BRANCH);
    expect(hasBaskets(company)).toBe(true);
    expect(basketsQuery(company, company).dimensions).toEqual(["branch"]);
    expect(basketsQuery(branch, branch)).toMatchObject({
      dimensions: [],
      filters: { branchIds: [BRANCH] },
    });
    expect(hasBaskets(drillInto(branch, RICE))).toBe(false);
  });

  it("asks for totals without rows", () => {
    expect(totalsQuery(company, priorPeriod(company.from, company.to), true)).toMatchObject({
      dimensions: [],
      from: "2026-10-08",
      to: "2026-11-06",
    });
    expect(salesMeasures(false)).toEqual(["netOfReturnsPaisa", "qtyMilli"]);
  });
});

describe("comparisons", () => {
  it("takes the same number of days just before", () => {
    expect(priorPeriod("2026-12-01", "2026-12-07")).toEqual({
      from: "2026-11-24",
      to: "2026-11-30",
    });
  });

  it("works out the change and the share", () => {
    expect(changeBp(NOW, BEFORE)).toBe(UP_QUARTER);
    expect(changeBp(HALF_OF_NOW, NOW)).toBe(DOWN_HALF);
    expect(changeBp(NOW, 0)).toBeNull();
    expect(changeBp(null, NOW)).toBeNull();
    expect(shareBp(ONE_PART, THREE_PARTS)).toBe(THIRD_BP);
    expect(shareBp(ONE_PART, 0)).toBeNull();
  });
});

const result = (rows: AnalyticsResultDto["rows"]): AnalyticsResultDto => ({
  dataset: "sales",
  from: "2026-12-01",
  to: "2026-12-02",
  dimensions: [],
  measures: [],
  rows,
  totals: {},
  totalRows: rows.length,
  truncated: false,
  refreshedThrough: "2026-12-02",
});

describe("reading answers", () => {
  it("finds a branch's bills", () => {
    const baskets = basketsByBranch(
      result([{ keys: { branch: { id: BRANCH, label: "Sadar" } }, values: { bills: BILLS } }]),
    );
    expect(baskets.get(BRANCH)?.bills).toBe(BILLS);
    expect(basketsByBranch(undefined).size).toBe(0);
  });

  it("draws every day of the period, scaled to the busiest", () => {
    const columns = trendColumns(
      result([
        { keys: { day: { id: "2026-12-01", label: "1 Dec" } }, values: { netOfReturnsPaisa: NOW } },
        {
          keys: { day: { id: "2026-12-03", label: "3 Dec" } },
          values: { netOfReturnsPaisa: HALF_OF_NOW },
        },
      ]),
      "2026-12-01",
      "2026-12-03",
    );
    expect(columns.map((column) => column.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(columns.map((column) => column.percent)).toEqual([FULL, 0, HALF]);
  });
});

describe("drill-down switched off", () => {
  it("keeps the period and leaves the company level", () => {
    const deep = {
      from: "2026-11-01",
      to: "2026-11-30",
      branchId: "b",
      categoryId: "c",
      variantId: "v",
    };
    expect(companyOf(deep)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      branchId: "",
      categoryId: "",
      variantId: "",
    });
  });
});
