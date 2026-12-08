import {
  calendarPeriodOf,
  formatBDT,
  paisa,
  parsePercentBp,
  supplierTermConfigSchemas,
  type FeePeriod,
  type Paisa,
  type SupplierClaimStatus,
  type SupplierClaimType,
  type SupplierTermDto,
  type SupplierTermType,
  type TermPeriod,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";
import { formatPercent } from "@/lib/format";

/** SRM-03 */
export const TERM_TYPE_LABELS: Readonly<Record<SupplierTermType, string>> = {
  base_discount: "Base discount",
  volume_rebate: "Volume rebate",
  listing_fee: "Listing fee",
  display_fee: "Display fee",
  promo_fund: "Promotional fund",
  payment_discount: "Early payment discount",
};

export const TERM_TYPE_HINTS: Readonly<Record<SupplierTermType, string>> = {
  base_discount: "Off the supplier's list price on every order. Shown to buyers; not posted.",
  volume_rebate:
    "Earned on a period's purchases: the rate of the highest slab reached applies to the whole amount.",
  listing_fee: "What the supplier pays to have products listed. Accrued for each period.",
  display_fee: "What the supplier pays for shelf or display space. Accrued for each period.",
  promo_fund: "Money the supplier gives towards promotions. Accrued for each period.",
  payment_discount: "Off a bill paid early. Shown to whoever pays; not posted.",
};

export const PERIOD_LABELS: Readonly<Record<FeePeriod, string>> = {
  once: "One-off",
  month: "A month",
  quarter: "A quarter",
  year: "A year",
};

const PER_PERIOD: Readonly<Record<FeePeriod, string>> = {
  once: "once",
  month: "a month",
  quarter: "a quarter",
  year: "a year",
};

/** SRM-05 */
export const CLAIM_TYPE_LABELS: Readonly<Record<SupplierClaimType, string>> = {
  damage: "Damaged goods",
  expiry: "Expired goods",
  short_supply: "Short supply",
  price_difference: "Price difference",
  other: "Other",
  promotion_funding: "Promotion funding",
};

export const CLAIM_STATUS: Readonly<
  Record<SupplierClaimStatus, { status: Status; label: string }>
> = {
  raised: { status: "pending", label: "Open" },
  accepted: { status: "approved", label: "Accepted" },
  rejected: { status: "rejected", label: "Rejected" },
  settled: { status: "completed", label: "Settled" },
};

export const CLAIM_REF_LABELS = {
  goods_receipt: "Goods receipt",
  purchase_return: "Purchase return",
  shipment: "Shipment",
} as const;
export type ClaimRefType = keyof typeof CLAIM_REF_LABELS;

function isClaimRefType(value: string): value is ClaimRefType {
  return value in CLAIM_REF_LABELS;
}

/** A claim's document chosen as "goods_receipt:<id>", or null for none. */
export function claimRefOf(value: string): { refType: ClaimRefType; refId: string } | null {
  const [refType = "", refId = ""] = value.split(":");
  return isClaimRefType(refType) && refId !== "" ? { refType, refId } : null;
}

/** "Goods receipt", or "Document" for a type this screen does not know. */
export function claimRefLabel(refType: string): string {
  if (refType === "funder_claim") return "Promotion funder claim";
  return isClaimRefType(refType) ? CLAIM_REF_LABELS[refType] : "Document";
}

/** Where the document a claim is about lives in the back office. */
export function claimRefHref(refType: string | null, refId: string | null): string | null {
  if (!refType || !refId) return null;
  if (refType === "goods_receipt") return `/purchasing/receipts/${refId}`;
  if (refType === "purchase_return") return `/purchasing/returns/${refId}`;
  if (refType === "shipment") return `/warehouse/shipments/${refId}`;
  if (refType === "funder_claim") return `/promotions/claims/${refId}`;
  return null;
}

/** One line on what a term gives: "5% off every order", "৳5,000.00 a month". */
export function termSummary(term: Pick<SupplierTermDto, "type" | "config">): string {
  switch (term.type) {
    case "base_discount": {
      const config = supplierTermConfigSchemas.base_discount.safeParse(term.config);
      return config.success ? `${formatPercent(config.data.rateBp)} off every order` : "—";
    }
    case "payment_discount": {
      const config = supplierTermConfigSchemas.payment_discount.safeParse(term.config);
      return config.success
        ? `${formatPercent(config.data.rateBp)} off if paid within ${config.data.withinDays} day${config.data.withinDays === 1 ? "" : "s"}`
        : "—";
    }
    case "volume_rebate": {
      const config = supplierTermConfigSchemas.volume_rebate.safeParse(term.config);
      if (!config.success) return "—";
      const slabs = config.data.slabs
        .map((slab) => `${formatPercent(slab.rateBp)} from ${formatBDT(paisa(slab.fromPaisa))}`)
        .join(" · ");
      return `${slabs} of purchases ${PER_PERIOD[config.data.period]}`;
    }
    case "listing_fee":
    case "display_fee":
    case "promo_fund": {
      const config = supplierTermConfigSchemas[term.type].safeParse(term.config);
      return config.success
        ? `${formatBDT(paisa(config.data.amountPaisa))} ${PER_PERIOD[config.data.period]}`
        : "—";
    }
  }
}

/** A volume rebate slab as typed: purchases from an amount earn a percentage. */
export interface SlabDraft {
  readonly from: Paisa | null;
  readonly rate: string;
}

/** The term form's values, for every type (only the ones the type uses are read). */
export interface TermDraft {
  readonly type: SupplierTermType;
  readonly name: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly rate: string;
  readonly withinDays: string;
  readonly amount: Paisa | null;
  readonly feePeriod: FeePeriod;
  readonly rebatePeriod: TermPeriod;
  readonly slabs: readonly SlabDraft[];
}

export function emptyTermDraft(type: SupplierTermType, today: string): TermDraft {
  return {
    type,
    name: "",
    validFrom: today,
    validTo: "",
    rate: "",
    withinDays: "",
    amount: null,
    feePeriod: "month",
    rebatePeriod: "quarter",
    slabs: [{ from: paisa(0), rate: "" }],
  };
}

/** The form's values for an existing term, so it can be changed. */
export function termDraftOf(term: SupplierTermDto): TermDraft {
  const draft: TermDraft = {
    ...emptyTermDraft(term.type, term.validFrom),
    name: term.name,
    validTo: term.validTo ?? "",
  };
  switch (term.type) {
    case "base_discount": {
      const config = supplierTermConfigSchemas.base_discount.safeParse(term.config);
      return config.success
        ? { ...draft, rate: formatPercent(config.data.rateBp, { symbol: false }) }
        : draft;
    }
    case "payment_discount": {
      const config = supplierTermConfigSchemas.payment_discount.safeParse(term.config);
      return config.success
        ? {
            ...draft,
            rate: formatPercent(config.data.rateBp, { symbol: false }),
            withinDays: String(config.data.withinDays),
          }
        : draft;
    }
    case "volume_rebate": {
      const config = supplierTermConfigSchemas.volume_rebate.safeParse(term.config);
      return config.success
        ? {
            ...draft,
            rebatePeriod: config.data.period,
            slabs: config.data.slabs.map((slab) => ({
              from: paisa(slab.fromPaisa),
              rate: formatPercent(slab.rateBp, { symbol: false }),
            })),
          }
        : draft;
    }
    case "listing_fee":
    case "display_fee":
    case "promo_fund": {
      const config = supplierTermConfigSchemas[term.type].safeParse(term.config);
      return config.success
        ? { ...draft, amount: paisa(config.data.amountPaisa), feePeriod: config.data.period }
        : draft;
    }
  }
}

type Problem = { readonly field: string; readonly message: string };

function rateOf(text: string): number | null {
  try {
    const bp = parsePercentBp(text);
    return bp > 10_000 ? null : bp;
  } catch {
    return null;
  }
}

/**
 * The term's `config` as the API takes it, or the first problem with the field it belongs to
 * (`rate`, `withinDays`, `amount`, `slab-<n>`, `name`, `validTo`).
 */
export function termConfigOf(
  draft: TermDraft,
): { config: Record<string, unknown> } | { problem: Problem } {
  const fail = (field: string, message: string) => ({ problem: { field, message } });
  if (draft.name.trim() === "") return fail("name", "Name the term");
  if (draft.validTo !== "" && draft.validTo < draft.validFrom)
    return fail("validTo", "Ends before it starts");
  switch (draft.type) {
    case "base_discount": {
      const rateBp = rateOf(draft.rate);
      return rateBp === null || rateBp === 0
        ? fail("rate", "A percentage above 0, up to 100")
        : { config: { rateBp } };
    }
    case "payment_discount": {
      const rateBp = rateOf(draft.rate);
      if (rateBp === null || rateBp === 0) return fail("rate", "A percentage above 0, up to 100");
      const days = Number(draft.withinDays.trim());
      if (draft.withinDays.trim() === "" || !Number.isInteger(days) || days < 1 || days > 365)
        return fail("withinDays", "Whole days, 1 to 365");
      return { config: { rateBp, withinDays: days } };
    }
    case "volume_rebate": {
      if (draft.slabs.length === 0) return fail("slab-0", "Add at least one slab");
      const slabs: { fromPaisa: number; rateBp: number }[] = [];
      for (const [index, slab] of draft.slabs.entries()) {
        if (slab.from === null) return fail(`slab-${index}`, "Enter where the slab starts");
        const rateBp = rateOf(slab.rate);
        if (rateBp === null) return fail(`slab-${index}`, "A percentage, 0 to 100");
        const previous = slabs.at(-1);
        if (previous && slab.from <= previous.fromPaisa)
          return fail(`slab-${index}`, "Each slab starts above the one before");
        slabs.push({ fromPaisa: slab.from, rateBp });
      }
      return { config: { period: draft.rebatePeriod, slabs } };
    }
    case "listing_fee":
    case "display_fee":
    case "promo_fund":
      return draft.amount === null || draft.amount <= 0
        ? fail("amount", "Enter the amount")
        : { config: { amountPaisa: draft.amount, period: draft.feePeriod } };
  }
}

export interface AccrualPeriod {
  readonly value: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  readonly kind: TermPeriod;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function range(year: number, fromMonth: number, toMonth: number): { from: string; to: string } {
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    from: `${year}-${pad(fromMonth)}-01`,
    to: `${year}-${pad(toMonth)}-${pad(lastDay(year, toMonth))}`,
  };
}

/**
 * SRM-04: the finished calendar periods an accrual can run for, newest first — the last twelve
 * months, the last four quarters and the last two years before `today`.
 */
export function accrualPeriods(today: string): AccrualPeriod[] {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const periods: AccrualPeriod[] = [];
  for (let back = 1; back <= 12; back += 1) {
    const index = year * 12 + (month - 1) - back;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    periods.push({
      value: `m-${y}-${m}`,
      label: `${MONTHS[m - 1]} ${y}`,
      kind: "month",
      ...range(y, m, m),
    });
  }
  const quarter = Math.floor((month - 1) / 3);
  for (let back = 1; back <= 4; back += 1) {
    const index = year * 4 + quarter - back;
    const y = Math.floor(index / 4);
    const q = (index % 4) + 1;
    periods.push({
      value: `q-${y}-${q}`,
      label: `Q${q} ${y} (${MONTHS[(q - 1) * 3]?.slice(0, 3)}–${MONTHS[q * 3 - 1]?.slice(0, 3)})`,
      kind: "quarter",
      ...range(y, (q - 1) * 3 + 1, q * 3),
    });
  }
  for (let back = 1; back <= 2; back += 1) {
    const y = year - back;
    periods.push({ value: `y-${y}`, label: `Year ${y}`, kind: "year", ...range(y, 1, 12) });
  }
  return periods.filter((period) => calendarPeriodOf(period.from, period.to) === period.kind);
}

/** "Nov 2026", "Q3 2026", "2026" or the plain dates for an accrual's period. */
export function periodText(from: string, to: string): string {
  const kind = calendarPeriodOf(from, to);
  const [year, month] = from.split("-").map(Number) as [number, number];
  if (kind === "month") return `${MONTHS[month - 1]?.slice(0, 3)} ${year}`;
  if (kind === "quarter") return `Q${Math.floor((month - 1) / 3) + 1} ${year}`;
  if (kind === "year") return String(year);
  return `${from} – ${to}`;
}
