import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LeaseTaxScreen } from "@/features/finance/leases";

export const metadata: Metadata = { title: "Lease tax reconciliation" };

export default function Page() {
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <LeaseTaxScreen />
    </RequirePermission>
  );
}
