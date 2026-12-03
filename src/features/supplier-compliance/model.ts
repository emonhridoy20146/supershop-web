import {
  complianceChangesSchema,
  type ComplianceChanges,
  type ComplianceItem,
  type ComplianceItemDto,
  type ComplianceRequestStatus,
  type DeductionCategory,
  type SupplierDocumentState,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export type ChangeKey = keyof ComplianceChanges;

/** The fields behind each compliance item: its number and its expiry, where it has them. */
export const COMPLIANCE_FIELDS: Readonly<
  Record<ComplianceItem, { readonly number: ChangeKey | null; readonly expiry: ChangeKey | null }>
> = {
  bin: { number: "bin", expiry: null },
  tin: { number: "tin", expiry: null },
  trade_licence: { number: "tradeLicenceNo", expiry: "tradeLicenceExpiresOn" },
  bfsa: { number: "bfsaRegNo", expiry: "bfsaExpiresOn" },
  bsti: { number: "bstiLicenceNo", expiry: "bstiExpiresOn" },
  psr: { number: null, expiry: "psrValidUntil" },
};

export const CHANGE_LABELS: Readonly<Record<ChangeKey, string>> = {
  bin: "BIN",
  tin: "e-TIN",
  tradeLicenceNo: "Trade licence number",
  tradeLicenceExpiresOn: "Trade licence expires",
  bfsaRegNo: "BFSA registration number",
  bfsaExpiresOn: "BFSA registration expires",
  bstiLicenceNo: "BSTI licence number",
  bstiExpiresOn: "BSTI licence expires",
  psrValidUntil: "PSR valid until",
};

/** Keys that hold a date, shown and entered as dates. */
export const DATE_KEYS: ReadonlySet<ChangeKey> = new Set<ChangeKey>([
  "tradeLicenceExpiresOn",
  "bfsaExpiresOn",
  "bstiExpiresOn",
  "psrValidUntil",
]);

export const COMPLIANCE_STATE: Readonly<
  Record<SupplierDocumentState | "missing", { label: string; tone: Tone }>
> = {
  valid: { label: "Valid", tone: "success" },
  expiring: { label: "Expiring soon", tone: "warning" },
  expired: { label: "Expired", tone: "destructive" },
  no_expiry: { label: "No expiry date", tone: "neutral" },
  missing: { label: "Not on record", tone: "warning" },
};

export const REQUEST_STATUS: Readonly<
  Record<ComplianceRequestStatus, { label: string; tone: Tone }>
> = {
  submitted: { label: "Waiting for the shop", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "destructive" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

/** Claim answers the supplier can still give, and what each claim category reads as. */
export const CLAIM_STATUS_LABEL: Readonly<
  Record<"raised" | "accepted" | "rejected" | "settled", { label: string; tone: Tone }>
> = {
  raised: { label: "Waiting for your answer", tone: "warning" },
  accepted: { label: "Accepted", tone: "info" },
  rejected: { label: "Rejected", tone: "neutral" },
  settled: { label: "Deducted", tone: "success" },
};

/** Categories with something in them, in the shared order. */
export function categoriesWithAmounts(
  categories: readonly DeductionCategory[],
  totals: Readonly<Record<DeductionCategory, number>>,
): DeductionCategory[] {
  return categories.filter((category) => totals[category] !== 0);
}

/** The form's values: every key as text, "" for nothing on record. */
export type ComplianceValues = Record<ChangeKey, string>;

export function valuesOf(items: readonly ComplianceItemDto[]): ComplianceValues {
  const values = Object.fromEntries(
    Object.keys(CHANGE_LABELS).map((key) => [key, ""]),
  ) as ComplianceValues;
  for (const entry of items) {
    const fields = COMPLIANCE_FIELDS[entry.item];
    if (fields.number) values[fields.number] = entry.number ?? "";
    if (fields.expiry) values[fields.expiry] = entry.expiresOn ?? "";
  }
  return values;
}

/** Only what differs from the record; blank means "remove it". */
export function changesBetween(before: ComplianceValues, after: ComplianceValues) {
  const changes: Partial<Record<ChangeKey, string | null>> = {};
  for (const key of Object.keys(CHANGE_LABELS) as ChangeKey[]) {
    const next = after[key].trim();
    if (next === before[key].trim()) continue;
    changes[key] = next === "" ? null : next;
  }
  return changes;
}

/**
 * The changes checked with the shared schema: the body to send, or the problem per field (and
 * `form` when nothing changed).
 */
export function checkChanges(
  changes: Partial<Record<ChangeKey, string | null>>,
):
  | { ok: true; changes: ComplianceChanges }
  | { ok: false; errors: Partial<Record<ChangeKey | "form", string>> } {
  const parsed = complianceChangesSchema.safeParse(changes);
  if (parsed.success) return { ok: true, changes: parsed.data };
  const errors: Partial<Record<ChangeKey | "form", string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    const at = typeof key === "string" && key in CHANGE_LABELS ? (key as ChangeKey) : "form";
    errors[at] ??= issue.message;
  }
  return { ok: false, errors };
}

/** A value as shown in a before/after table. */
export function changeText(
  key: ChangeKey,
  value: string | null | undefined,
  formatDate: (date: string) => string,
): string {
  if (value === null || value === undefined || value === "") return "—";
  return DATE_KEYS.has(key) ? formatDate(value) : value;
}

/** The rows of a request's before/after table, in the form's order. */
export function changeRows(
  changes: ComplianceChanges,
  current: ComplianceChanges,
): { key: ChangeKey; label: string; before: string | null; after: string | null }[] {
  return (Object.keys(CHANGE_LABELS) as ChangeKey[])
    .filter((key) => key in changes)
    .map((key) => ({
      key,
      label: CHANGE_LABELS[key],
      before: current[key] ?? null,
      after: changes[key] ?? null,
    }));
}
