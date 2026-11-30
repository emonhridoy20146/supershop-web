import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes separators and neutralises spreadsheet formulas", () => {
    const rows = [
      { name: '=HYPERLINK("http://evil")', note: "a,b", count: -5 },
      { name: "@SUM(A1)", note: 'say "hi"', count: 3 },
    ];
    const csv = toCsv(rows, [
      { header: "Name", value: (row) => row.name },
      { header: "Note", value: (row) => row.note },
      { header: "Count", value: (row) => row.count },
    ]);
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe("Name,Note,Count");
    expect(lines[1]).toBe(`"'=HYPERLINK(""http://evil"")","a,b",-5`);
    expect(lines[2]).toBe(`'@SUM(A1),"say ""hi""",3`);
  });

  it("keeps a negative amount written as text a number, but not a formula that starts with -", () => {
    const csv = toCsv(
      [{ v: "-50.00" }, { v: "-2+3" }, { v: "-A1" }],
      [{ header: "V", value: (row) => row.v }],
    );
    expect(csv.replace("\uFEFF", "").trim().split("\r\n")).toEqual([
      "V",
      "-50.00",
      "'-2+3",
      "'-A1",
    ]);
  });
});
