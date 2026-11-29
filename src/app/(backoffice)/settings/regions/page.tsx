import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RegionsManager } from "@/features/settings/regions";

export const metadata: Metadata = { title: "Regions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["branch.view"]}>
      <RegionsManager />
    </RequirePermission>
  );
}
