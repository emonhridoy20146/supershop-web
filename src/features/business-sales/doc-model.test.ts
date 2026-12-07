import type {
  B2bDocLineDto,
  BusinessCustomerDto,
  CatalogSearchResultDto,
  QuoteDto,
} from "@supershop/shared";
import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addDocLine,
  belowList,
  defaultAddressId,
  docLineProblems,
  docLinesBody,
  docLinesFrom,
  quoteMoves,
} from "./doc-model";

const ONE_UNIT = 1_000;
const LIST_PAISA = 85_000;
const AGREED_PAISA = 80_000;
const QTY_MILLI = 12_000;

const oil = {
  variantId: "oil",
  sku: "OIL5",
  productName: "Soybean Oil",
  variantName: "5 L",
  saleType: "piece",
  unitCode: "pc",
} as CatalogSearchResultDto;

const saved = (unitPricePaisa: number): B2bDocLineDto =>
  ({
    id: "l1",
    lineNo: 1,
    variant: { id: "oil", sku: "OIL5", name: "5 L", productName: "Soybean Oil", unitCode: "pc" },
    qtyMilli: QTY_MILLI,
    listUnitPricePaisa: LIST_PAISA,
    unitPricePaisa,
    lineTotalPaisa: 0,
    vatRateBp: 0,
    note: null,
  }) as B2bDocLineDto;

describe("quote and order lines (B2B-04, B2B-07)", () => {
  it("adds a product once at one unit, at the company's own price", () => {
    const lines = addDocLine(addDocLine([], oil), oil);
    expect(lines).toEqual([
      expect.objectContaining({
        name: "Soybean Oil 5 L",
        qtyMilli: ONE_UNIT,
        agreedPrice: null,
        allowsFraction: false,
      }),
    ]);
    expect(docLinesBody(lines)).toEqual([{ variantId: "oil", qtyMilli: ONE_UNIT }]);
  });

  it("sends an agreed price and a note only when typed", () => {
    const [line] = addDocLine([], oil);
    if (!line) throw new Error("No line");
    const body = docLinesBody([{ ...line, agreedPrice: paisa(AGREED_PAISA), note: " Carton " }]);
    expect(body).toEqual([
      { variantId: "oil", qtyMilli: ONE_UNIT, unitPricePaisa: AGREED_PAISA, note: "Carton" },
    ]);
  });

  it("asks for a product and a quantity on each line", () => {
    expect(docLineProblems([])).toEqual({ lines: "Add at least one product" });
    const [line] = addDocLine([], oil);
    if (!line) throw new Error("No line");
    expect(docLineProblems([{ ...line, qtyMilli: null }])).toEqual({
      "line.oil": "Enter the quantity",
    });
  });

  it("reads saved lines: their own price stays unset, a lower one is kept", () => {
    expect(docLinesFrom([saved(LIST_PAISA)])[0]?.agreedPrice).toBeNull();
    expect(docLinesFrom([saved(AGREED_PAISA)])[0]?.agreedPrice).toBe(AGREED_PAISA);
    expect(belowList(saved(AGREED_PAISA))).toBe(true);
    expect(belowList(saved(LIST_PAISA))).toBe(false);
  });

  it("picks the company's default address", () => {
    const company = {
      addresses: [
        { id: "a", isDefault: false },
        { id: "b", isDefault: true },
      ],
    } as unknown as BusinessCustomerDto;
    expect(defaultAddressId(company)).toBe("b");
    expect(defaultAddressId(null)).toBe("");
  });
});

describe("quote moves (B2B-04)", () => {
  const quote = (status: QuoteDto["status"], needsApproval: boolean, approved: boolean) =>
    ({
      status,
      needsApproval,
      approvedBy: approved ? { id: "u", name: "Owner" } : null,
    }) as QuoteDto;

  it("submits a draft below the company's prices, and sends it once approved", () => {
    expect(quoteMoves(quote("draft", true, false))).toEqual(["submit", "cancel"]);
    expect(quoteMoves(quote("draft", true, true))).toEqual(["send", "cancel"]);
    expect(quoteMoves(quote("draft", false, false))).toEqual(["send", "cancel"]);
  });

  it("offers approval, the customer's answer, and nothing once closed", () => {
    expect(quoteMoves(quote("pending_approval", true, false))).toEqual([
      "approve",
      "reject",
      "cancel",
    ]);
    expect(quoteMoves(quote("sent", false, false))).toEqual(["accept", "decline", "cancel"]);
    expect(quoteMoves(quote("accepted", false, false))).toEqual(["cancel"]);
    expect(quoteMoves(quote("converted", false, false))).toEqual([]);
  });
});
