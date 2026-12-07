import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CampaignResults } from "@/features/analytics/effectiveness";

export const metadata: Metadata = { title: "Campaign results" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <CampaignResults />
    </RequirePermission>
  );
}
