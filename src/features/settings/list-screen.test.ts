import { describe, expect, it } from "vitest";
import { sortOf } from "./list-screen";

describe("sortOf", () => {
  it("keeps any sort when the list names no fields", () => {
    expect(sortOf("-firstSeenAt", "-capturedAt", undefined)).toBe("-firstSeenAt");
  });

  it("keeps a sort by one of the list's fields, either way round", () => {
    expect(sortOf("capturedAt", "-capturedAt", ["capturedAt"])).toBe("capturedAt");
    expect(sortOf("-capturedAt", "capturedAt", ["capturedAt"])).toBe("-capturedAt");
  });

  it("falls back when the sort belongs to another list on the page", () => {
    expect(sortOf("-firstSeenAt", "-capturedAt", ["capturedAt"])).toBe("-capturedAt");
  });
});
