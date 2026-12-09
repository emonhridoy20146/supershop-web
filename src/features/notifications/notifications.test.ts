import { describe, expect, it } from "vitest";
import { defaultKeep, mergeBlock } from "@/features/customers/duplicates";
import { notificationGroup, webLink } from "./kinds";
import { sortInbox } from "./approvals";
import { badgeCount } from "./notifications";

describe("notification links", () => {
  it("maps the API's paths to the web's pages", () => {
    expect(webLink("/reorder-suggestions?branchId=b1")).toBe("/purchasing/reorder");
    expect(webLink("/markdown-suggestions?branchId=b1")).toBe("/products/markdowns");
    expect(webLink("/reports/stock_expiry?branchId=b1")).toBe("/reports/stock_expiry?branch=b1");
    expect(webLink("/reports/pos_activity?branchId=b1&from=2026-11-30&to=2026-11-30")).toBe(
      "/reports/pos_activity?from=2026-11-30&to=2026-11-30&branch=b1",
    );
    expect(webLink("/settings/jobs")).toBe("/settings/jobs");
    expect(webLink(null)).toBeNull();
    expect(webLink("https://example.com")).toBeNull();
  });
  it("groups the types and keeps the badge small", () => {
    expect(notificationGroup("stock.near_expiry")).toBe("stock");
    expect(notificationGroup("audit.chain_broken")).toBe("system");
    expect(notificationGroup("credit.auto_hold")).toBe("credit");
    expect(badgeCount(3)).toBe("3");
    expect(badgeCount(12)).toBe("9+");
  });
});

describe("approval inbox", () => {
  it("puts what waited longest first and own requests last", () => {
    const item = (id: string, at: string, own: boolean) =>
      ({ id, requestedAt: at, ownRequest: own }) as never;
    expect(
      sortInbox([
        item("new", "2026-11-30T08:00:00Z", false),
        item("mine", "2026-11-29T08:00:00Z", true),
        item("old", "2026-11-28T08:00:00Z", false),
      ]).map((entry: { id: string }) => entry.id),
    ).toEqual(["old", "new", "mine"]);
  });
});

describe("customer duplicates", () => {
  const side = (id: string, createdAt: string, credit: number | null) => ({
    id,
    code: id,
    name: id,
    phone: null,
    email: null,
    createdAt,
    points: 0,
    storeCreditPaisa: 0,
    creditBalancePaisa: credit,
  });
  it("keeps the older record by default", () => {
    expect(
      defaultKeep({
        customers: [
          side("new", "2026-11-01T00:00:00Z", null),
          side("old", "2026-01-01T00:00:00Z", null),
        ],
        score: 90,
        reasons: ["same_name"],
      }),
    ).toBe(1);
  });
  it("will not merge away a customer who owes", () => {
    expect(mergeBlock(side("a", "", 500))).toContain("owes on credit");
    expect(mergeBlock(side("a", "", 0))).toBeNull();
    expect(mergeBlock(side("a", "", null))).toBeNull();
  });
});
