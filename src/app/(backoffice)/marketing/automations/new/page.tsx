import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AutomationEditor } from "@/features/marketing/automations";

export const metadata: Metadata = { title: "New automation" };

export default function Page() {
  return (
    <RequirePermission anyOf={["campaign.manage"]}>
      <AutomationEditor />
    </RequirePermission>
  );
}
