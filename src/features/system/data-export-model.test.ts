import type { MasterDataTable, MasterDataTableDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  areaPicked,
  exportProblem,
  exportQuery,
  fallbackFileName,
  groupByArea,
  pickSummary,
  withArea,
} from "./data-export-model";

const PRODUCT_ROWS = 1_200;
const TABLES: readonly MasterDataTableDto[] = [
  { key: "branches", area: "organisation", label: "Branches", rows: 3 },
  { key: "products", area: "catalog", label: "Products", rows: PRODUCT_ROWS },
  { key: "brands", area: "catalog", label: "Brands", rows: 40 },
  { key: "suppliers", area: "suppliers", label: "Suppliers", rows: 1 },
];
const ALL = new Set<MasterDataTable>(TABLES.map((table) => table.key));
const TODAY = "2026-12-09";

describe("data export model", () => {
  it("groups tables by area in the catalogue's order and drops empty areas", () => {
    const groups = groupByArea(TABLES);
    expect(groups.map((group) => group.label)).toEqual([
      "Organisation and settings",
      "Catalog",
      "Suppliers",
    ]);
    expect(groups[1]?.tables.map((table) => table.key)).toEqual(["products", "brands"]);
  });

  it("ticks, half-ticks and clears an area", () => {
    const [, catalog] = groupByArea(TABLES);
    if (!catalog) throw new Error("catalog group expected");
    expect(areaPicked(catalog, ALL)).toBe(true);
    const some = new Set<MasterDataTable>(["products"]);
    expect(areaPicked(catalog, some)).toBe("indeterminate");
    expect(areaPicked(catalog, new Set())).toBe(false);
    expect([...withArea(some, catalog, true)].sort()).toEqual(["brands", "products"]);
    expect([...withArea(ALL, catalog, false)].sort()).toEqual(["branches", "suppliers"]);
  });

  it("sums what is picked", () => {
    expect(pickSummary(TABLES, ALL)).toBe("4 of 4 tables · 1,244 rows");
    expect(pickSummary(TABLES, new Set(["suppliers"]))).toBe("1 of 4 tables · 1 row");
  });

  it("needs a table, and exactly one for CSV", () => {
    expect(exportProblem(new Set(), "xlsx")).toBe("Choose at least one table");
    expect(exportProblem(ALL, "csv")).toMatch(/^A CSV file holds one table/);
    expect(exportProblem(new Set(["products"]), "csv")).toBeNull();
    expect(exportProblem(ALL, "xlsx")).toBeNull();
  });

  it("leaves tables out for the whole workbook and lists them otherwise", () => {
    expect(exportQuery(TABLES, ALL, "xlsx", "masked")).toEqual({
      format: "xlsx",
      personal: "masked",
    });
    expect(exportQuery(TABLES, new Set(["brands", "branches"]), "xlsx", "full")).toEqual({
      format: "xlsx",
      personal: "full",
      tables: "branches,brands",
    });
    expect(exportQuery(TABLES, new Set(["products"]), "csv", "masked").tables).toBe("products");
  });

  it("names the file when the server does not", () => {
    expect(fallbackFileName("xlsx", ALL, TODAY)).toBe("master-data-2026-12-09.xlsx");
    expect(fallbackFileName("csv", new Set(["products"]), TODAY)).toBe("products.csv");
  });
});
