import { describe, expect, it } from "vitest";
import { qrModules } from "./qr";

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

  it("refuses text longer than a receipt code holds", () => {
    expect(() => qrModules("x".repeat(400))).toThrow(RangeError);
  });
});
