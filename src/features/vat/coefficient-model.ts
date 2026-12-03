import {
  coefficientTotals,
  formatPercentBp,
  MAX_WASTAGE_BP,
  milliQty,
  paisa,
  parsePercentBp,
  type CoefficientTotals,
  type CreateVatCoefficientBody,
  type MilliQty,
  type Paisa,
  type ValueAdditionKind,
  type VatCoefficientDto,
} from "@supershop/shared";

export interface DraftVariant {
  readonly id: string;
  readonly name: string;
  readonly sku: string;
  readonly unitCode: string;
}

export interface DraftInput {
  readonly key: string;
  readonly variant: DraftVariant | null;
  readonly qtyMilli: MilliQty | null;
  /** Wastage as typed, in percent. */
  readonly wastage: string;
  /** Typed cost per unit; null uses the branch's cost. */
  readonly unitCostPaisa: Paisa | null;
}

export interface DraftAddition {
  readonly key: string;
  readonly kind: ValueAdditionKind;
  readonly description: string;
  readonly amountPaisa: Paisa | null;
}

export interface CoefficientDraft {
  readonly branchId: string;
  readonly output: DraftVariant | null;
  readonly outputQtyMilli: MilliQty | null;
  readonly effectiveFrom: string;
  readonly inputs: readonly DraftInput[];
  readonly additions: readonly DraftAddition[];
  readonly note: string;
}

/** Wastage typed as a percentage, in basis points; null when it is not a valid share. */
export function wastageBp(text: string): number | null {
  if (text.trim() === "") return 0;
  try {
    const bp = parsePercentBp(text);
    return bp >= 0 && bp <= MAX_WASTAGE_BP ? bp : null;
  } catch {
    return null;
  }
}

/**
 * The declaration's figures as typed, using the branch's cost for inputs without one: the shared
 * `coefficientTotals` the API also uses. Null while something needed is missing.
 */
export function draftTotals(
  draft: CoefficientDraft,
  branchCost: (variantId: string) => number | null,
): CoefficientTotals | null {
  if (draft.outputQtyMilli === null || draft.outputQtyMilli <= 0) return null;
  const inputs = [];
  for (const line of draft.inputs) {
    if (!line.variant || line.qtyMilli === null || line.qtyMilli <= 0) return null;
    const bp = wastageBp(line.wastage);
    if (bp === null) return null;
    const cost = line.unitCostPaisa ?? branchCost(line.variant.id);
    if (cost === null) return null;
    inputs.push({ qtyMilli: line.qtyMilli, wastageBp: bp, unitCostPaisa: cost });
  }
  if (inputs.length === 0) return null;
  return coefficientTotals({
    outputQtyMilli: draft.outputQtyMilli,
    inputs,
    valueAdditions: draft.additions.map((line) => ({ amountPaisa: line.amountPaisa ?? 0 })),
  });
}

/** What is wrong with the draft; null when it can be sent. */
export function draftProblem(draft: CoefficientDraft): string | null {
  if (!draft.branchId) return "Choose the production branch";
  if (!draft.output) return "Choose the item produced";
  if (draft.outputQtyMilli === null || draft.outputQtyMilli <= 0)
    return "Enter the batch the figures are for";
  if (!draft.effectiveFrom) return "Enter the date it applies from";
  if (draft.inputs.length === 0) return "Add at least one input";
  const seen = new Set<string>();
  for (const [index, line] of draft.inputs.entries()) {
    if (!line.variant) return `Input ${index + 1}: choose the product`;
    if (line.variant.id === draft.output.id)
      return `Input ${index + 1}: the item cannot be its own input`;
    if (seen.has(line.variant.id))
      return `Input ${index + 1}: ${line.variant.name} is listed twice`;
    seen.add(line.variant.id);
    if (line.qtyMilli === null || line.qtyMilli <= 0)
      return `Input ${index + 1}: enter the quantity`;
    if (wastageBp(line.wastage) === null)
      return `Input ${index + 1}: wastage is a percentage from 0 to 50`;
  }
  const noAmount = draft.additions.findIndex((line) => line.amountPaisa === null);
  if (noAmount >= 0) return `Value addition ${noAmount + 1}: enter the amount`;
  return null;
}

/** The create/update body (without the id). */
export function draftBody(draft: CoefficientDraft): Omit<CreateVatCoefficientBody, "id"> {
  return {
    branchId: draft.branchId,
    outputVariantId: draft.output?.id ?? "",
    outputQtyMilli: draft.outputQtyMilli ?? 0,
    effectiveFrom: draft.effectiveFrom,
    inputs: draft.inputs.map((line) => ({
      variantId: line.variant?.id ?? "",
      qtyMilli: line.qtyMilli ?? 0,
      wastageBp: wastageBp(line.wastage) ?? 0,
      ...(line.unitCostPaisa === null ? {} : { unitCostPaisa: line.unitCostPaisa }),
    })),
    valueAdditions: draft.additions.map((line) => ({
      kind: line.kind,
      description: line.description.trim() || null,
      amountPaisa: line.amountPaisa ?? 0,
    })),
    note: draft.note.trim() || null,
  };
}

/** A saved draft back into the editor's shape (costs kept as entered or as resolved). */
export function draftOf(dto: VatCoefficientDto, key: () => string): CoefficientDraft {
  const variant = (ref: VatCoefficientDto["output"]): DraftVariant => ({
    id: ref.id,
    name: ref.name,
    sku: ref.sku,
    unitCode: ref.unit ?? "",
  });
  return {
    branchId: dto.branch.id,
    output: variant(dto.output),
    outputQtyMilli: milliQty(dto.outputQtyMilli),
    effectiveFrom: dto.effectiveFrom,
    inputs: dto.inputs.map((line) => ({
      key: key(),
      variant: variant(line.variant),
      qtyMilli: milliQty(line.qtyMilli),
      wastage: formatPercentBp(line.wastageBp),
      unitCostPaisa: paisa(line.unitCostPaisa),
    })),
    additions: dto.valueAdditions.map((line) => ({
      key: key(),
      kind: line.kind,
      description: line.description ?? "",
      amountPaisa: paisa(line.amountPaisa),
    })),
    note: dto.note ?? "",
  };
}
