import type { Permission } from "@supershop/shared";
import { createContext } from "react";

/**
 * The little every picker with a "+" needs before anything loads (05 §6a, §11): which permission
 * creates each record, and how deep the quick-create dialogs are. The rest loads on demand.
 */
export type QuickCreateEntity = "product" | "supplier" | "customer" | "brand" | "category" | "unit";

export const QUICK_CREATE_PERMISSION: Readonly<Record<QuickCreateEntity, Permission>> = {
  product: "product.create",
  supplier: "supplier.manage",
  customer: "customer.create",
  brand: "brand.manage",
  category: "category.manage",
  unit: "unit.manage",
};

/** Nesting stops here: a new product may add a brand, but that brand dialog adds nothing. */
export const MAX_QUICK_CREATE_DEPTH = 2;

/** How many quick-create dialogs are open around this one (0 on the page itself). */
export const QuickCreateDepthContext = createContext(0);

/** Whether the "+" shows: the user may create the record and the dialogs are not too deep. */
export function quickCreateVisible(
  entity: QuickCreateEntity,
  can: (permission: Permission) => boolean,
  depth: number,
): boolean {
  return depth < MAX_QUICK_CREATE_DEPTH && can(QUICK_CREATE_PERMISSION[entity]);
}

export interface QuickCreatedRef {
  readonly id: string;
  /** What finds the new record in the picker's search (SKU, phone or name). */
  readonly label: string;
  /** Products: the default variant (the SKU most pickers choose). */
  readonly variantId?: string;
}
