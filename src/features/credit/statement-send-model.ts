import { MAX_SENT_STATEMENT_DAYS } from "@supershop/shared";

/**
 * D-203: staff send a customer their statement link by SMS now. The period defaults to the 1st of
 * last month through today; the server checks it again.
 */

const MS_PER_DAY = 86_400_000;
const DECEMBER = 12;
const YEAR_END = "YYYY".length;
const MONTH_START = "YYYY-".length;
const MONTH_END = "YYYY-MM".length;
const MONTH_DIGITS = 2;

/** The 1st of the month before `today` (`YYYY-MM-DD`). */
export function firstOfLastMonth(today: string): string {
  const year = Number(today.slice(0, YEAR_END));
  const month = Number(today.slice(MONTH_START, MONTH_END));
  const [y, m] = month === 1 ? [year - 1, DECEMBER] : [year, month - 1];
  return `${y}-${String(m).padStart(MONTH_DIGITS, "0")}-01`;
}

export interface SendForm {
  readonly from: string;
  readonly to: string;
}

export function defaultSendForm(today: string): SendForm {
  return { from: firstOfLastMonth(today), to: today };
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY;

export function sendProblems(
  form: SendForm,
  today: string,
): Partial<Record<keyof SendForm, string>> {
  if (form.from === "") return { from: "Enter the first day" };
  if (form.to === "") return { to: "Enter the last day" };
  if (form.to > today) return { to: "Not after today" };
  if (form.from > form.to) return { from: "Not after the last day" };
  if (dayNumber(form.to) - dayNumber(form.from) >= MAX_SENT_STATEMENT_DAYS)
    return { from: `At most ${MAX_SENT_STATEMENT_DAYS} days` };
  return {};
}
