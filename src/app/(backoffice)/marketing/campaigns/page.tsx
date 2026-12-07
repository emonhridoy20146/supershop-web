import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CampaignsList } from "@/features/marketing/campaigns";

export const metadata: Metadata = { title: "Campaigns" };

export default function Page() {
  return (
    <RequirePermission anyOf={["campaign.view"]}>
      <CampaignsList />
    </RequirePermission>
  );
}
