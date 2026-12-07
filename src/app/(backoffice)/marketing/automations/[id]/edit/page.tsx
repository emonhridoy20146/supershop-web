import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AutomationEditor } from "@/features/marketing/automations";

export const metadata: Metadata = { title: "Edit automation" };

export default async function Page({ params }: PageProps<"/marketing/automations/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["campaign.manage"]}>
      <AutomationEditor id={id} />
    </RequirePermission>
  );
}
