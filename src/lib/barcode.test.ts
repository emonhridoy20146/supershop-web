import { describe, expect, it } from "vitest";
import {
  CODE128_WIDTHS,
  barRuns,
  barcodeSymbol,
  code128Modules,
  code128Values,
  ean13Modules,
  ean8Modules,
} from "./barcode";

describe("EAN and UPC", () => {
  it("draws an EAN-13 with guards and parity from the first digit", () => {
    const modules = ean13Modules("4006381333931");
    expect(modules).toHaveLength(95);
    expect(modules.startsWith("101")).toBe(true);
    expect(modules.slice(45, 50)).toBe("01010");
    expect(modules.endsWith("101")).toBe(true);
    // First digit 4 → parity LGLLGG: digit 0 in L, digit 0 in G.
    expect(modules.slice(3, 10)).toBe("0001101");
    expect(modules.slice(10, 17)).toBe("0100111");
    // The right half uses R codes: the last digit 1 → 1100110.
    expect(modules.slice(85, 92)).toBe("1100110");
  });

  it("draws an EAN-8 and upgrades a UPC-A to EAN-13", () => {
    expect(ean8Modules("96385074")).toHaveLength(67);
    expect(barcodeSymbol("036000291452")).toMatchObject({ kind: "ean13", text: "036000291452" });
  });

  it("refuses a wrong check digit", () => {
    expect(() => ean13Modules("4006381333932")).toThrow(RangeError);
  });
});

describe("Code 128", () => {
  it("has 11-module symbols and a 13-module stop", () => {
    CODE128_WIDTHS.forEach((widths, value) => {
      const total = [...widths].reduce((sum, width) => sum + Number(width), 0);
      expect(total).toBe(value === 106 ? 13 : 11);
    });
    expect(new Set(CODE128_WIDTHS).size).toBe(CODE128_WIDTHS.length);
  });

  it("uses set C for even digit runs and set B otherwise, with the checksum", () => {
    // Start C (105), 12, 34 → checksum (105 + 12×1 + 34×2) mod 103 = 82.
    expect(code128Values("1234")).toEqual([105, 12, 34, 82, 106]);
    // Start B (104), "P" = 48, "1" = 17 → (104 + 48 + 34) mod 103 = 83.
    expect(code128Values("P1")).toEqual([104, 48, 17, 83, 106]);
    expect(code128Modules("P000003")).toHaveLength(11 * 9 + 13);
    expect(() => code128Values("৳")).toThrow(RangeError);
  });

  it("picks Code 128 for codes that are not GTINs", () => {
    expect(barcodeSymbol("P000003").kind).toBe("code128");
  });
});

describe("bar runs", () => {
  it("merges neighbouring bars", () => {
    expect(barRuns("0110100111")).toEqual([
      [1, 2],
      [4, 1],
      [7, 3],
    ]);
  });
});
