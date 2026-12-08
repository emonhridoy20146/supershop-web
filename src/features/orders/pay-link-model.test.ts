import { describe, expect, it } from "vitest";
import { emptyPayLink, payLinkBody, payLinkProblems, payLinkSentText } from "./pay-link-model";

const at = (instant: string) => `at ${instant}`;
const PAY_BY = "2026-12-08T12:00:00.000Z";

describe("the pay link form", () => {
  it("sends nothing extra by default: the branch's channels, the order's number", () => {
    expect(payLinkProblems(emptyPayLink())).toEqual({});
    expect(payLinkBody(emptyPayLink())).toEqual({});
  });
  it("checks another payer's number", () => {
    expect(payLinkProblems({ ...emptyPayLink(), phone: "12345" }).phone).toBe(
      "Enter a Bangladesh mobile number, e.g. 01712345678",
    );
    expect(payLinkProblems({ ...emptyPayLink(), phone: "01712345678" })).toEqual({});
  });
  it("names the channels, the payer and the extra time when chosen", () => {
    expect(
      payLinkBody({ channels: "whatsapp_sms", phone: " 01712345678 ", extendMinutes: "180" }),
    ).toEqual({ channels: ["whatsapp", "sms"], phone: "01712345678", extendMinutes: 180 });
    expect(payLinkBody({ ...emptyPayLink(), channels: "sms" })).toEqual({ channels: ["sms"] });
  });
});

describe("payLinkSentText", () => {
  it("says which channel sent it and until when", () => {
    expect(
      payLinkSentText({ channel: "sms", to: "017•••678", payBy: PAY_BY, attempts: [] }, at),
    ).toEqual({
      ok: true,
      text: `Pay link sent by SMS to 017•••678. They can pay until at ${PAY_BY}.`,
    });
  });
  it("lists what was tried when nothing sent", () => {
    expect(
      payLinkSentText(
        {
          channel: null,
          to: "017•••678",
          payBy: null,
          attempts: [
            { channel: "whatsapp", status: "skipped" },
            { channel: "sms", status: "failed" },
          ],
        },
        at,
      ),
    ).toEqual({
      ok: false,
      text: "The pay link could not be sent to 017•••678 (WhatsApp: skipped, SMS: failed). Copy the link and send it yourself.",
    });
  });
});
