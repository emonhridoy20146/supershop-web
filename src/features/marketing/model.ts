/**
 * Pure helpers of the marketing screens (task 7.6, MKT-03, MKT-04, D-168): campaign and
 * automation forms checked like the API, the message preview, and which actions a status allows.
 */
import {
  AUTOMATION_TIMING,
  CAMPAIGN_MESSAGE_HOLD_LABELS,
  CAMPAIGN_SKIP_REASON_LABELS,
  createAutomationBodySchema,
  createCampaignBodySchema,
  renderCampaignText,
  unknownPlaceholders,
  type AutomationDto,
  type AutomationTrigger,
  type CampaignAction,
  type CampaignDto,
  type CampaignMessageDto,
  type CampaignMessageStatus,
  type CampaignPlaceholder,
  type CampaignStatus,
  type MessageChannel,
} from "@supershop/shared";
import { dhakaInstant, dhakaLocal } from "@/features/workflow/model";
import { formatDateTime } from "@/lib/format";

export type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export const CAMPAIGN_STATUS_TONES: Readonly<Record<CampaignStatus, Tone>> = {
  draft: "neutral",
  scheduled: "info",
  sending: "info",
  active: "success",
  paused: "warning",
  completed: "success",
  cancelled: "neutral",
};

/** Example values so the composer shows the message as a customer reads it. */
export const SAMPLE_VALUES: Readonly<Record<CampaignPlaceholder, string>> = {
  name: "Rahima",
  shop: "SuperShop",
  coupon: "VIP-7KQ2M9XA",
  points: "1,250",
  tier: "Gold",
  feedback: "https://shop.example/f/AbC123",
};

export const PLACEHOLDER_HINTS: Readonly<Record<CampaignPlaceholder, string>> = {
  name: "first name",
  shop: "shop name",
  coupon: "personal coupon code",
  points: "points balance",
  tier: "membership tier",
  feedback: "feedback link",
};

export const previewOf = (text: string): string => renderCampaignText(text, SAMPLE_VALUES);

/** "{cuopon}" typed by mistake, as the API would reject it. */
export const placeholderTypos = (text: string): string[] => unknownPlaceholders(text);

// Shared message part ------------------------------------------------------------------------------

export interface MessageForm {
  readonly channel: MessageChannel;
  readonly fallbackToSms: boolean;
  readonly subject: string;
  readonly text: string;
  readonly promotionId: string;
  readonly couponValidDays: string;
}

export const emptyMessageForm = (): MessageForm => ({
  channel: "sms",
  fallbackToSms: false,
  subject: "",
  text: "",
  promotionId: "",
  couponValidDays: "14",
});

type HasMessage = Pick<
  CampaignDto,
  "channel" | "fallbackToSms" | "subject" | "text" | "promotion" | "couponValidDays"
>;

const messageFormOf = (source: HasMessage): MessageForm => ({
  channel: source.channel,
  fallbackToSms: source.fallbackToSms,
  subject: source.subject ?? "",
  text: source.text,
  promotionId: source.promotion?.id ?? "",
  couponValidDays: String(source.couponValidDays),
});

const intOr = (text: string, fallback: number): number => {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(value) ? value : fallback;
};

function messageBody(form: MessageForm) {
  return {
    channel: form.channel,
    // Only another channel falls back to SMS.
    fallbackToSms: form.channel !== "sms" && form.fallbackToSms,
    subject: form.channel === "email" ? form.subject.trim() || null : null,
    text: form.text.trim(),
    promotionId: form.promotionId || null,
    couponValidDays: intOr(form.couponValidDays, 0),
  };
}

/** Maps zod issues to form fields; the first message per field. */
function problemsOf<K extends string>(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
  fields: Readonly<Record<string, K>>,
): Partial<Record<K, string>> {
  return issues.reduce<Partial<Record<K, string>>>((problems, issue) => {
    const field = fields[String(issue.path[0])];
    return field && !problems[field] ? { ...problems, [field]: issue.message } : problems;
  }, {});
}

const MESSAGE_FIELDS = {
  channel: "channel",
  subject: "subject",
  text: "text",
  promotionId: "promotionId",
  couponValidDays: "couponValidDays",
} as const;

// Campaigns ----------------------------------------------------------------------------------------

export interface CampaignForm extends MessageForm {
  readonly name: string;
  readonly segmentId: string;
  /** `YYYY-MM-DDTHH:mm` Dhaka time; blank = when launched. */
  readonly scheduledAt: string;
  /** Blank = the shop's default pace. */
  readonly throttlePerMinute: string;
}

export const emptyCampaignForm = (): CampaignForm => ({
  ...emptyMessageForm(),
  name: "",
  segmentId: "",
  scheduledAt: "",
  throttlePerMinute: "",
});

export const campaignFormOf = (campaign: CampaignDto): CampaignForm => ({
  ...messageFormOf(campaign),
  name: campaign.name,
  segmentId: campaign.segment.id,
  scheduledAt: campaign.scheduledAt ? dhakaLocal(campaign.scheduledAt) : "",
  throttlePerMinute: campaign.throttlePerMinute === null ? "" : String(campaign.throttlePerMinute),
});

export function campaignBody(form: CampaignForm) {
  return {
    name: form.name.trim(),
    segmentId: form.segmentId,
    ...messageBody(form),
    scheduledAt: form.scheduledAt ? dhakaInstant(form.scheduledAt) : null,
    throttlePerMinute: form.throttlePerMinute.trim() ? intOr(form.throttlePerMinute, 0) : null,
  };
}

export type CampaignProblems = Partial<Record<keyof CampaignForm, string>>;

export function campaignProblems(form: CampaignForm, id: string): CampaignProblems {
  const early: CampaignProblems = {
    ...(form.name.trim() ? {} : { name: "Name the campaign" }),
    ...(form.segmentId ? {} : { segmentId: "Choose who receives it" }),
    ...(form.text.trim() ? {} : { text: "Write the message" }),
  };
  if (Object.keys(early).length > 0) return early;
  const parsed = createCampaignBodySchema.safeParse({ id, ...campaignBody(form) });
  if (parsed.success) return {};
  return problemsOf(parsed.error.issues, {
    ...MESSAGE_FIELDS,
    name: "name",
    segmentId: "segmentId",
    scheduledAt: "scheduledAt",
    throttlePerMinute: "throttlePerMinute",
  } as const);
}

/** What a status lets staff do next, in the order the buttons show. */
export function campaignActions(status: CampaignStatus): CampaignAction[] {
  switch (status) {
    case "draft":
      return ["launch", "cancel"];
    case "scheduled":
      return ["cancel"];
    case "sending":
    case "active":
      return ["pause", "cancel"];
    case "paused":
      return ["resume", "cancel"];
    case "completed":
    case "cancelled":
      return [];
  }
}

export const CAMPAIGN_ACTION_LABELS: Readonly<Record<CampaignAction, string>> = {
  launch: "Launch",
  pause: "Pause",
  resume: "Resume",
  cancel: "Cancel campaign",
};

/** Sent, failed and skipped against everyone it was for, e.g. "120 of 150 sent". */
export function progressText(stats: CampaignDto["stats"]): string {
  if (stats.recipients === 0) return "Nobody yet";
  return `${stats.sent.toLocaleString("en-US")} of ${stats.recipients.toLocaleString("en-US")} sent`;
}

// Recipients -------------------------------------------------------------------------------------

export const RECIPIENT_STATUS_LABELS: Readonly<Record<CampaignMessageStatus, string>> = {
  queued: "Waiting",
  sent: "Sent",
  failed: "Failed",
  skipped: "Skipped",
};

export const RECIPIENT_STATUS_TONES: Readonly<Record<CampaignMessageStatus, Tone>> = {
  queued: "info",
  sent: "success",
  failed: "destructive",
  skipped: "neutral",
};

/** Why a message was skipped or failed, for the recipients list. */
export function recipientNote(
  message: Pick<CampaignMessageDto, "status" | "skipReason" | "error" | "heldBy" | "notBefore">,
): string | null {
  if (message.status === "queued" && message.heldBy) {
    const label = CAMPAIGN_MESSAGE_HOLD_LABELS[message.heldBy];
    return message.notBefore ? `${label} · not before ${formatDateTime(message.notBefore)}` : label;
  }
  if (message.status === "skipped" && message.skipReason)
    return CAMPAIGN_SKIP_REASON_LABELS[message.skipReason];
  if (message.status === "failed") return message.error ?? "The provider refused it";
  return null;
}

// Automations --------------------------------------------------------------------------------------

export interface AutomationForm extends MessageForm {
  readonly name: string;
  readonly trigger: AutomationTrigger;
  readonly delay: string;
  readonly segmentId: string;
  readonly isActive: boolean;
}

export const emptyAutomationForm = (): AutomationForm => ({
  ...emptyMessageForm(),
  name: "",
  trigger: "birthday",
  delay: "1",
  segmentId: "",
  isActive: false,
});

export const automationFormOf = (automation: AutomationDto): AutomationForm => ({
  ...messageFormOf(automation),
  name: automation.name,
  trigger: automation.trigger,
  delay: String(automation.delay),
  segmentId: automation.segment?.id ?? "",
  isActive: automation.isActive,
});

export function automationBody(form: AutomationForm) {
  const usesDelay = AUTOMATION_TIMING[form.trigger].unit !== null;
  return {
    name: form.name.trim(),
    trigger: form.trigger,
    delay: usesDelay ? intOr(form.delay, 0) : 1,
    segmentId: form.segmentId || null,
    ...messageBody(form),
    isActive: form.isActive,
  };
}

export type AutomationProblems = Partial<Record<keyof AutomationForm, string>>;

export function automationProblems(form: AutomationForm, id: string): AutomationProblems {
  const early: AutomationProblems = {
    ...(form.name.trim() ? {} : { name: "Name the automation" }),
    ...(form.text.trim() ? {} : { text: "Write the message" }),
  };
  if (Object.keys(early).length > 0) return early;
  const parsed = createAutomationBodySchema.safeParse({ id, ...automationBody(form) });
  if (parsed.success) return {};
  return problemsOf(parsed.error.issues, {
    ...MESSAGE_FIELDS,
    name: "name",
    delay: "delay",
    segmentId: "segmentId",
  } as const);
}

/** "On the customer's birthday", "3 days after each purchase". */
export function timingText(trigger: AutomationTrigger, delay: number): string {
  const timing = AUTOMATION_TIMING[trigger];
  if (timing.unit === null) return timing.hint;
  return timing.hint.replace("This many", `${delay}`).replace("this many", `${delay}`);
}
