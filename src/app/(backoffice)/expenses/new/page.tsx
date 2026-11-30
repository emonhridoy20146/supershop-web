import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ExpenseNew } from "@/features/expenses/expense-form";

export const metadata: Metadata = { title: "Record an expense" };

export default function Page() {
  return (
    <RequirePermission anyOf={["expense.create"]}>
      <ExpenseNew />
    </RequirePermission>
  );
}
