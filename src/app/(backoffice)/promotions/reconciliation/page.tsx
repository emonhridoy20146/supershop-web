import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FunderReconciliation } from "@/features/funder-claims/reconciliation";

export const metadata: Metadata = { title: "Funder reconciliation" };

export default function Page() {
  return (
    <RequirePermission anyOf={["funder_claim.manage"]}>
      <FunderReconciliation />
    </RequirePermission>
  );
}
