import { describe, expect, it } from "vitest";
import { receiptSmsOutcome, receiptSmsProblem } from "./dialogs/sms-receipt-dialog";

describe("receipt by SMS at the counter", () => {
  it("needs a Bangladeshi mobile number", () => {
    expect(receiptSmsProblem(" ")).toBe("Enter the customer's mobile number");
    expect(receiptSmsProblem("01812 345678")).toBeNull();
    expect(receiptSmsProblem("12345")).toMatch(/Bangladeshi mobile/);
  });

  it("tells the cashier whether it was sent", () => {
    expect(receiptSmsOutcome("sent")).toEqual({ sent: true, text: "Receipt link sent by SMS" });
    expect(receiptSmsOutcome("sent", "whatsapp")).toEqual({
      sent: true,
      text: "Receipt link sent by WhatsApp",
    });
    expect(receiptSmsOutcome("skipped").sent).toBe(false);
    expect(receiptSmsOutcome("failed").text).toMatch(/print a copy/);
    expect(receiptSmsOutcome(undefined).sent).toBe(false);
  });
});
