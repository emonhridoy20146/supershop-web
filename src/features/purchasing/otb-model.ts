import {
  formatBDT,
  formatQty,
  milliQty,
  paisa,
  subtractPaisa,
  type AllocationPlanStatus,
  type OtbBreachDto,
  type OtbBudgetDto,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/** PUR-15 (D-194): open-to-buy budgets and allocation plans. */

export const OTB_BUDGETS = "/purchasing/otb";
export const ALLOCATION_PLANS = "/purchasing/allocations";

/** Length of "2026-12". */
const PERIOD_LENGTH = 7;

export function allocationHref(id: string): string {
  return `${ALLOCATION_PLANS}/${id}`;
}

export function transferHref(id: string): string {
  return `/inventory/transfers/${id}`;
}

const PERCENT = 100;
/** Spend from this share of a budget on shows as close to it. */
const NEAR_LIMIT_PERCENT = 90;

/** How much of a budget is spent, in whole percent (over 100 when past it). */
export function usedPercent(budget: Pick<OtbBudgetDto, "budgetPaisa" | "spentPaisa">): number {
  if (budget.budgetPaisa <= 0) return 0;
  return Math.round((budget.spentPaisa * PERCENT) / budget.budgetPaisa);
}

/** The tone a budget's spend shows in: past it, close to it (90 %), or fine. */
export function usageTone(
  budget: Pick<OtbBudgetDto, "budgetPaisa" | "spentPaisa">,
): "destructive" | "warning" | "success" {
  const used = usedPercent(budget);
  if (used > PERCENT) return "destructive";
  if (used >= NEAR_LIMIT_PERCENT) return "warning";
  return "success";
}

/** "Main branch · Rice and grains", "Every branch · All goods". */
export function budgetScope(budget: {
  branch: { name: string } | null;
  category: { name: string } | null;
}): string {
  return `${budget.branch?.name ?? "Every branch"} · ${budget.category?.name ?? "All goods"}`;
}

/** "December 2026" from "2026-12". */
export function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "2026-12" for a date's month. */
export function periodOf(date: string): string {
  return date.slice(0, PERIOD_LENGTH);
}

export interface OtbHold {
  readonly breaches: readonly OtbBreachDto[];
  readonly control: "block" | "warn";
  readonly canOverride: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The budgets an approval broke, from the error's details; null for any other error. */
export function otbHoldOf(rule: string | undefined, details: unknown): OtbHold | null {
  if (rule !== "OTB_EXCEEDED" || !isRecord(details) || !Array.isArray(details.breaches))
    return null;
  return {
    breaches: details.breaches as OtbBreachDto[],
    control: details.control === "warn" ? "warn" : "block",
    canOverride: details.canOverride === true,
  };
}

/** Whether this person may approve past the budget (warn: anyone who confirms). */
export function mayOverride(hold: OtbHold): boolean {
  return hold.control === "warn" || hold.canOverride;
}

/** "Budget ৳1,00,000.00, spent ৳90,000.00; this order ৳20,000.00 takes it ৳10,000.00 over". */
export function breachText(breach: OtbBreachDto): string {
  const after = paisa(breach.spentPaisa + breach.orderPaisa);
  const over = subtractPaisa(after, paisa(breach.budgetPaisa));
  return `Budget ${formatBDT(paisa(breach.budgetPaisa))}, spent ${formatBDT(paisa(breach.spentPaisa))}; this order ${formatBDT(paisa(breach.orderPaisa))} takes it ${formatBDT(over)} over`;
}

// Allocation plans --------------------------------------------------------------------------

export const ALLOCATION_STATUS_STYLE: Readonly<
  Record<AllocationPlanStatus, { status: Status; label: string }>
> = {
  draft: { status: "draft", label: "Draft" },
  released: { status: "completed", label: "Released" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export interface PlanSku {
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    /** The base unit and how it is sold, when the API sent them. */
    readonly unitCode?: string;
    readonly saleType?: string;
  };
  /** Quantity per destination branch id. */
  readonly split: Readonly<Record<string, number>>;
}

/** The SKU rows of a plan's lines, in first-seen order. */
export function skusOf(
  lines: readonly {
    variant: PlanSku["variant"];
    toBranch: { id: string };
    qtyMilli: number;
  }[],
): PlanSku[] {
  const rows = lines.reduce((map, line) => {
    const row = map.get(line.variant.id);
    return map.set(line.variant.id, {
      variant: line.variant,
      split: { ...row?.split, [line.toBranch.id]: line.qtyMilli },
    });
  }, new Map<string, PlanSku>());
  return [...rows.values()];
}

/** What a SKU row sends in all. */
export function skuTotal(sku: PlanSku): number {
  return Object.values(sku.split).reduce((sum, qty) => sum + qty, 0);
}

/** The body lines: every branch with a quantity above zero. */
export function planLines(
  skus: readonly PlanSku[],
): { variantId: string; toBranchId: string; qtyMilli: number }[] {
  return skus.flatMap((sku) =>
    Object.entries(sku.split)
      .filter(([, qty]) => qty > 0)
      .map(([toBranchId, qtyMilli]) => ({ variantId: sku.variant.id, toBranchId, qtyMilli })),
  );
}

/** What stops a plan being saved, or null. */
export function planProblem(sourceBranchId: string, skus: readonly PlanSku[]): string | null {
  if (sourceBranchId === "") return "Choose where the goods come from";
  if (skus.length === 0) return "Add the SKUs to send";
  if (skus.some((sku) => sku.split[sourceBranchId] !== undefined && sku.split[sourceBranchId] > 0))
    return "A branch cannot send to itself";
  if (planLines(skus).length === 0) return "Give at least one branch a quantity";
  return null;
}

export interface Shortage {
  readonly variantId: string;
  readonly neededMilli: number;
  readonly onHandMilli: number;
}

/** The SKUs the source is short of, from a release error's details. */
export function shortagesOf(rule: string | undefined, details: unknown): Shortage[] {
  if (rule !== "ALLOCATION_SHORT" || !isRecord(details) || !Array.isArray(details.shortages))
    return [];
  return details.shortages as Shortage[];
}

/** "Rice: needs 120, holds 80". */
export function shortageText(shortage: Shortage, name: string): string {
  return `${name}: needs ${formatQty(milliQty(shortage.neededMilli))}, holds ${formatQty(milliQty(shortage.onHandMilli))}`;
}
