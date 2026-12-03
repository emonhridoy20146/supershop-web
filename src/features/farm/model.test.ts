import {
  milliQty,
  type FarmBenchmarkDto,
  type FarmCollectionDto,
  type FarmPayoutDto,
} from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  collectionProblem,
  disbursementCsv,
  payoutGroups,
  priceLines,
  type DraftLine,
} from "./model";

const tomato = { id: "v-tomato", name: "Tomato", sku: "TOM", unitCode: "kg" };
const brinjal = { id: "v-brinjal", name: "Brinjal", sku: "BRJ", unitCode: "kg" };

const benchmark: FarmBenchmarkDto = {
  variant: { id: "v-tomato", sku: "TOM", name: "Tomato" },
  priceDate: "2026-12-03",
  pricePaisa: 4_000,
  gradePrices: { A: 4_000, B: 3_600, C: 3_000 },
  setBy: null,
};

describe("priceLines", () => {
  it("prices each line at its grade and totals them", () => {
    const lines: DraftLine[] = [
      { key: "1", variant: tomato, grade: "A", qtyMilli: milliQty(50_000) },
      { key: "2", variant: tomato, grade: "C", qtyMilli: milliQty(12_500) },
    ];
    const priced = priceLines(lines, [benchmark]);
    expect(priced.lines.map((line) => line.totalPaisa)).toEqual([200_000, 37_500]);
    expect(priced.totalPaisa).toBe(237_500);
    expect(priced.missing).toEqual([]);
  });

  it("names the products without a benchmark today", () => {
    const priced = priceLines(
      [
        { key: "1", variant: brinjal, grade: "B", qtyMilli: milliQty(1_000) },
        { key: "2", variant: null, grade: "A", qtyMilli: null },
      ],
      [benchmark],
    );
    expect(priced.missing).toEqual(["v-brinjal"]);
    expect(priced.lines[0]?.unitPricePaisa).toBeNull();
    expect(priced.totalPaisa).toBe(0);
  });

  it("says what is missing before sending", () => {
    expect(collectionProblem([])).toBe("Add the produce received");
    expect(collectionProblem([{ key: "1", variant: null, grade: "A", qtyMilli: null }])).toBe(
      "Line 1: choose the product",
    );
    expect(collectionProblem([{ key: "1", variant: tomato, grade: "A", qtyMilli: null }])).toBe(
      "Line 1: enter the quantity",
    );
    expect(
      collectionProblem([{ key: "1", variant: tomato, grade: "A", qtyMilli: milliQty(500) }]),
    ).toBeNull();
  });
});

describe("payouts", () => {
  const collection = (farmerId: string, name: string, totalPaisa: number) =>
    ({ farmer: { id: farmerId, code: farmerId, name }, totalPaisa }) as FarmCollectionDto;

  it("adds up what each farmer is owed", () => {
    const groups = payoutGroups([
      collection("F2", "Rahima", 10_000),
      collection("F1", "Abul", 25_050),
      collection("F2", "Rahima", 5_000),
    ]);
    expect(groups.farmers).toEqual([
      { farmer: { id: "F1", code: "F1", name: "Abul" }, amountPaisa: 25_050, collections: 1 },
      { farmer: { id: "F2", code: "F2", name: "Rahima" }, amountPaisa: 15_000, collections: 2 },
    ]);
    expect(groups.totalPaisa).toBe(40_050);
  });

  it("writes the disbursement list for the wallet portal", () => {
    const csv = disbursementCsv({
      reference: "BULK-7",
      farmers: [
        {
          farmer: { id: "f", code: "FRM-0001", name: "Abul Kalam" },
          wallet: { provider: "bkash", number: "01711000000" },
          amountPaisa: 250_050,
          supplierPaymentId: "p",
          collections: 2,
        },
      ],
    } as unknown as FarmPayoutDto);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.trim().split("\r\n")).toEqual([
      "Wallet number,Provider,Amount,Farmer code,Farmer,Reference",
      "01711000000,bKash,2500.50,FRM-0001,Abul Kalam,BULK-7",
    ]);
  });
});
