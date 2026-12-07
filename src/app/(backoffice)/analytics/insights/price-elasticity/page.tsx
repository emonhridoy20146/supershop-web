import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceElasticity } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Price changes and sales" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <PriceElasticity />
    </RequirePermission>
  );
}
