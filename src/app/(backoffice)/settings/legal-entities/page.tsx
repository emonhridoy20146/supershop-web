import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LegalEntitiesScreen } from "@/features/settings/legal-entities";

export const metadata: Metadata = { title: "Legal entities" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business.view"]}>
      <LegalEntitiesScreen />
    </RequirePermission>
  );
}
