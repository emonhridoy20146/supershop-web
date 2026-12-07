import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { KpiNew } from "@/features/analytics/kpis";

export const metadata: Metadata = { title: "New KPI target" };

export default function Page() {
  return (
    <RequirePermission anyOf={["kpi.manage"]}>
      <KpiNew />
    </RequirePermission>
  );
}
