/**
 * The promotion editor's form state, and its translation to and from the API (PRC-03…05, 07,
 * 13…15, 17, 19). Pure functions: no React, so they are unit-tested.
 */
import {
  formatBDT,
  formatPercentBp,
  formatQty,
  milliQty,
  paisa,
  parsePercentBp,
  PAYMENT_METHOD_LABELS,
  type MilliQty,
  type Paisa,
  type PaymentMethod,
  type PromotionDto,
  type PromotionFundingSource,
  type PromotionTargetType,
  type PromotionType,
  type SaleChannel,
} from "@supershop/shared";

export interface TargetRef {
  readonly type: PromotionTargetType;
  readonly id: string;
  readonly name: string;
}

export type MixRewardKind = "set_price" | "percent" | "cheapest_free";
export type BillRewardKind = "percent" | "amount" | "free_item";

export interface BillTierForm {
  readonly key: string;
  readonly minBill: Paisa | null;
  readonly kind: BillRewardKind;
  readonly percent: string;
  readonly maxDiscount: Paisa | null;
  readonly amount: Paisa | null;
  readonly freeItem: TargetRef | null;
  readonly freeQty: MilliQty | null;
}

export interface BundleComponentForm {
  readonly key: string;
  readonly target: TargetRef | null;
  readonly qty: MilliQty | null;
}

export interface PromotionForm {
  readonly name: string;
  readonly description: string;
  readonly type: PromotionType;
  readonly percent: string;
  readonly amount: Paisa | null;
  readonly fixedPrice: Paisa | null;
  readonly buyQty: MilliQty | null;
  readonly getQty: MilliQty | null;
  readonly rewardPercent: string;
  readonly rewardTargets: readonly TargetRef[];
  readonly autoAddReward: TargetRef | null;
  readonly multiQty: MilliQty | null;
  readonly multiPrice: Paisa | null;
  readonly mixQty: MilliQty | null;
  readonly mixKind: MixRewardKind;
  readonly mixPrice: Paisa | null;
  readonly mixPercent: string;
  readonly mixFreeQty: MilliQty | null;
  readonly components: readonly BundleComponentForm[];
  readonly bundlePrice: Paisa | null;
  readonly tiers: readonly BillTierForm[];
  readonly stackable: boolean;
  readonly maxApplications: string;
  readonly appliesToAll: boolean;
  readonly targets: readonly TargetRef[];
  readonly exclusions: readonly TargetRef[];
  /** `datetime-local` values, Dhaka time. */
  readonly startsAt: string;
  readonly endsAt: string;
  readonly scheduled: boolean;
  readonly days: readonly number[];
  readonly windows: readonly { readonly from: string; readonly to: string }[];
  readonly priority: string;
  readonly branchIds: readonly string[];
  readonly channels: readonly SaleChannel[];
  readonly memberOnly: boolean;
  readonly groupIds: readonly string[];
  /** Membership tiers (MKT-01); none = every customer. */
  readonly tierIds: readonly string[];
  readonly couponOnly: boolean;
  readonly tenderOn: boolean;
  readonly tenderMethods: readonly PaymentMethod[];
  readonly binPrefixes: string;
  readonly campaignCodes: string;
  readonly minTender: Paisa | null;
  readonly maxPerBill: Paisa | null;
  readonly budget: Paisa | null;
  readonly perCustomerBudget: Paisa | null;
  readonly maxUses: string;
  readonly maxUsesPerCustomer: string;
  readonly fundingSource: PromotionFundingSource;
  readonly funder: { readonly id: string; readonly name: string } | null;
  readonly fundingShare: string;
  /** PRC-15 (D-191): most the funder pays over the campaign, and per customer. */
  readonly funderCampaignCap: Paisa | null;
  readonly funderCustomerCap: Paisa | null;
}

let keyCounter = 0;
export const newKey = (prefix: string) => `${prefix}-${(keyCounter += 1)}`;

export const blankTier = (): BillTierForm => ({
  key: newKey("tier"),
  minBill: null,
  kind: "percent",
  percent: "",
  maxDiscount: null,
  amount: null,
  freeItem: null,
  freeQty: milliQty(1000),
});

/** `datetime-local` text in Dhaka time for an instant. */
export function toLocalInput(instant: string): string {
  const shifted = new Date(Date.parse(instant) + 6 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 16);
}

/** An instant for `datetime-local` text read as Dhaka time; null when empty or invalid. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const at = new Date(`${value}:00+06:00`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

export function emptyForm(now: Date): PromotionForm {
  return {
    name: "",
    description: "",
    type: "percent",
    percent: "",
    amount: null,
    fixedPrice: null,
    buyQty: milliQty(2000),
    getQty: milliQty(1000),
    rewardPercent: "100",
    rewardTargets: [],
    autoAddReward: null,
    multiQty: milliQty(3000),
    multiPrice: null,
    mixQty: milliQty(3000),
    mixKind: "set_price",
    mixPrice: null,
    mixPercent: "",
    mixFreeQty: milliQty(1000),
    components: [
      { key: newKey("component"), target: null, qty: milliQty(1000) },
      { key: newKey("component"), target: null, qty: milliQty(1000) },
    ],
    bundlePrice: null,
    tiers: [blankTier()],
    stackable: false,
    maxApplications: "",
    appliesToAll: false,
    targets: [],
    exclusions: [],
    startsAt: toLocalInput(now.toISOString()),
    endsAt: "",
    scheduled: false,
    days: [1, 2, 3, 4, 5, 6, 7],
    windows: [],
    priority: "0",
    branchIds: [],
    channels: [],
    memberOnly: false,
    groupIds: [],
    tierIds: [],
    couponOnly: false,
    tenderOn: false,
    tenderMethods: [],
    binPrefixes: "",
    campaignCodes: "",
    minTender: null,
    maxPerBill: null,
    budget: null,
    perCustomerBudget: null,
    maxUses: "",
    maxUsesPerCustomer: "",
    fundingSource: "shop",
    funder: null,
    fundingShare: "",
    funderCampaignCap: null,
    funderCustomerCap: null,
  };
}

const list = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const optionalInt = (text: string) => (text.trim() === "" ? null : Number(text));

/** A percentage typed as text, in basis points; NaN when it is not a percentage. */
function bp(text: string): number {
  try {
    return parsePercentBp(text);
  } catch {
    return Number.NaN;
  }
}

const target = (ref: TargetRef) => ({ type: ref.type, id: ref.id });

/** The type's `config` as the API takes it. */
export function configOf(form: PromotionForm): Record<string, unknown> {
  const maxApplications = optionalInt(form.maxApplications);
  switch (form.type) {
    case "percent":
      return { type: "percent", percentBp: bp(form.percent) };
    case "amount":
      return { type: "amount", amountPaisa: form.amount };
    case "fixed_price":
      return { type: "fixed_price", pricePaisa: form.fixedPrice };
    case "buy_x_get_y":
      return {
        type: "buy_x_get_y",
        buyQtyMilli: form.buyQty,
        getQtyMilli: form.getQty,
        rewardTargets: form.rewardTargets.map(target),
        rewardPercentBp: bp(form.rewardPercent),
        maxApplications,
        autoAddRewardVariantId: form.autoAddReward?.id ?? null,
      };
    case "multi_buy":
      return {
        type: "multi_buy",
        qtyMilli: form.multiQty,
        pricePaisa: form.multiPrice,
        maxApplications,
      };
    case "mix_and_match":
      return {
        type: "mix_and_match",
        qtyMilli: form.mixQty,
        reward:
          form.mixKind === "set_price"
            ? { kind: "set_price", pricePaisa: form.mixPrice }
            : form.mixKind === "percent"
              ? { kind: "percent", percentBp: bp(form.mixPercent) }
              : { kind: "cheapest_free", freeQtyMilli: form.mixFreeQty },
        maxApplications,
      };
    case "bundle_price":
      return {
        type: "bundle_price",
        components: form.components.map((component) => ({
          target: component.target ? target(component.target) : null,
          qtyMilli: component.qty,
        })),
        pricePaisa: form.bundlePrice,
        maxApplications,
      };
    case "bill_discount":
      return {
        type: "bill_discount",
        tiers: form.tiers.map((tier) => ({
          minBillPaisa: tier.minBill ?? 0,
          reward:
            tier.kind === "percent"
              ? { kind: "percent", percentBp: bp(tier.percent), maxDiscountPaisa: tier.maxDiscount }
              : tier.kind === "amount"
                ? { kind: "amount", amountPaisa: tier.amount }
                : {
                    kind: "free_item",
                    variantId: tier.freeItem?.id ?? null,
                    qtyMilli: tier.freeQty,
                  },
        })),
        stackable: form.stackable,
      };
  }
}

/** The create body (without `id`) for a form; the server checks it with the same schema. */
export function bodyOf(form: PromotionForm): Record<string, unknown> {
  const usesTargets = form.type !== "bundle_price" && form.type !== "bill_discount";
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    config: configOf(form),
    startsAt: fromLocalInput(form.startsAt),
    endsAt: fromLocalInput(form.endsAt),
    schedule: form.scheduled
      ? { daysOfWeek: [...form.days].sort((a, b) => a - b), windows: form.windows }
      : null,
    priority: optionalInt(form.priority) ?? 0,
    branchIds: form.branchIds,
    channels: form.channels,
    appliesToAll: usesTargets && form.appliesToAll,
    targets: usesTargets && !form.appliesToAll ? form.targets.map(target) : [],
    exclusions: form.exclusions.map(target),
    eligibility: {
      memberOnly: form.memberOnly || form.groupIds.length > 0 || form.tierIds.length > 0,
      customerGroupIds: form.groupIds,
      tierIds: form.tierIds,
    },
    couponOnly: form.couponOnly,
    tender: form.tenderOn
      ? {
          methods: form.tenderMethods,
          cardBinPrefixes: list(form.binPrefixes),
          campaignCodes: list(form.campaignCodes).map((code) => code.toUpperCase()),
          minTenderPaisa: form.minTender ?? 0,
        }
      : null,
    limits: {
      maxDiscountPerBillPaisa: form.maxPerBill,
      campaignBudgetPaisa: form.budget,
      perCustomerBudgetPaisa: form.perCustomerBudget,
      maxUses: optionalInt(form.maxUses),
      maxUsesPerCustomer: optionalInt(form.maxUsesPerCustomer),
    },
    funding: {
      source: form.fundingSource,
      funderId: form.fundingSource === "shop" ? null : (form.funder?.id ?? null),
      shareBp: form.fundingSource === "shop" ? 0 : bp(form.fundingShare || "0"),
      campaignCapPaisa: form.fundingSource === "shop" ? null : form.funderCampaignCap,
      perCustomerCapPaisa: form.fundingSource === "shop" ? null : form.funderCustomerCap,
    },
  };
}

const pct = (value: number) => `${formatPercentBp(value)}%`;

/** A promotion in the editor. */
export function formOf(promotion: PromotionDto, now: Date): PromotionForm {
  const base = emptyForm(now);
  const config = promotion.config;
  const names = new Map(
    [...promotion.targets, ...promotion.exclusions].map((entry) => [
      `${entry.type}:${entry.id}`,
      entry.name,
    ]),
  );
  const ref = (entry: { type: PromotionTargetType; id: string }): TargetRef => ({
    ...entry,
    name: names.get(`${entry.type}:${entry.id}`) ?? entry.id,
  });
  const fromConfig: Partial<PromotionForm> = (() => {
    switch (config.type) {
      case "percent":
        return { percent: pct(config.percentBp).replace("%", "") };
      case "amount":
        return { amount: paisa(config.amountPaisa) };
      case "fixed_price":
        return { fixedPrice: paisa(config.pricePaisa) };
      case "buy_x_get_y":
        return {
          buyQty: milliQty(config.buyQtyMilli),
          getQty: milliQty(config.getQtyMilli),
          rewardPercent: pct(config.rewardPercentBp).replace("%", ""),
          rewardTargets: config.rewardTargets.map(ref),
          autoAddReward: config.autoAddRewardVariantId
            ? {
                type: "variant",
                id: config.autoAddRewardVariantId,
                name: names.get(`variant:${config.autoAddRewardVariantId}`) ?? "Gift item",
              }
            : null,
          maxApplications: config.maxApplications === null ? "" : String(config.maxApplications),
        };
      case "multi_buy":
        return {
          multiQty: milliQty(config.qtyMilli),
          multiPrice: paisa(config.pricePaisa),
          maxApplications: config.maxApplications === null ? "" : String(config.maxApplications),
        };
      case "mix_and_match":
        return {
          mixQty: milliQty(config.qtyMilli),
          mixKind: config.reward.kind,
          mixPrice: config.reward.kind === "set_price" ? paisa(config.reward.pricePaisa) : null,
          mixPercent:
            config.reward.kind === "percent" ? pct(config.reward.percentBp).replace("%", "") : "",
          mixFreeQty:
            config.reward.kind === "cheapest_free"
              ? milliQty(config.reward.freeQtyMilli)
              : milliQty(1000),
          maxApplications: config.maxApplications === null ? "" : String(config.maxApplications),
        };
      case "bundle_price":
        return {
          components: config.components.map((component) => ({
            key: newKey("component"),
            target: ref(component.target),
            qty: milliQty(component.qtyMilli),
          })),
          bundlePrice: paisa(config.pricePaisa),
          maxApplications: config.maxApplications === null ? "" : String(config.maxApplications),
        };
      case "bill_discount":
        return {
          tiers: config.tiers.map((tier) => ({
            ...blankTier(),
            minBill: paisa(tier.minBillPaisa),
            kind: tier.reward.kind,
            percent:
              tier.reward.kind === "percent" ? pct(tier.reward.percentBp).replace("%", "") : "",
            maxDiscount:
              tier.reward.kind === "percent" && tier.reward.maxDiscountPaisa !== null
                ? paisa(tier.reward.maxDiscountPaisa)
                : null,
            amount: tier.reward.kind === "amount" ? paisa(tier.reward.amountPaisa) : null,
            freeItem:
              tier.reward.kind === "free_item"
                ? {
                    type: "variant",
                    id: tier.reward.variantId,
                    name: names.get(`variant:${tier.reward.variantId}`) ?? "Gift item",
                  }
                : null,
            freeQty:
              tier.reward.kind === "free_item" ? milliQty(tier.reward.qtyMilli) : milliQty(1000),
          })),
          stackable: config.stackable,
        };
    }
  })();
  return {
    ...base,
    ...fromConfig,
    name: promotion.name,
    description: promotion.description ?? "",
    type: promotion.type,
    appliesToAll: promotion.appliesToAll,
    targets: promotion.targets,
    exclusions: promotion.exclusions,
    startsAt: toLocalInput(promotion.startsAt),
    endsAt: promotion.endsAt ? toLocalInput(promotion.endsAt) : "",
    scheduled: promotion.schedule !== null,
    days: promotion.schedule?.daysOfWeek ?? base.days,
    windows: promotion.schedule?.windows ?? [],
    priority: String(promotion.priority),
    branchIds: promotion.branches.map((branch) => branch.id),
    channels: promotion.channels,
    memberOnly: promotion.eligibility.memberOnly,
    groupIds: promotion.eligibility.customerGroupIds,
    tierIds: promotion.eligibility.tierIds,
    couponOnly: promotion.couponOnly,
    tenderOn: promotion.tender !== null,
    tenderMethods: promotion.tender?.methods ?? [],
    binPrefixes: promotion.tender?.cardBinPrefixes.join(", ") ?? "",
    campaignCodes: promotion.tender?.campaignCodes.join(", ") ?? "",
    minTender:
      promotion.tender && promotion.tender.minTenderPaisa > 0
        ? paisa(promotion.tender.minTenderPaisa)
        : null,
    maxPerBill:
      promotion.limits.maxDiscountPerBillPaisa === null
        ? null
        : paisa(promotion.limits.maxDiscountPerBillPaisa),
    budget:
      promotion.limits.campaignBudgetPaisa === null
        ? null
        : paisa(promotion.limits.campaignBudgetPaisa),
    perCustomerBudget:
      promotion.limits.perCustomerBudgetPaisa === null
        ? null
        : paisa(promotion.limits.perCustomerBudgetPaisa),
    maxUses: promotion.limits.maxUses === null ? "" : String(promotion.limits.maxUses),
    maxUsesPerCustomer:
      promotion.limits.maxUsesPerCustomer === null
        ? ""
        : String(promotion.limits.maxUsesPerCustomer),
    fundingSource: promotion.funding.source,
    funder: promotion.funding.funderId ? { id: promotion.funding.funderId, name: "" } : null,
    fundingShare:
      promotion.funding.shareBp > 0 ? pct(promotion.funding.shareBp).replace("%", "") : "",
    funderCampaignCap:
      promotion.funding.campaignCapPaisa == null ? null : paisa(promotion.funding.campaignCapPaisa),
    funderCustomerCap:
      promotion.funding.perCustomerCapPaisa == null
        ? null
        : paisa(promotion.funding.perCustomerCapPaisa),
  };
}

/** PRC-15/19 (D-191): who pays, in words: "The shop", or the funder, share and caps. */
export function fundingText(funding: PromotionDto["funding"], funderName: string): string {
  if (funding.source === "shop") return "The shop";
  const caps = [
    funding.campaignCapPaisa == null ? null : `up to ${money(funding.campaignCapPaisa)} in all`,
    funding.perCustomerCapPaisa == null
      ? null
      : `up to ${money(funding.perCustomerCapPaisa)} per customer`,
  ].filter((part): part is string => part !== null);
  return `${funderName || "…"} (${FUNDER_WORD[funding.source]}), ${pct(funding.shareBp)} of each discount${caps.length > 0 ? `; ${caps.join(", ")}` : ""}`;
}

const FUNDER_WORD: Readonly<Record<PromotionFundingSource, string>> = {
  shop: "shop",
  supplier: "supplier",
  brand: "brand",
  bank: "bank",
  mfs: "wallet",
};

/** Who may fund a promotion, as the editor offers it. */
export const FUNDING_SOURCE_LABELS: Readonly<Record<PromotionFundingSource, string>> = {
  shop: "The shop",
  supplier: "A supplier",
  brand: "A brand owner",
  bank: "A bank",
  mfs: "A mobile wallet",
};

const qty = (value: number) => formatQty(milliQty(value));
const money = (value: number) => formatBDT(paisa(value));

/** The offer in a short sentence ("20% off", "Buy 2 get 1 free", "3 for ৳100"). */
export function describeOffer(promotion: Pick<PromotionDto, "config">): string {
  const config = promotion.config;
  switch (config.type) {
    case "percent":
      return `${pct(config.percentBp)} off`;
    case "amount":
      return `${money(config.amountPaisa)} off each unit`;
    case "fixed_price":
      return `Special price ${money(config.pricePaisa)}`;
    case "buy_x_get_y":
      return `Buy ${qty(config.buyQtyMilli)} get ${qty(config.getQtyMilli)} ${
        config.rewardPercentBp === 10_000 ? "free" : `at ${pct(config.rewardPercentBp)} off`
      }`;
    case "multi_buy":
      return `${qty(config.qtyMilli)} for ${money(config.pricePaisa)}`;
    case "mix_and_match":
      return `Any ${qty(config.qtyMilli)} ${
        config.reward.kind === "set_price"
          ? `for ${money(config.reward.pricePaisa)}`
          : config.reward.kind === "percent"
            ? `at ${pct(config.reward.percentBp)} off`
            : `— cheapest ${qty(config.reward.freeQtyMilli)} free`
      }`;
    case "bundle_price":
      return `${config.components.length} items together for ${money(config.pricePaisa)}`;
    case "bill_discount": {
      const tier = config.tiers[0];
      if (!tier) return "Bill discount";
      const reward =
        tier.reward.kind === "percent"
          ? `${pct(tier.reward.percentBp)} off`
          : tier.reward.kind === "amount"
            ? `${money(tier.reward.amountPaisa)} off`
            : "a free gift";
      return `${reward} on bills from ${money(tier.minBillPaisa)}${config.tiers.length > 1 ? ` (+${config.tiers.length - 1} more tiers)` : ""}`;
    }
  }
}

export function tenderText(methods: readonly PaymentMethod[]): string {
  return methods.map((method) => PAYMENT_METHOD_LABELS[method]).join(", ");
}
