import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LeasesList } from "@/features/finance/leases";

export const metadata: Metadata = { title: "Leases" };

export default function Page() {
  return (
    <RequirePermission anyOf={["asset.view"]}>
      <LeasesList />
    </RequirePermission>
  );
}
