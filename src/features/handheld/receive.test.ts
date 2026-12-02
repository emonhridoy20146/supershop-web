import { describe, expect, it } from "vitest";
import { addScan, emptyCounts, lineBySku, parseDraft } from "./receive-count";

const lines = [
  { itemId: "a", variant: { sku: "P000005" } },
  { itemId: "b", variant: { sku: "P000130" } },
];

describe("handheld receiving (WMS-07)", () => {
  it("starts every line at nothing counted", () => {
    expect(emptyCounts(lines)).toEqual({
      a: { receivedMilli: 0, damagedMilli: 0 },
      b: { receivedMilli: 0, damagedMilli: 0 },
    });
  });

  it("adds what each scan holds", () => {
    let counts = addScan(emptyCounts(lines), "a", 1_000);
    counts = addScan(counts, "a", 12_000);
    expect(counts.a).toEqual({ receivedMilli: 13_000, damagedMilli: 0 });
    expect(counts.b).toEqual({ receivedMilli: 0, damagedMilli: 0 });
  });

  it("finds a line by its SKU label", () => {
    expect(lineBySku(lines, " p000130 ")?.itemId).toBe("b");
    expect(lineBySku(lines, "8901")).toBeNull();
  });

  it("reads back a kept count, ignoring lines it does not know", () => {
    const raw = JSON.stringify({
      counts: { a: { receivedMilli: 4_000, damagedMilli: 1_000 }, z: { receivedMilli: 9 } },
      pendingSend: true,
    });
    expect(parseDraft(raw, lines)).toEqual({
      counts: {
        a: { receivedMilli: 4_000, damagedMilli: 1_000 },
        b: { receivedMilli: 0, damagedMilli: 0 },
      },
      pendingSend: true,
    });
    expect(parseDraft("nope", lines)).toBeNull();
    expect(parseDraft(null, lines)).toBeNull();
  });
});
