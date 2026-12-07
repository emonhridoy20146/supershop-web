import {
  addBusinessDays,
  businessDateOf,
  type CreatePrescriptionBody,
  type DispenseKind,
  type DrugClass,
  type PrescriptionStatus,
} from "@supershop/shared";
import type { ItemLine } from "@/features/inventory/line-items";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const PRESCRIPTION_STATUS: Readonly<
  Record<PrescriptionStatus, { label: string; tone: Tone }>
> = {
  open: { label: "Open", tone: "info" },
  dispensed: { label: "Fully dispensed", tone: "success" },
  expired: { label: "Expired", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const DRUG_CLASS_SHORT: Readonly<Record<DrugClass, { label: string; tone: Tone }>> = {
  otc: { label: "OTC", tone: "neutral" },
  prescription: { label: "Rx", tone: "info" },
  controlled: { label: "Controlled", tone: "destructive" },
};

export const DISPENSE_KIND: Readonly<Record<DispenseKind, string>> = {
  sale: "Sold",
  return: "Returned",
};

/** What the prescription form holds while it is typed. */
export interface PrescriptionForm {
  readonly patientName: string;
  readonly patientAge: string;
  readonly prescriberName: string;
  readonly prescriberRegNo: string;
  readonly issuedOn: string;
  readonly note: string;
  readonly lines: readonly ItemLine[];
}

export function emptyPrescriptionForm(today: string): PrescriptionForm {
  return {
    patientName: "",
    patientAge: "",
    prescriberName: "",
    prescriberRegNo: "",
    issuedOn: today,
    note: "",
    lines: [],
  };
}

/**
 * Problems with the form, keyed by field (`qty-<variantId>` per line). The API checks again;
 * this only saves a round trip. `validDays` is `pharmacy.prescriptionValidDays`.
 */
export function prescriptionProblems(
  form: PrescriptionForm,
  today: string,
  validDays: number | null,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.patientName.trim()) problems.patientName = "Enter the patient's name";
  const age = form.patientAge.trim();
  if (age !== "" && (!/^\d+$/.test(age) || Number(age) > 130))
    problems.patientAge = "Enter the age in years, 0 to 130";
  if (!form.prescriberName.trim()) problems.prescriberName = "Enter the doctor's name";
  if (!form.prescriberRegNo.trim()) problems.prescriberRegNo = "Enter the BMDC registration number";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.issuedOn))
    problems.issuedOn = "Enter the date written on it";
  else if (form.issuedOn > today) problems.issuedOn = "The date cannot be in the future";
  else if (validDays !== null && addBusinessDays(form.issuedOn, validDays) < today)
    problems.issuedOn = `Older than ${validDays} days: it can no longer be dispensed`;
  if (form.lines.length === 0) problems.lines = "Add the medicines it prescribes";
  for (const line of form.lines)
    if (line.qty === null || line.qty <= 0) problems[`qty-${line.key}`] = "Enter a quantity";
  return problems;
}

export function prescriptionBody(
  id: string,
  branchId: string,
  customerId: string | null,
  fileIds: readonly string[],
  form: PrescriptionForm,
): CreatePrescriptionBody {
  const age = form.patientAge.trim();
  return {
    id,
    branchId,
    customerId,
    patientName: form.patientName.trim(),
    patientAge: age === "" ? null : Number(age),
    prescriberName: form.prescriberName.trim(),
    prescriberRegNo: form.prescriberRegNo.trim(),
    issuedOn: form.issuedOn,
    fileIds: [...fileIds],
    note: form.note.trim() || null,
    items: form.lines.map((line) => ({ variantId: line.item.variantId, qtyMilli: line.qty ?? 0 })),
  };
}

/** "Valid until 6 Jan 2027" / "Expired 6 Jan 2027" relative to today (business dates). */
export function validityText(
  validUntil: string,
  status: PrescriptionStatus,
  format: (date: string) => string,
  today: string = businessDateOf(new Date()),
): string {
  if (status === "cancelled") return "Cancelled";
  if (validUntil < today) return `Expired ${format(validUntil)}`;
  return `Valid until ${format(validUntil)}`;
}
