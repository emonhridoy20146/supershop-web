import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ExpenseCategories } from "@/features/expenses/categories";

export const metadata: Metadata = { title: "Expense categories" };

export default function Page() {
  return (
    <RequirePermission anyOf={["expense.view"]}>
      <ExpenseCategories />
    </RequirePermission>
  );
}
