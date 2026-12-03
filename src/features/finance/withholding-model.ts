import {
  addPaisa,
  formatBDT,
  paisa,
  percentOf,
  subtractPaisa,
  withholdingRateBp,
  type Paisa,
  type WithholdingRuleDto,
  type WithholdingType,
} from "@supershop/shared";

export const WITHHOLDING_TYPE_LABELS: Readonly<Record<WithholdingType, string>> = {
  vds: "VAT deducted at source (VDS)",
  tds: "Tax deducted at source (TDS)",
};

export const WITHHOLDING_SHORT: Readonly<Record<WithholdingType, string>> = {
  vds: "VDS",
  tds: "TDS",
};

/** FIN-08: rules in force on the day that cover this supplier, those naming it first. */
export function rulesFor(
  rules: readonly WithholdingRuleDto[],
  supplierId: string,
  businessDate: string,
): WithholdingRuleDto[] {
  return rules
    .filter(
      (rule) =>
        rule.isActive &&
        rule.validFrom <= businessDate &&
        (rule.validTo === null || rule.validTo >= businessDate) &&
        (rule.appliesTo.scope === "all_suppliers" ||
          rule.appliesTo.supplierIds.includes(supplierId)),
    )
    .sort(
      (a, b) =>
        Number(a.appliesTo.scope === "all_suppliers") -
          Number(b.appliesTo.scope === "all_suppliers") || a.name.localeCompare(b.name),
    );
}

/** The rule each type starts on: the most specific one the amount reaches, else none. */
export function defaultRules(
  rules: readonly WithholdingRuleDto[],
  amountPaisa: number | null,
): Record<WithholdingType, string> {
  const pick = (type: WithholdingType) =>
    rules.find(
      (rule) => rule.type === type && amountPaisa !== null && amountPaisa >= rule.thresholdPaisa,
    )?.id ?? "";
  return { vds: pick("vds"), tds: pick("tds") };
}

export interface WithholdingLine {
  readonly rule: WithholdingRuleDto;
  readonly rateBp: number;
  readonly amountPaisa: Paisa;
  /** Why the API would refuse it, when it would. */
  readonly problem: string | null;
}

/**
 * What the chosen rules withhold from a payment and what is left to pay — the same rate and
 * rounding the API uses (FIN-08/18).
 */
export function withholdingPreview(
  chosen: readonly WithholdingRuleDto[],
  amountPaisa: number | null,
  payment: {
    readonly supplierHasBin: boolean;
    readonly supplierHasTin: boolean;
    readonly viaBank: boolean;
  },
): { lines: WithholdingLine[]; withheldPaisa: Paisa; paidPaisa: Paisa } {
  const amount = paisa(amountPaisa ?? 0);
  const lines = chosen.map((rule) => {
    const rateBp = withholdingRateBp(rule, payment);
    return {
      rule,
      rateBp,
      amountPaisa: percentOf(amount, rateBp),
      problem:
        amount < rule.thresholdPaisa
          ? `${rule.name} starts at ${formatBDT(paisa(rule.thresholdPaisa))}`
          : null,
    };
  });
  const withheldPaisa = addPaisa(...lines.map((line) => line.amountPaisa));
  return { lines, withheldPaisa, paidPaisa: subtractPaisa(amount, withheldPaisa) };
}

/** A rule's reach in words. */
export function appliesToText(
  rule: WithholdingRuleDto,
  supplierName: (id: string) => string | undefined,
): string {
  if (rule.appliesTo.scope === "all_suppliers") return "Every supplier";
  const names = rule.appliesTo.supplierIds.map((id) => supplierName(id) ?? "a supplier");
  const who =
    names.length <= 2
      ? names.join(" and ")
      : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  return rule.appliesTo.service ? `${who} · ${rule.appliesTo.service}` : who;
}
