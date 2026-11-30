import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { StatutoryParameters } from "@/features/settings/statutory";

export const metadata: Metadata = { title: "Statutory values" };

export default function Page() {
  return (
    <RequirePermission anyOf={["settings.view"]}>
      <StatutoryParameters />
    </RequirePermission>
  );
}
