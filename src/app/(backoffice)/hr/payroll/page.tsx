import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PayrollRunsList } from "@/features/hr/payroll";

export const metadata: Metadata = { title: "Payroll" };

export default function Page() {
  return (
    <RequirePermission anyOf={["payroll.view"]}>
      <PayrollRunsList />
    </RequirePermission>
  );
}
