import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CashFlowStatement } from "@/features/finance/cash-flow";

export const metadata: Metadata = { title: "Cash-flow statement" };

export default function Page() {
  return (
    <RequirePermission anyOf={["report.accounting"]}>
      <CashFlowStatement />
    </RequirePermission>
  );
}
