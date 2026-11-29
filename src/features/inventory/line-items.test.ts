import { milliQty, type CatalogSearchResultDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { itemRefOf, lineErrors, type ItemLine } from "./line-items";

function result(overrides: Partial<CatalogSearchResultDto> = {}): CatalogSearchResultDto {
  return {
    variantId: "v1",
    productId: "p1",
    sku: "P000001",
    productName: "Miniket rice",
    variantName: "5 kg",
    matchedBy: "name",
    barcode: null,
    packQtyMilli: 1000,
    saleType: "piece",
    unitCode: "pc",
    status: "active",
    sellable: true,
    vatRateBp: 0,
    mrpPaisa: null,
    pricePaisa: 42_000,
    ...overrides,
  };
}

describe("itemRefOf", () => {
  it("names a variant after its product and counts pieces whole", () => {
    expect(itemRefOf(result())).toEqual({
      variantId: "v1",
      sku: "P000001",
      name: "Miniket rice · 5 kg",
      unitCode: "pc",
      allowsFraction: false,
    });
  });

  it("lets weighed goods take decimals and drops a repeated name", () => {
    const ref = itemRefOf(
      result({ saleType: "weight", unitCode: "kg", variantName: "Miniket rice" }),
    );
    expect(ref.allowsFraction).toBe(true);
    expect(ref.name).toBe("Miniket rice");
  });
});

describe("lineErrors", () => {
  const item = itemRefOf(result());
  it("asks for a quantity on empty and zero lines only", () => {
    const lines: ItemLine[] = [
      { key: "a", item, qty: null },
      { key: "b", item, qty: milliQty(0) },
      { key: "c", item, qty: milliQty(2000) },
    ];
    expect(lineErrors(lines)).toEqual({ "qty-a": "Enter a quantity", "qty-b": "Enter a quantity" });
  });
});
