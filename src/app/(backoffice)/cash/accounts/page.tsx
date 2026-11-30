import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CashAccounts } from "@/features/cash/accounts";

export const metadata: Metadata = { title: "Cash and bank accounts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cash_account.view"]}>
      <CashAccounts />
    </RequirePermission>
  );
}
