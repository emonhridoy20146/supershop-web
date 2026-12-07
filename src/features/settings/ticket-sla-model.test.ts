import { DEFAULT_TICKET_SLA, ticketSlaSchema } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { readSlaTexts, slaTexts, ticketSlaSummary } from "./ticket-sla-model";

describe("ticket SLA setting", () => {
  it("round-trips the default through the typed texts", () => {
    expect(readSlaTexts(slaTexts(DEFAULT_TICKET_SLA))).toEqual(DEFAULT_TICKET_SLA);
  });

  it("turns anything but whole hours into a value the schema rejects", () => {
    const texts = slaTexts(DEFAULT_TICKET_SLA);
    const typed = { ...texts, firstResponse: { ...texts.firstResponse, urgent: "1.5" } };
    expect(ticketSlaSchema.safeParse(readSlaTexts(typed)).success).toBe(false);
    const late = { ...texts, firstResponse: { ...texts.firstResponse, low: "500" } };
    expect(ticketSlaSchema.safeParse(readSlaTexts(late)).success).toBe(false);
  });

  it("reads most urgent first", () => {
    expect(ticketSlaSummary(DEFAULT_TICKET_SLA)).toBe(
      "Urgent 2 h / 24 h · High 8 h / 48 h · Normal 24 h / 72 h · Low 48 h / 168 h",
    );
  });
});
