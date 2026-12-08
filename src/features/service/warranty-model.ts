import {
  WARRANTY_SERVICE_TRANSITIONS,
  type WarrantyCheckDto,
  type WarrantyServiceStatus,
} from "@supershop/shared";
import { formatDate } from "@/lib/format";
import type { Ref, Tone } from "./ticket-model";

/**
 * SVC-04 (D-182): warranty service for serialised goods — the unit's warranty as the desk reads
 * it, the job's moves, and the take-in and move forms' checks and bodies. The API decides again.
 */

export const WARRANTY_STATUS_TONES: Readonly<Record<WarrantyServiceStatus, Tone>> = {
  received: "info",
  sent_to_supplier: "warning",
  repaired: "success",
  replaced: "success",
  rejected: "destructive",
  returned_to_customer: "neutral",
};

/** "Under warranty until 5 Jan 2027", "Warranty ended on …", or that none is recorded. */
export function warrantyText(unit: Pick<WarrantyCheckDto, "underWarranty" | "warrantyUntil">) {
  if (unit.warrantyUntil === null)
    return unit.underWarranty ? "Under warranty" : "No warranty recorded";
  const until = formatDate(unit.warrantyUntil);
  return unit.underWarranty ? `Under warranty until ${until}` : `Warranty ended on ${until}`;
}

export interface WarrantyMove {
  readonly to: WarrantyServiceStatus;
  readonly label: string;
}

const MOVE_LABELS: Readonly<Record<WarrantyServiceStatus, string>> = {
  received: "Received",
  sent_to_supplier: "Send to the supplier",
  repaired: "Mark repaired",
  replaced: "Replace the unit",
  rejected: "Reject the claim",
  returned_to_customer: "Hand back to the customer",
};

/** Where a job may move now (WARRANTY_SERVICE_TRANSITIONS; handed back is final). */
export function warrantyMoves(status: WarrantyServiceStatus): WarrantyMove[] {
  return WARRANTY_SERVICE_TRANSITIONS[status].map((to) => ({ to, label: MOVE_LABELS[to] }));
}

/** Serial numbers as the API keeps them: 3–64 of A–Z, 0–9, dot, slash, dash; upper case. */
const SERIAL_MIN = 3;
const SERIAL_MAX = 64;
const SERIAL_CHARS = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789./-");
const SERIAL_FIRST = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");

export const normaliseSerial = (value: string): string => value.trim().toUpperCase();

/** The serial-number problem, or null when it can be looked up. */
export function serialProblem(value: string): string | null {
  const serial = normaliseSerial(value);
  if (!serial) return "Enter the serial number";
  const shapeOk =
    serial.length >= SERIAL_MIN &&
    serial.length <= SERIAL_MAX &&
    SERIAL_FIRST.has(serial.charAt(0)) &&
    [...serial].every((char) => SERIAL_CHARS.has(char));
  return shapeOk ? null : "Use 3–64 letters, digits, dashes, dots or slashes";
}

export interface MoveForm {
  readonly to: WarrantyServiceStatus;
  readonly note: string;
  readonly supplier: Ref | null;
  readonly replacementSerialNo: string;
  readonly notifyCustomer: boolean;
}

export function moveProblems(form: MoveForm): Record<string, string> {
  if (form.to !== "replaced") return {};
  const problem = serialProblem(form.replacementSerialNo);
  return problem ? { replacementSerialNo: problem } : {};
}

/** The `POST /warranty-services/:id/status` body. */
export function moveBody(form: MoveForm) {
  return {
    status: form.to,
    note: form.note.trim() || null,
    supplierId: form.to === "sent_to_supplier" ? (form.supplier?.id ?? null) : null,
    replacementSerialNo: form.to === "replaced" ? normaliseSerial(form.replacementSerialNo) : null,
    notifyCustomer: form.notifyCustomer,
  };
}

export interface JobForm {
  readonly fault: string;
  readonly accessories: string;
  /** Out of warranty only. */
  readonly chargePaisa: number | null;
  readonly expectedBy: string;
}

export function jobProblems(form: JobForm, unit: WarrantyCheckDto | null): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!unit) problems.serial = "Find the unit by its serial number";
  else if (unit.openJob)
    problems.serial = `This unit is already in for service (${unit.openJob.number})`;
  if (!form.fault.trim()) problems.fault = "Describe the fault";
  return problems;
}

/** The `POST /warranty-services` body; a charge is only taken out of warranty. */
export function jobBody(
  id: string,
  branchId: string,
  unit: WarrantyCheckDto,
  ticketId: string | null,
  form: JobForm,
) {
  return {
    id,
    branchId,
    serialId: unit.serial.id,
    ticketId,
    fault: form.fault.trim(),
    accessories: form.accessories.trim() || null,
    chargePaisa: unit.underWarranty ? 0 : (form.chargePaisa ?? 0),
    expectedBy: form.expectedBy || null,
  };
}
