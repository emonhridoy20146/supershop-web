import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CampaignEditor } from "@/features/marketing/campaigns";

export const metadata: Metadata = { title: "New campaign" };

export default function Page() {
  return (
    <RequirePermission anyOf={["campaign.manage"]}>
      <CampaignEditor />
    </RequirePermission>
  );
}
