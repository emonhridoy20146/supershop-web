/**
 * Pure helpers of the segment builder (task 7.6, MKT-02, MKT-08, D-168): one draft per condition
 * type, plain-English summaries, the API's own checks per condition, and the coupon batch.
 */
import {
  CREDIT_ACCOUNT_STATUS_LABELS,
  formatBDT,
  paisa,
  RFM_PRESETS,
  segmentConditionSchema,
  segmentCouponsBodySchema,
  type SegmentCondition,
  type SegmentConditionType,
  type SegmentCreditState,
  type SegmentDto,
  type Paisa,
  type SegmentRules,
} from "@supershop/shared";
import { dhakaInstant } from "@/features/workflow/model";

/** The number of days a new condition starts with. */
const DEFAULT_DAYS = 90;
/** A sensible first range for "not seen lately". */
const LAPSED_DAYS = 60;

export const SEGMENT_CREDIT_STATE_LABELS: Readonly<Record<SegmentCreditState, string>> = {
  none: "No credit account",
  ...CREDIT_ACCOUNT_STATUS_LABELS,
  overdue: "Overdue",
};

/** Each condition type with the values it starts from. */
export function newCondition(type: SegmentConditionType): SegmentCondition {
  switch (type) {
    case "last_visit":
      return { type, within: false, days: LAPSED_DAYS };
    case "frequency":
      return { type, days: DEFAULT_DAYS, minBills: 1, maxBills: null };
    case "spend":
      return { type, days: DEFAULT_DAYS, minPaisa: null, maxPaisa: null };
    case "rfm":
      return { type, recency: [1, 5], frequency: [1, 5], monetary: [1, 5] };
    case "category_affinity":
      return { type, categoryIds: [], days: DEFAULT_DAYS, minSpendPaisa: paisa(0) };
    case "area":
      return { type, areas: [] };
    case "credit_status":
      return { type, states: [] };
    case "tier":
      return { type, tierIds: [], includeNone: false };
    case "customer_group":
      return { type, groupIds: [] };
    case "home_branch":
      return { type, branchIds: [] };
    case "points_balance":
      return { type, min: null, max: null };
    case "joined_within":
      return { type, days: DEFAULT_DAYS };
  }
}

export type RfmPresetKey = keyof typeof RFM_PRESETS;

/** The preset whose ranges the condition matches, if any. */
export function rfmPresetOf(
  condition: Extract<SegmentCondition, { type: "rfm" }>,
): RfmPresetKey | null {
  const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
  const keys = Object.keys(RFM_PRESETS) as RfmPresetKey[];
  return (
    keys.find((key) => {
      const preset = RFM_PRESETS[key];
      return (
        same(preset.recency, condition.recency) &&
        same(preset.frequency, condition.frequency) &&
        same(preset.monetary, condition.monetary)
      );
    }) ?? null
  );
}

export function applyRfmPreset(key: RfmPresetKey): Extract<SegmentCondition, { type: "rfm" }> {
  const preset = RFM_PRESETS[key];
  return {
    type: "rfm",
    recency: [preset.recency[0], preset.recency[1]],
    frequency: [preset.frequency[0], preset.frequency[1]],
    monetary: [preset.monetary[0], preset.monetary[1]],
  };
}

/** Names for ids in a summary ("Gold or Silver"); unknown ids are counted. */
export type NameLookup = (id: string) => string | undefined;

function namesText(ids: readonly string[], lookup: NameLookup, noun: string): string {
  const known = ids.map(lookup).filter((name): name is string => Boolean(name));
  const unknown = ids.length - known.length;
  const parts =
    unknown > 0 ? [...known, `${unknown} other ${noun}${unknown === 1 ? "" : "s"}`] : known;
  return parts.length > 0 ? parts.join(" or ") : `no ${noun} chosen`;
}

function rangeText(min: string | null, max: string | null): string {
  if (min !== null && max !== null) return `between ${min} and ${max}`;
  if (min !== null) return `at least ${min}`;
  if (max !== null) return `at most ${max}`;
  return "any";
}

const money = (value: number | null) => (value === null ? null : formatBDT(paisa(value)));
const whole = (value: number | null) => (value === null ? null : value.toLocaleString("en-US"));
const scoreText = ([lo, hi]: readonly [number, number]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

/** One condition in plain English, for the rules summary. */
export function conditionText(condition: SegmentCondition, lookup: NameLookup): string {
  switch (condition.type) {
    case "last_visit":
      return condition.within
        ? `Visited in the last ${condition.days} days`
        : `Not visited in the last ${condition.days} days (or never)`;
    case "frequency":
      return `${rangeText(whole(condition.minBills), whole(condition.maxBills))} bills in the last ${condition.days} days`;
    case "spend":
      return `Spent ${rangeText(money(condition.minPaisa), money(condition.maxPaisa))} in the last ${condition.days} days`;
    case "rfm": {
      const preset = rfmPresetOf(condition);
      const scores = `recency ${scoreText(condition.recency)}, frequency ${scoreText(condition.frequency)}, spend ${scoreText(condition.monetary)}`;
      return preset ? `RFM: ${RFM_PRESETS[preset].label} (${scores})` : `RFM: ${scores}`;
    }
    case "category_affinity": {
      const spend =
        condition.minSpendPaisa > 0
          ? ` for at least ${formatBDT(paisa(condition.minSpendPaisa))}`
          : "";
      return `Bought from ${namesText(condition.categoryIds, lookup, "category")}${spend} in the last ${condition.days} days`;
    }
    case "area":
      return condition.areas.length > 0
        ? `Lives in ${condition.areas.join(" or ")}`
        : "Lives in: no area given";
    case "credit_status":
      return `Credit: ${condition.states.map((state) => SEGMENT_CREDIT_STATE_LABELS[state].toLowerCase()).join(" or ") || "nothing chosen"}`;
    case "tier": {
      const tiers =
        condition.tierIds.length > 0 ? namesText(condition.tierIds, lookup, "tier") : null;
      if (tiers && condition.includeNone) return `In ${tiers}, or no tier`;
      if (tiers) return `In ${tiers}`;
      return condition.includeNone ? "Without a tier" : "Tier: nothing chosen";
    }
    case "customer_group":
      return `In ${namesText(condition.groupIds, lookup, "group")}`;
    case "home_branch":
      return `Home branch ${namesText(condition.branchIds, lookup, "branch")}`;
    case "points_balance":
      return `Points balance ${rangeText(whole(condition.min), whole(condition.max))}`;
    case "joined_within":
      return `Joined in the last ${condition.days} days`;
  }
}

/** "Every condition" / "Any condition", plus the consent filter. */
export function rulesText(rules: SegmentRules, lookup: NameLookup): string[] {
  const lines = rules.conditions.map((condition) => conditionText(condition, lookup));
  const joined =
    rules.conditions.length > 1
      ? [`${rules.match === "all" ? "All" : "Any"} of:`, ...lines]
      : lines;
  return rules.marketingConsentOnly ? [...joined, "Only customers who allow offers"] : joined;
}

/** What the API would say about one condition, or null when it is fine. */
export function conditionProblem(condition: SegmentCondition): string | null {
  const parsed = segmentConditionSchema.safeParse(condition);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const field = String(issue?.path[0] ?? "");
  if (field === "days") return "Enter a number of days from 1 to 3650";
  if (["categoryIds", "groupIds", "branchIds", "states", "areas"].includes(field))
    return "Choose at least one";
  if (
    ["minBills", "maxBills", "minPaisa", "maxPaisa", "min", "max", "minSpendPaisa"].includes(field)
  )
    return "Amounts and counts cannot be negative";
  return issue?.message ?? "Check this condition";
}

/** Areas typed as "Mirpur, Uttara" → ["Mirpur", "Uttara"]. */
export const areasOf = (text: string): string[] =>
  text
    .split(",")
    .map((area) => area.trim())
    .filter((area) => area.length > 0);

/** A whole number typed in a box, or null when it is blank. */
export function wholeOrNull(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? Math.trunc(value) : null;
}

// Segment form -------------------------------------------------------------------------------------

export interface SegmentForm {
  readonly name: string;
  readonly description: string;
  readonly isDynamic: boolean;
  readonly rules: SegmentRules;
  readonly isActive: boolean;
}

export const emptySegmentForm = (): SegmentForm => ({
  name: "",
  description: "",
  isDynamic: true,
  rules: { match: "all", conditions: [], marketingConsentOnly: false },
  isActive: true,
});

export const segmentFormOf = (segment: SegmentDto): SegmentForm => ({
  name: segment.name,
  description: segment.description ?? "",
  isDynamic: segment.isDynamic,
  rules: segment.rules,
  isActive: segment.isActive,
});

export function segmentBody(form: SegmentForm) {
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    isDynamic: form.isDynamic,
    rules: form.rules,
    isActive: form.isActive,
  };
}

export interface SegmentProblems {
  readonly name?: string;
  readonly conditions?: string;
  /** By condition index. */
  readonly byCondition: Readonly<Record<number, string>>;
}

export function segmentProblems(form: SegmentForm): SegmentProblems {
  const byCondition = Object.fromEntries(
    form.rules.conditions
      .map((condition, index) => [index, conditionProblem(condition)] as const)
      .filter((entry): entry is readonly [number, string] => entry[1] !== null),
  );
  return {
    ...(form.name.trim() ? {} : { name: "Name the segment" }),
    ...(form.isDynamic && form.rules.conditions.length === 0
      ? { conditions: "A dynamic segment needs at least one condition" }
      : {}),
    byCondition,
  };
}

export const hasProblems = (problems: SegmentProblems) =>
  Boolean(problems.name || problems.conditions) || Object.keys(problems.byCondition).length > 0;

// Targeted coupons ---------------------------------------------------------------------------------

export interface CouponForm {
  readonly promotionId: string;
  readonly prefix: string;
  readonly maxUsesPerCoupon: string;
  readonly minBill: Paisa | null;
  /** `YYYY-MM-DDTHH:mm`, Dhaka time; blank = from now. */
  readonly validFrom: string;
  readonly validTo: string;
}

export const emptyCouponForm = (): CouponForm => ({
  promotionId: "",
  prefix: "",
  maxUsesPerCoupon: "1",
  minBill: null,
  validFrom: "",
  validTo: "",
});

export function couponBody(form: CouponForm, batchId: string) {
  return {
    batchId,
    promotionId: form.promotionId,
    prefix: form.prefix.trim().toUpperCase(),
    maxUsesPerCoupon: wholeOrNull(form.maxUsesPerCoupon) ?? 1,
    minBillPaisa: form.minBill ?? 0,
    validFrom: form.validFrom ? dhakaInstant(form.validFrom) : null,
    validTo: dhakaInstant(form.validTo) ?? "",
  };
}

const COUPON_FIELD: Readonly<Record<string, keyof CouponForm>> = {
  promotionId: "promotionId",
  prefix: "prefix",
  maxUsesPerCoupon: "maxUsesPerCoupon",
  minBillPaisa: "minBill",
  validFrom: "validFrom",
  validTo: "validTo",
};

export function couponProblems(
  form: CouponForm,
  batchId: string,
): Partial<Record<keyof CouponForm, string>> {
  const early: Partial<Record<keyof CouponForm, string>> = {
    ...(form.promotionId ? {} : { promotionId: "Choose the promotion" }),
    ...(form.validTo ? {} : { validTo: "Say until when the coupons work" }),
  };
  if (Object.keys(early).length > 0) return early;
  const parsed = segmentCouponsBodySchema.safeParse(couponBody(form, batchId));
  if (parsed.success) return {};
  return parsed.error.issues.reduce<Partial<Record<keyof CouponForm, string>>>(
    (problems, issue) => {
      const field = COUPON_FIELD[String(issue.path[0])];
      return field && !problems[field] ? { ...problems, [field]: issue.message } : problems;
    },
    {},
  );
}
