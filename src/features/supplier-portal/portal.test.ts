import { describe, expect, it } from "vitest";
import { portalUserProblems } from "@/features/suppliers/supplier-portal-users";
import { billOpen, lastDays, PORTAL_ORDER_STATUS } from "./api";
import { isCurrent, portalNav } from "./shell";

describe("portal navigation", () => {
  it("shows products only when the shop shares stock and sales", () => {
    expect(portalNav(false).map((item) => item.label)).toEqual([
      "Overview",
      "Orders",
      "Deliveries",
      "Bills",
      "Returns",
      "Payments",
      "Statement",
      "Consignment",
      "Documents",
    ]);
    expect(portalNav(true).at(-1)?.href).toBe("/supplier/products");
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
      phone: "Give a mobile number or an e-mail address",
    });
    expect(portalUserProblems({ name: "A", phone: "12345", email: "nope" })).toEqual({
      phone: "Enter a Bangladeshi mobile number",
      email: "Enter an e-mail address",
    });
  });
});
