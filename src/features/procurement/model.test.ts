import { describe, expect, it } from "vitest";
import { priceListLines } from "./price-lists";
import { toLocalInput } from "./rfqs";
import { changeText, consolidateBody, consolidationRows, defaultAward } from "./model";

const variant = (id: string) => ({
  id,
  sku: `SKU-${id}`,
  name: id,
  productName: id,
  unitCode: "pc",
  trackExpiry: false,
});
const supplier = (id: string) => ({ id, code: id.toUpperCase(), name: `Supplier ${id}` });
const line = (
  id: string,
  variantId: string,
  approvedMilli: number | null,
  options: { ordered?: boolean; preferred?: string } = {},
) => ({
  id,
  lineNo: 1,
  variant: variant(variantId),
  qtyMilli: approvedMilli ?? 1000,
  approvedMilli,
  note: null,
  purchaseOrder: options.ordered ? { id: "po", number: "PO-1" } : null,
  preferredSupplier: options.preferred ? supplier(options.preferred) : null,
});

describe("making purchase orders from requisitions (SRM-01)", () => {
  const requisitions = [
    {
      id: "r1",
      lines: [
        line("a", "rice", 10_000, { preferred: "s1" }),
        line("b", "oil", 0),
        line("c", "salt", 5_000, { ordered: true }),
      ],
    },
    { id: "r2", lines: [line("d", "rice", 4_000), line("e", "sugar", 2_000)] },
  ];

  it("adds up approved, unordered lines per product", () => {
    expect(
      consolidationRows(requisitions).map((row) => [
        row.variant.id,
        row.qtyMilli,
        row.preferredSupplier?.id ?? null,
        row.requisitionCount,
      ]),
    ).toEqual([
      ["rice", 14_000, "s1", 2],
      ["sugar", 2_000, null, 1],
    ]);
  });

  it("needs a supplier for every product without a preferred one, and sends given costs", () => {
    const rows = consolidationRows(requisitions);
    expect(consolidateBody(["r1", "r2"], rows, {}, "")).toEqual({ missing: ["sugar"] });
    expect(
      consolidateBody(
        ["r1", "r2"],
        rows,
        { sugar: { supplierId: "s2", costPaisa: 9_000 } },
        "2026-12-10",
      ),
    ).toEqual({
      requisitionIds: ["r1", "r2"],
      suppliers: [
        { variantId: "rice", supplierId: "s1" },
        { variantId: "sugar", supplierId: "s2" },
      ],
      costs: [{ supplierId: "s2", variantId: "sugar", costPaisa: 9_000 }],
      expectedDate: "2026-12-10",
    });
  });
});

describe("RFQ award and price lists (SRM-02, SRM-11)", () => {
  it("awards each line to its lowest quote by default", () => {
    const quote = (id: string, isLowest: boolean) => ({
      supplier: supplier(id),
      costPaisa: 100,
      lineTotalPaisa: 100,
      leadDays: null,
      validUntil: null,
      isLowest,
      awarded: false,
    });
    expect(
      defaultAward({
        lines: [
          {
            rfqItemId: "i1",
            variant: variant("rice"),
            qtyMilli: 1000,
            lastCostPaisa: null,
            quotes: [quote("s2", true), quote("s1", false)],
          },
          {
            rfqItemId: "i2",
            variant: variant("oil"),
            qtyMilli: 1000,
            lastCostPaisa: null,
            quotes: [],
          },
        ],
      }),
    ).toEqual({ i1: "s2" });
  });

  it("says how a cost moved", () => {
    expect(changeText(null)).toBe("new");
    expect(changeText(0)).toBe("no change");
    expect(changeText(525)).toBe("+5.2 %");
    expect(changeText(-1_250)).toBe("−12.5 %");
  });

  it("needs a cost on every price-list line", () => {
    expect(priceListLines([])).toEqual({ error: "Add at least one product" });
    expect(priceListLines([{ variantId: "v", sku: "P1", name: "Rice", cost: null }])).toEqual({
      error: "Enter the cost of P1",
    });
  });

  it("shows a deadline in the local date-time field format", () => {
    expect(toLocalInput(null)).toBe("");
    expect(toLocalInput("2026-12-05T06:30:00.000Z")).toMatch(/^2026-12-0\dT\d\d:\d\d$/);
  });
});
