import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CashForecast } from "@/features/finance/cash-flow";

export const metadata: Metadata = { title: "Cash forecast" };

export default function Page() {
  return (
    <RequirePermission anyOf={["report.accounting"]}>
      <CashForecast />
    </RequirePermission>
  );
}
