import { buildEmvQr, paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { qrModules } from "./qr";

/** Side of a version's grid in modules. */
const sideOf = (version: number) => version * 4 + 17;
/** The most bytes versions 10, 11 and 12 hold at level M. */
const V10_BYTES = 213;
const V11_BYTES = 251;
const V12_BYTES = 287;
const LARGEST_BILL_PAISA = 99_999_999;

describe("qrModules", () => {
  it("picks the smallest version that holds the text", () => {
    expect(qrModules("HELLO")).toHaveLength(21);
    expect(
      qrModules("https://shop.example.com/r/eWCNodqhbkCbGeY1vQgq86F1vK5Uz3cFkCk7wl3Wh3Y"),
    ).toHaveLength(37);
  });

  it("draws the three finder patterns and the dark module", () => {
    const grid = qrModules("https://example.com");
    const size = grid.length;
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ]) {
      expect(grid[y]?.[x]).toBe(true);
      expect(grid[(y ?? 0) + 1]?.[(x ?? 0) + 1]).toBe(false);
      expect(grid[(y ?? 0) + 3]?.[(x ?? 0) + 3]).toBe(true);
    }
    expect(grid[size - 8]?.[8]).toBe(true);
  });

  it("grows to versions 11 to 13 at their exact capacities", () => {
    expect(qrModules("x".repeat(V10_BYTES))).toHaveLength(sideOf(10));
    expect(qrModules("x".repeat(V10_BYTES + 1))).toHaveLength(sideOf(11));
    expect(qrModules("x".repeat(V11_BYTES + 1))).toHaveLength(sideOf(12));
    expect(qrModules("x".repeat(V12_BYTES + 1))).toHaveLength(sideOf(13));
  });

  it("holds the longest dynamic Bangla QR a merchant set-up can make", () => {
    const payload = buildEmvQr({
      account: { tag: "26", guid: "G".repeat(32), merchantId: "M".repeat(25) },
      mcc: "5411",
      merchantName: "N".repeat(25),
      city: "C".repeat(15),
      amountPaisa: paisa(LARGEST_BILL_PAISA),
      billNumber: "B".repeat(25),
      referenceLabel: "R".repeat(25),
      terminalLabel: "T".repeat(25),
    });
    expect(payload.length).toBeGreaterThan(V10_BYTES);
    expect(qrModules(payload).length).toBeLessThanOrEqual(sideOf(13));
  });

  it("refuses text longer than a version 13 code holds", () => {
    expect(() => qrModules("x".repeat(400))).toThrow(RangeError);
  });
});
