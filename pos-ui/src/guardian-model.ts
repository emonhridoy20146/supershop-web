import {
  GUARDIAN_RELATIONSHIP_LABELS,
  GUARDIAN_RELATIONSHIPS,
  guardianSchema,
  type ConsentAction,
  type ConsentPurpose,
  type Guardian,
  type GuardianRelationship,
} from "@supershop/shared";

/**
 * CUS-13 (D-197): a parent or guardian giving consent for a customer under the guardian age. A
 * "yes" to anything but fulfilment needs one; a withdrawal never does. The server checks it again
 * (`GUARDIAN_CONSENT_REQUIRED`); this only answers the cashier or the staff member at once.
 */

export const GUARDIAN_CONSENT_REQUIRED = "GUARDIAN_CONSENT_REQUIRED";

export interface GuardianForm {
  readonly name: string;
  readonly phone: string;
  readonly relationship: GuardianRelationship | "";
}

export const emptyGuardian = (): GuardianForm => ({ name: "", phone: "", relationship: "" });

export const GUARDIAN_RELATIONSHIP_OPTIONS = GUARDIAN_RELATIONSHIPS.map((relationship) => ({
  value: relationship,
  label: GUARDIAN_RELATIONSHIP_LABELS[relationship],
}));

/** Whether this consent needs a guardian: a minor's "yes" to anything but fulfilment. */
export function guardianNeeded(
  minor: boolean,
  action: ConsentAction,
  purpose: ConsentPurpose,
): boolean {
  return minor && action === "grant" && purpose !== "fulfilment";
}

/** Problems keyed by field (`name`, `phone`, `relationship`); empty when the guardian is complete. */
export function guardianProblems(form: GuardianForm): Partial<Record<keyof GuardianForm, string>> {
  const checked = guardianSchema.safeParse(form);
  if (checked.success) return {};
  const problems: Partial<Record<keyof GuardianForm, string>> = {};
  if (form.name.trim() === "") problems.name = "Enter the guardian's name";
  if (form.relationship === "") problems.relationship = "Choose how they are related";
  const phoneIssue = checked.error.issues.find((issue) => issue.path[0] === "phone");
  if (form.phone.trim() === "") problems.phone = "Enter the guardian's mobile number";
  else if (phoneIssue) problems.phone = phoneIssue.message;
  const nameIssue = checked.error.issues.find((issue) => issue.path[0] === "name");
  if (!problems.name && nameIssue) problems.name = nameIssue.message;
  return problems;
}

/** The guardian for the request (mobile normalised), or null when the form is incomplete. */
export function guardianOf(form: GuardianForm): Guardian | null {
  const checked = guardianSchema.safeParse(form);
  return checked.success ? checked.data : null;
}

/** "Given by Rahima Begum (Mother, 017•••••678)". */
export function guardianText(guardian: {
  readonly name: string;
  readonly phone: string;
  readonly relationship: GuardianRelationship;
}): string {
  return `Given by ${guardian.name} (${GUARDIAN_RELATIONSHIP_LABELS[guardian.relationship]}, ${guardian.phone})`;
}

/** Whether a failure is the server asking for a guardian. */
export function isGuardianRequired(failure: unknown): boolean {
  if (typeof failure !== "object" || failure === null || !("rule" in failure)) return false;
  return failure.rule === GUARDIAN_CONSENT_REQUIRED;
}
