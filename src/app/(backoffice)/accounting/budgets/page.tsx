import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BudgetsScreen } from "@/features/finance/budgets";

export const metadata: Metadata = { title: "Budgets" };

export default function Page() {
  return (
    <RequirePermission anyOf={["budget.view"]}>
      <BudgetsScreen />
    </RequirePermission>
  );
}
