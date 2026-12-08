import { describe, expect, it } from "vitest";
import {
  automationBody,
  automationProblems,
  campaignActions,
  campaignBody,
  campaignProblems,
  emptyAutomationForm,
  emptyCampaignForm,
  placeholderTypos,
  previewOf,
  progressText,
  timingText,
  recipientNote,
} from "./model";

const NOT_HELD = { heldBy: null, notBefore: null } as const;
const ID = "01a26000-0000-7000-8000-000000000001";
const SEGMENT = "01a26000-0000-7000-8000-000000000002";
const PROMO = "01a26000-0000-7000-8000-000000000003";
const STATS = {
  recipients: 0,
  queued: 0,
  sent: 0,
  failed: 0,
  skipped: 0,
  costPaisa: 0,
  couponsRedeemed: 0,
};

describe("campaign form", () => {
  it("asks for the basics first", () => {
    expect(campaignProblems(emptyCampaignForm(), ID)).toEqual({
      name: "Name the campaign",
      segmentId: "Choose who receives it",
      text: "Write the message",
    });
  });

  it("needs {coupon} in the text when a promotion is chosen, and catches typos", () => {
    const form = { ...emptyCampaignForm(), name: "Eid", segmentId: SEGMENT, text: "Hi {name}!" };
    expect(campaignProblems(form, ID)).toEqual({});
    expect(campaignProblems({ ...form, promotionId: PROMO }, ID).text).toContain("{coupon}");
    expect(campaignProblems({ ...form, text: "Hi {nmae}" }, ID).text).toBe(
      "Unknown placeholder: {nmae}",
    );
    expect(placeholderTypos("{name} {cuopon}")).toEqual(["cuopon"]);
  });

  it("sends a subject only for e-mail and SMS fallback only from another channel", () => {
    const form = {
      ...emptyCampaignForm(),
      name: " Eid ",
      segmentId: SEGMENT,
      text: "Hi",
      subject: "Eid offers",
      fallbackToSms: true,
      scheduledAt: "2026-12-20T10:00",
      throttlePerMinute: "60",
    };
    expect(campaignBody(form)).toMatchObject({
      name: "Eid",
      channel: "sms",
      subject: null,
      fallbackToSms: false,
      scheduledAt: "2026-12-20T04:00:00.000Z",
      throttlePerMinute: 60,
      promotionId: null,
      couponValidDays: 14,
    });
    expect(campaignBody({ ...form, channel: "email" })).toMatchObject({
      subject: "Eid offers",
      fallbackToSms: true,
    });
    expect(campaignBody({ ...form, throttlePerMinute: "" }).throttlePerMinute).toBeNull();
  });

  it("previews the text with sample values", () => {
    expect(previewOf("Hi {name}, use {coupon} at {shop}")).toBe(
      "Hi Rahima, use VIP-7KQ2M9XA at SuperShop",
    );
  });

  it("offers the actions each status allows", () => {
    expect(campaignActions("draft")).toEqual(["launch", "cancel"]);
    expect(campaignActions("sending")).toEqual(["pause", "cancel"]);
    expect(campaignActions("paused")).toEqual(["resume", "cancel"]);
    expect(campaignActions("completed")).toEqual([]);
  });

  it("says how far sending got", () => {
    expect(progressText(STATS)).toBe("Nobody yet");
    expect(progressText({ ...STATS, recipients: 1500, sent: 1200 })).toBe("1,200 of 1,500 sent");
  });
});

describe("automation form", () => {
  it("ignores the delay for triggers without one", () => {
    const form = {
      ...emptyAutomationForm(),
      name: "Birthday",
      text: "Happy birthday {name}",
      delay: "",
    };
    expect(automationProblems(form, ID)).toEqual({});
    expect(automationBody(form)).toMatchObject({
      trigger: "birthday",
      delay: 1,
      segmentId: null,
      isActive: false,
    });
  });

  it("checks the delay where it counts", () => {
    const form = {
      ...emptyAutomationForm(),
      name: "Win back",
      trigger: "lapsed" as const,
      text: "We miss you",
      delay: "0",
    };
    expect(automationProblems(form, ID).delay).toBeDefined();
    expect(automationProblems({ ...form, delay: "60" }, ID)).toEqual({});
  });

  it("says when it runs", () => {
    expect(timingText("birthday", 1)).toBe("On the customer's birthday");
    expect(timingText("after_purchase", 3)).toBe("3 days after each purchase");
    expect(timingText("cart_abandoned", 2)).toBe("When an online cart has been left 2 hours");
  });
});

describe("recipients", () => {
  it("explains skipped and failed messages", () => {
    expect(
      recipientNote({ ...NOT_HELD, status: "skipped", skipReason: "no_consent", error: null }),
    ).toBe("No marketing consent on this channel");
    expect(
      recipientNote({ ...NOT_HELD, status: "skipped", skipReason: "do_not_call", error: null }),
    ).toBe("Number on the do-not-call list");
    expect(recipientNote({ ...NOT_HELD, status: "failed", skipReason: null, error: null })).toBe(
      "The provider refused it",
    );
    expect(
      recipientNote({ ...NOT_HELD, status: "failed", skipReason: null, error: "Invalid number" }),
    ).toBe("Invalid number");
    expect(
      recipientNote({ ...NOT_HELD, status: "sent", skipReason: null, error: null }),
    ).toBeNull();
  });

  it("says why a queued message waits (NTF-06)", () => {
    const queued = { status: "queued" as const, skipReason: null, error: null };
    expect(recipientNote({ ...queued, heldBy: "window", notBefore: null })).toBe(
      "Waiting for the send window",
    );
    expect(
      recipientNote({ ...queued, heldBy: "daily_cap", notBefore: "2026-12-09T04:00:00.000Z" }),
    ).toBe("Waiting: one promotional message a day · not before 9 Dec 2026, 10:00 AM");
    expect(recipientNote({ ...queued, ...NOT_HELD })).toBeNull();
  });
});
