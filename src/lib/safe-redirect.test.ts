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
      // Browsers strip tabs and new lines, so these would open //evil.example (06 §13).
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r\\evil.example",
      "/./\\evil.example",
      "/investor/login",
      "/b2b/sign-in?next=/b2b",
      "/set-up-authenticator?next=/dashboard",
    ]) {
      expect(safeNextPath(value), String(value)).toBe("/dashboard");
    }
  });
});

describe("safeNextPath keeps the address it was given", () => {
  it("keeps the query and the hash, and resolves dot segments on this site", () => {
    expect(safeNextPath("/sales?from=2026-12-01#line-3")).toBe("/sales?from=2026-12-01#line-3");
    expect(safeNextPath("/reports/../sales")).toBe("/sales");
    expect(safeNextPath("/%2F/evil.example")).toBe("/%2F/evil.example");
  });

  it("never resolves to a protocol-relative path", () => {
    expect(safeNextPath("/..//evil.example")).toBe("/dashboard");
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
