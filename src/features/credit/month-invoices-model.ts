import type { CreditMonthInvoiceDto } from "@supershop/shared";

/**
 * CRD-23 (D-199): the monthly consolidated invoice for credit accounts. It is issued once for a
 * month that has ended and never changes; each sale keeps its own Mushak-6.3 tax invoice.
 */

const MONTHS_IN_YEAR = 12;
const MONTH_DIGITS = 2;
/** `YYYY-MM` is the first seven characters of a `YYYY-MM-DD` date. */
const YEAR_MONTH = 7;

/** The month before `today`'s (`YYYY-MM-DD` → `YYYY-MM`): the latest month that has ended. */
export function lastEndedMonth(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const previousYear = month === 1 ? year - 1 : year;
  const previousMonth = month === 1 ? MONTHS_IN_YEAR : month - 1;
  return `${previousYear}-${String(previousMonth).padStart(MONTH_DIGITS, "0")}`;
}

/** The `count` months that have ended, newest first (`today` is `YYYY-MM-DD`). */
export function recentMonths(today: string, count: number): string[] {
  return Array.from({ length: count }).reduce<string[]>(
    (months) => [...months, lastEndedMonth(`${months.at(-1) ?? today.slice(0, YEAR_MONTH)}-01`)],
    [],
  );
}

export interface IssueForm {
  readonly customerId: string;
  readonly period: string;
}

/** Problems by field; empty when the invoice can be asked for. */
export function issueProblems(
  form: IssueForm,
  today: string,
): Partial<Record<keyof IssueForm, string>> {
  const problems: Partial<Record<keyof IssueForm, string>> = {};
  if (!form.customerId) problems.customerId = "Choose the customer";
  if (!form.period) problems.period = "Choose the month";
  else if (form.period > lastEndedMonth(today))
    problems.period = "Only a month that has ended can be invoiced";
  return problems;
}

export interface MovementRow {
  readonly label: string;
  readonly amountPaisa: number;
  /** Shown as taking away from what is owed. */
  readonly less: boolean;
  readonly total: boolean;
}

/** The month's account, opening to closing, as the invoice prints it. */
export function movementRows(account: CreditMonthInvoiceDto["account"]): MovementRow[] {
  return [
    {
      label: "Owed at the start of the month",
      amountPaisa: account.openingBalancePaisa,
      less: false,
      total: true,
    },
    { label: "Credit sales", amountPaisa: account.salesPaisa, less: false, total: false },
    { label: "Returns", amountPaisa: account.returnsPaisa, less: true, total: false },
    { label: "Payments", amountPaisa: account.paymentsPaisa, less: true, total: false },
    { label: "Other changes", amountPaisa: account.otherPaisa, less: false, total: false },
    {
      label: "Owed at the end of the month",
      amountPaisa: account.closingBalancePaisa,
      less: false,
      total: true,
    },
  ].filter((row) => row.total || row.amountPaisa !== 0);
}
