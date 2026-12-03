import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductionOrdersList } from "@/features/production/orders";

export const metadata: Metadata = { title: "Production orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.view"]}>
      <ProductionOrdersList />
    </RequirePermission>
  );
}
