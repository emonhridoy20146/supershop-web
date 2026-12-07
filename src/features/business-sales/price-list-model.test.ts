import { paisa, type B2bPriceListDto, type CatalogSearchResultDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addBreak,
  addProduct,
  againstShelf,
  emptyPriceList,
  priceListBody,
  allowsFractionOf,
  priceListForm,
  priceListProblems,
  removeRow,
  type PriceRow,
} from "./price-list-model";

const SHELF_PAISA = 90_000;
const LIST_PAISA = 85_000;
const BREAK_PAISA = 82_000;
const BREAK_MILLI = 10_000;

const oil = {
  variantId: "oil",
  sku: "OIL5",
  productName: "Soybean Oil",
  variantName: "5 L",
  saleType: "piece",
  unitCode: "pc",
  pricePaisa: SHELF_PAISA,
} as CatalogSearchResultDto;

const priced = (rows: PriceRow[], prices: readonly [number | null, number][]): PriceRow[] =>
  rows.map((row, index) => {
    const [qty, price] = prices[index] ?? [row.minQtyMilli, row.price ?? 0];
    return { ...row, minQtyMilli: qty, price: paisa(price) };
  });

describe("price lists (B2B-02)", () => {
  it("adds a product at its shelf price from the first unit, once", () => {
    const rows = addProduct(addProduct([], oil), oil);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Soybean Oil 5 L",
      minQtyMilli: 0,
      price: SHELF_PAISA,
      allowsFraction: false,
    });
  });

  it("adds quantity breaks after the product's rows and checks them", () => {
    const withBreak = addBreak(addProduct([], oil), "oil");
    expect(withBreak.map((row) => row.minQtyMilli)).toEqual([0, null]);
    const form = { ...emptyPriceList, name: "Wholesale", rows: withBreak };
    const breakKey = withBreak[1]?.key ?? "";
    expect(priceListProblems(form)[`row.${breakKey}`]).toBe("Enter the price");
    const twice = priced(withBreak, [
      [0, LIST_PAISA],
      [0, BREAK_PAISA],
    ]);
    expect(priceListProblems({ ...form, rows: twice })[`row.${breakKey}`]).toBe(
      "This quantity is listed twice",
    );
    const good = priced(withBreak, [
      [0, LIST_PAISA],
      [BREAK_MILLI, BREAK_PAISA],
    ]);
    expect(priceListProblems({ ...form, rows: good })).toEqual({});
    expect(priceListBody({ ...form, rows: good }).items).toEqual([
      { variantId: "oil", minQtyMilli: 0, pricePaisa: LIST_PAISA },
      { variantId: "oil", minQtyMilli: BREAK_MILLI, pricePaisa: BREAK_PAISA },
    ]);
  });

  it("needs a name and an end after the start", () => {
    expect(
      priceListProblems({ ...emptyPriceList, validFrom: "2026-12-10", validTo: "2026-12-01" }),
    ).toEqual({
      name: "Name the price list",
      validTo: "The list ends before it starts",
    });
  });

  it("removes a break alone, or a product with its breaks", () => {
    const rows = addBreak(addProduct([], oil), "oil");
    const [base, extra] = rows;
    expect(removeRow(rows, extra?.key ?? "")).toEqual([base]);
    expect(removeRow(rows, base?.key ?? "")).toEqual([]);
  });

  it("reads a saved list and compares prices with the shelf", () => {
    const form = priceListForm({
      name: "Wholesale",
      validFrom: null,
      validTo: null,
      notes: null,
      items: [
        {
          variantId: "oil",
          sku: "OIL5",
          name: "Oil",
          minQtyMilli: 0,
          pricePaisa: LIST_PAISA,
          shelfPricePaisa: SHELF_PAISA,
        },
      ],
    } as unknown as B2bPriceListDto);
    expect(form.rows[0]).toMatchObject({ minQtyMilli: 0, price: LIST_PAISA, allowsFraction: true });
    const pieces = priceListForm({
      name: "Wholesale",
      validFrom: null,
      validTo: null,
      notes: null,
      items: [
        {
          variantId: "soap",
          sku: "SOAP",
          name: "Soap",
          minQtyMilli: 0,
          pricePaisa: LIST_PAISA,
          shelfPricePaisa: SHELF_PAISA,
          unitCode: "pc",
          saleType: "piece",
        },
      ],
    } as unknown as B2bPriceListDto);
    expect(pieces.rows[0]).toMatchObject({ unitCode: "pc", allowsFraction: false });
    expect(allowsFractionOf("weight")).toBe(true);
    expect(againstShelf({ pricePaisa: LIST_PAISA, shelfPricePaisa: SHELF_PAISA })).toBe("below");
    expect(againstShelf({ pricePaisa: SHELF_PAISA, shelfPricePaisa: SHELF_PAISA })).toBe("same");
  });
});
