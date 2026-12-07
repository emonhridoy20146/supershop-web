import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AnalyticsWorkspace } from "@/features/analytics/workspace";

export const metadata: Metadata = { title: "Analytics" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <AnalyticsWorkspace />
    </RequirePermission>
  );
}
