"use client";

import { CashAccountForm } from "@/features/cash/accounts";
import { CustomerGroupForm } from "@/features/customers/customer-groups";
import { ExpenseCategoryForm } from "@/features/expenses/categories";
import { NewLookupForm } from "@/features/hr/masters";
import { LocationForm } from "@/features/inventory/locations";
import type { QuickFormProps } from "./forms";

/**
 * Round 2 of the "+" (D-274): the set-up records picked in forms, each with its own create form
 * unchanged. A module of its own, so a product "+" does not load the cash or HR forms.
 */
const picked =
  (onCreated: QuickFormProps["onCreated"]) => (created: { id: string; name: string }) =>
    onCreated({ id: created.id, label: created.name });

export function ExpenseCategoryQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return <ExpenseCategoryForm category={null} onDone={onCancel} onSaved={picked(onCreated)} />;
}

export function CashAccountQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return <CashAccountForm account={null} onDone={onCancel} onSaved={picked(onCreated)} />;
}

export function LocationQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return <LocationForm location={null} onClose={onCancel} onSaved={picked(onCreated)} />;
}

export function DepartmentQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return <NewLookupForm kind="department" onDone={onCancel} onSaved={picked(onCreated)} />;
}

export function DesignationQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return <NewLookupForm kind="designation" onDone={onCancel} onSaved={picked(onCreated)} />;
}

export function CustomerGroupQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return <CustomerGroupForm group={null} onClose={onCancel} onSaved={picked(onCreated)} />;
}
