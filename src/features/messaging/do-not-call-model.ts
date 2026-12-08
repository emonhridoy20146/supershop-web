import {
  DO_NOT_CALL_IMPORT_MAX,
  isBdMobile,
  normalizeBdPhone,
  type DoNotCallImportResultDto,
  type DoNotCallSource,
} from "@supershop/shared";

/**
 * NTF-06 (D-212): the do-not-call list — numbers no promotional message (SMS or WhatsApp) may go
 * to, added one at a time, imported from the national registry or a customer's request list, and
 * taken off with a reason. Removed entries stay for the record.
 */

export const DO_NOT_CALL_PATH = "/settings/sms/do-not-call";

export type DoNotCallStatus = "active" | "removed" | "all";

export const DO_NOT_CALL_STATUS_LABELS: Readonly<Record<DoNotCallStatus, string>> = {
  active: "On the list",
  removed: "Taken off",
  all: "All",
};

export interface AddForm {
  readonly phone: string;
  readonly source: DoNotCallSource;
  readonly reason: string;
}

export const EMPTY_ADD: AddForm = { phone: "", source: "customer", reason: "" };

/** A number typed: a Bangladeshi mobile (calls and promotions go only to mobiles). */
export function addProblems(form: AddForm): Partial<Record<keyof AddForm, string>> {
  if (form.phone.trim() === "") return { phone: "Enter the mobile number" };
  const phone = normalizeBdPhone(form.phone);
  if (!phone || !isBdMobile(phone)) return { phone: "Enter a Bangladeshi mobile number" };
  return {};
}

export function addBody(id: string, form: AddForm) {
  return {
    id,
    phone: normalizeBdPhone(form.phone) ?? form.phone.trim(),
    source: form.source,
    reason: form.reason.trim() || null,
  };
}

/**
 * Pasted numbers: one a line, or separated by commas, semicolons or tabs.
 * "01711000000, 01811000000" matches the comma; "01711-000000" keeps its dash.
 * https://regex101.com/?regex=%5B%5Cn%2C%3B%5Ct%5D&testString=01711000000%2C%2001811000000
 */
const SEPARATORS = /[\n,;\t]/u;

/** The numbers as pasted, in order, blanks dropped (the API reads and reports each one). */
export function pastedPhones(text: string): string[] {
  return text
    .split(SEPARATORS)
    .map((value) => value.trim())
    .filter((value) => value !== "");
}

export function importProblem(phones: readonly string[]): string | undefined {
  if (phones.length === 0) return "Paste at least one number";
  if (phones.length > DO_NOT_CALL_IMPORT_MAX)
    return `At most ${DO_NOT_CALL_IMPORT_MAX.toLocaleString("en-US")} numbers at a time`;
  return undefined;
}

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** "12 added · 3 already on the list · 1 not a mobile number". */
export function importSummary(result: DoNotCallImportResultDto): string {
  return [
    plural(result.added, "added", "added"),
    result.alreadyListed > 0 ? `${result.alreadyListed} already on the list` : null,
    result.invalid.length > 0
      ? plural(result.invalid.length, "not a mobile number", "not mobile numbers")
      : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}
