import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AffinityList } from "@/features/analytics/assortment";

export const metadata: Metadata = { title: "Bought together" };

export default function Page() {
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <AffinityList />
    </RequirePermission>
  );
}
