import { E_RECEIPT_CHANNELS } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { channelRows, moveChannel, toggleChannel } from "./channel-order";

describe("e-receipt channel order", () => {
  it("lists the used channels in order, then the rest", () => {
    expect(channelRows(["sms", "whatsapp"], E_RECEIPT_CHANNELS)).toEqual([
      { channel: "sms", used: true },
      { channel: "whatsapp", used: true },
      { channel: "email", used: false },
    ]);
  });

  it("turns channels on at the end and off, keeping at least one", () => {
    expect(toggleChannel(["sms"], "email", true)).toEqual(["sms", "email"]);
    expect(toggleChannel(["sms", "email"], "sms", false)).toEqual(["email"]);
    expect(toggleChannel(["sms"], "sms", false)).toEqual(["sms"]);
  });

  it("moves a channel earlier or later within bounds", () => {
    expect(moveChannel(["whatsapp", "email", "sms"], "sms", -1)).toEqual([
      "whatsapp",
      "sms",
      "email",
    ]);
    expect(moveChannel(["whatsapp", "email"], "whatsapp", -1)).toEqual(["whatsapp", "email"]);
  });
});
