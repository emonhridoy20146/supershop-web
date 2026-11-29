import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BusinessProfile } from "@/features/settings/business-profile";

export const metadata: Metadata = { title: "Business profile" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business.view"]}>
      <BusinessProfile />
    </RequirePermission>
  );
}
