import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WarehouseScorecards } from "@/features/analytics/scorecards";

export const metadata: Metadata = { title: "Warehouse scorecards" };

export default function Page() {
  return (
    <RequirePermission anyOf={["kpi.view"]}>
      <WarehouseScorecards />
    </RequirePermission>
  );
}
