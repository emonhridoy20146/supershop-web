import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  emptyTierForm,
  MULTIPLIER_OPTIONS,
  multiplierText,
  progressBp,
  tierBody,
  tierFormOf,
  tierProblems,
} from "./tier-model";

const ID = "01a24000-0000-7000-8000-000000000001";
const GOLD = {
  id: ID,
  name: "Gold",
  rank: 2,
  minSpendPaisa: 5_000_000,
  earnMultiplierBp: 15_000,
  benefits: "Free delivery",
  isActive: true,
  members: 3,
  createdAt: "2026-12-07T00:00:00.000Z",
  updatedAt: "2026-12-07T00:00:00.000Z",
};

describe("tier model", () => {
  it("writes multipliers and offers ×1 to ×5", () => {
    expect(multiplierText(10_000)).toBe("×1");
    expect(multiplierText(12_500)).toBe("×1.25");
    expect(MULTIPLIER_OPTIONS[0]).toEqual({ value: "10000", label: "×1 points" });
    expect(MULTIPLIER_OPTIONS.at(-1)).toEqual({ value: "50000", label: "×5 points" });
    expect(MULTIPLIER_OPTIONS).toHaveLength(17);
  });

  it("starts a new tier above the best one", () => {
    expect(emptyTierForm([]).rank).toBe("1");
    expect(emptyTierForm([{ rank: 1 }, { rank: 3 }]).rank).toBe("4");
    expect(emptyTierForm([{ rank: 20 }]).rank).toBe("20");
  });

  it("round-trips a tier and trims the body", () => {
    const form = tierFormOf(GOLD);
    expect(tierBody(form)).toEqual({
      name: "Gold",
      rank: 2,
      minSpendPaisa: 5_000_000,
      earnMultiplierBp: 15_000,
      benefits: "Free delivery",
      isActive: true,
    });
    expect(tierBody({ ...form, name: " Silver ", benefits: "  " })).toMatchObject({
      name: "Silver",
      benefits: null,
    });
  });

  it("checks the form like the API", () => {
    const form = tierFormOf(GOLD);
    expect(tierProblems(form, ID)).toEqual({});
    expect(tierProblems({ ...form, name: " " }, ID)).toEqual({ name: "Name the tier" });
    expect(tierProblems({ ...form, minSpend: null }, ID).minSpend).toContain("0 for everyone");
    expect(tierProblems({ ...form, rank: "21" }, ID).rank).toBeDefined();
    expect(tierProblems({ ...form, minSpend: paisa(-1) }, ID).minSpend).toBeDefined();
  });

  it("measures progress to the next tier", () => {
    expect(progressBp(2_500_000, 2_500_000)).toBe(5000);
    expect(progressBp(0, 1000)).toBe(0);
    expect(progressBp(0, 0)).toBe(10_000);
    expect(progressBp(1, 2)).toBe(3333);
  });
});
