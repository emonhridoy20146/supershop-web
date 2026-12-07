import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { KpiPage } from "@/features/analytics/kpis";

export const metadata: Metadata = { title: "KPI target" };

export default async function Page({ params }: PageProps<"/analytics/kpis/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["kpi.view"]}>
      <KpiPage id={id} />
    </RequirePermission>
  );
}
