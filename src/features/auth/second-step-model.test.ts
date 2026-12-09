import { describe, expect, it } from "vitest";
import { afterSignIn } from "./after-sign-in";
import {
  cleanCode,
  codeProblem,
  groupedSecret,
  methodHint,
  otherMethods,
  recoveryCodesFile,
} from "./second-step-model";

function signedIn(user: { mustChangePassword: boolean; totpEnrolmentRequired: boolean }) {
  return { user };
}

describe("second step model", () => {
  it("cleans what is typed for each way of answering", () => {
    expect(cleanCode("totp", "04 29-17 9")).toBe("042917");
    expect(cleanCode("sms", "12a34")).toBe("1234");
    expect(cleanCode("recovery_code", "k7qpm 2xwrd")).toBe("K7QPM2XWRD");
    expect(cleanCode("recovery_code", "k7qpm-2xwrd-extra")).toBe("K7QPM-2XWRD");
  });

  it("checks the code before sending it", () => {
    expect(codeProblem("totp", "04291")).toBe("Enter the 6-digit code");
    expect(codeProblem("totp", "042917")).toBeNull();
    expect(codeProblem("recovery_code", "K7QPM")).toMatch(/^Enter a recovery code/);
    expect(codeProblem("recovery_code", "k7qpm-2xwrd")).toBeNull();
  });

  it("offers the other ways and says where the code comes from", () => {
    expect(otherMethods(["totp", "recovery_code", "sms"], "totp")).toEqual([
      "recovery_code",
      "sms",
    ]);
    expect(methodHint("sms", "017••••4567")).toBe("We sent a 6-digit code by SMS to 017••••4567.");
    expect(methodHint("sms", null)).toBe("A 6-digit code goes by SMS to your mobile.");
    expect(methodHint("totp", null)).toMatch(/authenticator app/);
  });

  it("writes the recovery codes file and spaces the secret", () => {
    const file = recoveryCodesFile(["AAAAA-BBBBB", "CCCCC-DDDDD"], "owner", "9 Dec 2026, 9:00 AM");
    expect(file.split("\n")).toEqual([
      "SuperShop recovery codes for owner",
      "Made 9 Dec 2026, 9:00 AM. Each code signs you in once when the authenticator app is not at hand.",
      "Making new codes stops these from working.",
      "",
      "AAAAA-BBBBB",
      "CCCCC-DDDDD",
      "",
    ]);
    expect(groupedSecret("JBSWY3DPEHPK3PXP")).toBe("JBSW Y3DP EHPK 3PXP");
    expect(groupedSecret("JBSWY3")).toBe("JBSW Y3");
  });

  it("sends a fresh sign-in to the password change, then the authenticator setup", () => {
    const next = "/sales?x=1";
    expect(
      afterSignIn(
        signedIn({ mustChangePassword: false, totpEnrolmentRequired: false }),
        next,
        null,
      ),
    ).toBe(next);
    expect(
      afterSignIn(signedIn({ mustChangePassword: true, totpEnrolmentRequired: true }), next, null),
    ).toBe("/change-password?next=%2Fsales%3Fx%3D1");
    expect(
      afterSignIn(signedIn({ mustChangePassword: false, totpEnrolmentRequired: true }), next, null),
    ).toBe("/set-up-authenticator?next=%2Fsales%3Fx%3D1");
  });
});
