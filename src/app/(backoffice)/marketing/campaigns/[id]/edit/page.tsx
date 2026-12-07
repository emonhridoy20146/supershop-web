import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CampaignEditor } from "@/features/marketing/campaigns";

export const metadata: Metadata = { title: "Edit campaign" };

export default async function Page({ params }: PageProps<"/marketing/campaigns/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["campaign.manage"]}>
      <CampaignEditor id={id} />
    </RequirePermission>
  );
}
