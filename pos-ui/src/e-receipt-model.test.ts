import { describe, expect, it } from "vitest";
import { captureText, eReceiptBody, eReceiptOutcome, eReceiptProblem } from "./e-receipt-model";

const EMPTY = { channel: "auto" as const, phone: "", email: "" };

describe("sending the e-receipt", () => {
  it("needs an address unless a customer is on the bill", () => {
    expect(eReceiptProblem(EMPTY, false)).toBe("Enter a mobile number or an e-mail address");
    expect(eReceiptProblem(EMPTY, true)).toBeNull();
    expect(eReceiptProblem({ ...EMPTY, phone: "123" }, true)).toContain("Bangladeshi mobile");
    expect(eReceiptProblem({ ...EMPTY, email: "nobody" }, true)).toContain("e-mail address");
    expect(eReceiptProblem({ ...EMPTY, channel: "email" }, false)).toBe("Enter the e-mail address");
    expect(eReceiptProblem({ ...EMPTY, channel: "whatsapp" }, false)).toBe(
      "Enter the mobile number",
    );
    expect(eReceiptProblem({ ...EMPTY, channel: "sms", phone: "01812 345678" }, false)).toBeNull();
  });

  it("sends only what was typed, and a channel only when chosen", () => {
    expect(eReceiptBody(EMPTY)).toEqual({});
    expect(eReceiptBody({ channel: "whatsapp", phone: "01812 345678", email: " a@b.co " })).toEqual(
      { channels: ["whatsapp"], phone: "01812345678", email: "a@b.co" },
    );
  });

  it("says how it was sent, or what each channel answered", () => {
    expect(eReceiptOutcome({ channel: "whatsapp", attempts: [] })).toEqual({
      sent: true,
      text: "Receipt link sent by WhatsApp",
    });
    expect(
      eReceiptOutcome({
        channel: null,
        attempts: [
          { channel: "whatsapp", status: "no_address" },
          { channel: "sms", status: "skipped" },
        ],
      }).text,
    ).toBe("Not sent (WhatsApp no address, SMS skipped); print a copy instead");
  });

  it("follows the display QR", () => {
    expect(captureText({ status: "open", channel: null, address: null })).toContain("Waiting");
    expect(captureText({ status: "captured", channel: "email", address: "r***@mail.com" })).toBe(
      "The customer chose E-mail to r***@mail.com",
    );
    expect(captureText({ status: "expired", channel: null, address: null })).toContain("expired");
  });
});
