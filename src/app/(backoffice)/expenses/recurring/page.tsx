import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RecurringExpenses } from "@/features/expenses/recurring";

export const metadata: Metadata = { title: "Recurring expenses" };

export default function Page() {
  return (
    <RequirePermission anyOf={["expense.view"]}>
      <RecurringExpenses />
    </RequirePermission>
  );
}
