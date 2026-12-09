import { describe, expect, it } from "vitest";
import { portalUserProblems } from "@/features/auth/portal-users";
import { billOpen, lastDays, PORTAL_ORDER_STATUS } from "./api";
import { isCurrent, portalNav } from "./shell";

describe("portal navigation", () => {
  it("shows products only when the shop shares stock and sales", () => {
    expect(portalNav(false).map((item) => item.label)).toEqual([
      "Overview",
      "Orders",
      "Deliveries",
      "Delivery slots",
      "Cost changes",
      "New products",
      "Bills",
      "Returns",
      "Ads",
      "Ad bills",
      "Due",
      "Invoices",
      "Payments",
      "Statement",
      "Deductions",
      "Promotion claims",
      "Tax certificates",
      "Consignment",
      "Documents",
      "Compliance",
      "Promotions",
      "Scorecard",
      "Users",
    ]);
    expect(portalNav(true).map((item) => item.href)).toContain("/supplier/products");
    expect(portalNav(false).map((item) => item.href)).not.toContain("/supplier/products");
  });

  it("shows each section only to a portal role that includes it (AUTH-12)", () => {
    const labels = (granted: readonly string[]) =>
      portalNav(false, true, (permission) => granted.includes(permission)).map(
        (item) => item.label,
      );
    // Sales: orders, deliveries and documents; no money, no users.
    expect(labels(["supplier_portal.asn", "supplier_portal.documents"])).toEqual([
      "Overview",
      "Orders",
      "Deliveries",
      "Delivery slots",
      "Bills",
      "Returns",
      "Ads",
      "Ad bills",
      "Consignment",
      "Documents",
      "Compliance",
    ]);
    // Accounts: payments, the statement, deductions and tax certificates.
    expect(labels(["supplier_portal.finance"])).toEqual([
      "Overview",
      "Orders",
      "Bills",
      "Returns",
      "Ads",
      "Ad bills",
      "Due",
      "Invoices",
      "Payments",
      "Statement",
      "Deductions",
      "Promotion claims",
      "Tax certificates",
      "Consignment",
    ]);
  });

  it("shows sell-through and the forecast only when the shop shares them (SUP-11, SUP-18)", () => {
    const hrefs = (showStock: boolean, shareForecast: boolean, granted: readonly string[]) =>
      portalNav(showStock, true, (permission) => granted.includes(permission), shareForecast).map(
        (item) => item.href,
      );
    const insights = ["supplier_portal.insights"];
    expect(hrefs(true, true, insights)).toEqual(
      expect.arrayContaining([
        "/supplier/sell-through",
        "/supplier/promotions",
        "/supplier/scorecard",
        "/supplier/forecast",
      ]),
    );
    expect(hrefs(false, false, insights)).not.toContain("/supplier/sell-through");
    expect(hrefs(false, false, insights)).not.toContain("/supplier/forecast");
    expect(hrefs(true, true, [])).not.toContain("/supplier/scorecard");
    expect(hrefs(true, true, [])).not.toContain("/supplier/forecast");
    expect(hrefs(true, true, ["supplier_portal.finance"])).toContain("/supplier/claims");
  });

  it("hides consignment only from a supplier known not to consign", () => {
    const hrefs = (isConsignment: boolean | undefined) =>
      portalNav(false, isConsignment).map((item) => item.href);
    expect(hrefs(false)).not.toContain("/supplier/consignment");
    expect(hrefs(true)).toContain("/supplier/consignment");
    expect(hrefs(undefined)).toContain("/supplier/consignment");
  });

  it("marks the overview only on itself and a section on its sub-pages", () => {
    expect(isCurrent("/supplier", "/supplier")).toBe(true);
    expect(isCurrent("/supplier", "/supplier/bills")).toBe(false);
    expect(isCurrent("/supplier/bills", "/supplier/bills/r1")).toBe(true);
    expect(isCurrent("/supplier/bills", "/supplier/billsx")).toBe(false);
  });
});

describe("portal helpers", () => {
  it("leaves a bill's total less what is paid and returned, never below zero", () => {
    expect(billOpen({ totalPaisa: 100_000, paidPaisa: 30_000, returnedPaisa: 20_000 })).toBe(
      50_000,
    );
    expect(billOpen({ totalPaisa: 100_000, paidPaisa: 100_000, returnedPaisa: 0 })).toBe(0);
    expect(billOpen({ totalPaisa: 100_000, paidPaisa: 90_000, returnedPaisa: 20_000 })).toBe(0);
  });

  it("gives the last N days ending today, across a month end", () => {
    expect(lastDays(90, "2026-12-02")).toEqual({ from: "2026-09-04", to: "2026-12-02" });
    expect(lastDays(1, "2026-03-01")).toEqual({ from: "2026-03-01", to: "2026-03-01" });
  });

  it("names every order status in the supplier's words", () => {
    expect(PORTAL_ORDER_STATUS.approved.label).toBe("To deliver");
    expect(PORTAL_ORDER_STATUS.received.label).toBe("Delivered");
  });
});

describe("portal user form", () => {
  it("needs a name and a way to sign in", () => {
    expect(portalUserProblems({ name: "Rahim", phone: "01711000000", email: "" })).toEqual({});
    expect(portalUserProblems({ name: "", phone: "", email: "" })).toEqual({
      name: "Enter the person's name",
      phone: "Enter their mobile: the sign-in code is sent to it",
    });
    // AUTH-13: an e-mail alone is not enough; the sign-in code goes by SMS.
    expect(portalUserProblems({ name: "Rahim", phone: "", email: "r@example.com" })).toEqual({
      phone: "Enter their mobile: the sign-in code is sent to it",
    });
    expect(portalUserProblems({ name: "A", phone: "12345", email: "nope" })).toEqual({
      phone: "Enter a Bangladeshi mobile number",
      email: "Enter an e-mail address",
    });
  });
});
