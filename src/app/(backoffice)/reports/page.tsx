import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReportsHome } from "@/features/reports/reports-home";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return (
    <RequirePermission
      anyOf={[
        "report.sales",
        "report.stock",
        "report.purchase",
        "report.cashier",
        "report.accounting",
        "report.profit",
        "account.view",
        "credit.view",
        "vat.view",
      ]}
    >
      <ReportsHome />
    </RequirePermission>
  );
}
