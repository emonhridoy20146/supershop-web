import { House, Wallet } from "lucide-react";
import { describe, expect, it } from "vitest";
import { filterNavigation } from "./nav-filter";
import type { NavSection } from "./navigation";

const SECTIONS: NavSection[] = [
  { label: null, items: [{ href: "/dashboard", label: "Dashboard", icon: House }] },
  {
    label: "Accounting",
    items: [
      { href: "/cash", label: "Cash and bank", icon: Wallet },
      { href: "/expenses", label: "Expenses", icon: Wallet },
    ],
  },
];

describe("filterNavigation (sidebar search)", () => {
  it("keeps everything for an empty query", () => {
    expect(filterNavigation(SECTIONS, "  ")).toHaveLength(2);
  });
  it("matches every word against the label or the section, any case", () => {
    const found = filterNavigation(SECTIONS, "BANK cash");
    expect(found.map((s) => s.items.map((i) => i.label))).toEqual([["Cash and bank"]]);
    expect(filterNavigation(SECTIONS, "accounting").flatMap((s) => s.items)).toHaveLength(2);
  });
  it("uses keywords when they are known", () => {
    const keywords = (href: string) => (href === "/expenses" ? ["generator fuel", "rent"] : []);
    expect(filterNavigation(SECTIONS, "rent").flatMap((s) => s.items)).toEqual([]);
    expect(
      filterNavigation(SECTIONS, "rent", keywords).flatMap((s) => s.items.map((i) => i.href)),
    ).toEqual(["/expenses"]);
  });
  it("drops sections with nothing left", () => {
    expect(filterNavigation(SECTIONS, "dash").map((s) => s.label)).toEqual([null]);
  });
});
