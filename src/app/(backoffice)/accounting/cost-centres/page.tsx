import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CostCentresScreen } from "@/features/finance/cost-centres";

export const metadata: Metadata = { title: "Cost centres" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cost_centre.manage", "account.view"]}>
      <CostCentresScreen />
    </RequirePermission>
  );
}
