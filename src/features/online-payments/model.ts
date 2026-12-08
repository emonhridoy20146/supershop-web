/**
 * Online payments in the back office (task 7.19 on 7.8: INT-01, INT-02, PAY-07, D-170): what
 * a payment can still give back, the manual refund form, and the gateway settlement being keyed
 * or pasted from the gateway's payout file. Pure; the screens call these.
 */
import {
  addPaisa,
  paisa,
  parseTaka,
  subtractPaisa,
  type Paisa,
  type PaymentIntentDto,
  type PaymentIntentProvider,
  type PaymentRefundStatus as RefundStatus,
  type PaymentSettlementStatus as SettlementStatus,
  type SettlementLineMatch as LineMatch,
} from "@supershop/shared";

/** What can still be sent back through the gateway: paid, less what is refunded or on its way. */
export function refundableOf(intent: PaymentIntentDto): Paisa {
  if (intent.status !== "paid" && intent.status !== "partially_refunded") return paisa(0);
  if (intent.provider === "bangla_qr") return paisa(0);
  const left = subtractPaisa(paisa(intent.amountPaisa), paisa(intent.refundedPaisa));
  return left > 0 ? left : paisa(0);
}

/** Why the refund action is not offered, or null when it is. */
export function refundBlocked(intent: PaymentIntentDto): string | null {
  if (intent.provider === "bangla_qr")
    return "Bangla QR is not refunded through the acquirer: refund it at the counter.";
  if (intent.status !== "paid" && intent.status !== "partially_refunded")
    return "Only a paid payment can be refunded.";
  if (refundableOf(intent) <= 0) return "Everything paid is refunded or on its way back.";
  return null;
}

export interface RefundForm {
  readonly amount: Paisa | null;
  readonly reason: string;
}

/** Starts with everything that is left, the usual case. */
export const emptyRefundForm = (intent: PaymentIntentDto): RefundForm => ({
  amount: refundableOf(intent) > 0 ? refundableOf(intent) : null,
  reason: "",
});

const REASON_MAX = 200;

function amountOf(text: string): Paisa | null {
  try {
    return parseTaka(text);
  } catch {
    return null;
  }
}

export function refundProblems(form: RefundForm, intent: PaymentIntentDto): Record<string, string> {
  const problems: Record<string, string> = {};
  const amount = form.amount;
  const left = refundableOf(intent);
  if (amount === null || amount <= 0) problems.amount = "Enter the amount to refund";
  else if (amount > left) problems.amount = "More than is left to refund";
  if (form.reason.trim() === "") problems.reason = "Say why the money goes back";
  else if (form.reason.trim().length > REASON_MAX) problems.reason = "At most 200 characters";
  return problems;
}

export const refundBody = (form: RefundForm, id: string) => ({
  id,
  amountPaisa: form.amount ?? 0,
  reason: form.reason.trim(),
});

// Settlements (PAY-07) ---------------------------------------------------------------------------

export interface SettlementLineForm {
  readonly key: string;
  readonly transactionId: string;
  /** Negative for a refund the gateway took back. */
  readonly amount: Paisa | null;
  /** Empty is no fee. */
  readonly fee: Paisa | null;
}

export interface SettlementForm {
  readonly provider: PaymentIntentProvider | "";
  readonly settledOn: string;
  readonly reference: string;
  readonly cashAccountId: string;
  readonly net: Paisa | null;
  readonly note: string;
  readonly lines: readonly SettlementLineForm[];
}

export const emptySettlementLine = (key: string): SettlementLineForm => ({
  key,
  transactionId: "",
  amount: null,
  fee: null,
});

export const emptySettlementForm = (today: string, key: string): SettlementForm => ({
  provider: "",
  settledOn: today,
  reference: "",
  cashAccountId: "",
  net: null,
  note: "",
  lines: [emptySettlementLine(key)],
});

/** A line nobody has typed into yet: left out of the settlement. */
const blankLine = (line: SettlementLineForm) =>
  line.transactionId.trim() === "" && line.amount === null && line.fee === null;

export interface SettlementTotals {
  readonly gross: Paisa;
  readonly fees: Paisa;
  /** Gross less fees: what should have reached the bank. */
  readonly expectedNet: Paisa;
  /** Lines whose amounts can be read. */
  readonly counted: number;
}

export function settlementTotals(lines: readonly SettlementLineForm[]): SettlementTotals {
  const read = lines.filter((line) => !blankLine(line) && line.amount !== null);
  const gross = addPaisa(...read.map((line) => line.amount ?? paisa(0)));
  const fees = addPaisa(...read.map((line) => line.fee ?? paisa(0)));
  return { gross, fees, expectedNet: subtractPaisa(gross, fees), counted: read.length };
}

const LINE_MAX = 5000;
const ID_MAX = 60;

export function settlementProblems(form: SettlementForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.provider === "") problems.provider = "Choose the gateway";
  if (form.settledOn === "") problems.settledOn = "Enter the day the money arrived";
  if (form.reference.trim() === "") problems.reference = "Enter the gateway's settlement reference";
  if (form.cashAccountId === "") problems.cashAccountId = "Choose the bank account";
  const net = form.net;
  if (net === null) problems.net = "Enter what the bank statement shows";
  const lines = form.lines.filter((line) => !blankLine(line));
  if (lines.length === 0) problems.lines = "Add the settlement's lines";
  if (lines.length > LINE_MAX) problems.lines = "At most 5,000 lines in one settlement";
  const seen = new Set<string>();
  lines.forEach((line) => {
    const id = line.transactionId.trim().toUpperCase();
    const amount = line.amount;
    const fee = line.fee ?? paisa(0);
    if (id === "" || id.length > ID_MAX)
      problems[`line.${line.key}.transactionId`] = "Enter the transaction id";
    else if (seen.has(id)) problems[`line.${line.key}.transactionId`] = "Listed twice";
    seen.add(id);
    if (amount === null || amount === 0) problems[`line.${line.key}.amount`] = "Enter the amount";
    if (fee < 0) problems[`line.${line.key}.fee`] = "A fee is zero or more";
  });
  if (!problems.lines && Object.keys(problems).some((key) => key.startsWith("line.")))
    problems.lines = "Some lines need fixing";
  if (net !== null && !problems.lines) {
    const { expectedNet } = settlementTotals(lines);
    if (net !== expectedNet) problems.net = "Does not equal the lines' amounts less their fees";
  }
  return problems;
}

export function settlementBody(form: SettlementForm, id: string) {
  const lines = form.lines.filter((line) => !blankLine(line));
  return {
    id,
    provider: form.provider,
    settledOn: form.settledOn,
    reference: form.reference.trim(),
    cashAccountId: form.cashAccountId,
    netPaisa: form.net ?? 0,
    lines: lines.map((line) => ({
      transactionId: line.transactionId.trim(),
      amountPaisa: line.amount ?? 0,
      feePaisa: line.fee ?? 0,
    })),
    note: form.note.trim() || null,
  };
}

/**
 * A tab or a semicolon between the columns of a pasted row: "TX1\t500.00\t9.25" and
 * "TX1;500;9" split, "TX1 500" does not. https://regex101.com/?regex=%5Ct%7C%3B
 */
const STRONG_SEPARATOR = /\t|;/;

/**
 * A line break, Windows or Unix: "a\r\nb" and "a\nb" split, "a b" does not.
 * https://regex101.com/?regex=%5Cr%3F%5Cn
 */
const LINE_BREAK = /\r?\n/;

export interface PastedLines {
  readonly lines: readonly Omit<SettlementLineForm, "key">[];
  /** Row numbers (from 1) that could not be read. */
  readonly skipped: readonly number[];
}

function splitRow(row: string): string[] {
  if (STRONG_SEPARATOR.test(row)) return row.split(STRONG_SEPARATOR).map((cell) => cell.trim());
  // Commas only when they cannot be thousands separators: two or three plain cells.
  return row.split(",").map((cell) => cell.trim());
}

/**
 * Rows copied from the gateway's payout sheet: transaction id, amount and (optionally) fee per
 * row, separated by tabs (a spreadsheet copy), semicolons or commas. A heading row and rows that
 * cannot be read are skipped and reported.
 */
export function parsePastedLines(text: string): PastedLines {
  const lines: Omit<SettlementLineForm, "key">[] = [];
  const skipped: number[] = [];
  text.split(LINE_BREAK).forEach((row, index) => {
    if (row.trim() === "") return;
    const [transactionId = "", amount = "", fee = "", ...rest] = splitRow(row);
    const readable =
      rest.length === 0 &&
      transactionId !== "" &&
      amountOf(amount) !== null &&
      (fee === "" || amountOf(fee) !== null);
    const paid = amountOf(amount);
    if (readable && paid !== null)
      lines.push({ transactionId, amount: paid, fee: fee === "" ? null : amountOf(fee) });
    else skipped.push(index + 1);
  });
  return { lines, skipped };
}

/** Today in Dhaka as yyyy-mm-dd: the business date the API uses. */
export function dhakaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
}

/** The first day of the month `today` is in: the reconciliation's default start. */
export const monthStart = (today: string): string => `${today.slice(0, "yyyy-mm".length)}-01`;

// Status colours ---------------------------------------------------------------------------------

type Tone = "neutral" | "primary" | "success" | "warning" | "destructive" | "info";

export const INTENT_STATUS_TONES: Readonly<Record<PaymentIntentDto["status"], Tone>> = {
  created: "neutral",
  pending: "info",
  authorized: "info",
  paid: "success",
  failed: "destructive",
  cancelled: "neutral",
  expired: "warning",
  refunded: "neutral",
  partially_refunded: "warning",
};

export const REFUND_STATUS_TONES: Readonly<Record<RefundStatus, Tone>> = {
  requested: "info",
  processing: "info",
  succeeded: "success",
  failed: "destructive",
};

export const SETTLEMENT_STATUS_TONES: Readonly<Record<SettlementStatus, Tone>> = {
  draft: "warning",
  posted: "success",
  cancelled: "neutral",
};

export const LINE_MATCH_TONES: Readonly<Record<LineMatch, Tone>> = {
  payment: "success",
  refund: "success",
  unmatched: "destructive",
  amount_mismatch: "destructive",
  duplicate: "warning",
  // PAY-11 (D-203): paid to another outlet's sub-merchant; a dispute's debit matched.
  outlet_mismatch: "destructive",
  dispute: "info",
};

/** A line the gateway paid that our records do not explain. */
export const isException = (match: LineMatch): boolean =>
  match === "unmatched" ||
  match === "amount_mismatch" ||
  match === "duplicate" ||
  match === "outlet_mismatch";
