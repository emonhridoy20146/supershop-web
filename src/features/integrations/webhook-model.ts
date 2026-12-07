import {
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_EVENTS,
  type Permission,
  type WebhookDeliveryDto,
  type WebhookDeliveryStatus,
  type WebhookDto,
  type WebhookEvent,
} from "@supershop/shared";
import type { Tone } from "./api-key-model";

/**
 * INT-05 (D-183): outbound webhooks — the endpoint form's checks, the create body and the PATCH of
 * only what changed, the event picker grouped by subject, and how a delivery went.
 */

export const DELIVERY_STATUS_LABELS: Readonly<Record<WebhookDeliveryStatus, string>> = {
  pending: "Queued",
  delivered: "Delivered",
  failed: "Failed, will retry",
  gave_up: "Gave up",
};

export const DELIVERY_STATUS_TONES: Readonly<Record<WebhookDeliveryStatus, Tone>> = {
  pending: "info",
  delivered: "success",
  failed: "warning",
  gave_up: "destructive",
};

export const DELIVERY_STATUS_OPTIONS = WEBHOOK_DELIVERY_STATUSES.map((status) => ({
  value: status,
  label: DELIVERY_STATUS_LABELS[status],
}));

export interface WebhookEventInfo {
  readonly key: WebhookEvent;
  readonly label: string;
  readonly permission: Permission;
}

export interface WebhookForm {
  readonly name: string;
  readonly url: string;
  readonly events: readonly string[];
  readonly allBranches: boolean;
  readonly branchIds: readonly string[];
  readonly isActive: boolean;
}

export const EMPTY_WEBHOOK: WebhookForm = {
  name: "",
  url: "",
  events: [],
  allBranches: true,
  branchIds: [],
  isActive: true,
};

const NAME_MAX = 80;
const URL_MAX = 500;
const HTTPS = "https://";
const HTTP = "http://";

function isWebAddress(text: string): boolean {
  if (!text.startsWith(HTTPS) && !text.startsWith(HTTP)) return false;
  try {
    return new URL(text).hostname.length > 0;
  } catch {
    return false;
  }
}

/** The form's problems by field. */
export function webhookProblems(form: WebhookForm): Record<string, string> {
  const problems: Record<string, string> = {};
  const name = form.name.trim();
  if (!name) problems.name = "Name the system that receives the events";
  else if (name.length > NAME_MAX) problems.name = `At most ${NAME_MAX} characters`;
  const url = form.url.trim();
  if (!url) problems.url = "Enter the address that receives the events";
  else if (url.length > URL_MAX) problems.url = `At most ${URL_MAX} characters`;
  else if (!isWebAddress(url)) problems.url = "Enter the full https:// address";
  if (form.events.length === 0) problems.events = "Choose at least one event";
  if (!form.allBranches && form.branchIds.length === 0) problems.branchIds = "Choose a branch";
  return problems;
}

const eventsOf = (form: WebhookForm) =>
  WEBHOOK_EVENTS.filter((event) => form.events.includes(event));

/** The `POST /webhook-endpoints` body. */
export function webhookBody(id: string, form: WebhookForm) {
  return {
    id,
    name: form.name.trim(),
    url: form.url.trim(),
    events: eventsOf(form),
    branchIds: form.allBranches ? null : [...form.branchIds],
    isActive: form.isActive,
  };
}

/** The edit form filled from a saved endpoint. */
export function formFromWebhook(webhook: WebhookDto): WebhookForm {
  return {
    name: webhook.name,
    url: webhook.url,
    events: [...webhook.events],
    allBranches: webhook.branches === null,
    branchIds: (webhook.branches ?? []).map((branch) => branch.id),
    isActive: webhook.isActive,
  };
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

/** The `PATCH /webhook-endpoints/:id` body: only what changed (empty when nothing did). */
export function webhookPatch(saved: WebhookDto, form: WebhookForm) {
  const before = formFromWebhook(saved);
  const patch: Record<string, unknown> = {};
  if (form.name.trim() !== before.name) patch.name = form.name.trim();
  if (form.url.trim() !== before.url) patch.url = form.url.trim();
  if (!sameSet(form.events, before.events)) patch.events = eventsOf(form);
  if (form.allBranches !== before.allBranches || !sameSet(form.branchIds, before.branchIds))
    patch.branchIds = form.allBranches ? null : [...form.branchIds];
  if (form.isActive !== before.isActive) patch.isActive = form.isActive;
  return patch;
}

/** "Sales", "Orders"… from the event's first word. */
const SUBJECT_LABELS: Readonly<Record<string, string>> = {
  sale: "Sales",
  order: "Online orders",
  product: "Products",
  variant: "Products",
  price: "Products",
  customer: "Customers",
  goods_receipt: "Purchasing",
  purchase_order: "Purchasing",
  transfer: "Stock",
  adjustment: "Stock",
  recall: "Service desk",
  ticket: "Service desk",
};
const OTHER = "Other";
const subjectOf = (event: string) => SUBJECT_LABELS[event.split(".")[0] ?? ""] ?? OTHER;

export interface EventGroup {
  readonly label: string;
  readonly events: readonly (WebhookEventInfo & { readonly allowed: boolean })[];
}

/**
 * The events in subject groups, in catalogue order. An event whose permission the person lacks is
 * marked: the API refuses to subscribe to it.
 */
export function eventGroups(
  events: readonly WebhookEventInfo[],
  allowed: (permission: Permission) => boolean,
): EventGroup[] {
  const marked = events.map((event) => ({ ...event, allowed: allowed(event.permission) }));
  const labels = [...new Set(marked.map((event) => subjectOf(event.key)))];
  return labels.map((label) => ({
    label,
    events: marked.filter((event) => subjectOf(event.key) === label),
  }));
}

const MS_PER_SECOND = 1000;

function durationText(ms: number | null): string {
  if (ms === null) return "";
  if (ms < MS_PER_SECOND) return ` in ${ms} ms`;
  return ` in ${(ms / MS_PER_SECOND).toFixed(1)} s`;
}

/** "HTTP 200 in 85 ms", "HTTP 500 in 1.2 s", "Timed out", "Not tried yet". */
export function deliveryResultText(
  delivery: Pick<
    WebhookDeliveryDto,
    "lastStatusCode" | "lastError" | "lastDurationMs" | "attempts"
  >,
): string {
  if (delivery.attempts === 0) return "Not tried yet";
  const duration = durationText(delivery.lastDurationMs);
  if (delivery.lastStatusCode !== null) return `HTTP ${delivery.lastStatusCode}${duration}`;
  return `${delivery.lastError ?? "No answer"}${duration}`;
}

/** "Sales, Online orders and 3 more" for lists. */
export function eventsSummary(events: readonly string[]): string {
  const SHOWN = 2;
  const subjects = [...new Set(events.map(subjectOf))];
  if (subjects.length <= SHOWN) return subjects.join(" and ");
  return `${subjects.slice(0, SHOWN).join(", ")} and ${subjects.length - SHOWN} more`;
}
