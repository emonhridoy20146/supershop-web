import {
  formatQty,
  milliQty,
  type AsnStatus,
  type MilliQty,
  type Paisa,
  type PoSupplierResponse,
  type RespondPurchaseOrderBody,
  type SupplierDocumentDto,
  type SupplierDocumentState,
  type SupplierDocumentType,
  type SupplierResponseDto,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";
import { formatDate } from "@/lib/format";

/** SRM-07 */
export const ASN_STATUS: Readonly<Record<AsnStatus, { status: Status; label: string }>> = {
  submitted: { status: "pending", label: "On the way" },
  received: { status: "completed", label: "Received" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

/** SRM-08 */
export const SUPPLIER_RESPONSE_LABELS: Readonly<Record<PoSupplierResponse, string>> = {
  confirmed: "Confirmed",
  declined: "Declined",
  changes_proposed: "Changes proposed",
};

/** SRM-10 */
export const DOCUMENT_TYPE_LABELS: Readonly<Record<SupplierDocumentType, string>> = {
  trade_licence: "Trade licence",
  bin_certificate: "BIN certificate",
  tin_certificate: "TIN certificate",
  bsti_certificate: "BSTI certificate",
  bfsa_certificate: "BFSA certificate",
  psr_certificate: "PSR (proof of tax return)",
  agreement: "Agreement",
  other: "Other",
};

export const DOCUMENT_STATE: Readonly<
  Record<
    SupplierDocumentState,
    { tone: "success" | "warning" | "destructive" | "neutral"; label: string }
  >
> = {
  valid: { tone: "success", label: "Valid" },
  expiring: { tone: "warning", label: "Expiring soon" },
  expired: { tone: "destructive", label: "Expired" },
  no_expiry: { tone: "neutral", label: "No expiry" },
};

/** "Expires 3 Jan 2027 (in 32 days)", "Expired 5 Nov 2026 (28 days ago)" or "No expiry date". */
export function expiryText(
  document: Pick<SupplierDocumentDto, "expiresOn" | "daysToExpiry">,
): string {
  if (!document.expiresOn || document.daysToExpiry === null) return "No expiry date";
  const days = document.daysToExpiry;
  const date = formatDate(document.expiresOn);
  if (days < 0) return `Expired ${date} (${-days} day${days === -1 ? "" : "s"} ago)`;
  if (days === 0) return `Expires today, ${date}`;
  return `Expires ${date} (in ${days} day${days === 1 ? "" : "s"})`;
}

/** An order line as both sides see it: its item id, what was ordered, at what cost. */
export interface OrderLineRef {
  readonly itemId: string;
  readonly lineNo: number;
  readonly name: string;
  readonly unitCode: string;
  readonly qtyMilli: number;
  readonly receivedMilli: number;
  readonly costPaisa: number | null;
}

/** One line of a supplier's proposal next to what the order says. */
export interface ProposalRow {
  readonly lineNo: number;
  readonly name: string;
  readonly unitCode: string;
  readonly qtyMilli: number;
  readonly proposedQtyMilli: number | null;
  readonly costPaisa: number | null;
  readonly proposedCostPaisa: number | null;
}

/** SRM-08: the lines a supplier proposed to change, in order, next to the order's own values. */
export function proposalRows(
  lines: readonly OrderLineRef[],
  answer: SupplierResponseDto | null | undefined,
): ProposalRow[] {
  if (!answer?.proposal) return [];
  const byItem = new Map(lines.map((line) => [line.itemId, line]));
  return answer.proposal.lines
    .map((proposed) => {
      const line = byItem.get(proposed.itemId);
      return {
        lineNo: proposed.lineNo,
        name: line?.name ?? `Line ${proposed.lineNo}`,
        unitCode: line?.unitCode ?? "",
        qtyMilli: line?.qtyMilli ?? 0,
        proposedQtyMilli: proposed.qtyMilli,
        costPaisa: line?.costPaisa ?? null,
        proposedCostPaisa: proposed.costPaisa,
      };
    })
    .sort((a, b) => a.lineNo - b.lineNo);
}

/** The portal's answer form: a reply, a note, and per line any new quantity or cost. */
export interface AnswerDraft {
  readonly response: PoSupplierResponse;
  readonly note: string;
  readonly expectedDate: string;
  readonly lines: Readonly<Record<string, { qty: MilliQty | null; cost: Paisa | null }>>;
}

/**
 * The answer as the API takes it, or the first problem. Only lines whose quantity or cost
 * differs from the order are proposed; a decline or a proposal must say why.
 */
export function answerBody(
  draft: AnswerDraft,
  lines: readonly OrderLineRef[],
): { body: RespondPurchaseOrderBody } | { problem: string } {
  const note = draft.note.trim();
  if (draft.response === "confirmed")
    return { body: { response: "confirmed", note: note || null } };
  if (note === "")
    return {
      problem:
        draft.response === "declined" ? "Say why you decline" : "Say why you propose changes",
    };
  if (draft.response === "declined") return { body: { response: "declined", note } };
  const changed = lines.flatMap((line) => {
    const typed = draft.lines[line.itemId];
    if (!typed) return [];
    const qtyMilli = typed.qty !== null && typed.qty !== line.qtyMilli ? typed.qty : null;
    const costPaisa = typed.cost !== null && typed.cost !== line.costPaisa ? typed.cost : null;
    return qtyMilli === null && costPaisa === null
      ? []
      : [{ itemId: line.itemId, qtyMilli, costPaisa }];
  });
  if (changed.some((line) => line.qtyMilli !== null && line.qtyMilli <= 0))
    return { problem: "A proposed quantity must be above zero" };
  if (changed.length === 0 && draft.expectedDate === "")
    return { problem: "Change a quantity, a cost or the delivery date" };
  return {
    body: {
      response: "changes_proposed",
      note,
      expectedDate: draft.expectedDate || null,
      lines: changed,
    },
  };
}

/** What can still be sent on a line: ordered less received (the API also counts open ASNs). */
export function openMilli(line: Pick<OrderLineRef, "qtyMilli" | "receivedMilli">): number {
  return Math.max(0, line.qtyMilli - line.receivedMilli);
}

export interface AsnLineDraft {
  readonly key: string;
  readonly itemId: string;
  readonly qty: MilliQty | null;
  readonly batchNo: string;
  readonly expiryDate: string;
}

/** The ASN's lines as the API takes them, or the first problem (keyed by the draft line). */
export function asnLines(
  drafts: readonly AsnLineDraft[],
  lines: readonly OrderLineRef[],
):
  | {
      lines: {
        purchaseOrderItemId: string;
        qtyMilli: number;
        batchNo: string | null;
        expiryDate: string | null;
      }[];
    }
  | { problem: string; key?: string } {
  const sending = drafts.filter((draft) => draft.qty !== null && draft.qty > 0);
  if (sending.length === 0) return { problem: "Enter what you are sending on at least one line" };
  const byItem = new Map(lines.map((line) => [line.itemId, line]));
  const totals = new Map<string, number>();
  const seen = new Set<string>();
  for (const draft of sending) {
    const batch = draft.batchNo.trim();
    const pair = `${draft.itemId}:${batch}`;
    if (seen.has(pair)) return { problem: "A line and batch are listed twice", key: draft.key };
    seen.add(pair);
    totals.set(draft.itemId, (totals.get(draft.itemId) ?? 0) + (draft.qty ?? 0));
  }
  for (const [itemId, total] of totals) {
    const line = byItem.get(itemId);
    if (line && total > openMilli(line))
      return {
        problem: `Line ${line.lineNo} has only ${formatQty(milliQty(openMilli(line)))} ${line.unitCode} still to deliver`,
        key: sending.find((draft) => draft.itemId === itemId)?.key,
      };
  }
  return {
    lines: sending.map((draft) => ({
      purchaseOrderItemId: draft.itemId,
      qtyMilli: draft.qty ?? 0,
      batchNo: draft.batchNo.trim() || null,
      expiryDate: draft.expiryDate || null,
    })),
  };
}

const WEIGHED_UNITS = new Set(["kg", "g", "l", "ml", "m", "cm"]);

/**
 * Whether the supplier may type a fraction for a line. The portal cannot read the shop's units,
 * so a weighed unit code, or an order quantity that already has a fraction, allows one; the API
 * checks the unit either way.
 */
export function portalAllowsFraction(unitCode: string, qtyMilli: number): boolean {
  return WEIGHED_UNITS.has(unitCode.toLowerCase()) || qtyMilli % 1000 !== 0;
}
