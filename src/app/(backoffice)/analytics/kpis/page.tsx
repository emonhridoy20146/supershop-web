import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { KpiList } from "@/features/analytics/kpis";

export const metadata: Metadata = { title: "KPI targets" };

export default function Page() {
  return (
    <RequirePermission anyOf={["kpi.view"]}>
      <KpiList />
    </RequirePermission>
  );
}
