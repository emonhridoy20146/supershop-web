import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CampaignPage } from "@/features/marketing/campaigns";

export const metadata: Metadata = { title: "Campaign" };

export default async function Page({ params }: PageProps<"/marketing/campaigns/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["campaign.view"]}>
      <CampaignPage id={id} />
    </RequirePermission>
  );
}
