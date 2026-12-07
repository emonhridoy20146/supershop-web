import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { StaffScorecards } from "@/features/analytics/scorecards";

export const metadata: Metadata = { title: "Staff performance" };

export default function Page() {
  return (
    <RequirePermission anyOf={["kpi.view"]}>
      <StaffScorecards />
    </RequirePermission>
  );
}
