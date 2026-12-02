import { describe, expect, it } from "vitest";
import {
  countLinesBody,
  finishGroup,
  groupByBin,
  lineInGroupBySku,
  lineKey,
  nextGroup,
} from "./count-sheet";

const line = (bin: string | null, variant: string, batch: string | null = null) => ({
  bin: bin ? { id: bin, code: bin.toUpperCase(), zone: "A" } : null,
  variant: {
    id: variant,
    sku: `SKU-${variant}`,
    name: variant,
    productName: variant,
    unitCode: "pc",
    trackExpiry: false,
  },
  batch: batch ? { id: batch, batchNo: batch, expiryDate: null } : null,
});

describe("handheld bin count (WMS-10)", () => {
  const lines = [line("a1", "rice"), line("a1", "oil"), line("a2", "rice"), line(null, "salt")];
  const groups = groupByBin(lines);
  const [rice1, oil1, rice2, salt] = lines.map(lineKey) as [string, string, string, string];
  const first = groups[0];

  it("walks the places in sheet order, stock outside bins last", () => {
    expect(groups.map((group) => group.code)).toEqual(["A1", "A2", null]);
    expect(groups[0]?.lines).toHaveLength(2);
  });

  it("goes to the next place with something not counted", () => {
    expect(nextGroup(groups, {})?.code).toBe("A1");
    if (!first) throw new Error("no first place");
    const counted = finishGroup(first, { [rice1]: 3_000 });
    expect(counted).toEqual({ [rice1]: 3_000, [oil1]: 0 });
    expect(nextGroup(groups, counted)?.code).toBe("A2");
  });

  it("sends the sum per product, only once every place of it is counted", () => {
    const partial = { [rice1]: 3_000, [oil1]: 2_000 };
    expect(countLinesBody(lines, partial)).toEqual([
      { variantId: "oil", batchId: null, countedMilli: 2_000 },
    ]);
    const all = { ...partial, [rice2]: 4_000, [salt]: 0 };
    expect(countLinesBody(lines, all)).toEqual([
      { variantId: "rice", batchId: null, countedMilli: 7_000 },
      { variantId: "oil", batchId: null, countedMilli: 2_000 },
      { variantId: "salt", batchId: null, countedMilli: 0 },
    ]);
  });

  it("finds a scanned SKU within the place", () => {
    if (!first) throw new Error("no first place");
    expect(lineInGroupBySku(first, "sku-oil")?.variant.id).toBe("oil");
    expect(lineInGroupBySku(first, "SKU-salt")).toBeNull();
  });
});
