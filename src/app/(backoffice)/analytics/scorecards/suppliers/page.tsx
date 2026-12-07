import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SupplierScorecards } from "@/features/analytics/scorecards";

export const metadata: Metadata = { title: "Supplier scorecards" };

export default function Page() {
  return (
    <RequirePermission anyOf={["kpi.view"]}>
      <SupplierScorecards />
    </RequirePermission>
  );
}
