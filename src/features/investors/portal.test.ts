import { describe, expect, it } from "vitest";
import { PORTALS, portalOf } from "@/features/auth/portals";
import { investorNavCurrent } from "./portal";

describe("investor portal (FRN-05)", () => {
  it("knows which portal a signed-in user belongs to", () => {
    expect(portalOf("investor")).toBe("investor");
    expect(portalOf("supplier")).toBe("supplier");
    expect(portalOf("staff")).toBeNull();
    expect(portalOf("customer")).toBeNull();
    expect(portalOf(undefined)).toBeNull();
  });

  it("signs investors in and out at their own pages", () => {
    expect(PORTALS.investor).toMatchObject({
      home: "/investor",
      login: "/investor/login",
      changePassword: "/investor/change-password",
    });
  });

  it("marks the overview for itself and its stores, other sections for their pages", () => {
    expect(investorNavCurrent("/investor", "/investor")).toBe(true);
    expect(investorNavCurrent("/investor", "/investor/stores/1")).toBe(true);
    expect(investorNavCurrent("/investor", "/investor/settlements")).toBe(false);
    expect(investorNavCurrent("/investor/settlements", "/investor/settlements/1")).toBe(true);
    expect(investorNavCurrent("/investor/charges", "/investor/settlements")).toBe(false);
  });
});
