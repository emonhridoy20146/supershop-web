import { describe, expect, it } from "vitest";
import { NAVIGATION, SETTINGS_NAV } from "./navigation";
import { NAV_KEYWORDS } from "./navigation-keywords";

const hrefs = new Set(
  [...NAVIGATION.flatMap((section) => section.items), ...SETTINGS_NAV].map((item) => item.href),
);

describe("command palette keywords", () => {
  it("belong to screens that are in the navigation", () => {
    expect(Object.keys(NAV_KEYWORDS).filter((href) => !hrefs.has(href))).toEqual([]);
  });

  it("find the legal holds by what people call them", () => {
    expect(NAV_KEYWORDS["/compliance/legal-holds"]).toEqual(
      expect.arrayContaining(["legal hold", "court", "nbr"]),
    );
  });
});
