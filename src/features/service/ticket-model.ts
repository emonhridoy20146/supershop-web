import {
  TICKET_TRANSITIONS,
  type TicketActionRefType,
  type TicketActionType,
  type TicketChannel,
  type TicketCategory,
  type TicketDto,
  type TicketPriority,
  type TicketStatus,
} from "@supershop/shared";
import { formatPercent } from "@/lib/format";

/**
 * SVC-01…03, 07 (D-182): what the service desk screens work out from a ticket — its SLA clocks,
 * the moves it may make, and the new-ticket form's checks and body. The API decides again.
 */

export type Tone = "neutral" | "info" | "warning" | "success" | "destructive";

export const TICKET_STATUS_TONES: Readonly<Record<TicketStatus, Tone>> = {
  open: "info",
  in_progress: "warning",
  waiting_customer: "neutral",
  resolved: "success",
  closed: "neutral",
};

export const TICKET_PRIORITY_TONES: Readonly<Record<TicketPriority, Tone>> = {
  low: "neutral",
  normal: "info",
  high: "warning",
  urgent: "destructive",
};

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
/** Under two days a span reads in hours; from two days, in days and hours. */
const HOURS_SHOWN_AS_HOURS = 48;
/** A clock with less than this left is shown as a warning. */
const WARN_WITHIN_MS = MINUTES_PER_HOUR * MS_PER_MINUTE;

/** "45 min", "5 h 10 min", "3 d 4 h" — a span of time, rounded down to the minute. */
export function spanText(ms: number): string {
  const minutes = Math.max(0, Math.floor(Math.abs(ms) / MS_PER_MINUTE));
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours < HOURS_SHOWN_AS_HOURS) {
    const rest = minutes % MINUTES_PER_HOUR;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  }
  const days = Math.floor(hours / HOURS_PER_DAY);
  const restHours = hours % HOURS_PER_DAY;
  return restHours === 0 ? `${days} d` : `${days} d ${restHours} h`;
}

export interface SlaClock {
  readonly key: "statutory" | "reply" | "resolve";
  readonly label: string;
  readonly tone: Tone;
}

const FINISHED: readonly TicketStatus[] = ["resolved", "closed"];

function runningClock(
  key: SlaClock["key"],
  what: string,
  dueAt: string,
  breached: boolean,
  now: number,
): SlaClock {
  const left = Date.parse(dueAt) - now;
  if (breached || left < 0)
    return { key, label: `${what} overdue by ${spanText(left)}`, tone: "destructive" };
  return {
    key,
    label: `${what} due in ${spanText(left)}`,
    tone: left < WARN_WITHIN_MS ? "warning" : "info",
  };
}

function replyClock(ticket: TicketDto, now: number): SlaClock | null {
  const { sla } = ticket;
  if (sla.firstRespondedAt !== null)
    return sla.firstResponseBreached
      ? { key: "reply", label: "First reply was late", tone: "destructive" }
      : { key: "reply", label: "First reply in time", tone: "success" };
  if (FINISHED.includes(ticket.status)) return null;
  return runningClock(
    "reply",
    "First reply",
    sla.firstResponseDueAt,
    sla.firstResponseBreached,
    now,
  );
}

function resolveClock(ticket: TicketDto, now: number): SlaClock {
  const { sla } = ticket;
  if (FINISHED.includes(ticket.status))
    return sla.resolutionBreached
      ? { key: "resolve", label: "Resolved late", tone: "destructive" }
      : { key: "resolve", label: "Resolved in time", tone: "success" };
  if (sla.pausedSince !== null)
    return {
      key: "resolve",
      label: "Paused while waiting for the customer",
      tone: sla.resolutionBreached ? "destructive" : "neutral",
    };
  return runningClock("resolve", "Resolution", sla.resolutionDueAt, sla.resolutionBreached, now);
}

const LEGAL = "Legal reply";

/**
 * SVC-06 (D-219): the legal first-reply deadline of an online complaint; null for other tickets.
 * It never pauses, and a ticket that is finished without a reply is still late.
 */
export function statutoryClock(ticket: TicketDto, now: number): SlaClock | null {
  const { statutory } = ticket;
  if (!statutory) return null;
  if (statutory.respondedAt !== null)
    return statutory.breached
      ? { key: "statutory", label: `${LEGAL} was late`, tone: "destructive" }
      : { key: "statutory", label: `${LEGAL} in time`, tone: "success" };
  const clock = runningClock("statutory", LEGAL, statutory.dueAt, statutory.breached, now);
  // Once the desk has been warned the deadline is close, it reads as a warning.
  return clock.tone === "info" && statutory.warnedAt !== null
    ? { ...clock, tone: "warning" }
    : clock;
}

/** "97.5%" of online complaints answered in time, or "Nothing due yet" when none could count. */
export function complianceText(complianceBp: number | null): string {
  return complianceBp === null ? "Nothing due yet" : formatPercent(complianceBp);
}

/** The median time to the first reply, or "No replies yet". */
export function medianReplyText(minutes: number | null): string {
  return minutes === null ? "No replies yet" : spanText(minutes * MS_PER_MINUTE);
}

/** An online complaint that still needs its first reply before it may be resolved. */
export function needsLegalReply(ticket: TicketDto): boolean {
  return ticket.statutory !== null && ticket.statutory.respondedAt === null;
}

/** SVC-02, 06: the legal, first-reply and resolution clocks as the desk reads them at `now`. */
export function slaClocks(ticket: TicketDto, now: number): SlaClock[] {
  return [statutoryClock(ticket, now), replyClock(ticket, now), resolveClock(ticket, now)].filter(
    (clock): clock is SlaClock => clock !== null,
  );
}

/** An SLA has been missed (or a running clock has run out). */
export function isOverdue(ticket: TicketDto, now: number): boolean {
  return slaClocks(ticket, now).some((clock) => clock.tone === "destructive");
}

export interface TicketMove {
  readonly to: TicketStatus;
  readonly label: string;
  /** Resolving asks how it was resolved. */
  readonly needsResolution: boolean;
}

/** The statuses a ticket may move to now, as buttons (TICKET_TRANSITIONS; closed is final). */
export function ticketMoves(status: TicketStatus): TicketMove[] {
  return TICKET_TRANSITIONS[status].map((to) => ({
    to,
    label: moveLabel(status, to),
    needsResolution: to === "resolved",
  }));
}

function moveLabel(from: TicketStatus, to: TicketStatus): string {
  if (to === "in_progress") return from === "resolved" ? "Reopen" : "Start work";
  if (to === "waiting_customer") return "Wait for the customer";
  if (to === "resolved") return "Resolve";
  return "Close";
}

/** Who to reply to: the customer, or the name and phone given for a walk-in. */
export function contactText(
  ticket: Pick<TicketDto, "customer" | "contactName" | "contactPhone">,
): string {
  if (ticket.customer) return ticket.customer.name;
  const parts = [ticket.contactName, ticket.contactPhone].filter(
    (part): part is string => part !== null && part !== "",
  );
  return parts.length > 0 ? parts.join(" · ") : "Not given";
}

// New ticket ------------------------------------------------------------------------------------

export interface Ref {
  readonly id: string;
  readonly label: string;
}

export interface TicketForm {
  readonly customer: Ref | null;
  readonly contactName: string;
  readonly contactPhone: string;
  readonly channel: TicketChannel;
  readonly category: TicketCategory;
  readonly priority: TicketPriority;
  readonly subject: string;
  readonly description: string;
  readonly sale: Ref | null;
  readonly order: Ref | null;
  readonly variant: Ref | null;
  readonly batchNo: string;
  readonly serialNo: string;
  readonly assignedTo: Ref | null;
}

export const EMPTY_TICKET: TicketForm = {
  customer: null,
  contactName: "",
  contactPhone: "",
  channel: "counter",
  category: "product_quality",
  priority: "normal",
  subject: "",
  description: "",
  sale: null,
  order: null,
  variant: null,
  batchNo: "",
  serialNo: "",
  assignedTo: null,
};

const PHONE_MIN = 6;
const PHONE_MAX = 20;
const SUBJECT_MAX = 160;

/** The form's problems by field; empty when it can be sent. */
export function ticketProblems(form: TicketForm): Record<string, string> {
  const problems: Record<string, string> = {};
  const phone = form.contactPhone.trim();
  if (!form.customer && !form.contactName.trim() && !phone)
    problems.customer = "Choose the customer or give a name or phone number to reply to";
  if (!form.customer && phone && (phone.length < PHONE_MIN || phone.length > PHONE_MAX))
    problems.contactPhone = "Enter a phone number of 6 to 20 characters";
  if (!form.subject.trim()) problems.subject = "Say in a line what it is about";
  else if (form.subject.trim().length > SUBJECT_MAX)
    problems.subject = `At most ${SUBJECT_MAX} characters`;
  if (!form.description.trim()) problems.description = "Describe the problem";
  if (form.serialNo.trim() && !form.variant)
    problems.variant = "Choose the product the serial number belongs to";
  return problems;
}

const textOrNull = (value: string): string | null => value.trim() || null;

/** The `POST /tickets` body. */
export function ticketBody(id: string, branchId: string, form: TicketForm) {
  return {
    id,
    branchId,
    customerId: form.customer?.id ?? null,
    contactName: form.customer ? null : textOrNull(form.contactName),
    contactPhone: form.customer ? null : textOrNull(form.contactPhone),
    channel: form.channel,
    category: form.category,
    priority: form.priority,
    subject: form.subject.trim(),
    description: form.description.trim(),
    saleId: form.sale?.id ?? null,
    orderId: form.order?.id ?? null,
    variantId: form.variant?.id ?? null,
    batchNo: textOrNull(form.batchNo),
    serialNo: textOrNull(form.serialNo),
    assignedTo: form.assignedTo?.id ?? null,
    fileIds: [],
  };
}

// Linked actions (SVC-03) -----------------------------------------------------------------------

export const ACTION_REF_LABELS: Readonly<Record<TicketActionRefType, string>> = {
  sale_return: "Sale return",
  payment_refund: "Online refund",
  online_order: "Online order",
  sale: "Sale",
  supplier_claim: "Supplier claim",
};

/** Where a linked document opens in the back office. */
export function actionRefHref(refType: TicketActionRefType, refId: string): string {
  const paths: Readonly<Record<TicketActionRefType, string>> = {
    sale_return: "/sales/returns",
    payment_refund: "/payments/online/refunds",
    online_order: "/online-orders",
    sale: "/sales",
    supplier_claim: "/purchasing/claims",
  };
  return `${paths[refType]}/${refId}`;
}

export interface ActionForm {
  readonly type: TicketActionType;
  readonly refType: TicketActionRefType | null;
  readonly ref: Ref | null;
  /** From the money field; wallet credit only. */
  readonly amountPaisa: number | null;
  readonly note: string;
}

/** The action form's problems by field. */
export function actionProblems(form: ActionForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.type === "wallet_credit") {
    if (form.amountPaisa === null || form.amountPaisa <= 0)
      problems.amount = "Enter the amount to credit";
  } else if (!form.refType || !form.ref) problems.ref = "Choose the document";
  if (!form.note.trim()) problems.note = "Say why";
  return problems;
}

/** The `POST /tickets/:id/actions` body. */
export function actionBody(id: string, form: ActionForm) {
  const credit = form.type === "wallet_credit";
  return {
    id,
    type: form.type,
    refType: credit ? null : form.refType,
    refId: credit ? null : (form.ref?.id ?? null),
    amountPaisa: credit ? form.amountPaisa : null,
    note: form.note.trim(),
  };
}
