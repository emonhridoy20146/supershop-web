import {
  addPaisa,
  emailSchema,
  normalizeBdPhone,
  paisa,
  parsePercentBp,
  subtractPaisa,
  type FileDto,
  type InvestorChargeDto,
  type InvestorChargeKind,
  type InvestorDto,
  type InvestorStoreDto,
  type Paisa,
} from "@supershop/shared";
import { monthOf, previousMonth } from "@/features/finance/assets-model";
import { formatDate } from "@/lib/format";

/**
 * FRN-01, 02, 04 (D-220): the investor-store screens' rules — what the forms ask, what they say
 * is wrong before the API is asked, the request bodies, and the words for an investor's account,
 * an agreement's state and a charge's state.
 */

export type Tone = "neutral" | "info" | "warning" | "success" | "destructive";

export interface Ref {
  readonly id: string;
  readonly label: string;
}

const CODE_MAX = 20;
const NAME_MAX = 120;
const ID_NUMBER_MAX = 30;
const ADDRESS_MAX = 300;
const NOTE_MAX = 1000;
const REFERENCE_MAX = 80;
const DESCRIPTION_MAX = 240;
const SHARE_MIN_BP = 1;

const tooLong = (value: string, max: number) => value.trim().length > max;
const atMost = (max: number) => `At most ${max} characters`;
const orNull = (value: string) => value.trim() || null;

// The investor's account ------------------------------------------------------------------------

export interface BalanceView {
  readonly label: string;
  /** Never negative: the label says which way it goes. */
  readonly amount: Paisa;
  readonly tone: Tone;
}

/** Positive: the business owes the investor; negative: the investor owes the business. */
/** The account's words for the business (staff) and for the investor (the portal, FRN-05). */
const BALANCE_LABELS = {
  business: { owed: "We owe", owing: "Owes us" },
  investor: { owed: "The business owes you", owing: "You owe the business" },
} as const;

export function balanceView(balancePaisa: number, forInvestor = false): BalanceView {
  const labels = BALANCE_LABELS[forInvestor ? "investor" : "business"];
  if (balancePaisa > 0) return { label: labels.owed, amount: paisa(balancePaisa), tone: "info" };
  if (balancePaisa < 0)
    return {
      label: labels.owing,
      amount: subtractPaisa(paisa(0), paisa(balancePaisa)),
      tone: "warning",
    };
  return { label: "Settled up", amount: paisa(0), tone: "neutral" };
}

// Agreements ------------------------------------------------------------------------------------

export type AgreementState = "current" | "upcoming" | "ended";

export const AGREEMENT_STATE_TONES: Readonly<Record<AgreementState, Tone>> = {
  current: "success",
  upcoming: "info",
  ended: "neutral",
};

export function agreementState(
  store: Pick<InvestorStoreDto, "current" | "startsOn">,
  today: string,
): AgreementState {
  if (store.current) return "current";
  return store.startsOn > today ? "upcoming" : "ended";
}

export function agreementStateText(
  store: Pick<InvestorStoreDto, "current" | "startsOn" | "endsOn">,
  today: string,
): string {
  const state = agreementState(store, today);
  if (state === "current") return "In force";
  if (state === "upcoming") return `Starts ${formatDate(store.startsOn)}`;
  return store.endsOn ? `Ended ${formatDate(store.endsOn)}` : "Ended";
}

export function agreementPeriodText(store: Pick<InvestorStoreDto, "startsOn" | "endsOn">): string {
  const end = store.endsOn ? formatDate(store.endsOn) : "open-ended";
  return `${formatDate(store.startsOn)} – ${end}`;
}

/** An agreement that has not ended may be ended (or its end brought forward). */
export function canEnd(store: Pick<InvestorStoreDto, "endsOn">, today: string): boolean {
  return store.endsOn === null || store.endsOn >= today;
}

/** A charge is dated inside the agreement and not in the future, so it must have started. */
export function canCharge(store: Pick<InvestorStoreDto, "startsOn">, today: string): boolean {
  return store.startsOn <= today;
}

/** The asked days clipped to the agreement; null when it does not run in them (FRN-02). */
export function pnlRange(
  store: Pick<InvestorStoreDto, "startsOn" | "endsOn">,
  from: string,
  to: string,
): { from: string; to: string } | null {
  const start = from < store.startsOn ? store.startsOn : from;
  const end = store.endsOn !== null && store.endsOn < to ? store.endsOn : to;
  return start > end ? null : { from: start, to: end };
}

// Charges ---------------------------------------------------------------------------------------

export type ChargeState = "open" | "settled" | "cancelled";

export const CHARGE_STATE_LABELS: Readonly<Record<ChargeState, string>> = {
  open: "Not settled",
  settled: "Settled",
  cancelled: "Cancelled",
};

export const CHARGE_STATE_TONES: Readonly<Record<ChargeState, Tone>> = {
  open: "warning",
  settled: "success",
  cancelled: "neutral",
};

export function chargeState(
  charge: Pick<InvestorChargeDto, "voidedAt" | "settlementId">,
): ChargeState {
  if (charge.voidedAt) return "cancelled";
  return charge.settlementId ? "settled" : "open";
}

/** Only a charge not yet taken into a settlement can be cancelled. */
export const canVoid = (charge: Pick<InvestorChargeDto, "voidedAt" | "settlementId">) =>
  chargeState(charge) === "open";

// Investor form -----------------------------------------------------------------------------------

export interface InvestorForm {
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly nationalId: string;
  readonly tin: string;
  readonly address: string;
  readonly bankName: string;
  readonly bankAccountName: string;
  readonly bankAccountNo: string;
  readonly routingNo: string;
  readonly note: string;
}

export const EMPTY_INVESTOR: InvestorForm = {
  code: "",
  name: "",
  phone: "",
  email: "",
  nationalId: "",
  tin: "",
  address: "",
  bankName: "",
  bankAccountName: "",
  bankAccountNo: "",
  routingNo: "",
  note: "",
};

type TextField = Exclude<keyof InvestorForm, "code" | "name" | "phone" | "email">;

/** Optional fields and their longest value. */
const OPTIONAL_LIMITS: Readonly<Record<TextField, number>> = {
  nationalId: ID_NUMBER_MAX,
  tin: ID_NUMBER_MAX,
  address: ADDRESS_MAX,
  bankName: NAME_MAX,
  bankAccountName: NAME_MAX,
  bankAccountNo: ID_NUMBER_MAX,
  routingNo: ID_NUMBER_MAX,
  note: NOTE_MAX,
};

const TEXT_FIELDS = Object.keys(OPTIONAL_LIMITS) as TextField[];

export function investorFormOf(investor: InvestorDto): InvestorForm {
  return {
    code: investor.code,
    name: investor.name,
    phone: investor.phone,
    email: investor.email ?? "",
    nationalId: investor.nationalId ?? "",
    tin: investor.tin ?? "",
    address: investor.address ?? "",
    bankName: investor.bankName ?? "",
    bankAccountName: investor.bankAccountName ?? "",
    bankAccountNo: investor.bankAccountNo ?? "",
    routingNo: investor.routingNo ?? "",
    note: investor.note ?? "",
  };
}

export function investorProblems(form: InvestorForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.code.trim()) problems.code = "Give the investor a code, e.g. INV-001";
  else if (tooLong(form.code, CODE_MAX)) problems.code = atMost(CODE_MAX);
  if (!form.name.trim()) problems.name = "Enter the investor's name";
  else if (tooLong(form.name, NAME_MAX)) problems.name = atMost(NAME_MAX);
  if (!form.phone.trim()) problems.phone = "Enter a phone number";
  else if (normalizeBdPhone(form.phone) === null)
    problems.phone = "Enter a Bangladeshi phone number, e.g. 01712-345678";
  if (form.email.trim() && !emailSchema.safeParse(form.email).success)
    problems.email = "Enter a valid e-mail address";
  const lengths = Object.fromEntries(
    TEXT_FIELDS.filter((field) => tooLong(form[field], OPTIONAL_LIMITS[field])).map((field) => [
      field,
      atMost(OPTIONAL_LIMITS[field]),
    ]),
  );
  return { ...problems, ...lengths };
}

const optionalValues = (form: InvestorForm) =>
  Object.fromEntries(TEXT_FIELDS.map((field) => [field, orNull(form[field])])) as Record<
    TextField,
    string | null
  >;

/** The `POST /investors` body. */
export function investorBody(id: string, form: InvestorForm) {
  return {
    id,
    code: form.code.trim(),
    name: form.name.trim(),
    phone: form.phone.trim(),
    email: orNull(form.email),
    ...optionalValues(form),
  };
}

/** The `PATCH /investors/:id` body: only what changed; null when nothing did. */
export function investorEditBody(investor: InvestorDto, form: InvestorForm, isActive: boolean) {
  const before = investorFormOf(investor);
  const changes: Record<string, string | boolean | null> = Object.fromEntries(
    TEXT_FIELDS.filter((field) => form[field].trim() !== before[field]).map((field) => [
      field,
      orNull(form[field]),
    ]),
  );
  if (form.name.trim() !== before.name) changes.name = form.name.trim();
  if (form.phone.trim() !== before.phone) changes.phone = form.phone.trim();
  if (form.email.trim() !== before.email) changes.email = orNull(form.email);
  if (isActive !== investor.isActive) changes.isActive = isActive;
  if (Object.keys(changes).length === 0) return null;
  return { ...changes, ifUnmodifiedSince: investor.updatedAt };
}

// Agreement form --------------------------------------------------------------------------------

export interface AgreementForm {
  readonly investor: Ref | null;
  readonly branchId: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly invested: Paisa | null;
  /** The investor's share of gross profit, as typed: "40" or "37.5". */
  readonly share: string;
  readonly rent: Paisa | null;
  readonly agreementRef: string;
  readonly note: string;
  readonly files: readonly FileDto[];
}

export function emptyAgreement(today: string, investor: Ref | null, branchId: string) {
  return {
    investor,
    branchId,
    startsOn: today,
    endsOn: "",
    invested: null,
    share: "",
    rent: null,
    agreementRef: "",
    note: "",
    files: [],
  } satisfies AgreementForm;
}

/** The share in basis points, or null when it is not a percentage above 0 and up to 100. */
export function shareBp(share: string): number | null {
  try {
    const value = parsePercentBp(share);
    return value >= SHARE_MIN_BP ? value : null;
  } catch {
    return null;
  }
}

export function agreementProblems(form: AgreementForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.investor) problems.investor = "Choose the investor";
  if (!form.branchId) problems.branchId = "Choose the store";
  if (!form.startsOn) problems.startsOn = "Enter the day it starts";
  if (form.endsOn && form.startsOn && form.endsOn < form.startsOn)
    problems.endsOn = "It cannot end before it starts";
  if (form.invested === null || form.invested <= 0)
    problems.invested = "Enter what the investor put in";
  if (shareBp(form.share) === null)
    problems.share = "Enter a percentage above 0 and up to 100, e.g. 40 or 37.5";
  if (form.rent !== null && form.rent <= 0) problems.rent = "Leave it empty for no rent";
  if (!form.agreementRef.trim()) problems.agreementRef = "Enter the agreement's reference";
  else if (tooLong(form.agreementRef, REFERENCE_MAX)) problems.agreementRef = atMost(REFERENCE_MAX);
  if (tooLong(form.note, NOTE_MAX)) problems.note = atMost(NOTE_MAX);
  return problems;
}

/** The `POST /investor-stores` body; call it only when there are no problems. */
export function agreementBody(id: string, form: AgreementForm) {
  return {
    id,
    investorId: form.investor?.id ?? "",
    branchId: form.branchId,
    startsOn: form.startsOn,
    endsOn: form.endsOn || null,
    investedPaisa: form.invested ?? 0,
    profitShareBp: shareBp(form.share) ?? 0,
    monthlyRentPaisa: form.rent,
    agreementRef: form.agreementRef.trim(),
    note: orNull(form.note),
    fileIds: form.files.map((file) => file.id),
  };
}

export interface AgreementEditForm {
  readonly rent: Paisa | null;
  readonly note: string;
  readonly files: readonly FileDto[];
}

export function agreementEditProblems(form: AgreementEditForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.rent !== null && form.rent <= 0) problems.rent = "Leave it empty for no rent";
  if (tooLong(form.note, NOTE_MAX)) problems.note = atMost(NOTE_MAX);
  return problems;
}

/** The `PATCH /investor-stores/:id` body: only what changed; null when nothing did. */
export function agreementEditBody(store: InvestorStoreDto, form: AgreementEditForm) {
  const changes: Record<string, unknown> = {};
  if (form.rent !== store.monthlyRentPaisa) changes.monthlyRentPaisa = form.rent;
  if (form.note.trim() !== (store.note ?? "")) changes.note = orNull(form.note);
  const fileIds = form.files.map((file) => file.id);
  if (fileIds.join() !== store.fileIds.join()) changes.fileIds = fileIds;
  if (Object.keys(changes).length === 0) return null;
  return { ...changes, ifUnmodifiedSince: store.updatedAt };
}

export interface EndForm {
  readonly endsOn: string;
  readonly note: string;
}

export function endProblems(
  form: EndForm,
  store: Pick<InvestorStoreDto, "startsOn" | "endsOn">,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.endsOn) problems.endsOn = "Enter the last day of the agreement";
  else if (form.endsOn < store.startsOn) problems.endsOn = "It cannot end before it starts";
  else if (store.endsOn !== null && form.endsOn > store.endsOn)
    problems.endsOn = `It can end earlier, not after ${formatDate(store.endsOn)}`;
  if (!form.note.trim()) problems.note = "Say why it ends";
  else if (tooLong(form.note, NOTE_MAX)) problems.note = atMost(NOTE_MAX);
  return problems;
}

// Charge form -----------------------------------------------------------------------------------

export interface ChargeForm {
  readonly storeId: string;
  readonly kind: InvestorChargeKind;
  readonly chargedOn: string;
  readonly amount: Paisa | null;
  readonly description: string;
  readonly expense: Ref | null;
  readonly files: readonly FileDto[];
}

export function emptyCharge(storeId: string, today: string): ChargeForm {
  return {
    storeId,
    kind: "electricity",
    chargedOn: today,
    amount: null,
    description: "",
    expense: null,
    files: [],
  };
}

export function chargeProblems(
  form: ChargeForm,
  store: Pick<InvestorStoreDto, "startsOn" | "endsOn"> | null,
  today: string,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.storeId || !store) problems.storeId = "Choose the investor store";
  if (!form.chargedOn) problems.chargedOn = "Enter the day of the charge";
  else if (form.chargedOn > today) problems.chargedOn = "It cannot be in the future";
  else if (
    store &&
    (form.chargedOn < store.startsOn || (store.endsOn && form.chargedOn > store.endsOn))
  )
    problems.chargedOn = `It must fall inside the agreement: ${agreementPeriodText(store)}`;
  if (form.amount === null || form.amount <= 0) problems.amount = "Enter the amount";
  if (!form.description.trim()) problems.description = "Say what it is for, e.g. DESCO bill, May";
  else if (tooLong(form.description, DESCRIPTION_MAX))
    problems.description = atMost(DESCRIPTION_MAX);
  return problems;
}

/** The `POST /investor-charges` body; call it only when there are no problems. */
export function chargeBody(id: string, form: ChargeForm) {
  return {
    id,
    investorStoreId: form.storeId,
    kind: form.kind,
    chargedOn: form.chargedOn,
    amountPaisa: form.amount ?? 0,
    description: form.description.trim(),
    expenseId: form.expense?.id ?? null,
    fileIds: form.files.map((file) => file.id),
  };
}

export function voidProblems(reason: string): Record<string, string> {
  if (!reason.trim()) return { reason: "Say why it is cancelled" };
  return tooLong(reason, NOTE_MAX) ? { reason: atMost(NOTE_MAX) } : {};
}

// The account statement -------------------------------------------------------------------------

export interface EntrySides {
  /** What the entry charged the investor (lowers what we owe), or null. */
  readonly charged: Paisa | null;
  /** What it credited the investor (raises what we owe), or null. */
  readonly credited: Paisa | null;
}

export function entrySides(amountPaisa: number): EntrySides {
  if (amountPaisa < 0)
    return { charged: subtractPaisa(paisa(0), paisa(amountPaisa)), credited: null };
  return { charged: null, credited: paisa(amountPaisa) };
}

/** The period's charges and credits, each as a positive amount. */
export function ledgerTotals(entries: readonly { readonly amountPaisa: number }[]): {
  charged: Paisa;
  credited: Paisa;
} {
  const sides = entries.map((entry) => entrySides(entry.amountPaisa));
  return {
    charged: addPaisa(paisa(0), ...sides.map((side) => side.charged ?? paisa(0))),
    credited: addPaisa(paisa(0), ...sides.map((side) => side.credited ?? paisa(0))),
  };
}

// The store page's profit and loss ---------------------------------------------------------------

/** The store page shows the last twelve months; the full report takes any dates. */
export const RECENT_MONTHS = 12;

/** The first day of the month `RECENT_MONTHS - 1` months before today's. */
export function recentFrom(today: string): string {
  const first = Array.from({ length: RECENT_MONTHS - 1 }).reduce<string>(
    (month) => previousMonth(month),
    monthOf(today),
  );
  return `${first}-01`;
}
