import { describe, expect, it } from "vitest";
import { creditStatusLabel } from "./credit";
import { changeWords } from "./provisions";

describe("doubtful-debt provision", () => {
  it("says whether a posting adds or releases", () => {
    expect(changeWords(1200).kind).toBe("post");
    expect(changeWords(-300).kind).toBe("release");
    expect(changeWords(0)).toEqual({ kind: "none", label: "Nothing to post" });
  });
});

describe("automatic credit hold", () => {
  it("names a hold the system put on", () => {
    expect(creditStatusLabel("hold", true)).toBe("On hold (automatic)");
    expect(creditStatusLabel("hold", false)).toBe("On hold");
    expect(creditStatusLabel("active", true)).toBe("Active");
  });
});
