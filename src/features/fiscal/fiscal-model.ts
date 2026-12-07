import {
  FISCAL_RECEIPT_STATUS_LABELS,
  type FiscalDeviceDto,
  type FiscalDeviceMode,
  type FiscalDocType,
  type FiscalReceiptDto,
  type FiscalReceiptStatus,
  type FiscalStampDto,
} from "@supershop/shared";

/**
 * INT-09, VAT-18/19 (D-187): what the fiscal screens show and send. Devices sign every sale,
 * return and void of their branch; the stamp they return is printed on the receipt.
 */

export type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export const RECEIPT_STATUS_TONES: Readonly<Record<FiscalReceiptStatus, Tone>> = {
  queued: "warning",
  signed: "success",
  failed: "destructive",
};

export const DOC_TYPE_LABELS: Readonly<Record<FiscalDocType, string>> = {
  sale: "Sale",
  return: "Return",
  void: "Void",
};

/** Short names for tables; the long labels from shared explain each mode in forms. */
export const MODE_SHORT_LABELS: Readonly<Record<FiscalDeviceMode, string>> = {
  sdc: "SDC",
  efd: "EFD",
  pki: "PKI",
  simulator: "Simulator",
};

export const FISCAL_RECEIPTS = "/vat/fiscal/receipts";
export const FISCAL_DEVICES = "/vat/fiscal/devices";

/** The document a fiscal receipt belongs to: a sale (or its void) or a return. */
export function docHref(receipt: Pick<FiscalReceiptDto, "docType" | "docId">): string {
  return receipt.docType === "return"
    ? `/sales/returns/${receipt.docId}`
    : `/sales/${receipt.docId}`;
}

/** Where a device sits: one counter (SDC) or the whole branch. */
export function deviceWhere(device: Pick<FiscalDeviceDto, "terminal">): string {
  return device.terminal ? `Counter ${device.terminal.code}` : "Whole branch";
}

const HASH_HEAD = 12;

/** The first characters of a SHA-256 hash, enough to match it by eye. */
export function shortHash(hash: string): string {
  return hash.length > HASH_HEAD ? `${hash.slice(0, HASH_HEAD)}…` : hash;
}

export interface StampView {
  readonly tone: Tone;
  readonly title: string;
  readonly detail: string | null;
}

/** How a sale's or return's fiscal stamp reads; null when the branch has no fiscal device. */
export function stampView(stamp: FiscalStampDto | null | undefined): StampView | null {
  if (!stamp) return null;
  if (stamp.status === "signed")
    return {
      tone: "success",
      title: `Fiscal approval ${stamp.approvalCode ?? "—"}`,
      detail: stamp.deviceRef ? `Device reference ${stamp.deviceRef}` : null,
    };
  if (stamp.status === "queued")
    return {
      tone: "warning",
      title: "Fiscal receipt pending",
      detail: "The device has not signed it yet. It is retried on its own.",
    };
  return {
    tone: "destructive",
    title: FISCAL_RECEIPT_STATUS_LABELS.failed,
    detail: "The device could not sign it. Retry it from the fiscal receipts.",
  };
}

/** The line printed on the receipt paper. */
export function stampLines(stamp: FiscalStampDto | null | undefined): string[] {
  if (!stamp) return [];
  if (stamp.status === "signed")
    return [
      `Fiscal code ${stamp.approvalCode ?? "—"}`,
      ...(stamp.deviceRef ? [`Device ${stamp.deviceRef}`] : []),
    ];
  return ["Fiscal receipt pending"];
}

/** True when the receipt can be sent to its device again. */
export function canRetry(receipt: Pick<FiscalReceiptDto, "status">): boolean {
  return receipt.status !== "signed";
}

export interface DeviceForm {
  mode: FiscalDeviceMode | "";
  terminalId: string;
  name: string;
  serialNo: string;
  nbrRegistrationNo: string;
  privateKeyPem: string;
  certificatePem: string;
}

export const emptyDevice: DeviceForm = {
  mode: "",
  terminalId: "",
  name: "",
  serialNo: "",
  nbrRegistrationNo: "",
  privateKeyPem: "",
  certificatePem: "",
};

const PEM_PROBLEM = "Paste the whole PEM block, from -----BEGIN to -----END";

/** True for text that looks like a whole PEM block (the API checks it again). */
export function isPem(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith("-----BEGIN ") && trimmed.includes("-----END ");
}

export function deviceProblems(form: DeviceForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.mode) problems.mode = "Choose the kind of device";
  if (form.mode === "sdc" && !form.terminalId)
    problems.terminalId = "A sales data controller belongs to one counter";
  if (!form.name.trim()) problems.name = "Enter a name";
  if (!form.serialNo.trim()) problems.serialNo = "Enter the serial number";
  if (form.mode === "pki") {
    if (!form.privateKeyPem.trim()) problems.privateKeyPem = "Paste the private key";
    else if (!isPem(form.privateKeyPem)) problems.privateKeyPem = PEM_PROBLEM;
  }
  if (form.certificatePem.trim() && !isPem(form.certificatePem))
    problems.certificatePem = PEM_PROBLEM;
  return problems;
}

const orNull = (text: string) => (text.trim() ? text.trim() : null);

/** The register body; only a PKI device sends a key, only an SDC a counter. */
export function deviceBody(form: DeviceForm, id: string, branchId: string) {
  const mode = form.mode || "simulator";
  return {
    id,
    branchId,
    mode,
    terminalId: mode === "sdc" ? form.terminalId : null,
    name: form.name.trim(),
    serialNo: form.serialNo.trim(),
    nbrRegistrationNo: orNull(form.nbrRegistrationNo),
    privateKeyPem: mode === "pki" ? form.privateKeyPem.trim() : null,
    certificatePem: mode === "pki" ? orNull(form.certificatePem) : null,
  };
}

export interface KeyForm {
  privateKeyPem: string;
  certificatePem: string;
  reason: string;
}

export const emptyKey: KeyForm = { privateKeyPem: "", certificatePem: "", reason: "" };

export function keyProblems(form: KeyForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.privateKeyPem.trim()) problems.privateKeyPem = "Paste the new private key";
  else if (!isPem(form.privateKeyPem)) problems.privateKeyPem = PEM_PROBLEM;
  if (form.certificatePem.trim() && !isPem(form.certificatePem))
    problems.certificatePem = PEM_PROBLEM;
  if (!form.reason.trim()) problems.reason = "Say why the key changes";
  return problems;
}

export function keyBody(form: KeyForm) {
  return {
    privateKeyPem: form.privateKeyPem.trim(),
    certificatePem: orNull(form.certificatePem),
    reason: form.reason.trim(),
  };
}

export interface DeviceChangeForm {
  name: string;
  nbrRegistrationNo: string;
  reason: string;
}

export function changeFormOf(device: FiscalDeviceDto): DeviceChangeForm {
  return { name: device.name, nbrRegistrationNo: device.nbrRegistrationNo ?? "", reason: "" };
}

/** Only the fields that changed, with the reason; null when nothing changed. */
export function changeBody(device: FiscalDeviceDto, form: DeviceChangeForm) {
  const name = form.name.trim();
  const nbr = orNull(form.nbrRegistrationNo);
  const body: { name?: string; nbrRegistrationNo?: string | null; reason: string } = {
    reason: form.reason.trim(),
  };
  if (name && name !== device.name) body.name = name;
  if (nbr !== device.nbrRegistrationNo) body.nbrRegistrationNo = nbr;
  return Object.keys(body).length > 1 ? body : null;
}

export function changeProblems(
  device: FiscalDeviceDto,
  form: DeviceChangeForm,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.name.trim()) problems.name = "Enter a name";
  if (!form.reason.trim()) problems.reason = "Say why it changes";
  if (!problems.name && changeBody(device, form) === null)
    problems.name = "Change at least one field";
  return problems;
}

/** Receipts the device still owes: queued plus failed. */
export function outstanding(counts: Readonly<Record<FiscalReceiptStatus, number>>): number {
  return counts.queued + counts.failed;
}
