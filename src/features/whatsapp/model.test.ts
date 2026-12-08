import type { WhatsappConversationDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  chosenLines,
  conversationTitle,
  deliveryText,
  lastMessageText,
  locationUrl,
  orderFormPath,
  pickProblems,
  picksFrom,
  prefillLines,
  replyProblem,
  replyWindowText,
} from "./model";

const NOW = new Date("2026-12-08T10:00:00.000Z");
const TWO_KG = 2000;
const ONE = 1000;
const THREE = 3000;
const LAT_E6 = 24848100;
const LNG_E6 = -89371205;
const TOO_LONG = 4097;

const window = (
  replyWindowEndsAt: string | null,
  replyWindowOpen: boolean,
): Pick<WhatsappConversationDto, "replyWindowEndsAt" | "replyWindowOpen"> => ({
  replyWindowEndsAt,
  replyWindowOpen,
});

describe("the queue", () => {
  it("names the conversation by customer, else WhatsApp name, else number", () => {
    const base = { phone: "01712345678", profileName: null, customer: null };
    expect(conversationTitle(base)).toBe("01712345678");
    expect(conversationTitle({ ...base, profileName: "Rahim" })).toBe("Rahim (01712345678)");
    expect(
      conversationTitle({ ...base, profileName: "R", customer: { id: "c", name: "Rahim Uddin" } }),
    ).toBe("Rahim Uddin (01712345678)");
  });

  it("previews the newest message, media by its kind", () => {
    expect(lastMessageText({ lastMessage: null })).toBe("No messages yet");
    expect(
      lastMessageText({ lastMessage: { direction: "in", type: "text", text: " 2 kg rice " } }),
    ).toBe("2 kg rice");
    expect(lastMessageText({ lastMessage: { direction: "in", type: "audio", text: null } })).toBe(
      "Voice note",
    );
    expect(lastMessageText({ lastMessage: { direction: "out", type: "text", text: "OK" } })).toBe(
      "You: OK",
    );
  });
});

describe("the reply window", () => {
  it("counts down, and says why it is closed", () => {
    expect(replyWindowText(window(null, false), NOW)).toBe("The customer has not written yet");
    expect(replyWindowText(window("2026-12-08T15:20:30.000Z", true), NOW)).toBe(
      "5 h 20 min left to reply",
    );
    expect(replyWindowText(window("2026-12-08T10:45:00.000Z", true), NOW)).toBe(
      "45 min left to reply",
    );
    expect(replyWindowText(window("2026-12-08T09:00:00.000Z", false), NOW)).toBe(
      "Over 24 hours since their last message",
    );
  });

  it("needs some text, within WhatsApp's limit", () => {
    expect(replyProblem("  ")).toBe("Type a reply");
    expect(replyProblem("x".repeat(TOO_LONG))).toBe("At most 4096 characters");
    expect(replyProblem("Your order is on its way")).toBeUndefined();
  });
});

describe("messages", () => {
  it("links a shared location without floating point", () => {
    expect(locationUrl({ latE6: LAT_E6, lngE6: LNG_E6 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=24.848100,-89.371205",
    );
  });

  it("says how an outbound message went", () => {
    expect(deliveryText({ status: "read", error: null })).toBe("Read");
    expect(deliveryText({ status: "failed", error: "Number not on WhatsApp" })).toBe(
      "Not delivered: Number not on WhatsApp",
    );
    expect(deliveryText({ status: null, error: null })).toBeNull();
  });
});

describe("the order from the messages", () => {
  const suggestion = {
    lines: [
      {
        text: "rice 2 kg",
        qtyMilli: TWO_KG,
        matches: [{ variantId: "v1", sku: "R1", name: "Rice", pricePaisa: 9000 }],
      },
      { text: "soap", qtyMilli: null, matches: [] },
    ],
  };
  const skus: Record<string, string> = { v1: "R1", v2: "S~2" };
  const skuOf = (variantId: string) => skus[variantId];

  it("starts from the first match and the quantity read", () => {
    expect(picksFrom(suggestion)).toEqual([
      { text: "rice 2 kg", variantId: "v1", qty: "2" },
      { text: "soap", variantId: "", qty: "1" },
    ]);
  });

  it("checks quantities of the chosen lines only", () => {
    expect(
      pickProblems([
        { text: "a", variantId: "v1", qty: "0" },
        { text: "b", variantId: "", qty: "x" },
        { text: "c", variantId: "v2", qty: "1.5" },
      ]),
    ).toEqual({ 0: "Enter a quantity" });
  });

  it("adds up a product chosen twice and leaves out the rest", () => {
    expect(
      chosenLines(
        [
          { text: "a", variantId: "v1", qty: "2" },
          { text: "b", variantId: "v1", qty: "1" },
          { text: "c", variantId: "", qty: "1" },
          { text: "d", variantId: "v2", qty: "bad" },
        ],
        skuOf,
      ),
    ).toEqual([{ variantId: "v1", qtyMilli: THREE, sku: "R1" }]);
  });

  it("carries the lines to the order form and back", () => {
    const lines = [
      { variantId: "v1", qtyMilli: TWO_KG, sku: "R1" },
      { variantId: "v2", qtyMilli: ONE, sku: "S~2" },
    ];
    const path = orderFormPath("c1", lines);
    expect(path.startsWith("/online-orders/new?conversation=c1&line=")).toBe(true);
    const query = new URLSearchParams(path.split("?")[1]);
    expect(prefillLines(query.getAll("line"))).toEqual(lines);
    expect(prefillLines(["v1~0~R1", "~1000~R1", "v1~1000~", "v1~x~R1"])).toEqual([]);
  });
});
