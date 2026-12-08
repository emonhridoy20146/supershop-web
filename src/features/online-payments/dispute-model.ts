import {
  addBusinessDays,
  businessDaysBetween,
  formatBDT,
  MAX_DISPUTE_EVIDENCE_FILES,
  paisa,
  subtractPaisa,
  type Paisa,
  type PaymentDisputeDto,
  type PaymentDisputeReason,
  type PaymentDisputeStatus,
  type PaymentIntentDto,
  type PaymentIntentProvider,
} from "@supershop/shared";

/**
 * PAY-11 (D-203): payment disputes (chargebacks) and the acquirer's settlement file. The server
 * checks every amount again; these helpers give a quick answer on the form and word the result.
 */

export const DISPUTE_STATUS_TONES: Readonly<
  Record<PaymentDisputeStatus, "warning" | "info" | "success" | "destructive">
> = {
  open: "warning",
  responded: "info",
  won: "success",
  lost: "destructive",
};

/** Paid payments can be disputed (a part-refunded one for what is left). */
export function disputable(intent: Pick<PaymentIntentDto, "status">): boolean {
  return intent.status === "paid" || intent.status === "partially_refunded";
}

/** The most a new dispute can be for, before other disputes (the server knows those). */
export function disputeMax(intent: Pick<PaymentIntentDto, "amountPaisa" | "refundedPaisa">): Paisa {
  const left = subtractPaisa(paisa(intent.amountPaisa), paisa(intent.refundedPaisa));
  return left > 0 ? left : paisa(0);
}

export const isLive = (status: PaymentDisputeStatus): boolean =>
  status === "open" || status === "responded";

/** "Answer by 12 Dec 2026 · 3 days left", "2 days late", or the outcome once closed. */
export function deadlineText(
  dispute: Pick<PaymentDisputeDto, "status" | "respondBy">,
  today: string,
  formatDay: (day: string) => string,
): string {
  const day = formatDay(dispute.respondBy);
  if (!isLive(dispute.status)) return `Deadline was ${day}`;
  const left = businessDaysBetween(today, dispute.respondBy);
  if (left < 0) return `Answer by ${day} · ${-left} day${left === -1 ? "" : "s"} late`;
  if (left === 0) return `Answer by ${day} · today`;
  return `Answer by ${day} · ${left} day${left === 1 ? "" : "s"} left`;
}

// Recording a dispute -----------------------------------------------------------------------------

export interface OpenDisputeForm {
  readonly caseReference: string;
  readonly reason: PaymentDisputeReason | "";
  readonly amountPaisa: Paisa | null;
  readonly openedOn: string;
  readonly respondBy: string;
  readonly note: string;
}

/** Answering time acquirers usually give. */
const DEFAULT_ANSWER_DAYS = 7;

export function emptyDispute(max: Paisa, today: string): OpenDisputeForm {
  return {
    caseReference: "",
    reason: "",
    amountPaisa: max,
    openedOn: today,
    respondBy: addBusinessDays(today, DEFAULT_ANSWER_DAYS),
    note: "",
  };
}

export type OpenDisputeProblems = Partial<Record<keyof OpenDisputeForm, string>>;

export function openDisputeProblems(
  form: OpenDisputeForm,
  max: Paisa,
  today: string,
): OpenDisputeProblems {
  return {
    ...(form.caseReference.trim() ? {} : { caseReference: "Enter the acquirer's case number" }),
    ...(form.reason ? {} : { reason: "Choose what the payer says" }),
    ...disputeAmountProblem(form.amountPaisa, max),
    ...openedProblem(form.openedOn, today),
    ...respondByProblem(form),
  };
}

function disputeAmountProblem(amount: Paisa | null, max: Paisa): OpenDisputeProblems {
  if (amount === null || amount <= 0) return { amountPaisa: "Enter the disputed amount" };
  if (amount > max) return { amountPaisa: `At most ${formatBDT(max)} of this payment is left` };
  return {};
}

function openedProblem(day: string, today: string): OpenDisputeProblems {
  if (day === "") return { openedOn: "Enter the day it was opened" };
  if (day > today) return { openedOn: "The day cannot be in the future" };
  return {};
}

function respondByProblem(form: OpenDisputeForm): OpenDisputeProblems {
  if (form.respondBy === "") return { respondBy: "Enter the acquirer's deadline" };
  if (form.openedOn !== "" && form.respondBy < form.openedOn)
    return { respondBy: "The deadline cannot be before the dispute opened" };
  return {};
}

export function openDisputeBody(form: OpenDisputeForm, id: string, intentId: string) {
  return {
    id,
    intentId,
    caseReference: form.caseReference.trim(),
    reason: form.reason,
    amountPaisa: form.amountPaisa ?? 0,
    openedOn: form.openedOn,
    respondBy: form.respondBy,
    note: form.note.trim() || null,
  };
}

// Answering ---------------------------------------------------------------------------------------

export interface EvidenceFile {
  readonly id: string;
  readonly name: string;
}

export interface RespondForm {
  readonly response: string;
  readonly evidence: readonly EvidenceFile[];
}

export function respondProblems(form: RespondForm): { response?: string; evidence?: string } {
  return {
    ...(form.response.trim() ? {} : { response: "Write what you told the acquirer" }),
    ...(form.evidence.length > MAX_DISPUTE_EVIDENCE_FILES
      ? { evidence: `At most ${MAX_DISPUTE_EVIDENCE_FILES} files` }
      : {}),
  };
}

export function respondBody(form: RespondForm) {
  return {
    response: form.response.trim(),
    evidenceFileIds: form.evidence.map((file) => file.id),
  };
}

/** Adds an uploaded file once, keeping the order they were added in. */
export function withEvidence(
  evidence: readonly EvidenceFile[],
  file: EvidenceFile,
): readonly EvidenceFile[] {
  return evidence.some((known) => known.id === file.id) ? evidence : [...evidence, file];
}

// The outcome -------------------------------------------------------------------------------------

export interface ResolveForm {
  readonly outcome: "won" | "lost" | "";
  readonly lostPaisa: Paisa | null;
  readonly note: string;
}

export function emptyResolve(amount: number): ResolveForm {
  return { outcome: "", lostPaisa: paisa(amount), note: "" };
}

export type ResolveProblems = Partial<Record<keyof ResolveForm, string>>;

export function resolveProblems(form: ResolveForm, amount: number): ResolveProblems {
  return {
    ...(form.outcome ? {} : { outcome: "Choose won or lost" }),
    ...(form.outcome === "lost" ? lostProblem(form.lostPaisa, amount) : {}),
    ...(form.note.trim() ? {} : { note: "Say what the acquirer decided" }),
  };
}

function lostProblem(lost: Paisa | null, amount: number): ResolveProblems {
  if (lost === null || lost <= 0) return { lostPaisa: "Enter what the acquirer took back" };
  if (lost > amount) return { lostPaisa: `At most the disputed ${formatBDT(paisa(amount))}` };
  return {};
}

export function resolveBody(form: ResolveForm) {
  return {
    outcome: form.outcome,
    note: form.note.trim(),
    ...(form.outcome === "lost" && form.lostPaisa !== null ? { lostPaisa: form.lostPaisa } : {}),
  };
}

// The acquirer's settlement file ------------------------------------------------------------------

export interface ImportForm {
  readonly provider: PaymentIntentProvider;
  readonly settledOn: string;
  readonly reference: string;
  /** "" lands it in the central Bangla QR settlement account. */
  readonly cashAccountId: string;
  /** What the bank credited; null leaves it to the file. */
  readonly netPaisa: Paisa | null;
  readonly note: string;
}

export function emptyImport(today: string): ImportForm {
  return {
    provider: "bangla_qr",
    settledOn: today,
    reference: "",
    cashAccountId: "",
    netPaisa: null,
    note: "",
  };
}

export type ImportProblems = Partial<Record<keyof ImportForm | "file", string>>;

const SETTLEMENT_FILE_TYPES = [".csv", ".xlsx"] as const;
export const SETTLEMENT_FILE_ACCEPT = SETTLEMENT_FILE_TYPES.join(",");

export function importProblems(
  form: ImportForm,
  fileName: string | null,
  options: { readonly today: string; readonly centralAccount: boolean },
): ImportProblems {
  const lower = fileName?.toLowerCase() ?? "";
  return {
    ...(fileName ? {} : { file: "Choose the settlement file" }),
    ...(fileName && !SETTLEMENT_FILE_TYPES.some((type) => lower.endsWith(type))
      ? { file: "Use the CSV or Excel (.xlsx) file the acquirer sends" }
      : {}),
    ...(form.reference.trim() ? {} : { reference: "Enter the settlement or batch reference" }),
    ...(form.settledOn === "" ? { settledOn: "Enter the day it reached the bank" } : {}),
    ...(form.settledOn > options.today ? { settledOn: "The day cannot be in the future" } : {}),
    ...(form.cashAccountId === "" && !(options.centralAccount && form.provider === "bangla_qr")
      ? { cashAccountId: "Choose the bank account it landed in" }
      : {}),
  };
}

/** The multipart fields beside the file; amounts go as whole paisa. */
export function importFields(form: ImportForm, id: string): [string, string][] {
  return [
    ["id", id],
    ["provider", form.provider],
    ["settledOn", form.settledOn],
    ["reference", form.reference.trim()],
    ...(form.cashAccountId ? ([["cashAccountId", form.cashAccountId]] as [string, string][]) : []),
    ...(form.netPaisa === null
      ? []
      : ([["netPaisa", String(form.netPaisa)]] as [string, string][])),
    ...(form.note.trim() ? ([["note", form.note.trim()]] as [string, string][]) : []),
  ];
}
