/**
 * Couriers in the back office (task 7.19 on 7.9: INT-03, ONL-18, D-171): booking a parcel for a
 * courier order, what can be done with a booking, and the courier's cash-on-delivery remittance
 * keyed or pasted from its payment sheet. Pure; the screens call these.
 */
import {
  addPaisa,
  COURIER_BLOCK_REASONS,
  type CourierBlockReason,
  COURIER_FINAL_STATUSES,
  COURIER_LOCATION_LEVELS,
  COURIER_PROVIDERS,
  COURIER_RISK_LEVELS,
  paisa,
  subtractPaisa,
  type CourierBookingDto,
  type CourierBookingStatus,
  type CourierLocationLevel,
  type CourierProvider,
  type CourierRiskCheckDto,
  type CourierRiskLevel,
  type CourierRemittanceStatus,
  type GeocodedAddressDto,
  type Paisa,
  type RemittanceLineMatch,
} from "@supershop/shared";
import { parsePastedLines } from "@/features/online-payments/model";

// Courier-safe items (CAT-23, D-190) -------------------------------------------------------------

export interface UnsafeItem {
  readonly product: string;
  readonly reasons: readonly CourierBlockReason[];
}

/** The items a refused booking names (422 COURIER_UNSAFE_ITEMS, `details.items`). */
export function unsafeItemsOf(details: unknown): UnsafeItem[] {
  if (typeof details !== "object" || details === null || !("items" in details)) return [];
  const { items } = details;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const product = "product" in item && typeof item.product === "string" ? item.product : null;
    const raw = "reasons" in item && Array.isArray(item.reasons) ? item.reasons : [];
    const reasons = COURIER_BLOCK_REASONS.filter((reason) => raw.includes(reason));
    return product ? [{ product, reasons }] : [];
  });
}

// Phone risk check and location mapping (INT-13, INT-14, D-215) ----------------------------------

const BP_PER_PERCENT = 100;

/** Badge colours by risk: red for many refused parcels, amber for some. */
export const RISK_TONES: Readonly<
  Record<CourierRiskLevel, "success" | "warning" | "destructive" | "neutral">
> = { low: "success", medium: "warning", high: "destructive", unknown: "neutral" };

/** "8 of 10 parcels delivered (80%)", or "No parcels on record". */
export function riskRecordText(
  check: Pick<CourierRiskCheckDto, "parcels" | "delivered" | "successBp">,
): string {
  if (check.parcels === 0) return "No parcels on record";
  const share =
    check.successBp === null ? "" : ` (${Math.floor(check.successBp / BP_PER_PERCENT)}%)`;
  return `${check.delivered} of ${check.parcels} parcel${check.parcels === 1 ? "" : "s"} delivered${share}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const textOrNull = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

const numberOr = (value: unknown, fallback: number) =>
  typeof value === "number" ? value : fallback;

/** The phone check a refused booking carries (422 COURIER_RISK_HIGH, `details.riskCheck`). */
export function riskCheckOf(details: unknown): CourierRiskCheckDto | null {
  if (!isRecord(details) || !isRecord(details.riskCheck)) return null;
  const check = details.riskCheck;
  const level = COURIER_RISK_LEVELS.find((entry) => entry === check.level);
  const provider = COURIER_PROVIDERS.find((entry) => entry === check.provider);
  if (!level || !provider || typeof check.id !== "string") return null;
  return {
    id: check.id,
    provider,
    phone: textOrNull(check.phone) ?? "",
    level,
    parcels: numberOr(check.parcels, 0),
    delivered: numberOr(check.delivered, 0),
    returned: numberOr(check.returned, 0),
    successBp: typeof check.successBp === "number" ? check.successBp : null,
    note: textOrNull(check.note),
    checkedAt: textOrNull(check.checkedAt) ?? "",
    cached: check.cached === true,
  };
}

export interface UnmappedPlace {
  readonly missing: readonly CourierLocationLevel[];
  readonly district: string | null;
  readonly upazila: string | null;
  readonly area: string | null;
}

/**
 * The place a refused booking names (422 COURIER_LOCATION_UNMAPPED). Like the API, the map
 * service's reading (INT-15) fills the upazila and area the customer did not type.
 */
export function unmappedOf(
  details: unknown,
  geocoded: Pick<GeocodedAddressDto, "upazila" | "area"> | null = null,
): UnmappedPlace | null {
  if (!isRecord(details) || !Array.isArray(details.missing)) return null;
  const raw = details.missing;
  return {
    missing: COURIER_LOCATION_LEVELS.filter((level) => raw.includes(level)),
    district: textOrNull(details.district),
    upazila: textOrNull(details.upazila) ?? geocoded?.upazila ?? null,
    area: textOrNull(details.area) ?? geocoded?.area ?? null,
  };
}

// Booking (INT-03, ONL-18) -----------------------------------------------------------------------

/** The heaviest parcel a courier takes (the API's limit), in kilograms as typed. */
const PARCEL_MAX_GRAMS = 50_000;
const GRAMS_PER_KG = 1000;
const INSTRUCTIONS_MAX = 500;

export interface BookingForm {
  readonly courier: CourierProvider | "";
  /** INT-13: book although the customer's phone record is high risk (needs the right to). */
  readonly acceptRisk: boolean;
  /** Kilograms as typed ("1.25"); sent as whole grams. */
  readonly weightKg: string;
  readonly instructions: string;
}

/** The branch's first courier is preferred; a parcel is usually under a kilogram. */
export const emptyBookingForm = (courier: CourierProvider | "" = ""): BookingForm => ({
  courier,
  acceptRisk: false,
  weightKg: "1",
  instructions: "",
});

export const courierOf = (value: string): CourierProvider | "" =>
  COURIER_PROVIDERS.find((courier) => courier === value) ?? "";

/**
 * A weight in kilograms with up to three decimals: "1", "0.75" and "2.125" match; "1.2345",
 * "-1" and "1kg" do not. https://regex101.com/?regex=%5E%5Cd%2B(%5C.%5Cd%7B1%2C3%7D)%3F%24
 */
const KILOGRAMS = /^\d+(\.\d{1,3})?$/;

/** Grams from a typed weight in kilograms, or null when it cannot be read. */
export function gramsOf(weightKg: string): number | null {
  const text = weightKg.trim();
  if (!KILOGRAMS.test(text)) return null;
  const [whole = "0", fraction = ""] = text.split(".");
  // Whole and thousandths separately, so no float rounding reaches the grams.
  return Number(whole) * GRAMS_PER_KG + Number(fraction.padEnd("000".length, "0"));
}

export function bookingProblems(form: BookingForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.courier === "") problems.courier = "Choose the courier";
  const grams = gramsOf(form.weightKg);
  if (grams === null || grams < 1) problems.weightGrams = "Enter the parcel's weight in kg";
  else if (grams > PARCEL_MAX_GRAMS) problems.weightGrams = "At most 50 kg in one parcel";
  if (form.instructions.trim().length > INSTRUCTIONS_MAX)
    problems.instructions = "At most 500 characters";
  return problems;
}

export const bookingBody = (form: BookingForm, id: string, orderId: string) => ({
  id,
  orderId,
  courier: form.courier,
  weightGrams: gramsOf(form.weightKg) ?? 0,
  instructions: form.instructions.trim() || null,
  acceptRisk: form.acceptRisk,
});

/**
 * Zeros at the end of a fraction: "250" keeps "25", "005" keeps "005"; "205" has none.
 * https://regex101.com/?regex=0%2B%24&testString=250
 */
const TRAILING_ZEROS = /0+$/;

/** "1.25 kg" from grams. */
export function weightText(grams: number): string {
  const whole = Math.floor(grams / GRAMS_PER_KG);
  const rest = grams % GRAMS_PER_KG;
  if (rest === 0) return `${whole} kg`;
  const fraction = String(rest).padStart("000".length, "0").replace(TRAILING_ZEROS, "");
  return `${whole}.${fraction} kg`;
}

const METRES_PER_KM = 1000;
const ONE_DECIMAL = 10;

/** "850 m" under a kilometre, else "3.2 km": how far the pinned address is from the shop. */
export function distanceText(metres: number): string {
  if (metres < METRES_PER_KM) return `${Math.round(metres)} m`;
  return `${Math.round((metres / METRES_PER_KM) * ONE_DECIMAL) / ONE_DECIMAL} km`;
}

export type BookingAction = "book" | "book-again" | "label" | "refresh" | "cancel";

/** Statuses a booking can still be cancelled from: before the courier has the parcel. */
const CANCELLABLE: readonly CourierBookingStatus[] = ["requested", "booked"];

/**
 * What the user can do with a courier order's parcel now. A packed order with no live booking is
 * booked (again, after a failed or cancelled one); a booked parcel has its label and can be
 * cancelled until the courier picks it up; a moving one is asked about now.
 */
export function bookingActions(
  orderStatus: string,
  booking: Pick<CourierBookingDto, "status" | "trackingCode"> | null,
  can: (permission: "courier.view" | "courier.book") => boolean,
): BookingAction[] {
  const actions: BookingAction[] = [];
  const mayBook = can("courier.book");
  const rebookable =
    booking === null || booking.status === "failed" || booking.status === "cancelled";
  if (orderStatus === "packed" && mayBook && rebookable)
    actions.push(booking === null ? "book" : "book-again");
  if (booking === null) return actions;
  if (booking.trackingCode && booking.status !== "cancelled" && booking.status !== "failed")
    actions.push("label");
  if (!COURIER_FINAL_STATUSES.includes(booking.status) && can("courier.view"))
    actions.push("refresh");
  if (CANCELLABLE.includes(booking.status) && mayBook) actions.push("cancel");
  return actions;
}

/** The courier reported collecting a different amount from what it was told to collect. */
export function collectedShort(
  booking: Pick<CourierBookingDto, "codPaisa" | "collectedPaisa">,
): Paisa | null {
  if (booking.collectedPaisa === null || booking.collectedPaisa === booking.codPaisa) return null;
  return subtractPaisa(paisa(booking.codPaisa), paisa(booking.collectedPaisa));
}

// COD remittance (INT-03) ------------------------------------------------------------------------

export interface RemittanceLineForm {
  readonly key: string;
  readonly consignmentId: string;
  /** Cash collected for the parcel; zero for a prepaid or returned one. */
  readonly cod: Paisa | null;
  /** The courier's charge on the parcel; empty is none. */
  readonly fee: Paisa | null;
}

export interface RemittanceForm {
  readonly courier: CourierProvider | "";
  readonly paidOn: string;
  readonly reference: string;
  readonly cashAccountId: string;
  readonly net: Paisa | null;
  readonly note: string;
  readonly lines: readonly RemittanceLineForm[];
}

export const emptyRemittanceLine = (key: string): RemittanceLineForm => ({
  key,
  consignmentId: "",
  cod: null,
  fee: null,
});

export const emptyRemittanceForm = (today: string, key: string): RemittanceForm => ({
  courier: "",
  paidOn: today,
  reference: "",
  cashAccountId: "",
  net: null,
  note: "",
  lines: [emptyRemittanceLine(key)],
});

/** A line nobody has typed into yet: left out of the remittance. */
const blankLine = (line: RemittanceLineForm) =>
  line.consignmentId.trim() === "" && line.cod === null && line.fee === null;

export interface RemittanceTotals {
  readonly cod: Paisa;
  readonly fees: Paisa;
  /** Cash less charges: what should have reached the bank (negative when charges are more). */
  readonly expectedNet: Paisa;
  /** Lines with a parcel id or an amount. */
  readonly counted: number;
}

export function remittanceTotals(lines: readonly RemittanceLineForm[]): RemittanceTotals {
  const read = lines.filter((line) => !blankLine(line));
  const cod = addPaisa(...read.map((line) => line.cod ?? paisa(0)));
  const fees = addPaisa(...read.map((line) => line.fee ?? paisa(0)));
  return { cod, fees, expectedNet: subtractPaisa(cod, fees), counted: read.length };
}

const LINE_MAX = 5000;
const CONSIGNMENT_MAX = 60;

export function remittanceProblems(form: RemittanceForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.courier === "") problems.courier = "Choose the courier";
  if (form.paidOn === "") problems.paidOn = "Enter the day the money arrived";
  if (form.reference.trim() === "") problems.reference = "Enter the courier's payment reference";
  if (form.cashAccountId === "") problems.cashAccountId = "Choose the bank account";
  const net = form.net;
  if (net === null) problems.net = "Enter what the bank statement shows";
  const lines = form.lines.filter((line) => !blankLine(line));
  if (lines.length === 0) problems.lines = "Add the parcels the courier paid for";
  if (lines.length > LINE_MAX) problems.lines = "At most 5,000 parcels in one remittance";
  const seen = new Set<string>();
  lines.forEach((line) => {
    const id = line.consignmentId.trim().toUpperCase();
    if (id === "" || id.length > CONSIGNMENT_MAX)
      problems[`line.${line.key}.consignmentId`] = "Enter the consignment id";
    else if (seen.has(id)) problems[`line.${line.key}.consignmentId`] = "Listed twice";
    seen.add(id);
    if (line.cod === null) problems[`line.${line.key}.cod`] = "Enter the cash (0 if none)";
    else if (line.cod < 0) problems[`line.${line.key}.cod`] = "Cash is zero or more";
    if ((line.fee ?? 0) < 0) problems[`line.${line.key}.fee`] = "A charge is zero or more";
  });
  if (!problems.lines && Object.keys(problems).some((key) => key.startsWith("line.")))
    problems.lines = "Some lines need fixing";
  if (net !== null && !problems.lines) {
    const { expectedNet } = remittanceTotals(lines);
    if (net !== expectedNet) problems.net = "Does not equal the cash less the charges";
  }
  return problems;
}

export function remittanceBody(form: RemittanceForm, id: string) {
  const lines = form.lines.filter((line) => !blankLine(line));
  return {
    id,
    courier: form.courier,
    paidOn: form.paidOn,
    reference: form.reference.trim(),
    cashAccountId: form.cashAccountId,
    netPaisa: form.net ?? 0,
    lines: lines.map((line) => ({
      consignmentId: line.consignmentId.trim(),
      codPaisa: line.cod ?? 0,
      feePaisa: line.fee ?? 0,
    })),
    note: form.note.trim() || null,
  };
}

/**
 * A line break, Windows or Unix: "a\r\nb" and "a\nb" split, "a b" does not.
 * https://regex101.com/?regex=%5Cr%3F%5Cn
 */
const LINE_BREAK = /\r?\n/;

export interface PastedRemittanceLines {
  readonly lines: readonly Omit<RemittanceLineForm, "key">[];
  /** Row numbers (from 1) that could not be read. */
  readonly skipped: readonly number[];
}

/**
 * Rows copied from the courier's payment sheet: consignment id, cash collected and (optionally)
 * the charge, separated by tabs, semicolons or commas. Read like a gateway payout; a negative
 * cash amount cannot be a parcel's and its row is skipped too.
 */
export function parseRemittanceLines(text: string): PastedRemittanceLines {
  const lines: Omit<RemittanceLineForm, "key">[] = [];
  const skipped: number[] = [];
  text.split(LINE_BREAK).forEach((row, index) => {
    if (row.trim() === "") return;
    const [line] = parsePastedLines(row).lines;
    const readable = line && line.amount !== null && line.amount >= 0 && (line.fee ?? 0) >= 0;
    if (readable)
      lines.push({ consignmentId: line.transactionId, cod: line.amount, fee: line.fee });
    else skipped.push(index + 1);
  });
  return { lines, skipped };
}

// Status colours ---------------------------------------------------------------------------------

type Tone = "neutral" | "primary" | "success" | "warning" | "destructive" | "info";

export const BOOKING_STATUS_TONES: Readonly<Record<CourierBookingStatus, Tone>> = {
  requested: "info",
  booked: "info",
  picked_up: "primary",
  in_transit: "primary",
  delivered: "success",
  returned: "warning",
  cancelled: "neutral",
  failed: "destructive",
};

export const REMITTANCE_STATUS_TONES: Readonly<Record<CourierRemittanceStatus, Tone>> = {
  draft: "warning",
  posted: "success",
  cancelled: "neutral",
};

export const REMITTANCE_MATCH_TONES: Readonly<Record<RemittanceLineMatch, Tone>> = {
  matched: "success",
  unmatched: "destructive",
  amount_mismatch: "destructive",
  not_delivered: "warning",
  duplicate: "warning",
};

/** A line the courier paid for that our records do not explain. */
export const isRemittanceException = (match: RemittanceLineMatch): boolean => match !== "matched";
