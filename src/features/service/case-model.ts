import {
  addPaisa,
  OPEN_CONSUMER_CASE_STATUSES,
  paisa,
  percentOf,
  type ConsumerCaseAuthority,
  type ConsumerCaseDto,
  type ConsumerCaseOutcome,
  type ConsumerCaseStatus,
  type FileDto,
  type Paisa,
} from "@supershop/shared";
import { formatDate } from "@/lib/format";
import type { Ref, Tone } from "./ticket-model";

/**
 * SVC-07 (D-219): consumer-rights cases against the business — complaints to DNCRP, a mobile court
 * or a court. The forms' checks and bodies, and how a case reads in a list. The API decides again.
 */

export const CASE_STATUS_TONES: Readonly<Record<ConsumerCaseStatus, Tone>> = {
  received: "warning",
  responded: "info",
  hearing: "warning",
  settled: "success",
  penalised: "destructive",
  dismissed: "success",
  withdrawn: "neutral",
};

export const isOpenCase = (status: ConsumerCaseStatus): boolean =>
  (OPEN_CONSUMER_CASE_STATUSES as readonly ConsumerCaseStatus[]).includes(status);

/** The law gives the complainant a quarter of a fine (Consumer Rights Protection Act, s. 76(4)). */
export const COMPLAINANT_SHARE_BP = 2500;

/** The complainant's quarter of a fine, worked out with the shared money helpers. */
export function complainantShare(finePaisa: number): Paisa {
  return percentOf(paisa(finePaisa), COMPLAINANT_SHARE_BP);
}

const MAX_SECTIONS = 20;
const SECTION_MAX = 20;
const REFERENCE_MAX = 80;
const NAME_MAX = 120;
const PHONE_MIN = 6;
const PHONE_MAX = 20;
const ALLEGATION_MAX = 4000;
const NOTE_MAX = 2000;
const PAYMENT_NOTE_MAX = 1000;

/** "45, 44(1)" → ["45", "44(1)"]: the Act's sections, as typed. */
export function parseSections(text: string): string[] {
  return text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

/** "s. 45, 44(1)", or "None cited". */
export function sectionsText(sections: readonly string[]): string {
  return sections.length > 0 ? `s. ${sections.join(", ")}` : "None cited";
}

function sectionsProblem(text: string): string | undefined {
  const sections = parseSections(text);
  if (sections.length > MAX_SECTIONS) return `At most ${MAX_SECTIONS} sections`;
  if (sections.some((section) => section.length > SECTION_MAX))
    return `A section is at most ${SECTION_MAX} characters`;
  return undefined;
}

/** "Reply by 12 Dec 2026", "Reply overdue (was due 12 Dec 2026)", or null once it is past that. */
export function replyText(
  consumerCase: Pick<ConsumerCaseDto, "status" | "respondBy" | "replyOverdue">,
): string | null {
  if (consumerCase.status !== "received" || consumerCase.respondBy === null) return null;
  return consumerCase.replyOverdue
    ? `Reply overdue (was due ${formatDate(consumerCase.respondBy)})`
    : `Reply by ${formatDate(consumerCase.respondBy)}`;
}

/** Fine and compensation together: what a decision asks the business to pay. */
export function amountDue(
  consumerCase: Pick<ConsumerCaseDto, "finePaisa" | "compensationPaisa">,
): Paisa {
  return addPaisa(paisa(consumerCase.finePaisa ?? 0), paisa(consumerCase.compensationPaisa ?? 0));
}

/** A decision with something to pay, not yet paid. */
export function canRecordPayment(
  consumerCase: Pick<ConsumerCaseDto, "decidedOn" | "paidOn" | "finePaisa" | "compensationPaisa">,
): boolean {
  return (
    consumerCase.decidedOn !== null && consumerCase.paidOn === null && amountDue(consumerCase) > 0
  );
}

// New case ----------------------------------------------------------------------------------------

export interface CaseForm {
  readonly authority: ConsumerCaseAuthority;
  readonly referenceNo: string;
  readonly receivedOn: string;
  readonly respondBy: string;
  readonly complainantName: string;
  readonly complainantPhone: string;
  readonly customer: Ref | null;
  readonly ticket: Ref | null;
  readonly sale: Ref | null;
  readonly allegation: string;
  readonly sections: string;
  readonly assignedTo: Ref | null;
  readonly files: readonly FileDto[];
}

export function emptyCase(today: string): CaseForm {
  return {
    authority: "dncrp",
    referenceNo: "",
    receivedOn: today,
    respondBy: "",
    complainantName: "",
    complainantPhone: "",
    customer: null,
    ticket: null,
    sale: null,
    allegation: "",
    sections: "",
    assignedTo: null,
    files: [],
  };
}

function textProblem(value: string, max: number, missing: string): string | undefined {
  if (!value.trim()) return missing;
  return value.trim().length > max ? `At most ${max} characters` : undefined;
}

function phoneProblem(value: string): string | undefined {
  const phone = value.trim();
  if (!phone) return undefined;
  return phone.length < PHONE_MIN || phone.length > PHONE_MAX
    ? `Enter a phone number of ${PHONE_MIN} to ${PHONE_MAX} characters`
    : undefined;
}

/** A business date that must be given and cannot be after today. */
function pastDateProblem(value: string, today: string, missing: string): string | undefined {
  if (!value) return missing;
  return value > today ? "It cannot be in the future" : undefined;
}

const compact = (entries: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(entries).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );

/** The new-case form's problems by field; empty when it can be sent. */
export function caseProblems(form: CaseForm, today: string): Record<string, string> {
  return compact({
    referenceNo: textProblem(form.referenceNo, REFERENCE_MAX, "Enter the case or notice number"),
    receivedOn: pastDateProblem(form.receivedOn, today, "Enter the date the notice came"),
    respondBy:
      form.respondBy && form.receivedOn && form.respondBy < form.receivedOn
        ? "The reply date cannot be before the notice"
        : undefined,
    complainantName: textProblem(form.complainantName, NAME_MAX, "Enter who complained"),
    complainantPhone: phoneProblem(form.complainantPhone),
    allegation: textProblem(form.allegation, ALLEGATION_MAX, "Say what the complaint alleges"),
    sections: sectionsProblem(form.sections),
  });
}

/** The `POST /consumer-cases` body. */
export function caseBody(id: string, branchId: string, form: CaseForm) {
  return {
    id,
    branchId,
    authority: form.authority,
    referenceNo: form.referenceNo.trim(),
    receivedOn: form.receivedOn,
    respondBy: form.respondBy || null,
    complainantName: form.complainantName.trim(),
    complainantPhone: form.complainantPhone.trim() || null,
    customerId: form.customer?.id ?? null,
    ticketId: form.ticket?.id ?? null,
    saleId: form.sale?.id ?? null,
    allegation: form.allegation.trim(),
    sections: parseSections(form.sections),
    assignedTo: form.assignedTo?.id ?? null,
    fileIds: form.files.map((file) => file.id),
  };
}

// Change a case -----------------------------------------------------------------------------------

export interface CaseEditForm {
  readonly respondBy: string;
  readonly complainantPhone: string;
  readonly customer: Ref | null;
  readonly ticket: Ref | null;
  readonly sale: Ref | null;
  readonly allegation: string;
  readonly sections: string;
  readonly assignedTo: Ref | null;
}

export function editFormOf(consumerCase: ConsumerCaseDto): CaseEditForm {
  return {
    respondBy: consumerCase.respondBy ?? "",
    complainantPhone: consumerCase.complainantPhone ?? "",
    customer: consumerCase.customer
      ? { id: consumerCase.customer.id, label: consumerCase.customer.name }
      : null,
    ticket: consumerCase.ticket
      ? { id: consumerCase.ticket.id, label: consumerCase.ticket.number }
      : null,
    sale: consumerCase.sale ? { id: consumerCase.sale.id, label: consumerCase.sale.number } : null,
    allegation: consumerCase.allegation,
    sections: consumerCase.sections.join(", "),
    assignedTo: consumerCase.assignedTo
      ? { id: consumerCase.assignedTo.id, label: consumerCase.assignedTo.name }
      : null,
  };
}

export function editProblems(
  form: CaseEditForm,
  consumerCase: Pick<ConsumerCaseDto, "receivedOn">,
): Record<string, string> {
  return compact({
    respondBy:
      form.respondBy && form.respondBy < consumerCase.receivedOn
        ? "The reply date cannot be before the notice"
        : undefined,
    complainantPhone: phoneProblem(form.complainantPhone),
    allegation: textProblem(form.allegation, ALLEGATION_MAX, "Say what the complaint alleges"),
    sections: sectionsProblem(form.sections),
  });
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** The `PATCH /consumer-cases/:id` body: only what changed; null when nothing did. */
export function editBody(consumerCase: ConsumerCaseDto, form: CaseEditForm) {
  const before = editFormOf(consumerCase);
  const sections = parseSections(form.sections);
  const changes = {
    ...(form.respondBy !== before.respondBy ? { respondBy: form.respondBy || null } : {}),
    ...(form.complainantPhone.trim() !== before.complainantPhone
      ? { complainantPhone: form.complainantPhone.trim() || null }
      : {}),
    ...(form.customer?.id !== before.customer?.id ? { customerId: form.customer?.id ?? null } : {}),
    ...(form.ticket?.id !== before.ticket?.id ? { ticketId: form.ticket?.id ?? null } : {}),
    ...(form.sale?.id !== before.sale?.id ? { saleId: form.sale?.id ?? null } : {}),
    ...(form.allegation.trim() !== before.allegation ? { allegation: form.allegation.trim() } : {}),
    ...(sameList(sections, consumerCase.sections) ? {} : { sections }),
    ...(form.assignedTo?.id !== before.assignedTo?.id
      ? { assignedTo: form.assignedTo?.id ?? null }
      : {}),
  };
  if (Object.keys(changes).length === 0) return null;
  return { ...changes, ifUnmodifiedSince: consumerCase.updatedAt };
}

// Steps -------------------------------------------------------------------------------------------

export type StepKind = "response_submitted" | "hearing_scheduled" | "hearing_held" | "note";

export interface StepForm {
  readonly kind: StepKind;
  readonly occurredOn: string;
  readonly note: string;
  readonly hearingOn: string;
  readonly files: readonly FileDto[];
}

const EMPTY_STEP: StepForm = {
  kind: "note",
  occurredOn: "",
  note: "",
  hearingOn: "",
  files: [],
};

/** The next step a case usually takes: the reply, then a hearing. */
export function emptyStep(
  consumerCase: Pick<ConsumerCaseDto, "status" | "decidedOn">,
  today: string,
): StepForm {
  if (consumerCase.decidedOn !== null) return { ...EMPTY_STEP, kind: "note", occurredOn: today };
  const next: Partial<Record<ConsumerCaseStatus, StepKind>> = {
    received: "response_submitted",
    hearing: "hearing_held",
  };
  const kind = next[consumerCase.status] ?? "hearing_scheduled";
  return { ...EMPTY_STEP, kind, occurredOn: today };
}

export function stepProblems(form: StepForm, today: string): Record<string, string> {
  return compact({
    occurredOn: pastDateProblem(form.occurredOn, today, "Enter the date"),
    note: textProblem(form.note, NOTE_MAX, "Say what happened"),
    hearingOn:
      form.kind === "hearing_scheduled" && !form.hearingOn ? "Enter the hearing date" : undefined,
  });
}

/** The `POST /consumer-cases/:id/events` body; only a hearing carries its date. */
export function stepBody(id: string, form: StepForm) {
  return {
    id,
    kind: form.kind,
    occurredOn: form.occurredOn,
    note: form.note.trim(),
    hearingOn: form.kind === "hearing_scheduled" ? form.hearingOn : null,
    fileIds: form.files.map((file) => file.id),
  };
}

// Decision ----------------------------------------------------------------------------------------

export interface DecisionForm {
  readonly outcome: ConsumerCaseOutcome | "";
  readonly decidedOn: string;
  readonly note: string;
  readonly finePaisa: number | null;
  readonly complainantSharePaisa: number | null;
  readonly compensationPaisa: number | null;
  readonly files: readonly FileDto[];
}

export function emptyDecision(today: string): DecisionForm {
  return {
    outcome: "",
    decidedOn: today,
    note: "",
    finePaisa: null,
    complainantSharePaisa: null,
    compensationPaisa: null,
    files: [],
  };
}

/** Compensation goes with a settlement or a fine. */
export const hasCompensation = (outcome: DecisionForm["outcome"]): boolean =>
  outcome === "settled" || outcome === "penalised";

export function decisionProblems(form: DecisionForm, today: string): Record<string, string> {
  const fined = form.outcome === "penalised";
  return compact({
    outcome: form.outcome ? undefined : "Choose how it ended",
    decidedOn: pastDateProblem(form.decidedOn, today, "Enter the date"),
    note: textProblem(form.note, NOTE_MAX, "Say what was decided"),
    finePaisa: fined && (form.finePaisa ?? 0) <= 0 ? "Enter the fine" : undefined,
    complainantSharePaisa:
      fined &&
      form.complainantSharePaisa !== null &&
      form.complainantSharePaisa > (form.finePaisa ?? 0)
        ? "The complainant's share is part of the fine"
        : undefined,
  });
}

/** The `POST /consumer-cases/:id/decision` body; money only where the outcome has it. */
export function decisionBody(form: DecisionForm) {
  const fined = form.outcome === "penalised";
  return {
    outcome: form.outcome,
    decidedOn: form.decidedOn,
    note: form.note.trim(),
    finePaisa: fined ? form.finePaisa : null,
    complainantSharePaisa: fined ? form.complainantSharePaisa : null,
    compensationPaisa: hasCompensation(form.outcome) ? form.compensationPaisa : null,
    fileIds: form.files.map((file) => file.id),
  };
}

// Payment -----------------------------------------------------------------------------------------

export interface PaymentForm {
  readonly paidOn: string;
  readonly reference: string;
  readonly expense: Ref | null;
  readonly note: string;
  readonly files: readonly FileDto[];
}

export function emptyPayment(today: string): PaymentForm {
  return { paidOn: today, reference: "", expense: null, note: "", files: [] };
}

export function paymentProblems(form: PaymentForm, today: string): Record<string, string> {
  return compact({
    paidOn: pastDateProblem(form.paidOn, today, "Enter the date"),
    reference: textProblem(form.reference, NAME_MAX, "Enter the challan or receipt number"),
    note:
      form.note.trim().length > PAYMENT_NOTE_MAX
        ? `At most ${PAYMENT_NOTE_MAX} characters`
        : undefined,
  });
}

/** The `POST /consumer-cases/:id/payment` body. */
export function paymentBody(form: PaymentForm) {
  return {
    paidOn: form.paidOn,
    reference: form.reference.trim(),
    expenseId: form.expense?.id ?? null,
    note: form.note.trim() || null,
    fileIds: form.files.map((file) => file.id),
  };
}
