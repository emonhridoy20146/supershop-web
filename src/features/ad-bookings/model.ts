import {
  AD_PLACEMENT_LABELS,
  AD_PRICING,
  adBookingIssues,
  adUnitsWithinBudget,
  createAdBookingBodySchema,
  DISPLAY_AD_PLACEMENTS,
  formatBDT,
  paisa,
  uuidv7,
  type AdBookingDto,
  type AdBookingStatus,
  type AdPlacement,
  type AdPricing,
  type CreateAdBookingBody,
  type Paisa,
  type SponsoredSlot,
} from "@supershop/shared";
import { formatDate } from "@/lib/format";

/** ADS-01 (D-224): supplier ad bookings — the form, its body, and how a booking reads. */

export const AD_BOOKINGS = "/marketing/ad-bookings";
export const adBookingHref = (id: string): string => `${AD_BOOKINGS}/${id}`;

export const STATUS_TONES: Readonly<
  Record<AdBookingStatus, "neutral" | "success" | "destructive">
> = {
  draft: "neutral",
  confirmed: "success",
  cancelled: "destructive",
};

export const DEFAULT_PRIORITY = 50;
export const DEFAULT_SECONDS = 10;
const SLOT_DEFAULTS: readonly SponsoredSlot[] = ["search", "category", "home"];
const UNIT_NUMBER = new Intl.NumberFormat("en-US");

export const isDisplayPlacement = (placement: AdPlacement): boolean =>
  DISPLAY_AD_PLACEMENTS.includes(placement);

/** Any count but one reads in the plural. */
const PLURAL = 2;

/** What one unit of a placement is: a play on a screen, a view of a sponsored product. */
export const unitWord = (placement: AdPlacement, count = PLURAL): string => {
  const one = isDisplayPlacement(placement) ? "play" : "view";
  return count === 1 ? one : `${one}s`;
};

export const unitsText = (units: number, placement: AdPlacement): string =>
  `${UNIT_NUMBER.format(units)} ${unitWord(placement, units)}`;

// The form ------------------------------------------------------------------------------------

export interface CreativeForm {
  readonly id: string;
  readonly fileId: string;
  /** The picture's address, to show it while editing. */
  readonly url: string;
  readonly title: string;
  readonly seconds: string;
}

export interface PickedRef {
  readonly id: string;
  readonly name: string;
}

export interface BookingForm {
  readonly supplier: PickedRef | null;
  /** The branch that books and bills it. */
  readonly branchId: string;
  readonly name: string;
  readonly placement: AdPlacement;
  readonly startsOn: string;
  readonly endsOn: string;
  /** Runs at every branch (the API's empty list). */
  readonly everyBranch: boolean;
  readonly branchIds: readonly string[];
  readonly pricing: AdPricing;
  /** Fixed fee, or the budget per thousand. */
  readonly amountPaisa: Paisa | null;
  readonly ratePaisa: Paisa | null;
  readonly guaranteedUnits: string;
  readonly priority: string;
  readonly creatives: readonly CreativeForm[];
  readonly products: readonly PickedRef[];
  readonly slots: readonly SponsoredSlot[];
  /** Search words, separated by commas. */
  readonly keywords: string;
  readonly note: string;
}

export function emptyBooking(branchId: string, today: string): BookingForm {
  return {
    supplier: null,
    branchId,
    name: "",
    placement: "customer_display",
    startsOn: today,
    endsOn: today,
    everyBranch: false,
    branchIds: branchId === "" ? [] : [branchId],
    pricing: "flat",
    amountPaisa: null,
    ratePaisa: null,
    guaranteedUnits: "",
    priority: String(DEFAULT_PRIORITY),
    creatives: [],
    products: [],
    slots: SLOT_DEFAULTS,
    keywords: "",
    note: "",
  };
}

/**
 * Changes the booking branch; where it runs follows while that is still just the booking branch
 * (the form's default), so a booking made for another branch does not run at the old one.
 */
export function withBookingBranch(form: BookingForm, branchId: string): BookingForm {
  const runsOnlyThere = form.branchIds.length === 1 && form.branchIds[0] === form.branchId;
  const untouched = form.branchIds.length === 0 && !form.everyBranch;
  return {
    ...form,
    branchId,
    ...(runsOnlyThere || untouched ? { branchIds: [branchId], everyBranch: false } : {}),
  };
}

export function newCreative(file: { id: string; url: string }): CreativeForm {
  return {
    id: uuidv7(),
    fileId: file.id,
    url: file.url,
    title: "",
    seconds: String(DEFAULT_SECONDS),
  };
}

export function formOfBooking(booking: AdBookingDto): BookingForm {
  return {
    supplier: booking.supplier,
    branchId: booking.branch.id,
    name: booking.name,
    placement: booking.placement,
    startsOn: booking.startsOn,
    endsOn: booking.endsOn,
    everyBranch: booking.branches.length === 0,
    branchIds: booking.branches.map((branch) => branch.id),
    pricing: booking.pricing,
    amountPaisa: paisa(booking.amountPaisa),
    ratePaisa: booking.ratePerThousandPaisa === null ? null : paisa(booking.ratePerThousandPaisa),
    guaranteedUnits: booking.guaranteedUnits === null ? "" : String(booking.guaranteedUnits),
    priority: String(booking.priority),
    creatives: booking.creatives.map((creative) => ({
      id: creative.id,
      fileId: creative.file.id,
      url: creative.file.url,
      title: creative.title ?? "",
      seconds: String(creative.durationSeconds),
    })),
    products: booking.products,
    slots: booking.slots.length === 0 ? SLOT_DEFAULTS : booking.slots,
    keywords: booking.keywords.join(", "),
    note: booking.note ?? "",
  };
}

/** "rice, chal , Rice" → ["rice", "chal"]: trimmed, lower case, each once. */
export function keywordsOf(text: string): string[] {
  const words = text
    .split(",")
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word !== "");
  return [...new Set(words)];
}

function wholeOrNaN(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

/** The fields the API takes, with only what the placement and pricing use. */
function fields(form: BookingForm) {
  const display = isDisplayPlacement(form.placement);
  const units = form.guaranteedUnits.trim();
  return {
    branchId: form.branchId,
    name: form.name.trim(),
    placement: form.placement,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    branchIds: form.everyBranch ? [] : [...form.branchIds],
    pricing: form.pricing,
    amountPaisa: form.amountPaisa ?? Number.NaN,
    ratePerThousandPaisa: form.pricing === "per_thousand" ? (form.ratePaisa ?? Number.NaN) : null,
    guaranteedUnits: units === "" ? null : wholeOrNaN(units),
    priority: wholeOrNaN(form.priority),
    creatives: display
      ? form.creatives.map((creative) => ({
          id: creative.id,
          fileId: creative.fileId,
          durationSeconds: wholeOrNaN(creative.seconds),
          title: creative.title.trim() === "" ? null : creative.title.trim(),
        }))
      : [],
    productIds: display ? [] : form.products.map((product) => product.id),
    slots: display ? [] : [...form.slots],
    keywords: display ? [] : keywordsOf(form.keywords),
    note: form.note.trim() === "" ? null : form.note.trim(),
  };
}

/** Problems keyed by field path ("creatives.0.durationSeconds", "endsOn"…). */
export type Problems = Readonly<Record<string, string>>;

/** The shared schema's words, put the way a person reads them better. */
function problemText(path: string, message: string): string {
  if (path === "supplierId") return "Choose the supplier";
  if (path === "branchId") return "Choose the branch that books the ad";
  if (path === "name") return "Name the booking";
  if (path === "amountPaisa") return "Give an amount above zero";
  if (path === "priority") return "Use a priority from 0 to 100";
  if (path === "guaranteedUnits") return "Promise a whole number above zero, or leave it empty";
  if (path.endsWith("durationSeconds")) return "Show each picture for 3 to 300 seconds";
  if (path === "startsOn") return "Choose the first day";
  if (path.startsWith("keywords")) return "Keep each search word within 40 characters";
  return message;
}

/** The body for `POST /ad-bookings`, or what is wrong. */
export function bookingBody(
  form: BookingForm,
  id: string,
):
  | { readonly ok: true; readonly body: CreateAdBookingBody }
  | { readonly ok: false; readonly problems: Problems } {
  const extra: Record<string, string> = {};
  if (!form.everyBranch && form.branchIds.length === 0)
    extra.branchIds = "Choose where it runs, or every branch";
  if (form.pricing === "per_thousand" && form.ratePaisa === null)
    extra.ratePerThousandPaisa = "Give the rate per 1,000";
  const values = fields(form);
  // The cross-field checks run even while a field is wrong, so every problem shows at once.
  adBookingIssues(values).forEach((issue) => {
    extra[issue.path] ??= issue.message;
  });
  const parsed = createAdBookingBodySchema.safeParse({
    id,
    supplierId: form.supplier?.id ?? "",
    ...values,
  });
  if (parsed.success && Object.keys(extra).length === 0) return { ok: true, body: parsed.data };
  const issues = parsed.success ? [] : parsed.error.issues;
  // The first problem per field wins.
  const problems = issues.reduce<Record<string, string>>((found, issue) => {
    const path = issue.path.join(".");
    return path in found ? found : { ...found, [path]: problemText(path, issue.message) };
  }, extra);
  return { ok: false, problems };
}

/** The draft's `PATCH` body: every field (the supplier stays), checked like a new one. */
export function draftPatch(body: CreateAdBookingBody, booking: AdBookingDto) {
  return {
    branchId: body.branchId,
    name: body.name,
    placement: body.placement,
    startsOn: body.startsOn,
    endsOn: body.endsOn,
    branchIds: body.branchIds,
    pricing: body.pricing,
    amountPaisa: body.amountPaisa,
    ratePerThousandPaisa: body.ratePerThousandPaisa,
    guaranteedUnits: body.guaranteedUnits,
    priority: body.priority,
    creatives: body.creatives,
    productIds: body.productIds,
    slots: body.slots,
    keywords: body.keywords,
    note: body.note,
    ifUnmodifiedSince: booking.updatedAt,
  };
}

// How a booking reads -----------------------------------------------------------------------------

/** "12 Dec 2026 to 31 Dec 2026", or one day. */
export function periodText(booking: Pick<AdBookingDto, "startsOn" | "endsOn">): string {
  return booking.startsOn === booking.endsOn
    ? formatDate(booking.startsOn)
    : `${formatDate(booking.startsOn)} to ${formatDate(booking.endsOn)}`;
}

/** "Every branch", or the branch names. */
export function branchesText(booking: Pick<AdBookingDto, "branches">): string {
  return booking.branches.length === 0
    ? "Every branch"
    : booking.branches.map((branch) => branch.name).join(", ");
}

/** "৳5,000.00 for the period" or "৳120.00 per 1,000 plays, up to ৳6,000.00". */
export function priceText(
  booking: Pick<AdBookingDto, "pricing" | "amountPaisa" | "ratePerThousandPaisa" | "placement">,
): string {
  const amount = formatBDT(paisa(booking.amountPaisa));
  if (booking.pricing === "flat" || booking.ratePerThousandPaisa === null)
    return `${amount} for the period`;
  return `${formatBDT(paisa(booking.ratePerThousandPaisa))} per 1,000 ${unitWord(booking.placement)}, up to ${amount}`;
}

/** How many plays or views a per-thousand budget pays for; null for a fixed fee or no rate. */
export function unitsWithinBudget(
  pricing: AdPricing,
  amountPaisa: Paisa | null,
  ratePaisa: Paisa | null,
): number | null {
  if (pricing !== "per_thousand" || amountPaisa === null || ratePaisa === null) return null;
  if (amountPaisa <= 0 || ratePaisa <= 0) return null;
  return adUnitsWithinBudget(amountPaisa, ratePaisa);
}

/** The placement as words, for lists and facts. */
export const placementText = (placement: AdPlacement): string => AD_PLACEMENT_LABELS[placement];

export const PRICING_OPTIONS = AD_PRICING;

/** May this booking be confirmed now? Drafts only, and not one that has already ended. */
export function confirmBlock(
  booking: Pick<AdBookingDto, "status" | "endsOn">,
  today: string,
): string | null {
  if (booking.status !== "draft") return "Only a draft can be booked";
  if (booking.endsOn < today) return "It has already ended: change its dates first";
  return null;
}

export const canCancel = (booking: Pick<AdBookingDto, "status">): boolean =>
  booking.status !== "cancelled";
