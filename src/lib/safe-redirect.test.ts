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
    ]) {
      expect(safeNextPath(value), String(value)).toBe("/dashboard");
    }
  });
});
