import {
  CREDIT_TRANSFER_CLAIM_STATUS_LABELS,
  formatBDT,
  paisa,
  type CreateCreditTransferClaimBody,
  type CreditRepaymentAttemptDto,
  type CreditRepaymentPageDto,
  type CreditRepaymentSource,
  type CreditTransferClaimStatus,
  type Paisa,
  type PaymentIntentProvider,
  type RepaymentBankAccount,
} from "@supershop/shared";

/**
 * CRD-19 (D-201): a credit customer pays their dues from far away — by bKash, Nagad, card or
 * Bangla QR, or by a bank transfer the shop checks. The server decides every amount; these
 * helpers only check the form for a quick answer and word what came back.
 */

/** How each way to pay reads to the customer. */
export const REPAY_PROVIDER_LABELS: Readonly<Record<PaymentIntentProvider, string>> = {
  bkash: "bKash",
  nagad: "Nagad",
  sslcommerz: "Card or bank",
  bangla_qr: "Bangla QR",
};

export const REPAY_PROVIDER_HINTS: Readonly<Record<PaymentIntentProvider, string>> = {
  bkash: "Opens bKash to pay.",
  nagad: "Opens Nagad to pay.",
  sslcommerz: "Visa, Mastercard, Amex or internet banking.",
  bangla_qr: "Scan with any bank or wallet app.",
};

export const CLAIM_STATUS_TONES: Readonly<
  Record<CreditTransferClaimStatus, "warning" | "success" | "destructive">
> = {
  pending: "warning",
  verified: "success",
  rejected: "destructive",
};

/** The staff list's words for each status (the customer sees the shared labels). */
export const STAFF_CLAIM_STATUS_LABELS: Readonly<Record<CreditTransferClaimStatus, string>> = {
  pending: "To check",
  verified: "Verified",
  rejected: "Rejected",
};

export const CLAIM_SOURCE_LABELS: Readonly<Record<CreditRepaymentSource, string>> = {
  statement_link: "Statement link",
  app: "Online account",
};

export { CREDIT_TRANSFER_CLAIM_STATUS_LABELS };

type Limits = Pick<CreditRepaymentPageDto, "balancePaisa" | "minPaisa">;

/** Why an amount cannot be paid, or null. The server checks again with the balance it has then. */
export function amountProblem(amount: Paisa | null, limits: Limits): string | null {
  if (amount === null || amount <= 0) return "Enter the amount to pay";
  if (amount > limits.balancePaisa)
    return `You owe ${formatBDT(paisa(limits.balancePaisa))}. Pay that or less`;
  if (amount < limits.minPaisa) return `Pay at least ${formatBDT(paisa(limits.minPaisa))}`;
  return null;
}

/** The body to start paying: the whole balance is sent as no amount, so it is what is owed then. */
export function startBody(
  id: string,
  provider: PaymentIntentProvider,
  amount: Paisa | null,
  limits: Limits,
): { id: string; provider: PaymentIntentProvider; amountPaisa: number | null } {
  return {
    id,
    provider,
    amountPaisa: amount === null || amount === limits.balancePaisa ? null : amount,
  };
}

export interface ClaimForm {
  readonly amountPaisa: Paisa | null;
  readonly bankName: string;
  readonly reference: string;
  readonly transferredOn: string;
  readonly note: string;
  readonly slip: { readonly id: string; readonly name: string } | null;
}

export function emptyClaim(today: string, balancePaisa: number): ClaimForm {
  return {
    amountPaisa: paisa(balancePaisa),
    bankName: "",
    reference: "",
    transferredOn: today,
    note: "",
    slip: null,
  };
}

export type ClaimProblems = Partial<
  Record<"amountPaisa" | "bankName" | "reference" | "transferredOn", string>
>;

export function claimProblems(form: ClaimForm, limits: Limits, today: string): ClaimProblems {
  const amount = amountProblem(form.amountPaisa, limits);
  return {
    ...(amount ? { amountPaisa: amount } : {}),
    ...(form.bankName.trim() ? {} : { bankName: "Enter the bank you sent it from" }),
    ...(form.reference.trim()
      ? {}
      : { reference: "Enter the transaction reference on your receipt" }),
    ...dayProblem(form.transferredOn, today),
  };
}

function dayProblem(day: string, today: string): ClaimProblems {
  if (day === "") return { transferredOn: "Enter the day you sent it" };
  if (day > today) return { transferredOn: "The day cannot be in the future" };
  return {};
}

export function claimBody(form: ClaimForm, id: string): CreateCreditTransferClaimBody {
  return {
    id,
    amountPaisa: form.amountPaisa ?? 0,
    bankName: form.bankName.trim(),
    reference: form.reference.trim(),
    transferredOn: form.transferredOn,
    slipFileId: form.slip?.id ?? null,
    note: form.note.trim() || null,
  };
}

/** The bank account as label and value rows, the routing number only when there is one. */
export function bankAccountRows(account: RepaymentBankAccount): [string, string][] {
  const rows: [string, string][] = [
    ["Bank", account.bankName],
    ["Branch", account.branchName],
    ["Account name", account.accountName],
    ["Account number", account.accountNumber],
  ];
  return account.routingNumber ? [...rows, ["Routing number", account.routingNumber]] : rows;
}

type Attempt = Pick<
  CreditRepaymentAttemptDto,
  "status" | "provider" | "appliedPaisa" | "returnedPaisa" | "failureReason" | "amountPaisa"
>;

export type AttemptStage = "waiting" | "paid" | "failed";

const STAGES: Readonly<Record<CreditRepaymentAttemptDto["status"], AttemptStage>> = {
  created: "waiting",
  pending: "waiting",
  /** A hold (ONL-23) is not money taken yet. */
  authorized: "waiting",
  paid: "paid",
  refunded: "paid",
  partially_refunded: "paid",
  failed: "failed",
  cancelled: "failed",
  expired: "failed",
};

export function attemptStage(attempt: Pick<CreditRepaymentAttemptDto, "status">): AttemptStage {
  return STAGES[attempt.status];
}

/** The headline and the sentence under it for one attempt, as the customer reads it. */
export function attemptText(attempt: Attempt): { title: string; text: string } {
  const stage = attemptStage(attempt);
  if (stage === "waiting")
    return {
      title: "Waiting for your payment",
      text:
        attempt.provider === "bangla_qr"
          ? "Scan the code and pay. This page updates when the money arrives."
          : "Finish paying on the payment page. This page updates when the money arrives.",
    };
  if (stage === "failed")
    return {
      title: "The payment did not go through",
      text: attempt.failureReason ?? "Nothing was taken. You can try again.",
    };
  const applied = `${formatBDT(paisa(attempt.appliedPaisa))} is taken off your dues.`;
  if (attempt.returnedPaisa <= 0)
    return { title: "Thank you, your payment is received", text: applied };
  const back =
    attempt.provider === "bangla_qr" ? "to the wallet you paid from" : "the way you paid";
  return {
    title: "Thank you, your payment is received",
    text: `${applied} ${formatBDT(paisa(attempt.returnedPaisa))} more than you owed is returned ${back}.`,
  };
}

/** The attempt still waiting with a page or a code to pay, newest first; null when none. */
export function openAttempt(
  attempts: readonly CreditRepaymentAttemptDto[],
): CreditRepaymentAttemptDto | null {
  return (
    attempts.find(
      (attempt) =>
        attemptStage(attempt) === "waiting" &&
        (attempt.redirectUrl !== null || attempt.qrPayload !== null),
    ) ?? null
  );
}

/** How long the page keeps asking about a waiting payment (2 s × 90 = 3 minutes). */
export const POLL_MS = 2000;
const MAX_POLLS = 90;

export function shouldPoll(
  attempt: Pick<CreditRepaymentAttemptDto, "status"> | null | undefined,
  polls: number,
): boolean {
  return (
    attempt !== null &&
    attempt !== undefined &&
    attemptStage(attempt) === "waiting" &&
    polls < MAX_POLLS
  );
}
