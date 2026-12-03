import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LeaseNew } from "@/features/finance/leases";

export const metadata: Metadata = { title: "New lease" };

export default function Page() {
  return (
    <RequirePermission anyOf={["asset.manage"]}>
      <LeaseNew />
    </RequirePermission>
  );
}
