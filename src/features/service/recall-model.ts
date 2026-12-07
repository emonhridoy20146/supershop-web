import type {
  RecallItemDto,
  RecallNotifyResultDto,
  RecallSeverity,
  RecallStatus,
} from "@supershop/shared";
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
  else if (form.reason.trim().length > REASON_MAX) problems.reason = `At most ${REASON_MAX} characters`;
  if (!form.customerAction.trim())
    problems.customerAction = "Tell buyers what to do (sent in the notice)";
  else if (form.customerAction.trim().length > ACTION_MAX)
    problems.customerAction = `At most ${ACTION_MAX} characters`;
  if (form.items.length === 0) problems.items = "Add at least one product";
  const seen = new Set<string>();
  form.items.forEach((item, index) => {
    if (!item.variant) problems[`item-${index}`] = "Choose the product";
    else if (seen.has(itemKey(item))) problems[`item-${index}`] = "This product and batch is listed twice";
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
