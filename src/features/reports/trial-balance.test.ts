import { describe, expect, it } from "vitest";
import { drCr } from "./trial-balance";

describe("drCr", () => {
  it("shows a balance as debit or credit, and nothing for zero", () => {
    expect(drCr(120_000)).toBe("৳1,200.00 Dr");
    expect(drCr(-30_000)).toBe("৳300.00 Cr");
    expect(drCr(0)).toBe("—");
  });
});
