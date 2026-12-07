import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ExecutiveDashboard } from "@/features/analytics/executive";

export const metadata: Metadata = { title: "Executive dashboard" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <ExecutiveDashboard />
    </RequirePermission>
  );
}
