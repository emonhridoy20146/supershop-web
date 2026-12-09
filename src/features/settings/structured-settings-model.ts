import {
  type PaymentAccountMethod,
  type RepaymentBankAccount,
  type Role,
  type SendWindow,
  SYSTEM_ROLE_DEFINITIONS,
} from "@supershop/shared";

/**
 * The plain parts of the rules page's structured settings: summaries, labels and parsing the page
 * needs before (and without) the editors, which load in a chunk of their own (05 §11).
 */

/** "Owner, Manager" for a list of role keys, in the catalogue's order (AUTH-03). */
export function roleNames(roles: readonly Role[]): string {
  return SYSTEM_ROLE_DEFINITIONS.filter((role) => roles.includes(role.key))
    .map((role) => role.name)
    .join(", ");
}

/** CFD-04: the merchant QR picture shown on the customer display for one method. */
export interface QrImage {
  readonly method: PaymentAccountMethod;
  readonly fileId: string;
}

/** HRM-04: where staff may clock in from a phone — a point and a radius; none means "anywhere, with approval". */
export interface Geofence {
  readonly lat: number;
  readonly lng: number;
  readonly radiusMeters: number;
}

/** The typed fields as a geofence; null when all are empty. A field that is not a number stays NaN for the schema to refuse. */
export function geofenceOf(lat: string, lng: string, radius: string): Geofence | null {
  if (lat.trim() === "" && lng.trim() === "" && radius.trim() === "") return null;
  const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text.trim()));
  return { lat: number(lat), lng: number(lng), radiusMeters: number(radius) };
}

/** The bank account fields and their labels (also used for the save error). */
export const BANK_ACCOUNT_FIELD_LABELS: Readonly<Record<keyof RepaymentBankAccount, string>> = {
  bankName: "Bank",
  branchName: "Branch",
  accountName: "Account name",
  accountNumber: "Account number",
  routingNumber: "Routing number",
};

/** NTF-06 (D-212): "24:00" closes the window at midnight; a time input cannot show it. */
export const UNTIL_MIDNIGHT = "24:00";

/** "09:00–20:00, Dhaka time" or "09:00 to midnight, Dhaka time". */
export function sendWindowText(window: SendWindow): string {
  return window.to === UNTIL_MIDNIGHT
    ? `${window.from} to midnight, Dhaka time`
    : `${window.from}–${window.to}, Dhaka time`;
}
