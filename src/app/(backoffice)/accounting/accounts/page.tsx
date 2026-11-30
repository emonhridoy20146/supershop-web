import type { Metadata } from "next";
import { ChartOfAccounts } from "@/features/accounting/chart";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Chart of accounts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["account.view"]}>
      <ChartOfAccounts />
    </RequirePermission>
  );
}
