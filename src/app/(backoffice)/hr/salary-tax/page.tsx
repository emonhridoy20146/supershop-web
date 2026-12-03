import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SalaryTaxScreen } from "@/features/hr/statutory-pay";

export const metadata: Metadata = { title: "Tax on salaries" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payroll.view"]}>
      <SalaryTaxScreen />
    </RequirePermission>
  );
}
