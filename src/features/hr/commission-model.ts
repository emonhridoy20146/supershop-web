import {
  commissionFor,
  formatBDT,
  formatPercentBp,
  formatQty,
  milliQty,
  paisa,
  parsePercentBp,
  parseQty,
  type CommissionBasis,
  type CommissionMethod,
  type CommissionRule,
  type CommissionSchemeDto,
  type Paisa,
} from "@supershop/shared";

/**
 * HRM-09: commission schemes. Amounts are typed in their own unit — taka for net sales and gross
 * margin, units for quantity — and rates as a percentage of the amount or taka per unit sold.
 */

export interface TierForm {
  /** Where the tier starts, for net sales and gross margin. */
  readonly fromPaisa: Paisa | null;
  /** Where the tier starts, for quantity ("120" units). */
  readonly fromQty: string;
  /** Net sales and gross margin: "2.5" (%). */
  readonly ratePercent: string;
  /** Quantity: pay per unit sold. */
  readonly ratePaisa: Paisa | null;
}

export interface PersonRef {
  readonly id: string;
  readonly name: string;
}

export interface SchemeForm {
  readonly name: string;
  readonly basis: CommissionBasis;
  readonly method: CommissionMethod;
  readonly tiers: readonly TierForm[];
  readonly minimumPaisa: Paisa | null;
  readonly minimumQty: string;
  readonly capPaisa: Paisa | null;
  readonly branchIds: readonly string[];
  readonly categoryIds: readonly string[];
  readonly employees: readonly PersonRef[];
  readonly validFrom: string;
  readonly validTo: string;
  readonly isActive: boolean;
}

export const MAX_TIERS = 10;

export const EMPTY_TIER: TierForm = {
  fromPaisa: null,
  fromQty: "",
  ratePercent: "",
  ratePaisa: null,
};

const FIRST_TIER: TierForm = { ...EMPTY_TIER, fromPaisa: paisa(0), fromQty: "0" };

export function emptyScheme(today: string): SchemeForm {
  return {
    name: "",
    basis: "net_sales",
    method: "whole",
    tiers: [FIRST_TIER],
    minimumPaisa: null,
    minimumQty: "",
    capPaisa: null,
    branchIds: [],
    categoryIds: [],
    employees: [],
    validFrom: today,
    validTo: "",
    isActive: true,
  };
}

const isQuantity = (basis: CommissionBasis) => basis === "quantity";

/** A saved scheme as the form shows it; employee names come from `names` (id → name). */
export function schemeForm(
  scheme: CommissionSchemeDto,
  names: Readonly<Record<string, string>>,
): SchemeForm {
  const { rule } = scheme;
  const quantity = isQuantity(rule.basis);
  return {
    name: scheme.name,
    basis: rule.basis,
    method: rule.method,
    tiers: rule.tiers.map((tier) => ({
      fromPaisa: quantity ? null : paisa(tier.from),
      fromQty: quantity ? formatQty(milliQty(tier.from)) : "",
      ratePercent: quantity ? "" : formatPercentBp(tier.rate),
      ratePaisa: quantity ? paisa(tier.rate) : null,
    })),
    minimumPaisa: quantity || rule.minimum === 0 ? null : paisa(rule.minimum),
    minimumQty: quantity && rule.minimum > 0 ? formatQty(milliQty(rule.minimum)) : "",
    capPaisa: rule.capPaisa === null ? null : paisa(rule.capPaisa),
    branchIds: rule.branchIds ?? [],
    categoryIds: rule.categoryIds ?? [],
    employees: (rule.employeeIds ?? []).map((id) => ({ id, name: names[id] ?? "Employee" })),
    validFrom: scheme.validFrom,
    validTo: scheme.validTo ?? "",
    isActive: scheme.isActive,
  };
}

/** Switching between taka and units clears what was typed in the other unit. */
export function withBasis(form: SchemeForm, basis: CommissionBasis): SchemeForm {
  if (isQuantity(form.basis) === isQuantity(basis)) return { ...form, basis };
  return {
    ...form,
    basis,
    tiers: form.tiers.map((_, index) => (index === 0 ? FIRST_TIER : EMPTY_TIER)),
    minimumPaisa: null,
    minimumQty: "",
  };
}

function readQty(text: string): number | null {
  try {
    return parseQty(text.trim());
  } catch {
    return null;
  }
}

function readPercent(text: string): number | null {
  try {
    return parsePercentBp(text);
  } catch {
    return null;
  }
}

function tierFrom(basis: CommissionBasis, tier: TierForm): number | null {
  return isQuantity(basis) ? readQty(tier.fromQty) : tier.fromPaisa;
}

function tierRate(basis: CommissionBasis, tier: TierForm): number | null {
  return isQuantity(basis) ? tier.ratePaisa : readPercent(tier.ratePercent);
}

function minimumOf(form: SchemeForm): number | null {
  if (!isQuantity(form.basis)) return form.minimumPaisa ?? 0;
  return form.minimumQty.trim() === "" ? 0 : readQty(form.minimumQty);
}

export interface SchemeProblems {
  readonly name?: string;
  readonly minimum?: string;
  readonly validTo?: string;
  /** Per tier: where it starts, and its rate. */
  readonly tierFrom: Readonly<Record<number, string>>;
  readonly tierRate: Readonly<Record<number, string>>;
}

function fromProblem(basis: CommissionBasis, tiers: readonly TierForm[], index: number) {
  if (index === 0) return null;
  const from = tierFrom(basis, tiers[index] ?? EMPTY_TIER);
  if (from === null) return "Enter where this tier starts";
  const before = tierFrom(basis, tiers[index - 1] ?? EMPTY_TIER);
  return before !== null && from <= before ? "Start above the tier before" : null;
}

function rateProblem(basis: CommissionBasis, tier: TierForm) {
  if (tierRate(basis, tier) !== null) return null;
  return isQuantity(basis) ? "Enter the pay per unit" : "From 0 % to 100 %";
}

const collect = (entries: readonly (readonly [number, string | null])[]) =>
  Object.fromEntries(entries.filter((entry): entry is [number, string] => entry[1] !== null));

export function schemeProblems(form: SchemeForm): SchemeProblems {
  return {
    ...(form.name.trim() === "" ? { name: "Enter a name" } : {}),
    ...(minimumOf(form) === null ? { minimum: "Enter a quantity, e.g. 25 or 2.5" } : {}),
    ...(form.validTo !== "" && form.validTo < form.validFrom
      ? { validTo: "The scheme ends before it starts" }
      : {}),
    tierFrom: collect(
      form.tiers.map((_, index) => [index, fromProblem(form.basis, form.tiers, index)]),
    ),
    tierRate: collect(form.tiers.map((tier, index) => [index, rateProblem(form.basis, tier)])),
  };
}

export function hasProblems(problems: SchemeProblems): boolean {
  return (
    problems.name !== undefined ||
    problems.minimum !== undefined ||
    problems.validTo !== undefined ||
    Object.keys(problems.tierFrom).length > 0 ||
    Object.keys(problems.tierRate).length > 0
  );
}

const nullIfEmpty = <T>(list: readonly T[]): T[] | null => (list.length === 0 ? null : [...list]);

/** The rule the form describes; call only without problems. */
export function ruleOf(form: SchemeForm): CommissionRule {
  return {
    basis: form.basis,
    method: form.method,
    tiers: form.tiers.map((tier, index) => ({
      from: index === 0 ? 0 : (tierFrom(form.basis, tier) ?? 0),
      rate: tierRate(form.basis, tier) ?? 0,
    })),
    minimum: minimumOf(form) ?? 0,
    capPaisa: form.capPaisa,
    branchIds: nullIfEmpty(form.branchIds),
    categoryIds: nullIfEmpty(form.categoryIds),
    employeeIds: nullIfEmpty(form.employees.map((employee) => employee.id)),
  };
}

export function schemeBody(id: string, form: SchemeForm) {
  return {
    id,
    name: form.name.trim(),
    rule: ruleOf(form),
    validFrom: form.validFrom,
    validTo: form.validTo === "" ? null : form.validTo,
    isActive: form.isActive,
  };
}

/** The PATCH body: only what changed (the start date is fixed once saved). */
export function schemeChanges(scheme: CommissionSchemeDto, form: SchemeForm) {
  const rule = ruleOf(form);
  const validTo = form.validTo === "" ? null : form.validTo;
  return {
    ...(form.name.trim() === scheme.name ? {} : { name: form.name.trim() }),
    ...(JSON.stringify(rule) === JSON.stringify(scheme.rule) ? {} : { rule }),
    ...(validTo === scheme.validTo ? {} : { validTo }),
    ...(form.isActive === scheme.isActive ? {} : { isActive: form.isActive }),
  };
}

// Words -------------------------------------------------------------------------------------------

/** "৳50,000.00" or "120 units": an amount the rule measures. */
export function amountText(basis: CommissionBasis, amount: number): string {
  return isQuantity(basis) ? `${formatQty(milliQty(amount))} units` : formatBDT(paisa(amount));
}

/** "2.5 %" of the amount, or "৳3.00 a unit". */
export function rateText(basis: CommissionBasis, rate: number): string {
  return isQuantity(basis) ? `${formatBDT(paisa(rate))} a unit` : `${formatPercentBp(rate)} %`;
}

/** One line per tier: "From ৳50,000.00: 3 %". */
export function tierLines(rule: CommissionRule): string[] {
  return rule.tiers.map(
    (tier) => `From ${amountText(rule.basis, tier.from)}: ${rateText(rule.basis, tier.rate)}`,
  );
}

/** What the rule pays on an amount typed for the preview, or null when nothing is typed. */
export function previewPay(
  rule: CommissionRule,
  input: { readonly amountPaisa: Paisa | null; readonly amountQty: string },
): Paisa | null {
  const amount = isQuantity(rule.basis) ? readQty(input.amountQty) : input.amountPaisa;
  return amount === null ? null : paisa(commissionFor(rule, amount));
}

/** "2026-12": the month a calculation covers, from a business date. */
export function monthOf(date: string): string {
  return date.slice(0, "yyyy-mm".length);
}
