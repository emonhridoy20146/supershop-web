import { milliQty, type SaleLineDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { returnLinesOf, returnValue, serialList } from "./returns-model";

function line(id: string, qtyMilli: number, netPaisa: number, vatPaisa: number, returnedMilli = 0) {
  return {
    id,
    qtyMilli,
    netPaisa,
    vatPaisa,
    returnedMilli,
    variant: { id: `v-${id}` },
  } as SaleLineDto;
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

describe("returning serial-tracked pieces (POS-24)", () => {
  const phone = (id: string, qtyMilli: number) =>
    ({
      id,
      qtyMilli,
      netPaisa: 0,
      vatPaisa: 0,
      returnedMilli: 0,
      variant: { id: "phone" },
    }) as SaleLineDto;
  const tracked = (variantId: string) => variantId === "phone";

  it("reads serials separated by spaces, commas or scanner breaks", () => {
    expect(serialList(" imei-1, IMEI-2\nimei-3 ")).toEqual(["IMEI-1", "IMEI-2", "IMEI-3"]);
    expect(serialList(undefined)).toEqual([]);
  });

  it("needs one serial per piece coming back and sends them", () => {
    const lines = [phone("a", 2000)];
    expect(
      returnLinesOf(lines, { a: { qty: milliQty(2000), restock: true, serials: "S1" } }, tracked)
        .errors,
    ).toEqual({ a: "Scan the serial of each piece: 2 needed, 1 given" });
    expect(
      returnLinesOf(lines, { a: { qty: milliQty(2000), restock: true, serials: "S1 s1" } }, tracked)
        .errors,
    ).toEqual({ a: "A serial is listed twice" });
    expect(
      returnLinesOf(lines, { a: { qty: milliQty(1000), restock: false, serials: "s2" } }, tracked),
    ).toEqual({
      lines: [{ saleItemId: "a", qtyMilli: 1000, restock: false, serialNos: ["S2"] }],
      errors: {},
    });
  });
});
