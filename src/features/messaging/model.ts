/**
 * Pure helpers of the messaging screens (task 7.5, INT-04, CUS-07, D-166): the unified message
 * log, consent per purpose and channel, the channel test and WhatsApp template mapping.
 */
import {
  CONSENT_PURPOSE_LABELS,
  CONSENT_PURPOSES,
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_CHANNELS,
  testMessageBodySchema,
  whatsappTemplateBodySchema,
  type ConsentAction,
  type ConsentEventDto,
  type ConsentPurpose,
  type ConsentSource,
  type ConsentStateDto,
  type Guardian,
  type MessageChannel,
  type MessageLogDto,
  type MessagingChannelDto,
  type MessageStatus,
  type RecordConsentBody,
} from "@supershop/shared";

export type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export const MESSAGE_STATUS_LABELS: Readonly<Record<MessageStatus, string>> = {
  queued: "Queued",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Failed",
  skipped: "Skipped",
};

export const MESSAGE_STATUS_TONES: Readonly<Record<MessageStatus, Tone>> = {
  queued: "info",
  sent: "neutral",
  delivered: "success",
  read: "success",
  failed: "destructive",
  skipped: "warning",
};

/** "Delivered 7 Dec, 10:05" — the furthest the message got, with when. */
export function progressOf(
  message: Pick<MessageLogDto, "status" | "sentAt" | "deliveredAt">,
  formatTime: (iso: string) => string,
): string | null {
  if (message.deliveredAt) return `Delivered ${formatTime(message.deliveredAt)}`;
  if (message.sentAt) return `Sent ${formatTime(message.sentAt)}`;
  return null;
}

// Consent ------------------------------------------------------------------------------------------

export interface ConsentCell {
  readonly channel: MessageChannel;
  readonly allowed: boolean;
  readonly recorded: boolean;
}

export interface ConsentRow {
  readonly purpose: ConsentPurpose;
  readonly label: string;
  readonly cells: readonly ConsentCell[];
}

/** The purpose × channel grid in a fixed order; a pair the API left out reads as not allowed. */
export function consentRows(states: readonly ConsentStateDto[]): ConsentRow[] {
  return CONSENT_PURPOSES.map((purpose) => ({
    purpose,
    label: CONSENT_PURPOSE_LABELS[purpose],
    cells: MESSAGE_CHANNELS.map((channel) => {
      const state = states.find((entry) => entry.purpose === purpose && entry.channel === channel);
      return { channel, allowed: state?.allowed ?? false, recorded: state?.recorded ?? false };
    }),
  }));
}

/** "Allowed", "Not allowed", with "(default)" when no record applies. */
export function consentCellText(cell: Pick<ConsentCell, "allowed" | "recorded">): string {
  const base = cell.allowed ? "Allowed" : "Not allowed";
  return cell.recorded ? base : `${base} (default)`;
}

/** "Gave consent to offers and campaigns on SMS", "Withdrew … on every channel". */
export function consentEventText(
  event: Pick<ConsentEventDto, "action" | "purpose" | "channel">,
): string {
  const verb = event.action === "grant" ? "Gave consent to" : "Withdrew consent to";
  const where = event.channel ? `on ${MESSAGE_CHANNEL_LABELS[event.channel]}` : "on every channel";
  return `${verb} ${CONSENT_PURPOSE_LABELS[event.purpose].toLowerCase()} ${where}`;
}

/** The "every channel" choice of the consent form's channel select. */
export const EVERY_CHANNEL = "all";

export interface ConsentForm {
  readonly purpose: ConsentPurpose;
  readonly channel: MessageChannel | typeof EVERY_CHANNEL;
  readonly action: ConsentAction;
  readonly source: ConsentSource | "";
  readonly noticeVersion: string;
  readonly note: string;
}

export const emptyConsentForm = (
  purpose: ConsentPurpose = "marketing",
  action: ConsentAction = "grant",
): ConsentForm => ({
  purpose,
  channel: EVERY_CHANNEL,
  action,
  source: "",
  noticeVersion: "",
  note: "",
});

export function consentProblems(form: ConsentForm): Partial<Record<keyof ConsentForm, string>> {
  return form.source ? {} : { source: "Say how the customer told you" };
}

const textOrNull = (value: string): string | null => value.trim() || null;

export function consentBody(
  form: ConsentForm,
  customerId: string,
  id: string,
  guardian: Guardian | null = null,
): RecordConsentBody {
  return {
    id,
    customerId,
    purpose: form.purpose,
    channel: form.channel === EVERY_CHANNEL ? null : form.channel,
    action: form.action,
    source: form.source || "staff",
    noticeVersion: textOrNull(form.noticeVersion),
    note: textOrNull(form.note),
    guardian,
  };
}

// Channel test -------------------------------------------------------------------------------------

export interface TestForm {
  readonly channel: MessageChannel;
  readonly to: string;
  readonly text: string;
}

/** What "To" asks for on each channel. */
export const TEST_TO_LABELS: Readonly<Record<MessageChannel, string>> = {
  sms: "Mobile number",
  whatsapp: "WhatsApp number",
  email: "E-mail address",
  push: "Staff member",
};

/** The API's own rules, so the form says the same thing before sending. */
export function testProblems(form: TestForm): Partial<Record<keyof TestForm, string>> {
  const parsed = testMessageBodySchema.safeParse(form);
  if (parsed.success) return {};
  const problems: Partial<Record<keyof TestForm, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if ((key === "to" || key === "text" || key === "channel") && !problems[key]) {
      problems[key] =
        key === "text" && form.text.trim() === "" ? "Write a short text" : issue.message;
    }
  }
  if (!form.to.trim()) problems.to = `Enter the ${TEST_TO_LABELS[form.channel].toLowerCase()}`;
  return problems;
}

/** "Provider: ssl_wireless, then bulksmsbd" or "No provider set". */
export function providerText(
  channel: Pick<MessagingChannelDto, "configured" | "provider" | "fallbackProvider">,
): string {
  if (!channel.configured) return "No provider set";
  const fallback = channel.fallbackProvider ? `, then ${channel.fallbackProvider}` : "";
  return `Provider: ${channel.provider}${fallback}`;
}

// WhatsApp templates -------------------------------------------------------------------------------

export interface WhatsappForm {
  readonly name: string;
  readonly language: string;
  readonly isActive: boolean;
}

export function whatsappProblems(form: WhatsappForm): Partial<Record<keyof WhatsappForm, string>> {
  const parsed = whatsappTemplateBodySchema.safeParse(form);
  if (parsed.success) return {};
  const problems: Partial<Record<keyof WhatsappForm, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if ((key === "name" || key === "language") && !problems[key]) problems[key] = issue.message;
  }
  return problems;
}

/** "{{1}} = name, {{2}} = order": how Meta's body parameters map to ours. */
export function placeholdersText(placeholders: readonly string[]): string {
  if (placeholders.length === 0) return "No parameters";
  return placeholders.map((name, index) => `{{${index + 1}}} = ${name}`).join(", ");
}
