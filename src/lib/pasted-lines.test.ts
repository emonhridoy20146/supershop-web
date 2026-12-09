import { describe, expect, it } from "vitest";
import { pastedLinesText } from "./pasted-lines";

describe("pastedLinesText", () => {
  const PARCEL = { one: "parcel", other: "parcels" };
  it("counts what was added, with the right word", () => {
    expect(pastedLinesText(1, [], PARCEL)).toBe("1 parcel added");
    expect(pastedLinesText(2, [], PARCEL)).toBe("2 parcels added");
  });
  it("names the rows it skipped", () => {
    expect(pastedLinesText(2, [1], PARCEL)).toBe("2 parcels added; row 1 skipped");
    expect(pastedLinesText(3, [1, 4], { one: "line", other: "lines" })).toBe(
      "3 lines added; rows 1, 4 skipped",
    );
  });
});
