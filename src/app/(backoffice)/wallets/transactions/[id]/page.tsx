import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WalletTransactionPage } from "@/features/stored-value/wallet";

export const metadata: Metadata = { title: "Wallet transaction" };

export default async function Page({ params }: PageProps<"/wallets/transactions/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["wallet.view"]}>
      <WalletTransactionPage id={id} />
    </RequirePermission>
  );
}
