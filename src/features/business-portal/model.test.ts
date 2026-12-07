import type { BusinessPortalItemDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addItem,
  buyerCan,
  estimateTotal,
  mergeSheet,
  priceFor,
  quickLinesBody,
  quickProblems,
} from "./model";

const ONE = 1_000;
const TWO = 2_000;
const TEN = 10_000;
const TWELVE = 12_000;
const UNIT_PAISA = 5_500;
const BREAK_PAISA = 5_000;
const TEN_AT_BREAK_PAISA = 50_000;
const ONE_PLUS_TEN_AT_BREAK = 55_500;

const soap = {
  variantId: "soap",
  sku: "SOAP1",
  name: "Soap",
  productName: "Soap",
  unitCode: "pc",
  unitPricePaisa: UNIT_PAISA,
  shelfPricePaisa: UNIT_PAISA,
  breaks: [{ minQtyMilli: TEN, pricePaisa: BREAK_PAISA }],
  inStock: true,
} as unknown as BusinessPortalItemDto;
const oil = { ...soap, variantId: "oil", sku: "OIL5", breaks: [] } as BusinessPortalItemDto;

describe("business portal quick order (B2B-03)", () => {
  it("adds a product at one unit and one more each time", () => {
    const lines = addItem(addItem([], soap), soap);
    expect(lines).toEqual([{ item: soap, qtyMilli: TWO }]);
    expect(quickLinesBody(lines)).toEqual([{ code: "SOAP1", qtyMilli: TWO }]);
  });

  it("takes the sheet's quantity for a product already on the order and adds the rest", () => {
    const lines = mergeSheet(addItem([], soap), {
      lines: [
        { code: "SOAP1", qtyMilli: TWELVE, item: soap },
        { code: "OIL5", qtyMilli: ONE, item: oil },
      ],
    });
    expect(lines.map((line) => [line.item.variantId, line.qtyMilli])).toEqual([
      ["soap", TWELVE],
      ["oil", ONE],
    ]);
  });

  it("prices at the quantity break once it is reached", () => {
    expect(priceFor(soap, ONE)).toBe(UNIT_PAISA);
    expect(priceFor(soap, TEN)).toBe(BREAK_PAISA);
    expect(estimateTotal([{ item: soap, qtyMilli: TEN }])).toBe(TEN_AT_BREAK_PAISA);
    expect(
      estimateTotal([
        { item: oil, qtyMilli: ONE },
        { item: soap, qtyMilli: TEN },
      ]),
    ).toBe(ONE_PLUS_TEN_AT_BREAK);
  });

  it("asks for a product and a quantity on each line", () => {
    expect(quickProblems([])).toEqual({ lines: "Add at least one product" });
    expect(quickProblems([{ item: soap, qtyMilli: null }])).toEqual({
      "line.soap": "Enter the quantity",
    });
  });

  it("lets each buyer role do its own part", () => {
    expect(buyerCan("buyer")).toEqual({ order: true, approve: false, finance: false });
    expect(buyerCan("approver")).toEqual({ order: true, approve: true, finance: true });
    expect(buyerCan("finance")).toEqual({ order: false, approve: false, finance: true });
  });
});
