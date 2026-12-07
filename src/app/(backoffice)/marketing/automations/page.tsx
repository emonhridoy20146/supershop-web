import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AutomationsList } from "@/features/marketing/automations";

export const metadata: Metadata = { title: "Automations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["campaign.view"]}>
      <AutomationsList />
    </RequirePermission>
  );
}
