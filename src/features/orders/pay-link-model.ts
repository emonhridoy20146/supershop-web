import { isBdMobile, type OrderPayLinkSentDto, type PayLinkChannel } from "@supershop/shared";
import { formatDateTime } from "@/lib/format";

/**
 * PAY-12 (D-204): staff send an order's pay link again — by WhatsApp or SMS, to the order's
 * contact or another payer — and may give more time to pay. The server picks the channel that
 * works and moves the pay-by time; these helpers check the form and word the answer.
 */

export const PAY_LINK_CHANNEL_LABELS: Readonly<Record<PayLinkChannel, string>> = {
  whatsapp: "WhatsApp",
  sms: "SMS",
};

/** "branch" leaves the channels to the branch's rule. */
export type ChannelChoice = "branch" | "whatsapp_sms" | "whatsapp" | "sms";

export const CHANNEL_CHOICES: readonly {
  value: ChannelChoice;
  label: string;
  note: string;
}[] = [
  { value: "branch", label: "As the branch sets", note: "The payment link channels rule." },
  { value: "whatsapp_sms", label: "WhatsApp, else SMS", note: "SMS when WhatsApp fails." },
  { value: "whatsapp", label: "WhatsApp only", note: "Nothing goes if WhatsApp fails." },
  { value: "sms", label: "SMS only", note: "Works on any phone." },
];

const CHANNELS_OF: Readonly<Record<ChannelChoice, readonly PayLinkChannel[] | undefined>> = {
  branch: undefined,
  whatsapp_sms: ["whatsapp", "sms"],
  whatsapp: ["whatsapp"],
  sms: ["sms"],
};

const MINUTES_PER_HOUR = 60;
/** More time to pay: none, or these many minutes (the API allows up to a day). */
export const EXTEND_CHOICES: readonly { value: string; label: string }[] = [
  { value: "", label: "Keep the pay-by time" },
  { value: String(MINUTES_PER_HOUR / 2), label: "At least 30 minutes from now" },
  { value: String(MINUTES_PER_HOUR), label: "At least 1 hour from now" },
  { value: String(3 * MINUTES_PER_HOUR), label: "At least 3 hours from now" },
  { value: String(12 * MINUTES_PER_HOUR), label: "At least 12 hours from now" },
  { value: String(24 * MINUTES_PER_HOUR), label: "At least 24 hours from now" },
];

export interface PayLinkForm {
  readonly channels: ChannelChoice;
  /** Another payer's mobile; empty sends to the order's contact. */
  readonly phone: string;
  /** Minutes as text from EXTEND_CHOICES; empty keeps the pay-by time. */
  readonly extendMinutes: string;
}

export const emptyPayLink = (): PayLinkForm => ({
  channels: "branch",
  phone: "",
  extendMinutes: "",
});

export function payLinkProblems(form: PayLinkForm): { phone?: string } {
  const phone = form.phone.trim();
  if (phone !== "" && !isBdMobile(phone))
    return { phone: "Enter a Bangladesh mobile number, e.g. 01712345678" };
  return {};
}

export function payLinkBody(form: PayLinkForm): {
  channels?: PayLinkChannel[];
  phone?: string;
  extendMinutes?: number;
} {
  const channels = CHANNELS_OF[form.channels];
  const phone = form.phone.trim();
  return {
    ...(channels ? { channels: [...channels] } : {}),
    ...(phone ? { phone } : {}),
    ...(form.extendMinutes ? { extendMinutes: Number(form.extendMinutes) } : {}),
  };
}

/** The answer in a sentence: how it went and until when the payer can pay. */
export function payLinkSentText(
  sent: Pick<OrderPayLinkSentDto, "channel" | "to" | "payBy" | "attempts">,
  format: (instant: string) => string = formatDateTime,
): { ok: boolean; text: string } {
  const until = sent.payBy ? ` They can pay until ${format(sent.payBy)}.` : "";
  if (sent.channel)
    return {
      ok: true,
      text: `Pay link sent by ${PAY_LINK_CHANNEL_LABELS[sent.channel]} to ${sent.to}.${until}`,
    };
  const tried = sent.attempts
    .map((attempt) => `${PAY_LINK_CHANNEL_LABELS[attempt.channel]}: ${attempt.status}`)
    .join(", ");
  return {
    ok: false,
    text: `The pay link could not be sent to ${sent.to}${tried ? ` (${tried})` : ""}. Copy the link and send it yourself.${until}`,
  };
}
