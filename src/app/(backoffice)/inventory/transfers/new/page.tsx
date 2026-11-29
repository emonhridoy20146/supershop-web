import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TransferNew } from "@/features/inventory/transfers";

export const metadata: Metadata = { title: "Request transfer" };

export default function Page() {
  return (
    <RequirePermission anyOf={["transfer.create"]}>
      <TransferNew />
    </RequirePermission>
  );
}
