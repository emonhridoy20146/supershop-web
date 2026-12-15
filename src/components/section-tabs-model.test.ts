import { describe, expect, it } from "vitest";
import { splitTabs } from "./section-tabs-model";

const TABS = ["a", "b", "c", "d", "e", "f", "g", "h"];

describe("splitTabs (tab convention, D-277)", () => {
  it("shows every tab when they fit", () => {
    expect(splitTabs(TABS.slice(0, 6), 0, 6)).toEqual({ shown: TABS.slice(0, 6), more: [] });
  });
  it("keeps one place for More and puts the rest under it, in order", () => {
    expect(splitTabs(TABS, 0, 6)).toEqual({
      shown: ["a", "b", "c", "d", "e"],
      more: ["f", "g", "h"],
    });
    expect(splitTabs(TABS, 1, 3)).toEqual({
      shown: ["a", "b"],
      more: ["c", "d", "e", "f", "g", "h"],
    });
  });
  it("always shows the tab you are on", () => {
    expect(splitTabs(TABS, 6, 6)).toEqual({
      shown: ["a", "b", "c", "d", "g"],
      more: ["e", "f", "h"],
    });
    expect(splitTabs(TABS, 7, 3)).toEqual({
      shown: ["a", "h"],
      more: ["b", "c", "d", "e", "f", "g"],
    });
  });
  it("leaves the row alone when no tab is active", () => {
    expect(splitTabs(TABS, -1, 3)).toEqual({ shown: ["a", "b"], more: TABS.slice(2) });
  });
});
