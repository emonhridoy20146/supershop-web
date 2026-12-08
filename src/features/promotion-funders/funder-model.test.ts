import type { PromotionFunderDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  createFunderBody,
  emptyFunder,
  funderFormOf,
  funderProblems,
  funderSummary,
  parseBins,
  updateFunderBody,
} from "./funder-model";

const bank: PromotionFunderDto = {
  id: "01a252dd-6617-7529-9cca-80290e7a7376",
  code: "EBL",
  name: "Eastern Bank",
  kind: "bank",
  contactName: null,
  phone: null,
  claimEmail: "cards@example.com",
  cardBinPrefixes: ["432156", "5123"],
  acceptsRewardPoints: true,
  isActive: true,
  createdAt: "2026-12-08T00:00:00.000Z",
  updatedAt: "2026-12-08T01:00:00.000Z",
};

describe("funder register (PRC-15, PRC-16)", () => {
  it("reads BINs typed on lines, with commas or spaces", () => {
    expect(parseBins("432156\n 5123, 4111  4222")).toEqual(["432156", "5123", "4111", "4222"]);
    expect(parseBins("  ")).toEqual([]);
  });

  it("finds problems before sending", () => {
    expect(funderProblems(emptyFunder)).toMatchObject({
      code: expect.any(String),
      name: expect.any(String),
    });
    const form = { ...emptyFunder, code: "EBL", name: "Eastern Bank" };
    expect(funderProblems({ ...form, bins: "12" }).bins).toBe('"12" is not 4 to 8 digits');
    expect(funderProblems({ ...form, bins: "4321 4321" }).bins).toBe("A BIN is listed twice");
    expect(funderProblems({ ...form, acceptsRewardPoints: true }).bins).toMatch(/card BINs/);
    expect(funderProblems({ ...form, kind: "mfs", bins: "12" })).toEqual({});
  });

  it("drops BINs and points from an MFS provider and upper-cases the code", () => {
    expect(
      createFunderBody("id", {
        ...emptyFunder,
        code: " bkash ",
        name: "bKash",
        kind: "mfs",
        bins: "432156",
        acceptsRewardPoints: true,
      }),
    ).toMatchObject({
      code: "BKASH",
      kind: "mfs",
      cardBinPrefixes: [],
      acceptsRewardPoints: false,
    });
  });

  it("sends only what changed, guarded by the last update", () => {
    const form = funderFormOf(bank);
    expect(updateFunderBody(bank, form)).toBeNull();
    expect(updateFunderBody(bank, { ...form, bins: "432156" })).toEqual({
      cardBinPrefixes: ["432156"],
      ifUnmodifiedSince: bank.updatedAt,
    });
    expect(updateFunderBody(bank, { ...form, isActive: false })).toEqual({
      isActive: false,
      ifUnmodifiedSince: bank.updatedAt,
    });
  });

  it("sums up a funder in a line", () => {
    expect(funderSummary(bank)).toBe("2 card BINs · takes reward points");
    expect(funderSummary({ ...bank, kind: "mfs" })).toBe("Wallet offers");
    expect(funderSummary({ ...bank, cardBinPrefixes: [], acceptsRewardPoints: false })).toBe(
      "No card BINs",
    );
  });
});
