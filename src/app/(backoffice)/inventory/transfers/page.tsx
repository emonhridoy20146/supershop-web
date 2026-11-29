import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TransfersList } from "@/features/inventory/transfers";

export const metadata: Metadata = { title: "Transfers" };

export default function Page() {
  return (
    <RequirePermission anyOf={["transfer.view"]}>
      <TransfersList />
    </RequirePermission>
  );
}
