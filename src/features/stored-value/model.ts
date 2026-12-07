/**
 * Pure helpers of the gift card and wallet screens (task 7.7, MKT-05, MKT-06, D-169): forms checked
 * like the API, card numbers, totals through the shared money functions, and what a status allows.
 */
import {
  addPaisa,
  adjustGiftCardBodySchema,
  giftCardCodeSchema,
  issueComplimentaryGiftCardBodySchema,
  paisa,
  sellGiftCardsBodySchema,
  subtractPaisa,
  walletAdjustBodySchema,
  walletTopupBodySchema,
  walletWithdrawBodySchema,
  type CollectionMethod,
  type GiftCardStatus,
  type Paisa,
} from "@supershop/shared";

export type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export const GIFT_CARD_STATUS_TONES: Readonly<Record<GiftCardStatus, Tone>> = {
  inactive: "neutral",
  active: "success",
  blocked: "destructive",
  expired: "warning",
};

const GROUP = 4;

/** "1234567890123456" → "1234 5678 9012 3456", for reading a number out. */
export function formatCardNumber(code: string): string {
  const digits = code.replace(/\D/g, "");
  return Array.from({ length: Math.ceil(digits.length / GROUP) }, (_, index) =>
    digits.slice(index * GROUP, (index + 1) * GROUP),
  ).join(" ");
}

/** The digits of a typed or scanned number, or the API's message for it. */
export function readCardNumber(text: string): { code: string } | { problem: string } {
  const parsed = giftCardCodeSchema.safeParse(text);
  return parsed.success
    ? { code: parsed.data }
    : { problem: parsed.error.issues[0]?.message ?? "Check the number" };
}

/** Block an active card, unblock a blocked one; nothing else by hand. */
export function cardAction(status: GiftCardStatus): "block" | "unblock" | null {
  if (status === "active") return "block";
  if (status === "blocked") return "unblock";
  return null;
}

export type Direction = "add" | "remove";

/** A signed amount from a direction and a positive amount. */
export const signed = (direction: Direction, amount: Paisa): Paisa =>
  direction === "add" ? amount : subtractPaisa(paisa(0), amount);

type Issues = readonly { path: readonly PropertyKey[]; message: string }[];

/** The first message per top-level field, renamed to the form's field names. */
function problemsOf(issues: Issues, rename: Readonly<Record<string, string>> = {}) {
  return issues.reduce<Record<string, string>>((problems, issue) => {
    const key = String(issue.path[0] ?? "form");
    const field = rename[key] ?? key;
    return field in problems ? problems : { ...problems, [field]: issue.message };
  }, {});
}

// Selling cards at the counter -------------------------------------------------------------------

export interface SaleLine {
  readonly key: string;
  /** A printed card from stock, or a new e-card. */
  readonly kind: "printed" | "ecard";
  readonly code: string;
  readonly amount: Paisa | null;
}

export interface SaleForm {
  readonly lines: readonly SaleLine[];
  readonly customerId: string | null;
  readonly method: CollectionMethod;
  readonly reference: string;
  readonly notes: string;
}

export const newSaleLine = (key: string): SaleLine => ({
  key,
  kind: "ecard",
  code: "",
  amount: null,
});

export const emptySaleForm = (key: string): SaleForm => ({
  lines: [newSaleLine(key)],
  customerId: null,
  method: "cash",
  reference: "",
  notes: "",
});

export const saleTotal = (lines: readonly SaleLine[]): Paisa =>
  addPaisa(...lines.map((line) => line.amount ?? paisa(0)));

export function saleBody(form: SaleForm, id: string) {
  return {
    id,
    cards: form.lines.map((line) => ({
      code: line.kind === "printed" ? line.code.replace(/[\s-]/g, "") : null,
      amountPaisa: line.amount ?? 0,
    })),
    customerId: form.customerId,
    method: form.method,
    reference: form.reference.trim() || null,
    notes: form.notes.trim() || null,
  };
}

export interface SaleProblems {
  readonly lines: Readonly<Record<number, { code?: string; amount?: string }>>;
  readonly reference?: string;
  readonly form?: string;
}

export function saleProblems(form: SaleForm, id: string): SaleProblems {
  const lines = form.lines.reduce<Record<number, { code?: string; amount?: string }>>(
    (found, line, index) => {
      const code =
        line.kind === "printed"
          ? "problem" in readCardNumber(line.code)
            ? "Scan or type the 16-digit card number"
            : undefined
          : undefined;
      const amount =
        line.amount === null || line.amount <= 0 ? "Enter the amount to load" : undefined;
      return code || amount ? { ...found, [index]: { code, amount } } : found;
    },
    {},
  );
  const duplicate = form.lines.findIndex(
    (line, index) =>
      line.kind === "printed" &&
      line.code.trim() !== "" &&
      form.lines.findIndex(
        (other) =>
          other.kind === "printed" &&
          other.code.replace(/\D/g, "") === line.code.replace(/\D/g, ""),
      ) !== index,
  );
  if (duplicate >= 0)
    lines[duplicate] = { ...lines[duplicate], code: "This card is in the list twice" };
  if (Object.keys(lines).length > 0) return { lines };
  const parsed = sellGiftCardsBodySchema.safeParse(saleBody(form, id));
  if (parsed.success) return { lines: {} };
  const found = problemsOf(parsed.error.issues);
  return {
    lines: {},
    reference: found.reference,
    form: found.reference ? undefined : Object.values(found)[0],
  };
}

export const hasSaleProblems = (problems: SaleProblems) =>
  Object.keys(problems.lines).length > 0 || Boolean(problems.reference) || Boolean(problems.form);

// Back office --------------------------------------------------------------------------------------

export interface ComplimentaryForm {
  readonly printed: boolean;
  readonly code: string;
  readonly amount: Paisa | null;
  readonly customerId: string | null;
  readonly reason: string;
}

export const emptyComplimentaryForm = (): ComplimentaryForm => ({
  printed: false,
  code: "",
  amount: null,
  customerId: null,
  reason: "",
});

export const complimentaryBody = (form: ComplimentaryForm, id: string) => ({
  id,
  code: form.printed ? form.code.replace(/[\s-]/g, "") : null,
  amountPaisa: form.amount ?? 0,
  customerId: form.customerId,
  reason: form.reason.trim(),
});

export function complimentaryProblems(form: ComplimentaryForm, id: string) {
  const parsed = issueComplimentaryGiftCardBodySchema.safeParse(complimentaryBody(form, id));
  return parsed.success ? {} : problemsOf(parsed.error.issues, { amountPaisa: "amount" });
}

export interface AdjustForm {
  readonly direction: Direction;
  readonly amount: Paisa | null;
  readonly reason: string;
}

export const emptyAdjustForm = (): AdjustForm => ({ direction: "add", amount: null, reason: "" });

export const cardAdjustBody = (form: AdjustForm, id: string) => ({
  id,
  amountPaisa: signed(form.direction, form.amount ?? paisa(0)),
  reason: form.reason.trim(),
});

export function cardAdjustProblems(form: AdjustForm, id: string) {
  const parsed = adjustGiftCardBodySchema.safeParse(cardAdjustBody(form, id));
  return parsed.success ? {} : problemsOf(parsed.error.issues, { amountPaisa: "amount" });
}

// Wallet -------------------------------------------------------------------------------------------

export interface MoneyMoveForm {
  readonly method: CollectionMethod;
  readonly amount: Paisa | null;
  readonly reference: string;
  /** A note for a top-up; the reason for a payout. */
  readonly text: string;
}

export const emptyMoneyMoveForm = (): MoneyMoveForm => ({
  method: "cash",
  amount: null,
  reference: "",
  text: "",
});

export const topupBody = (form: MoneyMoveForm, id: string, customerId: string) => ({
  id,
  customerId,
  method: form.method,
  amountPaisa: form.amount ?? 0,
  reference: form.reference.trim() || null,
  notes: form.text.trim() || null,
});

export const withdrawBody = (form: MoneyMoveForm, id: string, customerId: string) => ({
  id,
  customerId,
  method: form.method,
  amountPaisa: form.amount ?? 0,
  reference: form.reference.trim() || null,
  reason: form.text.trim(),
});

const MOVE_FIELDS = { amountPaisa: "amount", notes: "text", reason: "text" } as const;

export function topupProblems(form: MoneyMoveForm, id: string, customerId: string) {
  const parsed = walletTopupBodySchema.safeParse(topupBody(form, id, customerId));
  return parsed.success ? {} : problemsOf(parsed.error.issues, MOVE_FIELDS);
}

export function withdrawProblems(form: MoneyMoveForm, id: string, customerId: string) {
  const parsed = walletWithdrawBodySchema.safeParse(withdrawBody(form, id, customerId));
  return parsed.success ? {} : problemsOf(parsed.error.issues, MOVE_FIELDS);
}

/** Room left under the wallet's limit (never below zero). */
export function roomLeft(balance: Paisa, max: Paisa): Paisa {
  const room = subtractPaisa(max, balance);
  return room > 0 ? room : paisa(0);
}

export interface WalletAdjustForm extends AdjustForm {
  readonly kind: "cashback" | "adjust";
}

export const emptyWalletAdjustForm = (): WalletAdjustForm => ({
  ...emptyAdjustForm(),
  kind: "cashback",
});

export const walletAdjustBody = (form: WalletAdjustForm, id: string, customerId: string) => ({
  id,
  customerId,
  kind: form.kind,
  // Cashback only adds.
  amountPaisa: signed(form.kind === "cashback" ? "add" : form.direction, form.amount ?? paisa(0)),
  reason: form.reason.trim(),
});

export function walletAdjustProblems(form: WalletAdjustForm, id: string, customerId: string) {
  const parsed = walletAdjustBodySchema.safeParse(walletAdjustBody(form, id, customerId));
  return parsed.success ? {} : problemsOf(parsed.error.issues, { amountPaisa: "amount" });
}

// Ledger rows -------------------------------------------------------------------------------------

/** Where a ledger row's source document opens, if it has a page. */
export function refHref(
  ref: { readonly type: string; readonly id: string } | null,
  ledger: "card" | "wallet",
): string | null {
  if (!ref) return null;
  switch (ref.type) {
    case "stored_value":
      return ledger === "card" ? `/gift-cards/sales/${ref.id}` : `/wallets/transactions/${ref.id}`;
    case "sale":
    case "sale_void":
      return `/sales/${ref.id}`;
    case "sale_return":
      return `/sales/returns/${ref.id}`;
    default:
      return null;
  }
}

/** Codes of a printed batch as a CSV for the printer: one number per row, grouped for reading. */
export const batchRows = (codes: readonly string[]) =>
  codes.map((code, index) => ({ serial: index + 1, number: formatCardNumber(code), digits: code }));
