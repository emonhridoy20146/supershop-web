/** Pure helpers of the membership-tier screens (task 7.6, MKT-01, D-168). */
import {
  addPaisa,
  createTierBodySchema,
  divRoundHalfUp,
  MAX_EARN_MULTIPLIER_BP,
  MIN_EARN_MULTIPLIER_BP,
  paisa,
  type Paisa,
  type TierDto,
} from "@supershop/shared";

/** Basis points in one whole (×1, 100 %). */
const BP_PER_ONE = 10_000;
/** The multiplier steps offered: ×1, ×1.25 … ×5. */
const MULTIPLIER_STEP_BP = 2_500;
/** The highest rank the API accepts. */
export const MAX_TIER_RANK = 20;

/** "×1", "×1.25", "×2". */
export function multiplierText(bp: number): string {
  return `×${(bp / BP_PER_ONE).toString()}`;
}

/** The earn multipliers to choose from, ×1 to ×5 in quarter steps. */
export const MULTIPLIER_OPTIONS: readonly { value: string; label: string }[] = Array.from(
  { length: (MAX_EARN_MULTIPLIER_BP - MIN_EARN_MULTIPLIER_BP) / MULTIPLIER_STEP_BP + 1 },
  (_, index) => {
    const bp = MIN_EARN_MULTIPLIER_BP + index * MULTIPLIER_STEP_BP;
    return { value: String(bp), label: `${multiplierText(bp)} points` };
  },
);

export interface TierForm {
  readonly name: string;
  readonly rank: string;
  readonly minSpend: Paisa | null;
  readonly earnMultiplierBp: string;
  readonly benefits: string;
  readonly isActive: boolean;
}

/** A new tier one rank above the best there is. */
export function emptyTierForm(tiers: readonly Pick<TierDto, "rank">[]): TierForm {
  const top = tiers.reduce((best, tier) => Math.max(best, tier.rank), 0);
  return {
    name: "",
    rank: String(Math.min(MAX_TIER_RANK, top + 1)),
    minSpend: null,
    earnMultiplierBp: String(MIN_EARN_MULTIPLIER_BP),
    benefits: "",
    isActive: true,
  };
}

export function tierFormOf(tier: TierDto): TierForm {
  return {
    name: tier.name,
    rank: String(tier.rank),
    minSpend: paisa(tier.minSpendPaisa),
    earnMultiplierBp: String(tier.earnMultiplierBp),
    benefits: tier.benefits ?? "",
    isActive: tier.isActive,
  };
}

export function tierBody(form: TierForm) {
  return {
    name: form.name.trim(),
    rank: Number(form.rank),
    minSpendPaisa: form.minSpend ?? 0,
    earnMultiplierBp: Number(form.earnMultiplierBp),
    benefits: form.benefits.trim() || null,
    isActive: form.isActive,
  };
}

const FIELD_OF: Readonly<Record<string, keyof TierForm>> = {
  name: "name",
  rank: "rank",
  minSpendPaisa: "minSpend",
  earnMultiplierBp: "earnMultiplierBp",
  benefits: "benefits",
};

/** The API's own checks, by form field. */
export function tierProblems(form: TierForm, id: string): Partial<Record<keyof TierForm, string>> {
  if (!form.name.trim()) return { name: "Name the tier" };
  if (form.minSpend === null) return { minSpend: "Enter the spend that earns it (0 for everyone)" };
  const parsed = createTierBodySchema.safeParse({ ...tierBody(form), id });
  if (parsed.success) return {};
  return parsed.error.issues.reduce<Partial<Record<keyof TierForm, string>>>((problems, issue) => {
    const field = FIELD_OF[String(issue.path[0])];
    return field && !problems[field] ? { ...problems, [field]: issue.message } : problems;
  }, {});
}

/** How far the qualifying spend is towards the next tier, in basis points (0–10 000). */
export function progressBp(spentPaisa: number, neededPaisa: number): number {
  const total = addPaisa(paisa(spentPaisa), paisa(neededPaisa));
  if (total <= 0) return BP_PER_ONE;
  return Number(divRoundHalfUp(BigInt(spentPaisa) * BigInt(BP_PER_ONE), BigInt(total)));
}
