import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductionPlan } from "@/features/production/orders";

export const metadata: Metadata = { title: "Plan production" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.view"]}>
      <ProductionPlan />
    </RequirePermission>
  );
}
