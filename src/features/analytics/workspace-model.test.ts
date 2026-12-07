import type { AnalyticsResultDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addDimension,
  barsOf,
  crossTab,
  dimensionsLeft,
  filterCount,
  moveDimension,
  narrowTo,
  parseWorkspace,
  queryBody,
  removeDimension,
  rowLabel,
  savedQueryOf,
  sortBy,
  switchDataset,
  toggleMeasure,
  workspaceFromSaved,
  workspaceParams,
  workspaceProblems,
  type Workspace,
} from "./workspace-model";

const TODAY = "2026-12-07";
const BRANCH = "019a0000-0000-7000-8000-000000000001";
const OTHER_BRANCH = "019a0000-0000-7000-8000-000000000002";
const RICE = "019a0000-0000-7000-8000-000000000003";
const SALES_A = 120_000;
const SALES_B = 60_000;
const SALES_C = 30_000;
const HALF = 50;
const FULL = 100;
const QUARTER = 25;
const LAST = 2;
const TWO_FILTERS = 2;
const THREE_ROWS = 3;

const base = parseWorkspace({}, TODAY, true);

describe("parseWorkspace", () => {
  it("opens on net sales by category for the 30 days before today", () => {
    expect(base).toMatchObject({
      dataset: "sales",
      measures: ["netOfReturnsPaisa", "qtyMilli", "marginPaisa", "marginBp"],
      dimensions: ["category"],
      from: "2026-11-07",
      to: "2026-12-06",
      sort: null,
    });
  });

  it("leaves out cost measures for someone without report.profit", () => {
    const plain = parseWorkspace({ measures: "marginPaisa,netPaisa" }, TODAY, false);
    expect(plain.measures).toEqual(["netPaisa"]);
    expect(parseWorkspace({}, TODAY, false).measures).toEqual(["netOfReturnsPaisa", "qtyMilli"]);
  });

  it("drops values that do not belong to the dataset and bad dates", () => {
    const stock = parseWorkspace(
      {
        dataset: "stock",
        measures: "bills,onHandMilli",
        dims: "channel,branch,branch,product",
        from: "2026-02-30",
        channels: "pos",
        sort: "bills",
      },
      TODAY,
      true,
    );
    expect(stock).toMatchObject({
      dataset: "stock",
      measures: ["onHandMilli"],
      dimensions: ["branch", "product"],
      from: "2026-11-07",
      channels: [],
      sort: null,
    });
  });

  it("keeps an empty set of dimensions (the whole period on one line)", () => {
    expect(parseWorkspace({ dims: "none" }, TODAY, true).dimensions).toEqual([]);
    expect(workspaceParams({ ...base, dimensions: [] }).dims).toBe("none");
  });

  it("round-trips through the address bar", () => {
    const workspace: Workspace = {
      ...base,
      dimensions: ["branch", "month"],
      branchIds: [BRANCH],
      channels: ["pos", "online"],
      sort: { key: "netOfReturnsPaisa", direction: "asc" },
    };
    expect(parseWorkspace(workspaceParams(workspace), TODAY, true)).toEqual(workspace);
  });
});

describe("queryBody", () => {
  it("sends only the filters that are set", () => {
    const body = queryBody({ ...base, branchIds: [BRANCH], channels: ["b2b"] });
    expect(body).toMatchObject({
      dataset: "sales",
      from: "2026-11-07",
      to: "2026-12-06",
      filters: { branchIds: [BRANCH], channels: ["b2b"] },
      sort: null,
    });
    expect(Object.keys(body.filters)).toEqual(["branchIds", "channels"]);
  });

  it("stores no dates in a saved question", () => {
    expect(savedQueryOf(base)).not.toHaveProperty("from");
  });

  it("opens a stored question for a period", () => {
    const opened = workspaceFromSaved(
      { ...savedQueryOf({ ...base, categoryIds: [RICE] }), filters: { categoryIds: [RICE] } },
      { from: "2026-12-01", to: "2026-12-06" },
    );
    expect(opened).toMatchObject({ from: "2026-12-01", categoryIds: [RICE], branchIds: [] });
  });
});

describe("workspaceProblems", () => {
  it("needs a measure and a period the right way round, at most 731 days", () => {
    expect(workspaceProblems(base)).toEqual({});
    expect(workspaceProblems({ ...base, measures: [] })).toHaveProperty("measures");
    expect(workspaceProblems({ ...base, from: "2026-12-07", to: "2026-12-01" })).toHaveProperty(
      "to",
    );
    expect(workspaceProblems({ ...base, from: "2024-12-01", to: "2026-12-06" })).toHaveProperty(
      "from",
    );
  });
});

describe("editing the question", () => {
  it("keeps shared dimensions when the dataset changes", () => {
    const baskets = switchDataset({ ...base, dimensions: ["branch", "category"] }, "baskets", true);
    expect(baskets).toMatchObject({
      dataset: "baskets",
      measures: ["bills", "netPaisa", "avgBasketPaisa"],
      dimensions: ["branch"],
    });
    const stock = switchDataset({ ...base, dimensions: ["channel"] }, "stock", false);
    expect(stock.dimensions).toEqual(["category"]);
    expect(stock.measures).toEqual(["onHandMilli", "skus"]);
  });

  it("toggles measures in the dataset's own order and drops their sort", () => {
    const sorted = sortBy(base, "qtyMilli");
    const without = toggleMeasure(sorted, "qtyMilli");
    expect(without.measures).not.toContain("qtyMilli");
    expect(without.sort).toBeNull();
    expect(toggleMeasure(without, "qtyMilli").measures[0]).toBe("qtyMilli");
  });

  it("adds up to three dimensions and moves them", () => {
    const two = addDimension(base, "branch");
    const three = addDimension(two, "month");
    expect(three.dimensions).toEqual(["category", "branch", "month"]);
    expect(dimensionsLeft(three)).toEqual([]);
    expect(addDimension(three, "brand")).toBe(three);
    expect(moveDimension(three, LAST, -1).dimensions).toEqual(["category", "month", "branch"]);
    expect(moveDimension(three, 0, -1)).toBe(three);
    expect(removeDimension(three, "category").dimensions).toEqual(["branch", "month"]);
  });

  it("sorts highest first, then lowest first", () => {
    const once = sortBy(base, "netOfReturnsPaisa");
    expect(once.sort).toEqual({ key: "netOfReturnsPaisa", direction: "desc" });
    expect(sortBy(once, "netOfReturnsPaisa").sort?.direction).toBe("asc");
  });
});

describe("narrowTo", () => {
  it("turns a branch into a filter and takes it out of the rows", () => {
    const narrowed = narrowTo(
      { ...base, dimensions: ["branch", "category"], branchIds: [OTHER_BRANCH] },
      "branch",
      { id: BRANCH, label: "Sadar" },
    );
    expect(narrowed).toMatchObject({ branchIds: [BRANCH], dimensions: ["category"] });
  });

  it("narrows a month to its days inside the period", () => {
    const narrowed = narrowTo({ ...base, dimensions: ["month"] }, "month", {
      id: "2026-11-01",
      label: "November 2026",
    });
    expect(narrowed).toMatchObject({ from: "2026-11-07", to: "2026-11-30", dimensions: [] });
  });

  it("cannot narrow to a missing value", () => {
    expect(narrowTo(base, "brand", { id: null, label: "No brand" })).toBe(base);
  });

  it("counts the filters", () => {
    expect(filterCount(base)).toBe(0);
    expect(filterCount({ ...base, branchIds: [BRANCH], categoryIds: [RICE] })).toBe(TWO_FILTERS);
  });
});

const result: AnalyticsResultDto = {
  dataset: "sales",
  from: "2026-12-01",
  to: "2026-12-06",
  dimensions: [
    { key: "branch", label: "Branch" },
    { key: "category", label: "Category" },
  ],
  measures: [{ key: "netPaisa", label: "Net sales", kind: "money" }],
  rows: [
    {
      keys: { branch: { id: BRANCH, label: "Sadar" }, category: { id: RICE, label: "Rice" } },
      values: { netPaisa: SALES_A },
    },
    {
      keys: { branch: { id: OTHER_BRANCH, label: "Bazar" }, category: { id: RICE, label: "Rice" } },
      values: { netPaisa: SALES_B },
    },
    {
      keys: {
        branch: { id: BRANCH, label: "Sadar" },
        category: { id: null, label: "No category" },
      },
      values: { netPaisa: SALES_C },
    },
  ],
  totals: { netPaisa: SALES_A + SALES_B + SALES_C },
  totalRows: THREE_ROWS,
  truncated: false,
  refreshedThrough: "2026-12-06",
};

describe("results", () => {
  it("names a row by its values", () => {
    expect(rowLabel(result.rows[0] ?? { keys: {}, values: {} }, ["branch", "category"])).toBe(
      "Sadar · Rice",
    );
    expect(rowLabel({ keys: {}, values: {} }, [])).toBe("Whole period");
  });

  it("pivots two dimensions, leaving gaps empty", () => {
    const table = crossTab(result, "netPaisa");
    expect(table?.rows.map((row) => row.label)).toEqual(["Sadar", "Bazar"]);
    expect(table?.columns.map((column) => column.label)).toEqual(["Rice", "No category"]);
    const [sadar, bazar] = table?.rows ?? [];
    const [rice, none] = table?.columns ?? [];
    if (!sadar || !bazar || !rice || !none) throw new Error("missing keys");
    expect(table?.value(sadar, rice)).toBe(SALES_A);
    expect(table?.value(bazar, none)).toBeNull();
  });

  it("cannot pivot one dimension", () => {
    expect(crossTab({ ...result, dimensions: [{ key: "branch", label: "Branch" }] }, "x")).toBe(
      null,
    );
  });

  it("scales bars to the longest", () => {
    expect(barsOf(result, "netPaisa").map((bar) => bar.percent)).toEqual([FULL, HALF, QUARTER]);
  });
});
