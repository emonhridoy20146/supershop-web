import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CashTransfers } from "@/features/cash/transfers";

export const metadata: Metadata = { title: "Transfers and deposits" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cash_account.view"]}>
      <CashTransfers />
    </RequirePermission>
  );
}
