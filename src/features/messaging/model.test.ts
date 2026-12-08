import { describe, expect, it } from "vitest";
import {
  consentBody,
  consentCellText,
  consentEventText,
  consentProblems,
  consentRows,
  emptyConsentForm,
  EVERY_CHANNEL,
  placeholdersText,
  progressOf,
  providerText,
  testProblems,
  whatsappProblems,
} from "./model";

const CUSTOMER = "0193a000-0000-7000-8000-000000000001";
const RECORD = "0193a000-0000-7000-8000-000000000002";
const USER = "0193a000-0000-7000-8000-000000000003";
const SENT_AT = "2026-12-07T04:00:00.000Z";
const DELIVERED_AT = "2026-12-07T04:01:00.000Z";
const iso = (value: string) => value;

describe("message progress", () => {
  it("names the furthest step reached", () => {
    expect(
      progressOf({ status: "delivered", sentAt: SENT_AT, deliveredAt: DELIVERED_AT }, iso),
    ).toBe(`Delivered ${DELIVERED_AT}`);
    expect(progressOf({ status: "sent", sentAt: SENT_AT, deliveredAt: null }, iso)).toBe(
      `Sent ${SENT_AT}`,
    );
    expect(progressOf({ status: "skipped", sentAt: null, deliveredAt: null }, iso)).toBeNull();
  });
});

describe("consent grid", () => {
  it("lists every purpose and channel, missing pairs as not allowed", () => {
    const rows = consentRows([
      { purpose: "marketing", channel: "sms", allowed: true, recorded: true },
      { purpose: "fulfilment", channel: "email", allowed: true, recorded: false },
    ]);
    expect(rows.map((row) => row.purpose)).toEqual([
      "fulfilment",
      "marketing",
      "profiling",
      "loyalty",
    ]);
    const marketing = rows[1]?.cells ?? [];
    expect(marketing.map((cell) => cell.channel)).toEqual(["sms", "email", "push", "whatsapp"]);
    expect(marketing[0]).toEqual({ channel: "sms", allowed: true, recorded: true });
    expect(marketing[1]).toEqual({ channel: "email", allowed: false, recorded: false });
  });

  it("says when the default applies", () => {
    expect(consentCellText({ allowed: true, recorded: true })).toBe("Allowed");
    expect(consentCellText({ allowed: false, recorded: false })).toBe("Not allowed (default)");
  });

  it("describes a history event", () => {
    expect(consentEventText({ action: "grant", purpose: "marketing", channel: "sms" })).toBe(
      "Gave consent to offers and campaigns on SMS",
    );
    expect(consentEventText({ action: "withdraw", purpose: "loyalty", channel: null })).toBe(
      "Withdrew consent to loyalty programme on every channel",
    );
  });
});

describe("consent form", () => {
  it("needs a source", () => {
    expect(consentProblems(emptyConsentForm())).toEqual({
      source: "Say how the customer told you",
    });
    expect(consentProblems({ ...emptyConsentForm(), source: "counter" })).toEqual({});
  });

  it("sends every channel as null and blanks as null", () => {
    const body = consentBody(
      { ...emptyConsentForm("marketing", "withdraw"), source: "paper_form", note: "  " },
      CUSTOMER,
      RECORD,
    );
    expect(body).toEqual({
      id: RECORD,
      customerId: CUSTOMER,
      purpose: "marketing",
      channel: null,
      action: "withdraw",
      source: "paper_form",
      noticeVersion: null,
      note: null,
      guardian: null,
    });
    const one = consentBody(
      { ...emptyConsentForm(), channel: "whatsapp", source: "counter", noticeVersion: " v3 " },
      CUSTOMER,
      RECORD,
    );
    expect(one.channel).toBe("whatsapp");
    expect(one.noticeVersion).toBe("v3");
    const guardian = { name: "Rahima Begum", phone: "01712345678", relationship: "mother" } as const;
    expect(consentBody(emptyConsentForm("loyalty"), CUSTOMER, RECORD, guardian).guardian).toBe(
      guardian,
    );
    expect(EVERY_CHANNEL).toBe("all");
  });
});

describe("channel test", () => {
  it("asks for the address each channel needs", () => {
    expect(testProblems({ channel: "sms", to: "", text: "Hello" }).to).toBe(
      "Enter the mobile number",
    );
    expect(testProblems({ channel: "email", to: "owner", text: "Hello" }).to).toBe(
      "Enter an e-mail address",
    );
    expect(testProblems({ channel: "push", to: "someone", text: "Hello" }).to).toBe(
      "Choose a user",
    );
    expect(testProblems({ channel: "push", to: USER, text: "Hello" })).toEqual({});
    expect(testProblems({ channel: "email", to: "a@b.co", text: " " }).text).toBe(
      "Write a short text",
    );
  });
});

describe("WhatsApp templates", () => {
  it("checks Meta's name and language format", () => {
    expect(whatsappProblems({ name: "order_update", language: "en_US", isActive: true })).toEqual(
      {},
    );
    const problems = whatsappProblems({
      name: "Order Update",
      language: "english",
      isActive: true,
    });
    expect(problems.name).toContain("a-z, 0-9");
    expect(problems.language).toContain("en_US");
  });

  it("names the provider and its fallback", () => {
    expect(providerText({ configured: true, provider: "ssl", fallbackProvider: "bulk" })).toBe(
      "Provider: ssl, then bulk",
    );
    expect(providerText({ configured: false, provider: "none", fallbackProvider: null })).toBe(
      "No provider set",
    );
  });

  it("explains the parameter order", () => {
    expect(placeholdersText(["name", "order"])).toBe("{{1}} = name, {{2}} = order");
    expect(placeholdersText([])).toBe("No parameters");
  });
});
