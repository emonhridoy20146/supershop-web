import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TrialBalanceReport } from "@/features/reports/trial-balance";

export const metadata: Metadata = { title: "Trial balance" };

export default function Page() {
  return (
    <RequirePermission anyOf={["account.view"]}>
      <TrialBalanceReport />
    </RequirePermission>
  );
}
