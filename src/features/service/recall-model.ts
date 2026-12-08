import {
  RECALL_AUTHORITY_LABELS,
  RECALL_PUBLIC_CHANNEL_LABELS,
  type FileDto,
  type RecallAuthority,
  type RecallAuthorityMethod,
  type RecallDisclosureDto,
  type RecallDisclosureKind,
  type RecallDto,
  type RecallItemDto,
  type RecallNotifyResultDto,
  type RecallPublicChannel,
  type RecallSeverity,
  type RecallStatus,
} from "@supershop/shared";
import { fromLocalInput, toLocalInput } from "@/features/promotions/promotion-model";
import { formatDateTime } from "@/lib/format";
import type { Ref, Tone } from "./ticket-model";

/**
 * SVC-05 (D-182): product recalls — the new-recall form's checks and body, the blocked stock
 * still on hand, and the running total while buyers are told in batches of 200.
 */

export const RECALL_SEVERITY_TONES: Readonly<Record<RecallSeverity, Tone>> = {
  critical: "destructive",
  serious: "warning",
  minor: "info",
};

export const RECALL_STATUS_TONES: Readonly<Record<RecallStatus, Tone>> = {
  open: "destructive",
  closed: "neutral",
};

export interface RecallItemForm {
  /** Keeps a row's identity while rows are added and removed. */
  readonly key: string;
  readonly variant: Ref | null;
  /** Empty recalls every batch of the product. */
  readonly batchNo: string;
}

export interface RecallForm {
  readonly reason: string;
  readonly severity: RecallSeverity;
  readonly customerAction: string;
  readonly items: readonly RecallItemForm[];
}

export const MAX_RECALL_ITEMS = 100;
const ACTION_MAX = 300;
const REASON_MAX = 1000;

const itemKey = (item: RecallItemForm) => `${item.variant?.id ?? ""}|${item.batchNo.trim()}`;

/** The form's problems by field (`item-<n>` for a row). */
export function recallProblems(form: RecallForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.reason.trim()) problems.reason = "Say why the product is recalled";
  else if (form.reason.trim().length > REASON_MAX)
    problems.reason = `At most ${REASON_MAX} characters`;
  if (!form.customerAction.trim())
    problems.customerAction = "Tell buyers what to do (sent in the notice)";
  else if (form.customerAction.trim().length > ACTION_MAX)
    problems.customerAction = `At most ${ACTION_MAX} characters`;
  if (form.items.length === 0) problems.items = "Add at least one product";
  const seen = new Set<string>();
  form.items.forEach((item, index) => {
    if (!item.variant) problems[`item-${index}`] = "Choose the product";
    else if (seen.has(itemKey(item)))
      problems[`item-${index}`] = "This product and batch is listed twice";
    seen.add(itemKey(item));
  });
  return problems;
}

/** The `POST /recalls` body. */
export function recallBody(id: string, form: RecallForm) {
  return {
    id,
    reason: form.reason.trim(),
    severity: form.severity,
    customerAction: form.customerAction.trim(),
    items: form.items.flatMap((item) =>
      item.variant ? [{ variantId: item.variant.id, batchNo: item.batchNo.trim() || null }] : [],
    ),
  };
}

/** Blocked stock still on hand across the branches shown (milli-units). */
export function onHandTotal(item: Pick<RecallItemDto, "onHand">): number {
  return item.onHand.reduce((sum, entry) => sum + entry.qtyMilli, 0);
}

/** Batches of buyers told so far, added up; `remaining` is the latest batch's. */
export function addNotifyResults(
  total: RecallNotifyResultDto | null,
  next: RecallNotifyResultDto,
): RecallNotifyResultDto {
  if (!total) return next;
  return {
    sent: total.sent + next.sent,
    failed: total.failed + next.failed,
    unreachable: total.unreachable + next.unreachable,
    remaining: next.remaining,
  };
}

/** "Sent 180 · failed 3 · no phone or e-mail 17 · 40 still to send". */
export function notifyText(result: RecallNotifyResultDto): string {
  const parts = [
    `Sent ${result.sent}`,
    ...(result.failed > 0 ? [`failed ${result.failed}`] : []),
    ...(result.unreachable > 0 ? [`no phone or e-mail ${result.unreachable}`] : []),
    result.remaining > 0 ? `${result.remaining} still to send` : "everyone told",
  ];
  return parts.join(" · ");
}

// Notices to the authority and the public (SVC-08, D-219) ---------------------------------------

export const RECALL_METHOD_LABELS: Readonly<Record<RecallAuthorityMethod, string>> = {
  letter: "Letter",
  email: "E-mail",
  portal: "Online portal",
  phone: "Phone call",
  in_person: "In person",
};

export const DISCLOSURE_KIND_LABELS: Readonly<Record<RecallDisclosureKind, string>> = {
  authority: "Notice to the authority",
  public: "Public notice",
};

export interface DisclosureForm {
  readonly kind: RecallDisclosureKind;
  readonly authority: RecallAuthority | "";
  readonly method: RecallAuthorityMethod | "";
  readonly channel: RecallPublicChannel | "";
  readonly recipient: string;
  readonly reference: string;
  /** `datetime-local` text, Dhaka time. */
  readonly madeAt: string;
  readonly summary: string;
  readonly files: readonly FileDto[];
}

/** A new notice of the kind still missing (the authority first), made now. */
export function emptyDisclosure(
  recall: Pick<RecallDto, "authorityNotified">,
  now: number,
): DisclosureForm {
  return {
    kind: recall.authorityNotified ? "public" : "authority",
    authority: "",
    method: "",
    channel: "",
    recipient: "",
    reference: "",
    madeAt: toLocalInput(new Date(now).toISOString()),
    summary: "",
    files: [],
  };
}

const RECIPIENT_MAX = 200;
const MINUTE_MS = 60_000;
const REFERENCE_MAX = 300;
const SUMMARY_MAX = 2000;

/** The notice form's problems by field; empty when it can be sent. */
export function disclosureProblems(
  form: DisclosureForm,
  recall: Pick<RecallDto, "openedAt">,
  now: number,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.kind === "authority") {
    if (!form.authority) problems.authority = "Choose the authority";
    if (!form.method) problems.method = "Choose how it was told";
  } else if (!form.channel) problems.channel = "Choose where the notice ran";
  if (!form.recipient.trim())
    problems.recipient =
      form.kind === "authority" ? "Name the office or officer" : "Name the publication or place";
  else if (form.recipient.trim().length > RECIPIENT_MAX)
    problems.recipient = `At most ${RECIPIENT_MAX} characters`;
  if (form.reference.trim().length > REFERENCE_MAX)
    problems.reference = `At most ${REFERENCE_MAX} characters`;
  const madeAt = fromLocalInput(form.madeAt);
  if (!madeAt) problems.madeAt = "Enter when it was made";
  else if (Date.parse(madeAt) > now) problems.madeAt = "It cannot be in the future";
  // The field keeps whole minutes: the minute the recall was opened in still counts.
  else if (Date.parse(madeAt) + MINUTE_MS <= Date.parse(recall.openedAt))
    problems.madeAt = "It cannot be before the recall was opened";
  if (!form.summary.trim()) problems.summary = "Say what the notice said";
  else if (form.summary.trim().length > SUMMARY_MAX)
    problems.summary = `At most ${SUMMARY_MAX} characters`;
  return problems;
}

/** When the notice was made; one made in the recall's first minute is sent at its opening. */
function madeAtOf(form: DisclosureForm, openedAt: string): string | null {
  const madeAt = fromLocalInput(form.madeAt);
  if (!madeAt) return null;
  return Date.parse(madeAt) < Date.parse(openedAt) ? openedAt : madeAt;
}

/** The `POST /recalls/:id/disclosures` body; only the fields of its kind are sent. */
export function disclosureBody(
  id: string,
  form: DisclosureForm,
  recall: Pick<RecallDto, "openedAt">,
) {
  const authority = form.kind === "authority";
  return {
    id,
    kind: form.kind,
    authority: authority && form.authority ? form.authority : null,
    method: authority && form.method ? form.method : null,
    channel: !authority && form.channel ? form.channel : null,
    recipient: form.recipient.trim(),
    reference: form.reference.trim() || null,
    madeAt: madeAtOf(form, recall.openedAt),
    summary: form.summary.trim(),
    fileIds: form.files.map((file) => file.id),
  };
}

/** "Bangladesh Food Safety Authority · Letter" or "Newspaper". */
export function disclosureWhere(
  disclosure: Pick<RecallDisclosureDto, "kind" | "authority" | "method" | "channel">,
): string {
  if (disclosure.kind === "public")
    return disclosure.channel ? RECALL_PUBLIC_CHANNEL_LABELS[disclosure.channel] : "Public";
  const who = disclosure.authority ? RECALL_AUTHORITY_LABELS[disclosure.authority] : "Authority";
  return disclosure.method ? `${who} · ${RECALL_METHOD_LABELS[disclosure.method]}` : who;
}

export interface NoticeState {
  readonly label: string;
  /** For a badge in a list. */
  readonly short: string;
  readonly tone: Tone;
}

/** Whether the authority has been told, is still due, or is late (SVC-08). */
export function authorityNoticeState(
  recall: Pick<RecallDto, "authorityNotified" | "authorityNoticeDueAt" | "status">,
  now: number,
): NoticeState {
  if (recall.authorityNotified)
    return { label: "Authority told", short: "Authority told", tone: "success" };
  if (Date.parse(recall.authorityNoticeDueAt) < now)
    return {
      label: `Authority notice late since ${formatDateTime(recall.authorityNoticeDueAt)}`,
      short: "Authority notice late",
      tone: "destructive",
    };
  return {
    label: `Tell the authority by ${formatDateTime(recall.authorityNoticeDueAt)}`,
    short: "Authority notice due",
    tone: recall.status === "open" ? "warning" : "neutral",
  };
}

export function publicNoticeState(recall: Pick<RecallDto, "publicNoticeGiven">): NoticeState {
  return recall.publicNoticeGiven
    ? { label: "Public notice given", short: "Public told", tone: "success" }
    : { label: "No public notice yet", short: "No public notice", tone: "warning" };
}

/** The notices a recall still needs before it may close: "the authority notice" and so on. */
export function missingNotices(
  recall: Pick<RecallDto, "authorityNotified" | "publicNoticeGiven">,
): string[] {
  return [
    ...(recall.authorityNotified ? [] : ["the notice to the authority"]),
    ...(recall.publicNoticeGiven ? [] : ["the public notice"]),
  ];
}
