import { describe, expect, it } from "vitest";
import { binLabelsText } from "./bin-labels-text";

describe("binLabelsText", () => {
  it("counts the labels when every matching bin is printed", () => {
    expect(binLabelsText(1, 1)).toBe("1 label ready.");
    expect(binLabelsText(12, 12)).toBe("12 labels ready.");
  });

  it("says how many bins were left out and how to print them", () => {
    expect(binLabelsText(500, 1250)).toBe(
      "500 labels ready. The filters match 1,250 bins; these are the first 500. Narrow the filters to print the rest.",
    );
  });
});
