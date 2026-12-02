import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it("follows same-site paths", () => {
    expect(safeNextPath("/settings/users?q=a")).toBe("/settings/users?q=a");
  });

  it("never leaves the site or loops back to sign-in", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "",
      null,
      undefined,
      "/login?next=/x",
      "/change-password",
      "/sign-in?next=/my-account",
    ]) {
      expect(safeNextPath(value), String(value)).toBe("/dashboard");
    }
  });
});

describe("safeNextPath for customers", () => {
  it("uses the caller's fallback, such as the customer's account", () => {
    expect(safeNextPath(null, "/my-account")).toBe("/my-account");
    expect(safeNextPath("/sign-in", "/my-account")).toBe("/my-account");
    expect(safeNextPath("/my-account", "/dashboard")).toBe("/my-account");
  });
});

describe("safeNextPath for suppliers", () => {
  it("never returns to the portal's sign-in screens", () => {
    expect(safeNextPath("/supplier/login?next=/supplier", "/supplier")).toBe("/supplier");
    expect(safeNextPath("/supplier/change-password", "/supplier")).toBe("/supplier");
    expect(safeNextPath("/supplier/bills/abc", "/supplier")).toBe("/supplier/bills/abc");
  });
});
