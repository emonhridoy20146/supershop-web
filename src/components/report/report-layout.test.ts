import { describe, expect, it } from "vitest";
import { nextSort, parseSort, reportCsv, sortRows, type ReportColumn } from "./report-layout";

interface Row {
  readonly name: string;
  readonly amount: number;
}
const rows: Row[] = [
  { name: "Karim", amount: -500 },
  { name: "Rina", amount: 1200 },
  { name: "Asha", amount: -500 },
];
const columns: ReportColumn<Row>[] = [
  {
    id: "name",
    header: "Cashier",
    cell: (row) => row.name,
    csv: (row) => row.name,
    compare: (a, b) => a.name.localeCompare(b.name),
  },
  {
    id: "amount",
    header: "Over / short",
    align: "right",
    cell: (row) => row.amount,
    csv: (row) => (row.amount / 100).toFixed(2),
    compare: (a, b) => a.amount - b.amount,
    total: { display: "2.00", csv: "2.00" },
  },
];

describe("report sorting", () => {
  it("reads and cycles the sort kept in the address", () => {
    expect(parseSort("")).toBeNull();
    expect(parseSort("-amount")).toEqual({ id: "amount", direction: "desc" });
    expect(nextSort(null, "amount")).toBe("amount");
    expect(nextSort({ id: "amount", direction: "asc" }, "amount")).toBe("-amount");
    expect(nextSort({ id: "amount", direction: "desc" }, "amount")).toBe("");
    expect(nextSort({ id: "amount", direction: "desc" }, "name")).toBe("name");
  });

  it("sorts by a column and keeps the server's order for ties", () => {
    expect(
      sortRows(rows, columns, { id: "amount", direction: "asc" }).map((row) => row.name),
    ).toEqual(["Karim", "Asha", "Rina"]);
    expect(
      sortRows(rows, columns, { id: "amount", direction: "desc" }).map((row) => row.name),
    ).toEqual(["Rina", "Karim", "Asha"]);
    expect(sortRows(rows, columns, null)).toBe(rows);
  });
});

describe("reportCsv", () => {
  it("writes every row and the totals row last", () => {
    const lines = reportCsv(rows, columns).replace("﻿", "").trim().split("\r\n");
    expect(lines).toEqual([
      "Cashier,Over / short",
      "Karim,-5.00",
      "Rina,12.00",
      "Asha,-5.00",
      "Total,2.00",
    ]);
  });
});
