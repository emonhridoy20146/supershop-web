import { milliQty, type SaleLineDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { returnLinesOf, returnValue } from "./returns-model";

function line(id: string, qtyMilli: number, netPaisa: number, vatPaisa: number, returnedMilli = 0) {
  return { id, qtyMilli, netPaisa, vatPaisa, returnedMilli } as SaleLineDto;
}

describe("returnValue", () => {
  it("adds each line's exact share of its net and VAT", () => {
    const lines = [line("a", 3000, 10000, 1304), line("b", 1000, 9000, 0)];
    expect(
      returnValue(lines, {
        a: { qty: milliQty(1000), restock: true },
        b: { qty: milliQty(1000), restock: false },
      }),
    ).toEqual({ amountPaisa: 3333 + 9000, vatPaisa: 435, count: 2 });
  });

  it("gives the last part what is left, so the parts add up to the line", () => {
    const sold = line("a", 3000, 10000, 1304, 2000);
    expect(returnValue([sold], { a: { qty: milliQty(1000), restock: true } })).toEqual({
      amountPaisa: 10000 - 6667,
      vatPaisa: 1304 - 869,
      count: 1,
    });
  });

  it("ignores empty and impossible quantities", () => {
    const lines = [line("a", 2000, 4000, 0, 1000)];
    expect(returnValue(lines, { a: { qty: milliQty(2000), restock: true } }).count).toBe(0);
    expect(returnValue(lines, { a: { qty: null, restock: true } }).amountPaisa).toBe(0);
  });
});

describe("returnLinesOf", () => {
  it("builds the request lines and refuses more than is left", () => {
    const lines = [line("a", 3000, 0, 0, 1000), line("b", 1000, 0, 0)];
    expect(
      returnLinesOf(lines, {
        a: { qty: milliQty(2500), restock: true },
        b: { qty: milliQty(1000), restock: false },
      }),
    ).toEqual({
      lines: [{ saleItemId: "b", qtyMilli: 1000, restock: false }],
      errors: { a: "Only 2 is left to return" },
    });
  });

  it("skips lines left blank", () => {
    expect(returnLinesOf([line("a", 1000, 0, 0)], {})).toEqual({ lines: [], errors: {} });
  });
});
