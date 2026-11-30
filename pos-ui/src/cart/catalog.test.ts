import { gtinCheckDigit, type PosCatalogItemDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { indexCatalog, resolveScan, searchCatalog } from "./catalog";

function item(
  variantId: string,
  sku: string,
  name: string,
  barcodes: [string, number][],
  extra = {},
) {
  return {
    variantId,
    productId: `p-${variantId}`,
    sku,
    name,
    categoryIds: [],
    brandId: null,
    saleType: "piece",
    status: "active",
    vatRateBp: 0,
    basePricePaisa: 9000,
    mrpPaisa: null,
    barcodes: barcodes.map(([code, packQtyMilli]) => ({ code, packQtyMilli })),
    unitCode: "pc",
    bundle: null,
    ...extra,
  } as PosCatalogItemDto;
}

const index = indexCatalog({
  version: "v1",
  items: [
    item("v1", "P000001", "Miniket rice 5 kg", [
      ["8901234567893", 1000],
      ["18901234567890", 10000],
    ]),
    item("v2", "P000002", "Loose rice", [], { saleType: "weight", basePricePaisa: 8000 }),
    item("v3", "P000003", "Mustard oil 1 L", [["012345678905", 1000]]),
  ],
});

const ean = (body: string) => `${body}${gtinCheckDigit(body)}`;

describe("resolveScan", () => {
  it("finds a barcode and adds its pack quantity", () => {
    expect(resolveScan(index, "]E08901234567893\r\n")).toMatchObject({
      kind: "item",
      qtyMilli: 1000,
    });
    expect(resolveScan(index, "18901234567890")).toMatchObject({ kind: "item", qtyMilli: 10000 });
  });

  it("matches a UPC-A stored in its 12-digit form when scanned as EAN-13", () => {
    expect(resolveScan(index, "0012345678905")).toMatchObject({
      kind: "item",
      item: { sku: "P000003" },
    });
  });

  it("reads weight and price scale labels", () => {
    const scale = {
      formats: [
        { prefix: "21", valueKind: "weight" as const },
        { prefix: "22", valueKind: "price" as const },
      ],
      variantByScaleCode: new Map([["00042", "v2"]]),
    };
    expect(resolveScan(index, ean("210004201250"), scale)).toMatchObject({
      kind: "item",
      qtyMilli: 1250,
      labelPricePaisa: null,
    });
    expect(resolveScan(index, ean("220004210000"), scale)).toMatchObject({
      kind: "item",
      qtyMilli: 1250,
      labelPricePaisa: 10000,
    });
  });

  it("takes a typed SKU and reports anything else as unknown", () => {
    expect(resolveScan(index, "p000002")).toMatchObject({ kind: "item", qtyMilli: 1000 });
    expect(resolveScan(index, "999")).toEqual({ kind: "unknown", code: "999" });
  });
});

describe("searchCatalog", () => {
  it("needs every word and puts an exact SKU first", () => {
    expect(searchCatalog(index, "rice").map((found) => found.sku)).toEqual(["P000001", "P000002"]);
    expect(searchCatalog(index, "rice loose").map((found) => found.sku)).toEqual(["P000002"]);
    expect(searchCatalog(index, "P000003")[0]?.sku).toBe("P000003");
    expect(searchCatalog(index, "  ")).toEqual([]);
  });
});

describe("GS1 codes at the counter (CAT-24)", () => {
  it("finds the SKU by its GTIN and keeps the expiry date", () => {
    expect(resolveScan(index, "(01)08901234567893(17)270630(10)B42")).toMatchObject({
      kind: "item",
      item: { sku: "P000001" },
      qtyMilli: 1000,
      expiryDate: "2027-06-30",
    });
  });

  it("reads a Digital Link and a count", () => {
    expect(
      resolveScan(index, "https://id.gs1.org/01/08901234567893/10/B42?17=270630"),
    ).toMatchObject({
      kind: "item",
      item: { sku: "P000001" },
    });
    expect(resolveScan(index, "(01)08901234567893(30)3")).toMatchObject({ qtyMilli: 3000 });
  });
});
