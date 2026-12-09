/**
 * Legal holds (VAT-21, D-241): what a hold covers, in words and as links. Pure, so the list, the
 * form and the hold page say it the same way.
 */
import {
  LEGAL_HOLD_DOCUMENT_TYPE_LABELS,
  LEGAL_HOLD_DOCUMENT_TYPES,
  LEGAL_HOLD_SUBJECT_LABELS,
  LEGAL_HOLD_SUBJECTS,
  type LegalHoldDocumentType,
  type LegalHoldDto,
  type LegalHoldSubject,
} from "@supershop/shared";
import { formatDate } from "@/lib/format";
import { LEGAL_HOLDS_PATH, type HoldPrefill } from "./hold-link";

export { LEGAL_HOLDS_PATH, newHoldHref, type HoldPrefill } from "./hold-link";

export const legalHoldKeys = {
  all: ["legal-holds"] as const,
  list: (query: object) => ["legal-holds", "list", query] as const,
  one: (id: string) => ["legal-holds", "one", id] as const,
};

export const legalHoldRoute = (id: string): string => `${LEGAL_HOLDS_PATH}/${id}`;

/** Where each kind of held record opens in the back office. */
const SUBJECT_ROUTES: Readonly<Record<Exclude<LegalHoldSubject, "business" | "document">, string>> =
  {
    branch: "/settings/branches",
    customer: "/customers",
    user: "/settings/users",
    supplier: "/suppliers",
  };

const DOCUMENT_ROUTES: Readonly<Record<LegalHoldDocumentType, string>> = {
  sale: "/sales",
  sale_return: "/sales/returns",
  order: "/online-orders",
  purchase_order: "/purchasing/orders",
  goods_receipt: "/purchasing/receipts",
  supplier_invoice: "/purchasing/invoices",
  journal_entry: "/accounting/journals",
  ticket: "/service/tickets",
  consumer_case: "/service/consumer-cases",
};

/** The held record's own page; null for the whole business. */
export function subjectRoute(
  hold: Pick<LegalHoldDto, "subjectType" | "documentType" | "subject">,
): string | null {
  if (hold.subject === null || hold.subjectType === "business") return null;
  if (hold.subjectType === "document") {
    return hold.documentType ? `${DOCUMENT_ROUTES[hold.documentType]}/${hold.subject.id}` : null;
  }
  return `${SUBJECT_ROUTES[hold.subjectType]}/${hold.subject.id}`;
}

/** The kind of record: "Customer", "Sale", "Whole business". */
export function subjectKind(hold: Pick<LegalHoldDto, "subjectType" | "documentType">): string {
  if (hold.subjectType === "document" && hold.documentType) {
    return LEGAL_HOLD_DOCUMENT_TYPE_LABELS[hold.documentType];
  }
  return LEGAL_HOLD_SUBJECT_LABELS[hold.subjectType];
}

/** "Customer · C000123 · Rahima Begum", or "Whole business". */
export function subjectText(
  hold: Pick<LegalHoldDto, "subjectType" | "documentType" | "subject">,
): string {
  const kind = subjectKind(hold);
  return hold.subject ? `${kind} · ${hold.subject.label}` : kind;
}

/** "1 Jan 2026 to 31 Dec 2026", or "From 1 Jan 2026, and every record after". */
export function periodText(periodFrom: string, periodTo: string | null): string {
  if (periodTo === null) return `From ${formatDate(periodFrom)}, and every record after`;
  return `${formatDate(periodFrom)} to ${formatDate(periodTo)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LABEL_MAX = 200;

const isSubject = (value: string): value is LegalHoldSubject =>
  (LEGAL_HOLD_SUBJECTS as readonly string[]).includes(value);
const isDocumentType = (value: string): value is LegalHoldDocumentType =>
  (LEGAL_HOLD_DOCUMENT_TYPES as readonly string[]).includes(value);

/** Reads the form's address; anything malformed is ignored and the form starts empty. */
export function parseHoldPrefill(params: {
  get: (name: string) => string | null;
}): HoldPrefill | null {
  const subjectType = params.get("subjectType") ?? "";
  const id = params.get("subjectId") ?? "";
  const label = (params.get("label") ?? "").trim().slice(0, LABEL_MAX);
  if (!isSubject(subjectType) || subjectType === "business" || !UUID.test(id) || !label) {
    return null;
  }
  const documentType = params.get("documentType") ?? "";
  if (subjectType === "document") {
    return isDocumentType(documentType)
      ? { subjectType, documentType, subject: { id, label } }
      : null;
  }
  return { subjectType, documentType: null, subject: { id, label } };
}

/**
 * Why the release button is not offered, or null when it is. `twoPersonRelease` is null when the
 * caller cannot read the rules: the button is offered and the API answers.
 */
export function releaseBlock(
  hold: Pick<LegalHoldDto, "status" | "placedBy">,
  me: string | null,
  twoPersonRelease: boolean | null,
): string | null {
  if (hold.status === "released") return null;
  if (twoPersonRelease === true && me !== null && hold.placedBy.id === me) {
    return "You placed this hold, so another person with the legal-hold permission must release it.";
  }
  return null;
}
