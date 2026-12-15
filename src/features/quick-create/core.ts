import type { Permission } from "@supershop/shared";
import { createContext } from "react";

/**
 * The little every picker with a "+" needs before anything loads (05 §6a, §11): which permission
 * creates each record, and how deep the quick-create dialogs are. The rest loads on demand.
 */
export type QuickCreateEntity =
  | "product"
  | "supplier"
  | "customer"
  | "brand"
  | "category"
  | "unit"
  // Round 2 (D-274): set-up records picked in forms.
  | "expenseCategory"
  | "cashAccount"
  | "location"
  | "department"
  | "designation"
  | "customerGroup";

export const QUICK_CREATE_PERMISSION: Readonly<Record<QuickCreateEntity, Permission>> = {
  product: "product.create",
  supplier: "supplier.manage",
  customer: "customer.create",
  brand: "brand.manage",
  category: "category.manage",
  unit: "unit.manage",
  expenseCategory: "expense.manage",
  cashAccount: "cash_account.manage",
  location: "location.manage",
  department: "employee.manage",
  designation: "employee.manage",
  customerGroup: "customer_group.manage",
};

/** How the "+" and its dialog name each record ("New cash or bank account"). */
export const QUICK_CREATE_NOUN: Readonly<Record<QuickCreateEntity, string>> = {
  product: "product",
  supplier: "supplier",
  customer: "customer",
  brand: "brand",
  category: "category",
  unit: "unit",
  expenseCategory: "expense category",
  cashAccount: "cash or bank account",
  location: "stock location",
  department: "department",
  designation: "designation",
  customerGroup: "customer group",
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
