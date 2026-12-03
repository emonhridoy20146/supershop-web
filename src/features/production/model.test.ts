import { describe, expect, it } from "vitest";
import {
  allowsFraction,
  batchesText,
  bpPercent,
  isWholeBatches,
  qtyText,
  signedQtyText,
  variantName,
  yieldTone,
} from "./model";

describe("production model", () => {
  it("names quantities and variants", () => {
    expect(qtyText(12_500, "kg")).toBe("12.500 kg");
    expect(qtyText(24_000, "pc")).toBe("24 pc");
    expect(signedQtyText(250, "kg")).toBe("+0.250 kg");
    expect(signedQtyText(-1000, "pc")).toBe("−1 pc");
    expect(signedQtyText(0, "kg")).toBe("0 kg");
    expect(variantName({ name: "Large", productName: "Bread" })).toBe("Bread · Large");
    expect(variantName({ name: "Bread", productName: "Bread" })).toBe("Bread");
    expect(allowsFraction("KG")).toBe(true);
    expect(allowsFraction("pc")).toBe(false);
  });

  it("shows yields and batches", () => {
    expect(bpPercent(9650)).toBe("96.5%");
    expect(bpPercent(10_000)).toBe("100%");
    expect(bpPercent(-125)).toBe("−1.3%");
    expect(yieldTone(null)).toBe("neutral");
    expect(yieldTone(9800)).toBe("success");
    expect(yieldTone(9000)).toBe("warning");
    expect(yieldTone(8000)).toBe("destructive");
    expect(batchesText(2, 24_000, "pc")).toBe("2 batches of 24 pc");
    expect(batchesText(1, 5000, "kg")).toBe("1 batch of 5 kg");
    expect(isWholeBatches(48_000, 24_000)).toBe(true);
    expect(isWholeBatches(30_000, 24_000)).toBe(false);
  });
});
