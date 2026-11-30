import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { DEFAULT_SCOPE, describeScope, scopeProblems } from "./credit-scope";

const name = (id: string) => (id === "b1" ? "B01" : "B02");

describe("describeScope", () => {
  it("says every branch, both channels and no per-bill maximum by default", () => {
    expect(describeScope(DEFAULT_SCOPE, name)).toEqual({
      branches: "Every branch",
      channels: "At the counter and online",
      perBill: "No limit per bill",
    });
  });

  it("names the branches, the channel and the maximum", () => {
    expect(
      describeScope(
        {
          accountType: "institutional",
          allowedBranchIds: ["b1", "b2"],
          allowedChannels: ["pos"],
          maxPerSalePaisa: paisa(500_000),
        },
        name,
      ),
    ).toEqual({
      branches: "B01, B02",
      channels: "At the counter",
      perBill: "Up to ৳5,000.00 per bill",
    });
  });
});

describe("scopeProblems", () => {
  it("needs at least one channel", () => {
    expect(scopeProblems({ ...DEFAULT_SCOPE, allowedChannels: [] })).toEqual({
      channels: "Allow at least one",
    });
    expect(scopeProblems(DEFAULT_SCOPE)).toEqual({});
  });
});
