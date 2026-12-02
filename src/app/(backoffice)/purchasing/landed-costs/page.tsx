import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LandedCostsList } from "@/features/finance/landed-costs";

export const metadata: Metadata = { title: "Landed costs" };

export default function Page() {
  return (
    <RequirePermission anyOf={["landed_cost.manage"]}>
      <LandedCostsList />
    </RequirePermission>
  );
}
