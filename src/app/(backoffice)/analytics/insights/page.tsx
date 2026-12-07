import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InsightsIndex } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Insights" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view", "loss_prevention.view"]}>
      <InsightsIndex />
    </RequirePermission>
  );
}
