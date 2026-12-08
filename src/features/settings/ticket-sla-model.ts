import { TICKET_PRIORITIES, TICKET_PRIORITY_LABELS, type TicketSla } from "@supershop/shared";

/** SVC-02 setting `sales.ticketSlaHours`: hours to the first reply and to resolution per priority. */

export const SLA_CLOCKS = ["firstResponse", "resolution"] as const;
export type SlaClockKey = (typeof SLA_CLOCKS)[number];
export const SLA_CLOCK_LABELS: Readonly<Record<SlaClockKey, string>> = {
  firstResponse: "First reply within (hours)",
  resolution: "Resolved within (hours)",
};

/** Most urgent first, as the desk reads them. */
export const PRIORITIES_SHOWN = [...TICKET_PRIORITIES].reverse();

export type SlaTexts = Record<SlaClockKey, Record<string, string>>;

export function slaTexts(sla: TicketSla): SlaTexts {
  const texts = (clock: SlaClockKey) =>
    Object.fromEntries(
      TICKET_PRIORITIES.map((priority) => [priority, String(sla[clock][priority])]),
    );
  return { firstResponse: texts("firstResponse"), resolution: texts("resolution") };
}

/** A typed whole number of hours, else NaN (the setting's schema then rejects it). */
const hours = (text: string | undefined): number => {
  const trimmed = (text ?? "").trim();
  return trimmed !== "" && [...trimmed].every((char) => char >= "0" && char <= "9")
    ? Number(trimmed)
    : Number.NaN;
};

export function readSlaTexts(texts: SlaTexts): TicketSla {
  const read = (clock: SlaClockKey) => ({
    low: hours(texts[clock].low),
    normal: hours(texts[clock].normal),
    high: hours(texts[clock].high),
    urgent: hours(texts[clock].urgent),
  });
  return { firstResponse: read("firstResponse"), resolution: read("resolution") };
}

/** "Urgent 2 h / 24 h · High 8 h / 48 h · …" — first reply / resolution. */
export function ticketSlaSummary(sla: TicketSla): string {
  return PRIORITIES_SHOWN.map(
    (priority) =>
      `${TICKET_PRIORITY_LABELS[priority]} ${sla.firstResponse[priority]} h / ${sla.resolution[priority]} h`,
  ).join(" · ");
}

export const TICKET_SLA_ERROR =
  "Whole hours from 1 to 720; the first reply cannot be due after the resolution";
