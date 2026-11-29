import { describe, expect, it } from "vitest";
import { labelBarcode, paginate } from "./labels";

const barcode = (
  code: string,
  extra: Partial<{ isPrimary: boolean; isActive: boolean; packId: string | null }> = {},
) => ({
  id: code,
  code,
  kind: "ean13" as const,
  packQtyMilli: 1000,
  packId: null,
  isPrimary: false,
  isActive: true,
  ...extra,
});

describe("labels (CAT-12)", () => {
  it("prints the primary single-unit barcode, else any, else the SKU", () => {
    expect(
      labelBarcode({
        sku: "P1",
        barcodes: [barcode("A"), barcode("B", { isPrimary: true }), barcode("C", { packId: "p" })],
      }),
    ).toBe("B");
    expect(labelBarcode({ sku: "P1", barcodes: [barcode("C", { packId: "p" })] })).toBe("C");
    expect(labelBarcode({ sku: "P1", barcodes: [barcode("X", { isActive: false })] })).toBe("P1");
  });

  it("repeats labels by copies and cuts them into pages", () => {
    const pages = paginate(
      [
        { item: "a", copies: 3 },
        { item: "b", copies: 0 },
        { item: "c", copies: 2 },
      ],
      2,
    );
    expect(pages).toEqual([["a", "a"], ["a", "c"], ["c"]]);
  });
});
