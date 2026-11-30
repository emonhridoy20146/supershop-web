import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ExpensesList } from "@/features/expenses/expenses";

export const metadata: Metadata = { title: "Expenses" };

export default function Page() {
  return (
    <RequirePermission anyOf={["expense.view"]}>
      <ExpensesList />
    </RequirePermission>
  );
}
