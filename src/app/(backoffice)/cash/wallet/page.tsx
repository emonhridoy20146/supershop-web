import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WalletTakings } from "@/features/cash/wallet";

export const metadata: Metadata = { title: "Wallet takings" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cash_account.view"]}>
      <WalletTakings />
    </RequirePermission>
  );
}
