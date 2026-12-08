import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { codeErrorText, codeProblem, phoneProblem, resendText } from "./sign-in";
import { cartBadge, firstName } from "./store-header";
import { TRACK_POLL_MS, trackingInterval } from "./model";

describe("customer sign-in", () => {
  it("counts down to a new code", () => {
    expect(resendText(60)).toBe("Send a new code in 1:00");
    expect(resendText(9)).toBe("Send a new code in 0:09");
    expect(resendText(0)).toBeNull();
    expect(resendText(-3)).toBeNull();
  });

  it("checks the number and the code before asking the server", () => {
    expect(phoneProblem("01712-345678")).toBeNull();
    expect(phoneProblem("+880 1712 345678")).toBeNull();
    expect(phoneProblem("029123456")).not.toBeNull();
    expect(phoneProblem("")).not.toBeNull();
    expect(codeProblem("012345")).toBeNull();
    expect(codeProblem(" 012345 ")).toBeNull();
    expect(codeProblem("12345")).toBe("Enter the 6-digit code from the SMS");
    expect(codeProblem("12a456")).not.toBeNull();
  });

  it("explains a failed request in plain words", () => {
    const network = "Too many codes asked from this network. Try again in an hour.";
    expect(codeErrorText(new ApiError(429, "RATE_LIMITED", network, null, null))).toBe(network);
    expect(codeErrorText(new ApiError(429, "RATE_LIMITED", "", null, null))).toBe(
      "Too many codes were asked. Wait a few minutes and try again.",
    );
    expect(codeErrorText(new ApiError(0, "INTERNAL", "offline", null, null))).toMatch(
      /No connection/,
    );
    expect(
      codeErrorText(
        new ApiError(
          401,
          "UNAUTHENTICATED",
          "The code is wrong or has expired. Ask for a new one.",
          null,
          null,
        ),
      ),
    ).toBe("The code is wrong or has expired. Ask for a new one.");
    expect(codeErrorText(new Error("x"))).toBe("Something went wrong. Try again.");
  });
});

describe("store header", () => {
  it("keeps the cart badge one size", () => {
    expect(cartBadge(0)).toBeNull();
    expect(cartBadge(3)).toBe("3");
    expect(cartBadge(9)).toBe("9");
    expect(cartBadge(12)).toBe("9+");
  });

  it("greets by the first name", () => {
    expect(firstName("Rahima Begum")).toBe("Rahima");
    expect(firstName("  Karim ")).toBe("Karim");
  });
});

describe("order tracking", () => {
  it("asks often while the rider is out, slowly before, never once over", () => {
    expect(trackingInterval("out_for_delivery")).toBe(TRACK_POLL_MS);
    expect(trackingInterval("packed")).toBeGreaterThan(TRACK_POLL_MS);
    expect(trackingInterval("delivered")).toBe(false);
    expect(trackingInterval("cancelled")).toBe(false);
  });
});
