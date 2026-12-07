import { describe, expect, it } from "vitest";
import { RASTER_SCALE, rasterKey, rasterSize, rasterText } from "./raster-text";

describe("rasterSize", () => {
  it("draws at the raster scale with room for vowel signs", () => {
    expect(rasterSize(100.2, 12)).toEqual({
      width: Math.ceil(100.2 * RASTER_SCALE),
      height: Math.ceil(12 * 1.5 * RASTER_SCALE),
    });
  });

  it("never makes an empty canvas", () => {
    expect(rasterSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe("rasterText", () => {
  it("keys each name, size and weight apart", () => {
    const base = { text: "মিনিকেট চাল", sizePx: 12, weight: "bold" } as const;
    expect(rasterKey(base)).not.toBe(rasterKey({ ...base, sizePx: 10 }));
    expect(rasterKey(base)).not.toBe(rasterKey({ ...base, weight: "normal" }));
  });

  it("draws nothing for an empty name", () => {
    expect(rasterText({ text: "  ", sizePx: 12, weight: "bold" })).toBeNull();
  });
});
