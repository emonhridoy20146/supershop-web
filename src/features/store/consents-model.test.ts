import type { ConsentStateDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  minorBlock,
  OPTIONAL_PURPOSES,
  ownChoices,
  ownConsentBody,
  switchText,
} from "./consents-model";

const state = (
  purpose: ConsentStateDto["purpose"],
  channel: ConsentStateDto["channel"],
  allowed: boolean,
): ConsentStateDto => ({ purpose, channel, allowed, recorded: true });

describe("the customer's own consents (CUS-08)", () => {
  it("shows messages per channel and the rest as one switch", () => {
    const choices = ownChoices([
      state("marketing", "sms", true),
      state("loyalty", "sms", true),
      state("loyalty", "email", true),
      state("loyalty", "push", true),
      state("loyalty", "whatsapp", true),
      state("profiling", "sms", true),
    ]);
    expect(choices.map((choice) => choice.purpose)).toEqual([
      "fulfilment",
      "marketing",
      "profiling",
      "loyalty",
    ]);
    const marketing = choices[1];
    expect(marketing?.switches.map((item) => [item.channel, item.on])).toEqual([
      ["sms", true],
      ["email", false],
      ["push", false],
      ["whatsapp", false],
    ]);
    expect(choices[2]?.switches).toEqual([
      { channel: null, label: "Personalised recommendations", on: false },
    ]);
    expect(choices[3]?.switches[0]?.on).toBe(true);
  });

  it("builds the request and the confirmation", () => {
    expect(ownConsentBody("id-1", "marketing", "sms", false)).toEqual({
      id: "id-1",
      purpose: "marketing",
      channel: "sms",
      action: "withdraw",
      source: "online",
    });
    expect(ownConsentBody("id-2", "loyalty", null, true).action).toBe("grant");
    expect(switchText("marketing", { channel: "sms", label: "SMS", on: false }, true)).toBe(
      "Offers and campaigns on SMS: on",
    );
    expect(
      switchText("loyalty", { channel: null, label: "Loyalty programme", on: true }, false),
    ).toBe("Loyalty programme: off");
  });

  it("lets a minor withdraw but not say yes alone", () => {
    expect(minorBlock(true, "marketing", true)).toBe(
      "A parent or guardian must agree to this at the shop",
    );
    expect(minorBlock(true, "marketing", false)).toBeNull();
    expect(minorBlock(true, "fulfilment", true)).toBeNull();
    expect(minorBlock(false, "loyalty", true)).toBeNull();
    expect(OPTIONAL_PURPOSES).toEqual(["marketing", "profiling", "loyalty"]);
  });
});
