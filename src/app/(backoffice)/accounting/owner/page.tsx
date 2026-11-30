import type { Metadata } from "next";
import { OwnerTransactions } from "@/features/accounting/owner";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Owner drawings and capital" };

export default function Page() {
  return (
    <RequirePermission anyOf={["account.view"]}>
      <OwnerTransactions />
    </RequirePermission>
  );
}
