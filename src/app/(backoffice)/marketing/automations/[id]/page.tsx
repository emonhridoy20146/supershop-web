import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AutomationPage } from "@/features/marketing/automations";

export const metadata: Metadata = { title: "Automation" };

export default async function Page({ params }: PageProps<"/marketing/automations/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["campaign.view"]}>
      <AutomationPage id={id} />
    </RequirePermission>
  );
}
