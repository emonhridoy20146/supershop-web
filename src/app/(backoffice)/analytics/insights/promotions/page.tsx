import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PromotionResults } from "@/features/analytics/effectiveness";

export const metadata: Metadata = { title: "Promotion results" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <PromotionResults />
    </RequirePermission>
  );
}
