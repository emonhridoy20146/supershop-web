import { describe, expect, it } from "vitest";
import { signInFor } from "./proxy";

describe("sign-in pages by audience", () => {
  it("sends shoppers, suppliers, investors, business buyers and staff to their own sign-in", () => {
    expect(signInFor("/my-account/orders")).toBe("/sign-in");
    expect(signInFor("/checkout")).toBe("/sign-in");
    expect(signInFor("/supplier/bills")).toBe("/supplier/login");
    expect(signInFor("/investor/settlements/1")).toBe("/investor/login");
    expect(signInFor("/investors")).toBe("/login");
    expect(signInFor("/b2b")).toBe("/b2b/sign-in");
    expect(signInFor("/b2b/orders/1")).toBe("/b2b/sign-in");
    expect(signInFor("/b2bx")).toBe("/login");
    expect(signInFor("/dashboard")).toBe("/login");
  });
});
