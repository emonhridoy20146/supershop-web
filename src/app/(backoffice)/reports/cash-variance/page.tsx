import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CashVarianceReport } from "@/features/reports/cash-variance";

export const metadata: Metadata = { title: "Cash over and short" };

export default function Page() {
  return (
    <RequirePermission anyOf={["report.cashier"]}>
      <CashVarianceReport />
    </RequirePermission>
  );
}
