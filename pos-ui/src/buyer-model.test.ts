import { describe, expect, it } from "vitest";
import { buyerThresholdOf, parseBuyer } from "./buyer-model";

describe("parseBuyer", () => {
  it("accepts a person without a BIN", () => {
    expect(
      parseBuyer({ name: " Rahim Uddin ", address: "Station Road, Gaibandha", bin: " " }),
    ).toEqual({
      ok: true,
      buyer: { name: "Rahim Uddin", address: "Station Road, Gaibandha", bin: null },
    });
  });

  it("keeps a registered buyer's BIN without its separators", () => {
    const parsed = parseBuyer({
      name: "Rahim Traders",
      address: "Gaibandha",
      bin: "000123456-0101",
    });
    expect(parsed).toMatchObject({ ok: true, buyer: { bin: "0001234560101" } });
  });

  it("names each missing or wrong field", () => {
    const parsed = parseBuyer({ name: "", address: "", bin: "12345" });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(Object.keys(parsed.errors).sort()).toEqual(["address", "bin", "name"]);
  });
});

describe("buyerThresholdOf", () => {
  it("reads the threshold from the server's refusal", () => {
    expect(buyerThresholdOf({ field: "buyer", thresholdPaisa: 2_500_000 })).toBe(2_500_000);
    expect(buyerThresholdOf(null)).toBeNull();
    expect(buyerThresholdOf({ thresholdPaisa: "x" })).toBeNull();
  });
});
